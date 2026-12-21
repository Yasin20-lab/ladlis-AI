# Little Teddy

A personal gift from Yasin to Sanjida. The room, fonts, procedural Three.js bear and welcome audio load locally. Chat uses Gemini. No analytics, admin inbox or automatic sharing.

## Open the gift on Windows

1. Double-click **Start_Teddy.bat** from this folder. This workspace already includes a local Python environment. For a fresh clone install Python 3.12, copy .env.example to .env and set GEMINI_API_KEY privately. The launcher creates a missing environment and installs missing packages. Node is only needed for browser development tests.
2. On first launch choose and confirm a unique 12–128 character private passphrase in the terminal. Typing is hidden. Wait for the browser to open at http://127.0.0.1:5050 and leave the terminal running.
3. Enter Sanjida (any case) to wake Teddy. Enter the passphrase for chats. Share it only with Sanjida through a trusted channel. To change it, stop the server and run `.venv\Scripts\python.exe setup_local.py --reset` from this directory. Restart after editing .env. Ctrl+C stops the server.

Tap nose, cheeks, head, belly or paws. Hold for a hug. Open the gift and tap the sealed envelope to read Yasin’s letter. Find voice, replay hello, memories, privacy and locking behind the three dots. Use Our chats to resume, start or delete conversations. Tap a saved memory to edit. Clearing chats and clearing memories are separate actions.

## Speech and configuration

Tap the mic once and speak. With Gemini recognition a short pause submits the clip. Tap again to finish manually, or hold while talking and release. Stop cancels capture. Allow microphone access on HTTPS or localhost. Pick the laptop, Bluetooth or phone input in your operating system or browser. Clips stop after 20 seconds.

Open **••• → Voice & movement** to adjust speech. Auto uses the browser’s supported preferred language. For native recognition choose English, Hindi, Bangla (Bangladesh) or Bangla (India) manually if needed. Native recognition shows interim results where available and submits the final transcript once. The browser may send audio to its own speech service. The first microphone tap explains this. On compatible desktop Chromium the app passes a single microphone track. Phones let the browser own the microphone. When recognition is unavailable or fails, the next tap can offer Gemini mic. Typing always remains available.

**Gemini mic** explicitly sends recordings through the authenticated server to Google for multilingual recognition. The server stores no recordings. With memory off, one Gemini call can transcribe and answer. With memory on, Teddy first gets the transcript to select relevant notes. Speech output has a separate preference.

Teddy listens for the browser voice list to load or change. For an override, choose a voice, tap **Hear sample**, then **Use this voice**. Choices are per language and last until refresh. A preferred or explicitly childlike matching voice can start on the first meaningful sentence. **Prefer original Leda** requests Gemini first. Ordinary device voices are also eligible as automatic fallbacks, even if their names give no indication of age. The browser ranks them by language, voice name, quality hints and locality. Native Hindi retains pitch 1.14 or 1.27 for bright delivery and rate 1 or 0.9 for gentle delivery. The original Gemini configuration remains Leda on gemini-3.8-flash-tts and 24 kHz mono PCM.

When Leda is on cooldown the chat response carries the wait time, so the browser can go straight to device speech. An explicit HTTP 429 also starts a browser cooldown. Replay follows the same policy, refreshes voices and can use cached PCM. The bundled welcome plays independently of quota. If one device voice fails before starting, another matching voice may be tried. Speech already in progress is never automatically restarted. The mouth follows PCM levels or native speech events with approximate movement between events.

Mixed writing systems are handled in order. Romanized Hindi and Bangla have pronunciation text in the original chat response. On a machine missing an Indic voice, after cloud failure Teddy can use the original Latin spelling or approximate it locally for an English voice. This is less accurate than native speech. No translation API or downloaded models are involved. Without a working voice the text stays readable.

To diagnose playback, filter the browser developer console for `[Teddy voice]` and include debug messages. Look for the voice inventory, Leda response status or cooldown, native speak, start, end and engine errors. Server warnings carry a reason and retry duration. These diagnostics omit chat content and credentials. See [voice fallback checks](tests/voice-fallback.md).

