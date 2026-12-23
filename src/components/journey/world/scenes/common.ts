import type { Marks } from ".";
import { C, hex } from "../colors";
import { type Vec2, type Vec3, clamp, cross, mad, scale } from "../math";
import { type Trail, dice, lengthOf, onTrail, wrap } from "../motion";
import { type Look, moving, person } from "../people";
import { GROUND, type Stage } from "../stage";

// どの島でも使う、動くものの部品：波に揺れる船、車、道を歩く人。

const FOAM: Vec3 = [0.75, 0.78, 0.8];
const LAMP: Vec3 = [1, 0.58, 0.24];
const HEAD: Vec3 = [1, 0.92, 0.76];
const TAIL: Vec3 = [1, 0.2, 0.12];

/** 波に揺れる船を 1 そう置く。n は揺れ方をずらすための番号 */
function boat(s: Stage, [x, y]: Vec2, dir: number, k: number, hull: Vec3, clock: number, n: number, lit = true) {
  const q = dice(n) * 40;
  const yaw = dir + 0.05 * Math.sin(clock * 0.43 + q);
  const roll = 0.075 * Math.sin(clock * 0.97 + q * 1.7);
  const pitch = 0.05 * Math.sin(clock * 1.21 + q * 2.3);
  const z = 0.0004 + 0.0005 * k * Math.sin(clock * 1.07 + q);
  const X: Vec3 = [Math.cos(yaw) * Math.cos(pitch), Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch)];
  const Y: Vec3 = [-Math.sin(yaw) * Math.cos(roll), Math.cos(yaw) * Math.cos(roll), Math.sin(roll)];
  const Z = cross(X, Y);
  const u = k / 40; // 形は 40 倍に作ってある（kit.ts の boat）
  s.floor = 0;
  s.add("boat", [x, y, z], scale(X, u), scale(Y, u), scale(Z, u), hull);
  if (lit) s.glow(mad([x, y, z], Z, 0.009 * k), 0.007, LAMP, 0.7);
}

/** 島のまわりにつないである船 */
export function boats(s: Stage, { boats: list = [] }: Marks, clock: number) {
  for (let i = 0; i < list.length; i += 8) {
    const [x, y, dir, k, r, g, b, lit] = list.slice(i, i + 8);
    boat(s, [x, y], dir, k, [r, g, b], clock, i, lit > 0);
  }
}

/** 走る船。後ろに航跡を引く。d は航路の先頭からの長さ */
export function sail(s: Stage, way: Trail, d: number, k: number, hull: Vec3, clock: number, n: number) {
  for (let i = 1; i <= 7; i++) {
    const at = d - (0.004 + i * 0.0062) * k;
    if (at < 0) break;
    const { p, dir } = onTrail(way, at);
    const size: Vec2 = [0.0058 * k, (0.0012 + i * 0.0011) * k];
    s.decal([p[0], p[1], 0.0006], size, FOAM, 0.34 * (1 - i / 8), { rot: dir });
  }
  const { p, dir } = onTrail(way, d);
  boat(s, [p[0], p[1]], dir, k, hull, clock, n);
  s.streak([p[0], p[1], 0.009 * k], 0.00002, LAMP);
}

/** 車。前と後ろに灯りがつく */
function car(s: Stage, [x, y, z]: Vec3, dir: number, col: Vec3, k = 1) {
  s.floor = GROUND;
  s.push(x, y, z, dir, k);
  s.box([0, 0, 0.0008], [0.0036, 0.0017, 0.0009], 0, col);
  s.box([-0.0002, 0, 0.0015], [0.0019, 0.0015, 0.0007], 0, C.dark);
  for (const v of [-0.0005, 0.0005]) {
    s.box([0.0018, v, 0.0008], [0.0002, 0.0004, 0.0003], 0, HEAD, 1);
    s.box([-0.0018, v, 0.0009], [0.0002, 0.0004, 0.0003], 0, TAIL, 0.9);
  }
  s.glow([0.0021, 0, 0.0008], 0.0048, HEAD, 0.75);
  s.glow([-0.0021, 0, 0.0009], 0.0036, TAIL, 0.7);
  s.pop();
}

const PAINT = [C.white, C.steel, hex("#8c3b2e"), hex("#3f5a78"), hex("#d9b04a"), hex("#54585c")];
/**
 * 道を行き交う車。両方の車線に、gap ほどの間をあけて並べる。lane は道のまん中から車線までの幅、
 * seed は車の色や間隔を変えるための番号
 */
export function traffic(way: Trail, gap: number, lane: number, seed: number) {
  const long = lengthOf(way);
  const n = Math.max(1, Math.round(long / gap));
  const cars = [1, -1].flatMap((side) =>
    Array.from({ length: n }, (_, k) => {
      const q = seed * 40 + k * 2 + (side > 0 ? 0 : 1);
      const from = (k / n) * long + dice(q) * 0.012;
      return {
        side,
        from,
        v: 0.013 + 0.003 * dice(seed * 9 + side),
        col: PAINT[Math.floor(dice(q + 7) * PAINT.length)],
      };
    }),
  );
  return (s: Stage, clock: number) => {
    for (const { side, from, v, col } of cars) {
      const d = wrap(from + clock * v, long);
      const { p, dir } = onTrail(way, side > 0 ? d : long - d);
      const face = side > 0 ? dir : dir + Math.PI;
      // 道の端では、縮めて出し入れする
      const k = clamp(Math.min(d, long - d) / 0.006, 0, 1);
      if (k > 0.05) car(s, [p[0] + Math.sin(face) * lane, p[1] - Math.cos(face) * lane, p[2]], face, col, k);
    }
  };
}

/** 道を行ったり来たりする人。d は歩いた長さ */
export function stroll(s: Stage, way: Trail, d: number, v: number, h: number, look: Look, side = 0) {
  const long = lengthOf(way);
  const at = wrap(d, long * 2);
  const back = at > long;
  const { p, dir, light } = onTrail(way, back ? long * 2 - at : at);
  const face = back ? dir + Math.PI : dir;
  // 端では、消えたり出たりして見えないように、縮めて隠す
  const k = clamp(Math.min(at, long * 2 - at, Math.abs(at - long)) / (h * 1.2), 0, 1);
  if (k < 0.05) return;
  s.probe = light;
  person(s, [p[0] - Math.sin(face) * side, p[1] + Math.cos(face) * side, p[2]], face, h * k, look, moving(d, v, h));
  s.probe = -1;
}

/** 町の人の服 */
export const CLOTHES: Look[] = [
  { top: hex("#d8cfbb"), legs: hex("#4a4a44") },
  { top: hex("#9a5a42"), legs: hex("#3f3c36") },
  { top: hex("#5f7186"), legs: hex("#c9bfa9") },
  { top: hex("#efebe2"), legs: hex("#5f5a50") },
  { top: hex("#7d8a63"), legs: hex("#4a4438") },
  { top: hex("#c08a4a"), legs: hex("#55504a") },
];
export const dress = (n: number) => CLOTHES[Math.floor(dice(n) * CLOTHES.length)];
