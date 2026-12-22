export type Rgb = readonly [number, number, number];
export type SkyName = "night" | "day";

export const PAPER: Rgb = [239, 235, 226];
export const INK: Rgb = [25, 23, 20];

export const rgba = (c: Rgb, alpha = 1) => `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;

/** site.ts の accent（"140 84 0" のような文字列）を数値にする */
export const parseRgb = (value: string): Rgb => {
  const [r = 0, g = 0, b = 0] = value.split(/\s+/).map(Number);
  return [r, g, b];
};

/** 案件の色は紙の上で読む前提の暗い色なので、夜の地では明るさだけ持ち上げる */
const lift = (c: Rgb): Rgb => {
  const max = Math.max(c[0], c[1], c[2]) || 1;
  const up = (v: number, paper: number) => Math.round(((v * 222) / max) * 0.8 + paper * 0.2);
  return [up(c[0], PAPER[0]), up(c[1], PAPER[1]), up(c[2], PAPER[2])];
};

export type Sky = {
  /** 画面に出る色：空、地平線のもや、沖、浅瀬、線と文字 */
  sky: Rgb;
  haze: Rgb;
  sea: Rgb;
  shoal: Rgb;
  line: Rgb;
  /** 光の強さ（線形）：月（昼は日）の光、空全体の明るさ */
  moon: readonly [number, number, number];
  ambient: readonly [number, number, number];
  /** 町の灯りの強さ */
  lamp: number;
  stars: number;
  /** 海に映る月の強さ */
  glitter: number;
  /** 沖の波の、陰影の強さ */
  swell: number;
  /** 遠くの島のかすみ方 */
  fog: number;
  /** 島の色を、明るい紙の色に寄せる度合い */
  paper: number;
  /** 案件の色を、この空の上で見える色に直す */
  accent: (c: Rgb) => Rgb;
};

export const SKIES: Record<SkyName, Sky> = {
  night: {
    sky: [18, 17, 15],
    haze: [64, 57, 46],
    sea: [22, 22, 21],
    shoal: [47, 46, 41],
    line: PAPER,
    moon: [0.8, 0.76, 0.67],
    ambient: [0.07, 0.071, 0.074],
    lamp: 1,
    stars: 0.6,
    glitter: 0.12,
    swell: 2.6,
    fog: 0.45,
    paper: 0,
    accent: lift,
  },
  day: {
    sky: PAPER,
    haze: [250, 248, 243],
    sea: [203, 206, 200],
    shoal: [224, 226, 218],
    line: INK,
    moon: [1.6, 1.54, 1.42],
    ambient: [0.66, 0.66, 0.68],
    lamp: 0,
    stars: 0,
    glitter: 0.05,
    swell: 0.5,
    fog: 0.6,
    paper: 1,
    accent: (c) => c,
  },
};

const mix = (a: readonly number[], b: readonly number[], t: number) =>
  a.map((v, i) => v + (b[i] - v) * t) as [number, number, number];

/** 夜から昼へ移るあいだの空。t は 0 が夜、1 が昼。案件の色だけは、混ぜずに近いほうの空の色を使う */
export function skyAt(t: number): Sky {
  const { night, day } = SKIES;
  if (t <= 0) return night;
  if (t >= 1) return day;
  const n = (key: "lamp" | "stars" | "glitter" | "swell" | "fog" | "paper") => night[key] + (day[key] - night[key]) * t;
  const c = (key: "sky" | "haze" | "sea" | "shoal" | "line" | "moon" | "ambient") => mix(night[key], day[key], t);
  return {
    sky: c("sky"),
    haze: c("haze"),
    sea: c("sea"),
    shoal: c("shoal"),
    line: t < 0.5 ? night.line : day.line,
    moon: c("moon"),
    ambient: c("ambient"),
    lamp: n("lamp"),
    stars: n("stars"),
    glitter: n("glitter"),
    swell: n("swell"),
    fog: n("fog"),
    paper: n("paper"),
    accent: t < 0.5 ? night.accent : day.accent,
  };
}
