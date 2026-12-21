import time
import sys
from dotenv import load_dotenv
from services import ai

load_dotenv(interpolate=False)
sys.stdout.reconfigure(encoding="utf8")
for q in [
    "তুমি কেমন আছো?",
    "Amar mon kharap",
    "तुम कौन हो?",
    "Aaj mera mood mast hai, dance karein?",
    "What makes the sky blue?",
    "Ami today একদম tired yaar, kya karu?",
]:
    t = time.monotonic()
    try:
        a = ai.chat([], q, [], False)
        print(
            q,
            a["reply"],
            a["language"],
            a["animation"],
            round(time.monotonic() - t, 2),
            flush=True,
        )
    except ai.Problem as e:
        print(e, type(e.__context__).__name__)
        continue
try:
    import io
    import wave

    audio = ai.speak("আমি তোমার ছোট্ট টেডি। তুমি কেমন আছো?")
    print("speech bytes", len(audio))
    b = io.BytesIO()
    with wave.open(b, "wb") as w:
        w.setparams((1, 2, 24000, 0, "NONE", ""))
        w.writeframes(audio)
    print(ai.hear(b.getvalue(), "audio/wav", "bn"))
except ai.Problem as e:
    print(e)
