import { TAU, type Vec2, type Vec3, clamp, lerp, sstep } from "./math";

// 島の上の動きを、時刻から求める道具。どれも「いま何秒目か」だけで決まるので、いつの絵でも描き直せる。

/** 0〜n をくり返す */
export const wrap = (t: number, n: number) => ((t % n) + n) % n;
/** a から b までのあいだに 0 → 1 */
export const during = (t: number, a: number, b: number) => clamp((t - a) / (b - a), 0, 1);
/** a で 1 に上がり、b で 0 に下がる。soft は移り変わりの長さ */
export const between = (t: number, a: number, b: number, soft = 0.3) =>
  sstep(a, a + soft, t) * (1 - sstep(b - soft, b, t));
/** 行き過ぎてから戻る 0 → 1（芽が伸びる、物が出てくる） */
export const spring = (t: number) =>
  t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.cos(t * TAU * 1.15) * Math.exp(-t * 5.2) * (1 - t);

/** 角度 a から b へ、近いほうの回り方で t だけ寄せる */
export const turnTo = (a: number, b: number, t: number) => {
  const d = wrap(b - a + Math.PI, TAU) - Math.PI;
  return a + d * t;
};

/** 時刻と場所。face を書くと、そこに居るあいだはその向きを向く。z は足もとの高さ */
export type Key = [t: number, x: number, y: number, face?: number, z?: number];
type Step = {
  x: number;
  y: number;
  z: number;
  dir: number;
  /** 進む速さと、ここまでに進んだ長さ（脚の運びに使う） */
  v: number;
  dist: number;
};

/**
 * keys をたどったときの、時刻 t の場所と向き。ease は、曲がり角でどれだけ速さを落とすか。
 * 初めと終わりが同じ場所なら、くり返しの継ぎ目でも向きをなめらかに変える
 */
export function follow(keys: Key[], t: number, ease = 0.5): Step {
  const n = keys.length;
  let i = 0;
  let dist = 0;
  const long = (k: number) => Math.hypot(keys[k + 1][1] - keys[k][1], keys[k + 1][2] - keys[k][2]);
  while (i < n - 1 && t >= keys[i + 1][0]) {
    dist += long(i);
    i += 1;
  }
  const [first, end] = [keys[0], keys[n - 1]];
  const loops = Math.hypot(end[1] - first[1], end[2] - first[2]) < 1e-4;
  const facing = (k: number): number => {
    if (k < 0) return loops ? (end[3] ?? facing(n - 2)) : (first[3] ?? facing(0));
    if (k < n - 1 && long(k) > 1e-5) return Math.atan2(keys[k + 1][2] - keys[k][2], keys[k + 1][1] - keys[k][1]);
    return keys[k][3] ?? (k > 0 ? facing(k - 1) : 0);
  };
  const [t0, x0, y0, , z0 = 0] = keys[i];
  const dir = turnTo(facing(i - 1), facing(i), sstep(0, 0.28, t - t0));
  if (i >= n - 1 || t < t0) return { x: x0, y: y0, z: z0, dir, v: 0, dist };
  const [t1, x1, y1, , z1 = 0] = keys[i + 1];
  const u = (t - t0) / (t1 - t0);
  const k = lerp(u, u * u * (3 - 2 * u), ease);
  const l = long(i);
  return {
    x: lerp(x0, x1, k),
    y: lerp(y0, y1, k),
    z: lerp(z0, z1, k),
    dir,
    v: (l / (t1 - t0)) * lerp(1, 6 * u * (1 - u), ease),
    dist: dist + l * k,
  };
}

/** 決めた時刻に決めた値を通る、なめらかな変化。[時刻, 値] を並べる。行き過ぎない */
export function glide(keys: [t: number, v: number][], t: number): number {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0;
  while (t >= keys[i + 1][0]) i += 1;
  const slope = (k: number) => (keys[k + 1][1] - keys[k][1]) / (keys[k + 1][0] - keys[k][0]);
  // 前後の傾きの調和平均。向きが変わるところと、止まるところでは 0
  const lean = (k: number) => {
    if (k === 0) return slope(0);
    if (k === n - 1) return slope(n - 2);
    const [a, b] = [slope(k - 1), slope(k)];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const [[t0, a], [t1, b]] = [keys[i], keys[i + 1]];
  const h = t1 - t0;
  const u = (t - t0) / h;
  const [m0, m1] = [lean(i) * h, lean(i + 1) * h];
  return a + u * (m0 + u * (3 * (b - a) - 2 * m0 - m1 + u * (2 * (a - b) + m0 + m1)));
}

/** 長さをたどれる折れ線。点と、先頭からそこまでの長さ、線の上で光を受ける点の先頭の番号（kit.ts の deck。無ければ -1） */
export type Trail = { at: Vec3[]; long: number[]; light: number };
/** 島が残した控え [x, y, z, x, y, z, ...] を、折れ線にする */
export function trail(values: number[], [light]: number[] = [-1]): Trail {
  const at: Vec3[] = [];
  const long = [0];
  for (let i = 0; i + 2 < values.length; i += 3) {
    at.push([values[i], values[i + 1], values[i + 2]]);
    const k = at.length - 1;
    if (k) long.push(long[k - 1] + Math.hypot(at[k][0] - at[k - 1][0], at[k][1] - at[k - 1][1]));
  }
  return { at, long, light };
}
export const lengthOf = ({ long }: Trail) => long[long.length - 1];
/** 先頭から d だけ進んだところの、点と向きと、光を借りる点 */
export function onTrail({ at, long, light }: Trail, d: number): { p: Vec3; dir: number; light: number } {
  const e = clamp(d, 0, long[long.length - 1]);
  let i = 0;
  while (i < at.length - 2 && long[i + 1] < e) i += 1;
  const [a, b] = [at[i], at[i + 1]];
  const u = (e - long[i]) / Math.max(long[i + 1] - long[i], 1e-6);
  // 曲がり角では、次の線の向きへ少しずつ回す
  const here = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const c = at[Math.min(i + 2, at.length - 1)];
  const next = i + 2 < at.length ? Math.atan2(c[1] - b[1], c[0] - b[0]) : here;
  return {
    p: [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)],
    dir: turnTo(here, next, u),
    // 点は 3 つずつ並んでいる（Mesh.probe）
    light: light < 0 ? -1 : light + 3 * (i + Math.round(u)),
  };
}

/** 球の 1 区間：始まりと終わりの時刻、出発点、行き先、途中で上がる高さ */
export type Leg = [from: number, to: number, a: Vec3, b: Vec3, up: number];
/** 区間 u（0〜1）での位置 */
export const arc = (a: Vec3, b: Vec3, up: number, u: number): Vec3 => [
  lerp(a[0], b[0], u),
  lerp(a[1], b[1], u),
  lerp(a[2], b[2], u) + 4 * up * u * (1 - u),
];
/** 時刻 t の球の位置。飛んでいなければ null */
export function fly(legs: Leg[], t: number): Vec3 | null {
  for (const [from, to, a, b, up] of legs) if (t >= from && t < to) return arc(a, b, up, (t - from) / (to - from));
  return null;
}

/** 0〜1 の決まった乱数。同じ番号なら、いつも同じ値 */
export const dice = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};
/** 向き a へ r だけ進んだところ */
export const polar = (a: number, r: number): Vec2 => [Math.cos(a) * r, Math.sin(a) * r];
