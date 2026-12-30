# Counterattack trial · #44

[Chrome playthrough](roles.webm) shows an early miss, both roles, pause and restart. The existing caster and movement run at 60 Hz. The trial uses a temporary 55° rear half-angle and 8 m range while #41 is pending. Replace the trial, duplicate award logic and timing with the reviewed simulation before merging. The score is for this drill only.

## Try the drill

Press B. P1 shoots with F, P2 with L, or use the left face button on a joined standard pad. Keep the existing dodge buttons. A dodge before release cancels the throw. Press Enter to restart.

1. Have P2 start moving up, then P1 follow a fraction of a second later. Hold W and Up until the aim freezes.
2. Move P2 back down toward the green arc. P1 moves right a short distance out of the target. Stop when both show Clear.
3. Press F when P1 is prompted. For the reverse route, start P1 first, move P1 down and P2 left, and press L when prompted. The frozen direction can vary with timing, so follow the arc.

![Partner in the rear sector](ready.png)
![P2 firing with P1 behind](flight.png)

## Measurements before tuning

The repeatable test in apps/web/counter.test.ts uses normal movement and arena constraints. One player starts at tick 2 and the other at tick 7. For either shooter the tree loses aim on tick 68. The partner reaches the rear on 107, 39 ticks or 0.65 seconds later. Pressing on 108 releases on 119. Both escape the tree spell. On a second route holding the partner behind, the latest successful press is 168. A press on 169 releases in the next cycle. That leaves about one second to respond on the first route if the partner stays behind. No balance values changed. Repeat after #41 and observe a real pair before deciding whether children need longer.

Production Chrome at 1120×630 captured both roles and Safe/Safe outcomes. A 390×844 browser viewport covered a paused throw, miss and switching to sweep. Keyboard and simulated gamepad edges have automated coverage. No physical controller or child comprehension test. Moving shots use the whole throw pose and can slide during movement. A tree hit reaction is separate work in #52.
