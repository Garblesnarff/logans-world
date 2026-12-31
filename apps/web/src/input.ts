export class Controls {
  keys = new Set<string>();
  pressed = new Set<string>();
  pads: (number | null)[] = [null, null];
  previous = new Map<number, boolean[]>();
  owner = 0;
  mode = 0;
  yaw = 0;
  pitch = 0.58;
  distance = 15;
  get heading() {
    return this.mode === 0 ? this.yaw : 0;
  }
  reset() {
    this.yaw = 0;
    this.pitch = 0.58;
    this.distance = 15;
    this.mode = 0;
  }
  clear() {
    this.keys.clear();
    this.pressed.clear();
  }
  orbit(dx: number, dy: number, zoom = 0) {
    if (this.mode !== 0) return;
    this.yaw -= dx;
    this.pitch = Math.max(0.175, Math.min(1.22, this.pitch + dy));
    this.distance = Math.max(5, Math.min(28, this.distance + zoom));
  }
  connect(canvas: HTMLCanvasElement, reset: () => void, help: () => void) {
    window.addEventListener("keydown", (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === "KeyH") {
        help();
        return;
      }
      if (document.querySelector("dialog")?.open) return;
      if (e.code === "Space") e.preventDefault();
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (e.code === "Enter") reset();
      if (e.code === "KeyV") this.owner = 1 - this.owner;
      if (this.pads[this.owner] === null) {
        if (e.code === "KeyC") this.mode = (this.mode + 1) % 3;
        if (e.code === "KeyR") this.reset();
      }
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
    canvas.onpointermove = (e) => {
      if (
        canvas.hasPointerCapture(e.pointerId) &&
        this.pads[this.owner] === null
      )
        this.orbit(e.movementX * 0.006, e.movementY * 0.006);
    };
    canvas.onwheel = (e) => {
      if (this.pads[this.owner] === null) this.orbit(0, 0, e.deltaY * 0.01);
    };
  }
  /** The players that the connected gamepads outside the game would become. */
  waiting(gamepads: readonly (Gamepad | null)[]) {
    const free = [1, 0].filter((slot) => this.pads[slot] === null),
      pads = gamepads.filter(
        (p) => p?.connected && p.mapping === "standard" && !this.pads.includes(p.index),
      );
    return [0, 1].map((slot) => free.slice(0, pads.length).includes(slot));
  }
  sample(gamepads: readonly (Gamepad | null)[]) {
    const joined = new Set<number>();
    for (const p of gamepads) {
      if (!p || !p.connected || p.mapping !== "standard") continue;
      const prev = this.previous.get(p.index);
      const edge = (i: number) => p.buttons[i]?.pressed && !prev?.[i];
      this.previous.set(
        p.index,
        p.buttons.map((b) => b.pressed),
      );
      if (!this.pads.includes(p.index) && edge(0) && this.pads.includes(null)) {
        const slot = this.pads.lastIndexOf(null);
        this.pads[slot] = p.index;
        joined.add(slot);
      }
      const slot = this.pads.indexOf(p.index);
      if (slot < 0) continue;
      if (edge(5)) this.owner = slot;
      if (slot === this.owner) {
        if (edge(4)) this.mode = (this.mode + 1) % 3;
        if (edge(11)) this.reset();
        this.orbit(
          axis(p, 2) * 0.045,
          axis(p, 3) * 0.03,
          (p.buttons[6].value - p.buttons[7].value) * 0.15,
        );
      }
      if (edge(3) && !joined.has(slot)) this.pressed.add("swing" + slot);
      if (edge(2) && !joined.has(slot)) this.pressed.add("shot" + slot);
      if (edge(0) && !joined.has(slot)) this.pressed.add("pad" + slot);
    }
    const result = ([1, 2] as const).map((slot, i) => {
      const index = this.pads[i],
        p = index === null ? null : gamepads[index];
      const [left, right, up, down, dodge] = i
        ? ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "ShiftRight"]
        : ["KeyA", "KeyD", "KeyW", "KeyS", "Space"];
      return {
        slot,
        x: p ? axis(p, 0) : +this.keys.has(right) - +this.keys.has(left),
        z: p ? axis(p, 1) : +this.keys.has(down) - +this.keys.has(up),
        shootPressed: this.pressed.has(p ? "shot" + i : i ? "KeyL" : "KeyF"),
        swingPressed: this.pressed.has(p ? "swing" + i : i ? "KeyK" : "KeyE"),
        dodgePressed: this.pressed.has(p ? "pad" + i : dodge),
      };
    });
    this.pressed.clear();
    return result;
  }
}
function axis(p: Gamepad, i: number) {
  return Math.abs(p.axes[i]) > 0.16 ? p.axes[i] : 0;
}
