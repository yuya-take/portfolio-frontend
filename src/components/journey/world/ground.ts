import { S } from "./land";
import { type Vec2, type Vec3, clamp, noise, toSegment, toSrgb } from "./math";

// 地面に塗る色（道、滑走路、芝、バンカーなど）。草や岩の色は GPU で作るので、ここでは上から塗るものだけを持つ。

/** 塗り色。場所で変えるときは関数で渡す */
type Color = Vec3 | ((x: number, y: number) => Vec3);
type FillOptions = {
  /** 濃さ */
  a?: number;
  /** 縁の揺らぎの大きさと細かさ */
  wobble?: number;
  freq?: number;
};

export class Paint {
  /** RGBA。色は sRGB、A は塗りの濃さ */
  readonly px: Uint8Array;
  private readonly cell: number;

  /** @param n 1 辺の画素数 */
  constructor(readonly n: number) {
    this.px = new Uint8Array(n * n * 4);
    this.cell = (2 * S) / n;
  }

  /** 符号つきの距離 sd（負が内側）で決まる形を塗る。[x0, x1] × [y0, y1] はその形が収まる範囲 */
  fill(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    sd: (x: number, y: number) => number,
    col: Color,
    o: FillOptions = {},
  ) {
    const { n, cell, px } = this;
    const { a = 1, wobble = 0, freq = 60 } = o;
    const at = (v: number) => clamp(Math.floor((v + S) / cell), 0, n - 1);
    const pad = wobble + cell * 2;
    for (let j = at(y0 - pad); j <= at(y1 + pad); j++) {
      for (let i = at(x0 - pad); i <= at(x1 + pad); i++) {
        const x = (i + 0.5) * cell - S;
        const y = (j + 0.5) * cell - S;
        const d = sd(x, y) + (wobble ? wobble * noise(x * freq, y * freq, 3) : 0);
        const cover = clamp(0.5 - d / (cell * 1.4), 0, 1) * a;
        if (cover <= 0) continue;
        const c = typeof col === "function" ? col(x, y) : col;
        const k = (j * n + i) * 4;
        const under = (px[k + 3] / 255) * (1 - cover);
        const sum = cover + under;
        for (let q = 0; q < 3; q++) {
          px[k + q] = Math.round((255 * toSrgb(clamp(c[q], 0, 1)) * cover + px[k + q] * under) / sum);
        }
        px[k + 3] = Math.round(255 * sum);
      }
    }
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, rot: number, col: Color, o: FillOptions = {}) {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const r = Math.max(rx, ry);
    const sd = (x: number, y: number) => {
      const u = ((x - cx) * c + (y - cy) * s) / rx;
      const v = (-(x - cx) * s + (y - cy) * c) / ry;
      return (Math.hypot(u, v) - 1) * Math.min(rx, ry);
    };
    this.fill(cx - r, cx + r, cy - r, cy + r, sd, col, o);
  }
  /** 中心・幅・奥行き・向きで決まる長方形 */
  rect(cx: number, cy: number, w: number, d: number, rot: number, col: Color, o: FillOptions = {}) {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const r = Math.hypot(w, d) / 2;
    const sd = (x: number, y: number) => {
      const u = Math.abs((x - cx) * c + (y - cy) * s) - w / 2;
      const v = Math.abs(-(x - cx) * s + (y - cy) * c) - d / 2;
      return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0);
    };
    this.fill(cx - r, cx + r, cy - r, cy + r, sd, col, o);
  }
  /** 太さ w の折れ線。w を配列で渡すと、点ごとに太さを変える */
  line(pts: Vec2[], w: number | number[], col: Color, a = 1, o: Omit<FillOptions, "a"> = {}) {
    const { n, cell } = this;
    const half = (i: number) => (typeof w === "number" ? w : w[i]) / 2;
    const r = pts.reduce((m, _, i) => Math.max(m, half(i)), 0) + (o.wobble ?? 0) + cell * 3;
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const box = [Math.min(...xs) - r, Math.max(...xs) + r, Math.min(...ys) - r, Math.max(...ys) + r] as const;
    const at = (v: number) => clamp(Math.floor((v + S) / cell), 0, n - 1);
    // 線までの距離を、線分ごとにその近くの画素だけで求めておく
    const left = at(box[0]);
    const width = at(box[1]) - left + 1;
    const low = at(box[2]);
    const near = new Float32Array(width * (at(box[3]) - low + 1)).fill(1);
    for (let i = 0; i < pts.length - 1; i++) {
      const [p, q] = [pts[i], pts[i + 1]];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const k = Math.max(half(i), half(i + 1)) + (o.wobble ?? 0) + cell * 3;
      for (let y = at(Math.min(p[1], q[1]) - k); y <= at(Math.max(p[1], q[1]) + k); y++) {
        for (let x = at(Math.min(p[0], q[0]) - k); x <= at(Math.max(p[0], q[0]) + k); x++) {
          const [px, py] = [(x + 0.5) * cell - S, (y + 0.5) * cell - S];
          const t = clamp(((px - p[0]) * (q[0] - p[0]) + (py - p[1]) * (q[1] - p[1])) / (l * l), 0, 1);
          const d = toSegment(px, py, p, q) - half(i) - (half(i + 1) - half(i)) * t;
          const at = (y - low) * width + x - left;
          if (d < near[at]) near[at] = d;
        }
      }
    }
    this.fill(...box, (x, y) => near[(at(y) - low) * width + at(x) - left] ?? 1, col, { a, ...o });
  }
}
