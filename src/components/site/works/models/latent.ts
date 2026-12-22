/**
 * Latent の、アイデアの冷め方と色。アプリの src/constants/latent.ts と src/lib/heat.ts と同じ値と式。
 * アプリは oklch を rgba に直して塗るが、ブラウザは oklch をそのまま読める。
 */

/** 温度が 1/e（およそ 37%）に下がるまでの日数。冷め方の 3 段階は、これに係数を掛ける */
export const COOLING_DAYS = 14;
export const SPEEDS = [
  { label: "ゆっくり", factor: 2 },
  { label: "ふつう", factor: 1 },
  { label: "はやい", factor: 0.5 },
] as const;
export type Speed = (typeof SPEEDS)[number]["label"];

/** 書いたとき・開いたとき・書き足したときに上がる温度 */
export const GAIN = { create: 100, open: 5, edit: 10 } as const;
/** この範囲まで冷めたものから、1 日に 1 件をホームに出す */
export const SURFACE_MIN = 15;
export const SURFACE_MAX = 35;
/** これ以下から温まったら、もう一度思い出したこととして数える */
export const REIGNITE = 20;

export const coolingDays = (speed: Speed) => COOLING_DAYS * (SPEEDS.find((item) => item.label === speed)?.factor ?? 1);

/** base から days 日たったときの温度（0〜100） */
export const heatAfter = (base: number, days: number, tau: number) => Math.min(100, base * Math.exp(-days / tau));

const oklch = (l: number, c: number, h: number, a = 1) =>
  `oklch(${l.toFixed(4)} ${c.toFixed(4)} ${h}${a < 1 ? ` / ${a.toFixed(3)}` : ""})`;

/** 本文の色。温かいうちは暖色の濃いインクで、冷めるほど薄い青に寄る */
export function ink(heat: number): string {
  const t = Math.min(1, heat / 100);
  const l = 0.665 - 0.375 * t;
  return t >= 0.5 ? oklch(l, 0.006 + 0.042 * (t - 0.5) * 2, 52) : oklch(l, 0.006 + 0.036 * (1 - t * 2), 248);
}

/** 行の頭の点の色 */
export function dot(heat: number): string {
  const t = Math.min(1, heat / 100);
  const l = 0.845 - 0.1 * t;
  return t >= 0.5 ? oklch(l, 0.012 + 0.128 * (t - 0.5) * 2, 55) : oklch(l, 0.012 + 0.075 * (1 - t * 2), 250);
}

/** 文字の下のにじみの色 */
export function bloom(heat: number): string {
  const t = Math.min(1, heat / 100);
  return t >= 0.45
    ? oklch(0.86, 0.09, 62, 0.24 + 0.42 * ((t - 0.45) / 0.55) ** 1.2)
    : oklch(0.84, 0.06, 252, 0.24 - 0.1 * ((0.45 - t) / 0.45) ** 0.9);
}

/** 最後に触れてからの日数の出し方 */
export const ageLabel = (days: number) => {
  const d = Math.round(days);
  return d <= 0 ? "きょう" : d === 1 ? "きのう" : `${d}日前`;
};
