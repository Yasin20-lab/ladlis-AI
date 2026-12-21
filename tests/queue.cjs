// Exercise the real page audio queue with deterministic, non-speech test samples.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:5051");
    await page.click("#sound");
    const result = await page.evaluate(async () => {
      const { voice } = await import("/static/js/voice.js?v=voice6");
      const { begin } = await import("/static/js/timing.js");
      const $ = (id) => document.getElementById(id);
      $("leda").checked = true;
      const calls = [],
        scheduled = [],
        err = [];
      const api = (path, { text }, signal, push) =>
        new Promise((resolve, reject) => {
          calls.push({ text, push, signal, resolve });
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        });
      const original = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (t) {
        scheduled.push({
          t,
          duration: this.buffer.duration,
          value: this.buffer.getChannelData(0)[0] * 32768,
        });
        return original.call(this, t);
      };
      const bear = { play() {}, mouth: 0 };
      const speech = voice(
        $,
        bear,
        api,
        (e) => err.push(e),
        () => {},
        () => {},
      );
      speech.prepare();
      begin("test");
      const pause = (ms) => new Promise((r) => setTimeout(r, ms));
      const put = (i, value) =>
        calls[i].push(new Int16Array(12000).fill(value), { model: "test" });
      await pause(100);
      function trigger() {
        const t = speech.turn();
        const language = "bn",
          style = "soft";
        t.preview({ partial: "আমি শুনছি। ব", language, style });
        t.preview({
          partial: "আমি শুনছি। বলো তো?",
          language,
          style,
          closed: true,
        });
        return t.finish({
          reply: "আমি শুনছি। বলো তো?",
          language,
          voice_style: style,
        });
      }
      const done = trigger();
      await pause(80);
      put(0, 1);
      await pause(40);
      put(0, 2);
      await pause(20);
      put(0, 3);
      calls[0].resolve();
      await done;
      const active = scheduled.length;
      speech.stop();
      const abort = trigger();
      await pause(80);
      speech.stop();
      await abort;
      put(1,4); // stale network callback after Stop
      await pause(50);
      return {
        calls: calls.map((c) => c.text),
        aborted: calls.at(-1).signal.aborted,
        err,
        scheduled,
        active,
        mouth: bear.mouth,
      };
    });
    assert.equal(result.active, 3);
    assert.deepEqual(result.calls, ["আমি শুনছি। বলো তো?", "আমি শুনছি। বলো তো?"]);
    assert.deepEqual(
      result.scheduled.map((x) => x.value),
      [1, 2, 3],
    );
    assert.equal(result.aborted, true);
    assert.equal(result.mouth, 0);
    assert.deepEqual(result.err, []);
    for (let i = 1; i < 3; i++) {
      const prev = result.scheduled[i - 1];
      assert(Math.abs(result.scheduled[i].t - prev.t - prev.duration) < 0.0001);
    }
    console.log(
      "Ordered PCM, gapless scheduling, no duplicates, cancellation and mouth reset passed",
    );
  } finally {
    await browser.close();
  }
})();
