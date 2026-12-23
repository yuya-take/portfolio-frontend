import { C, COOL, WARM, hex } from "../colors";
import { Island, rounded } from "../kit";
import { TAU, type Vec2, type Vec3, noise, sstep } from "../math";

// 入り江 [x, y, 幅, 奥行き]。岸壁はこの縁に沿う
const BAY = [0, -0.078, 0.112, 0.108] as const;

/**
 * 港町と灯台（出発地とお問い合わせ）。入り江を囲む町の先に、白い灯台が立つ。
 * 灯台は、出身の千葉にある犬吠埼灯台にちなむ
 */
export function home(_accent: Vec3, res: number) {
  const light: Vec2 = [0.158, -0.142];
  const isle = new Island(
    {
      seed: 71,
      blobs: [
        [0.0, 0.13, 0.16, 1.15],
        [-0.16, 0.05, 0.12, 0.95],
        [0.16, 0.06, 0.12, 0.95],
        [-0.17, -0.06, 0.075, 0.75],
        [0.17, -0.05, 0.07, 0.8],
        [0.16, -0.13, 0.042, 0.72],
        [0.0, -0.09, 0.095, -0.75],
      ],
      hills: [
        [-0.085, 0.22, 0.1, 0.05, 0.12, 0.088],
        [0.1, 0.225, 0.085, 0.048, -0.18, 0.07],
        [-0.195, 0.15, 0.06, 0.055, 0.5, 0.052],
        [0.205, 0.15, 0.055, 0.055, -0.5, 0.044],
      ],
      sites: [
        [0.0, 0.058, 0.13, 0.034, 0, 0.0088, 0.6],
        [-0.142, -0.02, 0.03, 0.055, 0.12, 0.0092, 0.7],
        [0.146, -0.02, 0.028, 0.055, -0.1, 0.0092, 0.7],
        [0.0, 0.045, 0.1, 0.03, 0, 0.0086, 0.45],
        [-0.122, -0.038, 0.022, 0.06, 0.08, 0.0088, 0.45],
        [0.122, -0.038, 0.022, 0.06, -0.08, 0.0088, 0.45],
        [...BAY, 0, -0.03, 0.05],
        [light[0], light[1], 0.02, 0.018, 0, 0.0165, 0.55],
      ],
    },
    [0.0, 0.055, 0.075],
    [0.0, 0.055, 0.03],
    res,
  );
  const { m, r } = isle;
  isle.grass = hex("#667057");

  // 入り江に沿った岸壁
  const quay: Vec2[] = Array.from({ length: 33 }, (_, i): Vec2 => {
    const a = Math.PI * (1.045 - (i / 32) * 1.09);
    return [BAY[0] + Math.cos(a) * BAY[2] * 1.025, BAY[1] + Math.sin(a) * BAY[3] * 1.025];
  });
  m.sweep(
    quay,
    [
      [-0.012, 0.0012],
      [-0.0095, 0.0068],
      [0.003, 0.0066],
      [0.003, -0.012],
    ],
    (k) => (k === 1 ? C.path : C.stone),
  );
  /** 岸壁から陸へ d だけ入った線 */
  const inland = (d: number) =>
    quay.map((p, i): Vec2 => {
      const a = quay[Math.max(0, i - 1)];
      const b = quay[Math.min(quay.length - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [p[0] - ((b[1] - a[1]) / l) * d, p[1] + ((b[0] - a[0]) / l) * d];
    });
  isle.keep(...quay.map(([x, y]): Vec3 => [x, y, 0.0075]));

  // 町。岸壁に沿った通りと、その奥の通り、山へ上る道
  const front = isle.road(inland(0.015), 0.0062);
  const second = isle.road(inland(0.043), 0.0052);
  const third = isle.road(inland(0.069).slice(5, -5), 0.005);
  for (const i of [6, 11, 16, 21, 26]) isle.road([inland(0.015)[i], inland(0.043)[i], inland(0.076)[i]], 0.0042);
  isle.street(front, { sides: [1], off: 0.0112, step: 0.0148, skip: 0.06, lit: 0.85 });
  isle.street(second, { off: 0.0105, step: 0.0145, skip: 0.1, lit: 0.75 });
  isle.street(third, { off: 0.0105, step: 0.0155, skip: 0.22, lit: 0.65 });
  isle.posts(front, 0.0165, -0.0048, { I: 0.00004, glow: 1 });
  isle.posts(second, 0.03);
  // 岸壁の通りには路面電車の線路。電車、車、人、船は scenes/home.ts で動かす
  isle.paint.line(front, 0.0022, C.asphalt, 0.55);
  isle.trace("tram", front, 0.0005);
  isle.trace("street", second, 0.0003);
  isle.deck(
    "walk",
    inland(0.0068).map(([x, y]): Vec3 => [x, y, 0.0067]),
  );

  // 駅前の時計塔
  const [cx, cy] = [0.0, 0.055];
  m.push(cx, cy, isle.h(cx, cy));
  m.box(-0.0042, 0.0042, -0.0042, 0.0042, -0.003, 0.0215, C.wall, { segZ: 5 });
  m.box(-0.005, 0.005, -0.005, 0.005, 0.0215, 0.0226, C.wall2, { bottom: true });
  for (let i = 0; i < 4; i++) {
    m.push(0, 0, 0, (i / 4) * TAU);
    const face = Array.from(
      { length: 16 },
      (_, k): Vec3 => [Math.cos((k / 16) * TAU) * 0.0026, -0.0043, 0.0176 + Math.sin((k / 16) * TAU) * 0.0026],
    );
    face.forEach((p, k) => m.tri([0, -0.0043, 0.0176], p, face[(k + 1) % 16], COOL, 0.9, [0, 0, 0.0176]));
    m.pop();
  }
  m.cyl(0, 0, 0.0226, 0.0315, 0.0052, 0, 4, C.roof, { smooth: false });
  m.pop();
  isle.lamp(cx, cy - 0.008, isle.h(cx, cy) + 0.017, { I: 0.00006, size: 0.012, glow: 0.35 });
  isle.keep([cx, cy, 0.009]);
  isle.marks.clock = [cx, cy, isle.h(cx, cy) + 0.0176];

  // 桟橋と船
  for (const [i, len, w] of [
    [10, 0.04, 0.006],
    [16, 0.052, 0.0075],
    [22, 0.04, 0.006],
  ]) {
    const [p, q] = [quay[i], inland(-1)[i]];
    const a = Math.atan2(q[1] - p[1], q[0] - p[0]);
    isle.pier(p[0], p[1], a, len, w);
    for (const [u, v, turn, k] of [
      [0.6, 0.0085, 0.08, 0.72],
      [0.85, -0.0088, 3.1, 0.66],
      [0.3, -0.0085, -0.05, 0.6],
    ]) {
      const x = p[0] + Math.cos(a) * len * u - Math.sin(a) * v;
      const y = p[1] + Math.sin(a) * len * u + Math.cos(a) * v;
      if (isle.h(x, y) < -0.002)
        isle.boat(x, y, a + turn, k, { hull: [C.white, hex("#7d8f96"), hex("#a86a4a")][Math.floor(r() * 3)] });
    }
  }
  isle.boat(-0.072, -0.082, 0.5, 0.95);
  isle.boat(-0.142, -0.175, 0.2, 1.1);
  const loop = (points: Vec2[]) => rounded([...points, points[0]]).flatMap(([x, y]) => [x, y, 0]);
  isle.marks.sail0 = loop([
    [0.03, -0.062],
    [0.062, -0.082],
    [0.066, -0.13],
    [0.012, -0.186],
    [-0.05, -0.168],
    [-0.046, -0.118],
    [-0.03, -0.09],
  ]);
  isle.marks.sail1 = loop([
    [0.215, -0.23],
    [0.12, -0.262],
    [0.02, -0.282],
    [-0.1, -0.27],
    [-0.165, -0.245],
    [-0.1, -0.228],
    [0.02, -0.226],
    [0.12, -0.212],
  ]);

  // 灯台
  const [lx, ly] = light;
  const lz = isle.h(lx, ly);
  m.push(lx, ly, lz);
  m.cyl(0, 0, -0.004, 0.0018, 0.0085, 0.0085, 20, C.stone);
  m.cyl(0, 0, 0.0018, 0.042, 0.0056, 0.0036, 20, C.white, { cap: false });
  for (let i = 0; i < 4; i++) {
    const z = 0.008 + i * 0.0085;
    m.quad(
      [-0.0006, -0.0058 + i * 0.0004, z],
      [0.0006, -0.0058 + i * 0.0004, z],
      [0.0006, -0.0058 + i * 0.0004, z + 0.002],
      [-0.0006, -0.0058 + i * 0.0004, z + 0.002],
      WARM,
      0.85,
      [0, 0, z],
    );
  }
  m.cyl(0, 0, 0.042, 0.0432, 0.0058, 0.0058, 20, C.wall2);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    m.bar(
      [Math.cos(a) * 0.0054, Math.sin(a) * 0.0054, 0.0432],
      [Math.cos(a) * 0.0054, Math.sin(a) * 0.0054, 0.0452],
      0.0002,
      C.dark,
    );
  }
  m.cyl(0, 0, 0.0432, 0.0488, 0.0027, 0.0027, 14, COOL, { e: 1, cap: false });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    m.bar(
      [Math.cos(a) * 0.0029, Math.sin(a) * 0.0029, 0.0432],
      [Math.cos(a) * 0.0029, Math.sin(a) * 0.0029, 0.0488],
      0.00035,
      C.dark,
    );
  }
  m.cyl(0, 0, 0.0488, 0.0525, 0.0037, 0.0004, 14, C.roof);
  // 灯台守の家
  m.box(0.0085, 0.0205, -0.0045, 0.0035, -0.004, 0.0052, C.wall, { segZ: 2 });
  m.gable(0.0085, 0.0205, -0.0045, 0.0035, 0.0052, 0.0036, 0.0008, C.roof, C.wall);
  isle.windows([0.0085, -0.0045], [0.0205, -0.0045], 0.0018, 0.0042, 3, 1, { lit: 1, w: 0.4, h: 0.9 });
  m.pop();
  isle.beacon = [lx, ly, lz + 0.046];
  isle.lamp(lx, ly, lz + 0.046, { I: 0.00028, size: 0.05, glow: 0.9, color: [1, 0.86, 0.6] });
  isle.lamp(lx + 0.0145, ly - 0.008, lz + 0.0035, { I: 0.00005, size: 0.009, glow: 0.35 });
  isle.keep([lx, ly, 0.02], [lx + 0.0145, ly, 0.012]);
  const cape = isle.road([[lx - 0.004, ly + 0.012], [0.158, -0.105], [0.15, -0.06], front[front.length - 3]], 0.0045);
  isle.posts(cape, 0.022);

  // 山裾の家
  for (let i = 0; i < 260; i++) {
    const x = (r() * 2 - 1) * 0.24;
    const y = -0.08 + r() * 0.26;
    const z = isle.h(x, y);
    if (z < 0.009 || z > 0.03 || isle.slope(x, y) > 0.5 || r() > 0.3 || !isle.clear(x, y, 0.0075)) continue;
    isle.house(x, y, r() * TAU, {
      w: 0.009 + r() * 0.003,
      d: 0.0075,
      h: 0.0045 + r() * 0.002,
      roof: [C.roof, C.roof2, C.tile][Math.floor(r() * 3)],
      lit: 0.6,
    });
  }
  isle.forest(620, (x, y, z) => 0.2 + 0.8 * sstep(-0.12, 0.3, noise(x * 14, y * 14, 97)) * sstep(0.11, 0.06, z), {
    pine: 0.55,
    reach: 0.31,
  });
  return isle;
}
