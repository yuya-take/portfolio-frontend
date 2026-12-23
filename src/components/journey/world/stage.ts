import { type Vec2, type Vec3, cross, norm, sub } from "./math";

// 島の上で動くもの（人、球、苗、船など）を並べる台。
// 島そのものは光を焼き付けた動かない模型なので、動くものは毎フレームここに並べ直し、live.ts がまとめて描く。
// 座標は島の上の平らな座標（x = 右、y = 奥、z = 上）。

/** 1 つぶんの値の数。live.ts と shaders.ts の並びと合わせる */
export const BODY = 18; // 置き方（3 行 4 列）、色と光る強さ、影を落とす床、光を借りる点
export const DECAL = 12; // 位置と向き、大きさ・輪の太さ・濃さ、色
export const SPARK = 8; // 位置と大きさ（または強さ）、色、点滅の周期

/** 影を落とす床。地面の起伏に沿わせるか、影を落とさない */
export const GROUND = -1;
export const NOWHERE = 9;

export class Batch {
  n = 0;
  data: Float32Array;
  constructor(
    readonly size: number,
    room = 32,
  ) {
    this.data = new Float32Array(size * room);
  }
  /** 1 つ足して、その値の書きはじめの位置を返す */
  next() {
    const at = this.n * this.size;
    if (at + this.size > this.data.length) {
      const more = new Float32Array(this.data.length * 2);
      more.set(this.data);
      this.data = more;
    }
    this.n += 1;
    return at;
  }
}

type Frame = { x: number; y: number; z: number; c: number; s: number; k: number };

export class Stage {
  readonly bodies = new Map<string, Batch>();
  readonly decals = new Batch(DECAL);
  readonly glows = new Batch(SPARK);
  readonly streaks = new Batch(SPARK);
  /** これから置くものが影を落とす床の高さ。GROUND なら起伏に沿わせ、NOWHERE なら落とさない */
  floor = GROUND;
  /** 島に置いたものの上や中にいるときに、光を借りる点（Mesh.probe の番号）。-1 なら真下の地面から借りる */
  probe = -1;
  /** 昼の度合い（0 = 夜、1 = 昼）。夜だけ光るものの、昼の色を決めるのに使う */
  day = 0;
  /** 球のように速く動くものがあるか。あるときは、なめらかに見えるように描く回数を増やす */
  lively = false;
  private stack: Frame[] = [{ x: 0, y: 0, z: 0, c: 1, s: 0, k: 1 }];

  clear() {
    for (const batch of this.bodies.values()) batch.n = 0;
    this.decals.n = 0;
    this.glows.n = 0;
    this.streaks.n = 0;
    this.floor = GROUND;
    this.probe = -1;
    this.lively = false;
    this.stack.length = 1;
  }

  /** これから置くものを、(x, y, z) へ動かして rot だけ回し、k 倍にする */
  push(x: number, y: number, z = 0, rot = 0, k = 1) {
    const T = this.stack[this.stack.length - 1];
    const p = this.at([x, y, z]);
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    this.stack.push({ x: p[0], y: p[1], z: p[2], c: T.c * c - T.s * s, s: T.s * c + T.c * s, k: T.k * k });
  }
  pop() {
    this.stack.pop();
  }
  /** いまの置き方で、点がどこに来るか */
  at([x, y, z]: Vec3): Vec3 {
    const T = this.stack[this.stack.length - 1];
    return [T.x + T.k * (x * T.c - y * T.s), T.y + T.k * (x * T.s + y * T.c), T.z + T.k * z];
  }

