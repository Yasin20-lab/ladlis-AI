// No provider calls. Browser APIs simulated for routing, actual Web Audio for PCM.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 360, height: 640 },
      ignoreHTTPSErrors: true,
      hasTouch: true,
      isMobile: true,
    });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.addInitScript(() => {
      window.spoken = [];
      window.voices = [];
      window.SpeechSynthesisUtterance = class {
        constructor(text) {
          this.text = text;
        }
      };
      const synth = new EventTarget();
      Object.assign(synth, {
        getVoices: () => voices,
        cancel() {
          this.speaking = false;
        },
        speak(u) {
          spoken.push({
            name: u.voice.name,
            lang: u.lang,
            text: u.text,
            rate: u.rate,
            pitch: u.pitch,
          });
          this.speaking = true;
          u.onstart();
          setTimeout(() => {
            this.speaking = false;
            u.onend?.({ elapsedTime: 0.3 });
          }, 20);
        },
      });
      Object.defineProperty(window, "speechSynthesis", { value: synth });
      window.SpeechRecognition = class {
        start() {
          window.rec = this;
          this.onstart();
        }
        stop() {
          this.onend();
        }
        abort() {
          this.onend();
        }
      };
    });
    await page.goto("https://127.0.0.1:5052/");
    await page.fill("#name", "Sanjida");
    await page.tap("#unlock button");
    await page.fill("#pass", "temporary-test");
    await page.tap("#login button");
    await page.waitForSelector("#mic");
    await page.tap("#stop");
    const native = await page.evaluate(async () => {
      const { voice } = await import("/static/js/voice.js?v=voice6");
      const { begin } = await import("/static/js/timing.js");
      const $ = (id) => document.getElementById(id);
      const notices = [],
        calls = [];
      const speech = voice(
        $,
        { play() {} },
        async (path, { text }) => {
          calls.push(text);
          throw Error("quota");
        },
        (t) => notices.push(t),
        () => {},
        () => {},
      );
      const add = (name, lang) =>
        voices.push({ name, lang, voiceURI: name + lang });
      add("Robot Kid", "hi-IN");
      add("Standard", "en-US");
      add("Teddy", "bn-IN");
      add("Teddy", "bn-BD");
      add("Child Multilingual", "hi-IN");
      add("Cartoon", "en-IN");
      speechSynthesis.dispatchEvent(new Event("voiceschanged"));
      const run = async (lang, reply, speech_text = "", style = "bright") => {
        begin("text");
        const t = speech.turn();
        await t.finish({
          reply,
          speech_text,
          language: lang,
          voice_style: style,
        });
      };
      begin("text");
      const t = speech.turn();
      t.preview({
        partial: "আমি এখানে আছি। তু",
        style: "gentle",
        language: "bn",
      });
      await new Promise((r) => setTimeout(r, 50));
      const early = spoken.length;
      await t.finish({
        language: "bn",
        reply: "আমি এখানে আছি। তুমি?",
        voice_style: "gentle",
      });
      await run("bn", "Ami achi!", "আমি আছি!");
      await run("hi", "तुम कैसे हो?");
      await run("hi", "Aaj mood kaisa hai?", "आज mood कैसा है?", "gentle");
      await run("en", "Just a tiny hug!");
      await run("bn", "আমি हूँ here!");
      voices.splice(2);
      speechSynthesis.dispatchEvent(new Event("voiceschanged"));
      await run("en", "One little smile!");
      const before = spoken.length;
      voices.length = 0;
      add("Standard", "bn-IN");
      add("Standard", "bn-BD");
      add("Local", "hi-IN");
      add("Samantha", "en-US");
      add("Backup", "en-IN");
      speechSynthesis.dispatchEvent(new Event("voiceschanged"));
      let attempts = 0,
        delay = 600,
        mode = "success";
      const api = async (path, body, signal, onFrame) => {
        attempts++;
        if (mode === "quota") {
          delay = 600;
          throw Object.assign(Error("limited"), { status: 429 });
        }
        onFrame(new Int16Array(12000).fill(2000), {
          model: "gemini-3.8-flash-tts",
        });
        if (mode === "interrupt") throw Error("stream disconnected");
      };
      api.voiceDelay = () => delay;
      const issues = [];
      const test = voice(
        $,
        { play() {} },
        api,
        (t) => issues.push(t),
        () => {},
        () => {},
      );
      await test.talk("আমি यहाँ আছি, bestie!", "bn", "soft");
      const attemptsDuringLimit = attempts;
      const mixed = spoken.splice(before);
      const answer = {
        reply: "Hello there! This is a second sentence.",
        language: "en",
        voice_style: "bright",
      };
      const reply = async () => {
        begin("text");
        const t = test.turn();
        t.preview({
          partial: "Hello there! This",
          language: "en",
          style: "bright",
        });
        await Promise.all([t.finish(answer), t.finish(answer)]);
        return window.teddyTiming();
      };
      delay = 0;
      const afterReset = await reply();
      test.stop();
      await test.replay([
        answer.reply,
        "en",
        "bright",
        false,
        false,
        answer.reply,
      ]);
      const afterReplay = attempts;
      test.stop();
      mode = "interrupt";
      const interrupted = await reply();
      test.stop();
      const afterInterrupt = spoken.length - before;
      mode = "quota";
      const quota = await reply();
      const duringQuota = await reply();
      delay = 0;
      mode = "success";
      const recovered = await reply();
      test.stop();
      return {
        spoken: spoken.slice(0, before),
        early,
        notices,
        calls,
        mixed,
        attemptsDuringLimit,
        afterReset,
        afterReplay,
        interrupted,
        afterInterrupt,
        quota,
        duringQuota,
        recovered,
        attempts,
        issues,
        deviceCount: spoken.length - before,
      };
    });
    assert.equal(native.early, 0);
    assert.equal(native.attemptsDuringLimit, 0);
    assert.deepEqual(
      native.mixed.map((x) => x.lang),
      ["bn-BD"],
    );
    assert.equal(native.afterReset.segments[0].model, "gemini-3.8-flash-tts");
    assert.equal(native.afterReplay, 1);
    assert.equal(native.afterInterrupt, 0);
    assert.match(native.issues[0], /cut out/);
    assert.equal(native.quota.segments[0].voice, "en-US");
    assert.equal(native.duringQuota.segments[0].voice, "en-US");
    assert.equal(native.recovered.segments[0].model, "gemini-3.8-flash-tts");
    assert.equal(native.deviceCount, 2);
    assert.equal(native.attempts, 4);
    assert.deepEqual(
      native.spoken.map((x) => x.lang),
      ["bn-BD", "bn-BD", "hi-IN", "hi-IN", "en-IN", "bn-BD", "en-US"],
    );
    assert.equal(native.spoken[1].text, "আমি আছি!");
    assert(
      Math.abs(native.spoken[2].pitch - 1.27) < 0.001 &&
        native.spoken[2].rate === 1,
    );
    assert(
      Math.abs(native.spoken[3].pitch - 1.14) < 0.001 &&
        native.spoken[3].rate === 0.9,
    );
    assert.equal(native.calls.length, 7);
    assert.deepEqual(native.notices, []);
    console.log(
      "Single engine, Leda first, cooldown, recovery, interruption, replay, one mixed voice and Hindi settings passed",
    );
    // Reload to discard the additional unit-test voice instance.
    await page.reload();
    await page.fill("#name", "Sanjida");
    await page.tap("#unlock button");
    await page.waitForSelector("#mic");
    await page.tap("#stop");
    let calls = 0,
      tts = 0;
    await page.route("**/api/chat", (r) => {
      calls++;
      return r.fulfill({
        json: {
          language: "bn",
          voice_style: "gentle",
          reply: "তুমি কেমন আছো?",
          animation: "wave",
          optional_surprise: "none",
        },
      });
    });
    await page.route("**/api/speak", (r) => {
      tts++;
      return r.fulfill({
        status: 429,
        headers: { "Retry-After": "60" },
        json: { error: "quota" },
      });
    });
    for (const [value, lang] of [
      ["bn", "bn-BD"],
      ["bn-IN", "bn-IN"],
      ["hi", "hi-IN"],
      ["en", "en-IN"],
    ]) {
      await page.evaluate(
        (v) => (document.querySelector("#lang").value = v),
        value,
      );
      await page.tap("#mic");
      assert.equal(await page.evaluate(() => rec.lang), lang);
      await page.evaluate(() =>
        rec.onresult({
          results: [
            Object.assign([{ transcript: "interim" }], { isFinal: false }),
          ],
        }),
      );
      assert.equal(await page.textContent("#notice"), "interim");
      await page.evaluate(() => {
        const result = {
          results: [
            Object.assign([{ transcript: "final" }], { isFinal: true }),
          ],
        };
        rec.onresult(result);
        rec.onresult(result);
      });
      await page.waitForFunction(() =>
        document.querySelector("#notice").textContent.includes("resting"),
      );
      assert.equal(await page.isVisible("#wave"), false);
    }
    assert.equal(calls, 4);
    assert.equal(tts, 1);
    await page.tap("#mic");
    await page.evaluate(() => rec.onerror({ error: "not-allowed" }));
    assert.match(await page.textContent("#notice"), /Allow speech/);
    assert.equal(await page.isVisible("#wave"), false);
    console.log(
      "Mock recognition: 4 locales, interim, final only, denial, no duplicate submits, browser quota pause passed",
    );
    assert.deepEqual(errors, []);
    if (!fs.existsSync(".cache/samples/0.wav")) return;
    await page.reload();
    await page.fill("#name", "Sanjida");
    await page.tap("#unlock button");
    await page.tap("#stop");
    await page.unroute("**/api/speak");
    let sample = 0;
    await page.route("**/api/speak", (r) => {
      const wav = fs.readFileSync(".cache/samples/" + sample + ".wav");
      assert.equal(wav.readUInt32LE(24), 24000);
      const pcm = wav.subarray(44);
      const size = Buffer.alloc(4);
      size.writeUInt32LE(pcm.length);
      return r.fulfill({
        contentType: "application/x-teddy-pcm",
        body: Buffer.concat([size, pcm, Buffer.alloc(4)]),
      });
    });
    const times = [];
    for (sample = 0; sample < 6; sample++) {
      await page.fill("#message", "Sample " + sample);
      await page.tap("#go");
      await page.waitForFunction(() => !!window.teddyTiming().signal);
      times.push(await page.evaluate(() => window.teddyTiming().signal));
      await page.tap("#stop");
    }
    console.log(
      "Six previously captured WAVs, non-silent browser playback in ms (offline fixture only)",
      times,
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
