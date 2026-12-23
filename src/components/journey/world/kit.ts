import { C, WARM } from "./colors";
import { Paint } from "./ground";
import { S, type Shape, heightOf } from "./land";
import { type Vec2, type Vec3, clamp, lerp, mix3, norm, rng, sub, toSegment } from "./math";
import { Mesh, type MeshData } from "./mesh";

// 島に置くものの部品：木、家、船、外灯、桟橋、窓。
// 島の 1 つひとつは places/ にあり、ここの部品を並べて作る。

/** 空きを調べる升目の、1 辺の数 */
const ROOM = 288;

export type Lamp = {
  p: Vec3;
  /** 地面や壁を照らす強さ */
  I: number;
  /** 灯りそのものの、にじみの大きさと明るさ */
  size: number;
  glow: number;
  /** 投光器のような白い灯り */
  cool: boolean;
  /** 投光器の向き */
  n: Vec3 | null;
  /** 点滅の周期（秒）。0 なら点いたまま */
  blink: number;
  color: Vec3 | null;
  /** まわりを照らすだけで、にじみと水面の筋は描かない（灯りが動くので、scenes/ の側で描く） */
  dim: boolean;
};

/** 上に重ねる文字。p は文字の足もと、foot はそこから下ろす線の先 */
export type Label = { text: string; p: Vec3; foot: Vec3 };

type HouseOptions = {
  w?: number;
  d?: number;
  h?: number;
  rh?: number;
  wall?: Vec3;
  roof?: Vec3;
  /** 窓の明かりがついている割合 */
  lit?: number;
  chimney?: boolean;
  z?: number;
};

export class Island {
  /** 地形の起伏と、置いたもの */
  readonly h: (x: number, y: number) => number;
  m = new Mesh();
  readonly glass = new Mesh();
  readonly paint: Paint;
  readonly lamps: Lamp[] = [];
  readonly labels: Label[] = [];
  /** 煙突の煙が出るところ */
  readonly smoke: Vec3[] = [];
  /** 灯台の光が出るところ */
  beacon: Vec3 | null = null;
  /** 動くもの（scenes/）に渡す、位置や高さの控え */
  readonly marks: Record<string, number[]> = {};
  /** 動くものの形。1 の大きさに収めて作り、置くときに縮める */
  readonly models: Record<string, MeshData> = {};
  /** 草の色 */
  grass: Vec3 = C.grass;
  readonly r: () => number;
  /** 空いているところを調べるための升目。いちばん近い道や建物の縁までの距離を持つ */
  private readonly room = new Float32Array(ROOM * ROOM).fill(1);

  /**
   * @param shape 島の形
   * @param pin 引き出し線の先の印。文字の欄からここまで線を引く
   * @param foot 印から下ろした線の足もと（目印の建物）
   * @param res 地面の色を持つ細かさ
   */
  constructor(
    readonly shape: Shape,
    readonly pin: Vec3,
    readonly foot: Vec3,
    res: number,
  ) {
    this.h = heightOf(shape);
    this.paint = new Paint(res);
    this.r = rng(shape.seed * 7919 + 13);
  }

  lamp(x: number, y: number, z: number, o: Partial<Omit<Lamp, "p">> = {}) {
    this.lamps.push({
      p: [x, y, z],
      I: 0.00006,
      size: 0.006,
      glow: 1,
      cool: false,
      n: null,
      blink: 0,
      color: null,
      dim: false,
      ...o,
    });
  }
  /**
   * 動くものの形を作る。k は、1 の大きさに収めるための倍率（置くときに 1 / k にする）。
   * draw のあいだは this.m が新しい Mesh に替わるので、windows などの部品をそのまま使える
   */
  model(name: string, k: number, draw: (m: Mesh) => void) {
    if (this.models[name]) return;
    const kept = this.m;
    this.m = new Mesh();
    this.m.push(0, 0, 0, 0, k);
    draw(this.m);
    this.models[name] = this.m.data();
    this.m = kept;
  }
  /** 道や線を、高さをつけて控える。scenes/ で、その上を動かす */
  trace(name: string, pts: Vec2[], lift = 0) {
    this.marks[name] = pts.flatMap(([x, y]) => [x, y, Math.max(this.h(x, y), 0) + lift]);
  }
  /**
   * 桟橋や岸壁のような、置いたものの上の線を控える。下の地面は陰になっているので、そこを通るものが借りる光を、
   * 線の上の点でも受けておく（番号は、名前に Light を付けた控えに入る）
   */
  deck(name: string, pts: Vec3[]) {
    this.marks[name] = pts.flat();
    this.marks[`${name}Light`] = [pts.map(([x, y, z]) => this.m.probe([x, y, z + 0.0012]))[0]];
  }

