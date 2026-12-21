from dotenv import load_dotenv

load_dotenv(interpolate=False)
from services import ai
import os
import sys

sys.stdout.reconfigure(encoding="utf8")
try:
    c = ai.genai.Client(
        api_key=os.environ["GEMINI_API_KEY"], http_options={"timeout": 15000}
    )
    print([m.name for m in c.models.list() if "flash" in m.name][:35])
except Exception as e:
    print(type(e).__name__, getattr(e, "code", None))
