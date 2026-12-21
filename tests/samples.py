"""Generate only the six fixed QA utterances. Uses API quota; never records a user."""

import wave
import time
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(interpolate=False)


samples = [
    "Aaj mera mood accha nahi hai.",
    "Teddy, how are you today?",
    "তুমি কেমন আছো?",
    "Amar mon kharap.",
    "Teddy, tum itne cute kyun ho?",
    "Aaj amar mood bhalo nei.",
]

from services import ai

if __name__ == "__main__":
    Path(".cache/samples").mkdir(exist_ok=True, parents=True)
    for i, q in enumerate(samples):
        path = Path(f".cache/samples/{i}.wav")
        if path.exists():
            continue
        try:
            result = ai.generate(
                q,
                "gemini-3.8-flash-lite-tts",
                response_modalities=["AUDIO"],
                speech_config={
                    "voice_config": {"prebuilt_voice_config": {"voice_name": "Leda"}}
                },
            )
            pcm = result.candidates[0].content.parts[0].inline_data.data
            with wave.open(str(path), "wb") as f:
                f.setparams((1, 2, 24000, 0, "NONE", ""))
                f.writeframes(pcm)
            print(i, "sample", len(pcm), flush=True)
        except ai.Problem as e:
            print(i, e, flush=True)
        if i < 5:
            time.sleep(21)
