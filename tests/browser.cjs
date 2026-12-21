const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader", "--use-fake-device-for-media-stream"],
  });
  try {
    let p = await b.newPage({ viewport: { width: 1280, height: 840 } });
    p.on("pageerror", (e) => console.log(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text());
    });
    await p.goto("http://127.0.0.1:5051");
    await p.waitForTimeout(1600);
    await p.screenshot({ path: "desktop.png" });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForTimeout(700);
    await p.screenshot({ path: "phone.png" });
    await p.fill("#name", "wrong");
    await p.click("#unlock button");
    await p.waitForSelector("text=still dreaming", { timeout: 5000 });
    await p.fill("#name", "sAnJiDa");
    await p.click("#unlock button");
    await p.fill("#pass", "temporary-test");
    await p.click("#login button");
    await p.waitForSelector("#send", { timeout: 6000 });
    await p.waitForTimeout(2500);
    await p.screenshot({ path: "awake.png" });
    await p.click("#stop");
    await p.evaluate(() =>
      document.querySelectorAll("i.burst").forEach((x) => x.remove()),
    );
    await p.click("#bear", { position: { x: 195, y: 210 } });
    await p.waitForSelector("i.burst", { state: "attached", timeout: 1500 });
    await p.fill("#message", "Hello");
    await p.click("#go");
    await p.waitForSelector("text=Tap send to retry", { timeout: 4000 });
    await p.route("**/api/chat", (route) => route.abort());
    await p.click("#go");
    await p.waitForSelector("text=Failed to fetch", { timeout: 4000 });
    await p.click("#gift");
    await p.click("text=Flowers");
    await p.waitForSelector("text=Tomar jonno");
    await p.waitForTimeout(800);
    await p.screenshot({ path: "flowers.png" });
    await p.click("#gift");
    await p.click("#envelope");
    await p.waitForSelector("#ink");
    await p.waitForTimeout(800);
    await p.screenshot({ path: "letter.png" });
    await p.click("#letter .close");
    await p.setViewportSize({ width: 360, height: 385 });
    await p.fill("#message", "Mini keyboard check");
    const send = await p.locator("#go").boundingBox();
    if (!send || send.y + send.height > 385 || send.x + send.width > 360)
      throw Error("Send hidden");
    await p.setViewportSize({ width: 390, height: 844 });
    await p.click("#settings");
    await p.click("text=Little memories");
    await p.check("#remember");
    await p.click("text=Voice & movement");
    await p.check("#cloud");
    await p.click("#menu .close");
    await p.context().grantPermissions(["microphone"]);
    await p.route("**/api/hear?*", (route) =>
      route.fulfill({ json: { text: "Mic test" } }),
    );
    await p.locator("#mic").hover();
    await p.mouse.down();
    await p.waitForSelector("#wave", { timeout: 5000 });
    await p.waitForTimeout(450);
    await p.mouse.up();
    await p.waitForSelector("text=Mic test", { timeout: 5000 });
    await p.click("#letters");
    await p.click("#fresh");
    console.log(
      "passed, canvas frames/sec",
      await p.evaluate(async () => {
        let n = 0,
          t = performance.now(),
          gl = document.querySelector("canvas").getContext("webgl2"),
          draw = gl.clear;
        gl.clear = function (...args) {
          n++;
          return draw.apply(this, args);
        };
        while (performance.now() - t < 3000) {
          await new Promise(requestAnimationFrame);
        }
        return (n * 1000) / (performance.now() - t);
      }),
    );
  } finally {
    await b.close();
  }
})();
