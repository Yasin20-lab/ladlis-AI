// Opt-in live QA. Inject generated samples only; no physical devices opened.
const { chromium } = require("playwright"),
  fs = require("node:fs");
const samples = [
  "Aaj mera mood accha nahi hai.",
  "Teddy, how are you today?",
  "তুমি কেমন আছো?",
  "Amar mon kharap.",
  "Teddy, tum itne cute kyun ho?",
  "Aaj amar mood bhalo nei.",
];
const pause = (ms) => new Promise((res) => setTimeout(res, ms));
async function main() {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  let failures = 0;
  try {
    const p = await b.newPage();
    p.on("pageerror", (e) => console.log("page error", e.message));
    p.setDefaultTimeout(10000);
    await p.goto("http://127.0.0.1:" + process.argv[2]);
    await p.fill("#name", "sanjida");
    await p.click("#unlock button");
    await p.fill("#pass", fs.readFileSync(0, "utf8"));
    await p.click("#login button");
    await p.waitForSelector("#mic");
    await p.click("#stop");
    await p.click("#settings");
    await p.click("text=Voice & movement");
    await p.check("#cloud");
    await p.click("#menu .close");
    await p.evaluate(() => {
      const now = () => Math.round(performance.now());
      const old = window.fetch;
      window.fetch = async (url, init) => {
        const name = url.split("/").pop().split("?")[0],
          a = window.stats;
        if (!a || !["hear", "speak", "chat"].includes(name))
          return old(url, init);
        a[name] = now();
        const r = await old(url, init);
        if (name === "hear" || name === "chat") {
          if (name === "hear") {
            a.recognized = now();
            a.chat = a.hear;
          }
          r.clone()
            .text()
            .then((raw) => {
              const final = JSON.parse(raw.trim().split("\n").at(-1));
              Object.assign(a, final);
            });
        } else {
          a.firstPCM = now();
          const reader = r.clone().body.getReader();
          reader.read().then(({ value }) => {
            a.provider = JSON.parse(
              new TextDecoder().decode(value).split("\n")[0],
            ).voice_model;
            reader.cancel();
          });
        }
        return r;
      };
      new MutationObserver(() => {
        const a = window.stats;
        if (
          a?.chat &&
          !a.first &&
          document.querySelector("#bubble").textContent.indexOf("· · ·") === -1
        )
          a.first = now();
      }).observe(document.querySelector("#bubble"), { childList: true });
      const start = AudioBufferSourceNode.prototype.start;
      const native = speechSynthesis.speak.bind(speechSynthesis);
      speechSynthesis.speak = function (u) {
        const a = window.stats;
        u.addEventListener("start", () => {
          a.device = u.lang;
          a.nativeStart = now();
        });
        u.addEventListener("end", () => {
          if (a.nativeStart && now() - a.nativeStart > 200) {
            a.state = "running";
            a.sound = a.nativeStart;
            a.provider = "device " + a.device;
          }
        });
        return native(u);
      };
      AudioBufferSourceNode.prototype.start = function (...args) {
        const a = window.stats;
        if (this.context !== ctx && a) {
          a.started ??= now();
          a.state = this.context.state;
          const meter = this.context.createAnalyser();
          this.connect(meter);
          const values = new Float32Array(512);
          const timer = setInterval(() => {
            meter.getFloatTimeDomainData(values);
            if (Math.max(...values) > 0.012) {
              a.sound ??= now();
              clearInterval(timer);
            }
          }, 10);
          this.addEventListener("ended", () => clearInterval(timer));
        }
        return start.apply(this, args);
      };
      const ctx = new AudioContext();
      navigator.mediaDevices.getUserMedia = async () => {
        await ctx.resume();
        const dst = ctx.createMediaStreamDestination(),
          src = ctx.createBufferSource();
        const a = window.stats;
        src.buffer = await ctx.decodeAudioData(
          Uint8Array.from(atob(a.wav), (v) => v.charCodeAt(0)).buffer,
        );
        delete a.wav;
        src.connect(dst);
        a.record = now();
        src.onended = () => (a.end = now());
        src.start(ctx.currentTime + 0.24);
        return dst.stream;
      };
    });
    for (const mode of (process.env.TEST_MODES || "text,voice").split(",")) {
      if (mode === "voice") {
        await p.setViewportSize({ width: 390, height: 844 });
        await p.click("#letters");
        await p.click("#fresh");
      }
      for (let i of (process.env.CASES || "0,1,2,3,4,5")
        .split(",")
        .map(Number)) {
        const t = Date.now();
        await p.evaluate(
          (wav) => (window.stats = { wav }),
          mode === "voice"
            ? fs.readFileSync(".cache/samples/" + i + ".wav", "base64")
            : undefined,
        );
        if (mode === "voice") await p.click("#mic");
        else {
          await p.fill("#message", samples[i]);
          await p.click("#go");
        }
        await p
          .waitForFunction(
            () =>
              window.stats.sound ||
              document
                .querySelector("#notice")
                .textContent.match(
                  /retry|replay|missed|quota|failed|try again|unavailable/i,
                ),
            null,
            { timeout: 20000 },
          )
          .catch(() => {});
        await pause(200);
        let a = await p.evaluate(() => ({
          ...window.stats,
          wav: undefined,
          notice: document.querySelector("#notice").textContent,
        }));
        if (!a.sound || a.state !== "running" || !a.reply) failures++;
        console.log(
          mode,
          i,
          a.provider,
          JSON.stringify({
            record: a.end - a.record,
            silence: a.hear - a.end,
            stt: a.recognized - a.hear,
            first: a.first - a.chat,
            memory: a.memory_ms,
            full: a.speak - a.chat,
            tts: a.firstPCM - a.speak,
            play: a.sound - a.firstPCM,
            total: a.sound - a.chat,
            afterClip: a.sound - a.end,
            animation: a.animation,
            lang: a.language,
            heard: a.transcript,
            reply: a.reply,
            spoken: a.speech_text,
            notice: a.notice,
          }),
        );
        if (i === Number((process.env.CASES || "5").split(",").at(-1)))
          continue;
        await pause(
          Math.max(0, Number(process.env.PACE || 14000) - (Date.now() - t)),
        );
      }
    }
    if (failures) throw Error(failures + " cases missing audio or reply");
  } finally {
    await b.close();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
