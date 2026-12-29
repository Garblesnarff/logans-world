# Two-player sweep drill · issue 9

Start with the meadow. Click **Sweep drill** or press **T** to place both players in range. Move and press Space or right Shift just before the white arc reaches the outer rim. On a standard gamepad use the left stick and A after joining. **C** cycles the locks. **F3** shows timing and immunity. **Enter** restarts both players. **T** restores exploration. The tree is separate.

[Low lock](drill-low.png) · [High lock](drill-high.png) · [390 px viewport](drill-narrow.png) · [Knockout](drill-end.png) · [Evasion](drill-dodge.png) · [Recording](locks.webm)

## Browser reproduction

Production Vite preview with Playwright and local Chrome on a Mac, 1120 × 630 and a 390 × 844 viewport. No physical gamepad or phone. For the automated check use /?debug=1 and read JSON from canvas.dataset.frame. The training field is null outside the drill.

1. Start the drill and switch to low view. Watch the first recovery. At world tick 46 the two hit events reduced health to [2,2]. Both slots appeared exactly once in hitSlots. Health stayed there through the six active ticks.
2. Switch to the high lock. Wait for both players to fall at [0,0]. Press Enter and verify [3,3] before the next active window.
3. At sweep age 41 dispatch KeyD, ArrowLeft, Space and ShiftRight together. Both players move inward. At tick 46 both received dodged feedback. At recovery, hitSlots was empty and health remained [3,3]. Exit the drill and verify that exploration resumes.
4. Check the warning edges against the ground and the controls at narrow width. No page exceptions or HTTP errors occurred.

This evidence uses the default attack profile from the initial #18 submission. Repeat after the updated data-driven branch lands. The threshold for the joint reset is either player reaching zero. This is a practice rule only.
