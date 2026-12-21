"""Local HTTPS only. Temporary database, test cookie secret, disabled API key."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from werkzeug.security import generate_password_hash

with TemporaryDirectory(dir="database") as tmp:
    os.environ.update(
        GEMINI_API_KEY="",
        TEDDY_HASH=generate_password_hash("temporary-test"),
        SECRET_KEY=os.urandom(32).hex(),
        DATABASE=str(Path(tmp) / "mobile.sqlite"),
        PRODUCTION="1",
    )
    from app import app

    app.run(host="127.0.0.1", port=5052, ssl_context="adhoc")
