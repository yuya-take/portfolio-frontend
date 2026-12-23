import type { Marks } from ".";
import { WARM, hex } from "../colors";
import type { Play } from "../live";
import { type Vec2, type Vec3, clamp, lerp, mix3, scale, sstep } from "../math";
import { dice, lengthOf, onTrail, polar, spring, trail, wrap } from "../motion";
import { type Look, type Pose, STAND, arms, blend, person } from "../people";
import { NOWHERE, type Stage } from "../stage";
import { CLOTHES, boats } from "./common";

// 灯籠の池（Latent）。桟橋から流した灯籠が、ゆっくり奥へ進みながら冷めていく。
// 小舟がそばを通ると、開いて読み返したメモのように、灯籠の色が少し戻る。

const H = 0.0082; // 背の高さ
const STEP = 5.5; // 灯籠が、次の灯籠の場所まで進む時間
const ROW = 0.0062; // 小舟の速さ
const HELD = 0.62; // 手に持っているときの、灯籠の大きさ

const COLD: Vec3 = [0.42, 0.56, 0.78];
const PAPER: Vec3 = [0.8, 0.74, 0.62];
const SHINE: Vec3 = [0.8, 0.85, 0.9]; // 波紋
const LAMP: Vec3 = [1, 0.62, 0.27];
const OAR = hex("#8b7a60");
const IRON = hex("#3b3832");
const KEEPER: Look = { top: hex("#5b6f8c"), legs: hex("#39362f"), cap: hex("#d8c79a") };
const CROUCH: Pose = { ...STAND, lean: 0.85, low: 0.75, arms: arms([1.15, 0.05]) };

