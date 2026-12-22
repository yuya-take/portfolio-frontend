import type { PlaceData } from ".";
import { C, COOL, WARM, hex } from "../colors";
import { Island, aim } from "../kit";
import { type Vec2, type Vec3, mix3, noise, sstep } from "../math";

/**
 * コンテナの港（yuya-claude-code）。コンテナの数は、配っている pack の数と同じ。
 * 要るものだけを船に積む：3 つは船の上、1 つはクレーンに吊られ、残りは岸に並ぶ。data.values[0] がその数
 */
export function port(accent: Vec3, res: number, data: PlaceData) {
  const isle = new Island(
    {
      seed: 59,
      blobs: [
        [0.0, 0.05, 0.165, 1.1],
        [-0.13, 0.045, 0.11, 0.8],
        [0.13, 0.055, 0.11, 0.8],
        [0.01, 0.16, 0.09, 0.4],
      ],
      hills: [
        [-0.1, 0.185, 0.08, 0.045, 0.2, 0.078],
        [0.13, 0.175, 0.07, 0.042, -0.25, 0.056],
        [0.21, 0.07, 0.035, 0.045, -0.2, 0.03],
      ],
      sites: [
        [0.0, -0.022, 0.155, 0.052, 0, 0.0092, 0.3],
        [0.0, 0.03, 0.12, 0.04, 0, 0.0095, 0.5],
        // 岸壁の前は、船が着けるように掘り下げる
        [0.0, -0.138, 0.172, 0.078, 0, -0.03, 0.16, 1],
      ],
    },
    [0.028, -0.066, 0.108],
    [0.028, -0.09, 0.0425],
    res,
  );
  const { m, r, paint } = isle;
  const Z = 0.0095;
  const count = data.values?.[0] ?? 8;
  const blue = mix3(hex("#2f6fd0"), accent, 0.55);
  const edge = -0.074; // 岸壁の線
  for (let u = -0.14; u <= 0.141; u += 0.035) isle.keep([u, -0.05, 0.036], [u, -0.015, 0.03]);

  // 岸壁。前はまっすぐ落とす
  m.box(-0.152, 0.152, edge, 0.0, -0.02, Z + 0.0002, mix3(C.stone, C.wall2, 0.3), {
    seg: 40,
    segY: 10,
    segZ: 2,
    top: mix3(C.asphalt, C.stone, 0.45),
  });
  paint.rect(0, 0.012, 0.3, 0.03, 0, mix3(C.asphalt, C.stone, 0.45), { a: 0.95, wobble: 0.001 });
  for (let i = 0; i < 26; i++) {
    const x = -0.145 + i * 0.0116;
    m.box(x - 0.0012, x + 0.0012, edge - 0.0013, edge, 0.0005, Z - 0.0012, C.dark);
  }
  m.strip(
    [
      [-0.15, edge + 0.0022],
      [0.15, edge + 0.0022],
    ],
    0.0008,
    Z + 0.0005,
    hex("#d9b04a"),
    0.1,
  );
  for (const y of [edge + 0.0065, edge + 0.0295])
    m.strip(
      [
        [-0.15, y],
        [0.15, y],
      ],
      0.0006,
      Z + 0.0005,
      C.steel,
    );

  /** コンテナ。波板の筋と、とびら */
  const box = (x: number, y: number, z: number, rot: number, col: Vec3) => {
    const [l, w, h] = [0.0165, 0.0062, 0.0128];
    m.push(x, y, z, rot);
    m.box(-l, l, -w, w, 0.0002, h, col, { seg: 4, segY: 2, segZ: 2, bottom: true, top: mix3(col, C.white, 0.12) });
    const rib = mix3(col, C.dark, 0.35);
    for (let i = 0; i < 13; i++) {
      const u = -l + 0.002 + i * ((2 * l - 0.004) / 12);
      for (const s of [-1, 1]) m.box(u - 0.00035, u + 0.00035, s * w - 0.0002, s * w + 0.0002, 0.0012, h - 0.001, rib);
    }
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        m.box(a * l - 0.0005, a * l + 0.0005, b * w - 0.0005, b * w + 0.0005, 0, h + 0.0003, mix3(col, C.white, 0.3));
    m.pop();
  };
  const tints = [
    blue,
    mix3(blue, C.white, 0.35),
    mix3(blue, C.dark, 0.35),
    C.wall,
    mix3(C.steel, blue, 0.4),
    mix3(blue, hex("#63a7b8"), 0.6),
    C.wall2,
    blue,
  ];

  // 船。船首が右
  const sy = edge - 0.0185;
  m.push(-0.012, sy, 0);
  const half = 0.0135;
  const plan = (k: number): Vec2[] => [
    [-0.088, -half * 0.86 * k],
    [-0.08, -half * k],
    [0.066, -half * k],
    [0.088, -half * 0.55 * k],
    [0.1 + 0.004 * k, 0],
    [0.088, half * 0.55 * k],
    [0.066, half * k],
    [-0.08, half * k],
    [-0.088, half * 0.86 * k],
  ];
  const [low, mid, high] = [plan(0.8), plan(0.94), plan(1)];
  const hull = mix3(C.dark, blue, 0.25);
  low.forEach((_, i) => {
    const j = (i + 1) % low.length;
    m.quad(
      [...low[i], -0.004],
      [...low[j], -0.004],
      [...mid[j], 0.0022],
      [...mid[i], 0.0022],
      hex("#8a3a2a"),
      0,
      [0, 0, 0],
    );
    m.quad(
      [...mid[i], 0.0022],
      [...mid[j], 0.0022],
      [...high[j], 0.0118],
      [...high[i], 0.0118],
      hull,
      0,
      [0, 0, 0.006],
      i === 1 || i === 6 ? 14 : 1,
      1,
    );
    m.quad(
      [...high[i], 0.0118],
      [...high[j], 0.0118],
      [...high[j], 0.0132],
      [...high[i], 0.0132],
      C.white,
      0,
      [0, 0, 0.012],
    );
  });
  m.fan(high, 0.0122, mix3(C.asphalt, C.roof2, 0.4), 0, [0, 0], 4);
  // 船橋
  m.box(-0.082, -0.07, -0.0105, 0.0105, 0.0122, 0.029, C.wall, { seg: 2, segY: 4, segZ: 4 });
  m.box(-0.081, -0.069, -0.0128, 0.0128, 0.029, 0.0325, C.wall, { bottom: true });
  isle.windows([-0.069, -0.0128], [-0.069, 0.0128], 0.0295, 0.0321, 12, 1, { lit: 1, w: 0.8, h: 0.75 });
  isle.windows([-0.081, -0.0128], [-0.069, -0.0128], 0.0295, 0.0321, 5, 1, { lit: 1, w: 0.8, h: 0.75 });
  isle.windows([-0.082, -0.0105], [-0.07, -0.0105], 0.014, 0.0285, 4, 4, { lit: 0.6, w: 0.4, h: 0.4 });
  isle.windows([-0.07, -0.0105], [-0.07, 0.0105], 0.014, 0.0285, 6, 4, { lit: 0.6, w: 0.4, h: 0.4 });
  m.box(-0.079, -0.0745, -0.003, 0.003, 0.0325, 0.04, blue, { segZ: 2 });
  m.cyl(-0.0715, 0, 0.0325, 0.0465, 0.0004, 0.0002, 4, C.steel, { cap: false });
  for (const [x, y, z, color] of [
    [-0.0715, 0, 0.0468, [1, 0.95, 0.85]],
    [0.094, 0, 0.0215, [1, 0.95, 0.85]],
    [-0.075, -0.0132, 0.031, [0.2, 1, 0.45]],
  ] as [number, number, number, Vec3][]) {
    const p = m.at([x, y, z]);
    isle.lamp(p[0], p[1], p[2], { I: 0.000012, size: 0.0065, color });
  }
  m.cyl(0.094, 0, 0.012, 0.0212, 0.0003, 0.0002, 4, C.steel, { cap: false });
  for (let u = -0.055; u <= 0.06; u += 0.0385)
    for (const s of [-1, 1])
      m.box(u - 0.0183, u - 0.0177, s * 0.0105 - 0.0003, s * 0.0105 + 0.0003, 0.0122, 0.0185, C.steel);
  m.pop();
  // 船に積んだもの、岸に並んだもの
  const aboard = Math.min(3, Math.max(count - 2, 0));
  const slots: Vec2[] = [
    [-0.045, 0.0122],
    [-0.0065, 0.0122],
    [-0.045, 0.0254],
  ];
  slots.slice(0, aboard).forEach(([x, z], i) => box(x, sy, z, 0, tints[i]));
  const ashore = Math.max(count - aboard - 1, 0);
  for (let i = 0; i < ashore; i++) {
    const row = Math.floor(i / 4);
    box(
      -0.128 + (i % 4) * 0.0385 + row * 0.012,
      -0.03 - row * 0.018,
      Z + 0.0002,
      0,
      tints[(aboard + 1 + i) % tints.length],
    );
  }

  // 岸壁のクレーン
  const crane = (x: number, reach: number) => {
    const t = 0.0011;
    const [y0, y1] = [edge + 0.0065, edge + 0.0295];
    const top = 0.049;
    m.push(x, 0, Z);
    for (const s of [-1, 1]) {
      for (const y of [y0, y1]) {
        m.bar([s * 0.0125, y, 0], [s * 0.0125, y, top], t * 1.5, blue);
        m.box(s * 0.0125 - 0.0022, s * 0.0125 + 0.0022, y - 0.0009, y + 0.0009, 0, 0.0014, C.dark);
      }
      m.bar([s * 0.0125, y0, 0.017], [s * 0.0125, y1, 0.017], t * 1.2, blue);
      m.bar([s * 0.0125, y0, 0.017], [s * 0.0125, y1, 0.0405], t, blue);
      // 海へ張り出す腕
      m.bar([s * 0.0038, y1 + 0.013, top - 0.004], [s * 0.0038, y0 - 0.047, top - 0.004], t * 1.4, blue);
      m.bar([s * 0.0125, y0, top], [s * 0.002, y0 + 0.004, top + 0.0165], t * 1.1, blue);
      m.bar([s * 0.002, y0 + 0.004, top + 0.0165], [s * 0.0038, y0 - 0.044, top - 0.003], 0.0006, C.steel);
      m.bar([s * 0.002, y0 + 0.004, top + 0.0165], [s * 0.0038, y0 - 0.022, top - 0.003], 0.0006, C.steel);
      m.bar([s * 0.002, y0 + 0.004, top + 0.0165], [s * 0.0125, y1, top], 0.0008, blue);
    }
    for (const y of [y0, y1]) {
      m.bar([-0.0125, y, 0.0275], [0.0125, y, 0.0275], t, blue);
      m.bar([-0.0125, y, top], [0.0125, y, top], t * 1.3, blue);
    }
    for (let k = 0; k <= 8; k++)
      m.bar(
        [-0.0038, y1 + 0.013 - k * 0.0103, top - 0.004],
        [0.0038, y1 + 0.013 - k * 0.0103, top - 0.004],
        0.0006,
        blue,
      );
    m.box(-0.0045, 0.0045, y1 + 0.001, y1 + 0.011, top - 0.003, top + 0.0032, C.wall, { bottom: true });
    // 横に動く台車と、吊り具
    m.box(-0.0042, 0.0042, reach - 0.0035, reach + 0.0035, top - 0.0065, top - 0.0045, C.dark, { bottom: true });
    m.box(0.0022, 0.0052, reach + 0.0036, reach + 0.0072, top - 0.0098, top - 0.0058, WARM, { e: 0.7, bottom: true });
    const tip = m.at([0, y0 + 0.004, top + 0.0172]);
    const end = m.at([0, y0 - 0.047, top - 0.0028]);
    const down = m.at([0, y0 - 0.02, top - 0.006]);
    const back = m.at([0, y1 - 0.004, top - 0.006]);
    m.pop();
    isle.lamp(tip[0], tip[1], tip[2], { I: 0, size: 0.0095, color: [1, 0.2, 0.14], blink: 2.8 });
    isle.lamp(end[0], end[1], end[2], { I: 0, size: 0.008, color: [1, 0.2, 0.14], blink: 2.8 });
    isle.lamp(down[0], down[1], down[2], { I: 0.0013, size: 0.013, glow: 0.8, cool: true, n: [0, -0.12, -0.99] });
    isle.lamp(back[0], back[1], back[2], { I: 0.0011, size: 0.013, glow: 0.8, cool: true, n: [0, 0.2, -0.98] });
  };
  crane(-0.075, edge + 0.004);
  crane(0.028, sy + 0.0015);
  // いま積んでいる 1 つ
  if (count > 0) {
    const [hx, hz] = [0.028, 0.0305];
    box(hx, sy + 0.0015, hz, 0, tints[aboard % tints.length]);
    m.box(hx - 0.0165, hx + 0.0165, sy - 0.0048, sy + 0.0078, hz + 0.0131, hz + 0.0142, hex("#d9b04a"), {
      bottom: true,
    });
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        m.bar(
          [hx + a * 0.012, sy + 0.0015 + b * 0.0045, hz + 0.0142],
          [hx + a * 0.0034, sy + 0.0015 + b * 0.0026, Z + 0.0425],
          0.0003,
          C.dark,
        );
  }

  // 倉庫と事務所
  const shed = (x: number, y: number, w: number, d: number, roof: Vec3) => {
    m.push(x, y, Z);
    m.box(-w, w, -d, d, -0.004, 0.0098, C.wall2, { seg: 8, segY: 3, segZ: 2 });
    m.gable(-w, w, -d, d, 0.0098, 0.0048, 0.0012, roof, C.wall2, 8);
    const n = Math.round(w / 0.0062);
    for (let i = 0; i < n; i++) {
      const u = -w + (2 * w * (i + 0.5)) / n;
      const open = i % 3 === 1;
      m.quad(
        [u - 0.0036, -d - 0.0002, 0],
        [u + 0.0036, -d - 0.0002, 0],
        [u + 0.0036, -d - 0.0002, 0.0068],
        [u - 0.0036, -d - 0.0002, 0.0068],
        open ? WARM : C.roof,
        open ? 0.75 : 0,
        [u, 0, 0.003],
      );
      if (open) isle.lamp(x + u, y - d - 0.004, Z + 0.006, { I: 0.00006, size: 0.009, glow: 0.4 });
    }
    m.pop();
    isle.keep([x - w * 0.5, y, w * 0.72], [x + w * 0.5, y, w * 0.72]);
  };
  shed(-0.082, 0.022, 0.036, 0.0115, mix3(C.roof, blue, 0.35));
  shed(0.008, 0.022, 0.03, 0.0115, C.roof2);
  m.push(0.092, 0.012, Z);
  m.box(-0.0135, 0.0135, -0.0095, 0.0095, -0.004, 0.0225, C.wall, { seg: 3, segY: 2, segZ: 5 });
  isle.windows([-0.0135, -0.0095], [0.0135, -0.0095], 0.001, 0.0218, 7, 5, { lit: 0.65, w: 0.66, h: 0.5 });
  isle.windows([0.0135, -0.0095], [0.0135, 0.0095], 0.001, 0.0218, 5, 5, { lit: 0.5, w: 0.66, h: 0.5 });
  isle.windows([-0.0135, 0.0095], [-0.0135, -0.0095], 0.001, 0.0218, 5, 5, { lit: 0.5, w: 0.66, h: 0.5 });
  m.box(-0.0145, 0.0145, -0.0105, 0.0105, 0.0225, 0.0236, C.wall2, { bottom: true });
  m.cyl(0.006, 0.003, 0.0236, 0.034, 0.0003, 0.0002, 4, C.steel, { cap: false });
  m.pop();
  isle.lamp(0.098, 0.015, Z + 0.0345, { I: 0, size: 0.008, color: [1, 0.2, 0.14], blink: 3.4 });
  isle.keep([0.092, 0.012, 0.02]);
  // トラック
  for (const [x, y, rot, load] of [
    [0.086, -0.026, 0.05, 1],
    [0.125, -0.03, 3.1, 0],
    [-0.02, -0.007, 3.14, 0],
  ]) {
    m.push(x, y, Z + 0.0002, rot);
    m.box(-0.0085, 0.0062, -0.0022, 0.0022, 0.0008, 0.0018, C.dark, { bottom: true });
    m.box(0.0066, 0.0098, -0.002, 0.002, 0.0006, 0.005, load ? blue : C.white);
    if (load) m.box(-0.0085, 0.006, -0.0022, 0.0022, 0.0018, 0.0062, C.wall2);
    const [a, b] = [m.at([0.012, 0.0014, 0.0016]), m.at([0.012, -0.0014, 0.0016])];
    const ahead = aim(m.at([0, 0, 0.0016]), m.at([0.02, 0, 0.0006]));
    m.pop();
    for (const p of [a, b]) isle.lamp(p[0], p[1], p[2], { I: 0.00002, size: 0.0055, cool: true, n: ahead });
  }
  // 照明の柱
  for (const [x, y] of [
    [-0.145, -0.008],
    [-0.032, -0.003],
    [0.062, -0.052],
    [0.146, -0.012],
  ]) {
    m.cyl(x, y, Z - 0.001, Z + 0.032, 0.0006, 0.0004, 5, C.steel, { cap: false });
    m.box(x - 0.0036, x + 0.0036, y - 0.0009, y + 0.0009, Z + 0.032, Z + 0.0335, COOL, {
      e: 1,
      top: C.steel,
      topE: 0,
      bottom: true,
    });
    isle.lamp(x, y, Z + 0.0325, {
      I: 0.0017,
      size: 0.022,
      glow: 0.7,
      cool: true,
      n: aim([x, y, 0.032], [x * 0.82, y - 0.022, 0]),
    });
  }

  // 防波堤。先に赤と緑の灯
  for (const s of [-1, 1]) {
    const path: Vec2[] = [
      [s * 0.172, -0.048],
      [s * 0.2, -0.09],
      [s * 0.19, -0.138],
    ];
    const smooth = Array.from({ length: 22 }, (_, i): Vec2 => {
      const t = i / 21;
      const q = (k: 0 | 1) => path[0][k] * (1 - t) ** 2 + 2 * path[1][k] * t * (1 - t) + path[2][k] * t * t;
      return [q(0), q(1)];
    });
    m.sweep(
      smooth,
      [
        [-0.0062, -0.006],
        [-0.0036, 0.004],
        [0.0036, 0.004],
        [0.0062, -0.006],
      ],
      C.stone,
    );
    for (const [x, y] of smooth) {
      for (let i = 0; i < 3; i++) {
        const k = 0.0016 + r() * 0.0014;
        m.blob(
          x + (r() - 0.5) * 0.013,
          y + (r() - 0.5) * 0.006,
          r() * 0.0022,
          k,
          k * 1.1,
          k * 0.9,
          5,
          4,
          mix3(C.rock, C.stone, r()),
        );
      }
    }
    const [ex, ey] = smooth[21];
    const paintOf: Vec3 = s < 0 ? hex("#b8443a") : hex("#4a8a5c");
    m.cyl(ex, ey, 0.003, 0.0165, 0.0022, 0.0016, 12, C.white);
    m.cyl(ex, ey, 0.0075, 0.0118, 0.00206, 0.0019, 12, paintOf, { cap: false });
    m.cyl(ex, ey, 0.0165, 0.0188, 0.0011, 0.0011, 8, s < 0 ? [1, 0.25, 0.18] : [0.3, 1, 0.5], {
      e: 0.9,
      top: paintOf,
      topE: 0,
    });
    isle.lamp(ex, ey, 0.018, { I: 0.00003, size: 0.015, color: s < 0 ? [1, 0.25, 0.18] : [0.3, 1, 0.5], blink: 4 });
  }

  // 町
  const road = isle.road(
    [
      [-0.15, 0.012],
      [-0.16, 0.05],
      [-0.11, 0.075],
      [-0.03, 0.068],
      [0.05, 0.075],
      [0.12, 0.062],
      [0.155, 0.02],
    ],
    0.0062,
  );
  isle.street(road, { skip: 0.12, step: 0.0165 });
  isle.posts(road, 0.022);
  isle.boat(0.1, -0.155, 2.8, 0.9);
  isle.boat(-0.145, -0.115, 0.6, 0.75);
  isle.forest(330, (x, y, z) => 0.15 + 0.85 * sstep(-0.1, 0.3, noise(x * 15, y * 15, 19)) * sstep(0.1, 0.055, z), {
    pine: 0.5,
  });
  return isle;
}
