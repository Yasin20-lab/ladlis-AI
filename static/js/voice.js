import { microphone } from "./microphone.js?v=6";
import { firstBoundary } from "./segments.js";
import { mark, segment, elapsed } from "./timing.js";
import {
  base,
  voiceId,
  candidate,
  rankVoices,
  delivery,
  runs,
  phonetic,
} from "./voice-selection.js";
function log(event, details = {}, warn = false) {
  // Never log prompts, transcripts, audio or request bodies.
  console[warn ? "warn" : "debug"]("[Teddy voice] " + event, details);
}
const samples = {
  en: "Hehe! Here's a little teddy hug!",
  bn: "হিহি! তোমার জন্য একটা ছোট্ট আলিঙ্গন!",
  hi: "हीही! आपके लिए एक नन्ही सी झप्पी!",
};
const greeting = "/static/audio/welcome.wav";
const scripts = { bn: /[\u0980-\u09ff]/, hi: /[\u0900-\u0963\u0966-\u097f]/ };
function language(text, hint) {
  if (scripts.bn.test(text)) return "bn";
  if (scripts.hi.test(text)) return "hi";
  if (
    /\b(ami|tumi|amar|tomar|kemon|bhalo|khub|achhi|hoyeche|kharap|jonno)\b/i.test(
      text,
    )
  )
    return "bn";
  if (
    /\b(aap|tum|mera|hoon|aapka|kaise|nahi|hai|accha|bahut|haan)\b/i.test(text)
  )
    return "hi";
  return hint;
}
export function voice($, bear, api, note, send, cancel) {
  const synth = window.speechSynthesis;
  let voices = [],
    ctx,
    gain,
    meter,
    frame,
    seq = 0,
    muted = false,
    controller,
    cancelNative;
  let nextTime = 0,
    cache,
    activeKey;
  const sources = new Set();
  // Only public, fixed greetings and gifts are reusable across turns.
  const staticClips = new Map();
  let fixedKey;
  const preferences = new Map(),
    unavailable = new Map();
  $("leda").checked = true;
  const picker = $("voices");
  const picked = () => voices.find((v) => voiceId(v) === picker.value);
  function populate() {
    const selected = picker.value;
    const inventory = synth?.getVoices() || [];
    voices = inventory.filter(candidate);
    log("inventory", {
      supported: !!synth,
      total: inventory.length,
      usable: voices.length,
      locales: [...new Set(voices.map((v) => v.lang))],
    });
    picker.replaceChildren(new Option("Match language", ""));
    for (const v of voices)
      picker.add(new Option(v.name + " · " + v.lang, voiceId(v)));
    picker.value = voices.some((v) => voiceId(v) === selected) ? selected : "";
    $("previewVoice").disabled = !picked();
    if (!picked()) $("keepVoice").disabled = true;
  }
  populate();
  synth?.addEventListener("voiceschanged", populate);
  picker.onchange = () => {
    $("previewVoice").disabled = !picked();
    $("keepVoice").disabled = true;
  };
  $("previewVoice").onclick = async () => {
    const v = picked();
    if (!v || $("go").disabled) return;
    stop();
    const id = seq;
    try {
      await device(samples[base(v)], v, "bright", id);
      if (id === seq && picked() === v) $("keepVoice").disabled = false;
    } catch {
      $("voiceHint").textContent =
        "That voice couldn’t play here. Try another?";
    }
  };
  $("keepVoice").onclick = () => {
    const v = picked();
    if (!v) return;
    preferences.set(base(v), voiceId(v));
    unavailable.delete(voiceId(v));
    $("leda").checked = true;
    $("voiceHint").textContent =
      "I’ll use " + v.name + " for " + v.lang + " until refresh ♡";
  };
  $("resetVoice").onclick = () => {
    preferences.clear();
    unavailable.clear();
    picker.value = "";
    picker.onchange();
    $("leda").checked = true;
    $("voiceHint").textContent = "I’ll match your language ♡";
  };
  function ranked(lang) {
    return rankVoices(voices, lang, preferences).filter(
      (v) => (unavailable.get(voiceId(v)) || 0) <= Date.now(),
    );
  }
  async function refreshVoices(id) {
    if (!synth) return;
    if (!voices.length) {
      populate();
      if (!voices.length)
        await new Promise((resolve) => {
          const done = () => {
            clearTimeout(timer);
            synth.removeEventListener?.("voiceschanged", done);
            resolve();
          };
          const timer = setTimeout(done, 450);
          synth.addEventListener?.("voiceschanged", done);
        });
    }
    if (id === seq) populate();
  }
  // Select a single voice for the entire reply. A second candidate can
  // only be tried if the first engine failed before its start event.
  async function fallback(text, lang, original, style, id, row) {
    if (!synth) throw Error("Speech synthesis unsupported");
    if (!voices.length) await refreshVoices(id);
    if (id !== seq) return;
    const parts = runs(text, lang);
    const languages = new Set([lang, ...parts.map((p) => p.lang), "en"]);
    let failure;
    for (const locale of languages) {
      const choices = ranked(locale);
      if (!choices.length) continue;
      const roman =
        locale === "en" && original && !/[\u0900-\u09ff]/u.test(original);
      const words = roman
        ? original
        : parts
            .map((p) =>
              p.lang === "en" || p.lang === locale
                ? p.text
                : phonetic(p.text, p.lang),
            )
            .join("");
      if (!words.trim()) continue;
      for (const v of choices) {
        if (id !== seq) return;
        try {
          if (row) row.voice = v.lang;
          await device(words, v, style, id);
          return;
        } catch (e) {
          if (e.began || e.blocked || id !== seq) throw e;
          failure = e;
        }
      }
    }
    log(
      "no usable fallback",
      { lang, available: voices.map((v) => v.lang) },
      true,
    );
    throw failure || Error("No compatible voice");
  }
  function context() {
    if (!ctx || ctx.state === "closed") {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      gain = ctx.createGain();
      meter = ctx.createAnalyser();
      meter.fftSize = 512;
      gain.connect(meter).connect(ctx.destination);
      gain.gain.value = +$("volume").value;
    }
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    return ctx;
  }
  $("volume").oninput = () => {
    if (gain) gain.gain.value = +$("volume").value;
  };
  function prepare() {
    try {
      context();
    } catch {
      /* Device speech can operate without Web Audio. */
    }
  }
  document.addEventListener("pointerdown", prepare, {
    once: true,
    capture: true,
  });
  // iOS may require the end of a touch gesture and may suspend after dictation.
  document.addEventListener("click", prepare, { capture: true });
  const mic = microphone($, context, stop, cancel, note, send);
  function stop() {
    seq++;
    mic.abort();
    controller?.abort();
    controller = null;
    const hadNative = !!cancelNative;
    cancelNative?.();
    if (hadNative || synth?.speaking || synth?.pending) synth?.cancel();
    for (const source of sources) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    sources.clear();
    nextTime = 0;
    activeKey = null;
    cancelAnimationFrame(frame);
    bear.mouth = 0;
  }
  function lips() {
    const bins = new Float32Array(meter.fftSize);
    function tick() {
      if (!sources.size) {
        bear.mouth = 0;
        return;
      }
      meter.getFloatTimeDomainData(bins);
      let total = 0;
      for (const value of bins) total += value * value;
      bear.mouth =
        ctx.state === "running"
          ? Math.min(1, Math.sqrt(total / bins.length) * 8)
          : 0;
      if (bear.mouth > 0.015) mark("signal");
      frame = requestAnimationFrame(tick);
    }
    tick();
  }
  function playBuffer(buffer) {
    if (ctx.state !== "running") throw Error("Tap Replay to allow sound.");
    let source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    nextTime = Math.max(ctx.currentTime + 0.015, nextTime);
    source.onended = () => {
      sources.delete(source);
      source.disconnect();
      if (!sources.size) {
        bear.mouth = 0;
        nextTime = 0;
        activeKey = null;
        cancelAnimationFrame(frame);
      }
    };
    source.start(nextTime);
    mark("scheduled");
    nextTime += buffer.duration;
    sources.add(source);
    if (sources.size === 1) lips();
  }
  function device(text, voice, style, id) {
    return new Promise((resolve, reject) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = voice.lang.replace("_", "-");
      u.voice = voice;
      const tune = delivery(voice, style);
      u.rate = tune.rate;
      u.pitch = tune.pitch;
      u.volume = +$("volume").value;
      let ended = false,
        began = false,
        pulse,
        cadence,
        timer;
      function end(error) {
        if (ended) return;
        ended = true;
        u.onstart = u.onboundary = u.onerror = u.onend = null;
        clearTimeout(timer);
        clearTimeout(pulse);
        clearTimeout(cadence);
        cancelNative = null;
        bear.mouth = 0;
        if (error) {
          const blocked = error === "not-allowed";
          log(
            "native error",
            { voice: voice.name, lang: u.lang, reason: error, began },
            true,
          );
          synth.cancel();
          if (!blocked) unavailable.set(voiceId(voice), Date.now() + 30000);
          reject(
            Object.assign(
              Error(blocked ? "Tap Replay to allow sound." : error),
              { began, blocked },
            ),
          );
        } else resolve();
      }
      cancelNative = () => end();
      function beat() {
        if (began && seq === id && synth.speaking && u.volume) {
          bear.mouth = 0.75;
          clearTimeout(pulse);
          pulse = setTimeout(() => (bear.mouth = 0), 140);
          clearTimeout(cadence);
          cadence = setTimeout(beat, 290 / u.rate);
        }
      }
      u.onstart = () => {
        if (ended || began || seq !== id) return;
        log("native start", { lang: u.lang, voice: voice.name });
        mark("deviceStart");
        began = true;
        clearTimeout(timer);
        timer = setTimeout(
          () => end("Voice timed out."),
          Math.max(10000, text.length * 200),
        );
        beat();
      };
      u.onboundary = beat;
      u.onend = () => {
        log("native end", { lang: u.lang, voice: voice.name, began });
        end(began ? null : "ended-without-start");
      };
      u.onerror = (e) => end(e.error || "synthesis-failed");
      timer = setTimeout(() => end("start-timeout"), 2400);
      try {
        if (synth.paused) synth.resume();
        log("native speak", {
          lang: u.lang,
          voice: voice.name,
          local: voice.localService,
          ...tune,
        });
        synth.speak(u);
      } catch (e) {
        end(e.name || "speak-exception");
      }
    });
  }
  async function cloudAudio(text, id, signal, key, intro, heard, row) {
    context();
    if (ctx.state !== "running") {
      await Promise.race([
        ctx.resume(),
        new Promise((resolve) => setTimeout(resolve, 500)),
      ]);
      if (ctx.state !== "running") throw Error("Tap Replay to allow sound.");
    }
    if (seq !== id) return;
    const cached =
      staticClips.get(key) || (key && cache?.key === key && cache.buffers);
    if (cached) {
      for (const buffer of cached) {
        playBuffer(buffer);
        heard();
      }
      return;
    }
    const buffers = [];
    const enqueue = (buffer) => {
      if (seq !== id) return;
      playBuffer(buffer);
      heard();
      if (key) buffers.push(buffer);
    };
    if (intro) {
      const r = await fetch(greeting, { signal });
      if (!r.ok) throw Error("Welcome audio unavailable.");
      enqueue(await ctx.decodeAudioData(await r.arrayBuffer()));
    } else {
      let count = 0;
      if (row) {
        mark("ttsStart");
        row.request = elapsed();
      }
      await api("speak", { text }, signal, (samples, info) => {
        if (seq !== id || !samples.length) return;
        if (row) {
          mark("firstAudio");
          row.pcm ??= elapsed();
          row.model = info.model;
          row.provider = info.server;
        }
        const buffer = decode(samples);
        if (row) row.decoded ??= elapsed();
        enqueue(buffer);
        if (row) row.scheduled ??= elapsed();
        count++;
      });
      if (row) row.done = elapsed();
      if (!count && seq === id) throw Error("No audio arrived. Tap Replay.");
    }
    if (key && seq === id) {
      if (fixedKey === key) staticClips.set(key, buffers);
      else if (buffers.reduce((n, b) => n + b.duration, 0) < 120)
        cache = { key, buffers };
    }
  }
  // One synthesis request, one scheduling owner. Once the first PCM is
  // scheduled, even an interrupted stream can never switch to device audio.
  async function speak(text, lang, style, intro, id, key, row, original) {
    if (seq !== id || muted || !text.trim()) return;
    const cached = staticClips.has(key) || cache?.key === key;
    const delay = api.voiceDelay?.();
    if (!intro && !cached && delay) {
      log("Leda cooldown", { lang, retrySeconds: delay });
      return fallback(text, lang, original, style, id, row);
    }
    let committed = false;
    const request = (controller = new AbortController());
    try {
      log(cached ? "cached audio" : intro ? "welcome" : "Leda request", {
        lang,
      });
      await cloudAudio(
        text,
        id,
        request.signal,
        key,
        intro,
        () => {
          committed = true;
        },
        row,
      );
    } catch (error) {
      if (seq !== id || request.signal.aborted) return;
      log(
        "audio unavailable",
        {
          lang,
          reason: error.code || error.name,
          status: error.status,
          retrySeconds: error.retrySeconds,
          committed,
          context: ctx?.state,
        },
        true,
      );
      if (committed)
        throw Object.assign(Error("Stream interrupted"), { began: true });
      // A suspended browser needs a gesture. Switching engines cannot fix it.
      if (
        /allow sound|notallowed/i.test(error.message) ||
        error.name === "NotAllowedError"
      )
        throw error;
      return fallback(text, lang, original, style, id, row);
    } finally {
      if (controller === request) controller = null;
    }
  }
  function soundMessage(e, played = false) {
    if (played || e.began) return "Oops, my voice cut out. Tap Replay ♡";
    if (/paused|allow sound|notallowed/i.test(e.message))
      return "Tap Replay to wake up my voice ♡";
    return "My teddy voice is resting. We can still chat here ♡";
  }
  async function talk(
    text,
    lang,
    style,
    intro = false,
    fixed = false,
    original = "",
    replay = false,
  ) {
    if (!text || (activeKey === text && (!replay || controller))) return;
    stop();
    if (muted) {
      note("Turn sound on to hear me ♡");
      return;
    }
    if (replay) {
      unavailable.clear();
      populate();
      prepare();
    }
    fixedKey = fixed || intro ? text : null;
    activeKey = text;
    const id = seq;
    try {
      await speak(
        text,
        language(text, lang === "auto" ? "en" : lang),
        style,
        intro,
        id,
        text,
        null,
        original,
      );
    } catch (error) {
      if (id === seq) note(soundMessage(error));
    } finally {
      if (seq === id && !sources.size) activeKey = null;
    }
  }
  function decode(samples) {
    const buffer = ctx.createBuffer(1, samples.length, 24000);
    const floats = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) floats[i] = samples[i] / 32768;
    return buffer;
  }
  function turn() {
    stop();
    cache = null;
    fixedKey = null;
    const id = seq;
    let submitted = false;
    return {
      preview(item) {
        if (seq === id && firstBoundary(item.partial, item.closed))
          mark("sentence");
      },
      async finish(answer) {
        if (seq !== id || submitted || muted) return;
        submitted = true;
        const key = answer.speech_text?.trim() || answer.reply;
        activeKey = key;
        mark("firstSentence");
        try {
          await speak(
            key,
            answer.language,
            answer.voice_style,
            false,
            id,
            key,
            segment(),
            answer.reply,
          );
        } catch (error) {
          if (seq === id) note(soundMessage(error));
        } finally {
          if (seq === id && !sources.size) activeKey = null;
        }
      },
    };
  }
  const watch = () => {
    if (mic.listening && !watch.listening) bear.play("listen");
    if (!mic.listening && watch.listening && !$("go").disabled)
      bear.play("idle");
    watch.listening = mic.listening;
  };
  new MutationObserver(watch).observe($("wave"), {
    attributes: true,
    attributeFilter: ["hidden"],
  });
  $("stop").onclick = stop;
  window.addEventListener("pagehide", () => {
    stop();
    cache = null;
  });
  return {
    talk,
    replay(last) {
      return talk(...last, true);
    },
    turn,
    prepare,
    stop,
    setCloud: mic.setCloud,
    mute() {
      muted = !muted;
      stop();
      return muted;
    },
    get active() {
      return mic.active;
    },
  };
}
