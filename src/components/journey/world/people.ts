import { TAU, type Vec2, type Vec3, clamp, lerp } from "./math";
import type { Stage } from "./stage";

// 島にいる人。頭、胴、腕、脚を並べて、姿勢ごとに関節の位置を決める。
// 人の中の座標は、背の高さを 1 として、x = 前、y = 左、z = 上。

export type Look = {
  top: Vec3;
  legs: Vec3;
  /** 帽子。省くと髪だけになる */
  cap?: Vec3;
  skin?: Vec3;
};

/** 腕の向き [上げる角度（0 = 下、π/2 = 前、π = 上）, 外への開き] */
type Arm = Vec2;
export type Pose = {
  /** 前かがみの角度 */
  lean: number;
  /** 腰を落とす度合い（0〜1） */
  low: number;
  /** 上半身のひねり */
  twist: number;
  /** 体が浮く（沈む）高さ */
  bob: number;
  /** 左と右の、脚の振り（前が正）と腕 */
  legs: Vec2;
  arms: [Arm, Arm];
};
/** 両腕の向き。右を省くと、左と同じにする */
export const arms = (left: Arm, right: Arm = left): Pose["arms"] => [left, right];
/** ふつうに立つ姿勢。ほかの姿勢は、これを元に違うところだけを書く */
export const STAND: Pose = { lean: 0.04, low: 0, twist: 0, bob: 0, legs: [0.06, -0.06], arms: arms([0.12, 0.5]) };

/** a から b へ、t（0〜1）だけ寄せた姿勢 */
export const blend = (a: Pose, b: Pose, t: number): Pose => {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const two = (p: Vec2, q: Vec2): Vec2 => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
  return {
    lean: lerp(a.lean, b.lean, t),
    low: lerp(a.low, b.low, t),
    twist: lerp(a.twist, b.twist, t),
    bob: lerp(a.bob, b.bob, t),
    legs: two(a.legs, b.legs),
    arms: [two(a.arms[0], b.arms[0]), two(a.arms[1], b.arms[1])],
  };
};

/** 時刻ごとに決めた姿勢を、なめらかにつなぐ */
export function acting(keys: [t: number, pose: Pose][], t: number): Pose {
  let i = 0;
  while (i < keys.length - 2 && t >= keys[i + 1][0]) i += 1;
  const [[t0, a], [t1, b]] = [keys[i], keys[i + 1]];
  const u = clamp((t - t0) / (t1 - t0), 0, 1);
  return blend(a, b, u * u * (3 - 2 * u));
}

/** 歩く、走る姿勢。進んだ長さで脚を運ぶので、足が滑って見えない。v は速さ、h は背の高さ */
export function moving(dist: number, v: number, h: number, still: Pose = STAND): Pose {
  const pace = v / h; // 1 秒に、背の高さの何倍進むか
  const run = clamp((pace - 1.6) / 1.6, 0, 1);
  const a = (dist / h / lerp(0.95, 2.1, run)) * TAU;
  const s = Math.sin(a);
  const step = lerp(0.42, 0.85, run);
  const swing = lerp(0.4, 1.05, run);
  const go: Pose = {
    lean: lerp(0.05, 0.24, run),
    low: 0,
    twist: 0.18 * s * run,
    bob: -0.42 * (1 - Math.cos(step * s)) + 0.05 * run * Math.abs(Math.cos(a)),
    legs: [step * s, -step * s],
    arms: arms([0.15 + 0.35 * run - swing * s, 0.25], [0.15 + 0.35 * run + swing * s, 0.25]),
  };
  return blend(still, go, clamp(pace / 0.4, 0, 1));
}

const SKIN: Vec3 = [0.56, 0.34, 0.21];
const HAIR: Vec3 = [0.035, 0.028, 0.022];

type Hands = {
  /** 左手と右手を置く場所。書かなければ pose の腕の向きになる */
  reach?: [Vec3 | null, Vec3 | null];
  /** 手に持つものを置く関数。人の中の座標のまま呼ばれる */
  hold?: (left: Vec3, right: Vec3) => void;
};

/** 人を 1 人置く。(x, y, z) は足もと、dir は向き、h は背の高さ */
export function person(
  s: Stage,
  [x, y, z]: Vec3,
  dir: number,
  h: number,
  look: Look,
  pose: Pose = STAND,
  { reach, hold }: Hands = {},
) {
  const { lean, low, twist, bob, legs, arms } = pose;
  s.foot([x, y, z], h * 0.3, 0.5);
  s.push(x, y, z, dir, h);
  const hip = 0.45 * (1 - 0.5 * low) + bob;
  const back = -0.16 * Math.sin(lean) - 0.06 * low;
  for (const [i, side] of [1, -1].entries()) {
    const a = legs[i];
    const foot: Vec3 = [
      back + Math.sin(a) * 0.45 + 0.1 * low,
      side * (0.085 + 0.09 * low),
      Math.max(0.03, hip - Math.cos(a) * 0.43),
    ];
    s.bar([back, side * 0.075, hip], foot, 0.125, look.legs);
  }
  // 胴。腰から首の付け根まで
  const [sl, cl] = [Math.sin(lean), Math.cos(lean)];
  const [st, ct] = [Math.sin(twist), Math.cos(twist)];
  const neck: Vec3 = [back + sl * 0.36, 0, hip + cl * 0.36];
  s.add(
    "limb",
    [(back + neck[0]) / 2, 0, (hip + neck[2]) / 2],
    [cl * 0.21 * ct, 0.21 * st, -sl * 0.21],
    [-st * 0.3, ct * 0.3, 0],
    [sl * 0.44, 0, cl * 0.44],
    look.top,
  );
  const hands: Vec3[] = [];
  for (const [i, side] of [1, -1].entries()) {
    const [up, open] = arms[i];
    // 上半身のひねりと前かがみに合わせて回す
    const f = Math.sin(up) * Math.cos(open);
    const o = Math.sin(up) * Math.sin(open) + 0.12 * Math.cos(up);
    const d = -Math.cos(up);
    const fwd = f * cl - d * sl * 0.4;
    const wide = side * o;
    const v: Vec3 = [fwd * ct - wide * st, fwd * st + wide * ct, d * cl - f * sl * 0.5];
    const from: Vec3 = [neck[0] - side * st * 0.17 - 0.04 * sl, side * ct * 0.17, neck[2] - 0.05];
    const hand: Vec3 = reach?.[i] ?? [from[0] + v[0] * 0.34, from[1] + v[1] * 0.34, from[2] + v[2] * 0.34];
    s.bar(from, hand, 0.1, look.top);
    s.ball(hand, 0.055, look.skin ?? SKIN, 0, "bead");
    hands.push(hand);
  }
  const head: Vec3 = [neck[0] + sl * 0.1 + 0.02, 0, neck[2] + 0.13];
  s.ball(head, 0.125, look.skin ?? SKIN);
  // 髪か帽子。顔が透けて出ないように、後ろ上へずらして重ねる
  const hat = look.cap ?? HAIR;
  s.add("ball", [head[0] - 0.036, 0, head[2] + 0.052], [0.284, 0, 0], [0, 0.284, 0], [0, 0, 0.232], hat);
  if (look.cap) s.box([head[0] + 0.115, 0, head[2] + 0.062], [0.16, 0.2, 0.035], 0, look.cap);
  hold?.(hands[0], hands[1]);
  s.pop();
}
