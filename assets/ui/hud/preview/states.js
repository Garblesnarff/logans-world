// Moments of the game for the preview, the pictures and the checks.
const calm = { health: "full", pickaxe: false, input: "keys", hint: null, here: true }, two = (a = {}, b = {}) => [{ ...calm, ...a }, { ...calm, ...b }];
export const STATES = {
  fight: { heroes: two({ hint: "behind" }, { hint: "friend", health: "hurt" }), tree: { health: 2, phase: "fight" }, gold: 0, card: null },
  stagger: { heroes: two({ hint: "throw", input: "pad" }, { hint: "dodge" }), tree: { health: 1, phase: "stagger" }, gold: 0, card: null },
  beaten: { heroes: two({ health: "hurt" }, { health: "out" }), tree: { health: 0, phase: "beaten" }, gold: 0, card: null },
  reward: { heroes: two({ pickaxe: true }), tree: null, gold: 0, card: "reward" },
  stairs: { leader: 0, heroes: two({ pickaxe: true, hint: "walk" }, { hint: "move" }), tree: null, gold: 0, card: null },
  below: { leader: 0, heroes: two({ pickaxe: true }), tree: null, gold: 45, card: "below" },
  mine: { leader: 0, heroes: two({ pickaxe: true, hint: "swing" }, { hint: "move", input: "pad" }), tree: null, gold: 135, card: null },
  rich: { leader: 1, heroes: two({ pickaxe: true, hint: "swing" }, { pickaxe: true, hint: "swing", input: "pad" }), tree: { health: 3, phase: "fight" }, gold: 9999, card: null },
};
STATES.slime = { heroes: two({ hint: "slime", pickaxe: true }, { hint: "slime", input: "pad" }), tree: null, gold: 45, card: null };
STATES.alone = { leader: 0, heroes: two({ pickaxe: true, hint: "swing" }, { here: false }), tree: null, gold: 45, card: null };
STATES.join = { heroes: two({}, { hint: "join", input: "pad", here: false }), tree: { health: 3, phase: "fight" }, gold: 0, card: null };
STATES.leader1 = { leader: 0, heroes: two({ pickaxe: true }, {}), tree: null, gold: 45, card: null };
STATES.leader2 = { leader: 1, heroes: two({}, { pickaxe: true }), tree: null, gold: 45, card: null };
for (const s of Object.values(STATES)) s.leader ??= null; // each moment says all
export const VIEW_STATE = { meadow: ["fight", "stagger"], stairs: ["stairs", "below"], room: ["mine", "rich"] };
