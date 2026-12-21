import os
import json
import tempfile
import unittest
from unittest.mock import patch
from werkzeug.security import generate_password_hash
from app import app, mem, ai, auth


class Teddy(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.env = patch.dict(
            os.environ,
            {
                "TEDDY_HASH": generate_password_hash("bestie testing"),
                "GEMINI_API_KEY": "",
                "ALIASES": "Sanji",
            },
        )
        # An active real-world quota pause must not affect the mocked SDK.
        self.enterContext(patch.dict(ai._cooldown, {}, clear=True))
        self.enterContext(patch.object(ai, "_quota_path", None))
        self.env.start()
        self.addCleanup(self.env.stop)
        app.config.update(TESTING=True, DATABASE=tmp.name + "/test.sqlite")
        with app.app_context():
            mem.init()
        self.c = app.test_client()
        auth.hits.clear()

    def post(self, path, **data):
        return self.c.post("/api/" + path, json=data, headers={"X-Teddy": "1"})

    def login(self):
        self.assertTrue(self.post("wake", name="SanJiDa").json["awake"])
        self.assertEqual(self.post("login", password="bestie testing").status_code, 200)

    def test_isolation(self):
        self.assertEqual(self.c.post("/api/wake", json={}).status_code, 403)
        self.assertFalse(self.post("wake", name="wrong").json["awake"])
        self.assertTrue(self.post("wake", name="SANJI").json["awake"])
        self.assertEqual(self.post("login", password="bad").status_code, 401)
        for path in (
            "history",
            "list",
            "chat",
            "speak",
            "erase",
            "delete",
            "toggle",
            "hear",
        ):
            self.assertEqual(self.post(path).status_code, 401)
        self.login()
        old = self.c.get_cookie("session").value
        self.post("logout")
        self.assertEqual(self.post("list").status_code, 401)
        self.c.set_cookie("session", old)
        self.assertEqual(self.post("list").status_code, 401)

    def test_relevant_memory(self):
        with app.app_context():
            with mem.db() as conn:
                conn.executemany(
                    "insert into notes(note) values(?)",
                    [
                        ("Birthday is March 2",),
                        ("My favorite color is peach",),
                        ("Favorite flower is lily",),
                    ],
                )
            for msg in (
                "আমার প্রিয় রং কী?",
                "Mera rang?",
                "Amar priyo rong?",
                "My favourite colour?",
            ):
                self.assertEqual(mem.relevant(msg), ["My favorite color is peach"])
            self.assertEqual(mem.relevant("How are you?"), [])

    def test_failures(self):
        self.login()
        self.assertEqual(self.post("chat", room="a", text="a" * 2001).status_code, 400)
        self.assertEqual(self.post("chat", room="x'--", text="a").status_code, 400)
        self.assertEqual(self.post("chat", room="a", text="hello").status_code, 503)
        self.assertEqual(self.post("list").json["rooms"], [])
        self.assertIn(
            "frame-ancestors 'none'", self.c.get("/").headers["Content-Security-Policy"]
        )

    def test_allowlist(self):
        with self.assertRaises(ValueError):
            ai.Reply(
                reply="hi",
                speech_text="",
                language="en",
                emotion="happy",
                animation="javascript:alert(1)",
                optional_surprise="none",
                voice_style="soft",
                memory="",
            )

    def streaming(self, path, **data):
        response = self.c.post(
            "/api/" + path,
            json=data,
            headers={"X-Teddy": "1", "Accept": "application/x-ndjson"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("no-store", response.headers["Cache-Control"])
        return [json.loads(line) for line in response.data.splitlines()]

    @patch("services.ai.stream_chat")
    def test_stream_storage(self, mock):
        self.login()
        mock.return_value = iter(
            [
                {"partial": "হে", "language": "bn"},
                {"reply": "হে বন্ধু", "memory": "", "language": "bn"},
            ]
        )
        rows = self.streaming("chat", room="a", text="Hi")
        self.assertEqual(rows[0]["partial"], "হে")
        self.assertIn("memory_ms", rows[-1])
        self.assertEqual(
            self.post("history", room="a").json["turns"], [["Hi", "হে বন্ধু"]]
        )
        mock.side_effect = ai.Problem("Quota reached")
        self.assertEqual(
            self.streaming("chat", room="a", text="Hi")[0]["error"], "Quota reached"
        )
        self.assertEqual(len(self.post("history", room="a").json["turns"]), 1)

    @patch("services.ai.stream_audio")
    def test_audio_protocol(self, mock):
        self.login()
        mock.return_value = iter([b"\x00\x02", b"\x08\x09"])
        self.assertEqual(
            self.streaming("speak", text="Hi"),
            [{"pcm": "AAI="}, {"pcm": "CAk="}, {"done": True}],
        )
        mock.side_effect = ai.Problem("Voice limit")
        self.assertEqual(self.streaming("speak", text="Hi"), [{"error": "Voice limit"}])

    def test_languages(self):
        for lang, q in [
            ("bn", "Amar mon kharap."),
            ("bn", "Aaj amar mood bhalo nei."),
            ("hi", "Aaj mera mood accha nahi hai."),
            ("en", "Teddy, how are you today?"),
            ("hi", "Teddy, tum itne cute kyun ho?"),
            ("bn", "তুমি কেমন আছো?"),
        ]:
            self.assertIn("language=" + lang, ai.language_hint(q))

    @patch("services.ai.hear")
    @patch("services.ai.stream_chat")
    def test_audio_chat_and_consent(self, chat, hear):
        self.login()

        def send():
            response = self.c.post(
                "/api/hear?lang=bn",
                data=b"sample",
                content_type="audio/webm",
                headers={
                    "X-Teddy": "1",
                    "Accept": "application/x-ndjson",
                    "X-Room": "voice",
                },
            )
            return [json.loads(line) for line in response.data.splitlines()]

        chat.return_value = iter(
            [
                {"heard": "তুমি ভালো?"},
                {"reply": "হ্যাঁ", "memory": "", "transcript": "তুমি ভালো?"},
            ]
        )
        self.assertEqual(send()[0], {"heard": "তুমি ভালো?"})
        hear.assert_not_called()
        self.assertEqual(chat.call_args.kwargs["clip"], (b"sample", "audio/webm", "bn"))
        self.post("toggle", on=True)
        hear.return_value = "আমার নাম কী?"
        chat.return_value = iter([{"reply": "সানজিদা", "memory": ""}])
        self.assertEqual(send()[0], {"heard": "আমার নাম কী?"})
        hear.assert_called_once()
        self.assertIsNone(chat.call_args.kwargs["clip"])
        self.assertEqual(len(self.post("history", room="voice").json["turns"]), 2)

    @patch("services.ai.client")
    def test_voice_preservation_and_interruption(self, client):
        from google.genai import types

        def interrupted():
            yield types.GenerateContentResponse(
                candidates=[
                    types.Candidate(
                        content=types.Content(
                            parts=[
                                types.Part.from_bytes(
                                    data=b"\x10\x01", mime_type="audio/l16;rate=24000"
                                )
                            ]
                        )
                    )
                ]
            )
            raise ai.Problem("interrupted")

        generate = client.return_value.models.generate_content_stream
        generate.return_value = interrupted()
        with patch.dict(
            os.environ,
            {"TTS_MODEL": "gemini-3.8-flash-tts", "GEMINI_API_KEY": "test-only"},
        ):
            stream = ai.stream_audio("नमस्ते")
            self.assertEqual(next(stream), b"\x10\x01")
            with self.assertRaises(ai.Problem):
                next(stream)
            generate.assert_called_once()
            self.assertEqual(generate.call_args.kwargs["model"], "gemini-3.8-flash-tts")
            self.assertEqual(
                generate.call_args.kwargs["config"]["speech_config"]["voice_config"][
                    "prebuilt_voice_config"
                ]["voice_name"],
                "Leda",
            )

    @patch("services.ai.chat")
    def test_memory(self, mock):
        mock.side_effect = lambda *args: {
            "reply": "hi",
            "memory": "favorite color is blue",
        }
        self.login()
        self.post("chat", room="a", text="<script>")
        self.assertEqual(self.post("list").json["notes"], [])
        self.post("toggle", on=True)
        self.post("chat", room="a", text="favorite color is blue")
        self.assertEqual(mock.call_args.args[0], [("<script>", "hi")])
        self.post("chat", room="b", text="favorite color")
        self.assertEqual(mock.call_args.args[2], ["favorite color is blue"])
        self.assertEqual(mock.call_args.args[0], [])
        self.post("edit", id=1, text="favorite flower")
        self.assertEqual(self.post("list").json["notes"][0][1], "favorite flower")
        self.post("forget", id=1)
        self.assertEqual(self.post("list").json["notes"], [])
        self.post("delete", room="a")
        self.assertEqual(self.post("history", room="a").json["turns"], [])
        self.assertEqual(len(self.post("list").json["rooms"]), 1)
        self.post("erase")
        self.assertFalse(self.post("list").json["rooms"])

    @patch("services.ai.stream_chat")
    def test_voice_cooldown_hint(self, stream):
        import time

        self.login()
        model = os.getenv("TTS_MODEL", "gemini-3.8-flash-tts")
        ai._cooldown[model] = time.monotonic() + 60
        stream.return_value = iter([{"reply": "Hello", "language": "en", "memory": ""}])
        reply = self.c.post(
            "/api/chat",
            json={"room": "test", "text": "Test"},
            headers={"X-Teddy": "1", "Accept": "application/x-ndjson"},
        )
        self.assertGreater(int(reply.headers["X-Voice-Retry-After"]), 0)
        self.assertIn(b"Hello", reply.data)
        with patch("services.ai.client") as client:
            with self.assertLogs(app.logger, level="WARNING") as logs:
                r = self.c.post(
                    "/api/speak",
                    json={"text": "Private test phrase"},
                    headers={"X-Teddy": "1", "Accept": "application/x-teddy-pcm"},
                )
            self.assertEqual(r.status_code, 429)
            self.assertEqual(r.headers["X-Voice-Error"], "cooldown")
            self.assertNotIn("Private test phrase", str(logs.output))
            client.return_value.models.generate_content_stream.assert_not_called()

    def test_rate(self):
        self.post("wake", name="Sanji")
        for i in range(6):
            self.post("login", password="bad")
        self.assertEqual(self.post("login", password="bad").status_code, 429)
