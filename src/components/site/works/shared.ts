export type Rgb = readonly [number, number, number];

export const cn = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

export const mixRgb = (from: Rgb, to: Rgb, t: number): string => {
  const k = Math.min(1, Math.max(0, t));
  return `rgb(${from.map((channel, i) => Math.round(channel + (to[i] - channel) * k)).join(" ")})`;
};

/** デモの中の小さい文字（見出しの右、注記）の大きさ */
export const SMALL = "text-[clamp(11px,1.12cqw,14.5px)]";
