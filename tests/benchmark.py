"""Real-provider QA. Isolated ephemeral profile. No microphone or private chat data."""

import os, tempfile, sys, secrets, subprocess, threading, time, json
from pathlib import Path
from dotenv import load_dotenv
from waitress import create_server
from werkzeug.security import generate_password_hash
from google.genai.models import Models

load_dotenv(interpolate=False)
tag = sys.argv[1]
assert tag.isalnum()
out = Path(".cache") / ("bench-" + tag + ".jsonl")
out.parent.mkdir(exist_ok=True)
original = Models.generate_content_stream


def instrument(self, *args, **kw):
    start = time.perf_counter()
    model = kw["model"]
    first = 0
    code = 200
    try:
        for chunk in original(self, *args, **kw):
            if not first:
                first = time.perf_counter()
            yield chunk
    except Exception as exc:
        code = getattr(exc, "code", 0)
        raise
    finally:
        record = dict(
            model=model,
            ms=round((time.perf_counter() - start) * 1000, 2),
            first=round((first - start) * 1000, 2) if first else None,
            status=code,
        )
        if hasattr(current, "entry"):
            current.entry.append(record)


Models.generate_content_stream = instrument
current = threading.local()
with tempfile.TemporaryDirectory(dir="database") as tmp:
    password = secrets.token_urlsafe(32)
    os.environ.update(
        DATABASE=str(Path(tmp) / "bench.db"),
        TEDDY_HASH=generate_password_hash(password),
        SECRET_KEY=secrets.token_hex(32),
        PRODUCTION="0",
    )
    from app import app

    lock = threading.Lock()
    log = out.with_suffix(".server")
    log.write_text("")

    def traced(env, respond):
        current.entry = []
        start = time.perf_counter()
        result = app(env, respond)
        try:
            yield from result
        finally:
            result.close()
            if current.entry:
                row = dict(
                    case=env.get("HTTP_X_BENCH"),
                    endpoint=env["PATH_INFO"],
                    duration=round((time.perf_counter() - start) * 1000, 2),
                    calls=current.entry,
                )
                with lock, log.open("a") as f:
                    print(json.dumps(row), file=f)

    server = create_server(traced, host="127.0.0.1", port=0, threads=6)
    threading.Thread(target=server.run, daemon=True).start()
    try:
        subprocess.run(
            ["node", "tests/benchmark.cjs", str(server.effective_port), str(out)],
            input=password,
            text=True,
            check=True,
        )
    finally:
        server.close()
        if os.getenv("TEDDY_SMALL"):
            from services import ai

            print(ai.usage())
