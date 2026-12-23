import type { Marks } from ".";
import { C, hex } from "../colors";
import type { Play } from "../live";
import { type Vec3, clamp, lerp, mix3, sstep } from "../math";
import {
  type Key,
  type Leg,
  type Trail,
  arc,
  between,
  during,
  fly,
  follow,
  lengthOf,
  onTrail,
  trail,
  turnTo,
  wrap,
} from "../motion";
import { type Look, type Pose, STAND, arms, blend, moving, person } from "../people";
import { GROUND, type Stage } from "../stage";
import { boats } from "./common";

// ゴルフ場（自己紹介）。2 人が間をあけて回る：カートで来て、ティーショット、2 打目、パットの順に打ち、カートで帰る。

const H = 0.0086; // 背の高さ
const DRIVE = 0.036; // カートの速さと、歩く速さ（1 秒あたり）
const WALK = 0.0145;
const CART = 1.7; // カートの大きさ
const BALL = 0.00095;

const TIRE = hex("#2c2a26");
const SEAT = hex("#6a6256");
const BAGS = [hex("#8a3b2c"), hex("#33506e")];
const CLOTH = hex("#d24a32");
const SIT: Pose = { ...STAND, low: 0.9, legs: [1.3, 1.3], arms: arms([1.15, -0.1], [1.15, 0.1]) };

/** クラブを振る姿勢。at は球に当たる時刻からの秒数、k は振りの大きさ（パットは小さい） */
function swing(at: number, k: number) {
  const up = sstep(-0.85, -0.3, at) * (1 - sstep(-0.24, 0, at));
  const past = sstep(0, 0.34, at);
  const a = (-2.5 * up + 2.35 * past) * k;
  const cock = (-1.35 * up + 1.2 * past) * k;
  /** 振る面（前へ傾いている）の上で、真下から angle だけ回した向きに r だけ伸ばす */
  const on = (r: number, angle: number): Vec3 => [
    0.5 * Math.cos(angle) * r,
    Math.sin(angle) * r,
    -0.866 * Math.cos(angle) * r,
  ];
  const h = on(0.36, a);
  const c = on(0.5, a + cock);
  const grip: Vec3 = [0.1 + h[0], h[1], 0.76 + h[2]];
  const tip: Vec3 = [grip[0] + c[0], grip[1] + c[1], Math.max(0.02, grip[2] + c[2])];
  const lean = lerp(0.5, 0.15, past * k);
  const pose: Pose = { ...STAND, lean, low: 0.16, twist: a * 0.32, legs: [0.12, -0.12 - 0.35 * past * k] };
  return { pose, grip, tip };
}

/** 1 打。球に当たる時刻、振りの大きさ、球の通り道 */
type Shot = { at: number; k: number; ball: Trail; legs: Leg[] };

