# LittleTeddy hybrid speech checks

Windows desktop, 21 December 2026. Only synthetic questions, isolated test sessions and temporary chat storage were used. Live generation used the existing owner key with billing disabled as confirmed by the owner. The blocked sandbox transport run never reached the provider. No new deployment or paid service was started.

## Live Gemini requests

Six chat requests reached Gemini 3.5 Flash Lite. Three finished and three returned HTTP 503. One speech request reached Gemini 3.8 Flash TTS and returned HTTP 429 for the daily quota. No request was sent to a second speech model. These counts measure attempted calls. Billing units and remaining quota were unavailable.

| Input | First reply text | Outcome |
|---|---:|---|
| Hindi typed | 2.16 s | Completed in 2.22 s. No suitable browser voice and TTS at its daily limit. |
| Bangladeshi Bengali audio | — | 503 on combined transcription and chat. Clip sent 546 ms after the synthetic input ended. |
| Mixed Roman Bangla, Hindi and English | 1.24 s | Interrupted by a 503 after partial text. |
| English typed | 8.53 s | Complete in 8.65 s |
| Hinglish typed | 1.14 s | Complete in 1.31 s with pronunciation text |
| Roman Bangla typed | — | 503 |

The first three rows were measured in Chrome with a mobile viewport. The other three messages were held back by the initial cooldown, then measured directly at the server after the pause with synthesis disabled. The final build chooses the configured free overload model for the next message during a 503 pause. It does not repeat the failed turn or use this path for 429. The overload decision was tested with a simulated provider. Do not compare language speeds from this small sample. No current end-to-end live audio latency could be measured. The 1–2 s typed and 2–3 s spoken targets remain unverified.

## Recognition and playback

Desktop Chrome on loopback HTTPS, using the browser recognition service with one injected WAV followed by silence. Browser microphone capture without a supplied track initially failed with audio-capture on the headless runner. Chromium desktop now uses the [audio track parameter](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/start) where supported. On mobile the browser owns its own input. The table shows the final single-play test. Earlier continuous file inputs looped and delayed silence detection.

| Selected language | Clip end to submit | Transcript |
|---|---:|---|
| English (India) | 885 ms | Harry how are you today |
| Bangla (Bangladesh) | 869 ms | তুমি কেমন আছো |
| Hindi | 874 ms | आज मेरा मूड अच्छा नहीं है |

The English sample began with Teddy. All three produced a final result, submitted automatically and returned to idle. Responses in this recognition test were fixtures. No physical microphone was used.

The test browser exposed three US English voices with no recognized child label. Simulated voices verified dynamic selection, Bangladeshi preference, early native speech, Hindi pitch and rate, Romanized pronunciation text, Hinglish, mixed-script fallback, refusal to auto-select generic voices, error handling and cooldown. Six previously generated Leda Flash Lite WAVs covering Hindi/Hinglish, English, Bengali, Romanized Bengali and mixed phrasing produced a non-silent Web Audio signal in the local fixture. In the final playback run the delays were 123, 74, 57, 56, 60 and 59 ms. These local timings exclude generation and network latency. They do not verify subjective voice quality, pronunciation or output from physical speakers. The original welcome WAV was unchanged.

## Layout and regression checks

- Chrome touch emulation on local HTTPS with a test certificate passed 320, 360, 390, 412 and 430 px widths. Checked the gate, sign-in, chat, reduced keyboard heights, landscape, short landscape, touch hit targets, menu, gift, secure cookies and horizontal overflow. Screenshots were also inspected.
- Desktop Edge passed UI, gift, conversation, simulated recording and error recovery checks. Chrome passed MediaRecorder, cancellation, permission failure, playback order, no duplicate submission and mouth reset checks.
- 17 Python tests, six JavaScript segmentation and framing tests, and the Windows startup check passed.
- No physical Android Chrome, Samsung Internet, iPhone Safari, Bluetooth, real keyboard, real microphone, subjective listening test or public Render deployment was available. Browser voices, recognition service, speech permissions and playback policies differ by device. Try Replay after a blocked start, pick a language manually or enable Gemini mic when native capture is unavailable. Typing remains available.

Free Render storage is temporary. A restart, sleep or redeployment can remove saved chats, sessions, memories and cooldown state. See [Render Free](https://render.com/docs/free). The existing local SQLite database remains on the owner’s computer.
