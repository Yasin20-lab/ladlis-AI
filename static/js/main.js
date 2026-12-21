import { makeBear } from "./bear.js";
import { voice } from "./voice.js?v=voice6";
import { begin, mark, serverTiming, readFrames } from "./timing.js";
const $ = (id) => document.getElementById(id),
  note = (text) => ($("notice").textContent = text);
let room = crypto.randomUUID(),
  last = [],
  pending,
  privateChat = false,
  touch = 0;
// Some mobile keyboards resize only the visual viewport and pan the page.
function fitViewport() {
  const view = window.visualViewport;
  if (view && view.scale !== 1) return;
  const h = Math.round(view?.height || innerHeight);
  document.documentElement.style.setProperty("--visible", h + "px");
  document.documentElement.style.setProperty(
    "--pan",
    (view?.offsetTop || 0) + "px",
  );
  document.body.classList.toggle("compact", h < 490);
  document.body.classList.toggle("tiny", h < 295);
}
fitViewport();
window.addEventListener("resize", fitViewport);
window.visualViewport?.addEventListener("resize", fitViewport);
window.visualViewport?.addEventListener("scroll", fitViewport);
if (!document.fullscreenEnabled) $("full").hidden = true;
const paths = {
  mic: "M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v4M9 22h6",
  gift: "M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C1 8 8 -3 12 8C23 8 16 -3 12 8",
  go: "M3 4l18 8-18 8 3-8zM6 12h14",
  sound: "M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14",
};
function icon(id, d = paths[id]) {
  $(id).innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="' +
    d +
    '"/></svg>';
}
Object.keys(paths).forEach((id) => icon(id));
function setupBear() {
  try {
    return makeBear($("bear"), (a) => {
      if (
        !$("gate").hidden ||
        pending ||
        speech.active ||
        Date.now() - touch < 900
      )
        return;
      touch = Date.now();
      bear.play(a);
      burst("hearts", 5);
    });
  } catch {
    note("Please enable WebGL 2 to see Teddy.");
    return { play() {} };
  }
}
const bear = setupBear();
$("low").checked = $("dust").hidden = !!bear.low;
const speech = voice(
  $,
  bear,
  api,
  note,
  (clip, lang, transcript) => submit(transcript || "", clip, lang),
  cancel,
);
$("sound").onclick = () =>
  icon(
    "sound",
    speech.mute() ? "M3 9h4l5-4v14l-5-4H3zM16 9l6 6M22 9l-6 6" : paths.sound,
  );
