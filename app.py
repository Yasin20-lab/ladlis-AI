import base64
import json
import os
import re
import secrets
import time
from datetime import timedelta

from dotenv import load_dotenv
from flask import (
    Flask,
    Response,
    abort,
    g,
    render_template,
    request,
    session,
    stream_with_context,
)

from services import ai, auth
from services import memory as mem

load_dotenv(interpolate=False)
prod = os.getenv("PRODUCTION") == "1"
if prod and (len(os.getenv("SECRET_KEY", "")) < 32 or not os.getenv("TEDDY_HASH")):
    raise RuntimeError("Configure SECRET_KEY and TEDDY_HASH")
app = Flask(__name__)
app.config.update(
    SECRET_KEY=os.getenv("SECRET_KEY") or secrets.token_hex(32),
    DATABASE=os.getenv("DATABASE", "database/teddy.sqlite"),
    SESSION_COOKIE_SECURE=prod,
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Strict",
    PERMANENT_SESSION_LIFETIME=timedelta(hours=4),
    MAX_CONTENT_LENGTH=3000000,
)


@app.teardown_appcontext
def close(error):
    if "db" in g:
        g.pop("db").close()


with app.app_context():
    mem.init()
ai.quota_store(app.config["DATABASE"])


@app.after_request
def protect(r):
    r.headers.update(
        {
            "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
            "Cache-Control": "no-store"
            if not request.path.startswith("/static/")
            or request.path.startswith("/static/js/")
            and not request.path.endswith(".min.js")
            else "private, max-age=3600",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
            "Permissions-Policy": "microphone=(self), camera=(), geolocation=()",
        }
    )
    if request.path in ("/api/chat", "/api/hear") and r.status_code == 200:
        wait = ai.voice_delay()
        if wait:
            r.headers["X-Voice-Retry-After"] = str(wait)
    if prod:
        r.headers["Strict-Transport-Security"] = "max-age=31536000"
    return r


@app.get("/")
def home():
    return render_template("index.html")


@app.get("/health")
def health():
    return {"ok": True}


@app.errorhandler(ai.Problem)
def problem(e):
    headers = {}
    if request.path == "/api/speak":
        cause = e.__context__
        status = getattr(cause, "code", None)
        reason = "cooldown" if isinstance(e, ai.CoolingDown) else "speech-unavailable"
        if isinstance(status, int):
            reason = f"provider-{status}"
        elif cause and not isinstance(e, ai.CoolingDown):
            reason = type(cause).__name__
        elif str(e).startswith("No speech"):
            reason = "empty-audio"
        elif str(e).startswith("Unexpected speech"):
            reason = "invalid-pcm"
        elif not isinstance(e, ai.CoolingDown) and not os.getenv("GEMINI_API_KEY"):
            reason = "missing-configuration"
        headers["X-Voice-Error"] = reason
        if ai.voice_delay():
            headers["Retry-After"] = str(ai.voice_delay())
        app.logger.warning(
            "Speech failed reason=%s retry_seconds=%s",
            reason,
            getattr(e, "seconds", None),
        )
    if isinstance(e, ai.CoolingDown):
        return {"error": str(e)}, 429, {**headers, "Retry-After": str(e.seconds)}
    return {"error": str(e)}, 503, headers


def events(items):
    @stream_with_context
    def encode():
        try:
            for item in items:
                yield json.dumps(item, ensure_ascii=False) + "\n"
        except ai.Problem as error:
            app.logger.warning(
                "Stream interrupted endpoint=%s reason=%s status=%s",
                request.path,
                error.reason,
                error.status,
            )
            item = {"error": str(error)}
            if error.status:
                item.update(status=error.status, reason=error.reason)
            if isinstance(error, ai.CoolingDown):
                item["retry_in"] = error.seconds
            yield json.dumps(item) + "\n"

    return Response(
        encode(), mimetype="application/x-ndjson", headers={"X-Accel-Buffering": "no"}
    )


def audio_events(text):
    models = []
    for pcm in ai.stream_audio(text, models.append):
        if models:
            yield {"voice_model": models.pop()}
        yield {"pcm": base64.b64encode(pcm).decode("ascii")}
    yield {"done": True}


def binary_audio(text):
    """Stream length-prefixed PCM. Zero ends a successful stream. EOF alone indicates interruption."""
    started = time.perf_counter()
    models = []
    pcm = ai.stream_audio(text, models.append)
    first = next(pcm)
    headers = {
        "X-Voice-Model": models[0] if models else "device",
        "X-Accel-Buffering": "no",
        "Server-Timing": f"tts;dur={(time.perf_counter() - started) * 1000:.2f}",
    }

    def frames():
        try:
            yield len(first).to_bytes(4, "little") + first
            for data in pcm:
                yield len(data).to_bytes(4, "little") + data
            yield bytes(4)
        except ai.Problem as error:
            app.logger.warning(
                "Audio stream interrupted after playback began status=%s",
                getattr(error.__context__, "code", None),
            )
            return
        finally:
            pcm.close()

    return Response(frames(), mimetype="application/x-teddy-pcm", headers=headers)


