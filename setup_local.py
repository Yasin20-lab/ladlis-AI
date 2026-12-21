from dotenv import dotenv_values, set_key
from werkzeug.security import generate_password_hash
import secrets
import getpass
import sys

cfg = dotenv_values(".env", interpolate=False)
if not cfg.get("SECRET_KEY"):
    set_key(".env", "SECRET_KEY", secrets.token_urlsafe(48))
if not cfg.get("TEDDY_HASH") or "--reset" in sys.argv:
    while True:
        pw = getpass.getpass("Choose a private passphrase (12-128 characters): ")
        if (
            12 <= len(pw) <= 128
            and pw.strip()
            and pw == getpass.getpass("Confirm passphrase: ")
        ):
            break
        print("Please retry.")
    set_key(".env", "TEDDY_HASH", generate_password_hash(pw))
    if "--reset" in sys.argv:
        set_key(".env", "SECRET_KEY", secrets.token_urlsafe(48))
if not cfg.get("GEMINI_API_KEY"):
    print("Add GEMINI_API_KEY to .env before chatting.")
