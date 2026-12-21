# Browser voice and Replay verification

Windows, 21 December 2026. The earlier Gemini server trace showed HTTP 429 for gemini-3.8-flash-tts. The local daily cooldown was still active during this check. No live provider requests were made for these tests.

## Reproduction

Using a fixed English reply and reproducing that 429 in the browser, the previous build displayed the resting message. Instrumentation recorded zero calls to speechSynthesis.speak for both the reply and Replay in Chrome desktop, Chrome touch emulation and Edge desktop. All three listed Microsoft David, Mark and Zira in en-US. The old picker discarded all three automatically, and imposed extra script restrictions on mixed speech.

## After the fix

The final browser run used the same HTTP 429 fixture and real Windows synthesis with Microsoft Zira. Each browser had seven start and end event pairs across English, Replay, Hindi, Bengali, Roman Bangla, Hinglish and mixed script. Each sent one simulated speech request in total. No further requests went to the speech endpoint during the simulated one-hour pause. Developer console messages reported the 429, remaining time, voice selection and speech events.

| Browser | First English start | Replay start | Other five starts | Completed |
|---|---:|---:|---:|---:|
| Chrome desktop | 885 ms | 64 ms | 45–67 ms | 7/7 |
| Chrome touch emulation at 390 × 844 | 276 ms | 59 ms | 43–48 ms | 7/7 |
| Edge desktop | 470 ms | 92 ms | 62–89 ms | 7/7 |

Times are measured from the browser speech call to its start event, excluding chat generation. Playback ended roughly 1.9–3.3 seconds after each call. The automated sandbox initially prevented Windows speech synthesis and returned synthesis-failed for all installed voices. The results above used a browser with Windows speech access.

The machine offered only English voices. Hindi and Bengali used the Roman text or the local pronunciation approximation. Matching native voices were tested separately with simulated browser voices. These checks establish routing and browser playback events. They cannot certify pronunciation, perceived character, sound from the physical speakers, or physical mobile browser behavior. The existing Gemini Leda settings and welcome audio were retained. No billing was enabled.

Run node tests/browser_voice.cjs with the local app on port 5050, or set TEDDY_URL to the local test site. Playwright intercepts every API request. The test needs a functioning OS speech engine. The HTTPS fixture and tests/hybrid.cjs cover injected language-specific voices, ordered script changes, error recovery and cached sample playback. The developer console filter is [Teddy voice]. Include debug messages to see start and end events.
