const { chromium } = require("playwright");
const assert = require("node:assert/strict");
async function run() {
  const password = require("fs").readFileSync(0, "utf8");
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    p.setDefaultTimeout(45000);
    await p.goto("http://127.0.0.1:" + process.argv[2]);
    await p.fill("#name", "Sanjida");
    await p.click("#unlock button");
    await p.fill("#pass", password);
    await p.click("#login button");
    await p.waitForSelector("#send");
    await p.click("#stop");
    await p.click("#settings");
    await p.click("text=Voice & movement");
    await p.check("#cloud");
    await p.selectOption("#lang", "bn");
    await p.click("#menu .close");
    await p.evaluate(async () => {
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.context === ctx || !this.onended || !this.buffer)
          return start.apply(this, args);
        window.lastPlayback = {
          duration: (window.lastPlayback?.duration || 0) + this.buffer.duration,
          state: this.context.state,
        };
        return start.apply(this, args);
      };
      const r = await fetch("/api/speak", {
        method: "POST",
        headers: { "X-Teddy": "1", "Content-Type": "application/json" },
        body: JSON.stringify({ text: "তুমি কেমন আছো? আজ তুমি কী করছো?" }),
      });
      if (!r.ok) throw Error((await r.json()).error);
      const data = new Int16Array(await r.arrayBuffer());
      const ctx = new AudioContext();
      const buffer = ctx.createBuffer(1, data.length, 24000);
      buffer.copyToChannel(
        Float32Array.from(data, (x) => x / 32768),
        0,
      );
      navigator.mediaDevices.getUserMedia = async () => {
        const dst = ctx.createMediaStreamDestination(),
          s = ctx.createBufferSource();
        s.buffer = buffer;
        s.connect(dst);
        window.finished = false;
        s.onended = () => (window.finished = true);
        s.start(ctx.currentTime + 0.4);
        return dst.stream;
      };
    });
    for (const path of ["hear", "chat", "speak"])
      p.on("response", async (r) => {
        if (new URL(r.url()).pathname === "/api/" + path)
          console.log(
            path,
            r.status(),
            path === "speak" && r.ok()
              ? (await r.body()).length
              : await r.text(),
          );
      });
    let done = p.waitForResponse((r) => r.url().endsWith("/api/speak"), {
      timeout: 90000,
    });
    await p.locator("#mic").hover();
    await p.mouse.down();
    await p.waitForSelector("#wave");
    await p.waitForFunction(() => window.finished);
    await p.waitForTimeout(350);
    await p.mouse.up();
    const response = await Promise.race([
      done,
      p
        .locator("#notice")
        .filter({ hasText: /Gemini|quota|unavailable|missed|retry|model/i })
        .waitFor({ timeout: 90000 })
        .then(() => {
          throw Error("Voice unavailable");
        }),
    ]);
    assert(response.ok());
    assert((await response.body()).length > 24000);
    await p.waitForFunction(
      () =>
        window.lastPlayback?.state === "running" &&
        window.lastPlayback.duration > 0.5,
    );
    assert((await p.evaluate(() => window.lastPlayback.duration)) > 0.5);
    await p.click("#letters");
    await p.locator("#transcript p").nth(1).waitFor({ timeout: 5000 });
    const turns = await p.locator("#transcript p").allTextContents();
    assert.equal(turns.length, 2);
    assert.match(turns[0], /কেমন/);
    assert.match(turns[1], /[\u0980-\u09ff]/);
    console.log("Bengali voice round trip passed");
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
