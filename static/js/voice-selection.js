// Only language and engine metadata are available. Names are ranking hints.
const locales = {
  bn: ["bn-bd", "bn-in"],
  hi: ["hi-in"],
  en: ["en-in", "en-us", "en-gb"],
};
export const base = (v) => v.lang.toLowerCase().split(/[-_]/)[0];
export const voiceId = (v) => JSON.stringify([v.voiceURI, v.lang, v.name]);
export const candidate = (v) =>
  !!locales[base(v)] &&
  !/\b(robot\w*|espeak|festival|flite|whisper|novelty|grandma|grandpa)\b/i.test(
    v.name,
  );
const young = (v) =>
  /\b(child(?:ren)?|kids?|cartoon|teddy|microsoft ana\b.*natural)\b|बच्च[ेी]|শিশু/i.test(
    v.name,
  );
export function rankVoices(voices, lang, preferences) {
  function score(v) {
    const region = locales[lang].indexOf(
      v.lang.toLowerCase().replace("_", "-"),
    );
    return (
      (preferences.get(lang) === voiceId(v) ? 1000 : 0) +
      (young(v) ? 100 : 0) +
      (/\b(female|zira|samantha|aria|jenny|heera|swara|lekha|kalpana|neerja|tanishaa|nabanita)\b/i.test(
        v.name,
      )
        ? 18
        : 0) +
      (/\b(natural|neural|premium|enhanced)\b/i.test(v.name) ? 10 : 0) +
      (region === 0 ? 8 : region === 1 ? 4 : 0) +
      (v.localService ? 3 : 0) +
      (v.default ? 1 : 0)
    );
  }
  return voices
    .filter((v) => base(v) === lang && candidate(v))
    .sort((a, b) => score(b) - score(a));
}
export function delivery(v, style) {
  // Retain the original Hindi settings and keep already youthful voices light.
  const lang = base(v),
    original = lang === "hi" || young(v);
  return {
    rate: style === "gentle" ? 0.9 : lang === "bn" ? 0.96 : original ? 1 : 0.98,
    pitch:
      style === "bright"
        ? 1.27
        : original
          ? 1.14
          : style === "gentle"
            ? 1.14
            : 1.19,
  };
}
export function preferred(v, prefs) {
  return !!v && (young(v) || prefs.get(base(v)) === voiceId(v));
}

// Hindi and Bengali share the danda. Keep punctuation with the preceding run.
export function runs(text, hint) {
  const parts = [];
  const pattern = /[\u0900-\u0963\u0966-\u097f]+|[\u0980-\u09ff]+|[a-zA-Z]+/gu;
  const indic = /[\u0900-\u0963\u0966-\u09ff]/u.test(text);
  let offset = 0;
  for (const match of text.matchAll(pattern)) {
    const token = match[0];
    const lang =
      token[0] >= "\u0980"
        ? "bn"
        : token[0] >= "\u0900"
          ? "hi"
          : !indic && ["bn", "hi"].includes(hint)
            ? hint
            : "en";
    const prev = parts.at(-1);
    const gap = text.slice(offset, match.index);
    if (prev) prev.text += gap;
    if (prev?.lang === lang) prev.text += token;
    else parts.push({ lang, text: (prev ? "" : gap) + token });
    offset = match.index + token.length;
  }
  if (!parts.length) return [{ lang: locales[hint] ? hint : "en", text }];
  parts.at(-1).text += text.slice(offset);
  return parts;
}

// Last resort for machines with only an English engine. Spell the sounds
// locally, never submit an unfamiliar script to a voice that may skip it.
// Both Indic blocks use the same relative positions for these characters.
const consonants =
  "k kh g gh ng ch chh j jh ny t th d dh n t th d dh n n p ph b bh m y r r l l l v sh sh s h".split(
    " ",
  );
const vowel = {
  5: "a",
  6: "aa",
  7: "i",
  8: "ee",
  9: "u",
  10: "oo",
  11: "ri",
  15: "e",
  16: "ai",
  19: "o",
  20: "au",
  62: "aa",
  63: "i",
  64: "ee",
  65: "u",
  66: "oo",
  67: "ri",
  71: "e",
  72: "ai",
  75: "o",
  76: "au",
};
export function phonetic(text, lang) {
  const bn = lang === "bn",
    start = bn ? 0x980 : 0x900;
  const codes = Array.from(
    text.normalize("NFC"),
    (c) => c.codePointAt(0) - start,
  );
  let out = "";
  for (let i = 0; i < codes.length; i++) {
    const c = codes[i],
      next = codes[i + 1];
    if (c === 100 || c === 101 || c + start === 0x964 || c + start === 0x965) {
      out += ".";
      continue;
    }
    if (c < 0 || c > 127) {
      out += String.fromCodePoint(c + start);
      continue;
    }
    if (c >= 102 && c <= 111) {
      out += String(c - 102);
      continue;
    }
    if (c === 1 || c === 2 || c === 3) {
      out += c === 3 ? "h" : bn && c === 2 ? "ng" : "n";
      continue;
    }
    if (vowel[c]) {
      out += bn && c === 5 ? "o" : vowel[c];
      continue;
    }
    let sound = consonants[c - 21];
    if (c === 78) sound = "t";
    if (!sound) continue;
    if (next === 60) {
      sound =
        {
          21: "q",
          22: "kh",
          23: "gh",
          28: "z",
          33: "r",
          34: "rh",
          43: "f",
          47: "y",
        }[c] || sound;
      i++;
    }
    out += sound;
    const after = codes[i + 1];
    if (after === 77) {
      i++;
      continue;
    }
    if (vowel[after]) {
      out += vowel[after];
      i++;
      continue;
    }
    if (after >= 1 && after <= 57) out += bn ? "o" : "a";
  }
  return out;
}
