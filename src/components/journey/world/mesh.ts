import { TAU, type Vec2, type Vec3, cross, norm, sub } from "./math";

// 建物や木を三角形で組み立てる、小さな道具。
// 座標は島の上の平らな座標（x = 右、y = 奥、z = 上。単位は星の半径）。球に沿わせて曲げるのは、描くときのシェーダーで行う。

/** 座標を 16bit の整数で持つときの、端の値 */
export const RANGE = 0.5;

/**
 * GPU に渡す形。pos は座標（端が RANGE）、nrm は面の向きと、置くときの色を掛ける度合い（動くものだけが使う）、
 * col は色（平方根で詰めた線形の値）と光る強さ
 */
export type MeshData = { count: number; pos: Int16Array; nrm: Int8Array; col: Uint8Array };

export type BoxOptions = {
  /** 上の面の色と光る強さ */
  top?: Vec3;
  e?: number;
  topE?: number;
  /** 下の面も作る（浮いているもの） */
  bottom?: boolean;
  /** 影や灯りが細かく出るように、面を分ける数 */
  seg?: number;
  segY?: number;
  segZ?: number;
};
export type CylOptions = { e?: number; cap?: boolean; top?: Vec3; topE?: number; smooth?: boolean };

/** path を断面 [ずれ, 高さ] で押し出すときの色。k は断面の何番目の辺か、i は道の何番目か */
type Per<T> = T | ((k: number, i: number) => T);
const per = <T>(v: Per<T>, k: number, i: number): T =>
  typeof v === "function" ? (v as (k: number, i: number) => T)(k, i) : v;

type Frame = { x: number; y: number; z: number; c: number; s: number; k: number };

export class Mesh {
  count = 0;
  /** これから足すものに、置くときの色を掛けるか（stage.ts の add の色） */
  dye = false;
  private pos = new Int16Array(4 * 8192);
  private nrm = new Int8Array(4 * 8192);
  private col = new Uint8Array(4 * 8192);
  private stack: Frame[] = [{ x: 0, y: 0, z: 0, c: 1, s: 0, k: 1 }];

  private get frame() {
    return this.stack[this.stack.length - 1];
  }
  /** これから足すものを、(x, y, z) へ動かして rot だけ回し、k 倍にする */
  push(x: number, y: number, z = 0, rot = 0, k = 1) {
    const T = this.frame;
    const p = this.at([x, y, z]);
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    this.stack.push({ x: p[0], y: p[1], z: p[2], c: T.c * c - T.s * s, s: T.s * c + T.c * s, k: T.k * k });
  }
  pop() {
    this.stack.pop();
  }
  /** いまの置き方で、点がどこに来るか */
  at(p: Vec3): Vec3 {
    const T = this.frame;
    return [T.x + T.k * (p[0] * T.c - p[1] * T.s), T.y + T.k * (p[0] * T.s + p[1] * T.c), T.z + T.k * p[2]];
  }
  /** いまの置き方で、向きがどう変わるか */
  turn(n: Vec3): Vec3 {
    const T = this.frame;
    return [n[0] * T.c - n[1] * T.s, n[0] * T.s + n[1] * T.c, n[2]];
  }
  data(): MeshData {
    const n = this.count * 4;
    return { count: this.count, pos: this.pos.slice(0, n), nrm: this.nrm.slice(0, n), col: this.col.slice(0, n) };
  }

