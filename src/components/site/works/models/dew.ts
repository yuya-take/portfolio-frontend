/**
 * Dew の、水やりの間隔の決め方。アプリの src/domain（season.ts・learn.ts・schedule.ts）と同じ式と値。
 * 種は 1 つ（屋外のパセリ。季節の効き方が 1.0 で、根腐れしにくい）に決めているので、種と置き場所と雨で変わる分は持たない。
 */

/** 土の様子の答え。カラカラだった / ちょうど乾いてた / まだ湿ってた */
export type Soil = "dry" | "ok" | "wet";

/** 季節の係数を決める年 4 点。doy は 1 月 1 日を 1 とする日数 */
export const ANCHORS = [
  { doy: 20, f: 1.4 }, // 1/20
  { doy: 111, f: 1 }, // 4/21
  { doy: 202, f: 0.75 }, // 7/21
  { doy: 294, f: 1 }, // 10/21
];

/** 答えから、経過した日数に掛ける係数 */
const K: Record<Soil, number> = { dry: 0.7, ok: 1, wet: 1.3 };
const WET_BELOW = 0.8;
const DRY_FROM = 1.2;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** 予定の間隔（小数の日数）。日付を出すときだけ四捨五入する */
export const scheduledInterval = (base: number, factor: number) => clamp(base * factor, 1, 60);

/** 水やり 1 回ぶんの観測。elapsed は前回からの日数、scheduled は前回の時点の予定の間隔、daysLate は予定日からのずれ */
export type Observation = { elapsed: number; scheduled: number; daysLate: number };

/** 答えを学習に使わない理由。いまの推定と食い違わない答えは捨てる */
export type Ignored = "on-schedule" | "late-anyway" | "early-anyway";

export type Learned = { base: number; count: number } | { ignored: Ignored };

/**
 * 答え 1 回ぶんの学習。
 * @param base いまの基準の間隔（春と秋の間隔）
 * @param count これまでに学習した回数。最初の 3 回は大きく動かす
 * @param factor 前回の水やりの日の季節の係数
 */
export function learn(
  base: number,
  count: number,
  soil: Soil,
  { elapsed, scheduled, daysLate }: Observation,
  factor: number,
): Learned {
  const ratio = elapsed / scheduled;
  if (soil === "ok" && daysLate === 0) return { ignored: "on-schedule" };
  if (soil === "dry" && ratio > DRY_FROM) return { ignored: "late-anyway" };
  if (soil === "wet" && ratio < WET_BELOW) return { ignored: "early-anyway" };
  const observed = (elapsed * K[soil]) / factor;
  let next = base + (count < 3 ? 0.5 : 0.25) * (observed - base);
  if (soil === "dry") next = Math.min(next, base);
  if (soil === "wet") next = Math.max(next, base);
  if (next === base) return { ignored: "on-schedule" };
  return { base: clamp(next, 1, 30), count: count + 1 };
}
