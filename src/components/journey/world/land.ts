import { fbm, lerp, noise, norm, ridged, sstep } from "./math";

// 島の起伏。0 が海面で、正が陸。
// 部品を置くとき（CPU）と地面を描くとき（GPU）の両方で同じ高さになるように、shaders.ts の height() と同じ式にしてある。

/** 島の地形を持つ正方形の、半分の大きさ（星の半径 = 1） */
export const S = 0.36;
/** 粗い起伏（build.ts の relief）の、1 辺の数 */
export const RELIEF = 48;
/** 月（昼は日）の向き。島の上の座標で、左の奥から差す */
export const MOON = norm([-0.6, 0.56, 0.45]);

export type Shape = {
  /** 岸の出入りや山のひだを決める乱数の種 */
  seed: number;
  /** 陸のかたまり [x, y, 広がり, 強さ]。強さを負にすると、入り江になる */
  blobs: [x: number, y: number, r: number, a: number][];
  /** 山 [x, y, 幅, 奥行き, 向き, 高さ] */
  hills?: [x: number, y: number, rx: number, ry: number, rot: number, amp: number][];
  /**
   * ならした土地 [x, y, 幅, 奥行き, 向き, 高さ, まわりへのなじみ, 縁の出入り]。
   * 高さを負にすると池になる。縁の出入りを 1 にすると、岸が海と同じように入り組む
   */
  sites?: [x: number, y: number, rx: number, ry: number, rot: number, z: number, soft: number, rough?: number][];
  /** 平地の細かな起伏の強さ */
  bump?: number;
};

export const MAX_BLOBS = 12;
export const MAX_HILLS = 8;
export const MAX_SITES = 12;

export function heightOf({ seed, blobs, hills = [], sites = [], bump = 1 }: Shape) {
  return (x: number, y: number) => {
    const wx =
      x +
      0.03 * noise(x * 9 + 3, y * 9, seed) +
      0.011 * noise(x * 27, y * 27, seed + 1) +
      0.002 * noise(x * 80, y * 80, seed + 2);
    const wy =
      y +
      0.03 * noise(x * 9, y * 9 + 5, seed + 3) +
      0.011 * noise(x * 27, y * 27, seed + 4) +
      0.002 * noise(x * 80, y * 80, seed + 5);
    let mass = 0;
    for (const [bx, by, r, a] of blobs) mass += a * Math.exp(-((wx - bx) ** 2 + (wy - by) ** 2) / (r * r));
    const c = mass - 0.5;
    let z = c * 0.17;
    if (c > 0) {
      const land = sstep(0, 0.4, c);
      z = 0.0058 * sstep(0, 0.055, c) + 0.008 * land + 0.013 * bump * land * (fbm(x * 13, y * 13, 5, seed + 9) + 0.2);
      for (const [hx, hy, rx, ry, rot, amp] of hills) {
        const dx = wx - hx;
        const dy = wy - hy;
        const u = (dx * Math.cos(rot) + dy * Math.sin(rot)) / rx;
        const v = (-dx * Math.sin(rot) + dy * Math.cos(rot)) / ry;
        const g = Math.exp(-(u * u + v * v));
        if (g > 1e-4) z += amp * g * (0.3 + 0.95 * ridged(x * 9 + seed, y * 9, 6, seed + 20)) * sstep(0, 0.12, c);
      }
    }
    for (const [sx, sy, rx, ry, rot, z0, soft, rough = 0] of sites) {
      const dx = lerp(x, wx, rough) - sx;
      const dy = lerp(y, wy, rough) - sy;
      const u = (dx * Math.cos(rot) + dy * Math.sin(rot)) / rx;
      const v = (-dx * Math.sin(rot) + dy * Math.cos(rot)) / ry;
      z = lerp(z, z0, 1 - sstep(1, 1 + soft, Math.hypot(u, v)));
    }
    return z;
  };
}
