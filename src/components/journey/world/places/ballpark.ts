import { C, COOL, WARM, hex } from "../colors";
import { Island, aim } from "../kit";
import { TAU, type Vec2, type Vec3, mix3, noise, rng, sstep } from "../math";

/** 球場（ScoreScreen AI）。ナイターの灯りと、9 回まで並んだスコアボード */
export function ballpark(accent: Vec3, res: number) {
  const isle = new Island(
    {
      seed: 11,
      blobs: [
        [0.0, 0.0, 0.17, 1.15],
        [-0.12, 0.09, 0.11, 0.75],
        [0.14, -0.02, 0.1, 0.62],
        [0.05, 0.15, 0.09, 0.4],
      ],
      hills: [
        [-0.13, 0.15, 0.085, 0.05, 0.35, 0.082],
        [0.09, 0.185, 0.07, 0.04, -0.2, 0.05],
        [-0.2, 0.03, 0.04, 0.05, 0.2, 0.03],
      ],
      sites: [
        [-0.012, 0.004, 0.098, 0.098, 0, 0.0135, 0.45],
        [0.15, -0.035, 0.03, 0.03, 0, 0.01, 0.9],
      ],
    },
    [-0.005, 0.01, 0.105],
    [-0.005, 0.01, 0.016],
    res,
  );
  const { m, r } = isle;
  const Z = 0.0135;
  const grass = mix3(hex("#5f7a4c"), accent, 0.1);
  const mown = mix3(hex("#6d8a57"), accent, 0.1);
  const dirt = hex("#a87f55");
  isle.keep([-0.012, 0.004, 0.104]);
  const field = [0, -0.052, Z, 0.16] as const;
  m.push(...field);

  // 本塁を原点に、外野を奥に置く。t は中堅の向きからの角度
  const A = Math.PI / 4;
  const fence = (t: number) => 0.108 * (0.9 + 0.1 * Math.cos(t * 2.4));
  const pol = (t: number, d: number): Vec2 => [Math.sin(t) * d, Math.cos(t) * d];
  const off = 0.0135; // ファウルラインから客席まで
  const foul = (s: number, d: number): Vec2 => [
    s * (Math.sin(A) * d + Math.cos(A) * off),
    Math.cos(A) * d - Math.sin(A) * off,
  ];
  const wall = Array.from({ length: 33 }, (_, i) => {
    const t = A - (2 * A * i) / 32;
    return pol(t, fence(t));
  });
  const backstop = Array.from({ length: 13 }, (_, i) =>
    pol(A + Math.PI / 2 + ((Math.PI - 2 * A) * i) / 12, off),
  ).reverse();
  m.fan(
    [...wall, foul(-1, 0.09), foul(-1, 0.045), ...backstop, foul(1, 0.045), foul(1, 0.09)],
    0.0006,
    grass,
    0,
    [0, 0.055],
  );
  // 芝の刈り跡
  for (let k = 0; k < 6; k += 2) {
    const d0 = 0.049 + k * 0.0098;
    const at = (t: number, d: number): Vec3 => [...pol(t, Math.min(d, fence(t) - 0.0002)), 0.0008];
    for (let i = 0; i < 40; i++) {
      const t0 = A - (2 * A * i) / 40;
      const t1 = A - (2 * A * (i + 1)) / 40;
      m.quad(at(t0, d0), at(t0, d0 + 0.0098), at(t1, d0 + 0.0098), at(t1, d0), mown, 0, [0, 0, -1]);
    }
  }
  // 内野の土と芝、塁、白線
  const arc = Array.from({ length: 25 }, (_, i) => pol(A - (2 * A * i) / 24, 0.0475));
  m.fan([[0, -0.0052], [0.0055, 0], ...arc, [-0.0055, 0]], 0.001, dirt, 0, [0, 0.024]);
  const side = 0.0282;
  const h = side * Math.SQRT1_2;
  const bases: Vec2[] = [
    [0, 0],
    [h, h],
    [0, h * 2],
    [-h, h],
  ];
  m.fan(
    bases.map(([x, y]): Vec2 => [x * 0.8, h + (y - h) * 0.8]),
    0.0013,
    mown,
  );
  m.fan(
    Array.from(
      { length: 14 },
      (_, i): Vec2 => [Math.cos((i / 14) * TAU) * 0.0036, h - 0.001 + Math.sin((i / 14) * TAU) * 0.0036],
    ),
    0.0016,
    dirt,
  );
  for (const [x, y] of bases) {
    const q = 0.0009;
    m.fan(
      [
        [x, y - q],
        [x + q, y],
        [x, y + q],
        [x - q, y],
      ],
      0.0019,
      C.white,
      0.25,
    );
  }
  for (const s of [-1, 1])
    m.strip(
      [
        [s * 0.001, 0.001],
        [s * Math.sin(A) * fence(A), Math.cos(A) * fence(A)],
      ],
      0.0007,
      0.0016,
      C.white,
      0.2,
    );
  m.sweep(
    [...wall].reverse(),
    [
      [0, 0],
      [0, 0.0042],
      [0.0007, 0.0042],
      [0.0007, 0],
    ],
    mix3(C.dark, accent, 0.45),
  );

  // 客席。段を重ねて、ファウルラインの外側をぐるりと囲む
  const seats = [0.08, 0.06, 0.04, 0.02]
    .map((d) => foul(-1, d))
    .concat(
      backstop,
      [0.02, 0.04, 0.06, 0.08].map((d) => foul(1, d)),
    );
  const steps: Vec2[] = [
    [0.001, 0],
    [0.001, 0.0032],
  ];
  for (let i = 0; i < 7; i++) {
    const o = 0.0041 + i * 0.0031;
    const z = 0.0032 + i * 0.0021;
    steps.push([o, z], [o, z + 0.0021]);
  }
  const [topO, topZ] = steps[steps.length - 1];
  steps.push([topO + 0.0012, topZ], [topO + 0.0012, -0.004]);
  const seat = mix3(C.wall2, accent, 0.72);
  m.sweep(seats, steps, (k) => (k >= steps.length - 3 ? C.wall : k % 2 === 1 ? seat : C.wall2));
  /** 客席の前の縁から、外へ o だけずらした線 */
  const outward = (o: number) =>
    seats.map((p, i): Vec2 => {
      const a = seats[Math.max(0, i - 1)];
      const c = seats[Math.min(seats.length - 1, i + 1)];
      const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      return [p[0] + ((c[1] - a[1]) / l) * o, p[1] - ((c[0] - a[0]) / l) * o];
    });
  // 観客 [x, y, z, 向き, 光を借りる点]。動きは scenes/ballpark.ts
  const pick = rng(5);
  const crowd: number[] = [];
  for (let i = 0; i < 6; i++) {
    const z = 0.0032 + (i + 1) * 0.0021;
    for (const [x, y, a] of isle.along(outward(0.0041 + i * 0.0031 + 0.0017), 0.0034, 0.002 + pick() * 0.001))
      if (pick() < 0.6) crowd.push(x, y, z, a + Math.PI / 2, m.probe([x, y, z + 0.0012]));
  }
  // 外壁の開口。中の明かりが漏れる
  isle.along(outward(topO + 0.00135), 0.0062, 0.003).forEach(([x, y, a], i) => {
    const u: Vec2 = [Math.cos(a) * 0.0018, Math.sin(a) * 0.0018];
    const n: Vec2 = [Math.sin(a), -Math.cos(a)];
    const on = r() > 0.12;
    for (const [z0, z1, e] of [
      [0.0022, 0.0078, 0.8],
      [0.0112, 0.0138, 0.55],
    ]) {
      const p = (s: number, z: number): Vec3 => [x + u[0] * s, y + u[1] * s, z];
      m.quad(p(-1, z0), p(1, z0), p(1, z1), p(-1, z1), on ? WARM : C.dark, on ? e : 0, [x - n[0], y - n[1], z0]);
    }
    const q = m.at([x + n[0] * 0.006, y + n[1] * 0.006, 0.004]);
    if (i < 34) isle.lamp(q[0], q[1], q[2], { I: 0.000022, glow: 0 });
  });
  // 本塁の後ろの屋根。打席が隠れないように、後ろの席だけに掛ける
  const eaves = [0.03, 0.018]
    .map((d) => foul(-1, d))
    .concat(
      backstop,
      [0.018, 0.03].map((d) => foul(1, d)),
    );
  const zr = topZ + 0.0045;
  m.sweep(
    eaves,
    [
      [0.0172, zr + 0.0012],
      [0.0258, zr],
      [0.0258, zr - 0.0009],
      [0.0172, zr + 0.0003],
      [0.0172, zr + 0.0012],
    ],
    (k) => (k === 0 ? C.wall : C.wall2),
  );
  eaves.forEach(([x, y], i) => {
    if (i % 2) return;
    const l = Math.hypot(x, y) || 1;
    const d: Vec2 =
      i < 2 ? [-Math.cos(A), -Math.sin(A)] : i > eaves.length - 3 ? [Math.cos(A), -Math.sin(A)] : [x / l, y / l];
    const [px, py] = [x + d[0] * 0.0232, y + d[1] * 0.0232];
    m.box(px - 0.0003, px + 0.0003, py - 0.0003, py + 0.0003, topZ - 0.002, zr, C.steel);
  });

  // スコアボード
  m.push(-0.026, 0.1135, 0, 0.2);
  for (const x of [-0.016, 0, 0.016]) m.box(x - 0.0007, x + 0.0007, 0.0004, 0.0018, -0.004, 0.01, C.dark);
  m.box(-0.021, 0.021, 0, 0.0022, 0.0075, 0.0235, C.dark, { bottom: true });
  const amber = mix3(WARM, accent, 0.35);
  const cell = (x: number, z: number, w: number, d: number, e = 0.95, col = amber) =>
    m.quad([x, -0.0002, z], [x + w, -0.0002, z], [x + w, -0.0002, z + d], [x, -0.0002, z + d], col, e, [0, 1, z]);
  for (let row = 0; row < 2; row++) {
    const z = 0.0106 + row * 0.0046;
    cell(-0.0192, z, 0.0062, 0.0021, 0.55, C.white);
    for (let i = 0; i < 9; i++) cell(-0.0112 + i * 0.0024, z, 0.0013, 0.0024, r() > 0.2 ? 0.95 : 0.25);
    for (let i = 0; i < 2; i++) cell(0.0126 + i * 0.0034, z, 0.0019, 0.0024, 0.95, C.white);
  }
  cell(-0.0192, 0.0202, 0.0384, 0.0007, 0.55);
  const board = m.at([0, -0.002, 0.015]);
  m.pop();
  isle.lamp(board[0], board[1], board[2], { I: 0.00005, size: 0.03, glow: 0.22 });

  // 照明塔。外野に 4 本、内野に 2 本。灯りは芝を向く
  for (const [t, d, top] of [
    [-0.86, 0.108, 0.05],
    [-0.36, 0.121, 0.052],
    [0.36, 0.121, 0.052],
    [0.86, 0.108, 0.05],
    [-1.72, 0.066, 0.05],
    [1.72, 0.066, 0.05],
  ]) {
    const [x, y] = pol(t, d);
    m.push(x, y, 0, Math.atan2(0.045 - y, -x));
    m.cyl(0, 0, -0.004, top, 0.0011, 0.0006, 6, C.steel, { cap: false });
    // 灯りの面。島の中を向いて、少し下を向く
    const f = (u: number, v: number, o: number): Vec3 => [0.0012 + o + v * 0.25, u, top + v];
    const plate = (u: number, v: number, w: number, k: number, o: number, col: Vec3, e: number, ref: Vec3) =>
      m.quad(f(u - w, v - k, o), f(u + w, v - k, o), f(u + w, v + k, o), f(u - w, v + k, o), col, e, ref);
    plate(0, 0, 0.0078, 0.0045, 0, C.dark, 0, [-1, 0, top]);
    plate(0, 0, 0.0078, 0.0045, -0.0004, C.steel, 0, [1, 0, top]);
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 3; j++)
        plate(-0.0062 + i * 0.0031, -0.003 + j * 0.003, 0.0011, 0.0011, 0.0002, COOL, 1, [-1, 0, top]);
    const w = m.at([0.004, 0, top]);
    m.pop();
    isle.lamp(w[0], w[1], w[2], { I: 0.0021, size: 0.034, glow: 0.75, cool: true, n: aim(w, m.at([0, 0.05, 0])) });
  }
  m.pop();
  Object.assign(isle.marks, { field: [...field], base: [h], crowd, accent });

  // 町と道、港
  const road = isle.road(
    [
      [-0.005, -0.098],
      [0.05, -0.108],
      [0.105, -0.07],
      [0.15, -0.036],
      [0.175, 0.01],
      [0.15, 0.06],
    ],
    0.007,
  );
  isle.road(
    [
      [0.105, -0.07],
      [0.12, -0.108],
    ],
    0.005,
  );
  isle.street(road);
  isle.posts(road);
  const q = isle.shore(0.105, -0.07, -1.15);
  isle.pier(q[0], q[1], -1.15, 0.042);
  isle.boat(q[0] + 0.034, q[1] - 0.016, 0.4);
  isle.boat(q[0] - 0.012, q[1] - 0.034, 2.6, 0.8);
  isle.boat(-0.12, -0.2, 0.25, 1.05);
  isle.forest(420, (x, y, z) => 0.18 + 0.8 * sstep(-0.1, 0.35, noise(x * 16, y * 16, 91)) * sstep(0.095, 0.05, z), {
    pine: 0.35,
  });
  return isle;
}
