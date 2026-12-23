import type { Marks } from ".";
import { C, WARM, hex } from "../colors";
import type { Play } from "../live";
import { TAU, type Vec3, clamp, lerp, sstep } from "../math";
import { dice, glide, trail, turnTo, wrap } from "../motion";
import { NOWHERE, type Stage } from "../stage";
import { boats, traffic } from "./common";

// 5 つのビルの街（スキル）。通りを車が走り、ビルの表を展望エレベーターが上り下りし、屋上からヘリコプターが飛ぶ。

const TOUR = 30; // ヘリコプターがひと回りする時間
const RED = hex("#c8452f");
const GLASS = hex("#22303a");
const BLADE = hex("#d8d2c4");

type Block = { x: number; y: number; z: number; h: number; d: number };

/** 展望エレベーター。何階か行っては止まる */
function lift(s: Stage, { x, y, z, h, d }: Block, i: number, clock: number) {
  const front = y - d - 0.0006;
  for (const side of [-1, 1]) s.box([x + 0.007 + side * 0.0018, front, z + h / 2], [0.0004, 0.0004, h], 0, C.dark);
  const beat = clock / 3.6 + i * 0.37;
  const n = Math.floor(beat);
  const level = (k: number) => 0.004 + dice(k * 5 + i * 31) * (h - 0.011);
  const at = z + lerp(level(n), level(n + 1), sstep(0.1, 0.72, beat - n));
  const cage = (up: number, size: Vec3, col: Vec3, e = 0) =>
    s.box([x + 0.007, front - 0.0008, at + up], size, 0, col, e);
  cage(0.002, [0.0034, 0.0022, 0.004], WARM, 0.95);
  cage(0.0042, [0.0038, 0.0026, 0.0005], C.steel);
  cage(-0.0001, [0.0038, 0.0026, 0.0004], C.steel);
  s.glow([x + 0.007, front - 0.0022, at + 0.002], 0.009, [1, 0.7, 0.38], 0.4);
}

/** ヘリコプター。roof の屋上から飛び立って、街を回って戻る */
function copter(roof: Vec3) {
  const lap: [number, number][] = [
    [0, 0],
    [5, 0],
    [8, 0.02],
    [24, 0.98],
    [27, 1],
    [TOUR, 1],
  ];
  /** 時刻 t の場所と、屋上から離れている度合い。屋上を通る楕円を回る */
  const at = (t: number): { p: Vec3; out: number } => {
    const u = glide(lap, t);
    const a = u * TAU;
    const out = sstep(0, 0.1, u) * (1 - sstep(0.9, 1, u));
    const x = roof[0] + 0.066 * (1 - Math.cos(a));
    const y = roof[1] - 0.062 * Math.sin(a);
    return { p: [x, y, roof[2] + (0.05 + 0.006 * Math.sin(a * 3)) * out], out };
  };
  /** 羽根が回った角度。地上ではゆっくり、飛ぶ前に速め、降りたらまた落とす（回転数を時刻で足し上げた値） */
  const spun = (t: number) => {
    const ramp = (from: number, long: number) => {
      const u = Math.max(t - from, 0);
      return u < long ? (u * u) / (2 * long) : u - long / 2;
    };
    return 5 * t + 29 * (ramp(2, 2.5) - ramp(27.4, 2));
  };
  return (s: Stage, t: number, clock: number) => {
    const { p, out } = at(t);
    const next = at(Math.min(t + 0.25, TOUR)).p;
    const [dx, dy] = [next[0] - p[0], next[1] - p[1]];
    // 飛んでいるあいだは進む向き、屋上では決まった向き
    const dir = turnTo(0.4, Math.atan2(dy, dx), clamp(Math.hypot(dx, dy) / 0.0012, 0, 1) * clamp(out * 3, 0, 1));
    s.push(p[0], p[1], p[2], dir, 1.35);
    s.add("ball", [0.001, 0, 0.0004], [0.0078, 0, 0], [0, 0.0042, 0], [0, 0, 0.0044], RED);
    s.add("ball", [0.0026, 0, 0.0008], [0.0046, 0, 0], [0, 0.0038, 0], [0, 0, 0.0034], GLASS);
    s.bar([-0.002, 0, 0.001], [-0.0098, 0, 0.0017], 0.001, RED);
    s.box([-0.0098, 0, 0.0027], [0.0014, 0.0004, 0.0028], 0, C.white);
    s.box([-0.0098, 0.0007, 0.0026], [0.003, 0.0002, 0.0005], 0, C.steel);
    for (const y of [-0.0017, 0.0017]) {
      s.bar([-0.0022, y, -0.0027], [0.0036, y, -0.0027], 0.0004, C.steel, 0, "box");
      s.bar([0, y * 0.8, -0.0014], [0, y, -0.0027], 0.0003, C.steel, 0, "box");
    }
    s.bar([0.0004, 0, 0.0022], [0.0004, 0, 0.0036], 0.0006, C.dark, 0, "box");
    for (const a of [0, TAU / 4]) s.box([0.0004, 0, 0.0037], [0.0168, 0.0007, 0.0002], spun(t) + a, BLADE);
    s.glow([-0.0104, 0, 0.0042], 0.009, [1, 0.2, 0.14], wrap(clock, 1.1) < 0.12 ? 1.1 : 0.15);
    s.glow([0.0046, 0, -0.0012], 0.012, [1, 0.96, 0.86], 0.3 + 0.6 * out);
    s.pop();
  };
}

export function tower(marks: Marks): Play {
  const streets = marks.widths.flatMap((w, i) => {
    const way = trail(marks[`street${i}`]);
    return way.at.length > 2 ? [traffic(way, 0.03, w * 0.25, i)] : [];
  });
  const blocks: Block[] = [];
  for (let i = 0; i < marks.blocks.length; i += 5) {
    const [x, y, z, h, d] = marks.blocks.slice(i, i + 5);
    blocks.push({ x, y, z, h, d });
  }
  const pad = blocks[1]; // H の印がある屋上
  const heli = pad && copter([pad.x, pad.y, pad.z + pad.h + 0.0052]);
  return (s, since, clock) => {
    boats(s, marks, clock);
    for (const street of streets) street(s, clock);
    s.floor = NOWHERE;
    blocks.forEach((block, i) => lift(s, block, i, clock));
    heli?.(s, wrap(since + 3.6, TOUR), clock);
  };
}
