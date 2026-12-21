# Voice and latency checks

Live QA on Windows used a temporary SQLite database and a temporary password. The six requested prompts were typed in desktop Chrome and fed back as generated speech through MediaRecorder at 390 × 844. The recording source was a Web Audio stream. No human microphone, speakers, Bluetooth headset or physical handset was tested.

## Typed messages

Times in seconds. The baseline measures full Gemini text and complete audio generation at the backend, before playback. The streaming run measures first rendered reply text and first non-silent signal in Chrome after sending. Model availability, reply length, context, and transport differed. This is an observed comparison, not a controlled speedup or guarantee.

| Input | Baseline text | Baseline audio ready | First streamed text | Streamed sound | Animation |
| --- | ---: | ---: | ---: | ---: | --- |
| Aaj mera mood accha nahi hai. | 1.41 | 5.49 | 1.50 | 4.28 | hug |
| Teddy, how are you today? | 3.32 | quota | 1.33 | 3.02 | smile |
| তুমি কেমন আছো? | 1.37 | 4.20 | 1.20 | 2.97 | wave |
| Amar mon kharap. | 1.49 | 12.20 | 1.12 | 3.79 | hug |
| Teddy, tum itne cute kyun ho? | 1.44 | quota | 1.30 | 3.04 | blush |
| Aaj amar mood bhalo nei. | 1.13 | quota | 1.32 | 2.93 | hug |

The original gemini-3.8-flash-tts model remains first. All six successful streamed samples used Leda on gemini-3.1-flash-tts-preview after provider failures. First audio data took 1.00–2.18 s from the speech request, followed by 0.33–0.42 s to measurable sound. Device recognition, Web Speech start events, and having a real sound card routed to an audible speaker are separate things. No claim is made about heard pronunciation.

## Voice input

The original quick tap with a 300 ms simulated permission delay left the track ended and waveform hidden. Retesting showed a live input, waveform and a nonempty audio payload on second tap. The cancellation test saw no extra upload. The permission denial test displayed recovery instructions.

With separate recognition, sample recordings ran 1.30–2.95 s including the 240 ms test lead-in. End detection and submission took 0.75–0.77 s after the source ended. Recognition took 1.65–2.20 s, chat 0.90–1.32 s, memory lookup on the temporary database 0.22–0.95 ms, speech first bytes 0.99–2.44 s and playback 0.33–0.37 s. Sound started 5.17–7.03 s after the source ended. The six responses produced non-silent audio with the 3.1 Leda fallback. Some spoken words were transcribed differently, including a mixed Bengali phrase recognized as Hindi.

With memory off, transcription and chat now share one request. On a repeat pass all six generated transcripts and text replies, with full responses in 2.10–2.45 s from upload. The mixed sample was recognized as Bengali on this pass. The first three speech models reached quota, so English fell back to device speech and five cases reported no voice. After adding a final same-voice Gemini 2.5 reserve, all five affected cases produced a non-silent signal on retest. That reserve was much slower. Availability of each fallback depends on quota and model access.

| Spoken sample | Time from clip end to playback | Playback evidence | Reaction |
|---|---:|---|---|
| Hindi | 9.77 s | 2.5 Leda signal | hug |
| English | 3.43 s | device en-US speech start and end events | smile |
| Bengali | 8.26 s | 2.5 Leda signal | smile |
| Roman Bangla sample | 7.19 s | 2.5 Leda signal | hug |
| Hinglish | 7.05 s | 2.5 Leda signal | blush |
| Mixed | 10.16 s | 2.5 Leda signal | hug |

These are successful attempts across runs, not a single uninterrupted pass. The mixed voice retest returned a Bengali reply to a phonetic transcription in Devanagari. The Hinglish recording got a Hindi answer. Exact script and code switching remain variable. Microphone, perception of voice quality, pronunciation and real Bluetooth routing still need human verification.

The tests use real service calls with costs and rate limits. Reproduction instructions are in the README.
