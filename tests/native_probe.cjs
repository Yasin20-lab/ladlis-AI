// Use an existing synthetic WAV only. Browser recognition may contact its own service.
const { chromium } = require("playwright"),
  path = require("node:path"),
  fs = require("node:fs");
(async () => {
  const lang = process.env.SAMPLE_LANG || "en";
  const sample = path.resolve(
    ".cache/samples/" + { en: 1, bn: 2, hi: 0 }[lang] + ".wav",
  );
  if (!fs.existsSync(sample)) throw Error("Missing synthetic WAV");
  const b = await chromium.launch({
    channel: "chrome",
    args: [
      "--enable-unsafe-swiftshader",
      "--use-fake-device-for-media-stream",
      "--use-file-for-fake-audio-capture=" + sample,
    ],
  });
  try {
    const p = await b.newPage({
      ignoreHTTPSErrors: true,
      isMobile: false,
      hasTouch: false,
      viewport: { width: 390, height: 844 },
      permissions: ["microphone"],
    });
    p.on("dialog", (d) => d.accept());
    await p.goto("https://127.0.0.1:5052");
    await p.fill("#name", "Sanjida");
    await p.click("#unlock button");
    await p.fill("#pass", "temporary-test");
    await p.click("#login button");
    await p.waitForSelector("#mic");
    await p.click("#stop");
    await p.route("**/api/chat", (r) =>
      r.fulfill({
        json: {
          reply: "Hello!",
          language: "en",
          voice_style: "bright",
          animation: "wave",
          optional_surprise: "none",
        },
      }),
    );
    await p.evaluate(
      async ({ lang, wav }) => {
        // Feed exactly one question followed by silence. Chrome's file capture
        // device loops its input and otherwise never reaches a natural pause.
        const ctx = new AudioContext();
        const buffer = await ctx.decodeAudioData(
          Uint8Array.from(atob(wav), (c) => c.charCodeAt(0)).buffer,
        );
        navigator.mediaDevices.getUserMedia = async () => {
          await ctx.resume();
          const dst = ctx.createMediaStreamDestination();
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.connect(dst);
          source.onended = () =>
            (stats.endOfClip = performance.now() - stats.tap);
          source.start(ctx.currentTime + 0.3);
          return dst.stream;
        };
        document
          .getElementById("mic")
          .addEventListener(
            "pointerdown",
            () => (stats.tap = performance.now()),
            true,
          );
        document.querySelector("#lang").value = lang;
        const R = window.SpeechRecognition || window.webkitSpeechRecognition;
        window.stats = { supported: !!R };
        if (!R) return;
        const start = R.prototype.start;
        R.prototype.start = function (track) {
          stats.track = !!track;
          this.addEventListener("start", () => (stats.started = true));
          this.addEventListener("error", (e) => (stats.error = e.error));
          this.addEventListener("result", (e) => {
            stats.results = e.results.length;
            stats.final = e.results[0].isFinal;
            if (stats.final) stats.synthetic = e.results[0][0].transcript;
          });
          this.addEventListener("end", () => (stats.end = true));
          return track ? start.call(this, track) : start.call(this);
        };
      },
      { lang, wav: fs.readFileSync(sample, "base64") },
    );
    await p.click("#mic");
    await p
      .waitForFunction(() => stats.end || !stats.supported, null, {
        timeout: 28000,
      })
      .catch(() => {});
    console.log(
      await p.evaluate(() => ({
        stats,
        trace: teddyTiming(),
        idle: document.querySelector("#wave").hidden,
      })),
    );
  } finally {
    await b.close();
  }
})();
