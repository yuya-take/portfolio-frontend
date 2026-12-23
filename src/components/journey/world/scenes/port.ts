import type { Marks } from ".";
import { C, WARM, hex } from "../colors";
import type { Play } from "../live";
import { type Vec3, clamp, lerp, sstep } from "../math";
import { type Key, between, follow, glide, lengthOf, onTrail, trail, wrap } from "../motion";
import { type Look, type Pose, STAND, arms, blend, moving, person } from "../people";
import { NOWHERE, type Stage } from "../stage";
import { boats } from "./common";

// コンテナの港（yuya-claude-code）。必要な pack だけをプロジェクトに入れるように、
// トラックが運んできたコンテナをクレーンが船に積み、要らなくなったものは降ろして返す。

const H = 0.0072; // 背の高さ
const LOOP = 44.5; // 積んでから降ろすまでの、ひと回り
const LATER = 19; // 2 基目の遅れ。トラックどうしが道でぶつからない時間にしてある
const LANE = -0.056; // クレーンの下を通る道
const YARD = -0.0095; // 倉庫の前を通る道
const [LEFT, RIGHT, BEND] = [-0.137, 0.137, 0.012]; // 道の端と、角の丸み
const TALL = 0.0131; // コンテナの高さ
const BED = 0.0024; // トラックの荷台の高さ
const TAIL = 0.0012; // 荷台のまん中の、車の中心からのずれ
const BOX = 1 / 14; // コンテナの形の大きさ（places/port.ts で 14 倍に作ってある）

const GLASS = hex("#2b3036");
const TIRE = hex("#22211f");
const YELLOW = hex("#e0b13a");
const ORANGE = hex("#e8862e");
const CARGO = [hex("#8b7a60"), hex("#a8845a")];
const BATON: Vec3 = [1, 0.35, 0.15];
const BEACON: Vec3 = [1, 0.68, 0.15];
const VESTS: Look[] = [
  { top: ORANGE, legs: hex("#3a4450"), cap: hex("#f0d24a") },
  { top: hex("#c8d24a"), legs: hex("#4a4640"), cap: C.white },
];

/** クレーン 1 基ぶんの時刻表。台車の位置（0 = 岸、1 = 船）と、吊り具の高さ（0 = 上、1 = トラックの荷の上、-1 = 船の荷の上） */
const SLIDE: [number, number][] = [
  [0, 0],
  [4.4, 0],
  [7.4, 1],
  [12, 1],
  [14.6, 0.35],
  [15.4, 0.35],
  [17, 1],
  [21.9, 1],
  [24.9, 0],
  [LOOP, 0],
];
const DROP: [number, number][] = [
  [0, 0],
  [1.7, 1],
  [2.3, 1],
  [4.6, 0],
  [7.2, 0],
  [9.6, -1],
  [10.3, -1],
  [12.2, 0],
  [16.8, 0],
  [19.2, -1],
  [19.9, -1],
  [22.2, 0],
  [24.8, 0],
  [27.2, 1],
  [27.9, 1],
  [29.6, 0],
  [LOOP, 0],
];
/** コンテナが船の上にあるあいだと、クレーンに吊られているあいだ */
const isAboard = (t: number) => t >= 10 && t <= 19.6;
const isHung = (t: number) => (t > 2 && t < 10) || (t > 19.6 && t < 27.6);

/** 岸のコンテナを確かめて歩く人の道 */
const CHECK: Key[] = [
  [0, -0.125, -0.0405],
  [11, -0.02, -0.0405, 1.4],
  [13, -0.02, -0.0405],
  [24, -0.125, -0.0405, 1.4],
  [26, -0.125, -0.0405, 1.4],
];

