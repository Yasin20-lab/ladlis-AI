import { begin as trace, mark } from "./timing.js";
// One capture at a time. A tap toggles, a deliberate hold releases to send.
export function microphone($, context, stop, cancel, note, send) {
  const mic = $("mic"),
    cloud = $("cloud");
  const Recognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  // Chrome desktop accepts a MediaStreamTrack from version 135. Older
  // implementations silently ignore it and open another input device.
  const trackInput =
    !!Recognition &&
    !!navigator.mediaDevices?.getUserMedia &&
    matchMedia("(pointer: fine)").matches &&
    !/Android|iPhone|iPad/i.test(navigator.userAgent) &&
    Number(navigator.userAgent.match(/(?:Headless)?Chrome\/(\d+)/)?.[1]) >= 135;
  const locales = { hi: "hi-IN", bn: "bn-BD", "bn-IN": "bn-IN", en: "en-IN" };
  let current,
    press,
    disclosed = false,
    suggestClip = false;
  const types = [
    "audio/webm;codecs=opus",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/webm",
  ];
  function format() {
    return (
      navigator.mediaDevices?.getUserMedia &&
      window.MediaRecorder?.isTypeSupported &&
      types.find((type) => MediaRecorder.isTypeSupported(type))
    );
  }
  function setCloud(enabled) {
    suggestClip = false;
    cloud.checked = enabled;
  }
  function idle() {
    mic.classList.remove("live");
    mic.setAttribute("aria-pressed", "false");
    $("wave").hidden = true;
  }
  function cleanup(t) {
    clearTimeout(t.timer);
    cancelAnimationFrame(t.frame);
    t.node?.disconnect();
    t.stream?.getTracks().forEach((track) => track.stop());
    if (current === t) idle();
  }
  function abort() {
    const t = current;
    if (!t) return;
    cleanup(t);
    current = null;

    try {
      t.recognition?.abort();
    } catch {}
    if (t.recorder?.state === "recording") t.recorder.stop();
    note("");
  }
  function fail(t, err) {
    if (t !== current) return;
    if (
      [
        "network",
        "language-not-supported",
        "service-not-allowed",
        "audio-capture",
      ].includes(err)
    )
      suggestClip = true;
    abort();
    const messages = {
      NotAllowedError:
        "Allow microphone access in your browser’s site settings, then tap again.",
      SecurityError: "Use HTTPS or localhost and enable microphone permission.",
      NotFoundError: "No microphone found. Check your input device.",
      NotReadableError:
        "The microphone is busy. Check your audio input and try again.",
      "not-allowed":
        "Allow speech recognition in your browser’s site settings.",
      "no-speech": "I missed that. Tap the mic and try again.",
      "audio-capture":
        "Check your microphone. Tap again to try Gemini mic, or type here.",
      "language-not-supported":
        "Choose a different speech language or Gemini mic in the menu.",
      network:
        "I lost the connection. Tap again to try Gemini mic or type here.",
    };
    note(
      messages[err.name || err] ||
        err.message ||
        "I couldn’t hear that. Try Gemini mic or type a message.",
    );
  }
  function accept(t, text) {
    if (current !== t) return;
    if (!text?.trim()) return fail(t, "no-speech");
    current = null;
    cleanup(t);
    idle();
    mark("recordingEnd");
    mark("recognitionDone");
    try {
      t.recognition.stop();
    } catch {}
    note("");
    send(null, "device", text.trim().slice(0, 2000));
  }
  function finish(t) {
    if (current !== t || t.finishing) return;
    if (!t.started) {
      abort();
      return;
    }
    t.finishing = true;
    mark("recordingEnd");
    note("Listening back…");
    try {
      if (t.recorder) t.recorder.stop();
      else t.recognition.stop();
      if (current !== t) return;
      cleanup(t);
      t.timer = setTimeout(
        () => fail(t, Error("That took too long. Tap to try again.")),
        t.recorder ? 35000 : 6000,
      );
    } catch (e) {
      fail(t, e);
    }
  }
  function monitor(t, ctx) {
    const meter = ctx.createAnalyser();
    meter.fftSize = 1024;
    t.node = ctx.createMediaStreamSource(t.stream);
    t.node.connect(meter);
    const samples = new Float32Array(meter.fftSize);
    const w = $("wave").getContext("2d");
    let floor = 0.003;
    let loud = 0,
      voiceAt = 0;
    function frame(now) {
      if (t !== current || t.finishing) return;
      meter.getFloatTimeDomainData(samples);
      let power = 0;
      for (let i = 0; i < samples.length; i++) power += samples[i] * samples[i];
      const rms = Math.sqrt(power / samples.length);
      if (rms < 0.02) floor = 0.97 * floor + 0.03 * rms;
      if (rms > Math.max(0.006, Math.min(0.025, floor * 2.7))) {
        loud++;
        if (loud >= 2) voiceAt = now;
      } else loud = 0;
      w.clearRect(0, 0, 90, 28);
      w.beginPath();
      w.strokeStyle = "#bc435d";
      for (let i = 0; i < 90; i++)
        w.lineTo(i, 14 + Math.min(13, Math.max(-13, samples[i * 11] * 90)));
      w.stroke();
      if (
        voiceAt &&
        !t.held &&
        now - voiceAt >
          (t.recognition ? 720 : now - t.started < 1200 ? 620 : 490)
      ) {
        finish(t);
        return;
      }
      t.frame = requestAnimationFrame(frame);
    }
    t.frame = requestAnimationFrame(frame);
  }
  function record(t, mime, lang) {
    const chunks = [];
    const rec = (t.recorder = new MediaRecorder(t.stream, { mimeType: mime }));
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    rec.onerror = (e) => fail(t, e.error || "audio-capture");
    rec.onstop = () => {
      if (t !== current) return;
      if (!t.finishing) return fail(t, "audio-capture");
      const clip = new Blob(chunks, {
        type: (rec.mimeType || mime).split(";")[0],
      });
      if (!clip.size || performance.now() - t.started < 180)
        return fail(t, "no-speech");
      cleanup(t);
      current = null;
      mark("recognitionStart");
      send(clip, lang);
    };
    rec.start();
    mark("recordingStart");
  }
  function recognize(t, lang) {
    if (!Recognition)
      throw Error(
        "Device recognition unavailable. Enable Gemini mic in the menu.",
      );
    const rec = (t.recognition = new Recognition());
    rec.lang =
      locales[lang] ||
      navigator.languages?.find((x) => /^(bn|hi|en)(-|$)/i.test(x)) ||
      "en-IN";
    rec.continuous = false;
    rec.interimResults = true;
    rec.onresult = (e) => {
      if (t !== current) return;
      const results = Array.from(e.results);
      if (!results.length) return;
      const transcript = results
        .map((r) => r[0].transcript)
        .join(" ")
        .trim();
      t.finalText = results
        .filter((r) => r.isFinal)
        .map((r) => r[0].transcript)
        .join(" ")
        .trim();
      if (results.every((r) => r.isFinal)) {
        mark("recordingEnd");
        mark("recognitionDone");
        accept(t, transcript);
      } else note(transcript);
    };
    rec.onerror = (e) => fail(t, e.error);
    rec.onend = () => {
      if (current !== t) return;
      // Some engines end with a final segment followed by an empty interim.
      if (t.finalText) accept(t, t.finalText);
      else fail(t, "no-speech");
    };
    // Only mark the microphone live once the recognition service starts.
    rec.onstart = () => {
      if (t !== current || t.finishing || t.started) return;
      mark("permissionGranted");
      mark("recordingStart");
      listening(t);
      if (t.stream) monitor(t, context());
    };
    if (t.stream) rec.start(t.stream.getAudioTracks()[0]);
    else rec.start();
    mark("recognitionStart");
  }
  function listening(t) {
    clearTimeout(t.timer);
    t.started = performance.now();
    mic.classList.add("live");
    mic.setAttribute("aria-pressed", "true");
    $("wave").hidden = false;
    $("wave").classList.toggle("native", !t.stream);
    note("Listening…");
    t.timer = setTimeout(() => finish(t), 20000);
  }
  async function begin(held) {
    if ($("go").disabled) cancel();
    if (current) {
      if (current.finishing) abort();
      else finish(current);
      return;
    }
    stop();
    if (
      !isSecureContext ||
      (!navigator.mediaDevices?.getUserMedia && !Recognition)
    ) {
      note("Open Teddy over HTTPS or localhost for the microphone.");
      return;
    }
    const lang = $("lang").value,
      mime = format();
    if (!cloud.checked && (!Recognition || suggestClip)) {
      if (
        !mime ||
        !confirm(
          "Try Gemini mic? Your recording goes to Google for this chat. Cancel to keep typing.",
        )
      ) {
        note("You can type to me instead ♡");
        return;
      }
      setCloud(true);
    }
    const useClip = cloud.checked && mime;
    if (!useClip && !disclosed) {
      if (
        !confirm(
          "Your browser may send audio to its speech service. Only the transcript goes to Teddy. Start listening?",
        )
      ) {
        note("You can type to me instead ♡");
        return;
      }
      disclosed = true;
    }
    trace("mic");
    mark("activation");
    const t = (current = { held });
    note("Opening mic…");
    t.timer = setTimeout(
      () => fail(t, Error("Mic permission timed out. Please try again.")),
      25000,
    );
    try {
      if (!useClip && !trackInput) return recognize(t, lang);
      const ctx = context();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (t !== current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      mark("permissionGranted");
      t.stream = stream;
      if (!useClip) return recognize(t, lang);
      record(t, mime, lang.split("-")[0]);
      listening(t);
      monitor(t, ctx);
    } catch (e) {
      fail(t, e);
    }
  }
  mic.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    mic.setPointerCapture(e.pointerId);
    begin(true);
    const start = performance.now();
    press = { start, turn: current };
  };
  mic.onpointerup = (e) => {
    if (!e.isPrimary || !press) return;
    const { start, turn: t } = press;
    press = null;
    if (t && t === current) {
      t.held = false;
      if (
        t.started &&
        performance.now() - start > 380 &&
        performance.now() - t.started > 210
      )
        finish(t);
    }
  };
  mic.onpointercancel = () => {
    press = null;
    abort();
  };
  mic.oncontextmenu = (e) => e.preventDefault();
  mic.onclick = (e) => {
    if (!e.detail) begin(false);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) abort();
  });
  return {
    abort,
    setCloud,
    get active() {
      return !!current;
    },
    get listening() {
      return !!current?.started && !current.finishing;
    },
  };
}
