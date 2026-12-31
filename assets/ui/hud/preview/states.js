// Moments of the game for the preview, the pictures and the checks.
const calm = { health: "full", pickaxe: false, input: "keys", hint: null }, two = (a = {}, b = {}) => [{ ...calm, ...a }, { ...calm, ...b }];
export const STATES = {
  fight: { heroes: two({ hint: "behind" }, { hint: "friend", health: "hurt" }), tree: { health: 2, phase: "fight" }, gold: 0, card: null },
  stagger: { heroes: two({ hint: "throw", input: "pad" }, { hint: "dodge" }), tree: { health: 1, phase: "stagger" }, gold: 0, card: null },
  beaten: { heroes: two({ health: "hurt" }, { health: "out" }), tree: { health: 0, phase: "beaten" }, gold: 0, card: null },
  reward: { heroes: two({ pickaxe: true }), tree: null, gold: 0, card: "reward" },
  stairs: { heroes: two({ pickaxe: true, hint: "walk" }, { hint: "move" }), tree: null, gold: 0, card: null },
  below: { heroes: two({ pickaxe: true }), tree: null, gold: 45, card: "below" },
  mine: { heroes: two({ pickaxe: true, hint: "swing" }, { hint: "move", input: "pad" }), tree: null, gold: 135, card: null },
  rich: { heroes: two({ pickaxe: true, hint: "swing" }, { pickaxe: true, hint: "swing", input: "pad" }), tree: { health: 3, phase: "fight" }, gold: 9999, card: null },
};
STATES.slime = { heroes: two({ hint: "slime", pickaxe: true }, { hint: "slime", input: "pad" }), tree: null, gold: 45, card: null };
STATES.join = { heroes: two({}, { hint: "join", input: "pad" }), tree: { health: 3, phase: "fight" }, gold: 0, card: null };
export const VIEW_STATE = { meadow: ["fight", "stagger"], stairs: ["stairs", "below"], room: ["mine", "rich"] };
