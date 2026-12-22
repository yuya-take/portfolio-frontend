// 星と島を作るための、小さな計算の道具。
// noise・fbm・ridged は shaders.ts の GLSL にも同じ式がある。島の高さは、部品を置く側（CPU）と地面を描く側（GPU）の
// 両方で計算するので、片方を変えたらもう片方も変える。

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const sstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const smoother = (t: number) => t * t * t * (t * (6 * t - 15) + 10);

export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
/** a + b * k */
export const mad = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

/** 点 (x, y) から、線分 ab までの距離 */
export const toSegment = (x: number, y: number, a: Vec2, b: Vec2) => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
};

/** sRGB（0〜1）を、光の計算に使う線形の値にする */
export const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const toSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/* ---------- 乱数とノイズ ---------- */

/** 種を決めた乱数。島の木や家は、いつ開いても同じ場所に立つ */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COS = new Float32Array(256);
const SIN = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  COS[i] = Math.cos((i / 256) * TAU);
  SIN[i] = Math.sin((i / 256) * TAU);
}
const hash = (x: number, y: number, s: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return (h ^ (h >>> 16)) & 255;
};
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** 勾配ノイズ。およそ -1〜1 */
export function noise(x: number, y: number, seed = 0) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = fade(xf);
  const v = fade(yf);
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  const n00 = COS[a] * xf + SIN[a] * yf;
  const n10 = COS[b] * (xf - 1) + SIN[b] * yf;
  const n01 = COS[c] * xf + SIN[c] * (yf - 1);
  const n11 = COS[d] * (xf - 1) + SIN[d] * (yf - 1);
  const nx0 = n00 + (n10 - n00) * u;
  const nx1 = n01 + (n11 - n01) * u;
  return 1.41 * (nx0 + (nx1 - nx0) * v);
}

/** 細かさの違うノイズを重ねる */
export function fbm(px: number, py: number, octaves: number, seed = 0) {
  let x = px;
  let y = py;
  let sum = 0;
  let a = 0.5;
  for (let i = 0; i < octaves; i++) {
    sum += a * noise(x, y, seed + i * 31);
    const t = x * 1.62 - y * 1.24;
    y = x * 1.24 + y * 1.62;
    x = t;
    a *= 0.5;
  }
  return sum;
}

/** 尾根。0〜1 */
export function ridged(px: number, py: number, octaves: number, seed = 0) {
  let x = px;
  let y = py;
  let sum = 0;
  let a = 0.55;
  let w = 1;
  for (let i = 0; i < octaves; i++) {
    let n = Math.max(0, 1 - Math.abs(noise(x, y, seed + i * 17)) * 1.5);
    n *= n;
    sum += a * n * w;
    w = Math.min(1, n * 1.6);
    const t = x * 1.7 - y * 1.1;
    y = x * 1.1 + y * 1.7;
    x = t;
    a *= 0.5;
  }
  return sum;
}
