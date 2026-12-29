import * as T from "three";
import {
  isDodgeImmune,
  SWEEP_ACTIVE_START,
  SWEEP_RECOVERY_START,
  type Training,
} from "@logans-world/simulation";

export function trainer(scene: T.Scene) {
  const root = new T.Group(),
    puppet = new T.Group(),
    arm = new T.Group();
  scene.add(root);
  root.add(puppet);
  puppet.add(arm);
  arm.position.y = 1.05;
  function part(
    parent: T.Group,
    color: number,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
  ) {
    const m = new T.Mesh(
      new T.BoxGeometry(w, h, d),
      new T.MeshStandardMaterial({ color }),
    );
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  }
  // A wooden sparring post with a brass mask, a red crest and a padded baton.
  part(puppet, 0x42283a, 1, 0.24, 1, 0, 0.12, 0);
  part(puppet, 0x864632, 0.52, 1.2, 0.52, 0, 0.79, 0);
  part(puppet, 0xed5644, 0.92, 0.22, 0.83, 0, 1.28, 0);
  part(puppet, 0xffbd54, 0.81, 0.71, 0.76, 0, 1.76, 0);
  part(puppet, 0x382439, 0.76, 0.32, 0.16, 0, 1.76, 0.37);
  for (const x of [-0.17, 0.17])
    part(puppet, 0xffffa3, 0.12, 0.14, 0.1, x, 1.75, 0.46);
  part(puppet, 0x654552, 1, 0.18, 0.9, 0, 2.12, 0);
  part(puppet, 0xff5030, 0.19, 0.35, 0.65, 0, 2.34, 0);
  part(arm, 0x834525, 0.13, 0.15, 1.62, 0, 0, 0.81);
  part(arm, 0xcc393e, 0.32, 0.33, 0.86, 0, 0, 1.92);
  part(arm, 0xffdb81, 0.34, 0.35, 0.12, 0, 0, 2.22);
  const sector = new T.Group();
  root.add(sector);
  const borders = [-1, 1].map(() => {
    const pivot = new T.Group();
    sector.add(pivot);
    for (const [width, color, order] of [
      [0.12, 0x5a2031, 4],
      [0.048, 0xffefa1, 5],
    ]) {
      const line = new T.Mesh(
        new T.BoxGeometry(width, 0.008, 1),
        new T.MeshBasicMaterial({
          color,
          depthWrite: false,
          transparent: true,
        }),
      );
      line.position.set(0, 0.09 + order * 0.003, 0.5);
      line.renderOrder = order;
      pivot.add(line);
    }
    return pivot;
  });
  const bands = [0.52, 0.98, 1].map((opacity, i) => {
    const m = new T.Mesh(
      new T.RingGeometry(),
      new T.MeshBasicMaterial({
        color: 0xffa92a,
        transparent: true,
        opacity,
        side: T.DoubleSide,
        depthWrite: false,
      }),
    );
    m.rotation.x = Math.PI / 2;
    m.position.y = 0.075 + i * 0.01;
    m.renderOrder = i + 1;
    sector.add(m);
    return m;
  });
  const hud = document.querySelector<HTMLElement>("#practice")!;
  const info = document.querySelector<HTMLElement>("#stats")!;
  const flag = document.querySelector<HTMLElement>("#phase")!;
  const start = document.querySelector<HTMLButtonElement>("#start")!;
  const cards = [
    document.querySelector<HTMLElement>("#p1")!,
    document.querySelector<HTMLElement>("#p2")!,
  ];
  let shape = "";
  return (round: Training | null, inspect: boolean) => {
    root.visible = !!round;
    hud.hidden = !round;
    info.hidden = !round || !inspect;
    start.textContent = round ? "Leave drill · T" : "Sweep drill · T";
    if (!round) return;
    const { sweep: s, world, health, feedback, finished } = round;
    root.position.set(s.origin.x, 0, s.origin.z);
    root.rotation.y = Math.atan2(s.direction.x, s.direction.z);
    const angle = T.MathUtils.degToRad(s.sectorDegrees);
    const key = s.radius + "/" + s.sectorDegrees;
    if (shape !== key) {
      shape = key;
      borders[0].rotation.y = -angle / 2;
      borders[1].rotation.y = angle / 2;
      for (const edge of borders) {
        edge.scale.z = s.radius;
        edge.visible = s.sectorDegrees < 360;
      }
      bands.forEach((m, i) => {
        m.geometry.dispose();
        m.geometry = new T.RingGeometry(
          i === 1 ? 0.96 : i === 2 ? 0.935 : 0,
          1,
          64,
          1,
          Math.PI / 2 - angle / 2,
          angle,
        );
      });
    }
    const wind = s.phase === "windup";
    const active = s.phase === "active";
    const progress = wind
      ? (s.age + 1) / SWEEP_ACTIVE_START
      : active
        ? (s.age - SWEEP_ACTIVE_START + 1) /
          (SWEEP_RECOVERY_START - SWEEP_ACTIVE_START)
        : 1;
    sector.visible = wind || active;
    bands.forEach((m, i) => {
      m.scale.setScalar(s.radius * (i === 2 ? progress : 1));
      m.material.color.setHex(
        i === 2 ? 0xfffbea : active ? 0xff3448 : 0xff741a,
      );
    });
    arm.rotation.y =
      angle * (progress * (wind ? -0.5 : 1) - (active ? 0.5 : 0));
    if (finished || (!wind && !active)) arm.rotation.y = angle / 2;
    arm.rotation.x = wind ? -0.75 * progress : active ? 0 : 0.29;
    puppet.position.y = wind ? 0.08 * progress : 0;
    flag.textContent = finished
      ? "Round over · Enter to retry"
      : wind
        ? "Windup · Move + dodge"
        : active
          ? "Sweep!"
          : "Recovery";
    flag.dataset.phase = s.phase;
    cards.forEach((card, i) => {
      const f = feedback[i];
      const recent = f && world.tick - f.tick < 30 ? f.kind : "";
      const immune = isDodgeImmune(world.players[i].dodgeTicks);
      card.dataset.feedback = recent;
      card.textContent =
        "P" +
        (i + 1) +
        "  " +
        "♥".repeat(health[i]) +
        "♡".repeat(3 - health[i]) +
        (recent === "hit"
          ? "  HIT"
          : recent === "dodged"
            ? "  EVADE"
            : immune
              ? "  IMMUNE"
              : "");
    });
    if (inspect)
      info.textContent = [
        "Tick " +
          world.tick +
          " · " +
          s.phase +
          " " +
          s.age +
          " · swing " +
          s.swing,
        "Sector " +
          s.sectorDegrees +
          "° / " +
          s.radius +
          " m · aim " +
          Math.round((root.rotation.y * 180) / Math.PI) +
          "°",
        ...world.players.map(
          (p, i) =>
            "P" +
            p.slot +
            "  HP " +
            health[i] +
            " · immune " +
            (isDodgeImmune(p.dodgeTicks) ? "yes" : "no"),
        ),
      ].join("\n");
  };
}