const pauses = new Map();
function remaining(key) {
  return Math.max(0, Math.ceil(((pauses.get(key) || 0) - Date.now()) / 1000));
}
api.voiceDelay = () => remaining("speak");
function pause(key, seconds) {
  if (seconds > 0) pauses.set(key, Date.now() + 1000 * seconds);
}
async function api(path, data = {}, signal, onChunk) {
  const group = path.startsWith("hear?") ? "chat" : path;
  if (Date.now() < pauses.get(group))
    throw Object.assign(
      Error("I'm taking a little breather. Try again in a bit ♡"),
      { code: "cooldown", status: 429, retrySeconds: remaining(group) },
    );
  const ctrl = new AbortController();
  const abort = () => ctrl.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(
    () => ctrl.abort(new Error("That took too long. Try again?")),
    36000,
  );
  try {
    return await request(path, data, ctrl.signal, onChunk, group);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
async function request(path, data, signal, onChunk, group) {
  const blob = data instanceof Blob;
  let r = await fetch("/api/" + path, {
    method: "POST",
    signal,
    headers: {
      Accept:
        path === "speak" && onChunk
          ? "application/x-teddy-pcm"
          : onChunk
            ? "application/x-ndjson"
            : "application/json",
      ...(blob && onChunk ? { "X-Room": room } : {}),
      "X-Teddy": "1",
      "Content-Type": blob ? data.type : "application/json",
    },
    body: blob ? data : JSON.stringify(data),
  });
  if (group === "chat")
    pause("speak", Number(r.headers.get("X-Voice-Retry-After")));
  if (!r.ok) {
    if (
      [429, 503].includes(r.status) &&
      ["chat", "speak"].includes(group) &&
      (r.status === 429 || r.headers.has("Retry-After"))
    )
      pause(group, Number(r.headers.get("Retry-After")) || 60);
    if (r.status === 401 && privateChat) {
      location.reload();
      throw Error("Locked");
    }
    throw Object.assign(
      Error(
        (await r.json().catch(() => null))?.error ||
          {
            401: "That passphrase didn’t fit. Try again?",
            429: "A little breather… try again in a minute.",
            413: "That clip was too long.",
          }[r.status] ||
          "Couldn’t connect. Please try again.",
      ),
      {
        code:
          r.headers.get("X-Voice-Error") ||
          (r.status === 429 ? "rate-limit" : "http-error"),
        status: r.status,
        retrySeconds: Number(r.headers.get("Retry-After")) || undefined,
      },
    );
  }
  if (
    onChunk &&
    path === "speak" &&
    r.headers.get("content-type")?.includes("x-teddy-pcm")
  )
    return readFrames(r, onChunk);
  if (!onChunk || !r.headers.get("content-type")?.includes("ndjson"))
    return path === "speak" ? r.arrayBuffer() : r.json();
  const reader = r.body.getReader(),
    decoder = new TextDecoder();
  let buffer = "",
    final;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        if (!line) continue;
        const item = JSON.parse(line);
        if (item.error) {
          pause(group, item.retry_in);
          console.warn("[Teddy chat] stream error", {
            reason: item.reason || "provider",
            status: item.status,
            retrySeconds: item.retry_in,
          });
          throw Error(item.error);
        }
        if (item.done || item.reply) final = item;
        else onChunk(item);
      }
      if (done) break;
    }
    if (!final) throw Error("The connection stopped early.");
    return final;
  } finally {
    reader.cancel().catch(() => {});
  }
}
window.onunhandledrejection = (e) => {
  if (e.reason.name !== "AbortError") note(e.reason.message);
};
function burst(kind, n = 24) {
  if (kind === "none" || matchMedia("(prefers-reduced-motion: reduce)").matches)
    return;
  if (bear.low || innerWidth < 540) n = Math.ceil(n / 2);
  for (let j = 0; j < n; j++) {
    let el = document.createElement("i");
    el.className = "burst " + kind;
    el.textContent = {
      flowers: "",
      hearts: "♥",
      butterflies: "",
      confetti: "⬥",
    }[kind];
    el.style.cssText =
      "left:" +
      Math.random() * 98 +
      "%;color:hsl(" +
      Math.random() * 54 +
      " 94% 71%);font-size:" +
      (16 + Math.random() * 23) +
      "px;--dx:" +
      (Math.random() - 0.5) * 200 +
      "px;animation-delay:" +
      Math.random() * 0.7 +
      "s;opacity:0";
    el.animate(
      [{ opacity: 0 }, { opacity: 1, offset: 0.23 }, { opacity: 0 }],
      3600,
    );
    document.body.append(el);
    setTimeout(() => el.remove(), 4500);
  }
}
for (let i = 0; i < (innerWidth < 600 ? 16 : 39); i++) {
  let star = document.createElement("i");
  star.textContent = i % 3 ? "✦" : "♡";
  star.style.cssText =
    "top:" +
    Math.random() * 90 +
    "%;left:" +
    Math.random() * 99 +
    "%;font-size:" +
    (11 + Math.random() * 23) +
    "px;animation-delay:-" +
    Math.random() * 4 +
    "s";
  $("dust").append(star);
}
let propTimer;
function show(
  text,
  animation = "idle",
  lang = "en",
  style = "soft",
  fx = "none",
  read = true,
  spoken = "",
) {
  $("bubble").textContent = text;
  $("bubble").scrollTop = 0;
  bear.play(animation);
  burst(fx);
  $("zzz").hidden = animation !== "sleep";
  clearTimeout(propTimer);
  const prop = $("present");
  prop.replaceChildren();
  if (["flowers", "chocolate", "kiss"].includes(animation)) {
    const gift = new Image();
    gift.src =
      "/static/assets/" +
      { flowers: "bouquet", chocolate: "chocolate", kiss: "icon" }[animation] +
      ".svg";
    gift.alt = animation;
    prop.append(gift);
    propTimer = setTimeout(() => prop.replaceChildren(), 3150);
  }
  last = [spoken || text, lang, style, animation === "wake", read, text];
  if (read) speech.talk(...last);
}
const welcome =
  "Finally, Sanjida ji! Aap aa gayi! Main kab se aapka intezaar kar raha tha. Pata hai? Yasin ne mujhe specially sirf aapke liye design kiya hai. Ab se main aapka little teddy hoon! Hehe!";
