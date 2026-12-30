# Casting tree drill check (issue #43)

Browser proof of the two-runner casting tree drill (`B`) against
main `d563e34a65aa1ff244618d13a10381ea09a50405`. Spec:
`tests/e2e/tree.spec.ts`. No runtime changes.

## Environment

- Exact build: main `d563e34`, production build served locally
- Browser: Chromium 148.0.7778.97 headless (Playwright 1.66.1,
  temporary install outside tracked manifests)
- Renderer: SwiftShader software WebGL, detail fallback, on a
  small Linux VM (~3 fps; sim advances up to 5 ticks per frame)
- Viewports: 1120×630 (internal buffer 640×360) and 390×844
  portrait (internal buffer 166×360)
- Input: synthetic keyboard only; no physical controllers
- All timing waits on rendered debug-frame conditions
  (`canvas.dataset.frame`: caster age/phase, aim lost, bolt,
  impactAge, outcomes, HUD text) — no sleeps for timing

## Results

**6 passed** in one clean run (2.5 minutes under SwiftShader).
No page errors, console errors or failed requests. Captures
attached to the Playwright output and inspected: high-lock
windup, aim broken (low), Safe/Safe impact, Safe/Hit impact
(high), one-runner impact, standing impact, labels meeting and
crossed, portrait.

| Check | Result |
|---|---|
| B start | Players at (−2, −5.4) / (2, −5.4), HUD "Circle the tree together", button "Exit · B" |
| Both locks | Low and high frame both heads inside the margin |
| Pause | H freezes tick and caster age; Resume continues |
| Restart | Enter returns to drill positions, fresh cast, outcomes cleared |
| T / B switching | T to sweep drill, B back to tree, B exits, HUD hides |
| Two runners | W + Up together breaks aim at lostAge 86 (arcs +92.1° / −90.4°), HUD "Aim broken!" with Move/Clear cues |
| Frozen aim | Aim point (2, −9.47) identical at aim break, in every bolt-flight frame recorded in-page, and at impact (impactAge 139) |
| Leaving the ring | Both escape outward after aim break: **Safe / Safe** |
| Standing in the ring | Targeted player stays, other leaves: **Safe / Hit** (high lock) |
| One runner | P1 alone arcs 92.1°, P2 0°; aim never breaks, settles on P2: **Safe / Hit** |
| Standing still | Tracked player hit: **Hit / Safe** |
| Labels at crossing | Tags hidden while apart, appear at meeting (P1 left 534, P2 left 586), swap sides after crossing (P1 586, P2 534) |
| Portrait 390×844 | Two runners break aim and escape Safe / Safe; heads framed, casting HUD inside viewport |

## Findings

- **Turning both players inward after aim breaks can carry the
  non-targeted player into the frozen ring.** With the ring on
  P2's side, holding D + Left from aim break walked P1 from
  x −2 into the ring by impact (Hit / Safe in an early run).
  Escaping outward (A + Right) is reliably Safe / Safe. Worth
  checking what the family-session guidance should say — the
  windfall playtest note suggests turning inward, which only
  works if both players stop once Clear.
- Escape timing is exact-tick automation here; whether the
  Move/Clear cues give a 5-year-old enough time at real frame
  rates is untested.
- Portrait at 390×844: drill plays correctly but both
  adventurers are very small at the frame edges (166×360
  internal buffer); HUD fits.

## Harness notes

- Playwright press/poll latency before moving eats windup ticks
  and the 90° arc no longer completes, so the spec starts
  running immediately on B and cycles locks in-page.
- Escape keys are dispatched in-page on the aim-broken frame;
  key latency after that frame misses the ring exit in high lock.
- The crossing watcher pauses in-page at the crossing frame;
  screenshot/key-up latency otherwise separates the players past
  the label threshold before tags can be read.
- `casting` is absent (not null) in the debug frame when the
  drill is off; predicates must treat it as falsy.

## Limitations

- Simulated keyboard only: no physical gamepads, touch,
  Safari/Firefox or mobile hardware.
- Player comprehension untested: captures inspected by the test
  author (AI), not Rob/Logan. Whether Logan reads the teal ring,
  Move/Clear cues and runner labels is the family-session
  question.
- Frame pacing here is environment only (~317 ms median rAF
  under SwiftShader in issue #7), not a game performance claim.
