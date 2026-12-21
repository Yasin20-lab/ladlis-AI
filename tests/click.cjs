const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader", "--use-fake-device-for-media-stream"],
  });
  try {
    const p = await b.newPage({ permissions: ["microphone"] });
    await p.goto("http://127.0.0.1:5051");
    await p.fill("#name", "sanjida");
    await p.click("#unlock button");
    await p.fill("#pass", "temporary-test");
    await p.click("#login button");
    await p.waitForSelector("#mic");
    await p.click("#stop");
    console.log(
      await p.evaluate(() => ({
        voices: speechSynthesis.getVoices().map((v) => v.lang),
        recognition: !!window.webkitSpeechRecognition,
        secure: isSecureContext,
        formats: ["audio/webm;codecs=opus", "audio/mp4"].map((m) =>
          MediaRecorder.isTypeSupported(m),
        ),
      })),
    );
    await p.evaluate(() => {
      let real = navigator.mediaDevices.getUserMedia.bind(
        navigator.mediaDevices,
      );
      navigator.mediaDevices.getUserMedia = async (arg) => {
        await new Promise((r) => setTimeout(r, 300));
        let s = await real(arg);
        window.track = s.getTracks()[0];
        return s;
      };
    });
    await p.evaluate(() => (document.querySelector("#cloud").checked = true));
    let clips = 0;
    await p.route("**/api/hear?*", (r) => {
      clips++;
      assert(r.request().postDataBuffer().length > 100);
      assert.match(r.request().headers()["content-type"], /^audio\//);
      return r.fulfill({ json: { text: "" } });
    });
    await p.click("#mic");
    await p.waitForTimeout(800);
    console.log(
      "quick click",
      await p.evaluate(() => [
        document.querySelector("#wave").hidden,
        window.track?.readyState,
        document.querySelector("#notice").textContent,
      ]),
    );
    await p.waitForSelector("#wave", { timeout: 3000 });
    assert.equal(await p.evaluate(() => window.track.readyState), "live");
    await p.click("#mic");
    await p.waitForSelector("text=I missed that", { timeout: 4000 });
    assert.equal(clips, 1);
    assert.equal(await p.evaluate(() => window.track.readyState), "ended");
    await p.click("#mic");
    await p.waitForSelector("#wave", { timeout: 3000 });
    await p.click("#stop");
    assert.equal(await p.evaluate(() => window.track.readyState), "ended");
    await p.evaluate(
      () =>
        (navigator.mediaDevices.getUserMedia = async () => {
          throw new DOMException("Denied", "NotAllowedError");
        }),
    );
    await p.click("#mic");
    await p.waitForSelector("text=Allow microphone access", { timeout: 4000 });
    assert.equal(clips, 1);
    assert.equal(await p.isVisible("#wave"), false);
    console.log(
      "Tap, toggle, media payload, cancellation, permission failure passed",
    );
  } finally {
    await b.close();
  }
})();
