// The sounds of the tree, the secret slime, the reward, the golden pickaxe and the first room. Web Audio only: it never changes the game.
// Each address is a literal, so that a production build finds the files.
import facts from "./sounds.json";
export { facts };

const FILES = {
  "gold-1": new URL("./sounds/gold-1.mp3", import.meta.url).href,
  "gold-2": new URL("./sounds/gold-2.mp3", import.meta.url).href,
  "gold-3": new URL("./sounds/gold-3.mp3", import.meta.url).href,
  "gold-4": new URL("./sounds/gold-4.mp3", import.meta.url).href,
  "gold-bonus": new URL("./sounds/gold-bonus.mp3", import.meta.url).href,
  "pick-break": new URL("./sounds/pick-break.mp3", import.meta.url).href,
  "pick-miss": new URL("./sounds/pick-miss.mp3", import.meta.url).href,
  "pick-ore-1": new URL("./sounds/pick-ore-1.mp3", import.meta.url).href,
  "pick-ore-2": new URL("./sounds/pick-ore-2.mp3", import.meta.url).href,
  "pick-ore-3": new URL("./sounds/pick-ore-3.mp3", import.meta.url).href,
  "pick-stone-1": new URL("./sounds/pick-stone-1.mp3", import.meta.url).href,
  "pick-stone-2": new URL("./sounds/pick-stone-2.mp3", import.meta.url).href,
  "pick-swing": new URL("./sounds/pick-swing.mp3", import.meta.url).href,
  "reward-land": new URL("./sounds/reward-land.mp3", import.meta.url).href,
  "reward-take": new URL("./sounds/reward-take.mp3", import.meta.url).href,
  "room-arrive": new URL("./sounds/room-arrive.mp3", import.meta.url).href,
  "room-boot-1": new URL("./sounds/room-boot-1.mp3", import.meta.url).href,
  "room-boot-2": new URL("./sounds/room-boot-2.mp3", import.meta.url).href,
  "room-boot-3": new URL("./sounds/room-boot-3.mp3", import.meta.url).href,
  "room-crack": new URL("./sounds/room-crack.mp3", import.meta.url).href,
  "room-fall": new URL("./sounds/room-fall.mp3", import.meta.url).href,
  "room-shoe-1": new URL("./sounds/room-shoe-1.mp3", import.meta.url).href,
  "room-shoe-2": new URL("./sounds/room-shoe-2.mp3", import.meta.url).href,
  "room-shoe-3": new URL("./sounds/room-shoe-3.mp3", import.meta.url).href,
  "room-tone": new URL("./sounds/room-tone.mp3", import.meta.url).href,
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
const LATE = 12, VOICES = 16, SAME = 3;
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
  const buffers = new Map(), skip = new Map(), groups = { voice: 1, effect: 1, music: 1 }, nodes = {}, running = new Map(), seen = new Set(), live = new Set(), turns = new Map();
  /** A cue with some sounds takes them in turn, so none comes two times in a row. */
  const pick = (cue, act) => { const [at, name] = cue; if (typeof name === "string") return name; const key = act + at, n = turns.get(key) ?? 0; turns.set(key, n + 1); return name[n % name.length]; };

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
    const { loop } = facts.sounds[name], short = [...live].filter((v) => !v.loop), same = short.filter((v) => v.name === name); if (!loop) { if (same.length >= SAME) end(same[0]); if (short.length >= VOICES) end(short[0]); }
    const source = context.createBufferSource(), level = context.createGain(), side = context.createStereoPanner(), group = facts.sounds[name].group, voice = { name, id, source, level, side, loop };
    source.buffer = buffers.get(name); level.gain.value = gain; side.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    // The same event always has the same small change of pitch. Music keeps its pitch, and so does a sound that must fill a set time.
    if (group === "effect" && !["slime-swell", "tree-drill", "tree-burst"].includes(name)) source.playbackRate.value = 0.95 + 0.1 * hash(key + name);
    source.connect(level); level.connect(side); side.connect(nodes[group]); source.onended = () => { live.delete(voice); side.disconnect(); }; 
    // A loop goes round inside its file, one whole period, so it has no seam. It comes in softly.
    if (loop) { source.loop = true; source.loopStart = skip.get(name) + 0.1; source.loopEnd = source.loopStart + loop; source.playbackRate.value = 1; const t = context.currentTime; level.gain.setValueAtTime(0, t); level.gain.linearRampToValueAtTime(gain, t + 0.5); }
    source.start(context.currentTime, skip.get(name)); live.add(voice); return voice;
  }
  function end(voice) { if (!live.delete(voice)) return; const t = context.currentTime, long = voice.loop ? 0.4 : 0.03; voice.level.gain.cancelScheduledValues(t); voice.level.gain.setValueAtTime(voice.level.gain.value, t); voice.level.gain.linearRampToValueAtTime(0, t + long); voice.source.stop(t + long + 0.005); }

  const kit = {
    facts,
    /** Call this in a tap, a click or a key press. It is safe to call it again: it also wakes a context that the browser stopped. */
    unlock() { if (dead) return Promise.reject(new Error("first-sounds: disposed")); if (ready && own) context.resume(); return (ready ??= open()); },
    /** Starts the sounds of one act. id: the ID of the event in the simulation; the same ID never sounds twice. */
    start(act, { id, tick, gain = 1, pan = 0 } = {}) {
      if (!Object.hasOwn(facts.acts, act)) fail(`no act "${act}"`); if (id === undefined || id === null) fail("start() needs the id of the event"); if (!Number.isFinite(tick)) fail("start() needs a tick"); if (!Number.isFinite(gain) || !Number.isFinite(pan)) fail("gain and pan must be numbers");
      if (seen.has(id)) return false; seen.add(id);
      running.set(id, { name: act, act: facts.acts[act], tick, gain, pan, next: tick }); return true;
    },
    /** Plays each cue up to this tick, one time. A cue that is more than 12 ticks late (a sleeping tab) is left out. */
    sample(tick) {
      if (!Number.isFinite(tick)) fail("sample() needs a tick"); last = tick; const played = [];
      for (const [id, r] of running) {
        const { cues, ticks, loop, hold } = r.act; if (tick < r.next) continue;
        // A sound that stays: it starts as soon as the audio is awake, and ends only with stop() or clear().
        if (hold) { if (ready && !r.voice && (r.voice = sound(cues[0][1], id, id, r))) played.push(cues[0][1]); continue; }
        const from = Math.max(r.next, tick - LATE), first = loop ? Math.max(0, Math.floor((from - r.tick) / ticks)) : 0, to = loop ? Math.floor((tick - r.tick) / ticks) : 0;
        for (let k = first; k <= to; k++) for (const cue of cues) { const at = cue[0], due = r.tick + k * ticks + at; if (due >= from && due <= tick) { const name = pick(cue, r.name); played.push(name); if (ready) sound(name, id, `${id}:${k}:${at}`, r); } }
        r.next = tick + 1e-6; if (!loop && tick - r.tick > ticks) running.delete(id);
      }
      return played;
    },
    /** Stops one act, with a fade of 30 ms (a sound that stays: 0.4 s). The act that takes its place starts under a new ID. */
    stop(id) { running.delete(id); for (const v of [...live]) if (v.id === id) end(v); },
    /** group: "voice", "effect" or "music". value: 0 to 1. */
    volume(group, value) { if (!Object.hasOwn(groups, group)) fail(`no group "${group}"`); if (!(value >= 0 && value <= 1)) fail("a volume is from 0 to 1"); groups[group] = value; nodes[group]?.gain.setTargetAtTime(value, context.currentTime, 0.02); },
    /** Silence, and no memory of an event. For a new round. */
    clear() { running.clear(); seen.clear(); turns.clear(); for (const v of [...live]) end(v); last = null; },
    read() { return { tick: last, state: context?.state ?? "locked", acts: running.size, sounding: [...live].map((v) => v.name), volumes: { ...groups } }; },
    async dispose() { if (dead) return; dead = true; running.clear(); seen.clear(); for (const v of [...live]) end(v); try { await ready; } catch { /* the load failed: there is nothing to free */ } limit?.disconnect(); top?.disconnect(); bytes.clear(); buffers.clear(); if (own) await context.close(); },
  };
  return kit;
}
