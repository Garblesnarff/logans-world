// The sounds of the tree, the secret slime and the reward. Web Audio only: it never changes the game.
// Each address is a literal, so that a production build finds the files.
import facts from "./sounds.json";
export { facts };

const FILES = {
  "reward-land": new URL("./sounds/reward-land.mp3", import.meta.url).href,
  "reward-take": new URL("./sounds/reward-take.mp3", import.meta.url).href,
  "slime-bounce": new URL("./sounds/slime-bounce.mp3", import.meta.url).href,
  "slime-crumble": new URL("./sounds/slime-crumble.mp3", import.meta.url).href,
  "slime-drops": new URL("./sounds/slime-drops.mp3", import.meta.url).href,
  "slime-eep": new URL("./sounds/slime-eep.mp3", import.meta.url).href,
  "slime-hop": new URL("./sounds/slime-hop.mp3", import.meta.url).href,
  "slime-land": new URL("./sounds/slime-land.mp3", import.meta.url).href,
  "slime-laugh": new URL("./sounds/slime-laugh.mp3", import.meta.url).href,
  "slime-out": new URL("./sounds/slime-out.mp3", import.meta.url).href,
  "slime-peek": new URL("./sounds/slime-peek.mp3", import.meta.url).href,
  "slime-pop": new URL("./sounds/slime-pop.mp3", import.meta.url).href,
  "slime-rattle": new URL("./sounds/slime-rattle.mp3", import.meta.url).href,
  "slime-shut": new URL("./sounds/slime-shut.mp3", import.meta.url).href,
  "slime-swell": new URL("./sounds/slime-swell.mp3", import.meta.url).href,
  "slime-turn": new URL("./sounds/slime-turn.mp3", import.meta.url).href,
  "slime-win": new URL("./sounds/slime-win.mp3", import.meta.url).href,
  "tree-ahh": new URL("./sounds/tree-ahh.mp3", import.meta.url).href,
  "tree-bonk": new URL("./sounds/tree-bonk.mp3", import.meta.url).href,
  "tree-burst": new URL("./sounds/tree-burst.mp3", import.meta.url).href,
  "tree-bye": new URL("./sounds/tree-bye.mp3", import.meta.url).href,
  "tree-choo": new URL("./sounds/tree-choo.mp3", import.meta.url).href,
  "tree-chuckle": new URL("./sounds/tree-chuckle.mp3", import.meta.url).href,
  "tree-drill": new URL("./sounds/tree-drill.mp3", import.meta.url).href,
  "tree-flag": new URL("./sounds/tree-flag.mp3", import.meta.url).href,
  "tree-flower": new URL("./sounds/tree-flower.mp3", import.meta.url).href,
  "tree-gasp": new URL("./sounds/tree-gasp.mp3", import.meta.url).href,
  "tree-land": new URL("./sounds/tree-land.mp3", import.meta.url).href,
  "tree-tada": new URL("./sounds/tree-tada.mp3", import.meta.url).href,
};
const LATE = 12, VOICES = 16, SAME = 3, KEEP = 512;
const fail = (text) => { throw new Error("first-sounds: " + text); };
/** A number from 0 to 1 that depends only on the text. */
const hash = (text) => { let h = 2166136261; for (const c of String(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822507); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

/**
 * Loads the files. No AudioContext exists before unlock(), so a page can call this at once.
 * @param {{ output?: AudioNode, fetch?: typeof fetch }} [options] output: the effects channel of the game. Without it the kit makes its own context.
 */
export async function createFirstSounds({ output = null, fetch: get = (...a) => fetch(...a) } = {}) {
  const bytes = new Map(await Promise.all(Object.entries(FILES).map(async ([name, url]) => { const r = await get(url); if (!r.ok) fail(`${url} gave ${r.status}`); return [name, await r.arrayBuffer()]; })));
  let context = null, own = false, bus = null, limit = null, top = null, ready = null, dead = false, last = null;
  const buffers = new Map(), skip = new Map(), groups = { voice: 1, effect: 1, music: 1 }, nodes = {}, running = new Map(), seen = new Set(), live = new Set();

  async function open() {
    if (output) context = output.context; else { context = new AudioContext({ latencyHint: "interactive" }); own = true; }
    // A gentle limit: many sounds in one moment stay below full scale.
    limit = context.createDynamicsCompressor(); limit.threshold.value = -8; limit.knee.value = 6; limit.ratio.value = 12; limit.attack.value = 0.002; limit.release.value = 0.12;
    // The last wall: straight up to 0.8, then a soft bend that never passes 0.97.
    top = context.createWaveShaper(); top.curve = Float32Array.from({ length: 2049 }, (_, i) => { const v = i / 1024 - 1, a = Math.abs(v); return a < 0.8 ? v : Math.sign(v) * (0.8 + 0.17 * Math.tanh((a - 0.8) / 0.17)); });
    bus = context.createGain(); bus.gain.value = 0.8; bus.connect(limit); limit.connect(top);
    top.connect(output ?? context.destination);
    for (const g of Object.keys(groups)) { nodes[g] = context.createGain(); nodes[g].gain.value = groups[g]; nodes[g].connect(bus); }
    const waking = own ? context.resume() : null;
    await Promise.all([...bytes].map(async ([name, data]) => {
      const b = await context.decodeAudioData(data.slice(0)), x = b.getChannelData(0); let top = 0; for (const v of x) top = Math.max(top, Math.abs(v));
      // Some decoders put silence before an MP3. Find the first loud sample and skip what is too much.
      const from = x.findIndex((v) => Math.abs(v) > 0.02 * top) / b.sampleRate; buffers.set(name, b); skip.set(name, Math.max(0, from - facts.sounds[name].attack));
    }));
    await waking;
  }
  function sound(name, id, key, { gain = 1, pan = 0 }) {
    if (!buffers.has(name) || dead) return null;
    const same = [...live].filter((v) => v.name === name); if (same.length >= SAME) end(same[0]); if (live.size >= VOICES) end([...live][0]);
    const source = context.createBufferSource(), level = context.createGain(), side = context.createStereoPanner(), group = facts.sounds[name].group, voice = { name, id, source, level, side };
    source.buffer = buffers.get(name); level.gain.value = gain; side.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    // The same event always has the same small change of pitch. Music keeps its pitch, and so does a sound that must fill a set time.
    if (group === "effect" && !["slime-swell", "tree-drill", "tree-burst"].includes(name)) source.playbackRate.value = 0.95 + 0.1 * hash(key + name);
    source.connect(level); level.connect(side); side.connect(nodes[group]); source.onended = () => { live.delete(voice); side.disconnect(); }; source.start(context.currentTime, skip.get(name)); live.add(voice); return voice;
  }
  function end(voice) { if (!live.delete(voice)) return; const t = context.currentTime; voice.level.gain.setValueAtTime(voice.level.gain.value, t); voice.level.gain.linearRampToValueAtTime(0, t + 0.03); voice.source.stop(t + 0.035); }

  const kit = {
    facts,
    /** Call this in a tap, a click or a key press. It is safe to call it again: it also wakes a context that the browser stopped. */
    unlock() { if (dead) return Promise.reject(new Error("first-sounds: disposed")); if (ready && own) context.resume(); return (ready ??= open()); },
    /** Starts the sounds of one act. id: the ID of the event in the simulation; the same ID never sounds twice. */
    start(act, { id, tick, gain = 1, pan = 0 } = {}) {
      if (!Object.hasOwn(facts.acts, act)) fail(`no act "${act}"`); if (id === undefined || id === null) fail("start() needs the id of the event"); if (!Number.isFinite(tick)) fail("start() needs a tick"); if (!Number.isFinite(gain) || !Number.isFinite(pan)) fail("gain and pan must be numbers");
      if (seen.has(id)) return false; seen.add(id); if (seen.size > KEEP) seen.delete(seen.values().next().value);
      running.set(id, { act: facts.acts[act], tick, gain, pan, next: tick }); return true;
    },
    /** Plays each cue up to this tick, one time. A cue that is more than 12 ticks late (a sleeping tab) is left out. */
    sample(tick) {
      if (!Number.isFinite(tick)) fail("sample() needs a tick"); last = tick; const played = [];
      for (const [id, r] of running) {
        const { cues, ticks, loop } = r.act; if (tick < r.next) continue;
        const from = Math.max(r.next, tick - LATE), first = loop ? Math.max(0, Math.floor((from - r.tick) / ticks)) : 0, to = loop ? Math.floor((tick - r.tick) / ticks) : 0;
        for (let k = first; k <= to; k++) for (const [at, name] of cues) { const due = r.tick + k * ticks + at; if (due >= from && due <= tick) { played.push(name); if (ready) sound(name, id, `${id}:${k}:${at}`, r); } }
        r.next = tick + 1e-6; if (!loop && tick - r.tick > ticks) running.delete(id);
      }
      return played;
    },
    /** Stops one act, with a fade of 30 ms: the act that takes its place starts under a new ID. */
    stop(id) { running.delete(id); for (const v of [...live]) if (v.id === id) end(v); },
    /** group: "voice", "effect" or "music". value: 0 to 1. */
    volume(group, value) { if (!Object.hasOwn(groups, group)) fail(`no group "${group}"`); if (!(value >= 0 && value <= 1)) fail("a volume is from 0 to 1"); groups[group] = value; nodes[group]?.gain.setTargetAtTime(value, context.currentTime, 0.02); },
    /** Silence, and no memory of an event. For a new round. */
    clear() { running.clear(); seen.clear(); for (const v of [...live]) end(v); last = null; },
    read() { return { tick: last, state: context?.state ?? "locked", acts: running.size, sounding: [...live].map((v) => v.name), volumes: { ...groups } }; },
    async dispose() { if (dead) return; dead = true; running.clear(); for (const v of [...live]) end(v); try { await ready; } catch { /* the load failed: there is nothing to free */ } limit?.disconnect(); top?.disconnect(); bytes.clear(); buffers.clear(); if (own) await context.close(); },
  };
  return kit;
}
