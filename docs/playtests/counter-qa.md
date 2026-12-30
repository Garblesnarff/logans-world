# Counterattack QA (issue #59)

Real-route browser coverage of the partner counterattack in the
B drill, against main `0c4e306bf82f4c2ff295ad762d1b23da4709d15d`
(#54 integrated). Spec: `tests/e2e/counter.spec.ts`. No runtime
changes, other suites untouched.

## Environment

- Exact build: main `0c4e306`, production build served locally
  (`ARENA_URL` supported for an external server)
- Browser: Chromium 148.0.7778.97 headless (Playwright 1.66.1,
  temporary install outside tracked manifests)
- Renderer: SwiftShader software WebGL on a small Linux VM
  (sim advances up to 5 ticks per rendered frame)
- Viewports: 1120×630 and 390×844 portrait
- Input: synthetic keyboard F/L and simulated standard pad
  button 2; timing on rendered debug-frame conditions, no sleeps
  for timing; spec inert under `bun test`

## Results

**7 passed** in one clean run (2.2 minutes under SwiftShader).
No page/console/request errors. Captures attached to Playwright
output and inspected: early miss, dodge cancel, team hit and
next cast for both roles, reset, pad throw, portrait prompts in
both locks.

| Check | Result |
|---|---|
| Early throw | F before aim break releases, feedback "Miss · Break aim first", score 0 |
| Dodge cancel | Dodge 3 ticks after press, inside the 12-tick release window: no flight, throw age 0, score 0 |
| P1 role | Partner P2 behind, F lands **Team hit! · 1** |
| P2 role | Partner P1 behind, L lands **Team hit! · 1** |
| One credit per cast | Extra F/L presses after the hit cannot score again; score stays 1 through impact and into next cast |
| Impact / next cast | Tree spell still impacts; castId advances, windup restarts, score persists for the drill |
| Pause | H freezes tick and caster age mid-drill; Resume continues |
| Reset | Enter clears score, won state and feedback, back to drill positions |
| Pad button 2 | Joined pad (P2) prompt shows "P2 X"; button 2 throws, early-miss feedback |
| Prompts | "Shoot P1 F · P2 L" fits 390×844 portrait in low and high locks |

## Actual release ticks and reaction visibility

Both roles, walking route (partner north from age 2, shooter
from age 7, partner returns south into the rear arc, shooter
steps inward to age 92):

- Aim breaks at lostAge **71** (unit route: 68; frame batching
  here starts movement a few ticks later)
- First eligible frame at age **114**, ticksLeft **47**
- Press dispatched on that frame; release/won recorded at age
  **129** (12-tick release + frame batching)
- Window expires at lostAge + 90 = 161, so the last successful
  press is ~149: a human has about **35 ticks (0.58 s)** from
  the first eligible prompt to press. The prompt ("P1 shoot F")
  is the reaction cue; whether that is enough for Logan at real
  frame rates is untested — this automation presses instantly.

## Findings

- **The partner gets hit by the tree spell on this route in
  both roles** (impact outcomes Safe/Hit and Hit/Safe): the
  partner returning south into the rear arc is inside the frozen
  ring at impact, even escaping outward after the team hit.
  The counter docs' Chrome playthrough recorded Safe/Safe with
  both stopping Clear, so route guidance matters: partner
  should stop once Clear rather than keep walking south.
- Reaction margin (above) is tighter than the ~0.68 s in the
  counter notes because aim breaks later on this route.

## Harness notes

- Route driver must be installed before pressing B; Playwright
  latency after drill start eats the age-2/age-7 stagger and
  the partner misses the rear arc.
- Throw flights last ~12 ticks; poll-based waits can miss them,
  so pad/early checks also accept the contact feedback.
- Escape/outward keys after the hit are dispatched in-page.

## Limitations

- Simulated keyboard/pad only: no physical controllers, touch,
  Safari/Firefox or mobile hardware.
- Player comprehension and human reaction time untested:
  captures inspected by the test author (AI), not Rob/Logan.
- SwiftShader pacing is environment only, not a performance
  claim.
