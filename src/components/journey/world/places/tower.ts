import type { PlaceData } from ".";
import { C, hex } from "../colors";
import { Island } from "../kit";
import { type Vec2, type Vec3, mix3, noise, sstep } from "../math";

/** 5 つのビル（スキル）。階の数が、分野ごとのスキルの数。data.values がその数、data.labels が分野の名前 */
export function tower(accent: Vec3, res: number, data: PlaceData) {
  const spots: Vec2[] = [
    [-0.086, 0.03],
    [-0.04, 0.006],
    [0.004, 0.036],
    [0.044, 0.004],
    [0.088, 0.028],
  ];
  const floors = data.values ?? [];
  const FLOOR = 0.0086;
  const Z = 0.0112;
  const first = Z + (floors[0] ?? 0) * FLOOR;
  const isle = new Island(
    {
      seed: 61,
      blobs: [
        [0.0, 0.0, 0.18, 1.15],
        [-0.13, 0.04, 0.105, 0.75],
        [0.13, 0.03, 0.11, 0.78],
        [0.02, 0.15, 0.09, 0.4],
      ],
      hills: [
        [0.15, 0.155, 0.065, 0.042, -0.3, 0.056],
        [-0.02, 0.19, 0.07, 0.036, 0.1, 0.045],
        [-0.19, 0.12, 0.045, 0.045, 0.3, 0.036],
      ],
      sites: [[0.0, 0.004, 0.142, 0.082, 0, Z, 0.4]],
    },
    [spots[0][0], spots[0][1], first + 0.03],
    [spots[0][0], spots[0][1], first + 0.027],
    res,
  );
  const { m, r, paint } = isle;
  const concrete = mix3(C.wall, C.stone, 0.3);
  const W = 0.0145;
  const D = 0.0125;

  // 舗装した街の地面と、街路
  paint.ellipse(0, 0.002, 0.152, 0.092, 0, mix3(C.stone, C.asphalt, 0.45), { a: 0.92, wobble: 0.012, freq: 22 });
  const streets: [Vec2, Vec2, number][] = [
    [[-0.13, -0.018], [0.132, -0.018], 0.0075],
    [[-0.125, 0.056], [0.128, 0.056], 0.0062],
    [[-0.11, -0.054], [0.112, -0.054], 0.0062],
    [[-0.063, -0.075], [-0.063, 0.075], 0.0055],
    [[-0.018, -0.075], [-0.018, 0.075], 0.0055],
    [[0.024, -0.075], [0.024, 0.075], 0.0055],
    [[0.066, -0.075], [0.066, 0.075], 0.0055],
    [[-0.112, -0.05], [-0.112, 0.062], 0.0055],
    [[0.112, -0.05], [0.112, 0.062], 0.0055],
  ];
  for (const [a, b, w] of streets) isle.road([a, b], w, C.asphalt);
  for (const [a, b, w] of streets) {
    // 走っている車の灯り。片側は白、片側は赤
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const u: Vec2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    for (let d = r() * 0.01; d < l; d += 0.012 + r() * 0.022) {
      const side = r() > 0.5 ? 1 : -1;
      const x = a[0] + u[0] * d + u[1] * side * w * 0.24;
      const y = a[1] + u[1] * d - u[0] * side * w * 0.24;
      const z = isle.h(x, y);
      if (z < 0.006) continue;
      m.push(x, y, z, Math.atan2(u[1] * side, u[0] * side));
      m.box(-0.0016, 0.0016, -0.0008, 0.0008, 0.0002, 0.0013, [C.white, C.steel, C.dark][Math.floor(r() * 3)]);
      const [f, k] = [m.at([0.0019, 0, 0.0008]), m.at([-0.0019, 0, 0.0008])];
      m.pop();
      isle.lamp(f[0], f[1], f[2], { I: 0.000008, size: 0.0036, glow: 0.8, color: [1, 0.92, 0.76] });
      isle.lamp(k[0], k[1], k[2], { I: 0, size: 0.003, glow: 0.7, color: [1, 0.2, 0.12] });
    }
  }
  for (const y of [-0.018, 0.056, -0.054]) {
    for (let x = -0.105; x < 0.11; x += 0.021)
      isle.post(x, y + 0.0058, 0.0068, { I: 0.000026, glow: 0.7, size: 0.0055 });
  }

  // 5 つのビル。帯のような窓が 1 階ずつ重なる
  floors.forEach((n, i) => {
    const spot = spots[i % spots.length];
    const [x, y] = spot;
    const H = n * FLOOR;
    const k = [1, 1.08, 1.02, 1.04, 0.98][i % 5];
    const [w, d] = [W * k, D * k];
    const skin = [
      concrete,
      mix3(C.wall2, C.white, 0.35),
      mix3(C.stone, hex("#8f7b63"), 0.4),
      C.wall2,
      mix3(C.wall, C.white, 0.4),
    ][i % 5];
    isle.keep([x, y, 0.021]);
    m.push(x, y, Z);
    m.box(-w * 1.18, w * 1.18, -d * 1.2, d * 1.2, -0.004, 0.0006, C.path, { seg: 3, segY: 3 });
    for (let f = 0; f < n; f++) {
      const z = 0.0006 + f * FLOOR;
      m.box(-w, w, -d, d, z, z + FLOOR * 0.34, skin, { seg: 4, segY: 3 });
      m.box(-w * 0.95, w * 0.95, -d * 0.95, d * 0.95, z + FLOOR * 0.34, z + FLOOR, C.dark, { seg: 1, segY: 1 });
      const [z0, z1] = [z + FLOOR * 0.36, z + FLOOR * 0.98];
      const o = { lit: 0.9, w: 0.86, h: 0.94, e: 0.85 };
      const corners: Vec2[] = [
        [-w * 0.95, -d * 0.95],
        [w * 0.95, -d * 0.95],
        [w * 0.95, d * 0.95],
        [-w * 0.95, d * 0.95],
      ];
      corners.forEach((c, j) => isle.windows(c, corners[(j + 1) % 4], z0, z1, j % 2 ? 6 : 7, 1, o));
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          m.box(a * w - 0.0009, a * w + 0.0009, b * d - 0.0009, b * d + 0.0009, z, z + FLOOR, skin);
    }
    const top = 0.0006 + H;
    m.box(-w, w, -d, d, top, top + 0.0022, skin, { seg: 3, segY: 3 });
    // 屋上は、ビルごとに違うものを載せる
    if (i % 5 === 0) {
      m.box(-0.006, 0.006, -0.005, 0.005, top, top + 0.0055, C.wall2);
      m.cyl(0, 0, top + 0.005, top + 0.024, 0.0006, 0.0002, 5, C.steel, { cap: false });
      const p = m.at([0, 0, top + 0.0245]);
      isle.lamp(p[0], p[1], p[2], { I: 0, size: 0.011, color: [1, 0.2, 0.14], blink: 2.6 });
    } else if (i % 5 === 1) {
      m.cyl(0, 0, top + 0.0022, top + 0.003, 0.0085, 0.0085, 20, C.asphalt);
      m.box(-0.0034, -0.0024, -0.0038, 0.0038, top + 0.003, top + 0.0032, C.white, { e: 0.2 });
      m.box(0.0024, 0.0034, -0.0038, 0.0038, top + 0.003, top + 0.0032, C.white, { e: 0.2 });
      m.box(-0.0024, 0.0024, -0.0005, 0.0005, top + 0.003, top + 0.0032, C.white, { e: 0.2 });
    } else if (i % 5 === 2) {
      m.cyl(-0.004, 0.002, top + 0.002, top + 0.0085, 0.0038, 0.0038, 14, mix3(C.wall2, accent, 0.3));
      m.cyl(-0.004, 0.002, top + 0.0085, top + 0.0105, 0.0042, 0, 14, C.roof);
    } else if (i % 5 === 3) {
      for (let q = 0; q < 4; q++)
        m.quad(
          [-0.011 + q * 0.0056, -0.006, top + 0.0024],
          [-0.0066 + q * 0.0056, -0.006, top + 0.0024],
          [-0.0066 + q * 0.0056, 0.006, top + 0.0062],
          [-0.011 + q * 0.0056, 0.006, top + 0.0062],
          hex("#3d4a5c"),
          0,
          [0, 0, 0],
        );
    } else {
      for (const [a, b] of [
        [-0.006, -0.004],
        [0.005, 0.003],
        [-0.004, 0.005],
      ])
        m.blob(a, b, top + 0.0042, 0.0026, 0.0026, 0.0022, 7, 5, C.leaf);
    }
    for (const [dx, dy] of [
      [-w - 0.004, 0],
      [w + 0.004, 0],
      [0, -d - 0.004],
      [0, d + 0.004],
    ]) {
      for (let z = 0.006; z < H; z += 0.034) isle.lamp(x + dx, y + dy, Z + z, { I: 0.00005, glow: 0 });
    }
    m.pop();
    // 名前と数。となりどうしが重ならないように、高さをずらす
    const name = data.labels?.[i];
    const top0 = Z + H + (i % 5 === 0 ? 0.034 : 0.004);
    if (name)
      isle.labels.push({
        text: `${name} ${n}`,
        p: [x, y, top0 + [0.012, 0.01, 0.054, 0.01, 0.036][i % 5]],
        foot: [x, y, top0],
      });
  });

  // 街の低い建物
  for (let i = 0; i < 4200; i++) {
    const x = (r() * 2 - 1) * 0.135;
    const y = -0.072 + r() * 0.146;
    const [w, d] = [0.0034 + r() * 0.0042, 0.0032 + r() * 0.0034];
    const h = 0.005 + r() * r() * 0.013;
    if (
      Math.hypot(x / 0.145, (y - 0.002) / 0.082) > 1 ||
      isle.h(x, y) < 0.008 ||
      !isle.clear(x, y, Math.max(w, d) + 0.0002)
    )
      continue;
    const wall = [C.wall, C.wall2, concrete, C.stone][Math.floor(r() * 4)];
    m.push(x, y, isle.h(x, y));
    m.box(-w, w, -d, d, -0.003, h, wall, { top: mix3(wall, C.roof, 0.6), segZ: 2 });
    m.box(-w * 0.4, w * 0.1, -d * 0.3, d * 0.3, h, h + 0.0012, C.roof2);
    const [cols, rows] = [Math.max(2, Math.round(w / 0.0017)), Math.max(1, Math.round(h / 0.0042))];
    isle.windows([-w, -d], [w, -d], 0.0006, h - 0.0004, cols, rows, { lit: 0.55, w: 0.5, h: 0.5 });
    isle.windows([w, -d], [w, d], 0.0006, h - 0.0004, cols, rows, { lit: 0.5, w: 0.5, h: 0.5 });
    isle.windows([-w, d], [-w, -d], 0.0006, h - 0.0004, cols, rows, { lit: 0.5, w: 0.5, h: 0.5 });
    m.pop();
    isle.keep([x, y, Math.max(w, d) + 0.0001]);
  }
  // 岸へ下りる道
  const road = isle.road(
    [
      [0.024, -0.072],
      [0.03, -0.1],
      [0.07, -0.125],
    ],
    0.006,
    C.asphalt,
  );
  isle.posts(road, 0.02);
  const q = isle.shore(0.03, -0.1, -1.3);
  isle.pier(q[0], q[1], -1.3, 0.036, 0.0075);
  isle.boat(q[0] + 0.03, q[1] - 0.018, 0.4, 1.05);
  isle.boat(q[0] - 0.016, q[1] - 0.026, 2.9, 0.8);
  isle.boat(-0.12, -0.18, 0.3, 1.0);
  isle.forest(300, (x, y, z) => 0.15 + 0.85 * sstep(-0.1, 0.3, noise(x * 15, y * 15, 83)) * sstep(0.09, 0.05, z), {
    pine: 0.4,
  });
  return isle;
}
