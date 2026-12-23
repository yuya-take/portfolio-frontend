import type { PlaceData } from ".";
import { C, WARM } from "../colors";
import { Island, rounded } from "../kit";
import { type Vec2, type Vec3, lerp, mix3, noise, sstep } from "../math";

/**
 * 灯籠の池（Latent）。桟橋から流した灯籠が、時間がたつほど遠くへ行き、暗く青くなる。
 * data.values は、新しいものから順に並べた温度（0〜1）
 */
export function pond(accent: Vec3, res: number, data: PlaceData) {
  const isle = new Island(
    {
      seed: 37,
      blobs: [
        [0.0, 0.0, 0.175, 1.15],
        [-0.13, 0.05, 0.1, 0.7],
        [0.13, 0.05, 0.1, 0.72],
        [0.02, 0.14, 0.1, 0.5],
      ],
      hills: [
        [-0.09, 0.165, 0.075, 0.042, 0.25, 0.07],
        [0.11, 0.17, 0.07, 0.042, -0.25, 0.058],
        [-0.19, 0.06, 0.04, 0.05, 0.2, 0.034],
      ],
      sites: [
        [0.0, -0.002, 0.118, 0.088, 0.05, 0.0085, 0.4],
        [-0.03, -0.014, 0.06, 0.044, 0.25, -0.014, 0.3, 1],
        [0.034, 0.018, 0.056, 0.044, 0.1, -0.014, 0.3, 1],
      ],
    },
    [-0.03, -0.004, 0.068],
    [-0.03, -0.004, 0.012],
    res,
  );
  const { m, r } = isle;
  isle.keep([-0.03, -0.014, 0.075], [0.034, 0.018, 0.072]);

  // 流れていく道すじ。手前の桟橋から、奥の岸へ。遠くへ行くほど散らばる
  const heats = data.values ?? [];
  const stream: Vec2[] = [
    [-0.07, -0.04],
    [-0.05, -0.036],
    [-0.024, -0.03],
    [0.004, -0.018],
    [0.026, -0.002],
    [0.05, 0.004],
    [0.068, 0.018],
    [0.056, 0.036],
    [0.024, 0.036],
    [-0.012, 0.026],
  ];
  const at = (t: number): Vec2 => {
    const k = Math.min(t * (stream.length - 1), stream.length - 1.001);
    const i = Math.floor(k);
    return [lerp(stream[i][0], stream[i + 1][0], k - i), lerp(stream[i][1], stream[i + 1][1], k - i)];
  };
  const cold: Vec3 = [0.42, 0.56, 0.78];
  // 灯籠は流れていくので、並ぶ場所と温度だけを渡して scenes/pond.ts で描く。ここでは、まわりを照らす光だけを焼き付ける
  const w = 0.0027;
  const h = 0.0072;
  isle.model("lantern", 60, (m) => {
    m.box(-w * 1.35, w * 1.35, -w * 1.35, w * 1.35, 0.0002, 0.0011, C.wood);
    for (const a of [-1, 1]) {
      for (const b of [-1, 1])
        m.box(a * w - 0.00022, a * w + 0.00022, b * w - 0.00022, b * w + 0.00022, 0.001, h + 0.0005, C.dark);
      m.box(-w, w, a * w - 0.00022, a * w + 0.00022, h, h + 0.0005, C.dark);
      m.box(a * w - 0.00022, a * w + 0.00022, -w, w, h, h + 0.0005, C.dark);
    }
    m.box(-w * 0.9, w * 0.9, -w * 0.9, w * 0.9, h - 0.0002, h + 0.0001, C.roof2);
  });
  isle.marks.lantern = [w * 2, h];
  const put: Vec2[] = [];
  heats.forEach((heat, i) => {
    const t = i / Math.max(heats.length - 1, 1);
    const [px, py] = at(t);
    let spot: Vec2 = [px, py];
    for (let k = 0; k < 24; k++) {
      const wide = 0.006 + 0.022 * t;
      spot = [px + (r() * 2 - 1) * wide, py + (r() * 2 - 1) * wide * 0.7];
      if (isle.h(...spot) < -0.004 && put.every((q) => Math.hypot(q[0] - spot[0], q[1] - spot[1]) > 0.0085)) break;
    }
    put.push(spot);
    const [x, y] = spot;
    isle.lamp(x, y, h * 0.7, { I: 0.00009 * heat, color: mix3(cold, WARM, sstep(0.15, 0.6, heat)), dim: true });
  });
  isle.marks.stream = put.flatMap(([x, y], i) => [x, y, heats[i]]);

  // 灯籠を流す桟橋
  const dock = isle.shore(-0.11, -0.05, 0.35, 0.002);
  isle.pier(dock[0] - 0.006, dock[1] - 0.002, 0.35, 0.034, 0.008);
  isle.marks.dock = [dock[0] - 0.006, dock[1] - 0.002, 0.0045, 0.35, 0.034];
  isle.deck(
    "plank",
    [0, 1].map(
      (t): Vec3 => [dock[0] - 0.006 + Math.cos(0.35) * 0.034 * t, dock[1] - 0.002 + Math.sin(0.35) * 0.034 * t, 0.0045],
    ),
  );
  // 冷めた灯籠のあいだを回る小舟と、その道
  isle.model("skiff", 48, (m) => {
    const rim: Vec2[] = [
      [-0.0086, -0.0018],
      [-0.002, -0.0025],
      [0.005, -0.002],
      [0.0098, 0],
      [0.005, 0.002],
      [-0.002, 0.0025],
      [-0.0086, 0.0018],
    ];
    rim.forEach((p, i) => {
      const q = rim[(i + 1) % rim.length];
      const low = ([x, y]: Vec2): Vec3 => [x * 0.86, y * 0.62, -0.0006];
      m.quad(low(p), low(q), [...q, 0.0021], [...p, 0.0021], C.wood, 0, [0, 0, 0.0006]);
    });
    m.fan(
      rim.map(([x, y]): Vec2 => [x * 0.94, y * 0.9]),
      0.0012,
      C.dark,
      0,
      null,
      1,
    );
    for (const x of [-0.0045, 0.0015]) m.box(x - 0.0005, x + 0.0005, -0.0021, 0.0021, 0.0014, 0.0019, C.wood);
  });
  isle.marks.row = rounded([
    [-0.016, 0.016],
    [0.004, 0.026],
    [0.026, 0.04],
    [0.05, 0.036],
    [0.066, 0.02],
    [0.052, 0.008],
    [0.028, 0.014],
    [0.006, 0.01],
    [-0.016, 0.004],
    [-0.024, 0.01],
    [-0.016, 0.016],
  ]).flatMap(([x, y]) => [x, y, 0]);

  // 池に張り出した四阿
  m.push(0.066, 0.058, 0, -0.75);
  const post = 0.0125;
  m.box(-0.017, 0.017, -0.017, 0.017, 0.0085, 0.0098, C.wood, { bottom: true, seg: 3, segY: 3 });
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      m.box(
        a * 0.0145 - 0.0008,
        a * 0.0145 + 0.0008,
        b * 0.0145 - 0.0008,
        b * 0.0145 + 0.0008,
        -0.012,
        0.0098 + post,
        mix3(C.wood, accent, 0.45),
      );
    }
    m.bar([a * 0.0145, -0.0145, 0.0138], [a * 0.0145, 0.0145, 0.0138], 0.0008, mix3(C.wood, accent, 0.45));
  }
  m.box(-0.0165, 0.0165, -0.0165, 0.0165, 0.0098 + post, 0.0108 + post, C.wood, { bottom: true });
  m.hip(-0.0165, 0.0165, -0.0165, 0.0165, 0.0108 + post, 0.0105, 0.0035, C.roof);
  m.blob(0, 0, 0.0205, 0.0016, 0.0016, 0.002, 8, 6, WARM, null, 1);
  const inside = m.at([0, 0, 0.0195]);
  m.pop();
  isle.lamp(inside[0], inside[1], inside[2], { I: 0.00016, size: 0.016, glow: 0.6 });
  isle.keep([0.066, 0.058, 0.024]);

  // 池をめぐる道と、石灯籠
  const ring = isle.road(
    Array.from({ length: 15 }, (_, i): Vec2 => {
      const a = -2.75 + (i / 14) * 5.1;
      return [0.002 + Math.cos(a) * 0.122, -0.002 + Math.sin(a) * 0.093];
    }),
    0.0052,
  );
  for (const [x, y, a] of isle.along(ring, 0.031, 0.012)) {
    const px = x + Math.sin(a) * -0.0052;
    const py = y + Math.cos(a) * 0.0052;
    const z = isle.h(px, py);
    if (z < 0.004) continue;
    m.push(px, py, z, a);
    m.box(-0.0013, 0.0013, -0.0013, 0.0013, -0.002, 0.0008, C.stone);
    m.cyl(0, 0, 0.0008, 0.0046, 0.0006, 0.0006, 6, C.stone, { cap: false });
    m.box(-0.0014, 0.0014, -0.0014, 0.0014, 0.0046, 0.0068, WARM, { e: 0.85, top: C.stone, topE: 0 });
    m.cyl(0, 0, 0.0068, 0.0086, 0.0026, 0, 6, C.stone);
    m.pop();
    isle.lamp(px, py, z + 0.0058, { I: 0.000028, size: 0.008, glow: 0.6 });
  }

  // 里の家
  const lane = isle.road(
    [
      [-0.12, 0.03],
      [-0.142, -0.006],
      [-0.138, -0.056],
      [-0.1, -0.1],
      [-0.03, -0.12],
    ],
    0.0055,
  );
  isle.street(lane, { skip: 0.3, step: 0.019 });
  isle.posts(lane, 0.03);
  const q = isle.shore(-0.03, -0.12, -1.45);
  isle.road([[-0.03, -0.12], q], 0.0045);
  isle.pier(q[0], q[1], -1.45, 0.032);
  isle.boat(q[0] + 0.018, q[1] - 0.022, 1.7, 0.85);
  isle.boat(0.12, -0.185, 0.3, 1.0);
  isle.forest(430, (x, y, z) => 0.2 + 0.8 * sstep(-0.12, 0.3, noise(x * 15, y * 15, 61)) * sstep(0.095, 0.05, z), {
    pine: 0.55,
  });
  return isle;
}
