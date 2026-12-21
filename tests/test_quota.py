import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from services import ai


class ProviderError(Exception):
    def __init__(self, code, header=""):
        self.code = code
        self.response = SimpleNamespace(headers={"Retry-After": header})
        self.details = {"error": {"details": [{"retryDelay": "4.5s"}]}}


class Quota(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.object(ai, "_quota_path", None))
        self.enterContext(patch.dict(ai._limits, {}, clear=True))
        for state in (ai._cooldown, ai._usage, ai._missing, ai._overloaded):
            self.enterContext(patch.dict(state, {}, clear=True))
        self.enterContext(
            patch.dict(
                ai.os.environ,
                {
                    "GEMINI_MODEL": "gemini-a",
                    "GEMINI_OVERLOAD_MODEL": "gemini-b",
                    "TTS_MODEL": "gemini-voice",
                },
            )
        )
        self.now = 10
        self.enterContext(patch.object(ai.time, "monotonic", lambda: self.now))
        self.models = self.enterContext(patch.object(ai, "client")).return_value.models

    def test_daily(self):
        e = ProviderError(429)
        e.details["error"]["details"].append(
            {"violations": [{"quotaId": "GenerateRequestsPerDayPerProject"}]}
        )
        self.assertGreaterEqual(ai._wait_seconds(e), 4.5)

    def test_voice_limit(self):
        stream = self.models.generate_content_stream
        stream.side_effect = ProviderError(429, "12")
        for i in range(4):
            with self.assertRaises(ai.CoolingDown) as ctx:
                ai.speak("নমস্কার")
            self.assertEqual(ctx.exception.seconds, 12)
        self.assertEqual(stream.call_count, 1)
        self.assertEqual(ai.usage()["gemini-voice"]["requests"], 1)
        self.now += 13
        with self.assertRaises(ai.CoolingDown):
            ai.speak("Hello")
        self.assertEqual(stream.call_count, 2)

    def test_chat_and_recognition_share_limit(self):
        self.models.generate_content_stream.side_effect = ProviderError(429)
        with self.assertRaises(ai.CoolingDown):
            ai.chat([], "hello", [], False)
        with self.assertRaises(ai.CoolingDown):
            ai.hear(b"voice", "audio/wav", "en")
        self.assertEqual(ai.chat_model(), "gemini-a")
        self.models.generate_content.assert_not_called()
        self.now += 5
        ai.generate("hello")
        self.models.generate_content.assert_called_once()

    def test_next_message_overload(self):
        self.models.generate_content_stream.side_effect = ProviderError(503)
        with self.assertRaises(ai.Problem):
            ai.chat([], "hi", [], False)
        self.assertEqual(
            [
                call.kwargs["model"]
                for call in self.models.generate_content_stream.call_args_list
            ],
            ["gemini-a", "gemini-b"],
        )
        self.assertEqual(ai.chat_model(), "gemini-b")
        self.now += 46
        self.assertEqual(ai.chat_model(), "gemini-a")

    def test_cooldown_reloaded(self):
        with tempfile.TemporaryDirectory() as root:
            db = str(Path(root) / "fixture.sqlite")
            ai.quota_store(db)
            self.models.generate_content_stream.side_effect = ProviderError(429, "88")
            with self.assertRaises(ai.CoolingDown):
                ai.speak("Secret")
            self.assertNotIn("Secret", ai._quota_path.read_text())
            ai._cooldown.clear()
            ai.quota_store(db)
            with self.assertRaises(ai.CoolingDown):
                ai.speak("Another")
            self.models.generate_content_stream.assert_called_once()

    def test_duplicate(self):
        with ai.single_request("speech", "Hello"):
            with self.assertRaises(ai.Problem):
                ai.speak("Hello")
            self.models.generate_content_stream.assert_not_called()
        self.assertFalse(ai._inflight)

    def test_one_overload_failover_and_no_duplicate_output(self):
        import json

        def stream(model, **kwargs):
            if model == "gemini-a":
                yield SimpleNamespace(text='{"language":"en","reply":"Cut off')
                raise ProviderError(503)
            yield SimpleNamespace(
                text=json.dumps(
                    {
                        "language": "en",
                        "reply": "Complete reply",
                        "animation": "invalid",
                    }
                )
            )

        self.models.generate_content_stream.side_effect = stream
        items = list(ai.stream_chat([], "Hello", [], False))
        self.assertEqual(
            [x["reply"] for x in items if "reply" in x], ["Complete reply"]
        )
        self.assertEqual(items[-1]["animation"], "idle")
        self.assertEqual(items[-1]["memory"], "")
        self.assertEqual(self.models.generate_content_stream.call_count, 2)

    def test_truncated_reply_not_committed(self):
        self.models.generate_content_stream.return_value = iter(
            [SimpleNamespace(text='{"language":"bn","reply":"Wait')]
        )
        with self.assertRaises(ai.Problem):
            ai.chat([], "hello", [], False)
        self.assertEqual(self.models.generate_content_stream.call_count, 1)

    def test_transcript_and_invalid_metadata(self):
        import json

        answer = {
            "transcript": "তুমি কেমন আছো?",
            "reply": "ভালো আছি।",
            "language": "bn",
            "memory": "discard me",
            "voice_style": "invalid",
        }
        raw = json.dumps(answer, ensure_ascii=False)
        self.models.generate_content_stream.return_value = iter(
            [SimpleNamespace(text=raw[:17]), SimpleNamespace(text=raw[17:])]
        )
        items = list(
            ai.stream_chat([], "", [], False, clip=(b"mic", "audio/webm", "bn"))
        )
        self.assertEqual(
            [v["heard"] for v in items if "heard" in v], [answer["transcript"]]
        )
        self.assertEqual(items[-1]["reply"], answer["reply"])
        self.assertFalse(items[-1]["memory"])

    def test_speech_recovers_on_same_model(self):
        from google.genai import types

        chunk = types.GenerateContentResponse(
            candidates=[
                types.Candidate(
                    content=types.Content(
                        parts=[
                            types.Part.from_bytes(
                                data=b"12", mime_type="audio/l16;rate=24000"
                            )
                        ]
                    )
                )
            ]
        )
        stream = self.models.generate_content_stream
        stream.side_effect = [ProviderError(429, "10"), iter([chunk])]
        with self.assertRaises(ai.CoolingDown):
            ai.speak("one")
        self.assertEqual(ai.voice_delay(), 10)
        self.assertEqual(ai.chat_model(), "gemini-a")
        self.now += 11
        self.assertEqual(ai.voice_delay(), 0)
        self.assertEqual(ai.speak("two"), b"12")
        self.assertEqual(
            [c.kwargs["model"] for c in stream.call_args_list], ["gemini-voice"] * 2
        )
        self.assertEqual(stream.call_args.kwargs["contents"], "two")