export function pond(marks: Marks): Play {
  const [dx, dy, dz, da, dl] = marks.dock;
  /** 桟橋の上の場所。d は岸からの長さ、side は横のずれ */
  const place = (d: number, side = 0): Vec3 => [
    dx + Math.cos(da) * d - Math.sin(da) * side,
    dy + Math.sin(da) * d + Math.cos(da) * side,
    dz,
  ];
  const [ex, ey] = place(dl);

  // 灯籠が並ぶ場所と温度。先頭は桟橋の先、最後は沈むところ
  const slots = [{ x: ex + 0.003, y: ey + 0.0015, heat: 1 }];
  for (let i = 0; i < marks.stream.length; i += 3) {
    const [x, y, heat] = marks.stream.slice(i, i + 3);
    slots.push({ x, y, heat });
  }
  const n = slots.length - 1;
  slots.push({ x: slots[n].x - 0.008, y: slots[n].y - 0.001, heat: 0 });

  const way = trail(marks.row);
  const lap = lengthOf(way);
  const boatAt = (clock: number) => onTrail(way, wrap(clock * ROW + lap * 0.35, lap));

  /** 灯籠を 1 つ描く。k は大きさ、turn は向き、q は揺れ方を決める乱数 */
  const lantern = (s: Stage, [x, y, z]: Vec3, heat: number, k: number, turn: number, clock: number, q: number) => {
    const [w, h] = [marks.lantern[0] * k, marks.lantern[1] * k];
    const tilt = 0.05 * Math.sin(clock * 1.1 + q * 30);
    const [c, n] = [Math.cos(turn), Math.sin(turn)];
    const [X, Y, Z]: Vec3[] = [
      [c, n, tilt],
      [-n, c, 0],
      [-tilt * c, -tilt * n, 1],
    ];
    const u = k / 60;
    s.add("lantern", [x, y, z], scale(X, u), scale(Y, u), scale(Z, u), [1, 1, 1]);
    // 温かいうちは橙、冷めるほど薄い青で暗くなる（アプリの点の色と同じ向き）。昼は、その色をうっすら残した紙に見せる
    const hue = mix3(COLD, WARM, sstep(0.15, 0.6, heat));
    const flame = 0.94 + 0.06 * Math.sin(clock * 6.1 + q * 50) * Math.sin(clock * 2.3 + q * 20);
    const col = mix3(scale(hue, (0.05 + 0.95 * heat ** 1.4) * flame), mix3(PAPER, hue, 0.2 + 0.45 * heat), s.day);
    const mid = h * 0.57;
    s.add("box", [x + Z[0] * mid, y + Z[1] * mid, z + mid], scale(X, w), scale(Y, w), scale(Z, h * 0.84), col, 0.9);
    const top: Vec3 = [x, y, z + 0.005 * k];
    s.glow(top, (0.009 + 0.02 * heat) * k, hue, (0.1 + 0.8 * heat) * flame * k);
    if (heat > 0.06 && z < 0.002) s.streak(top, 0.00009 * heat * k * (0.46 + 0.48 * heat), hue);
  };

  /** 流れていく灯籠の列。beat が 1 増えるごとに、1 つ先の場所へ進む */
  const stream = (s: Stage, beat: number, clock: number) => {
    const f = beat % 1;
    const wake = Array.from({ length: 12 }, (_, k) => boatAt(clock - k * 0.7).p); // 小舟が通ってきたところ
    for (let i = 0; i <= n; i++) {
      const [a, b] = [slots[i], slots[i + 1]];
      const q = dice(Math.floor(beat) - i + 1000); // 同じ灯籠は、進んでも同じ揺れ方をする
      const x = lerp(a.x, b.x, f) + 0.0011 * Math.sin(clock * 0.31 + q * 40);
      const y = lerp(a.y, b.y, f) + 0.0009 * Math.sin(clock * 0.27 + q * 60);
      // 小舟がそばを通ると温まり、離れるとまた冷めていく
      const heat = wake.reduce(
        (heat, [bx, by], k) =>
          Math.max(heat, lerp(heat, 0.92, Math.exp(-((x - bx) ** 2 + (y - by) ** 2) / 0.00009 - k * 0.2))),
        lerp(a.heat, b.heat, f),
      );
      const set = i ? 1 : sstep(0.02, 0.1, f); // 先頭は、桟橋の上から水面へ下ろす
      const gone = i === n ? sstep(0.55, 1, f) : 0; // 最後は、沈んで消える
      const z = lerp(0.0075, 0.0002, set) + 0.0004 * Math.sin(clock * 0.9 + q * 30) * set - 0.006 * gone;
      const size = i ? 1 - 0.25 * gone : lerp(HELD, 1, set);
      lantern(s, [x, y, z], heat, size, q * 1.5 + 0.25 * Math.sin(clock * 0.17 + q * 9), clock, q);
      const ring = (f - 0.1) / 0.35;
      if (i === 0 && ring > 0 && ring < 1)
        s.decal([x, y, 0.0006], [0.004 + 0.012 * ring, 0.003 + 0.009 * ring], SHINE, 0.28 * (1 - ring), { ring: 0.22 });
    }
  };

  // 灯籠を流す順番を待つ家族。[桟橋の上の場所（岸からの長さ、横のずれ）、背の高さ、服]
  const queue: [d: number, side: number, h: number, look: Look][] = [
    [dl - 0.0125, 0.0014, H * 0.96, CLOTHES[1]],
    [dl - 0.0155, -0.0018, H * 0.62, CLOTHES[5]],
    [dl - 0.0235, 0.0004, H, CLOTHES[2]],
  ];
  const family = (s: Stage, beat: number, clock: number) => {
    const f = beat % 1;
    // 桟橋の先の人：受け取った灯籠をかがんで流し、立って手を振り、またかがんで次を受け取る
    const bend = 1 - sstep(0.12, 0.26, f) + sstep(0.84, 0.97, f);
    const wave: Pose = { ...STAND, arms: arms([0.15, 0.3], [2.5 + 0.3 * Math.sin(clock * 8), 0.3]) };
    const bye = blend(STAND, wave, sstep(0.3, 0.36, f) * (1 - sstep(0.6, 0.66, f)));
    person(s, place(dl - 0.0035), da, H, CLOTHES[3], blend(bye, CROUCH, clamp(bend, 0, 1)));
    // 列の先頭の人は、手に持った灯籠を前へ渡して、次の灯籠を受け取る
    const pass = sstep(0.82, 0.99, f);
    queue.forEach(([d, side, h, look], i) => {
      const [x, y] = place(d, side);
      const lean = 0.06 + 0.05 * Math.sin(clock * 0.8 + i * 2) + (i ? 0 : 0.5 * Math.sin(pass * Math.PI));
      const dir = da + 0.12 * Math.sin(clock * 0.5 + i * 1.7);
      person(s, [x, y, dz], dir, h, look, { ...STAND, lean, arms: arms([1.15, -0.25]) });
      const [fx, fy] = polar(da, h * 0.42);
      const held: Vec3 = [x + fx, y + fy, dz + h * 0.42];
      if (i) return lantern(s, held, 1, HELD, da, clock, i * 0.3 + 0.1);
      const size = HELD * spring(f / 0.16);
      const to: Vec3 = [slots[0].x, slots[0].y, 0.0075];
      if (size > 0.02) lantern(s, mix3(held, to, pass), 1, size, da, clock, dice(Math.floor(beat) + 1001));
    });
  };

  /** 小舟。船尾に立って櫓をこぐ */
  const skiff = (s: Stage, clock: number) => {
    const { p, dir } = boatAt(clock);
    s.floor = 0;
    for (let i = 1; i <= 5; i++) {
      const back = boatAt(clock - i * 1.1);
      const size: Vec2 = [0.0052, 0.0014 + i * 0.0009];
      s.decal([back.p[0], back.p[1], 0.0006], size, SHINE, 0.16 * (1 - i / 6), { rot: back.dir });
    }
    const oar = Math.sin(clock * 1.9);
    const roll = 0.05 * oar;
    const [c, n] = [Math.cos(dir + roll * 0.6), Math.sin(dir + roll * 0.6)];
    const u = 1 / 48;
    const [X, Y, Z]: Vec3[] = [
      [c, n, 0],
      [-n, c, roll],
      [n * roll, -c * roll, 1],
    ];
    s.add("skiff", [p[0], p[1], 0.0005], scale(X, u), scale(Y, u), scale(Z, u), [1, 1, 1]);
    s.floor = NOWHERE;
    const pose: Pose = { ...STAND, lean: 0.14 + 0.1 * oar, twist: 0.25 * oar };
    person(s, [p[0] - c * 0.0042, p[1] - n * 0.0042, 0.0018], dir, H * 0.95, KEEPER, pose, {
      reach: [
        [0.24, 0.16 + 0.1 * oar, 0.62],
        [0.2, 0.02 + 0.12 * oar, 0.54],
      ],
      hold: (left) => s.bar(left, [-0.62, 0.05 - 0.42 * oar, -0.2], 0.045, OAR, 0, "box"),
    });
    // 舳先に下げた灯り
    const lamp: Vec3 = [p[0] + c * 0.0088, p[1] + n * 0.0088, 0.0048];
    s.bar([lamp[0], lamp[1], 0.0018], lamp, 0.0003, IRON, 0, "box");
    s.ball(lamp, 0.0007, WARM, 1, "bead");
    s.glow(lamp, 0.013, LAMP, 0.8);
    s.streak(lamp, 0.00003, LAMP);
  };

  return (s, _since, clock) => {
    boats(s, marks, clock);
    s.floor = 0;
    stream(s, clock / STEP, clock);
    s.floor = dz;
    s.probe = marks.plankLight[0] + 3; // 桟橋の先の光
    family(s, clock / STEP, clock);
    s.probe = -1;
    skiff(s, clock);
  };
}
