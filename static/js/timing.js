// Last turn only. Durations and route names remain in memory, with no conversation content.
let start = performance.now(),
  trace = {};
export function begin(input) {
  start = performance.now();
  trace = { input, segments: [] };
}
export function elapsed() {
  return Math.round((performance.now() - start) * 100) / 100;
}
export function mark(name) {
  trace[name] ??= elapsed();
}
export function serverTiming(data) {
  trace.server = data;
}
export function segment() {
  const row = { start: elapsed() };
  trace.segments.push(row);
  return row;
}
window.teddyTiming = () => structuredClone(trace);
export async function readFrames(response, consume) {
  const reader = response.body.getReader();
  const info = {
    model: response.headers.get("X-Voice-Model"),
    server: response.headers.get("Server-Timing"),
  };
  const header = new Uint8Array(4);
  let used = 0,
    frame;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw Error("Speech was interrupted.");
      let pos = 0;
      while (pos < value.length) {
        const dest = frame || header;
        const n = Math.min(dest.length - used, value.length - pos);
        dest.set(value.subarray(pos, pos + n), used);
        pos += n;
        used += n;
        if (used !== dest.length) continue;
        used = 0;
        if (frame) {
          consume(new Int16Array(frame.buffer), info);
          frame = null;
        } else {
          const size = new DataView(header.buffer).getUint32(0, true);
          if (!size) return;
          if (size % 2 || size > 16000000) throw Error("Invalid speech frame.");
          frame = new Uint8Array(size);
        }
      }
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}