export function golf(marks: Marks): Play {
  const rides = [0, 1, 2, 3].map((i) => trail(marks[`ride${i}`]));
  const [drive, second, putt] = ["drive", "second", "putt"].map((name) => trail(marks[name]));
  const pin = marks.pin as Vec3;
  /** 地面の点を、球の半径だけ上げる */
  const lift = (p: Vec3): Vec3 => [p[0], p[1], p[2] + BALL];

  /* ---------- 1 人が回る順番。時刻はカートがクラブハウスを出てから ---------- */
  const keys: Key[] = [];
  const carts: [from: number, to: number][] = [];
  const seats: [from: number, to: number][] = [];
  const shots: Shot[] = [];
  let end = 0; // ここまでに決めた動きが終わる時刻
  /** カートで次の場所へ。乗ってから走りだし、止まってから降りる */
  const ride = (i: number) => {
    const t = end;
    const long = lengthOf(rides[i]) / DRIVE + 1.7;
    carts.push([t + 0.45, t + long - 0.4]);
    // クラブハウスの前では、降りずに続ける
    seats.push([i === 0 ? t - 1 : t, i === 3 ? t + long + 1 : t + long]);
    end += long;
  };
  /** 降りて打ち、カートへ戻る。flight は、球の通り道の区間ごとの、かかる時間と上がる高さ。watch は見送る時間 */
  const play = (i: number, ball: Trail, k: number, watch: number, flight: [time: number, up: number][]) => {
    const t = end;
    const { p, dir } = onTrail(rides[i], lengthOf(rides[i]));
    const [from, to] = ball.at;
    const aim = Math.atan2(to[1] - from[1], to[0] - from[0]);
    const face = aim - Math.PI / 2;
    // 球は、体の前（背の高さの半分ほど先）に来る
    const [x, y] = [from[0] - Math.cos(face) * H * 0.53, from[1] - Math.sin(face) * H * 0.53];
    const beside: [number, number, number, number] = [
      p[0] - Math.sin(dir) * 0.0022,
      p[1] + Math.cos(dir) * 0.0022,
      dir,
      p[2],
    ];
    const far = Math.hypot(x - beside[0], y - beside[1]) / WALK;
    const at = t + far + 1.85;
    let start = at;
    const legs = flight.map(([time, up], n): Leg => {
      start += time;
      return [start - time, start, lift(ball.at[n]), lift(ball.at[n + 1]), up];
    });
    shots.push({ at, k, ball, legs });
    // 打ったら、球の行方を見送る
    const see = turnTo(face, aim, 0.75);
    end = at + watch + far + 0.3;
    keys.push(
      [t - 0.4, ...beside],
      [t, ...beside],
      [t + 0.1, ...beside],
      [t + 0.1 + far, x, y, face, from[2]],
      [at + 0.5, x, y, face, from[2]],
      [at + 0.51, x, y, see, from[2]],
      [at + watch, x, y, see, from[2]],
      [end - 0.3, ...beside],
      [end, ...beside],
    );
  };
  ride(0);
  play(0, drive, 1, 2.6, [
    [3.1, 0.047],
    [0.6, 0.0052],
    [0.4, 0.0014],
    [0.9, 0],
  ]);
  ride(1);
  play(1, second, 0.9, 2.2, [
    [2.5, 0.038],
    [0.35, 0.0026],
    [0.65, 0],
  ]);
  ride(2);
  play(2, putt, 0.16, 4.2, []);
  ride(3);
  const LOOP = end;
  const HOLED = shots[2].at + 2.1; // カップに入る時刻

  const cartAt = (t: number) => {
    let i = 0;
    while (i < 3 && t >= carts[i + 1][0]) i += 1;
    const u = during(t, ...carts[i]);
    // 走り出しと止まるところは、ゆっくり
    const d = lengthOf(rides[i]) * lerp(u, u * u * (3 - 2 * u), 0.55);
    const { p, dir } = onTrail(rides[i], d);
    const before = onTrail(rides[(i + 3) % 4], 9).dir;
    return { p, dir: turnTo(before, dir, clamp(d / 0.008, 0, 1)) };
  };
  /** いま球がある場所。飛んでいなければ、次に打つ人を待っている */
  const ballAt = (t: number): Vec3 | null => {
    const shot = shots.findLast(({ at }) => t >= at);
    if (!shot) return t > carts[0][1] ? lift(drive.at[0]) : null;
    if (shot.ball !== putt) return fly(shot.legs, t) ?? lift(shot.ball.at[shot.ball.at.length - 1]);
    const u = during(t, shot.at, HOLED);
    return u < 1 ? lift(onTrail(putt, lengthOf(putt) * (1 - (1 - u) ** 1.7)).p) : null;
  };

  /** カート。seat は、乗っている人が席に着いた度合い（0 = ドアの横、1 = 席）。負なら乗っていない */
  const buggy = (s: Stage, { p, dir }: { p: Vec3; dir: number }, top: Vec3, rider: Look, seat: number) => {
    s.push(p[0], p[1], p[2], dir, CART);
    s.box([0, 0, 0.0011], [0.0052, 0.0027, 0.0011], 0, C.white);
    s.box([-0.0009, 0, 0.0019], [0.0014, 0.0024, 0.0008], 0, SEAT);
    s.box([-0.0003, 0, 0.0051], [0.0042, 0.0029, 0.00035], 0, top);
    for (const side of [-1, 1]) {
      for (const x of [-0.0022, 0.0016])
        s.bar([x, side * 0.0012, 0.0016], [x, side * 0.0012, 0.005], 0.00025, C.dark, 0, "box");
      for (const x of [-0.0017, 0.0017]) s.ball([x, side * 0.0013, 0.0006], 0.0006, TIRE, 0, "bead");
      s.glow([0.0028, side * 0.0008, 0.0013], 0.0042, [1, 0.92, 0.76], 0.6);
    }
    // 後ろに積んだバッグ
    BAGS.forEach((col, i) => {
      const y = 0.0006 - i * 0.0012;
      s.bar([-0.0027, y, 0.0014], [-0.0031, y, 0.0036], 0.0009, col);
    });
    if (seat >= 0) {
      const y = lerp(0.0022 / CART, 0.0006, seat);
      const z = 0.0006 * seat + 0.0008 * Math.sin(seat * Math.PI);
      person(s, [-0.0005 * seat, y, z], 0, H / CART, rider, blend(STAND, SIT, seat));
    }
    s.pop();
  };

  const golfers: { look: Look; roof: Vec3; shift: number }[] = [
    { look: { top: C.white, legs: BAGS[1], cap: hex("#c8452f") }, roof: C.white, shift: 0 },
    { look: { top: hex("#e0a94a"), legs: hex("#d8cfbb"), cap: C.white }, roof: hex("#cfd8c2"), shift: LOOP * 0.42 },
  ];

  const player = (s: Stage, look: Look, t: number) => {
    const { x, y, z, dir, v, dist } = follow(keys, t, 0.3);
    const shot = shots.find(({ at, k }) => t > at - 1.6 && t < at + (k < 0.5 ? 0.7 : 1.5));
    if (shot && v < 1e-4) {
      // 振り抜いた形のまま、少し見送る
      const { pose, grip, tip } = swing(Math.min(t - shot.at, 0.5), shot.k);
      const hold = () => s.bar(grip, tip, 0.035, C.steel, 0.1);
      person(s, [x, y, z], dir, H, look, pose, { reach: [grip, grip], hold });
      return;
    }
    const joy: Pose = { ...STAND, bob: 0.1 * Math.abs(Math.sin(t * 8)), arms: arms([2.8, 0.4]) };
    const pose = blend(moving(dist, v, H), joy, between(t, HOLED + 0.1, HOLED + 1.8, 0.25));
    person(s, [x, y, z], dir, H, look, pose, {
      hold: (left) => s.bar(left, [left[0] + 0.28, left[1], 0.02], 0.035, C.steel),
    });
  };

  /** 打った球の弧。落ちたあと、だんだん消える */
  const trace = (s: Stage, { at, legs: [first] }: Shot, t: number) => {
    if (!first || t < at || t > first[1] + 1.2) return;
    s.lively = true;
    const [from, to, a, b, up] = first;
    const u = during(t, from, to);
    const fade = 1 - clamp((t - to) / 1.2, 0, 1);
    const col = mix3(C.white, C.dark, s.day); // 昼は、明るい芝の上でも見える濃い色にする
    for (let i = 1; i < 26; i++) {
      const size = 0.00042 * fade * (0.35 + 0.65 * (((i / 26) * u) / Math.max(u, 1e-3)));
      s.ball(arc(a, b, up, (i / 26) * u), size, col, 0.6, "bead");
    }
  };

  /** 風になびく旗。細い板を並べて、根もとから先へ波を送る */
  const flag = (s: Stage, clock: number) => {
    const n = 14;
    let from: Vec3 = [pin[0], pin[1], pin[2] + 0.0248];
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const tall = 0.0084 * (1 - u * 0.62);
      const wave = (Math.sin(clock * 5.2 - u * 5.6) * 0.0066 * (0.4 + u)) / n;
      const step: Vec3 = [0.0138 / n, wave, -0.0006 / n];
      const mid: Vec3 = [from[0] + step[0] / 2, from[1] + step[1] / 2, from[2] + step[2] / 2 - tall / 2];
      s.add("box", mid, [step[0] * 1.1, step[1], step[2]], [0, 0.0002, 0], [0, 0, tall], CLOTH, 0.25);
      from = [from[0] + step[0], from[1] + step[1], from[2] + step[2]];
    }
  };

  // 着いて少ししたら、1 人目がティーショットを打つ
  const start = shots[0].at - 3.4;

  return (s, since, clock) => {
    boats(s, marks, clock);
    s.floor = GROUND;
    for (const { look, roof, shift } of golfers) {
      const t = wrap(since + start + shift, LOOP);
      const seat = seats.find(([a, b]) => t >= a && t < b);
      buggy(s, cartAt(t), roof, look, seat ? sstep(0, 0.4, t - seat[0]) * sstep(0, 0.4, seat[1] - t) : -1);
      if (!seat) player(s, look, t);
      const ball = ballAt(t);
      if (ball) {
        s.ball(ball, BALL, C.white, 0.75);
        s.glow(ball, 0.005, [1, 0.98, 0.9], 0.4);
      }
      for (const shot of shots) trace(s, shot, t);
      // カップに入ったら、輪が広がる
      const k = during(t, HOLED, HOLED + 0.9);
      if (k > 0 && k < 1) {
        const r = 0.002 + 0.007 * k;
        s.decal([pin[0], pin[1], GROUND], [r, r], [1, 1, 0.9], 0.7 * (1 - k), { ring: 0.3 });
      }
    }
    flag(s, clock);
  };
}
