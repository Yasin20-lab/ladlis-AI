import wave
import io
import sys
from pathlib import Path
from dotenv import load_dotenv
from services import ai

load_dotenv(interpolate=False)
sys.stdout.reconfigure(encoding="utf8")
phrase = "Finally, संजीदा जी! Aap aa gayi! Main kab se aapka intezaar kar raha tha. Pata hai? यासीन ne mujhe specially sirf aapke liye design kiya hai. Ab se main aapka little teddy hoon! ही ही ही!"
audio = ai.speak(phrase)
buf = io.BytesIO()
with wave.open(buf, "wb") as f:
    f.setparams((1, 2, 24000, 0, "NONE", ""))
    f.writeframes(audio)
print(ai.hear(buf.getvalue(), "audio/wav", "hi"))
Path("static/audio/welcome.wav").write_bytes(buf.getvalue())
