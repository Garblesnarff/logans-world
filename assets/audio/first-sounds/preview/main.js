import { createFirstSounds, facts } from "../first-sounds.js";
import { STORIES, step } from "./stories.js";
const kit = await createFirstSounds(), $ = (id) => document.getElementById(id), now = $("now"), buttons = {};
let count = 0, story = null;
/** The room tone stays until a second press. */
const held = [];
const add = (parent, text, press, kind = "") => { const b = document.createElement("button"); b.textContent = text; b.className = kind; b.onclick = async () => { await kit.unlock(); press(b); }; parent.append(b); return b; };
const light = (name) => { const b = buttons[name]; b.classList.add("on"); clearTimeout(b.timer); b.timer = setTimeout(() => b.classList.remove("on"), 250); };
for (const [name, text] of [["tree", "Play: the tree sneezes"], ["slime", "Play: the secret slime"], ["room", "Play: the pickaxe and the room"], ["gold", "Play: ten gold hits"]]) add($("stories"), text, () => { held.length = 0; kit.clear(); story = { name, start: performance.now(), t: -1, base: 0, run: ++count + ":" }; }, "story");
add($("stories"), "Stop", () => { story = null; held.length = 0; kit.clear(); now.textContent = ""; });
// One sound is one act with one cue. The page puts them next to the real acts, only here.
for (const name of Object.keys(facts.sounds)) facts.acts["one " + name] = { ticks: 1, cues: [[0, name]], hold: !!facts.sounds[name].loop };
for (const [title, start] of [["The tree", "tree-"], ["The slime", "slime-"], ["The reward", "reward-"], ["The pickaxe", "pick-"], ["The gold", "gold-"], ["The room", "room-"]]) { const h = document.createElement("h2"), g = document.createElement("div"); h.textContent = title; g.className = "grid"; $("sounds").append(h, g); for (const name of Object.keys(facts.sounds).filter((n) => n.startsWith(start))) buttons[name] = add(g, name.slice(start.length), () => { story = null; for (const id of held.splice(0)) { kit.stop(id); if (id.includes(name)) return; } if (facts.sounds[name].loop) held.push("one " + name + (count + 1)); kit.start("one " + name, { id: "one " + name + ++count, tick: 0 }); kit.sample(0); light(name); }); }
for (const g of ["voice", "effect", "music"]) { const l = document.createElement("label"), i = document.createElement("input"); Object.assign(i, { type: "range", min: 0, max: 1, step: 0.05, value: 1 }); i.oninput = () => kit.volume(g, +i.value); l.append(g, i); $("volumes").append(l); }
(function frame() {
  requestAnimationFrame(frame); if (!story) return;
  const t = Math.floor((performance.now() - story.start) * 0.06); if (t >= STORIES[story.name].ticks) return (story = null, (now.textContent = ""));
  for (let k = story.t + 1; k <= t; k++) for (const name of step(kit, story.name, k, 0, story.run)) { light(name); now.textContent = name; } story.t = t;
})();
document.title = "First sounds ready";
