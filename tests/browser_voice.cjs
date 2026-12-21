// Inspect the installed Web Speech engine with a synthetic exchange. Never contact Gemini.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const before = process.argv.includes("--before");
  for (const [channel, mobile] of [
    ["chrome", false],
    ["chrome", true],
    ["msedge", false],
  ]) {
    const b = await chromium.launch({
      channel,
      args: ["--enable-unsafe-swiftshader"],
    });
    try {
      const p = await b.newPage({
        viewport: mobile
          ? { width: 390, height: 844 }
          : { width: 1100, height: 800 },
        isMobile: mobile,
        hasTouch: mobile,
        ignoreHTTPSErrors: true,
      });
      p.setDefaultTimeout(11000);
      const logs = [],
        requests = [];
      p.on("pageerror", (e) => logs.push(e.name));
      p.on("console", (m) => {
        if (m.type() === "error" || m.text().includes("[Teddy"))
          logs.push(m.text());
      });
      p.on("response", (r) => {
        if (r.url().includes("/api/"))
          requests.push([new URL(r.url()).pathname, r.status()]);
      });
      await p.addInitScript(() => {
        const s = window.speechSynthesis,
          real = s.speak;
        window.events = [];
        s.speak = function (u) {
          const started = performance.now(),
            name = u.voice?.name;
          events.push(["speak", name, u.lang, u.pitch, u.rate]);
          for (const event of ["start", "end", "error"])
            u.addEventListener(event, (e) =>
              events.push([
                event,
                Math.round(performance.now() - started),
                e.error,
              ]),
            );
          return real.call(this, u);
        };
      });
      let reply = "Here is a little hug for you!",
        language = "en",
        speech_text = "";
      await p.route("**/api/**", (r) => {
        const path = new URL(r.request().url()).pathname;
        if (path === "/api/wake")
          return r.fulfill({ json: { awake: true, private: true } });
        if (path === "/api/chat")
          return r.fulfill({
            json: {
              reply,
              language,
              speech_text,
              voice_style: "soft",
              animation: "wave",
              optional_surprise: "none",
            },
          });
        if (path === "/api/speak")
          return r.fulfill({
            status: 429,
            headers: { "Retry-After": "3600" },
            json: { error: "Quota exhausted" },
          });
        return r.abort();
      });
      await p.goto(process.env.TEDDY_URL || "http://127.0.0.1:5050/");
      const tap = (sel) => (mobile ? p.tap(sel) : p.click(sel));
      await p.fill("#name", "Sanjida");
      await tap("#unlock button");
      await p.waitForSelector("#mic");
      await tap("#stop");
      const names = await p.evaluate(() =>
        speechSynthesis
          .getVoices()
          .filter((v) => /^(en|hi|bn)/i.test(v.lang))
          .map((v) => [v.name, v.lang, v.localService]),
      );
      console.log(
        channel,
        mobile ? "touch" : "desktop",
        names.length,
        names.slice(0, 7),
        names.filter((v) => !/en-/i.test(v[1])).slice(0, 6),
      );
      if (mobile)
        await p.evaluate(
          () => (document.querySelector("#leda").checked = true),
        );
      await p.fill("#message", "Hello");
      await tap("#go");
      async function wait(n) {
        await p.waitForFunction(
          (n) =>
            events.filter((e) => e[0] === "end").length >= n ||
            !!document.querySelector("#notice").textContent,
          n,
        );
      }
      await wait(1);
      await tap("#repeat");
      await wait(2);
      const state = await p.evaluate(() => ({
        events,
        notice: document.querySelector("#notice").textContent,
      }));
      console.log(
        JSON.stringify({
          state,
          logs: logs.filter((x) => /unavailable|cooldown|error/.test(x)),
          requests,
        }),
      );
      if (!before) {
        assert.equal(state.notice, "");
        assert.equal(requests.filter(([p]) => p === "/api/speak").length, 1);
        assert.deepEqual(
          state.events.map((e) => e[0]),
          ["speak", "start", "end", "speak", "start", "end"],
        );
        assert(
          state.events.filter((e) => e[0] === "end").every((e) => e[1] > 150),
        );
      }
      if (!before) {
        let count = 2;
        for (const sample of [
          ["hi", "तुम कैसे हो?", ""],
          ["bn", "তুমি কেমন আছো?", ""],
          ["bn", "Ami bhalo achi!", "আমি ভালো আছি!"],
          ["hi", "Aaj mood kaisa hai?", "आज mood कैसा है?"],
          ["bn", "আমি यहाँ আছি, bestie!", ""],
        ]) {
          [language, reply, speech_text] = sample;
          await p.fill("#message", "Test");
          await tap("#go");
          await wait(++count);
          const outcome = await p.evaluate(() => ({
            last: events.slice(-3),
            notice: document.querySelector("#notice").textContent,
          }));
          console.log(
            language,
            outcome.last.map((x) => x.slice(0, 2)),
          );
          assert.equal(outcome.notice, "");
          assert.deepEqual(
            outcome.last.map((x) => x[0]),
            ["speak", "start", "end"],
          );
          assert(outcome.last[2][1] > 150);
        }
        assert.equal(requests.filter(([p]) => p === "/api/speak").length, 1);
      }
    } finally {
      await b.close();
    }
  }
})();
