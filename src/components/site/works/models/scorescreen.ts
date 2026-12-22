/**
 * ScoreScreen AI の、打席の数え方と成績の式。
 * アプリの backend/app/domain/model/batting_stats.py と frontend/types/at-bat.ts・lib/format.ts に合わせている。
 */

export type Result = "1B" | "2B" | "3B" | "HR" | "SO" | "GO" | "FO" | "DP" | "BB" | "HBP" | "E" | "SH" | "SF";

export const RESULTS: { label: string; items: { id: Result; label: string }[] }[] = [
  {
    label: "安打",
    items: [
      { id: "1B", label: "一塁打" },
      { id: "2B", label: "二塁打" },
      { id: "3B", label: "三塁打" },
      { id: "HR", label: "本塁打" },
    ],
  },
  {
    label: "アウト",
    items: [
      { id: "SO", label: "三振" },
      { id: "GO", label: "ゴロ" },
      { id: "FO", label: "フライ" },
      { id: "DP", label: "併殺打" },
    ],
  },
  {
    label: "その他",
    items: [
      { id: "BB", label: "四球" },
      { id: "HBP", label: "死球" },
      { id: "E", label: "エラー" },
      { id: "SH", label: "犠打" },
      { id: "SF", label: "犠飛" },
    ],
  },
];
export const labelOf = (result: Result) =>
  RESULTS.flatMap((group) => group.items).find((item) => item.id === result)?.label ?? "";

const BASES: Partial<Record<Result, number>> = { "1B": 1, "2B": 2, "3B": 3, HR: 4 };
/** 打数に数えない結果。エラーで出塁した打席は、打数に入って安打には入らない */
const NOT_AT_BAT: readonly Result[] = ["BB", "HBP", "SH", "SF"];
/** 打球が飛ばない結果。打球の向きは付けられない */
const NO_BATTED_BALL: readonly Result[] = ["SO", "BB", "HBP"];
/** その打席で増えるアウト */
const OUTS: Partial<Record<Result, number>> = { SO: 1, GO: 1, FO: 1, DP: 2, SH: 1, SF: 1 };

export const isHit = (result: Result) => BASES[result] !== undefined;
export const hasBattedBall = (result: Result) => !NO_BATTED_BALL.includes(result);
export const outsOf = (result: Result) => OUTS[result] ?? 0;

export type Counts = Partial<Record<Result, number>>;

/** 打率・出塁率・長打率・OPS。分母が 0 のときは null（まだ計算できない） */
export function rates(counts: Counts) {
  const n = (result: Result) => counts[result] ?? 0;
  const entries = Object.entries(counts) as [Result, number][];
  const atBats = entries.reduce((sum, [result, count]) => sum + (NOT_AT_BAT.includes(result) ? 0 : count), 0);
  const hits = entries.reduce((sum, [result, count]) => sum + (isHit(result) ? count : 0), 0);
  const bases = entries.reduce((sum, [result, count]) => sum + (BASES[result] ?? 0) * count, 0);
  // 出塁率の分母には、犠飛は入り、犠打は入らない
  const chances = atBats + n("BB") + n("HBP") + n("SF");
  const avg = atBats > 0 ? hits / atBats : null;
  const obp = chances > 0 ? (hits + n("BB") + n("HBP")) / chances : null;
  const slg = atBats > 0 ? bases / atBats : null;
  return { atBats, hits, avg, obp, slg, ops: obp === null || slg === null ? null : obp + slg };
}

/** 0.312 → .312、1.25 → 1.250、計算できないときは - */
export const formatRate = (value: number | null) => (value === null ? "-" : value.toFixed(3).replace(/^0\./, "."));

/** 球場の図の大きさと形。アプリの図（components/hit-direction/FieldDiagram.tsx）と同じ座標 */
export const FIELD = { width: 300, height: 290 };
const HOME = { x: 150, y: 236 };
/** 本塁から見た角度（真上が 0、一塁側が正）と距離で、図の座標を返す */
const fromHome = (angle: number, distance: number) => {
  const rad = (angle * Math.PI) / 180;
  return { x: HOME.x + distance * Math.sin(rad), y: HOME.y - distance * Math.cos(rad) };
};
const path = (...points: { x: number; y: number }[]) => points.map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`);
const [left, right] = path(fromHome(-45, 210), fromHome(45, 210));
export const OUTFIELD_PATH = `M150 236 L${left} A210 210 0 0 1 ${right} Z`;
export const INFIELD_PATH = `M150 236 L${path(fromHome(45, 92), fromHome(0, 92 * Math.SQRT2), fromHome(-45, 92)).join(" L")} Z`;

/** 打球の向き 11 か所。内野は塁の近く、外野は本塁から同じ距離に 18° おきに並べ、捕手は本塁の下に置く */
export const DIRECTIONS = [
  { id: "LF", short: "左", name: "左翼", ...fromHome(-36, 180) },
  { id: "LC", short: "左中", name: "左中間", ...fromHome(-18, 180) },
  { id: "CF", short: "中", name: "中堅", ...fromHome(0, 180) },
  { id: "RC", short: "右中", name: "右中間", ...fromHome(18, 180) },
  { id: "RF", short: "右", name: "右翼", ...fromHome(36, 180) },
  { id: "3B", short: "三", name: "三塁", ...fromHome(-38, 92) },
  { id: "SS", short: "遊", name: "遊撃", ...fromHome(-17, 125) },
  { id: "2B", short: "二", name: "二塁", ...fromHome(17, 125) },
  { id: "1B", short: "一", name: "一塁", ...fromHome(38, 92) },
  { id: "P", short: "投", name: "投手", ...fromHome(0, 64) },
  { id: "C", short: "捕", name: "捕手", x: 150, y: 266 },
] as const;
export type Direction = (typeof DIRECTIONS)[number]["id"];
export const directionName = (id: Direction) => DIRECTIONS.find((item) => item.id === id)?.name ?? "";