  /* ---------- 場所を探す ---------- */
  /** a から b までの、幅 r の範囲を使ったことにする */
  private occupy(a: Vec2, b: Vec2, r: number) {
    const cell = (2 * S) / ROOM;
    const pad = r + 0.024;
    const at = (v: number) => clamp(Math.floor((v + S) / cell), 0, ROOM - 1);
    for (let j = at(Math.min(a[1], b[1]) - pad); j <= at(Math.max(a[1], b[1]) + pad); j++) {
      for (let i = at(Math.min(a[0], b[0]) - pad); i <= at(Math.max(a[0], b[0]) + pad); i++) {
        const d = toSegment((i + 0.5) * cell - S, (j + 0.5) * cell - S, a, b) - r;
        const k = j * ROOM + i;
        if (d < this.room[k]) this.room[k] = d;
      }
    }
  }
  /** 木や家を置かない場所 [x, y, 半径] を決める */
  keep(...spots: Vec3[]) {
    for (const [x, y, r] of spots) this.occupy([x, y], [x, y], r);
  }
  /** (x, y) に、半径 r のものを置けるか */
  clear(x: number, y: number, r = 0.008) {
    const at = (v: number) => clamp(Math.floor(((v + S) / (2 * S)) * ROOM), 0, ROOM - 1);
    return this.room[at(y) * ROOM + at(x)] > r;
  }
  /** (x, y) から向き a へ進み、海に出る手前の点 */
  shore(x: number, y: number, a: number, level = 0.0035): Vec2 {
    let px = x;
    let py = y;
    while (this.h(px, py) > level && Math.hypot(px, py) < S - 0.02) {
      px += Math.cos(a) * 0.001;
      py += Math.sin(a) * 0.001;
    }
    return [px, py];
  }
  slope(x: number, y: number) {
    const e = 0.004;
    return Math.hypot(this.h(x + e, y) - this.h(x - e, y), this.h(x, y + e) - this.h(x, y - e)) / (2 * e);
  }

