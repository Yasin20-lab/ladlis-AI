import test from "node:test";
import assert from "node:assert/strict";
import { speechPlan } from "../static/js/segments.js";
global.window = {};
const { readFrames } = await import("../static/js/timing.js");
function capture() {
  const words = [];
  const plan = speechPlan((text, lang, style) =>
    words.push([text, lang, style]),
  );
  return { words, plan };
}
for (const [lang, first, second] of [
  ["en", "My friend Dr. Dee is 1.5 metres tall.", "I barely reach her knees!"],
  ["hi", "मैं यहाँ हूँ।", "क्या हुआ?"],
  ["bn", "আমি শুনছি।", "কী হয়েছে বলো?"],
]) {
  test(lang + " is emitted once, before final metadata", () => {
    const { words, plan } = capture();
    const msg = first + " " + second;
    for (let n = 1; n <= msg.length; n++)
      plan.update({
        partial: msg.slice(0, n),
        style: "gentle",
        language: lang,
      });
    assert.deepEqual(words, [[first, lang, "gentle"]]);
    plan.update({
      partial: msg,
      style: "gentle",
      language: lang,
      closed: true,
    });
    plan.finish({ reply: msg, voice_style: "gentle", language: lang });
    assert.deepEqual(words, [
      [first, lang, "gentle"],
      [second, lang, "gentle"],
    ]);
  });
}
test("Roman Bangla is never passed to an English voice or sliced at display offsets", () => {
  const { plan, words } = capture();
  const item = {
    partial: "Ami bhalo achi! Tumi?",
    language: "bn",
    style: "bright",
    closed: true,
  };
  plan.update(item);
  assert.equal(words.length, 0);
  plan.update({ ...item, spoken: "আমি ভালো আছি! তু" });
  assert.equal(words.length, 1);
  plan.finish({
    reply: item.partial,
    speech_text: "আমি ভালো আছি! তুমি?",
    language: "bn",
    voice_style: "bright",
  });
  assert.deepEqual(
    words.map((w) => w[0]),
    ["আমি ভালো আছি!", "তুমি?"],
  );
});
test("No punctuation and very short interjections flush without duplicates", () => {
  const { plan, words } = capture();
  const answer = { language: "hi", voice_style: "soft", reply: "ओह! सुनो ना" };
  plan.finish(answer);
  plan.finish(answer);
  assert.deepEqual(
    words.map((w) => w[0]),
    [answer.reply],
  );
});
function frame(bytes) {
  return new Response(
    new ReadableStream({
      start(c) {
        for (const byte of bytes) c.enqueue(Uint8Array.of(byte));
        c.close();
      },
    }),
  );
}
test("PCM frames tolerate byte-level fragmentation and reject dropped tails", async () => {
  const samples = [];
  await readFrames(frame([4, 0, 0, 0, 1, 0, 255, 255, 0, 0, 0, 0]), (a) =>
    samples.push(...a),
  );
  assert.deepEqual(samples, [1, -1]);
  await assert.rejects(readFrames(frame([4, 0, 0, 0, 0]), () => {}));
});
