# Partner counterattack · #44

[Chrome playthrough](roles.webm) shows an early miss, both roles, pause and restart. The existing caster and movement run at 60 Hz. The simulation uses the shared counter configuration. A partner stays within 1.25–7 m of the tree and inside the 120° rear cone. A shooter can fire from within 12 m. Both slots are interchangeable. One successful release per cast earns a point. A hit leaves the tree’s spell in flight. The score lasts for the drill only.

![Impact and stagger](hit.png)

## Try the drill

Press B. P1 shoots with F, P2 with L, or use the left face button on a joined standard pad. Keep the existing dodge buttons. A dodge before release cancels the throw. Press Enter to restart.

1. Have P2 start moving up, then P1 follow a fraction of a second later. Hold W and Up until the aim freezes.
2. Move P2 back down toward the green arc. P1 moves right a short distance out of the target. Stop when both show Clear.
3. Press F when P1 is prompted. For the reverse route, start P1 first, move P1 down and P2 left, and press L when prompted. The frozen direction can vary with timing, so follow the arc.

![Partner in the rear sector](ready.png)
![P2 firing with P1 behind](flight.png)

## Timing

The walking tests in apps/web/counter.test.ts use normal collision with runs beginning at ticks 2 and 7. In either role, the tree loses aim on 68, the partner enters the rear on 104, the shooter presses on 105 and releases on 117. The 90-tick window expires after 157, so the last press is 145. The player has 41 ticks (0.68 s) from the first eligible frame. The previous trial allowed roughly one second. No further tuning before a two-person playtest.

A second route loses aim on 62. Pressing at 139 succeeds, while 140 releases one tick too late. The contact reaction begins on arrival, can overlap the start of the next windup, and gives the joints back after recovery. Reset clears the reaction. During a windup dodge cancels a queued throw and preserves the cooldown.

Production Chrome at 1120×630 captured both roles and Safe/Safe outcomes. A 390×844 browser viewport covered a paused throw, miss and switching to sweep. Keyboard and simulated gamepad edges have automated coverage. No physical controller or child comprehension test. Moving shots use the whole throw pose and can slide during movement.
