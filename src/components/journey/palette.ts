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
  sky: Rgb;
  haze: Rgb;
  sea: Rgb;
  /** 岸に近い浅い海 */
  shoal: Rgb;
  land: Rgb;
  /** 陸の、光が当たる斜面と影になる斜面 */
  lit: Rgb;
  shade: Rgb;
  /** 岸の線、経線と緯線、航路、文字 */
  line: Rgb;
  /** 経線と緯線の濃さ */
  grat: number;
  /** 星の、光が当たらない側の暗さ */
  dim: number;
  stars: number;
  /** 町の灯り */
  light: Rgb;
  lightK: number;
  /** 案件の色を、この空の上で見える色に直す */
  accent: (c: Rgb) => Rgb;
};

export const SKIES: Record<SkyName, Sky> = {
  night: {
    sky: [18, 17, 15],
    haze: [46, 42, 35],
    sea: [21, 20, 18],
    shoal: [35, 33, 29],
    land: [44, 41, 35],
    lit: [96, 90, 78],
    shade: [19, 18, 16],
    line: PAPER,
    grat: 0.1,
    dim: 0.58,
    stars: 0.6,
    light: [255, 208, 138],
    lightK: 1,
    accent: lift,
  },
  day: {
    sky: PAPER,
    haze: [250, 248, 243],
    sea: [231, 226, 215],
    shoal: [241, 237, 229],
    land: [247, 244, 238],
    lit: [255, 254, 250],
    shade: [210, 203, 188],
    line: INK,
    grat: 0.12,
    dim: 0.9,
    stars: 0,
    light: INK,
    lightK: 0.62,
    accent: (c) => c,
  },
};
