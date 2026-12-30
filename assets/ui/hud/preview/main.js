// Try every state by hand: pick a scene and a moment, then press the pulses.
import { createHud, HINTS } from "../hud.js";
import { STATES } from "./states.js";
const files = import.meta.glob("./scenes/*.webp", { eager: true, query: "?url", import: "default" }), stage = document.querySelector("#stage"), bar = document.querySelector("#bar");
const names = Object.keys(files).map((f) => f.slice(9, -5)), hud = createHud(stage);
let gold = 0, health = 3;
const pick = (label, list, go) => { const s = document.createElement("select"); s.title = label; s.append(...list.map((v) => new Option(v))); s.onchange = () => go(s.value); bar.append(s); go(list[0]); };
const press = (label, go) => { const b = document.createElement("button"); b.textContent = label; b.onclick = go; bar.append(b); };
pick("Scene", names, (n) => { stage.querySelector("img").src = files[`./scenes/${n}.webp`]; });
pick("Moment", Object.keys(STATES), (n) => { hud.set(STATES[n]); gold = STATES[n].gold; health = STATES[n].tree?.health ?? 3; });
pick("Hint", ["no hint", ...HINTS], (h) => { const hint = HINTS.includes(h) ? h : null; if (hint) hud.set({ heroes: [{ hint }, { hint }] }); });
press("Hit player 1", () => { hud.set({ heroes: [{ health: "hurt" }] }); hud.pulse("hero-1"); });
press("Hit player 2", () => { hud.set({ heroes: [{}, { health: "hurt" }] }); hud.pulse("hero-2"); });
press("Hit the tree", () => { health = health > 0 ? health - 1 : 3; hud.set({ tree: { health, phase: health ? "stagger" : "beaten" } }); if (health < 3) hud.pulse("tree"); });
press("+10 gold", () => { gold += 10; hud.set({ gold }); hud.pulse("gold", { x: stage.clientWidth / 2, y: stage.clientHeight / 2, amount: 10 }); });
press("Pickaxe", () => { hud.set({ heroes: [{ pickaxe: true }] }); hud.pulse("pickaxe-1"); });