function truck(s: Stage, [x, y, z]: Vec3, dir: number, col: Vec3) {
  s.push(x, y, z, dir);
  s.box([-TAIL, 0, 0.0017], [0.034, 0.0072, 0.0011], 0, C.dark);
  s.box([0.0195, 0, 0.0045], [0.0062, 0.0082, 0.0076], 0, col);
  s.box([0.0212, 0, 0.0062], [0.0032, 0.0074, 0.0026], 0, GLASS);
  for (const side of [-1, 1]) {
    for (const x of [-0.014, -0.0105, 0.012, 0.0205])
      s.add("disc", [x, side * 0.0034, 0.0012], [0.0025, 0, 0], [0, 0, 0.0025], [0, 0.0014, 0], TIRE);
    s.box([0.0228, side * 0.0028, 0.0024], [0.0004, 0.0012, 0.0008], 0, [1, 0.95, 0.82], 1);
    s.glow([0.0238, side * 0.0028, 0.0024], 0.0105, [1, 0.94, 0.8], 0.6);
    s.glow([-0.0186, side * 0.0028, 0.0024], 0.006, [1, 0.2, 0.12], 0.6);
  }
  s.decal([0.036, 0, 0.0002], [0.016, 0.0085], [1.5, 1.4, 1.2], 0.14); // 前を照らす灯り
  s.pop();
}

/** フォークリフト。荷を運んで行き、空で戻る */
function forklift(s: Stage, z: number, clock: number) {
  const t = wrap(clock, 13);
  const out = t < 6.5;
  const go = out ? sstep(0.6, 5.4, t) : 1 - sstep(7.1, 11.9, t);
  s.push(lerp(0.052, 0.112, go), -0.0225, z, out ? 0 : Math.PI);
  s.box([-0.001, 0, 0.0021], [0.0068, 0.0044, 0.0028], 0, ORANGE);
  s.box([-0.001, 0, 0.0066], [0.0048, 0.0042, 0.0005], 0, C.dark);
  for (const side of [-1, 1]) {
    for (const x of [-0.0028, 0.001])
      s.bar([x, side * 0.0018, 0.0034], [x, side * 0.0018, 0.0066], 0.00035, C.dark, 0, "box");
    s.bar([0.0031, side * 0.0012, 0.0006], [0.0031, side * 0.0012, 0.0082], 0.0005, C.steel, 0, "box");
    s.box([0.0056, side * 0.0012, 0.0012], [0.005, 0.0007, 0.0004], 0, C.steel);
  }
  if (out) CARGO.forEach((col, k) => s.box([0.0056, 0, 0.0028 + k * 0.0026], [0.0042, 0.0046, 0.0024], 0, col));
  s.glow([0.0036, 0, 0.0074], 0.008, BEACON, 0.4 + 0.4 * Math.sin(clock * 6));
  s.pop();
}

