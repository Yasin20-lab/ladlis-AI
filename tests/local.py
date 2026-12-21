from app import app, mem
from werkzeug.security import generate_password_hash
import os

os.environ["TEDDY_HASH"] = generate_password_hash("temporary-test")
os.environ["GEMINI_API_KEY"] = ""
app.config.update(DATABASE="database/test.sqlite", SECRET_KEY=os.urandom(32))
with app.app_context():
    mem.init()
app.run(port=5051)