  /* ---------- 道 ---------- */
  /** 角を丸めた道を引く */
  road(points: Vec2[], w = 0.006, col: Vec3 = C.path) {
    const p = rounded(points);
    for (let i = 0; i < p.length - 1; i++) this.occupy(p[i], p[i + 1], w / 2);
    this.paint.line(p, w, col, 0.85);
    return p;
  }
  /** 道に沿って等間隔に点を取る [x, y, 向き] */
  along(pts: Vec2[], step: number, from = 0): Vec3[] {
    const out: Vec3[] = [];
    let left = from;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      const len = Math.hypot(bx - ax, by - ay);
      while (left < len) {
        const t = left / len;
        out.push([lerp(ax, bx, t), lerp(ay, by, t), Math.atan2(by - ay, bx - ax)]);
        left += step;
      }
      left -= len;
    }
    return out;
  }
  /** 道の両側に家を並べる。f(x, y) が false の所には建てない */
  street(
    pts: Vec2[],
    o: { step?: number; off?: number; skip?: number; lit?: number; k?: number; sides?: number[] } = {},
  ) {
    const { step = 0.0165, off = 0.0115, skip = 0.12, lit = 0.7, k = 1, sides = [-1, 1] } = o;
    const { r } = this;
    for (const [x, y, a] of this.along(pts, step, step * 0.4)) {
      for (const s of sides) {
        const hx = x - Math.sin(a) * s * off;
        const hy = y + Math.cos(a) * s * off;
        const w = (0.0095 + r() * 0.004) * k;
        const d = (0.0075 + r() * 0.002) * k;
        const h = (0.0048 + r() * 0.0035) * k;
        const roof = [C.roof, C.roof2, C.tile][Math.floor(r() * 3)];
        const turn = (r() - 0.5) * 0.25;
        if (r() < skip || this.h(hx, hy) < 0.0062 || this.slope(hx, hy) > 0.55 || !this.clear(hx, hy, 0.0045 * k))
          continue;
        this.house(hx, hy, a + turn, { w, d, h, roof, lit });
      }
    }
  }
  /** 道に沿って外灯を立てる */
  posts(pts: Vec2[], step = 0.021, off = 0.0045, o: Partial<Omit<Lamp, "p">> = {}) {
    for (const [x, y, a] of this.along(pts, step, step * 0.55)) {
      const px = x - Math.sin(a) * off;
      const py = y + Math.cos(a) * off;
      if (this.h(px, py) > 0.003) this.post(px, py, 0.0072, o);
    }
  }

  /* ---------- 木 ---------- */
  pine(x: number, y: number, k = 1) {
    const { m, r } = this;
    const z = this.h(x, y) - 0.0006;
    const h = 0.0105 * k * (0.8 + 0.5 * r());
    const w = h * 0.3;
    const col = mix3(C.pine, C.leaf, r() * 0.5);
    m.cyl(x, y, z, z + h * 0.2, h * 0.04, h * 0.04, 4, C.dark, { cap: false });
    for (let i = 0; i < 3; i++) {
      const t = i / 3;
      m.cyl(x, y, z + h * (0.14 + t * 0.62), z + h * (0.52 + t * 0.52), w * (1 - t * 0.55), 0, 7, col, { cap: false });
    }
  }
  tree(x: number, y: number, k = 1, tint: Vec3 | null = null) {
    const { m, r } = this;
    const z = this.h(x, y) - 0.0006;
    const h = 0.0075 * k * (0.8 + 0.5 * r());
    const leaf = mix3(C.leaf, C.leaf2, r());
    const col = tint ? mix3(leaf, tint, 0.5) : leaf;
    m.cyl(x, y, z, z + h * 0.45, h * 0.06, h * 0.05, 4, C.dark, { cap: false });
    const jig = Array.from({ length: 64 }, () => 0.86 + 0.28 * r());
    m.blob(x, y, z + h * 0.72, h * 0.42, h * 0.42, h * 0.4, 8, 5, col, (i, j) => jig[(i * 7 + j * 13) % 64]);
    if (r() < 0.4) return;
    const bx = x + h * 0.26 * (r() - 0.5) * 2;
    const by = y + h * 0.26 * (r() - 0.5) * 2;
    m.blob(bx, by, z + h * 0.52, h * 0.28, h * 0.28, h * 0.26, 7, 4, col, (i, j) => jig[(i * 5 + j * 11) % 64]);
  }
  /** 糸杉。細長い木 */
  cypress(x: number, y: number, k = 1) {
    const { m, r } = this;
    const z = this.h(x, y) - 0.0006;
    const h = 0.0145 * k * (0.85 + 0.3 * r());
    const col = mix3(C.pine, C.leaf, r() * 0.35);
    const jig = Array.from({ length: 32 }, () => 0.9 + 0.2 * r());
    m.cyl(x, y, z, z + h * 0.12, h * 0.03, h * 0.03, 4, C.dark, { cap: false });
    m.blob(x, y, z + h * 0.54, h * 0.115, h * 0.115, h * 0.47, 7, 7, col, (i, j) => jig[(i * 5 + j * 9) % 32]);
  }
  /** 林。f(x, y, z) が木の密度（0〜1） */
  forest(
    n: number,
    f: (x: number, y: number, z: number) => number,
    o: { k?: number; pine?: number; maxSlope?: number; gap?: number; reach?: number } = {},
  ) {
    const { r } = this;
    const { k = 1, pine = 0.6, maxSlope = 0.9, gap = 0.0042, reach = 0.27 } = o;
    const put: Vec2[] = [];
    for (let i = 0; i < n * 14 && put.length < n; i++) {
      const x = (r() * 2 - 1) * reach;
      const y = (r() * 2 - 1) * reach;
      const z = this.h(x, y);
      if (z < 0.0068 || r() > f(x, y, z) || this.slope(x, y) > maxSlope || !this.clear(x, y, 0.0035)) continue;
      if (put.some((p) => Math.hypot(p[0] - x, p[1] - y) < gap)) continue;
      put.push([x, y]);
      if (r() < pine + (z - 0.02) * 8) this.pine(x, y, k);
      else this.tree(x, y, k);
    }
  }

  /* ---------- 建物 ---------- */
  /**
   * 壁に窓を並べる。a から b へ向かう壁の、z0 から z1 までに cols × rows 個。lit は明かりがついている割合。
   * out は壁の外を向く向き
   */
  windows(
    a: Vec2,
    b: Vec2,
    z0: number,
    z1: number,
    cols: number,
    rows: number,
    o: { lit?: number; e?: number; w?: number; h?: number; col?: Vec3; mesh?: Mesh } = {},
  ) {
    const { lit = 0.7, e = 0.9, w = 0.5, h = 0.55, col = WARM, mesh = this.m } = o;
    const dx = (b[0] - a[0]) / cols;
    const dy = (b[1] - a[1]) / cols;
    const l = Math.hypot(dx, dy);
    // a → b の右側を外とする
    const n: Vec2 = [(dy / l) * 0.00014, (-dx / l) * 0.00014];
    const dz = (z1 - z0) / rows;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const on = this.r() < lit;
        const x0 = a[0] + dx * (i + 0.5 - w / 2) + n[0];
        const y0 = a[1] + dy * (i + 0.5 - w / 2) + n[1];
        const x1 = a[0] + dx * (i + 0.5 + w / 2) + n[0];
        const y1 = a[1] + dy * (i + 0.5 + w / 2) + n[1];
        const q0 = z0 + dz * (j + 0.5 - h / 2);
        const q1 = z0 + dz * (j + 0.5 + h / 2);
        const ref: Vec3 = [(x0 + x1) / 2 - n[0] * 20, (y0 + y1) / 2 - n[1] * 20, (q0 + q1) / 2];
        const glow = on ? e * (0.65 + 0.35 * this.r()) : 0;
        mesh.quad([x0, y0, q0], [x1, y1, q0], [x1, y1, q1], [x0, y0, q1], on ? col : C.dark, glow, ref);
      }
    }
  }
  house(x: number, y: number, rot: number, o: HouseOptions = {}) {
    const { m, r } = this;
    const { w = 0.0125, d = 0.0085, h = 0.0058, rh = 0.0042, wall = C.wall, roof = C.roof, lit = 0.7 } = o;
    const { chimney = r() > 0.5, z = this.h(x, y) } = o;
    m.push(x, y, z, rot);
    m.box(-w / 2, w / 2, -d / 2, d / 2, -0.004, h, wall, { segZ: 2 });
    m.gable(-w / 2, w / 2, -d / 2, d / 2, h, rh, 0.0008, roof, wall);
    if (chimney) m.box(w * 0.22, w * 0.22 + 0.0014, d * 0.1, d * 0.1 + 0.0014, h, h + rh * 1.15, C.wall2);
    const n = Math.max(2, Math.round(w / 0.0042));
    this.windows([-w / 2, -d / 2], [w / 2, -d / 2], h * 0.4, h * 0.78, n, 1, { lit, w: (0.0016 * n) / w, h: 1 });
    this.windows([w / 2, d / 2], [-w / 2, d / 2], h * 0.4, h * 0.78, n, 1, { lit, w: (0.0016 * n) / w, h: 1 });
    this.windows([w / 2, -d / 2], [w / 2, d / 2], h * 0.4, h * 0.8, 1, 1, { lit, w: 0.0018 / d, h: 1 });
    this.windows([-w / 2, d / 2], [-w / 2, -d / 2], h * 0.4, h * 0.8, 1, 1, { lit, w: 0.0018 / d, h: 1 });
    m.pop();
    if (lit > 0) {
      for (const side of [-1, 1]) {
        const oy = side * (d / 2 + 0.003);
        this.lamp(x - oy * Math.sin(rot), y + oy * Math.cos(rot), z + h * 0.55, {
          I: 0.000022,
          size: 0.007,
          glow: 0.35,
        });
      }
    }
    this.keep([x, y, Math.max(w, d) * 0.62]);
  }
  /** 外灯 */
  post(x: number, y: number, h = 0.0072, o: Partial<Omit<Lamp, "p">> = {}) {
    const z = this.h(x, y);
    this.m.cyl(x, y, z - 0.001, z + h, 0.00028, 0.00022, 4, C.dark, { cap: false });
    this.m.blob(x, y, z + h, 0.0006, 0.0006, 0.0006, 6, 4, WARM, null, 1);
    this.lamp(x, y, z + h, { I: 0.00003, size: 0.0065, glow: 0.9, ...o });
  }
  /** 電球を渡したひも。a から b へ、sag だけたるむ */
  bulbs(a: Vec3, b: Vec3, n: number, sag: number, o: { every?: number; I?: number } = {}) {
    const { every = 3, I = 0.000016 } = o;
    const at = (t: number): Vec3 => {
      const p = mix3(a, b, t);
      return [p[0], p[1], p[2] - sag * 4 * t * (1 - t)];
    };
    for (let i = 0; i < n; i++) {
      this.m.bar(at(i / n), at((i + 1) / n), 0.00022, C.dark);
      const p = at((i + 0.5) / n);
      this.m.blob(p[0], p[1], p[2] - 0.0005, 0.0005, 0.0005, 0.0006, 5, 3, WARM, null, 1);
      const q = this.m.at([p[0], p[1], p[2] - 0.0005]);
      this.lamp(q[0], q[1], q[2], { I: i % every === 1 ? I * every : 0, size: 0.0045, glow: 0.75 });
    }
  }

  /* ---------- 海辺 ---------- */
  /** 船。波に揺れるので、形と置き場所だけを渡し、描くのは scenes/ に任せる */
  boat(x: number, y: number, rot: number, k = 1, o: { hull?: Vec3; lit?: boolean } = {}) {
    this.model("boat", 40, (m) => {
      const L = 0.011;
      const B = 0.0036;
      const deck: Vec2[] = [
        [-L, -B * 0.8],
        [L * 0.35, -B],
        [L * 1.15, 0],
        [L * 0.35, B],
        [-L, B * 0.8],
      ];
      const hull = deck.map(([a, b]): Vec2 => [a * 0.86, b * 0.6]);
      m.dye = true;
      deck.forEach((d, i) => {
        const j = (i + 1) % 5;
        m.quad(
          [...hull[i], -0.0008],
          [...hull[j], -0.0008],
          [...deck[j], 0.0028],
          [...d, 0.0028],
          C.white,
          0,
          [0, 0, 0.001],
        );
      });
      m.dye = false;
      m.fan(deck, 0.0028, C.wood);
      m.box(-L * 0.62, L * 0.05, -B * 0.55, B * 0.55, 0.0025, 0.0062, C.wall, { top: C.roof2 });
      this.windows([-L * 0.55, -B * 0.55], [-L * 0.02, -B * 0.55], 0.004, 0.0055, 1, 1, { lit: 1, w: 0.85, h: 1 });
      this.windows([-L * 0.02, B * 0.55], [-L * 0.55, B * 0.55], 0.004, 0.0055, 1, 1, { lit: 1, w: 0.85, h: 1 });
    });
    const lit = o.lit ?? true;
    this.marks.boats ??= [];
    this.marks.boats.push(x, y, rot, k, ...(o.hull ?? C.white), Number(lit));
    if (lit) this.lamp(x, y, 0.009 * k, { I: 0.00002, dim: true });
  }
  /** 桟橋。(x, y) から rot の向きへ len だけ伸びる */
  pier(x: number, y: number, rot: number, len: number, w = 0.006) {
    const { m } = this;
    m.push(x, y, 0, rot);
    m.box(0, len, -w / 2, w / 2, 0.0036, 0.0045, C.wood, { seg: 6, bottom: true });
    for (let t = 0.006; t < len; t += 0.009) {
      for (const s of [-1, 1]) {
        const py = (s * w) / 2;
        m.box(t - 0.0005, t + 0.0005, py - 0.0005, py + 0.0005, -0.002, 0.0054, C.dark);
      }
    }
    m.pop();
    this.keep([x, y, 0.01]);
    const ex = x + Math.cos(rot) * len;
    const ey = y + Math.sin(rot) * len;
    m.cyl(ex, ey, 0.004, 0.0105, 0.00028, 0.00022, 4, C.dark, { cap: false });
    this.lamp(ex, ey, 0.0108, { I: 0.00003, size: 0.008 });
  }
}

/** 折れ線の角を丸める。両端は動かさない */
export function rounded(points: Vec2[]) {
  let p = points;
  for (let k = 0; k < 3; k++) {
    const q: Vec2[] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = [p[i], p[i + 1]];
      q.push([lerp(a[0], b[0], 0.25), lerp(a[1], b[1], 0.25)], [lerp(a[0], b[0], 0.75), lerp(a[1], b[1], 0.75)]);
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}

/** a から b を向く向き */
export const aim = (a: Vec3, b: Vec3) => norm(sub(b, a));
