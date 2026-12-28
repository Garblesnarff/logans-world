export const TICKS_PER_SECOND = 60;

export function createSession() {
  return { tick: 0, players: [{ slot: 1 }, { slot: 2 }] };
}
