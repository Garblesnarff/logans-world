/**
 * TEMPORARY gold count of the party: one coin and one number. It hides at 0.
 * The HUD kit in assets/ui/hud replaces this file.
 */
export function goldCount() {
  const root = document.querySelector<HTMLElement>("#gold")!;
  const number = root.querySelector("span")!;
  let drawn = 0;
  return (gold: number) => {
    if (gold === drawn) return;
    drawn = gold;
    root.hidden = gold === 0;
    number.textContent = String(gold);
    root.setAttribute("aria-label", `Gold: ${gold}`);
  };
}
