// The display and pronunciation tracks have different string offsets. Pick one once.
export function speechPlan(emit, early = () => true) {
  let track,
    offset = 0,
    count = 0,
    source = "",
    finished = false;
  function update(
    {
      partial,
      language,
      spoken = "",
      closed = false,
      spokenClosed = false,
      style,
    },
    final = false,
  ) {
    if (finished || !style || !partial) return;
    if (!track) {
      const native = language === "en" || /[\u0900-\u09ff]/u.test(partial);
      if (!native && !closed && !final) return;
      if (!native && !spoken && !spokenClosed && !final) return;
      track = !native && spoken.trim() ? "spoken" : "partial";
    }
    const value = track === "spoken" ? spoken : partial;
    if (!value.startsWith(source.slice(0, offset)))
      throw Error("Interrupted speech. Tap Replay.");
    source = value;
    const done = final || (track === "spoken" ? spokenClosed : closed);
    // Bound requests to the first sentence and one continuous remainder.
    if (!count && !done) {
      const end = firstBoundary(source, done);
      if (end > 0 && early(source.slice(0, end), language)) {
        emit(source.slice(0, end).trim(), language, style);
        count++;
        offset = end;
      }
    }
    if (done) {
      const rest = source.slice(offset).trim();
      if (rest) emit(rest, language, style);
      finished = true;
    }
  }
  return {
    update,
    finish(a) {
      update(
        {
          partial: a.reply,
          spoken: a.speech_text || "",
          language: a.language,
          style: a.voice_style,
        },
        true,
      );
    },
  };
}
export function firstBoundary(text, closed) {
  for (const match of text.matchAll(/[.!?।。…]+["’”')\]]*(?=\s|$)/gu)) {
    const end = match.index + match[0].length;
    if (!closed && end === text.length) break;
    const part = text.slice(0, end);
    if (/(?:\b(?:mr|mrs|ms|dr|prof|e\.g|i\.e|etc)|\b[A-Z])\.$/iu.test(part))
      continue;
    if (part.replace(/[^\p{L}\p{M}\p{N}]/gu, "").length < 5) continue;
    return end;
  }
  return 0;
}
