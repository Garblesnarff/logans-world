// The kit in an OfflineAudioContext: it plays a story tick by tick, as the game does, and gives the samples.
import { createFirstSounds, facts } from "../first-sounds.js";
import { STORIES, step } from "./stories.js";
export { createFirstSounds, facts, STORIES };
export async function render(feed, ticks, { rate = 44100, tail = 1.5, setup } = {}) {
  const context = new OfflineAudioContext(2, Math.ceil((ticks / 60 + tail) * rate), rate), kit = await createFirstSounds({ output: context.destination }), log = [];
  await kit.unlock(); setup?.(kit);
  for (let t = 0; t < ticks; t++) { const run = () => { for (const name of feed(kit, t)) log.push([t, name]); }; if (t === 0) run(); else context.suspend(t / 60).then(() => { run(); context.resume(); }); }
  const buffer = await context.startRendering(); return { log, rate, left: buffer.getChannelData(0), right: buffer.getChannelData(1), kit };
}
export const story = (name) => render((kit, t) => step(kit, name, t), STORIES[name].ticks);
/** The samples as 16-bit text, for the script outside of the browser. */
export function pack({ left, right }) { const a = new Int16Array(left.length * 2); let top = 0; for (let i = 0; i < left.length; i++) { a[2 * i] = Math.max(-1, Math.min(1, left[i])) * 32767; a[2 * i + 1] = Math.max(-1, Math.min(1, right[i])) * 32767; top = Math.max(top, Math.abs(left[i]), Math.abs(right[i])); } const b = new Uint8Array(a.buffer); let s = ""; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return { data: btoa(s), top }; }