export function port(marks: Marks): Play {
  const [boom, ground, deck, ship] = marks.quay;
  const blue = marks.blue as Vec3;
  /** 岸壁の上の、x のところの光 */
  const lightAt = (x: number) => marks.apronLight[0] + 3 * Math.round(clamp((x + 0.14) / 0.01, 0, 28));

  // トラックの道。岸壁を左へ、倉庫の前を右へ回る
  const corner = (x: number, y: number, sx: number, sy: number) => [
    [x - sx * BEND, y],
    [x - sx * BEND * 0.3, y - sy * BEND * 0.3],
    [x, y - sy * BEND],
  ];
  const way = trail(
    [
      [RIGHT - BEND, LANE],
      ...corner(LEFT, LANE, -1, -1),
      ...corner(LEFT, YARD, -1, 1).reverse(),
      ...corner(RIGHT, YARD, 1, 1),
      ...corner(RIGHT, LANE, 1, -1).reverse(),
    ].flatMap(([x, y]) => [x, y, ground]),
  );
  const lap = lengthOf(way);
  /** トラックが進んだ長さ。止まる → 空で 1 周 → 止まる → 積んで 1 周 */
  const drive: [number, number][] = [
    [0, 0],
    [3.8, 0],
    [5.4, 0.03],
    [18.2, lap - 0.03],
    [19.9, lap],
    [28.4, lap],
    [30, lap + 0.03],
    [42.8, lap * 2 - 0.03],
    [LOOP, lap * 2],
  ];

  /** クレーン 1 基と、組になったトラック、コンテナ、合図を送る人 */
  const gang = (s: Stage, i: number, x: number, t: number, clock: number) => {
    const slide = glide(SLIDE, t);
    const drop = glide(DROP, t);
    const y = lerp(LANE, ship, slide);
    const hung = isHung(t);
    // 吊り具の下の面の高さ
    const high = boom - 0.0125;
    const low = (drop > 0 ? ground + BED : deck) + TALL;
    const hook = lerp(high, low, Math.abs(drop));
    const sway = hung ? 0.0006 * Math.sin(t * 2.1) * (1 - Math.abs(drop)) : 0;

    // トラック。荷台のまん中が、クレーンの真下に来るところで止まる
    s.floor = ground;
    const { p, dir } = onTrail(way, wrap(glide(drive, t) + RIGHT - BEND - x + TAIL, lap));
    s.probe = lightAt(p[0]);
    truck(s, p, dir, i ? C.white : blue);

    const box = `box${i}`;
    if (hung || isAboard(t)) {
      const z = hung ? hook - TALL : deck;
      const [under, floor] = slide > 0.5 ? [deck, deck] : [ground + BED, ground];
      // 影は、床のすぐ上にあるときだけ落とす（高く吊ると、影が海の上に浮いてしまう）
      s.floor = z - under < 0.004 ? floor : NOWHERE;
      s.probe = lightAt(x);
      s.model(box, [x + sway, hung ? y : ship, z], 0, BOX);
    } else s.model(box, [p[0] - Math.cos(dir) * TAIL, p[1] - Math.sin(dir) * TAIL, ground + BED], dir, BOX);

    // 台車、運転室、吊り具、ロープ
    s.floor = NOWHERE;
    s.box([x, y, boom - 0.0056], [0.0088, 0.0074, 0.002], 0, C.dark);
    s.box([x + 0.0042, y + 0.0056, boom - 0.0078], [0.0034, 0.0038, 0.004], 0, WARM, 0.85);
    s.box([x + sway, y, hook + 0.0008], [0.033, 0.0124, 0.0012], 0, YELLOW);
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const from: Vec3 = [x + sway + a * 0.0118, y + b * 0.0045, hook + 0.0012];
        s.bar(from, [x + a * 0.0034, y + b * 0.0026, boom - 0.0062], 0.0004, C.dark, 0, "box");
      }
    // 吊っているあいだは、黄色い灯りがまたたく
    if (hung) s.glow([x, y, hook + 0.0022], 0.012, BEACON, 0.6 + 0.35 * Math.sin(clock * 7 + i));

    // 合図を送る人。クレーンが岸で動くあいだ、光る棒を振る
    s.floor = ground;
    s.probe = lightAt(x + 0.02);
    const busy = between(t, 0.4, 5, 0.5) + between(t, 23.5, 29.5, 0.5);
    const wave = 0.9 * Math.sin(clock * 4.2);
    const signal: Pose = { ...STAND, arms: arms([1.5 + wave, 0.9], [1.2 - wave, 0.9]) };
    person(s, [x + 0.0235, LANE + 0.0085, ground], -2.2, H, VESTS[i], blend(STAND, signal, busy), {
      hold: (...hands) =>
        hands.forEach((h, n) =>
          s.bar(h, [h[0] + 0.05, h[1] + (n ? -0.08 : 0.08), h[2] + 0.2], 0.05, BATON, 0.9 * busy, "box"),
        ),
    });
    s.probe = -1;
  };

  return (s, since, clock) => {
    boats(s, marks, clock);
    marks.cranes.forEach((x, i) => gang(s, i, x, wrap(since + 0.2 - i * LATER, LOOP), clock));
    s.floor = ground;
    // 岸のコンテナを、手もとの表と見比べて歩く人
    const { x, y, dir, v, dist } = follow(CHECK, wrap(clock, 26), 0.2);
    const walk = moving(dist, v, H);
    person(
      s,
      [x, y, ground],
      dir,
      H,
      VESTS[1],
      { ...walk, arms: arms([1.25, -0.4], walk.arms[1]) },
      {
        hold: (hand) => s.box([hand[0] + 0.04, hand[1], hand[2] + 0.03], [0.03, 0.17, 0.2], 0, C.white, 0.35),
      },
    );
    forklift(s, ground, clock);
  };
}
