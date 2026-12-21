"""Opt-in Gemini speech test. Runs with a synthetic utterance, no real mic or chats."""

import os
import secrets
import subprocess
import tempfile
import threading
from pathlib import Path
from waitress import create_server
from werkzeug.security import generate_password_hash

if __name__ == "__main__":
    with tempfile.TemporaryDirectory(dir="database") as tmp:
        password = secrets.token_urlsafe(32)
        os.environ.update(
            DATABASE=str(Path(tmp) / "voice.db"),
            TEDDY_HASH=generate_password_hash(password),
            SECRET_KEY=secrets.token_hex(32),
            PRODUCTION="0",
        )
        from app import app

        server = create_server(app, host="127.0.0.1", port=0)
        threading.Thread(target=server.run, daemon=True).start()
        try:
            subprocess.run(
                [
                    "node",
                    "tests/matrix.cjs"
                    if os.getenv("TEDDY_MATRIX")
                    else "tests/voice_live.cjs",
                    str(server.effective_port),
                ],
                input=password,
                text=True,
                check=True,
            )
        finally:
            server.close()