function intro() {
  note("");
  $("menu").close();
  show(welcome, "wake", "hi", "bright", "flowers");
  burst("butterflies", 7);
  burst("hearts", 13);
}
$("intro").onclick = intro;
$("repeat").onclick = () => {
  note("");
  speech.replay(last);
};
function openChat() {
  privateChat = true;
  $("private").hidden = $("chat").hidden = $("letters").hidden = false;
  $("login").hidden = true;
}
$("unlock").onsubmit = async (e) => {
  e.preventDefault();
  speech.prepare();
  let b = e.submitter || $("unlock").querySelector("button");
  b.disabled = true;
  try {
    let res = await api("wake", { name: $("name").value });
    if (!res.awake) {
      $("hint").textContent = "Mmm… still dreaming. Try another name?";
      $("name").select();
      return;
    }
    $("gate").hidden = true;
    $("awake").hidden = $("login").hidden = $("intro").hidden = false;
    if (res.private) openChat();
    intro();
  } finally {
    b.disabled = false;
  }
};
$("login").onsubmit = async (e) => {
  e.preventDefault();
  await api("login", { password: $("pass").value });
  $("pass").value = "";
  openChat();
  note("");
  if (!matchMedia("(pointer: coarse)").matches) $("message").focus();
};
function cancel() {
  pending?.abort();
  pending = null;
  $("repeat").disabled = false;
  $("go").disabled = false;
  speech.stop();
  note("");
}
$("send").onsubmit = async (e) => {
  e.preventDefault();
  await submit($("message").value.trim());
};
async function submit(text, clip, lang) {
  if ((!text && !clip) || pending) return;
  if (speech.active) speech.stop();
  if (!clip && !lang) begin("text");
  mark("submission");
  speech.prepare();
  const turn = speech.turn();
  note("");
  if (!clip && !lang) $("message").value = "";
  $("go").disabled = true;
  bear.play("think");
  $("zzz").hidden = true;
  $("bubble").textContent = clip ? "Listening back…" : "“" + text + "”  · · ·";
  const req = (pending = new AbortController());
  $("repeat").disabled = true;
  try {
    const preview = (item) => {
      const { partial, heard } = item;
      if (heard && pending === req) {
        mark("recognitionDone");
        text = heard;
        $("bubble").textContent = "“" + text + "”  · · ·";
      }
      if (pending !== req || !partial) return;
      mark("visibleText");
      if ($("bubble").textContent !== partial)
        $("bubble").textContent = partial;
      turn.preview(item);
    };
    let a = await api(
      clip ? "hear?lang=" + lang : "chat",
      clip || { text, room },
      req.signal,
      preview,
    );
    if (clip && typeof a.text === "string") {
      if (!a.text.trim())
        throw Error("I missed that. Tap the mic and try again.");
      preview({ heard: a.text });
      a = await api("chat", { text, room }, req.signal, preview);
    }
    if (pending === req) {
      mark("visibleText");
      mark("responseDone");
      serverTiming(a.timing);
      show(
        a.reply,
        a.animation,
        a.language,
        a.voice_style,
        a.optional_surprise === "none" && a.animation === "celebrate"
          ? "confetti"
          : a.optional_surprise,
        false,
        a.speech_text,
      );
      // Speech is independent of a successful, displayed chat turn.
      void turn.finish(a);
    }
  } catch (err) {
    if (pending === req) {
      speech.stop();
      if (!$("message").value) $("message").value = text;
      note(err.message + (text ? " Tap send to retry." : ""));
      bear.play("sad");
    }
  } finally {
    if (pending === req) {
      pending = null;
      $("go").disabled = false;
      $("repeat").disabled = false;
    }
  }
}
$("settings").onclick = async () => {
  $("menu").showModal();
  if (privateChat) await memories();
};
$("leda").onchange = () => speech.stop();
$("cloud").onchange = () => {
  speech.stop();
  speech.setCloud($("cloud").checked);
  note("");
};
document
  .querySelectorAll(".close")
  .forEach((b) => (b.onclick = () => b.parentNode.close()));