def conversation(q, room, stream, clip=None):
    db = mem.db()
    start = time.perf_counter()
    origin = start
    timings = {}

    def mark(name):
        timings[name] = round((time.perf_counter() - origin) * 1000, 2)

    mark("memoryStart")
    version = mem.revision()
    on = mem.enabled()
    if clip and on:
        # A transcript is needed before selecting relevant opt-in memories.
        mark("recognitionStart")
        with ai.single_request("hear", *clip):
            q = ai.hear(*clip)
        mark("recognitionDone")
        if not q:
            raise ai.Problem("I missed that. Tap the mic and try again.")
        yield {"heard": q}
        clip = None
        start = time.perf_counter()
        mark("memoryStart")
    args = (mem.history(room, 6), q, mem.relevant(q) if on else [], on)
    memory_ms = round((time.perf_counter() - start) * 1000, 2)
    mark("memoryDone")
    if clip:
        mark("recognitionStart")
    for answer in (
        ai.stream_chat(*args, clip=clip, mark=mark) if stream else [ai.chat(*args)]
    ):
        if "partial" in answer or "heard" in answer:
            yield answer
            continue
        if clip:
            q = answer["transcript"].strip()
        with db:
            db.execute("begin immediate")
            if (
                mem.revision() != version
                or not db.execute(
                    "select 1 from sessions where token=? and expires>?",
                    (session["private"], time.time()),
                ).fetchone()
            ):
                raise ai.Problem("Chat changed. Please try again.")
            note = answer.pop("memory").strip()
            db.execute(
                "insert into turns(room,q,a) values(?,?,?)", (room, q, answer["reply"])
            )
            if on and note and mem.enabled():
                db.execute("insert or ignore into notes(note) values(?)", (note,))
        if stream:
            answer["memory_ms"] = memory_ms
            answer["timing"] = timings
        yield answer
        return


@app.post("/api/<action>")
def api(action):
    auth.guard(action)
    stream = request.headers.get("Accept") == "application/x-ndjson"
    if action == "hear":
        if request.mimetype not in (
            "audio/webm",
            "audio/mp4",
            "audio/ogg",
            "audio/wav",
        ):
            abort(400)
        lang = request.args.get("lang", "auto")
        if lang not in ("auto", "bn", "hi", "en"):
            abort(400)
        audio = request.get_data()
        if not audio:
            abort(400)
        if stream:
            room = request.headers.get("X-Room", "")
            if not re.fullmatch("[a-zA-Z0-9-]{1,36}", room):
                abort(400)
            return events(conversation("", room, True, (audio, request.mimetype, lang)))
        with ai.single_request("hear", lang, audio):
            return {"text": ai.hear(audio, request.mimetype, lang)}
    data = request.get_json()
    if not isinstance(data, dict):
        abort(400)

    def field(key, n):
        s = data.get(key)
        if not isinstance(s, str) or not s.strip() or len(s) > n:
            abort(400)
        return s

    if action == "wake":
        names = ("sanjida," + os.getenv("ALIASES", "")).casefold().split(",")
        if field("name", 80).strip().casefold() not in [n.strip() for n in names]:
            return {"awake": False}
        private = auth.active()
        session["awake"] = True
        return {"awake": True, "private": private}
    if action == "login":
        auth.login(field("password", 256))
    elif action == "logout":
        auth.logout()
    elif action == "speak":
        if request.headers.get("Accept") == "application/x-teddy-pcm":
            return binary_audio(field("text", 3000))
        if stream:
            return events(audio_events(field("text", 3000)))
        return Response(
            ai.speak(field("text", 3000)), mimetype="application/octet-stream"
        )
    else:
        db = mem.db()
        with db:
            if action in ("erase", "delete", "clear", "edit", "forget", "toggle"):
                db.execute("update revision set version=version+1")
            if action in ("history", "delete", "chat"):
                room = field("room", 36)
                if not re.fullmatch("[a-zA-Z0-9-]+", room):
                    abort(400)
                if action == "history":
                    return {"turns": mem.history(room)}
                if action == "delete":
                    db.execute("delete from turns where room=?", (room,))
                if action == "chat":
                    q = field("text", 2000).strip()
                    items = conversation(q, room, stream)
                    return events(items) if stream else next(items)
            elif action == "list":
                return {
                    "enabled": mem.enabled(),
                    "notes": db.execute("select id,note from notes").fetchall(),
                    "rooms": db.execute(
                        "select room,substr(q,1,40) from turns where id in (select min(id) from turns group by room) order by id desc"
                    ).fetchall(),
                }
            elif action == "toggle" and type(data.get("on")) is bool:
                db.execute("update prefs set enabled=?", (data["on"],))
            elif action == "clear":
                db.execute("delete from notes")
            elif action == "erase":
                db.execute("delete from turns")
            elif action in ("edit", "forget") and type(data.get("id")) is int:
                if action == "edit":
                    db.execute(
                        "update or ignore notes set note=? where id=?",
                        (field("text", 200), data["id"]),
                    )
                else:
                    db.execute("delete from notes where id=?", (data["id"],))
            else:
                abort(400)
    return {"ok": True}


if __name__ == "__main__":
    import sys
    import threading
    import urllib.request
    import webbrowser

    from waitress import create_server

    check = "--check" in sys.argv
    server = create_server(app, host="127.0.0.1", port=0 if check else 5050)
    url = f"http://127.0.0.1:{server.effective_port}/"
    if check:
        threading.Thread(target=server.run, daemon=True).start()
        for page in ["health", "", "static/js/main.js", "static/audio/welcome.wav"]:
            with urllib.request.urlopen(url + page, timeout=5) as response:
                assert response.status == 200
                response.read()
        print("Startup check passed")
    else:
        print(url)
        if "--open" in sys.argv:
            webbrowser.open(url)
        server.run()
