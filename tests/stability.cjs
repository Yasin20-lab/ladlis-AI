const { chromium } = require("playwright"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const live = process.argv[3] === "live";
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader", "--use-fake-device-for-media-stream"],
  });
  try {
    const p = await b.newPage({
      ignoreHTTPSErrors: true,
      isMobile: !live,
      hasTouch: !live,
      viewport: live
        ? { width: 1100, height: 840 }
        : { width: 390, height: 844 },
    });
    p.setDefaultTimeout(38000);
    const tap = (selector) => (live ? p.click(selector) : p.tap(selector));
    const errors = [],
      calls = [];
    p.on("pageerror", (e) => errors.push(e.name));
    p.on("dialog", (d) => d.accept());
    p.on("console", (m) => {
      if (
        m.text().includes("stream error") ||
        m.text().includes("native error")
      )
        console.log(m.text());
    });
    p.on("response", (r) => {
      const endpoint = new URL(r.url()).pathname;
      if (["/api/chat", "/api/hear", "/api/speak"].includes(endpoint))
        calls.push([endpoint, r.status()]);
    });
    await p.goto("https://127.0.0.1:" + process.argv[2] + "/");
    await p.fill("#name", "Sanjida");
    await tap("#unlock button");
    await p.fill("#pass", fs.readFileSync(0, "utf8"));
    await tap("#login button");
    await p.waitForSelector("#mic");
    await tap("#stop");
    await p.evaluate(() => {
      window.probe = {
        native: 0,
        ended: 0,
        final: "",
        movie: 0,
        conflict: false,
      };
      const s = speechSynthesis,
        speak = s.speak;
      s.speak = function (u) {
        probe.native++;
        probe.conflict ||= !!probe.stream?.active;
        u.addEventListener("end", () => probe.ended++);
        return speak.call(this, u);
      };
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.context !== probe.ctx) {
          probe.movie++;
          probe.conflict ||= !!probe.stream?.active;
        }
        return start.apply(this, args);
      };
      const R = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (R) {
        const start = R.prototype.start;
        R.prototype.start = function (track) {
          if (!track) throw Error("Test requires a synthetic track");
          this.addEventListener("result", (e) => {
            if (e.results[0].isFinal)
              probe.final = e.results[0][0].transcript.trim();
          });
          return start.call(this, track);
        };
      }
      probe.ctx = new AudioContext();
      navigator.mediaDevices.getUserMedia = async () => {
        const ctx = probe.ctx;
        await ctx.resume();
        const dst = ctx.createMediaStreamDestination(),
          source = ctx.createBufferSource();
        probe.stream = dst.stream;
        source.buffer = probe.sample;
        source.connect(dst);
        source.onended = () => (probe.clipEnd = performance.now() - probe.tap);
        source.start(ctx.currentTime + 0.3);
        return dst.stream;
      };
      document
        .querySelector("#mic")
        .addEventListener(
          "pointerdown",
          () => (probe.tap = performance.now()),
          true,
        );
    });
    const cases = live
      ? [
          ["hi", 0],
          ["bn", 2],
          ["en", 1],
        ]
      : [
          ["hi", "तुम कैसे हो?"],
          ["bn", "তুমি কেমন আছো?"],
          ["bn", "Aaj amar mood bhalo nei."],
          ["hi", "Aaj mood kaisa hai?"],
          ["bn", "Amar mon kharap."],
          ["bn", 2],
        ];
    const rows = [];
    for (const [lang, input] of cases) {
      const mic = typeof input === "number";
      const before = calls.length;
      await p.evaluate(
        ({ lang, live }) => {
          document.querySelector("#lang").value = lang;
          document.querySelector("#cloud").checked = !live;
          probe.final = "";
          probe.ended = probe.native = probe.movie = 0;
        },
        { lang, live },
      );
      if (mic)
        await p.evaluate(
          async (wav) =>
            (probe.sample = await probe.ctx.decodeAudioData(
              Uint8Array.from(atob(wav), (x) => x.charCodeAt(0)).buffer,
            )),
          fs.readFileSync(".cache/samples/" + input + ".wav", "base64"),
        );
      const pending = p
        .waitForRequest((r) => /\/api\/(hear|chat)/.test(r.url()), {
          timeout: 26000,
        })
        .catch(() => null);
      if (mic) await tap("#mic");
      else {
        await p.fill("#message", input);
        await tap("#go");
      }
      const req = await pending;
      if (!req) throw Error("No submission for " + lang);
      if (live)
        assert.equal(
          req.postDataJSON().text,
          await p.evaluate(() => probe.final),
        );
      await p.waitForFunction((live) => {
        const t = teddyTiming();
        return (
          !document.querySelector("#go").disabled &&
          ((live ? probe.ended > 0 : t.signal) ||
            document.querySelector("#notice").textContent)
        );
      }, live);
      const row = await p.evaluate(
        ({ lang, mic }) => {
          const t = teddyTiming(),
            origin = mic ? probe.clipEnd : 0;
          const ms = (v) => (v === undefined ? null : Math.round(v - origin));
          return {
            lang,
            mic,
            submit: ms(t.submission),
            text: ms(t.visibleText),
            audio: ms(t.deviceStart ?? t.signal),
            native: probe.native,
            pcm: probe.movie,
            conflict: probe.conflict,
            answer: t.responseDone !== undefined,
            idle: document.querySelector("#wave").hidden,
            notice: document.querySelector("#notice").textContent,
          };
        },
        { lang, mic },
      );
      row.network = calls.slice(before);
      rows.push(row);
      console.log(JSON.stringify(row));
      await tap("#stop");
      if (live && row.notice.includes("breather")) break;
    }
    assert.deepEqual(errors, []);
    for (const row of rows) {
      assert(
        row.answer &&
          row.idle &&
          !row.conflict &&
          row.audio !== null &&
          !row.notice,
      );
      assert.equal(row.native, live ? 1 : 0);
      assert.equal(row.pcm, live ? 0 : 3);
      assert.equal(row.network.length, live ? 1 : 2);
    }
    assert.equal(rows.length, cases.length);
  } finally {
    await b.close();
  }
})();