  /**
   * 形を 1 つ置く。o は中心、x・y・z は形の 3 つの軸が向く先（長さが大きさになる）。
   * shape は live.ts の SHAPES か、島が渡した models の名前
   */
  add(shape: string, o: Vec3, x: Vec3, y: Vec3, z: Vec3, col: Vec3, e = 0) {
    let batch = this.bodies.get(shape);
    if (!batch) {
      batch = new Batch(BODY);
      this.bodies.set(shape, batch);
    }
    const i = batch.next();
    const d = batch.data;
    const T = this.stack[this.stack.length - 1];
    const [c, s] = [T.c * T.k, T.s * T.k];
    const p = this.at(o);
    d[i] = x[0] * c - x[1] * s;
    d[i + 1] = y[0] * c - y[1] * s;
    d[i + 2] = z[0] * c - z[1] * s;
    d[i + 3] = p[0];
    d[i + 4] = x[0] * s + x[1] * c;
    d[i + 5] = y[0] * s + y[1] * c;
    d[i + 6] = z[0] * s + z[1] * c;
    d[i + 7] = p[1];
    d[i + 8] = x[2] * T.k;
    d[i + 9] = y[2] * T.k;
    d[i + 10] = z[2] * T.k;
    d[i + 11] = p[2];
    d[i + 12] = col[0];
    d[i + 13] = col[1];
    d[i + 14] = col[2];
    d[i + 15] = e;
    d[i + 16] = this.floor;
    d[i + 17] = this.probe;
  }
  /** 向き rot に置いた箱。size は幅・奥行き・高さ */
  box(o: Vec3, size: Vec3, rot: number, col: Vec3, e = 0, shape = "box") {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    this.add(shape, o, [c * size[0], s * size[0], 0], [-s * size[1], c * size[1], 0], [0, 0, size[2]], col, e);
  }
  /** 球。r は半径 */
  ball(o: Vec3, r: number, col: Vec3, e = 0, shape = "ball") {
    this.add(shape, o, [r * 2, 0, 0], [0, r * 2, 0], [0, 0, r * 2], col, e);
  }
  /** 平たい円柱。皿、かご、コップなど。r は半径、tall は高さ */
  disc(o: Vec3, r: number, tall: number, col: Vec3, e = 0) {
    this.add("disc", o, [r * 2, 0, 0], [0, r * 2, 0], [0, 0, tall], col, e);
  }
  /** 島が渡した形（kit.ts の Island.model）を、向き rot で置く。k は、作ったときの倍率を戻す大きさ */
  model(name: string, o: Vec3, rot: number, k: number, col: Vec3 = [1, 1, 1]) {
    const c = Math.cos(rot) * k;
    const s = Math.sin(rot) * k;
    this.add(name, o, [c, s, 0], [-s, c, 0], [0, 0, k], col);
  }
  /** a から b へ渡す棒。w と d は太さ */
  bar(a: Vec3, b: Vec3, w: number, col: Vec3, e = 0, shape = "limb", d = w) {
    const v = sub(b, a);
    const u = norm(v);
    const x = norm(cross(u, Math.abs(u[2]) > 0.98 ? [0, 1, 0] : [0, 0, 1]));
    const y = cross(u, x);
    this.add(
      shape,
      [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      [x[0] * w, x[1] * w, x[2] * w],
      [y[0] * d, y[1] * d, y[2] * d],
      v,
      col,
      e,
    );
  }

  /**
   * 地面や水面に敷く、縁のぼけた染み。黒なら足もとの影、白なら水しぶきや航跡になる。
   * ring を 0 より大きくすると、その太さ（半径に対する割合）の輪になる。z が GROUND なら起伏に沿わせる
   */
  decal([x, y, z]: Vec3, [rx, ry]: Vec2, col: Vec3, a: number, o: { rot?: number; ring?: number } = {}) {
    const { rot = 0, ring = 0 } = o;
    const T = this.stack[this.stack.length - 1];
    const i = this.decals.next();
    const p = this.at([x, y, z]);
    const angle = rot + Math.atan2(T.s, T.c);
    this.decals.data.set(
      [
        p[0],
        p[1],
        z === GROUND ? GROUND : p[2],
        angle,
        rx * T.k,
        ry * T.k,
        ring,
        a,
        col[0],
        col[1],
        col[2],
        this.probe,
      ],
      i,
    );
  }
  /** 足もとの、ごく小さな影。地面に着いて見えるようにする */
  foot(p: Vec3, r: number, a = 0.45) {
    this.decal(p, [r, r], [0, 0, 0], a);
  }
  /** 灯りのにじみ。夜だけ見える */
  glow(p: Vec3, size: number, col: Vec3, k = 1, blink = 0) {
    const q = this.at(p);
    const i = this.glows.next();
    this.glows.data.set([q[0], q[1], q[2], size, col[0] * k, col[1] * k, col[2] * k, blink], i);
  }
  /** 水面に伸びる灯りの筋。k は灯りの強さ（kit.ts の Lamp.I と同じ） */
  streak(p: Vec3, k: number, col: Vec3) {
    const q = this.at(p);
    const i = this.streaks.next();
    this.streaks.data.set([q[0], q[1], q[2], k, col[0], col[1], col[2], 0], i);
  }
}
