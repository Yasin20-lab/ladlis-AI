"""HTTPS on loopback. Only --live uses real Gemini chat and Chrome recognition.
All inputs are synthetic. No real microphone, existing chats or live TTS requests.
"""

import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile
import threading
import time
import wave
from types import SimpleNamespace
from unittest.mock import patch
from werkzeug.security import generate_password_hash
from werkzeug.serving import make_server
from google.genai import types

LIVE = "--live" in sys.argv
calls = []


def fixture(model, contents, config):
    if config.get("response_modalities") == ["AUDIO"]:
        assert model == "gemini-3.8-flash-tts"
        assert (
            config["speech_config"]["voice_config"]["prebuilt_voice_config"][
                "voice_name"
            ]
            == "Leda"
        )
        calls.append("Leda")
        with wave.open("static/audio/welcome.wav", "rb") as f:
            assert f.getparams()[:3] == (1, 2, 24000)
            audio = f.readframes(18000)
        for i in range(0, len(audio), 12000):
            yield types.GenerateContentResponse(
                candidates=[
                    types.Candidate(
                        content=types.Content(
                            parts=[
                                types.Part.from_bytes(
                                    data=audio[i : i + 12000],
                                    mime_type="audio/l16;rate=24000",
                                )
                            ]
                        )
                    )
                ]
            )
        return
    part = contents[-1]["parts"][0]
    spoken = not isinstance(part, dict)
    if spoken:
        assert part.inline_data.data and part.inline_data.mime_type.startswith("audio/")
        q = "তুমি কেমন আছো?"
    else:
        q = part["text"]
    lang, reply, speech = {
        "तुम कैसे हो?": ("hi", "मैं ठीक हूँ! तुम कैसी हो?", ""),
        "তুমি কেমন আছো?": ("bn", "আমি ভালো আছি। তুমি কেমন আছো?", ""),
        "Aaj amar mood bhalo nei.": (
            "bn",
            "Ami achi, yaar! Want a hug?",
            "আমি আছি, यार! Want a hug?",
        ),
        "Aaj mood kaisa hai?": ("hi", "Mast hai! Tum batao?", "मस्त है! तुम बताओ?"),
        "Amar mon kharap.": ("bn", "Ami achi. Bolo?", "আমি আছি। বলো?"),
    }[q]
    calls.append("audio" if spoken else lang)
    body = {
        "language": lang,
        "reply": reply,
        "speech_text": speech,
        "voice_style": "bright",
        "emotion": "happy",
        "animation": "wave",
        "optional_surprise": "none",
        "memory": "",
    }
    if spoken:
        body = {"transcript": q, **body}
    raw = json.dumps(body, ensure_ascii=False)
    for i in range(0, len(raw), 17):
        yield SimpleNamespace(text=raw[i : i + 17])


with tempfile.TemporaryDirectory(dir="database") as tmp:
    pw = secrets.token_urlsafe(26)
    os.environ.update(
        DATABASE=str(Path(tmp) / "test.db"),
        PRODUCTION="1",
        SECRET_KEY=secrets.token_hex(32),
        TEDDY_HASH=generate_password_hash(pw),
    )
    if not LIVE:
        os.environ["GEMINI_API_KEY"] = ""
    from app import app, ai

    original = ai.client

    def client(model):
        if LIVE:
            assert model in ("gemini-3.5-flash-lite", "gemini-3.1-flash-lite")
            return original(model)
        return SimpleNamespace(models=SimpleNamespace(generate_content_stream=fixture))

    if LIVE:
        ai._cooldown[ai.voice_model()] = time.monotonic() + 3600
    with patch.object(ai, "client", client):
        server = make_server("127.0.0.1", 0, app, threaded=True, ssl_context="adhoc")
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            subprocess.run(
                [
                    "node",
                    "tests/stability.cjs",
                    str(server.server_port),
                    "live" if LIVE else "fixture",
                ],
                input=pw,
                text=True,
                check=True,
            )
            if not LIVE:
                assert calls == [
                    x
                    for lang in ["hi", "bn", "bn", "hi", "bn", "audio"]
                    for x in [lang, "Leda"]
                ], calls
        finally:
            server.shutdown()
            server.server_close()
            print("requests", ai.usage(), flush=True)
