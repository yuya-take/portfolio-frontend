import { MOON } from "./bake";
import { DEG, type Vec2, type Vec3, cross, dot, mad, norm, scale, sub } from "./math";
import type { Spot } from "./render";

// 星をめぐる帯（大円）の上の位置と、島を斜めから見る視点

/** 帯に沿って alpha だけ進み、横に x だけずれた点 */
export const onBelt = (alpha: number, x: number): Vec3 => {
  const y = Math.sqrt(1 - x * x);
  return [x, y * Math.cos(alpha), -y * Math.sin(alpha)];
};

/** 帯の上の点での、右（E1）・前（E2）・上（C） */
export const spotAt = (alpha: number, x: number): Spot => {
  const C = onBelt(alpha, x);
  const E1 = norm(cross([0, -Math.sin(alpha), -Math.cos(alpha)], C));
  return { C, E1, E2: cross(C, E1) };
};

/** 島の上の座標（右、前、高さ）を、星の座標にする。shaders.ts の bend と同じ式 */
export const toWorld = ({ C, E1, E2 }: Spot, p: Vec3): Vec3 => scale(norm(mad(mad(C, E1, p[0]), E2, p[1])), 1 + p[2]);

/** 見る場所と見方。角度は度 */
export type Pose = {
  /** 見る点（島の上の座標） */
  at: Vec3;
  /** 見る点からの距離、見下ろす角度、まわりこむ角度 */
  far: number;
  el: number;
  az: number;
  /** 画角の半分 */
  fov: number;
  /** 画面の中心からのずらし（画面の高さの半分 = 1） */
  sx: number;
  sy: number;
};
export type Eye = { pos: Vec3; r: Vec3; u: Vec3; f: Vec3; tan: number; sx: number; sy: number; sun: Vec3 };

export function eyeAt(spot: Spot, { at, far, el, az, fov, sx, sy }: Pose): Eye {
  const { C, E1, E2 } = spot;
  const target = mad(mad(scale(C, 1 + at[2]), E1, at[0]), E2, at[1]);
  const flat = far * Math.cos(el * DEG);
  const pos = mad(
    mad(mad(target, E2, -flat * Math.cos(az * DEG)), E1, flat * Math.sin(az * DEG)),
    C,
    far * Math.sin(el * DEG),
  );
  const f = norm(sub(target, pos));
  const r = norm(cross(f, C));
  const sun = norm(mad(mad(scale(C, MOON[2]), E1, MOON[0]), E2, MOON[1]));
  return { pos, r, u: cross(r, f), f, tan: Math.tan(fov * DEG), sx, sy, sun };
}

/** 星の座標の点を、画面の位置（幅と高さを 1 とした割合）にする。視点の後ろなら null */
export function project(eye: Eye, aspect: number, P: Vec3): Vec2 | null {
  const v = sub(P, eye.pos);
  const z = dot(v, eye.f);
  if (z <= 1e-4) return null;
  const x = dot(v, eye.r) / z / eye.tan + eye.sx;
  const y = dot(v, eye.u) / z / eye.tan + eye.sy;
  return [0.5 + x / aspect / 2, 0.5 - y / 2];
}

/** 点が、星の丸みの向こうに隠れているか */
export function hidden(eye: Eye, P: Vec3): boolean {
  const D = sub(P, eye.pos);
  const a = dot(D, D);
  const b = dot(eye.pos, D);
  const disc = b * b - a * (dot(eye.pos, eye.pos) - 1);
  if (disc <= 0) return false;
  const t = (-b - Math.sqrt(disc)) / a;
  return t > 0 && t < 0.9995;
}
