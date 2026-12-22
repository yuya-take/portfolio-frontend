import { C, hex } from "../colors";
import { Island } from "../kit";
import { type Vec2, type Vec3, mix3, noise, sstep } from "../math";

/** 温室と畑（Dew）。株が並んだガラスの温室と、貯水タンク */
export function greenhouse(accent: Vec3, res: number) {
  const isle = new Island(
    {
      seed: 23,
      blobs: [
        [0.0, -0.01, 0.16, 1.1],
        [0.11, 0.08, 0.11, 0.8],
        [-0.13, 0.03, 0.095, 0.7],
        [0.05, -0.11, 0.08, 0.35],
      ],
      hills: [
        [0.11, 0.135, 0.085, 0.048, -0.35, 0.088],
        [-0.14, 0.09, 0.05, 0.04, 0.5, 0.045],
        [0.0, 0.15, 0.06, 0.04, 0, 0.03],
      ],
      sites: [
        [-0.018, 0.012, 0.075, 0.048, -0.2, 0.013, 0.5],
        [0.072, -0.052, 0.045, 0.032, 0.25, 0.0105, 0.6],
        [-0.1, -0.055, 0.03, 0.022, 0.5, 0.0105, 0.6],
      ],
    },
    [-0.018, 0.012, 0.085],
    [-0.018, 0.012, 0.05],
    res,
  );
  const { m, glass, r } = isle;
  const leafy = mix3(hex("#5f8a5c"), accent, 0.35);
  const plant = (x: number, y: number, z: number, w: number, h: number, seg: number, rows: number, mixK: number) => {
    const jig = Array.from({ length: 40 }, () => 0.7 + 0.6 * r());
    m.blob(x, y, z, w, w * 1.1, h, seg, rows, mix3(leafy, C.leaf2, r() * mixK), (i, j) => jig[(i * 7 + j * 11) % 40]);
  };

  // 温室
  const L = 0.062;
  const D = 0.0275;
  const H = 0.0165;
  const RH = 0.018;
  isle.keep([-0.045, 0.018, 0.045], [0.01, 0.006, 0.045]);
  for (const mesh of [m, glass]) mesh.push(-0.018, 0.012, 0.013, -0.2);
  m.box(-L - 0.002, L + 0.002, -D - 0.002, D + 0.002, -0.006, 0.0016, C.wall, { seg: 12 });
  for (const y of [-0.0175, 0, 0.0175]) {
    m.box(-L + 0.005, L - 0.009, y - 0.0052, y + 0.0052, 0.0016, 0.0052, C.wood, { top: C.soil, seg: 12 });
    for (let x = -L + 0.009; x < L - 0.012; x += 0.0052) {
      const k = 0.7 + r() * 0.75;
      const tall = y === 0 ? 1.5 : 1;
      plant(x, y + (r() - 0.5) * 0.002, 0.0052 + 0.0036 * k * tall, 0.0032 * k, 0.0044 * k * tall, 7, 5, 0.6);
    }
  }
  const t = 0.00075;
  const bay = 12;
  for (let i = 0; i <= bay; i++) {
    const x = -L + (2 * L * i) / bay;
    const w = i % 4 === 0 ? t * 1.5 : t;
    for (const s of [-1, 1]) {
      m.bar([x, s * D, 0.0016], [x, s * D, H], w, C.white);
      m.bar([x, s * D, H], [x, 0, H + RH], w, C.white);
    }
  }
  for (const s of [-1, 1]) {
    for (const [y, z, w] of [
      [D, H, 1.5],
      [D, H * 0.52, 0.8],
      [D * 0.5, H + RH * 0.5, 0.8],
    ]) {
      m.bar([-L, s * y, z], [L, s * y, z], t * w, C.white);
    }
    const x = s * L;
    for (const y of [-0.0165, -0.0055, 0.0055, 0.0165])
      m.bar([x, y, 0.0016], [x, y, H + RH * (1 - Math.abs(y) / D)], t * 0.9, C.white);
    m.bar([x, -D, H], [x, D, H], t, C.white);
  }
  m.bar([-L, 0, H + RH], [L, 0, H + RH], t * 2, C.white);
  // ガラス。中の灯りで明るく見える
  const pane = mix3(hex("#cfe6cf"), accent, 0.25);
  const inside: Vec3 = [0, 0, 0.01];
  for (const s of [-1, 1]) {
    glass.quad([-L, s * D, 0.0016], [L, s * D, 0.0016], [L, s * D, H], [-L, s * D, H], pane, 1, inside, bay, 2);
    glass.quad([-L, s * D, H], [L, s * D, H], [L, 0, H + RH], [-L, 0, H + RH], pane, 0.8, inside, bay, 3);
    glass.quad([s * L, -D, 0.0016], [s * L, D, 0.0016], [s * L, D, H], [s * L, -D, H], pane, 1, inside, 4, 2);
    glass.tri([s * L, -D, H], [s * L, D, H], [s * L, 0, H + RH], pane, 0.9, inside);
  }
  for (let i = 0; i < 6; i++) {
    const p = m.at([-L + 0.012 + i * 0.0196, 0, H + RH * 0.35]);
    isle.lamp(p[0], p[1], p[2], { I: 0.00026, size: 0.016, glow: 0.35 });
  }
  for (const s of [-1, 1]) {
    for (const x of [-0.045, 0, 0.045]) {
      const p = m.at([x, s * (D + 0.006), 0.008]);
      isle.lamp(p[0], p[1], p[2], { I: 0.00011, size: 0.01, glow: 0 });
    }
  }
  for (const mesh of [m, glass]) mesh.pop();

  // 畑。畝を並べる
  const field = (cx: number, cy: number, rot: number, w: number, d: number, rows: number) => {
    m.push(cx, cy, 0.0105, rot);
    for (let i = 0; i < rows; i++) {
      const y = -d + (2 * d * (i + 0.5)) / rows;
      const half = (d / rows) * 0.55;
      m.box(-w, w, y - half, y + half, -0.003, 0.0014, C.soil, { seg: 8 });
      for (let x = -w + 0.003; x < w - 0.002; x += 0.0043) {
        const k = 0.75 + r() * 0.5;
        if (r() > 0.08) plant(x, y, 0.0026, 0.0017 * k, 0.0019 * k, 6, 4, 0.5);
      }
    }
    m.pop();
    isle.keep([cx, cy, Math.max(w, d) * 1.02]);
  };
  field(0.074, -0.05, 0.25, 0.034, 0.024, 7);
  field(-0.1, -0.055, 0.5, 0.021, 0.014, 4);

  // 貯水タンク
  const [tx, ty] = [-0.104, 0.02];
  m.push(tx, ty, isle.h(tx, ty));
  const legs: Vec2[] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  legs.forEach(([a, b], i) => {
    const [c, d] = legs[(i + 1) % 4];
    m.bar([a * 0.0058, b * 0.0058, -0.002], [a * 0.0045, b * 0.0045, 0.02], 0.0009, C.steel);
    for (const z of [0, 0.0095])
      m.bar([a * 0.0055, b * 0.0055, z], [c * 0.005, d * 0.005, z + 0.0095], 0.00045, C.steel);
  });
  m.cyl(0, 0, 0.02, 0.0335, 0.0085, 0.0085, 18, mix3(C.wall, accent, 0.4));
  m.cyl(0, 0, 0.0335, 0.0385, 0.0094, 0, 18, C.roof2);
  m.pop();
  isle.keep([tx, ty, 0.013]);
  isle.lamp(tx, ty, isle.h(tx, ty) + 0.041, { I: 0.00003, size: 0.007 });

  // 道と家、港
  const road = isle.road(
    [
      [-0.055, -0.03],
      [-0.05, -0.062],
      [0.0, -0.085],
      [0.03, -0.125],
      [0.045, -0.155],
    ],
    0.006,
  );
  isle.road(
    [
      [-0.02, -0.03],
      [0.02, -0.05],
      [0.0, -0.085],
    ],
    0.004,
  );
  isle.posts(road, 0.02);
  isle.house(0.1, 0.012, 0.25, { w: 0.02, d: 0.012, h: 0.0085, rh: 0.0065, lit: 1, chimney: true });
  isle.house(0.124, -0.004, 1.2, { w: 0.013, d: 0.009 });
  isle.house(-0.026, -0.1, 0.5, { w: 0.012, lit: 1 });
  isle.house(0.058, -0.112, -0.5, { w: 0.012, lit: 1 });
  isle.house(-0.002, -0.122, 0.2, { w: 0.0105, lit: 0.6 });
  const q = isle.shore(0.03, -0.1, -1.2);
  isle.pier(q[0], q[1], -1.2, 0.04);
  isle.boat(q[0] + 0.036, q[1] - 0.02, 0.35);
  isle.boat(-0.075, -0.19, -0.25, 1.05);
  isle.forest(430, (x, y, z) => 0.15 + 0.85 * sstep(-0.15, 0.3, noise(x * 15, y * 15, 77)) * sstep(0.1, 0.055, z), {
    pine: 0.4,
  });
  return isle;
}
