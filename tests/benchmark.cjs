// Live synthetic benchmark. Never request the computer's microphone.
const fs = require("node:fs"),
  { chromium } = require("playwright");
const cases = {
  bn: [
    "তুমি কেমন আছো?",
    "আজ মন খারাপ।",
    "চলো একটু নাচি!",
    "একটা মজার কথা বলো।",
    "Amar mon kharap.",
    "একটা ফুল দেবে?",
    "আজ আমি খুব খুশি।",
    "Aaj amar mood bhalo nei.",
    "আকাশ নীল কেন?",
    "শুভরাত্রি টেডি।",
  ],
  hi: [
    "तुम कैसे हो?",
    "आज मन उदास है।",
    "चलो थोड़ा नाचें!",
    "एक मजेदार बात बताओ।",
    "Aaj mera mood accha nahi hai.",
    "एक फूल दोगे?",
    "आज मैं बहुत खुश हूँ।",
    "Teddy, tum itne cute kyun ho?",
    "आसमान नीला क्यों है?",
    "शुभ रात्रि टेडी।",
  ],
  en: [
    "How are you today?",
    "I feel a little sad.",
    "Let's dance!",
    "Tell me something funny.",
    "I am tired today.",
    "Can I have a flower?",
    "I am so happy today!",
    "Why are you so cute?",
    "Why is the sky blue?",
    "Good night, Teddy.",
  ],
};
const clips = { bn: [2, 3], hi: [0, 4], en: [1, 1] };
async function main() {
  const small = process.env.TEDDY_SMALL === "1";
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const out = process.argv[3];
  fs.writeFileSync(out, "");
  try {
    const p = await browser.newPage({
      isMobile: small,
      hasTouch: small,
      viewport: { width: 390, height: 844 },
    });
    p.on("pageerror", (e) => console.error(e.message));
    await p.goto("http://127.0.0.1:" + process.argv[2]);
    await p.fill("#name", "Sanjida");
    await p.click("#unlock button");
    await p.fill("#pass", fs.readFileSync(0, "utf8"));
    await p.click("#login button");
    await p.waitForSelector("#mic");
    await p.click("#stop");
    if (small)
      console.log(
        "Voice inventory",
        await p.evaluate(() => speechSynthesis.getVoices().map((v) => v.lang)),
      );
    await p.click("#settings");
    await p.click("text=Voice & movement");
    await p.check("#cloud");
    await p.click("#menu .close");
    await p.evaluate(() => {
      const ctx = new AudioContext();
      const now = () =>
        Math.round((performance.now() - window.stat.origin) * 10) / 10;
      navigator.mediaDevices.getUserMedia = async () => {
        const a = window.stat;
        await ctx.resume();
        const dest = ctx.createMediaStreamDestination(),
          s = ctx.createBufferSource();
        s.buffer = window.sample;
        s.connect(dest);
        s.onended = () => {
          if (a === window.stat) a.end = now();
        };
        s.start(ctx.currentTime + 0.2);
        return dest.stream;
      };
      const record = MediaRecorder.prototype.start;
      MediaRecorder.prototype.start = function (...args) {
        window.stat.activation = now();
        return record.apply(this, args);
      };
      new MutationObserver(() => {
        const a = window.stat,
          t = document.querySelector("#bubble").textContent;
        if (!a?.request || t.includes("· · ·") || t === "Listening back…")
          return;
        a.first ??= now();
        if (/[.!?।]/u.test(t)) a.sentence ??= now();
      }).observe(document.querySelector("#bubble"), { childList: true });
      const old = fetch;
      window.fetch = async (url, init) => {
        const a = window.stat,
          name = url.split("/").pop().split("?")[0];
        if (!a || !["chat", "hear", "speak"].includes(name))
          return old(url, init);
        init.headers["X-Bench"] = a.id;
        if (name === "speak") {
          a.tts ??= now();
          a.ttsCalls++;
        } else a.request = now();
        const r = await old(url, init);
        if (name !== "speak") {
          const reader = r.clone().body.getReader(),
            decoder = new TextDecoder();
          let raw = "";
          (async () => {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              raw += decoder.decode(value, { stream: true });
              const lines = raw.split("\n");
              raw = lines.pop();
              for (const line of lines) {
                const d = JSON.parse(line);
                if (d.heard) a.stt = now();
                if (d.reply) {
                  a.complete = now();
                  a.memory = d.memory_ms;
                  a.lang = d.language;
                  a.characters = d.reply.length;
                }
                if (d.error) a.error = d.error;
              }
            }
          })().catch(() => {});
        } else {
          a.audioHeaders ??= now();
          if (r.headers.get("Content-Type")?.includes("ndjson")) {
            const reader = r.clone().body.getReader(),
              decoder = new TextDecoder();
            (async () => {
              let buf = "";
              while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                buf += decoder.decode(value, { stream: true });
                if (buf.includes('"pcm"')) {
                  a.pcm ??= now();
                  break;
                }
              }
              reader.cancel();
            })().catch(() => {});
          }
        }
        return r;
      };
      const native = speechSynthesis.speak.bind(speechSynthesis);
      speechSynthesis.speak = function (u) {
        const a = window.stat;
        u.addEventListener("start", () => {
          a.native = u.lang;
          a.nativeStart = now();
        });
        u.addEventListener("end", () => {
          if (a === window.stat && a.nativeStart && now() - a.nativeStart > 150)
            a.sound = a.nativeStart;
        });
        return native(u);
      };
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        const a = window.stat;
        if (a && this.context !== ctx) {
          a.scheduled ??= now();
          const meter = this.context.createAnalyser();
          this.connect(meter);
          const v = new Float32Array(512);
          const timer = setInterval(() => {
            meter.getFloatTimeDomainData(v);
            if (a !== window.stat || a.sound) {
              clearInterval(timer);
              return;
            }
            if (Math.max(...v) > 0.012) {
              a.sound = now();
              clearInterval(timer);
            }
          }, 8);
          this.addEventListener("ended", () => clearInterval(timer));
        }
        return start.apply(this, args);
      };
      for (const [el, event] of [
        ["send", "submit"],
        ["mic", "pointerdown"],
      ])
        document.getElementById(el).addEventListener(
          event,
          () => {
            window.stat.origin = performance.now();
          },
          true,
        );
    });
    let n = 0;
    const tests = small
      ? [
          ["hi", 0],
          ["bn", 3],
          ["en", 0],
          ["hi", 4],
          ["bn", 4],
          ["bn", 7],
        ]
      : Array.from({ length: 10 }, (_, i) =>
          ["bn", "hi", "en"].map((lang) => [lang, i]),
        ).flat();
    for (const [lang, i] of tests) {
      const id = lang + i,
        mic = [3, 8].includes(i),
        t = Date.now();
      const wav = mic
        ? fs.readFileSync(
            ".cache/samples/" + clips[lang][i === 3 ? 0 : 1] + ".wav",
            "base64",
          )
        : null;
      await p.evaluate(
        async ({ id, lang, mic, wav }) => {
          if (wav)
            window.sample = await new AudioContext().decodeAudioData(
              Uint8Array.from(atob(wav), (v) => v.charCodeAt(0)).buffer,
            );
          window.stat = { id, group: lang, mic, ttsCalls: 0 };
        },
        { id, lang, mic, wav },
      );
      if (mic) await p.click("#mic");
      else {
        await p.fill("#message", cases[lang][i]);
        await p.click("#go");
      }
      await p
        .waitForFunction(
          () =>
            window.stat.error ||
            (window.stat.sound && window.stat.complete) ||
            document
              .querySelector("#notice")
              .textContent.match(
                /resting|breather|quota|replay|retry|limit|try again|unavailable/i,
              ),
          null,
          { timeout: 25000 },
        )
        .catch(() => {});
      await p.waitForTimeout(180);
      let a = await p.evaluate(() => ({
        ...window.stat,
        trace: window.teddyTiming?.(),
        notice: document.querySelector("#notice").textContent,
      }));
      delete a.origin;
      fs.appendFileSync(out, JSON.stringify(a) + "\n");
      console.log(id, a.first, a.sound, a.notice || "");
      await p.click("#stop");
      if (++n < tests.length)
        await p.waitForTimeout(
          Math.max(100, Number(process.env.PACE || 6600) - (Date.now() - t)),
        );
    }
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
