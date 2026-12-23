import { C, COOL, WARM, hex } from "../colors";
import { Island } from "../kit";
import { type Vec2, type Vec3, mix3, noise, sstep } from "../math";
import { addPlane } from "../plane";

/** 空港（Triply）。滑走路と、駐機場に並んだ 3 機、管制塔 */
export function airport(accent: Vec3, res: number) {
  const T = 0.12; // 滑走路の向き
  const isle = new Island(
    {
      seed: 47,
      blobs: [
        [-0.13, 0.0, 0.12, 0.92],
        [0.0, 0.01, 0.155, 1.0],
        [0.13, 0.0, 0.125, 0.9],
        [0.03, 0.13, 0.1, 0.5],
      ],
      hills: [
        [0.1, 0.175, 0.085, 0.045, -0.15, 0.072],
        [-0.07, 0.165, 0.07, 0.04, 0.2, 0.05],
        [-0.21, 0.07, 0.035, 0.045, 0.3, 0.03],
      ],
      sites: [
        [-0.015, 0.05, 0.135, 0.044, T, 0.0098, 0.5],
        [0.0, -0.045, 0.215, 0.026, T, 0.0098, 0.22],
        [0.0, 0.0, 0.15, 0.05, T, 0.0098, 0.25],
      ],
    },
    [0.075, 0.062, 0.108],
    [0.075, 0.062, 0.071],
    res,
  );
  const { m, glass, r, paint } = isle;
  const Z = 0.0098;
  const c = Math.cos(T);
  const s = Math.sin(T);
  /** 滑走路に沿った座標（u = 滑走路の向き、v = 奥）を、島の座標にする */
  const at = (u: number, v: number): Vec2 => [u * c - v * s, u * s + v * c];
  const rect = (u: number, v: number, w: number, d: number, col: Vec3, a = 1) =>
    paint.rect(...at(u, v), w, d, T, col, { a });
  isle.keep(
    ...[-0.18, -0.12, -0.06, 0, 0.06, 0.12, 0.18].flatMap((u): Vec3[] => [
      [...at(u, -0.045), 0.036],
      [...at(u * 0.8, 0.02), 0.04],
    ]),
  );

  // 舗装：滑走路、誘導路、駐機場
  const V = -0.045;
  const len = 0.392;
  rect(0, V, len, 0.0245, C.asphalt);
  rect(0, V + 0.034, 0.3, 0.0085, C.asphalt);
  for (const u of [-0.145, -0.05, 0.06, 0.145]) rect(u, V + 0.02, 0.0085, 0.032, C.asphalt);
  rect(-0.025, 0.021, 0.2, 0.043, mix3(C.asphalt, C.stone, 0.45));
  rect(0.105, 0.03, 0.055, 0.03, mix3(C.asphalt, C.stone, 0.45));
  // 離着陸する飛行機と車は scenes/airport.ts。機体の形だけをここで作る
  for (const [i, tail] of [mix3(hex("#1f8f82"), accent, 0.5), hex("#c0692e")].entries())
    isle.model(`jet${i}`, 1, (m) => {
      addPlane(m, tail);
      m.box(0.3, 0.32, -0.01, 0.01, -0.09, -0.04, C.dark);
      for (const e of [-1, 1]) m.box(-0.06, -0.03, e * 0.07 - 0.012, e * 0.07 + 0.012, -0.09, -0.03, C.dark);
    });
  isle.marks.strip = [T, V, Z, len];
  // 滑走路の白線
  const line = (u: number, v: number, w: number, d: number, col: Vec3 = C.white) => {
    const p = [at(u - w / 2, v - d / 2), at(u + w / 2, v - d / 2), at(u + w / 2, v + d / 2), at(u - w / 2, v + d / 2)];
    m.fan(p, Z + 0.0003, col, 0.12, null, 1);
  };
  for (let u = -0.142; u < 0.15; u += 0.0155) line(u, V, 0.0082, 0.00075);
  for (const e of [-1, 1]) {
    for (let i = 0; i < 8; i++)
      line(e * (len / 2 - 0.0115), V + (i < 4 ? -1 : 1) * (0.0024 + (i % 4) * 0.0025), 0.0125, 0.0012);
    for (const v of [-0.0055, 0.0055]) line(e * (len / 2 - 0.041), V + v, 0.012, 0.0026);
    line(0, V + e * 0.0114, len - 0.006, 0.0005);
  }
  // 誘導路の黄色い線
  const yellow = hex("#d9b04a");
  line(0, V + 0.034, 0.294, 0.0005, yellow);
  for (const u of [-0.145, -0.05, 0.06, 0.145]) {
    const p = [
      at(u - 0.00025, V + 0.008),
      at(u + 0.00025, V + 0.008),
      at(u + 0.00025, V + 0.034),
      at(u - 0.00025, V + 0.034),
    ];
    m.fan(p, Z + 0.0003, yellow, 0.12, null, 1);
  }
  // 灯り：滑走路の縁、端、誘導路、沖に並ぶ進入灯
  const light = (
    u: number,
    v: number,
    col: Vec3,
    o: { I?: number; size?: number; glow?: number; z?: number; blink?: number } = {},
  ) => {
    const [x, y] = at(u, v);
    isle.lamp(x, y, o.z ?? Z + 0.0009, {
      I: o.I ?? 0.0000045,
      size: o.size ?? 0.0046,
      glow: o.glow ?? 0.9,
      color: col,
      blink: o.blink ?? 0,
    });
  };
  for (let i = 0; i <= 26; i++)
    for (const e of [-1, 1]) light(-len / 2 + (len * i) / 26, V + e * 0.0133, [1, 0.88, 0.62]);
  for (let i = 0; i < 7; i++) {
    light(-len / 2 - 0.001, V - 0.0105 + i * 0.0035, [0.25, 1, 0.45], { size: 0.005 });
    light(len / 2 + 0.001, V - 0.0105 + i * 0.0035, [1, 0.2, 0.14], { size: 0.005 });
  }
  for (let i = 0; i <= 20; i++)
    for (const e of [-1, 1])
      light(-0.148 + i * 0.0148, V + 0.034 + e * 0.0054, [0.24, 0.42, 1], { size: 0.0036, I: 0 });
  for (let i = 1; i <= 7; i++) {
    const u = -len / 2 - i * 0.0135;
    const [x, y] = at(u, V);
    m.push(x, y, 0, T);
    m.box(-0.0004, 0.0004, -0.0042, 0.0042, 0.0062, 0.0068, C.steel, { bottom: true });
    for (const v of [-0.0032, 0.0032]) m.box(-0.0003, 0.0003, v - 0.0003, v + 0.0003, -0.003, 0.0064, C.steel);
    m.pop();
    for (const v of [-0.0032, 0, 0.0032]) light(u, V + v, [1, 0.93, 0.8], { z: 0.0074, I: 0.000006, size: 0.0052 });
  }

  // 旅客ターミナル。ガラスの箱に、反った屋根を載せる
  const roofCol = mix3(C.white, accent, 0.3);
  const [tx, ty] = at(-0.03, 0.062);
  isle.keep([tx - 0.035, ty, 0.03], [tx + 0.035, ty, 0.03]);
  for (const mesh of [m, glass]) mesh.push(tx, ty, Z, T);
  const L = 0.066;
  const D = 0.0115;
  m.box(-L, L, -D + 0.0006, D, -0.004, 0.0085, C.wall2, { seg: 20, segY: 3, segZ: 2 });
  isle.windows([-L, -D + 0.0004], [L, -D + 0.0004], 0.0009, 0.0046, 34, 1, { lit: 1, w: 0.86, h: 0.9, e: 0.8 });
  isle.windows([-L, -D + 0.0004], [L, -D + 0.0004], 0.0048, 0.0082, 34, 1, { lit: 0.94, w: 0.86, h: 0.9, e: 0.95 });
  isle.windows([L, -D], [L, D], 0.0012, 0.0076, 4, 2, { lit: 0.9, w: 0.7 });
  isle.windows([-L, D], [-L, -D], 0.0012, 0.0076, 4, 2, { lit: 0.9, w: 0.7 });
  isle.windows([L, D], [-L, D], 0.0012, 0.0076, 22, 2, { lit: 0.7, w: 0.6 });
  const curve: Vec2[] = Array.from({ length: 9 }, (_, i) => {
    const v = -D - 0.0055 + (i / 8) * (2 * D + 0.0085);
    return [v, 0.0094 + 0.0052 * Math.sin((i / 8) * Math.PI * 0.82 + 0.25)];
  });
  for (let i = 0; i < 8; i++) {
    const [a, b] = [curve[i], curve[i + 1]];
    m.quad(
      [-L - 0.003, a[0], a[1]],
      [L + 0.003, a[0], a[1]],
      [L + 0.003, b[0], b[1]],
      [-L - 0.003, b[0], b[1]],
      roofCol,
      0,
      [0, 0, -0.1],
      20,
      1,
    );
    for (const e of [-1, 1])
      m.quad(
        [e * (L + 0.003), a[0], a[1]],
        [e * (L + 0.003), b[0], b[1]],
        [e * (L + 0.003), b[0], b[1] - 0.0009],
        [e * (L + 0.003), a[0], a[1] - 0.0009],
        roofCol,
        0,
        [0, 0, 0],
      );
  }
  m.quad(
    [-L - 0.003, curve[0][0], curve[0][1]],
    [L + 0.003, curve[0][0], curve[0][1]],
    [L + 0.003, curve[0][0], curve[0][1] - 0.0011],
    [-L - 0.003, curve[0][0], curve[0][1] - 0.0011],
    roofCol,
    0,
    [0, 0, 0.01],
    20,
    1,
  );
  for (let i = 0; i < 7; i++) {
    const p = m.at([-L + 0.006 + i * 0.02, -D - 0.006, 0.0052]);
    isle.lamp(p[0], p[1], p[2], { I: 0.00007, glow: 0 });
  }

  // 搭乗橋と、機首を向けて並ぶ飛行機
  const tails = [mix3(hex("#1f8f82"), accent, 0.5), hex("#b9b3a6"), hex("#a8452a")];
  [-0.044, 0.0, 0.044].forEach((u, i) => {
    m.box(u + 0.0052, u + 0.0072, -D - 0.0125, -D + 0.001, 0.0042, 0.0063, C.wall, { bottom: true, segY: 3 });
    m.box(u + 0.0032, u + 0.0072, -D - 0.0148, -D - 0.0118, 0.004, 0.0066, C.wall, { bottom: true });
    m.box(u + 0.0058, u + 0.0066, -D - 0.011, -D - 0.0102, -0.001, 0.0042, C.steel);
    m.push(u, -D - 0.0335, 0.0044, Math.PI / 2, 0.048);
    addPlane(m, tails[i]);
    m.box(0.3, 0.32, -0.01, 0.01, -0.09, -0.04, C.dark);
    for (const e of [-1, 1]) m.box(-0.06, -0.03, e * 0.07 - 0.012, e * 0.07 + 0.012, -0.09, -0.03, C.dark);
    m.pop();
    // 荷物の車
    for (let k = 0; k < 3; k++) {
      const [x, y] = [u - 0.0125 + k * 0.0032, -D - 0.02 - i * 0.002];
      m.box(x - 0.0011, x + 0.0011, y - 0.0007, y + 0.0007, 0, 0.0014, k ? C.steel : yellow);
    }
  });
  for (const mesh of [m, glass]) mesh.pop();
  // 駐機場を照らす灯り
  for (const u of [-0.105, -0.03, 0.045]) {
    const [x, y] = at(u - 0.0, 0.0455);
    m.cyl(x, y, Z - 0.001, Z + 0.026, 0.0005, 0.0003, 5, C.steel, { cap: false });
    m.push(x, y, Z + 0.026, T);
    m.box(-0.003, 0.003, -0.0007, 0.0004, -0.0006, 0.0008, COOL, { e: 1, top: C.steel, topE: 0, bottom: true });
    m.pop();
    const [ax, ay] = at(u, 0.012);
    const d: Vec3 = [ax - x, ay - y, -0.026];
    const l = Math.hypot(...d);
    isle.lamp(x, y, Z + 0.0265, { I: 0.0006, size: 0.018, glow: 0.6, cool: true, n: [d[0] / l, d[1] / l, d[2] / l] });
  }

  // 管制塔
  const [px, py] = [0.075, 0.062];
  isle.keep([px, py, 0.016]);
  m.push(px, py, isle.h(px, py), T);
  m.box(-0.0095, 0.0095, -0.008, 0.008, -0.003, 0.0062, C.wall2, { seg: 3, segY: 2 });
  isle.windows([-0.0095, -0.008], [0.0095, -0.008], 0.0015, 0.0048, 6, 1, { lit: 0.8, w: 0.6 });
  m.cyl(0, 0, 0.0062, 0.043, 0.0042, 0.0033, 14, C.wall, { cap: false });
  m.cyl(0, 0, 0.0425, 0.0458, 0.0036, 0.0072, 14, C.wall2, { cap: false });
  m.cyl(0, 0, 0.0458, 0.0505, 0.0066, 0.0076, 14, WARM, { e: 0.75, cap: false, smooth: false });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    m.bar(
      [Math.cos(a) * 0.00675, Math.sin(a) * 0.00675, 0.0457],
      [Math.cos(a) * 0.0078, Math.sin(a) * 0.0078, 0.0506],
      0.0004,
      C.dark,
    );
  }
  m.cyl(0, 0, 0.0505, 0.0522, 0.0086, 0.0078, 14, roofCol);
  m.cyl(0, 0, 0.0522, 0.0605, 0.0004, 0.0002, 4, C.steel, { cap: false });
  m.pop();
  const zt = isle.h(px, py);
  isle.marks.radar = [px, py, zt + 0.0545];
  isle.lamp(px, py, zt + 0.048, { I: 0.00009, size: 0.02, glow: 0.5 });
  isle.lamp(px, py, zt + 0.0612, { I: 0, size: 0.0105, glow: 1.1, color: [1, 0.2, 0.14], blink: 2.4 });

  // 格納庫。かまぼこ形の屋根
  const [hx, hy] = at(0.122, 0.052);
  isle.keep([hx, hy, 0.022]);
  m.push(hx, hy, Z, T);
  const R = 0.0135;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI;
    const b = ((i + 1) / 12) * Math.PI;
    const p = (t: number, y: number, k = 1): Vec3 => [Math.cos(t) * R * k, y, Math.sin(t) * R * 0.92 * k];
    m.quad(p(a, -0.013), p(b, -0.013), p(b, 0.013), p(a, 0.013), C.wall2, 0, [0, 0, 0], 1, 4);
    m.tri([0, 0.013, 0], p(a, 0.013), p(b, 0.013), C.wall2, 0, [0, 0, 0.004]);
    m.tri([0, 0.004, 0], p(a, 0.004, 0.97), p(b, 0.004, 0.97), mix3(C.wall2, WARM, 0.5), 0.35, [0, 0.1, 0.004]);
    m.quad(p(a, -0.013, 0.97), p(b, -0.013, 0.97), p(b, -0.013), p(a, -0.013), roofCol, 0, [0, 0.1, 0.006]);
  }
  m.push(0, -0.002, 0.0044, -Math.PI / 2, 0.021);
  addPlane(m, tails[0]);
  m.pop();
  const hl = m.at([0, -0.008, 0.009]);
  m.pop();
  isle.lamp(hl[0], hl[1], hl[2], { I: 0.00016, size: 0.014, glow: 0.4 });
  // 燃料のタンク
  for (let i = 0; i < 3; i++) {
    const [x, y] = at(0.158, 0.032 + i * 0.0125);
    const z = isle.h(x, y);
    m.cyl(x, y, z - 0.003, z + 0.0062, 0.0052, 0.0052, 16, C.wall);
    m.cyl(x, y, z + 0.0062, z + 0.0078, 0.0052, 0.0008, 16, C.wall2, { cap: false });
    isle.keep([x, y, 0.007]);
  }

  // 町へ続く道
  const road = isle.road([at(-0.03, 0.082), at(-0.09, 0.086), [-0.15, 0.06], [-0.185, 0.02], [-0.175, -0.01]], 0.0062);
  isle.road([at(-0.03, 0.082), at(0.04, 0.09), [0.1, 0.098]], 0.0052);
  isle.trace("road", road, 0.0002);
  isle.street(road, { skip: 0.18, step: 0.0165 });
  isle.posts(road, 0.02);
  for (let i = 0; i < 26; i++) {
    const [x, y] = at(-0.078 + (i % 13) * 0.0052, 0.0905 + Math.floor(i / 13) * 0.0052);
    if (r() < 0.25) continue;
    const z = isle.h(x, y);
    m.push(x, y, z, T);
    m.box(
      -0.0008,
      0.0008,
      -0.0016,
      0.0016,
      0,
      0.001,
      [C.steel, C.white, C.dark, mix3(C.steel, accent, 0.6)][Math.floor(r() * 4)],
    );
    m.pop();
  }
  paint.rect(...at(-0.047, 0.093), 0.072, 0.0125, T, C.asphalt, { a: 0.9 });
  isle.keep([...at(-0.065, 0.093), 0.02], [...at(-0.03, 0.093), 0.02]);
  isle.boat(0.13, -0.15, 0.3, 1.0);
  isle.boat(-0.1, -0.14, 2.9, 0.9);
  isle.forest(330, (x, y, z) => 0.15 + 0.85 * sstep(-0.1, 0.3, noise(x * 15, y * 15, 29)) * sstep(0.095, 0.05, z), {
    pine: 0.4,
  });
  return isle;
}