$("theme").onclick = () => {
  $("theme").textContent = document.body.classList.toggle("night")
    ? "Sunshine"
    : "Moonlight";
};
$("low").onchange = () => {
  bear.low = $("low").checked;
  $("dust").hidden = bear.low;
};
$("full").onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen();
$("logout").onclick = async () => {
  cancel();
  await api("logout");
  location.reload();
};
function button(parent, text, fn) {
  let b = document.createElement("button");
  b.textContent = text;
  b.onclick = fn;
  parent.append(b);
  return b;
}
async function memories() {
  let data = await api("list");
  $("remember").checked = data.enabled;
  $("notes").replaceChildren();
  for (let [id, text] of data.notes) {
    let row = document.createElement("div");
    $("notes").append(row);
    button(row, text, async () => {
      let value = prompt("Edit memory", text);
      if (value?.trim()) {
        await api("edit", { id, text: value });
        memories();
      }
    });
    button(row, "Forget", async () => {
      await api("forget", { id });
      memories();
    });
  }
}
$("remember").onchange = () => api("toggle", { on: $("remember").checked });
$("clear").onclick = async () => {
  if (confirm("Forget every saved memory?")) {
    await api("clear");
    memories();
  }
};
function fresh() {
  cancel();
  room = crypto.randomUUID();
  $("history").close();
  $("message").value = "";
  show("A fresh page, just for us ♡", "wave", "en", "soft", "none", false);
}
$("fresh").onclick = fresh;
$("erase").onclick = async () => {
  if (confirm("Delete all conversations?")) {
    cancel();
    await api("erase");
    fresh();
  }
};
async function history() {
  let data = await api("list");
  $("rooms").replaceChildren();
  for (let [id, title] of data.rooms) {
    let row = document.createElement("div");
    $("rooms").append(row);
    button(row, (room === id ? "♥ " : "") + title, async () => {
      cancel();
      room = id;
      await history();
    });
    button(row, "Delete", async () => {
      if (confirm("Delete this chat?")) {
        await api("delete", { room: id });
        if (room === id) fresh();
        else history();
      }
    });
  }
  let turns = (await api("history", { room })).turns;
  $("transcript").replaceChildren();
  for (let text of turns.flat()) {
    let p = document.createElement("p");
    p.textContent = text;
    $("transcript").append(p);
  }
  if (turns.length && !pending)
    show(turns.at(-1)[1], "idle", "auto", "soft", "none", false);
}
$("letters").onclick = () => {
  $("history").showModal();
  history();
};
$("gift").onclick = () => {
  if (!pending) $("gifts").showModal();
};
let surprises = [
  [
    "Teddy hug",
    "Arms open this wide… and a little wider for you!",
    "hug",
    "en",
    "hearts",
  ],
  ["Flowers", "Tomar jonno ek mutho boshonto!", "flowers", "bn", "flowers"],
  [
    "Chocolate",
    "I saved the last one for you. Okay, the last three.",
    "chocolate",
  ],
  ["Dance", "Madam ji, ek step aapka, ek mera!", "dance", "hi", "confetti"],
  ["A tiny joke", "Why did I skip dessert? I was already stuffed!", "laugh"],
  [
    "বাংলা চিঠি",
    "তোমার হাসিটা যেন শীতের সকালের একটুখানি রোদ।",
    "blush",
    "bn",
    "hearts",
  ],
  [
    "A little courage",
    "Tiny steps count too. What’s one little thing we can do together?",
    "smile",
  ],
  [
    "Morning",
    "Good morning, sleepyhead! Aaj ka first smile mere liye?",
    "wave",
    "hi",
    "butterflies",
  ],
  ["Bedtime", "চোখ বুজে ফেলো, আমি তারাগুলো গুনছি। শুভরাত্রি।", "sleep", "bn"],
  [
    "A tiny kiss",
    "Sending you a pocketful of good luck!",
    "kiss",
    "en",
    "hearts",
  ],
  [
    "Butterflies",
    "Psst… hold still. One might land on your nose!",
    "celebrate",
    "en",
    "butterflies",
  ],
];
for (let [title, text, a, lang = "en", fx] of surprises)
  button($("choices"), title, () => {
    $("gifts").close();
    note("");
    const spoken =
      {
        Flowers: "তোমার জন্য এক মুঠো বসন্ত!",
        Dance: "मैडम जी, एक स्टेप आपका, एक मेरा!",
        Morning: "Good morning, sleepyhead! आज का first smile मेरे लिए?",
      }[title] || "";
    show(text, a, lang, "soft", fx, true, spoken);
  });
const envelope = button($("choices"), "♥", () => {
  $("gifts").close();
  note("");
  const text =
    "Yasin ne mujhe bahut saari coding se banaya hai, lekin mujhe banane ki wajah aapki ek smile hai. I hope I can make your ordinary days a little more special.";
  $("ink").textContent = text;
  $("letter").showModal();
  show(text, "smile", "hi", "soft", "hearts");
});
envelope.id = "envelope";
envelope.setAttribute("aria-label", "Open the hidden letter");
$("letter").onclose = () => speech.stop();