Use an owner-controlled [Gemini free-tier project](https://ai.google.dev/gemini-api/docs/pricing) with billing disabled. The web app cannot check billing from an API key. The recipient needs only a browser and the shared passphrase. No recipient account, key, model installation or subscription is required. Keep billing off. Free-tier access and availability can change.

Set GEMINI_MODEL (default gemini-3.5-flash-lite), TTS_MODEL (gemini-3.8-flash-tts), ALIASES (comma-separated), DATABASE (writable SQLite path), SECRET_KEY (random cookie signing key) and TEDDY_HASH (Werkzeug password hash). Keep PRODUCTION=0 locally. Edit configuration/personality.txt to change how Teddy talks. Keep proxy buffering off. One shared client serves the process. Concurrent identical generation requests are suppressed. A provider 429 pauses that model across requests, including speech replay. The server respects Retry-After and RetryInfo, with a three-minute default and [Pacific midnight for daily limits](https://ai.google.dev/gemini-api/docs/rate-limits). Windows hosts without time zone data use 08:00 UTC. Model names and reset times are kept beside SQLite. No key rotation, polling or retries on quota errors. The next request after a 503 can use GEMINI_OVERLOAD_MODEL for 45 seconds. Leave that variable empty to disable it. A missing TTS model (404) can use the existing backup Leda models. Leave TTS_FALLBACK_MODEL empty to disable that option. Counts in services.ai.usage() are process-local attempts. They do not track billing.

## Privacy

This is one shared private account. The name and welcome are public to anyone with access to the site. Signed cookies expire after four hours of inactivity. Lock chats when leaving. Never commit .env, databases, private logs or backups. Rotate exposed keys. Keep the computer and hosting account secure. SQLite contains readable text. Host administrators and backups can retain access. Deleting here does not remove provider records or backups.

The current message, up to six prior turns in that chat and up to five matched notes when enabled are sent to Google. Optional memory starts off. It uses model-suggested notes and keyword matching, which can miss relevant facts. Turning memory off preserves existing notes but stops new notes and retrieval. Conversation history is stored separately even with memory off. The viewer shows the latest 100 turns. The server does not save microphone recordings. Avoid sensitive information. Review the provider's current data terms and billing before use.

## Deployment when authorized

Use a private GitHub repository named LittleTeddy. Inspect staged files for secrets before pushing. Include database/.gitkeep, static assets and vendor licenses. Use Render Blueprint with render.yaml. Supply GEMINI_API_KEY and the generated TEDDY_HASH value from .env without surrounding quotes. Render generates SECRET_KEY. Use PRODUCTION=1 and HTTPS. Check /health. A private repo does not restrict access to a hosted web page. Use an additional access gateway if the entire gift must be private.

The blueprint uses one free web instance and no disk. [Render Free](https://render.com/docs/free) can sleep. A cold start can take substantially longer than a warm reply. Its ephemeral filesystem loses SQLite chats, memories, session records and model cooldowns on sleep, restart or redeploy. The app warns about this in Privacy on the default free deployment. Local SQLite remains durable on the owner’s computer. Do not rely on the free instance as the only copy of important information. No external storage service is configured. The launcher does not publish the website.

## Checks

From the project folder in PowerShell run

```powershell
.\Start_Teddy.bat --check
.venv\Scripts\python.exe -m unittest discover -s tests
```

For Edge tests, install the dev packages using npm ci if needed. Run `$env:PYTHONPATH='.'; .venv\Scripts\python.exe tests/local.py` in one terminal, then `node tests/browser.cjs` in another. The fixture uses a separate database, a test-only passphrase and disabled API key. Keep it on loopback. Expected failed requests exercise recovery. Microphone input and transcription are simulated. For live samples run `.venv\Scripts\python.exe live_test.py` (uses Google API quota). check_live.py lists available Flash models.

To run a complete live Bengali audio check in Edge, set `$env:PYTHONPATH='.'` and run `.venv\Scripts\python.exe tests/voice_live.py`. This uses Gemini quota for a synthetic question, transcription, chat, and speech. It feeds synthetic audio into the browser without opening a real microphone, uses a temporary database and checks that playback starts and the two messages appear in history.

For Chrome, run node tests/click.cjs with the same test fixture for permission, tap and cancellation checks. For the six live samples, set PYTHONPATH to the project directory, run tests/samples.py with the project interpreter and set TEDDY_MATRIX=1 before running tests/voice_live.py. These tests use API quota and local synthetic WAVs under .cache. The output times are milliseconds. For combined audio turns stt measures time to the first transcription event, which is included in time to first reply.

For HTTPS checks run the local test fixture with the project on PYTHONPATH and the project interpreter using tests/https_fixture.py. It uses an ad-hoc certificate, a temporary database and no API key. Run node tests/mobile.cjs and node tests/hybrid.cjs against it. The second test uses simulated browser speech APIs and can additionally play local synthetic WAVs if already present. Optional tests/native_probe.cjs sends a synthetic sample to Chrome’s recognition service. SAMPLE_LANG may be en, bn or hi.

Before sharing, listen to the names, test natural speech and mic permissions on the target phone, check typing with the mobile keyboard, and verify persistence after any deployment restart.

Three.js, Nunito and Pacifico licenses are in static/assets.



## Voice diagnostics

The UI has no instrumentation panel. In the browser developer console, run `window.teddyTiming()` after a turn. These in-memory millisecond offsets contain no conversation, credentials or audio. Browser time begins at submission or microphone activation. Server timings use a separate monotonic clock from the beginning of the chat handler. Do not subtract times across clocks. The first token means the first nonempty generated JSON chunk. First visible text excludes schema metadata. For microphone input with memory off, the transcript and answer come from one request. Device speech uses interim recognition results, submitting only the final result. Cloud recognition operates on a complete clip. Audio level is measured in Web Audio. Browser speech only supplies events. Neither confirms physical speaker routing.

`tests/hybrid-results.md` covers the current build. Earlier benchmarks are in `tests/timings.md`. `tests/latency.json` contains only numeric timing and provider status information. Run `node --test tests/segments.mjs` locally and `node tests/queue.cjs` against the isolated fixture described above for incremental sentence, binary framing, interruption and ordering checks. A new run of `tests/benchmark.py newrun` attempts 30 turns. Set TEDDY_SMALL=1 for six. These use Gemini quota. Use the existing synthetic samples or run tests/samples.py first, set PYTHONPATH to the project folder and use the project interpreter. It requires Chrome and Playwright. Only run when quota permits. Reports are based on named before and after runs in .cache. No real microphone is opened for these tests.
