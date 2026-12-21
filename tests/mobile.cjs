const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const sizes = [
  [320, 568],
  [360, 640],
  [390, 844],
  [412, 915],
  [430, 932],
];
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
      viewport: { width: 320, height: 568 },
      ignoreHTTPSErrors: true,
    });
    p.setDefaultTimeout(10000);
    const issues = [];
    p.on("pageerror", (e) => issues.push(e.message));
    await p.goto("https://127.0.0.1:5052/");
    await p.waitForFunction(() => document.querySelector("#mic svg"));
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(850);
    assert(
      await p.evaluate(
        () =>
          isSecureContext &&
          !!navigator.mediaDevices &&
          !!document.querySelector("#bear").getContext("webgl2"),
      ),
    );
    async function check(w, h, state) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForFunction(
        (h) =>
          Math.abs(
            parseInt(
              document.documentElement.style.getPropertyValue("--visible"),
            ) - h,
          ) < 2,
        h,
      );
      await p.waitForTimeout(175);
      const result = await p.evaluate((state) => {
        const $ = (sel) => document.querySelector(sel);
        const bounds = (sel) => $(sel).getBoundingClientRect();
        const card = bounds("#card"),
          stage = bounds("#bear"),
          header = bounds("header");
        const errors = [];
        if (
          document.documentElement.scrollWidth > innerWidth + 1 ||
          document.body.scrollWidth > innerWidth + 1
        )
          errors.push("scroll");
        if (
          stage.width < 60 ||
          stage.height < 50 ||
          stage.top < header.bottom - 2 ||
          (stage.bottom > card.top + 1 && stage.right > card.left + 1)
        )
          errors.push("bear " + JSON.stringify([stage, header, card]));
        for (const sel of [
          "#card",
          ...(state === "gate"
            ? ["#name", "#unlock button"]
            : state === "login"
              ? ["#pass", "#login button"]
              : ["#gift", "#mic", "#message", "#go", "#stop", "#repeat"]),
        ]) {
          const b = bounds(sel);
          if (
            b.left < -0.5 ||
            b.right > innerWidth + 0.5 ||
            b.top < 0 ||
            b.bottom > innerHeight + 0.5 ||
            b.width < 1
          )
            errors.push(sel + " outside " + JSON.stringify(b));
          if (
            ["#mic", "#go", "#gift"].includes(sel) &&
            (b.height < 44 || b.width < 44)
          )
            errors.push(sel + " touch");
          if (
            sel !== "#card" &&
            !$(sel).contains(
              document.elementFromPoint(
                b.left + b.width / 2,
                b.top + b.height / 2,
              ),
            )
          )
            errors.push(sel + " covered");
        }
        return errors;
      }, state);
      if (result.length) issues.push([w, h, state, ...result]);
      if ([320, 390, 568].includes(w))
        await p.screenshot({
          path: ".cache/view-" + w + "-" + h + "-" + state + ".png",
        });
    }
    for (const [w, h] of sizes) await check(w, h, "gate");
    await p.fill("#name", "Sanjida");
    await p.tap("#unlock button");
    await p.waitForSelector("#pass");
    for (const [w, h] of sizes) await check(w, Math.round(h * 0.58), "login");
    await p.fill("#pass", "temporary-test");
    await p.tap("#login button");
    await p.waitForSelector("#mic");
    await p.tap("#stop");
    assert(
      (await p.context().cookies()).some(
        (c) => c.secure && c.httpOnly && c.sameSite === "Strict",
      ),
    );
    await p.waitForTimeout(900);
    for (const [w, h] of sizes) {
      await check(w, h, "chat");
      await p.tap("#message");
      await check(w, Math.round(h * 0.57), "keyboard");
      await p.evaluate(() => {
        document.activeElement.blur();
        document.querySelector("#notice").textContent =
          "My teddy voice is resting. We can still chat here ♡";
      });
      await check(h, w, "landscape");
      await check(h, Math.round(w * 0.55), "short");
      await p.evaluate(
        () => (document.querySelector("#notice").textContent = ""),
      );
    }
    await check(320, 568, "chat");
    await p.tap("#settings");
    await p.tap("text=Voice & movement");
    assert(
      await p.evaluate(() => {
        const d = document.getElementById("menu");
        return d.scrollWidth <= d.clientWidth + 1;
      }),
    );
    await p.tap("#menu .close");
    await p.tap("#gift");
    await p.tap("text=Flowers");
    await p.waitForSelector("#present img");
    await p.waitForTimeout(550);
    await check(320, 568, "gift");
    console.log(
      "Layout errors",
      issues.length,
      JSON.stringify(issues.slice(0, 4)),
    );
    assert.equal(issues.length, 0);
    console.log(
      "HTTPS mobile geometry, touch interactions, keyboard-sized views, landscape, gift and cookie checks passed",
    );
  } finally {
    await browser.close();
  }
})();
