import { C, WARM, hex } from "../colors";
import { Island } from "../kit";
import { TAU, type Vec2, type Vec3, mix3, noise, sstep } from "../math";

/** 煙突のある食堂（Insaporire）。石窯とテラス、裏に菜園とぶどう畑 */
export function kitchen(accent: Vec3, res: number) {
  const isle = new Island(
    {
      seed: 41,
      blobs: [
        [0.0, 0.0, 0.165, 1.12],
        [0.12, 0.07, 0.11, 0.75],
        [-0.12, -0.02, 0.105, 0.68],
        [-0.05, 0.14, 0.09, 0.45],
      ],
      hills: [
        [0.14, 0.15, 0.08, 0.05, -0.3, 0.074],
        [-0.07, 0.175, 0.07, 0.04, 0.2, 0.058],
        [-0.2, 0.04, 0.04, 0.05, 0.2, 0.03],
      ],
      sites: [
        [-0.012, 0.018, 0.082, 0.056, -0.12, 0.0145, 0.45],
        [0.092, -0.04, 0.042, 0.03, 0.2, 0.0115, 0.6],
      ],
    },
    [0.012, 0.026, 0.092],
    [0.012, 0.026, 0.049],
    res,
  );
  const { m, r } = isle;
  const plaster = mix3(hex("#d9cdb6"), accent, 0.12);
  const tile = mix3(hex("#8a5a42"), accent, 0.4);
  const stone = C.stone;
  isle.keep([-0.03, 0.02, 0.05], [0.025, 0.012, 0.05], [0.0, -0.02, 0.045]);
  const yard = [-0.012, 0.026, 0.0145, -0.12] as const;
  m.push(...yard);
  isle.paint.rect(-0.012 + 0.002, 0.004, 0.1, 0.038, -0.12, mix3(C.path, C.stone, 0.5), {
    a: 0.9,
    wobble: 0.0012,
    freq: 90,
  });

  // 母屋
  const W = 0.043;
  const D = 0.0155;
  const H = 0.0175;
  m.box(-W, W, -D, D, -0.006, H, plaster, { seg: 14, segY: 5, segZ: 4 });
  m.gable(-W, W, -D, D, H, 0.0115, 0.0022, tile, plaster, 14);
  for (let i = 0; i < 9; i++) {
    const x = -W + 0.0068 + i * ((2 * W - 0.0136) / 8);
    if (i === 4) continue;
    // 縦長の窓。上は丸い
    const w = 0.0021;
    const y = -D - 0.00016;
    const e = 0.75 + 0.25 * r();
    m.quad([x - w, y, 0.0028], [x + w, y, 0.0028], [x + w, y, 0.0088], [x - w, y, 0.0088], WARM, e, [x, 0, 0.005]);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI;
      const b = ((k + 1) / 5) * Math.PI;
      m.tri(
        [x, y, 0.0088],
        [x + Math.cos(a) * w, y, 0.0088 + Math.sin(a) * w],
        [x + Math.cos(b) * w, y, 0.0088 + Math.sin(b) * w],
        WARM,
        e,
        [x, 0, 0.0088],
      );
    }
  }
  isle.windows([-W, -D], [W, -D], 0.0118, 0.0162, 9, 1, { lit: 0.6, w: 0.32, h: 0.75 });
  isle.windows([W, -D], [W, D], 0.003, 0.0095, 3, 1, { lit: 0.8, w: 0.4 });
  isle.windows([W, D], [-W, D], 0.003, 0.0095, 8, 1, { lit: 0.5, w: 0.4 });
  // 入口と、日よけ
  m.quad(
    [-0.0034, -D - 0.0002, 0],
    [0.0034, -D - 0.0002, 0],
    [0.0034, -D - 0.0002, 0.0098],
    [-0.0034, -D - 0.0002, 0.0098],
    WARM,
    0.95,
    [0, 0, 0.005],
  );
  for (let i = 0; i < 12; i++) {
    const x = -0.036 + i * 0.006;
    const col = i % 2 ? C.white : mix3(accent, hex("#a8452a"), 0.4);
    m.quad(
      [x, -D, 0.0112],
      [x + 0.006, -D, 0.0112],
      [x + 0.006, -D - 0.0085, 0.0082],
      [x, -D - 0.0085, 0.0082],
      col,
      0,
      [x, -D, 0],
    );
    m.quad(
      [x, -D - 0.0085, 0.0082],
      [x + 0.006, -D - 0.0085, 0.0082],
      [x + 0.006, -D - 0.0085, 0.0071],
      [x, -D - 0.0085, 0.0071],
      col,
      0,
      [x, 0, 0.0075],
    );
  }
  // 奥へ伸びる棟
  m.box(-W, -W + 0.027, D - 0.001, D + 0.03, -0.006, 0.0145, plaster, { seg: 4, segY: 5, segZ: 3 });
  m.push(-W + 0.0135, D + 0.0145, 0, Math.PI / 2);
  m.gable(-0.0155, 0.0155, -0.0135, 0.0135, 0.0145, 0.0095, 0.002, tile, plaster, 5);
  m.pop();
  isle.windows([-W, D + 0.03], [-W, D], 0.0035, 0.0095, 4, 1, { lit: 0.6, w: 0.35 });
  // 煙突
  const cx = 0.0245;
  m.box(cx - 0.0042, cx + 0.0042, -0.0005, 0.0075, 0.012, 0.0405, stone, { segZ: 5 });
  m.box(cx - 0.0052, cx + 0.0052, -0.0015, 0.0085, 0.0395, 0.0418, C.wall2, { bottom: true });
  for (const s of [-1, 1]) m.cyl(cx + s * 0.0019, 0.0035, 0.0418, 0.0452, 0.0015, 0.0013, 8, tile);
  const top = m.at([cx, 0.0035, 0.0455]);
  isle.smoke.push(top);

  // 石窯
  const oven = [0.057, -0.012, 0, -0.5] as const;
  m.push(...oven);
  m.box(-0.0105, 0.0105, -0.009, 0.009, -0.006, 0.006, stone, { seg: 3, segY: 3 });
  m.blob(0, 0.001, 0.006, 0.0095, 0.0085, 0.0088, 16, 10, mix3(plaster, tile, 0.25));
  m.cyl(0, 0.0065, 0.01, 0.0195, 0.0016, 0.0014, 8, stone);
  m.quad(
    [-0.0036, -0.0091, 0.0064],
    [0.0036, -0.0091, 0.0064],
    [0.0028, -0.0086, 0.0102],
    [-0.0028, -0.0086, 0.0102],
    [1, 0.42, 0.12],
    1,
    [0, 0, 0.007],
  );
  const fire = m.at([0, -0.013, 0.0085]);
  isle.smoke.push(m.at([0, 0.0065, 0.0198]));
  // 窯の横の台。試作の皿を並べる
  m.box(0.0125, 0.0245, -0.0195, -0.0135, 0, 0.0042, C.wood, { top: C.white, seg: 3 });
  m.pop();
  isle.lamp(fire[0], fire[1], fire[2], { I: 0.0001, size: 0.02, glow: 0.8, color: [1, 0.42, 0.14] });

  // テラスの席。座っている人は scenes/kitchen.ts
  const tables: number[] = [];
  const seat = (x: number, y: number) => {
    tables.push(x, y);
    m.cyl(x, y, 0, 0.0034, 0.0004, 0.0004, 5, C.dark, { cap: false });
    m.cyl(x, y, 0.0034, 0.0039, 0.0026, 0.0026, 12, C.white);
    m.blob(x, y, 0.0046, 0.00045, 0.00045, 0.0007, 5, 4, WARM, null, 1);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.5;
      const [px, py] = [x + Math.cos(a) * 0.0042, y + Math.sin(a) * 0.0042];
      m.box(px - 0.0008, px + 0.0008, py - 0.0008, py + 0.0008, 0, 0.0021, C.wood);
    }
    const p = m.at([x, y, 0.005]);
    isle.lamp(p[0], p[1], p[2], { I: 0.000012, size: 0.005, glow: 0.5 });
  };
  for (const y of [-0.0325, -0.0435])
    for (let i = 0; i < 5; i++) seat(-0.036 + i * 0.0165 + (y < -0.04 ? 0.008 : 0), y);
  const poles: Vec2[] = [
    [-0.046, -0.05],
    [-0.008, -0.051],
    [0.034, -0.049],
  ];
  for (const [x, y] of poles) m.cyl(x, y, -0.003, 0.0145, 0.0005, 0.0004, 5, C.dark, { cap: false });
  poles.forEach(([x, y], i) => {
    isle.bulbs([x, y, 0.0143], [x * 0.86, -D - 0.001, 0.0158], 11, 0.0024);
    if (i) isle.bulbs([poles[i - 1][0], poles[i - 1][1], 0.0143], [x, y, 0.0143], 12, 0.003);
  });
  for (const x of [-0.03, 0, 0.03]) {
    const p = m.at([x, -D - 0.006, 0.006]);
    isle.lamp(p[0], p[1], p[2], { I: 0.00011, glow: 0 });
  }
  m.pop();
  Object.assign(isle.marks, {
    yard: [...yard],
    oven: [...oven],
    tables,
    wall: [D],
    accent,
    beds: [0.092, -0.04, 0.0115, 0.2],
  });

  // 菜園。畝ごとに違うものを植える
  m.push(0.092, -0.04, 0.0115, 0.2);
  const kinds: { col: Vec3; h: number; w: number; dot: Vec3 | null }[] = [
    { col: hex("#6f8f4e"), h: 0.0024, w: 0.0021, dot: null },
    { col: hex("#54703f"), h: 0.006, w: 0.0019, dot: hex("#c0452c") },
    { col: hex("#8a9a5a"), h: 0.0018, w: 0.0024, dot: null },
    { col: hex("#5d7a55"), h: 0.0042, w: 0.0018, dot: hex("#d9b04a") },
  ];
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 2; i++) {
      const x0 = -0.031 + i * 0.033;
      const y = -0.0185 + j * 0.0122;
      m.box(x0, x0 + 0.029, y - 0.0036, y + 0.0036, -0.004, 0.0021, C.wood, { top: C.soil, seg: 5 });
      const { col, h, w, dot } = kinds[(j + i * 2) % 4];
      for (let x = x0 + 0.0027; x < x0 + 0.028; x += w * 1.75) {
        const k = 0.8 + r() * 0.4;
        const jig = Array.from({ length: 24 }, () => 0.75 + 0.5 * r());
        m.blob(
          x,
          y,
          0.0021 + (h * k) / 2,
          w * k,
          w * k,
          (h * k) / 1.7,
          6,
          5,
          mix3(col, C.leaf2, r() * 0.3),
          (a, b) => jig[(a * 5 + b * 7) % 24],
        );
        if (dot)
          for (let q = 0; q < 2; q++)
            m.blob(
              x + (r() - 0.5) * w * 1.6,
              y - w * (0.5 + r() * 0.5),
              0.003 + h * k * (0.3 + r() * 0.5),
              0.0006,
              0.0006,
              0.0006,
              5,
              3,
              dot,
            );
      }
    }
  }
  m.pop();
  isle.keep([0.092, -0.04, 0.04]);
  isle.post(0.092, -0.011, 0.0085, { I: 0.00006 });
  isle.post(0.058, -0.045, 0.0085, { I: 0.00006 });

  // ぶどう畑。斜面に沿って並べる
  const [vx, vy] = [-0.112, 0.028];
  for (let j = 0; j < 7; j++) {
    for (let i = 0; i < 12; i++) {
      const u = -0.026 + i * 0.0047;
      const v = -0.024 + j * 0.0082;
      const x = vx + u * Math.cos(0.6) - v * Math.sin(0.6);
      const y = vy + u * Math.sin(0.6) + v * Math.cos(0.6);
      const z = isle.h(x, y);
      if (z < 0.007 || isle.slope(x, y) > 0.7) continue;
      const k = 0.8 + r() * 0.4;
      m.blob(x, y, z + 0.0028, 0.0021 * k, 0.0017 * k, 0.0024 * k, 6, 4, mix3(C.leaf2, hex("#7c6a4a"), r() * 0.35));
    }
  }
  isle.keep([vx, vy, 0.034]);

  // 糸杉の並木道と、港
  const road = isle.road(
    [
      [-0.004, -0.022],
      [-0.012, -0.06],
      [-0.05, -0.088],
      [-0.06, -0.125],
      [-0.052, -0.15],
    ],
    0.0062,
  );
  for (const [x, y, a] of isle.along(road, 0.0125, 0.03)) {
    for (const s of [-1, 1]) {
      const px = x - Math.sin(a) * s * 0.0075;
      const py = y + Math.cos(a) * s * 0.0075;
      if (isle.h(px, py) > 0.006 && isle.clear(px, py, 0.002)) isle.cypress(px, py, 0.9 + r() * 0.25);
    }
  }
  isle.posts(road, 0.025);
  isle.trace("lane", road, 0.0003);
  isle.house(0.05, -0.098, 0.5, { roof: tile, lit: 1 });
  isle.house(0.026, -0.112, 0.2, { roof: tile, lit: 0.6 });
  isle.house(-0.118, -0.062, -0.5, { roof: tile, lit: 1 });
  isle.house(0.1, 0.03, -0.4, { roof: tile, w: 0.015, d: 0.01, lit: 0.8 });
  isle.road(
    [
      [0.026, -0.098],
      [-0.01, -0.095],
      [-0.05, -0.088],
    ],
    0.0042,
  );
  const q = isle.shore(-0.052, -0.13, -1.5);
  isle.pier(q[0], q[1], -1.5, 0.036);
  isle.boat(q[0] + 0.02, q[1] - 0.024, 1.5, 0.95);
  isle.boat(0.13, -0.16, 0.6, 1.0);
  isle.forest(330, (x, y, z) => 0.12 + 0.8 * sstep(-0.05, 0.35, noise(x * 15, y * 15, 43)) * sstep(0.1, 0.055, z), {
    pine: 0.2,
  });
  for (let i = 0; i < 26; i++) {
    const x = (r() * 2 - 1) * 0.2;
    const y = (r() * 2 - 1) * 0.16;
    if (isle.h(x, y) > 0.009 && isle.h(x, y) < 0.04 && isle.slope(x, y) < 0.6 && isle.clear(x, y, 0.004))
      isle.cypress(x, y, 0.8 + r() * 0.4);
  }
  return isle;
}