  private put(P: Vec3, N: Vec3, col: Vec3, e: number) {
    const o = this.count * 4;
    if (o >= this.pos.length) {
      const grow = <T extends Int16Array | Int8Array | Uint8Array>(from: T, to: T) => {
        to.set(from);
        return to;
      };
      this.pos = grow(this.pos, new Int16Array(this.pos.length * 2));
      this.nrm = grow(this.nrm, new Int8Array(this.nrm.length * 2));
      this.col = grow(this.col, new Uint8Array(this.col.length * 2));
    }
    for (let i = 0; i < 3; i++) {
      this.pos[o + i] = Math.round((P[i] / RANGE) * 32767);
      this.nrm[o + i] = Math.round(N[i] * 127);
      this.col[o + i] = Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, col[i]))));
    }
    this.nrm[o + 3] = this.dye ? 127 : 0;
    this.col[o + 3] = Math.round(255 * e);
    this.count++;
  }
  /** 光だけを受ける点を足し、その番号を返す。つぶれた三角形なので、絵には出ない */
  probe(p: Vec3) {
    const first = this.count;
    for (let i = 0; i < 3; i++) this.put(this.at(p), [0, 0, 1], [0, 0, 0], 0);
    return first;
  }

  /** 三角形。ref は物の内側の点で、面はそこから外を向く */
  tri(a: Vec3, b: Vec3, c: Vec3, col: Vec3, e = 0, ref: Vec3 | null = null) {
    let n = norm(cross(sub(b, a), sub(c, a)));
    if (ref) {
      const m = [
        (a[0] + b[0] + c[0]) / 3 - ref[0],
        (a[1] + b[1] + c[1]) / 3 - ref[1],
        (a[2] + b[2] + c[2]) / 3 - ref[2],
      ];
      if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) n = [-n[0], -n[1], -n[2]];
    }
    const N = this.turn(n);
    this.put(this.at(a), N, col, e);
    this.put(this.at(b), N, col, e);
    this.put(this.at(c), N, col, e);
  }
  /** 四角形。nu × nv に分けて張る */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, col: Vec3, e = 0, ref: Vec3 | null = null, nu = 1, nv = 1) {
    const at = (u: number, v: number): Vec3 => {
      const f = (i: 0 | 1 | 2) => (a[i] * (1 - u) + b[i] * u) * (1 - v) + (d[i] * (1 - u) + c[i] * u) * v;
      return [f(0), f(1), f(2)];
    };
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const p = at(i / nu, j / nv);
        const q = at((i + 1) / nu, j / nv);
        const r = at((i + 1) / nu, (j + 1) / nv);
        const s = at(i / nu, (j + 1) / nv);
        this.tri(p, q, r, col, e, ref);
        this.tri(p, r, s, col, e, ref);
      }
    }
  }
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: Vec3, o: BoxOptions = {}) {
    const { top = col, e = 0, topE = e, bottom = false, seg = 1, segY = 1, segZ = 1 } = o;
    const ref: Vec3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col, e, ref, seg, segZ);
    this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], col, e, ref, seg, segZ);
    this.quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], col, e, ref, segY, segZ);
    this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], col, e, ref, segY, segZ);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], top, topE, ref, seg, segY);
    if (bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], col, e, ref, seg, segY);
  }
  /** 切妻屋根。棟は x の向き。over は軒の出 */
  gable(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z: number,
    h: number,
    over: number,
    col: Vec3,
    wall: Vec3 | null = null,
    seg = 2,
  ) {
    const ym = (y0 + y1) / 2;
    const ref: Vec3 = [(x0 + x1) / 2, ym, z];
    const drop = (h * over) / ((y1 - y0) / 2);
    const a = x0 - over;
    const b = x1 + over;
    this.quad([a, y0 - over, z - drop], [b, y0 - over, z - drop], [b, ym, z + h], [a, ym, z + h], col, 0, ref, seg, 1);
    this.quad([a, y1 + over, z - drop], [b, y1 + over, z - drop], [b, ym, z + h], [a, ym, z + h], col, 0, ref, seg, 1);
    if (wall) {
      this.tri([x0, y0, z], [x0, y1, z], [x0, ym, z + h], wall, 0, ref);
      this.tri([x1, y0, z], [x1, y1, z], [x1, ym, z + h], wall, 0, ref);
    }
  }
  /** 寄棟屋根 */
  hip(x0: number, x1: number, y0: number, y1: number, z: number, h: number, over: number, col: Vec3) {
    const ym = (y0 + y1) / 2;
    const inset = Math.min((y1 - y0) / 2, (x1 - x0) / 2) * 0.9;
    const ref: Vec3 = [(x0 + x1) / 2, ym, z];
    const a: Vec3 = [x0 - over, y0 - over, z];
    const b: Vec3 = [x1 + over, y0 - over, z];
    const c: Vec3 = [x1 + over, y1 + over, z];
    const d: Vec3 = [x0 - over, y1 + over, z];
    const p: Vec3 = [x0 + inset, ym, z + h];
    const q: Vec3 = [x1 - inset, ym, z + h];
    this.quad(a, b, q, p, col, 0, ref);
    this.quad(d, c, q, p, col, 0, ref);
    this.tri(a, d, p, col, 0, ref);
    this.tri(b, c, q, col, 0, ref);
  }
  /** 円柱と円錐。上と下で太さを変えられる */
  cyl(
    x: number,
    y: number,
    z0: number,
    z1: number,
    r0: number,
    r1: number,
    seg: number,
    col: Vec3,
    o: CylOptions = {},
  ) {
    const { e = 0, cap = true, top = col, topE = e, smooth = true } = o;
    const slope = (r0 - r1) / Math.max(z1 - z0, 1e-6);
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * TAU;
      const b = ((i + 1) / seg) * TAU;
      const A: Vec2 = [Math.cos(a), Math.sin(a)];
      const B: Vec2 = [Math.cos(b), Math.sin(b)];
      const face = (d: Vec2) => this.turn(norm([d[0], d[1], slope]));
      const m: Vec2 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
      const na = face(smooth ? A : m);
      const nb = face(smooth ? B : m);
      const p0 = this.at([x + A[0] * r0, y + A[1] * r0, z0]);
      const p1 = this.at([x + B[0] * r0, y + B[1] * r0, z0]);
      const p2 = this.at([x + B[0] * r1, y + B[1] * r1, z1]);
      const p3 = this.at([x + A[0] * r1, y + A[1] * r1, z1]);
      this.put(p0, na, col, e);
      this.put(p1, nb, col, e);
      this.put(p2, nb, col, e);
      if (r1 <= 1e-6) continue;
      this.put(p0, na, col, e);
      this.put(p2, nb, col, e);
      this.put(p3, na, col, e);
      if (!cap) continue;
      const up: Vec3 = [0, 0, 1];
      this.put(this.at([x, y, z1]), up, top, topE);
      this.put(p2, up, top, topE);
      this.put(p3, up, top, topE);
    }
  }
  /** 少しいびつな球。木や茂み、煙突の先など。f で方向ごとに半径を変える */
  blob(
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    seg: number,
    rows: number,
    col: Vec3,
    f: ((i: number, j: number) => number) | null = null,
    e = 0,
  ) {
    const at = (i: number, j: number): [Vec3, Vec3] => {
      const th = (j / rows) * Math.PI;
      const ph = (i / seg) * TAU + (j % 2 ? Math.PI / seg : 0);
      const d: Vec3 = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
      const k = f ? f(i % seg, j) : 1;
      return [
        this.at([x + d[0] * rx * k, y + d[1] * ry * k, z + d[2] * rz * k]),
        this.turn(norm([d[0] / rx, d[1] / ry, d[2] / rz])),
      ];
    };
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < seg; i++) {
        const a = at(i, j);
        const b = at(i + 1, j);
        const c = at(i + 1, j + 1);
        const d = at(i, j + 1);
        // 極では四角形がつぶれるので、三角形 1 枚だけにする
        if (j > 0) for (const q of [a, b, c]) this.put(q[0], q[1], col, e);
        if (j < rows - 1) for (const q of [a, c, d]) this.put(q[0], q[1], col, e);
      }
    }
  }
  /** 折れ線に沿って、断面 [ずれ, 高さ] を押し出す。ずれは進む向きの右が正。closed なら輪にする */
  sweep(path: (Vec2 | Vec3)[], profile: Vec2[], col: Per<Vec3>, o: { closed?: boolean; e?: Per<number> } = {}) {
    const { closed = false, e = 0 } = o;
    const n = path.length;
    const side = path.map((_, i): Vec2 => {
      const a = path[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
      const b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      const d = norm([b[0] - a[0], b[1] - a[1], 0]);
      return [d[1], -d[0]];
    });
    const pt = (i: number, k: number): Vec3 => {
      const j = i % n;
      const p = path[j];
      return [p[0] + side[j][0] * profile[k][0], p[1] + side[j][1] * profile[k][0], profile[k][1] + (p[2] ?? 0)];
    };
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      for (let k = 0; k < profile.length - 1; k++) {
        const a = pt(i, k);
        const b = pt(i + 1, k);
        const c = pt(i + 1, k + 1);
        const d = pt(i, k + 1);
        // 断面の進む向きの左側を外とする
        const N = this.turn(norm(cross(sub(d, a), sub(b, a))));
        for (const q of [a, b, c, a, c, d]) this.put(this.at(q), N, per(col, k, i), per(e, k, i));
      }
    }
  }
  /** 上を向いた平らな面。中心から扇に張る。rings は、灯りの当たり方を細かくするための分け方 */
  fan(points: Vec2[], z: number, col: Vec3, e = 0, center: Vec2 | null = null, rings = 4) {
    const c = center ?? [
      points.reduce((s, p) => s + p[0], 0) / points.length,
      points.reduce((s, p) => s + p[1], 0) / points.length,
    ];
    const up: Vec3 = [0, 0, 1];
    const at = (p: Vec2, t: number) => this.at([c[0] + (p[0] - c[0]) * t, c[1] + (p[1] - c[1]) * t, z]);
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      for (let k = 0; k < rings; k++) {
        const t0 = k / rings;
        const t1 = (k + 1) / rings;
        this.put(at(a, t0), up, col, e);
        this.put(at(a, t1), up, col, e);
        this.put(at(b, t1), up, col, e);
        if (k === 0) continue;
        this.put(at(a, t0), up, col, e);
        this.put(at(b, t1), up, col, e);
        this.put(at(b, t0), up, col, e);
      }
    }
  }
  /** 平らな面に引く帯（白線など） */
  strip(path: Vec2[], width: number, z: number, col: Vec3, e = 0) {
    const n = path.length;
    const up: Vec3 = [0, 0, 1];
    const pt = path.map((p, i) => {
      const a = path[Math.max(0, i - 1)];
      const b = path[Math.min(n - 1, i + 1)];
      const d = norm([b[0] - a[0], b[1] - a[1], 0]);
      const at = (s: number) => this.at([p[0] + ((d[1] * width) / 2) * s, p[1] - ((d[0] * width) / 2) * s, z]);
      return [at(1), at(-1)];
    });
    for (let i = 0; i < n - 1; i++) {
      for (const q of [pt[i][0], pt[i + 1][0], pt[i + 1][1], pt[i][0], pt[i + 1][1], pt[i][1]]) this.put(q, up, col, e);
    }
  }
  /** 2 点のあいだに渡す角材。t は太さ */
  bar(a: Vec3, b: Vec3, t: number, col: Vec3, e = 0) {
    const u = norm(sub(b, a));
    const v = norm(cross(u, Math.abs(u[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
    const w = cross(u, v);
    const at = (p: Vec3, s1: number, s2: number): Vec3 => {
      const f = (i: 0 | 1 | 2) => p[i] + (v[i] * s1 + w[i] * s2) * t * 0.5;
      return [f(0), f(1), f(2)];
    };
    const mid: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const corners: Vec2[] = [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
    ];
    corners.forEach(([p, q], i) => {
      const [r, s] = corners[(i + 1) % 4];
      this.quad(at(a, p, q), at(a, r, s), at(b, r, s), at(b, p, q), col, e, mid);
    });
  }
}
