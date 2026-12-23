import type { Marks } from ".";
import { C, WARM, hex } from "../colors";
import type { Play } from "../live";
import { type Vec2, type Vec3, clamp, lerp, mix3, sstep } from "../math";
import { type Key, type Leg, between, dice, fly, follow, wrap } from "../motion";
import { type Look, type Pose, STAND, acting, arms, blend, moving, person } from "../people";
import { NOWHERE, type Stage } from "../stage";

// 球場（ScoreScreen AI）。34 秒で 4 打席をくり返す：左前安打、空振り、本塁打、遊ゴロ。
// 座標は、本塁が原点、中堅が y の向き。

const H = 0.0058; // 背の高さ
/** 打席の始まりと、ひと回りの長さ */
const [HIT, MISS, HOMER, OUT, LOOP] = [0, 9.4, 13.4, 26.4, 34.4];
/** 打席が始まってから、投げるまでと、球が届くまで */
const THROW = 1.3;
const REACH = THROW + 0.42;

const BAT = hex("#d0a468");
const SKIN: Vec3 = [0.56, 0.34, 0.21];

/** 守る人の動きと、投げる時刻・捕る時刻 */
type Fielder = { keys: Key[]; throws: number[]; catches: number[] };

export function ballpark({ field, base, crowd, accent }: Marks): Play {
  const b = base[0];
  const FIRST: Vec2 = [b, b];
  const SECOND: Vec2 = [0, b * 2];
  const THIRD: Vec2 = [-b, b];
  const BOX: Vec2 = [-0.0027, 0.0002];
  const DECK: Vec2 = [-0.0098, -0.0045];
  const BENCH: Vec2 = [-0.0152, 0.0002];
  const MOUND: Vec2 = [0, b - 0.001];
  const FENCE: Vec2 = [0.016, 0.1];

  const white: Look = { top: C.white, legs: C.white, cap: hex("#2c3a52") };
  const visitor: Look = {
    top: mix3([accent[0], accent[1], accent[2]], hex("#d9822b"), 0.45),
    legs: hex("#d8d2c4"),
    cap: hex("#5a2f16"),
  };
  const judge: Look = { top: hex("#2f3238"), legs: hex("#4a4a4a"), cap: hex("#22242a") };

  /* ---------- 球。打席ごとの区間を、ひと回りの時刻に並べる ---------- */
  const mitt: Vec3 = [0, -0.0034, 0.0032];
  const plate: Vec3 = [0.0006, 0.0012, 0.0036];
  const hand = ([x, y]: Vec2): Vec3 => [x, y, 0.0056];
  const legs: Leg[] = [];
  const add = (at: number, list: Leg[]) => {
    for (const [from, to, a, z, up] of list) legs.push([at + from, at + to, a, z, up]);
  };
  const pitch = (at: number, to: Vec3, more = 0) =>
    add(at, [[THROW, REACH + more, [0.0006, b - 0.004, 0.0062], to, 0.0005]]);
  const back = (at: number, from: number, a: Vec2) => add(at, [[from, from + 0.6, hand(a), hand(MOUND), 0.0035]]);

  // 左前安打：左翼手が拾って二塁へ返す
  const land: Vec3 = [-0.0275, 0.0545, 0.0016];
  const LEFT: Vec2 = [-0.0348, 0.0672];
  pitch(HIT, plate);
  add(HIT, [
    [REACH, REACH + 1.05, plate, land, 0.0085],
    [REACH + 1.05, REACH + 1.5, land, [-0.0318, 0.062, 0.0016], 0.003],
    [REACH + 1.5, REACH + 1.85, [-0.0318, 0.062, 0.0016], [LEFT[0], LEFT[1], 0.0016], 0.001],
    [REACH + 2.65, REACH + 3.7, hand(LEFT), hand(SECOND), 0.009],
  ]);
  back(HIT, REACH + 4.5, SECOND);
  // 空振り
  pitch(MISS, mitt, 0.07);
  back(MISS, REACH + 0.9, [0, -0.0034]);
  // 本塁打
  pitch(HOMER, plate);
  add(HOMER, [[REACH, REACH + 3.3, plate, [0.0245, 0.129, 0.004], 0.052]]);
  // 遊ゴロ
  const SHORT: Vec2 = [-0.0085, 0.0338];
  pitch(OUT, plate);
  add(OUT, [
    [REACH, REACH + 0.34, plate, [-0.0036, 0.0165, 0.0018], 0.0012],
    [REACH + 0.34, REACH + 0.9, [-0.0036, 0.0165, 0.0018], [SHORT[0], SHORT[1], 0.002], 0.0028],
    [REACH + 1.45, REACH + 2.1, hand(SHORT), hand(FIRST), 0.0028],
  ]);
  back(OUT, REACH + 3.3, FIRST);

  /* ---------- 守備 ---------- */
  const guard = (home: Vec2, moves: [at: number, list: Key[]][], o: Partial<Fielder> = {}): Fielder => {
    const face = Math.atan2(-home[1], -home[0]);
    const keys: Key[] = [[0, ...home, face]];
    for (const [at, list] of moves) for (const [t, x, y, f] of list) keys.push([at + t, x, y, f ?? face]);
    return { keys, throws: [], catches: [], ...o };
  };
  /** from に走りだし、there に着いて、until まで居て戻る */
  const go = (home: Vec2, from: number, to: number, there: Vec2, until: number, face?: number): Key[] => [
    [from, ...home],
    [to, ...there, face],
    [until, ...there],
    [until + Math.hypot(there[0] - home[0], there[1] - home[1]) / 0.0062, ...home],
  ];
  const R = REACH;
  const [first, second, short, third]: Vec2[] = [
    [b * 0.84, b * 1.24],
    [b * 0.5, b * 1.84],
    [-b * 0.5, b * 1.84],
    [-b * 0.84, b * 1.24],
  ];
  const [left, center, right]: Vec2[] = [
    [-0.037, 0.063],
    [0.001, 0.083],
    [0.037, 0.063],
  ];
  const fielders: Fielder[] = [
    guard(
      first,
      [
        [HIT, go(first, R + 0.2, R + 1.0, [b * 0.96, b * 1.04], R + 4.6)],
        [OUT, go(first, R + 0.15, R + 0.9, [b * 0.95, b * 1.03], R + 4.2)],
      ],
      { catches: [OUT + R + 2.1], throws: [OUT + R + 3.3] },
    ),
    guard(
      second,
      [
        [HIT, go(second, R + 0.2, R + 1.5, [0.0008, b * 2.03], R + 5.3)],
        [OUT, go(second, R + 0.2, R + 1.3, [0.0012, b * 2.02], R + 2.6)],
      ],
      { catches: [HIT + R + 3.7], throws: [HIT + R + 4.5] },
    ),
    guard(
      short,
      [
        [HIT, go(short, R + 0.1, R + 1.3, [-0.0195, 0.0452], R + 3.4)],
        [OUT, go(short, R + 0.05, R + 0.8, SHORT, R + 2.4)],
      ],
      { catches: [OUT + R + 0.9], throws: [OUT + R + 1.45] },
    ),
    guard(third, [[HIT, go(third, R + 0.1, R + 0.8, [-b * 0.97, b * 1.02], R + 3.8)]]),
    guard(
      left,
      [
        [HIT, go(left, R + 0.15, R + 1.75, LEFT, R + 3.5)],
        [HOMER, go(left, R + 0.5, R + 2.6, [-0.022, 0.08], R + 4.4)],
      ],
      { catches: [HIT + R + 1.85], throws: [HIT + R + 2.65] },
    ),
    guard(center, [
      [HIT, go(center, R + 0.2, R + 2.2, [-0.0195, 0.0785], R + 3.6)],
      [HOMER, go(center, R + 0.35, R + 2.7, FENCE, R + 5)],
    ]),
    guard(right, [[HOMER, go(right, R + 0.35, R + 2.5, [0.029, 0.0895], R + 5)]]),
  ];

  /* ---------- 攻撃。3 人が順に打つ ---------- */
  const lead: Vec2 = [b * 0.8, b * 1.2];
  const plateFace = 0;
  const batters: { keys: Key[]; swings: number[] }[] = [
    {
      swings: [HIT + R],
      keys: [
        [0, ...BOX, plateFace],
        [HIT + R + 0.32, ...BOX],
        [HIT + R + 2.75, b * 1.02, b * 0.98],
        [HIT + R + 3.25, b * 0.85, b * 1.22],
        [HIT + R + 4.1, ...FIRST, Math.PI * 0.75],
        [MISS + 0.3, ...FIRST, Math.PI * 0.75],
        [MISS + 1.0, ...lead, Math.PI * 1.15],
        [MISS + R + 0.6, ...lead],
        [MISS + R + 1.3, ...FIRST, Math.PI * 0.75],
        [HOMER + 0.3, ...FIRST, Math.PI * 0.75],
        [HOMER + 1.0, ...lead, Math.PI * 1.15],
        [HOMER + R + 1.2, ...lead],
        [HOMER + R + 3.1, ...SECOND],
        [HOMER + R + 5.2, ...THIRD],
        [HOMER + R + 7.3, 0, 0],
        [HOMER + R + 7.7, -0.004, -0.0032, 0.7],
        [HOMER + R + 10.1, -0.004, -0.0032],
        [HOMER + R + 11.6, ...BENCH, 0],
        [LOOP - 4.2, ...BENCH, 0],
        [LOOP - 2.6, ...DECK, 0.4],
        [LOOP - 1.6, ...DECK],
        [LOOP - 0.4, ...BOX, plateFace],
      ],
    },
    {
      swings: [MISS + R + 0.06, HOMER + R],
      keys: [
        [0, ...DECK, 0.4],
        [HIT + R + 5.2, ...DECK],
        [HIT + R + 6.8, ...BOX, plateFace],
        [HOMER + R + 0.8, ...BOX],
        [HOMER + R + 3.3, b * 1.02, b * 0.98],
        [HOMER + R + 5.5, 0, b * 2.03],
        [HOMER + R + 7.7, -b * 1.02, b * 0.98],
        [HOMER + R + 9.9, 0, 0],
        [HOMER + R + 11.4, -0.0125, -0.0028],
        [HOMER + R + 12.1, -0.0168, 0.0018, 0.2],
        [LOOP - 1.4, -0.0168, 0.0018, 0.2],
        [LOOP - 0.45, ...DECK, 0.4],
      ],
    },
    {
      swings: [OUT + R],
      keys: [
        [0, ...BENCH, 0],
        [HIT + R + 6.4, ...BENCH],
        [HIT + R + 7.6, ...DECK, 0.4],
        [HOMER + R + 9.2, ...DECK],
        [HOMER + R + 10.6, -0.0052, 0.0014, 0],
        [OUT - 0.4, -0.0052, 0.0014],
        [OUT + 0.2, ...BOX, plateFace],
        [OUT + R + 0.3, ...BOX],
        [OUT + R + 2.45, b * 1.04, b * 1.0],
        [OUT + R + 2.9, b * 1.22, b * 1.2],
        [OUT + R + 3.6, b * 1.3, b * 0.95],
        [LOOP - 1.4, 0.004, -0.0108], // 本塁の後ろを回って戻る
        [LOOP - 0.5, ...BENCH, 0],
      ],
    },
  ];

  /* ---------- 姿勢 ---------- */
  const ready: Pose = { ...STAND, lean: 0.55, low: 0.42, legs: [0.1, 0.1], arms: arms([0.75, 0.35]) }; // 捕る構え
  const set: Pose = { ...STAND, arms: arms([1.0, -0.5]) };
  const kick: Pose = {
    ...STAND,
    lean: -0.12,
    twist: -0.7,
    legs: [1.35, -0.05],
    arms: arms([1.3, -0.4]),
  };
  const stride: Pose = {
    ...STAND,
    lean: 0.1,
    low: 0.2,
    twist: -0.8,
    legs: [0.75, -0.55],
    arms: arms([1.5, 0.3], [1.9, 2.4]),
  };
  const release: Pose = {
    ...STAND,
    lean: 0.5,
    low: 0.25,
    twist: 0.35,
    legs: [0.65, -0.75],
    arms: arms([0.7, 0.6], [2.4, 0.1]),
  };
  const finish: Pose = {
    ...STAND,
    lean: 0.95,
    low: 0.25,
    twist: 0.8,
    legs: [0.5, -0.8],
    arms: arms([0.4, 0.9], [0.7, -0.6]),
  };
  const pitching: [number, Pose][] = [
    [-1.05, set],
    [-0.62, kick],
    [-0.2, stride],
    [0, release],
    [0.22, finish],
    [0.55, finish],
    [1.0, ready],
    [2.4, STAND],
  ];
  const tossing: [number, Pose][] = [
    [-0.45, STAND],
    [-0.16, { ...stride, legs: [0.5, -0.4] }],
    [0, { ...release, lean: 0.25, legs: [0.45, -0.45] }],
    [0.2, { ...finish, lean: 0.5, legs: [0.4, -0.4] }],
    [0.6, STAND],
  ];
  const catching: Pose = { ...STAND, lean: 0.35, low: 0.25, arms: arms([1.35, 0.1], [1.1, 0.2]) };
  const pickup: Pose = { ...STAND, lean: 1.1, low: 0.55, arms: arms([0.75, 0.05], [0.6, 0.1]) };
  const receive: Pose = { ...ready, lean: 0.35, low: 0.85, arms: arms([1.35, 0.1], [0.7, 0.3]) };
  const calling: Pose = { ...STAND, arms: arms([0.2, 0.4], [2.6, 0.2]) };
  const cheer = (t: number, k: number) =>
    blend(STAND, { ...STAND, bob: 0.16 * Math.abs(Math.sin(t * 7)), arms: arms([2.75, 0.5]) }, k);

  /** ゴロを拾う時刻。このときだけ、低くかがんで捕る */
  const grounders = [HIT + R + 1.85, OUT + R + 0.9];
  /** 投げている、捕っている最中なら、その姿勢 */
  const busy = (t: number, throws: number[], catches: number[]): Pose | null => {
    for (const at of throws) if (t > at - 0.45 && t < at + 0.6) return acting(tossing, t - at);
    for (const at of catches) {
      const k = between(t, at - 0.35, at + 0.45, 0.2);
      if (k > 0) return blend(STAND, grounders.includes(at) ? pickup : catching, k);
    }
    return null;
  };

  /** バットを持つ手の位置と、バットを描く関数。swing は、球に当たる時刻からの秒数。構え → 振り抜き */
  const bat = (s: Stage, swing: number) => {
    const k = sstep(-0.13, 0.16, swing);
    const load = between(swing, -0.6, 0.02, 0.25);
    const a = lerp(-2.0, 2.5, k);
    const up = (1 - k) * (0.95 + 0.12 * load);
    const grip: Vec3 = [
      Math.cos(a * 0.55) * 0.27,
      Math.sin(a * 0.55) * 0.27 - 0.02,
      lerp(0.7, 0.6, Math.sin(k * Math.PI)) + 0.06 * k,
    ];
    const tip: Vec3 = [
      grip[0] + Math.cos(a) * 0.66 * Math.cos(up),
      grip[1] + Math.sin(a) * 0.66 * Math.cos(up),
      grip[2] + 0.66 * Math.sin(up),
    ];
    return { grip, draw: () => s.bar(grip, tip, 0.075, BAT, 0.12) };
  };

  /* ---------- 観客。[x, y, z, 向き, 光を借りる点] を 1 人ずつにほどく ---------- */
  const shirts = [C.white, visitor.top, hex("#51607a"), C.wall2];
  const fans = Array.from({ length: crowd.length / 5 }, (_, i) => {
    const [x, y, z, dir, probe] = crowd.slice(i * 5, i * 5 + 5);
    const q = dice(i);
    return { x, y, z, dir, probe, q, shirt: shirts[q < 0.34 ? 0 : q < 0.62 ? 1 : q < 0.8 ? 2 : 3] };
  });
  const mates: Vec2[] = [
    [-0.0188, 0.0044],
    [-0.0212, 0.0074],
  ];

  return (s, since) => {
    // 着いて、視点が寄りはじめてから 1 球目を投げる
    const t = wrap(since - 1, LOOP);
    s.push(field[0], field[1], field[2], field[3]);
    const Z = 0.0012;
    s.floor = field[2] + Z;
    const now = [HIT, MISS, HOMER, OUT].findLast((at) => t >= at) ?? HIT;
    const round = t - now; // いまの打席が始まってからの秒数
    const party = between(t, HOMER + R + 1.4, HOMER + R + 9.6, 0.6); // 本塁打で沸いている度合い

    // 投手、捕手、球審
    const throwing = round < THROW + 2.4 ? acting(pitching, round - THROW) : null;
    const returned = busy(t, [], [HIT + R + 5.1, MISS + R + 1.5, OUT + R + 3.9]);
    person(s, [...MOUND, 0.0018], -Math.PI / 2, H, white, throwing ?? returned ?? STAND);
    const rise = sstep(R + 0.3, R + 0.7, round) * (now === MISS ? 0.6 : 1); // 打球を見て立ち上がる
    const catcher = busy(t, [MISS + R + 0.9], []) ?? blend(receive, STAND, rise);
    person(s, [0, -0.0046, Z], Math.PI / 2, H, { ...white, top: hex("#33435e") }, catcher);
    const call = between(t, MISS + R + 0.35, MISS + R + 1.3, 0.2) + between(t, OUT + R + 2.3, OUT + R + 3.4, 0.2);
    const watch = blend({ ...ready, low: 0.3 }, STAND, sstep(R + 0.2, R + 0.5, round));
    person(s, [0.0006, -0.0078, Z], Math.PI / 2, H, judge, blend(watch, calling, call));

    // 野手。投球に合わせて構える
    const wait = blend(STAND, ready, between(round, THROW - 0.5, R + 0.4, 0.25));
    for (const { keys, throws, catches } of fielders) {
      const at = follow(keys, t);
      person(s, [at.x, at.y, Z - 0.0002], at.dir, H, white, busy(t, throws, catches) ?? moving(at.dist, at.v, H, wait));
    }

    // 打者と走者
    for (const { keys, swings } of batters) {
      const at = follow(keys, t);
      const next = swings.find((w) => t < w + 0.32 && t > w - 8);
      const inBox = Math.hypot(at.x - BOX[0], at.y - BOX[1]) < 0.0004 && next !== undefined;
      const onDeck = Math.hypot(at.x - DECK[0], at.y - DECK[1]) < 0.0004;
      if (inBox) {
        const { grip, draw } = bat(s, t - next);
        const k = sstep(-0.13, 0.12, t - next);
        const pose: Pose = {
          ...STAND,
          lean: 0.16,
          low: 0.24,
          twist: lerp(-0.45, 0.7, k),
          legs: [0.35, -0.3],
          arms: STAND.arms,
        };
        person(s, [at.x, at.y, Z], at.dir, H, visitor, pose, { reach: [grip, grip], hold: draw });
      } else if (onDeck) {
        // 次の打者は、素振りをして待つ
        const { grip, draw } = bat(s, wrap(t, 2.6) - 1.6);
        person(
          s,
          [at.x, at.y, Z],
          at.dir,
          H,
          visitor,
          { ...STAND, low: 0.15, lean: 0.1 },
          { reach: [grip, grip], hold: draw },
        );
      } else person(s, [at.x, at.y, Z], at.dir, H, visitor, at.v > 0.0004 ? moving(at.dist, at.v, H) : cheer(t, party));
    }
    mates.forEach(([x, y], i) => person(s, [x, y, Z], -0.4 + i * 0.2, H, visitor, cheer(t + i * 0.3, party)));

    // 球。通った跡を、だんだん小さくなる点で残す（昼は、明るい芝の上でも見える濃い色にする）
    const ball = fly(legs, t);
    if (ball) {
      s.lively = true;
      s.floor = field[2] + 0.0008;
      s.ball(ball, 0.00085, C.white, 0.9);
      s.glow(ball, 0.0075, [1, 0.96, 0.86], 0.55);
    }
    for (let i = 1; i <= 16; i++) {
      const p = fly(legs, t - i * 0.045);
      if (p) s.ball(p, 0.00052 * (1 - i / 17), mix3(WARM, C.dark, s.day), 0.8, "bead");
    }

    // 観客。ふだんは時々動き、本塁打で立ち上がって、波のように沸く
    s.floor = NOWHERE;
    fans.forEach(({ x, y, z, dir, probe, q, shirt }, i) => {
      const wave = Math.max(0, Math.sin(t * 3.4 - (i / fans.length) * 26)) ** 3;
      const calm = Math.max(0, Math.sin(t * 1.3 + q * 40) - 0.92) * 3;
      const hop = lerp(calm, 0.35 * Math.abs(Math.sin(t * 6 + q * 9)) + 0.9 * wave, party);
      const up = z + 0.0011 + hop * 0.0011;
      s.probe = probe;
      s.box([x, y, up], [0.0011, 0.0015, 0.0022 + hop * 0.0005], dir, shirt);
      s.ball([x, y, up + 0.0016 + hop * 0.0003], 0.00058, SKIN, 0, "bead");
    });
    s.probe = -1;
    // 沸いているあいだ、写真を撮る光がまたたく
    for (let i = 0; i < 10 && party > 0; i++) {
      const at = t * 5 + i * 0.37;
      const beat = Math.floor(at);
      if (dice(beat + i * 7) < 0.45) continue;
      const { x, y, z } = fans[Math.floor(dice(beat * 13 + i * 71) * fans.length)];
      s.glow([x, y, z + 0.003], 0.013, [0.9, 0.95, 1], 1.5 * party * clamp(1 - (at - beat) * 2.2, 0, 1));
    }
    s.pop();
  };
}
