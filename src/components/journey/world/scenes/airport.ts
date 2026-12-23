import type { Marks } from ".";
import { C, hex } from "../colors";
import type { Play } from "../live";
import { DEG, type Vec2, type Vec3, clamp, cross, mad, scale, sstep } from "../math";
import { during, glide, lengthOf, onTrail, trail, wrap } from "../motion";
import { NOWHERE, type Stage } from "../stage";
import { boats, traffic } from "./common";

// 空港（Triply）。2 機が、着陸 → 誘導路 → 離陸をくり返す。
// 座標は、滑走路に沿った向きが x、奥が y。

const SIZE = 0.048; // 機体の大きさ
const GEAR = 0.0044; // 地面から機体の中心まで
const FAR = 0.52; // 降りてくる飛行機が見えはじめる、沖の遠さ
const [DOWN, EXIT, LINE] = [-0.075, 0.06, -0.145]; // 接地するところ、滑走路から出るところ、離陸を始めるところ
const BEND = 0.0085; // 曲がり角の丸み

// 1 機の時刻表：接地、離陸の位置に着く、走りだす、見えなくなる、ひと回り
const TOUCH = 5.2;
const HOLD = 28.4;
const ROLL = 30;
const END = ROLL + 9.8;
const LOOP = 46;
// 2 機目の遅れ。着陸（4〜12 秒）と離陸（25〜36 秒）で滑走路を使う時間が、2 機で重ならないのは 10.5〜13.7 秒だけ
const LATER = 12;

const RED: Vec3 = [1, 0.16, 0.1];
const GREEN: Vec3 = [0.15, 1, 0.4];
const LAMP: Vec3 = [1, 0.96, 0.86];
const YELLOW = hex("#e0b13a");
const BUS = hex("#2d5f59");
const SOCK = hex("#d8622c");
const BAGS = [hex("#a8452a"), hex("#33506e"), hex("#6d7857"), hex("#8b7a60")];

const line = (points: Vec2[]) => trail(points.flatMap(([x, y]) => [x, y, 0]));

/** 離着陸する飛行機。v は滑走路、z は地面の高さ */
function flights(v: number, z: number) {
  const taxi = v + 0.034; // 誘導路
  // 沖から降りて、誘導路で端まで戻り、また飛び立つ
  const turn = (x: number, y: number, sx: number, sy: number): Vec2[] => [
    [x - sx * BEND, y],
    [x - sx * BEND * 0.3, y - sy * BEND * 0.3],
    [x, y - sy * BEND],
  ];
  const way = line([
    [-FAR, v],
    ...turn(EXIT, v, 1, -1),
    ...turn(EXIT, taxi, 1, 1).reverse(),
    ...turn(LINE, taxi, -1, 1),
    ...turn(LINE, v, -1, -1).reverse(),
    [0.66, v],
  ]);
  const bend = lengthOf(line(turn(EXIT, v, 1, -1)));
  const across = bend * 2 + 0.034 - BEND * 2; // 滑走路と誘導路のあいだを渡る長さ
  const out = EXIT - BEND + FAR;
  const back = out + across;
  const last = back + EXIT - LINE - BEND * 2;
  const ready = last + across;
  /** 進んだ長さ、高さ、機首の角度（度） */
  const along: [number, number][] = [
    [0, 0],
    [TOUCH, DOWN + FAR],
    [TOUCH + 2.2, DOWN + FAR + 0.099],
    [TOUCH + 4.2, out - 0.004],
    [TOUCH + 6.6, back],
    [HOLD - 3.2, last],
    [HOLD, ready],
    [ROLL, ready],
    [ROLL + 1.6, ready + 0.022],
    [ROLL + 3.2, ready + 0.092],
    [ROLL + 5, ready + 0.215],
    [END, ready + 0.68],
  ];
  const height: [number, number][] = [
    [0, 0.092],
    [TOUCH - 1.2, 0.0125],
    [TOUCH, 0],
    [ROLL + 4.6, 0],
    [ROLL + 6, 0.02],
    [END, 0.15],
  ];
  const pitch: [number, number][] = [
    [0, -2],
    [TOUCH - 1.4, -1],
    [TOUCH - 0.2, 5.5],
    [TOUCH + 0.9, 0],
    [ROLL + 4, 0],
    [ROLL + 5, 11],
    [END, 13],
  ];

  return (s: Stage, name: string, t: number, clock: number) => {
    // 遠くでは、縮めて出し入れする
    const k = SIZE * sstep(0, 0.8, t) * (1 - sstep(END - 0.8, END, t));
    if (k < 0.001) return;
    const { p, dir } = onTrail(way, glide(along, t));
    const up = glide(height, t);
    const nose = glide(pitch, t) * DEG;
    const roll = up > 0.004 ? 0.05 * Math.sin(clock * 1.3) * Math.min(1, up * 30) : 0;
    // 機首、左の翼、上の向き
    const X: Vec3 = [Math.cos(dir) * Math.cos(nose), Math.sin(dir) * Math.cos(nose), Math.sin(nose)];
    const side: Vec3 = [-Math.sin(dir), Math.cos(dir), 0];
    const Y = mad(scale(side, Math.cos(roll)), cross(X, side), Math.sin(roll));
    const Z = cross(X, Y);
    const o: Vec3 = [p[0], p[1], z + GEAR + up];
    /** 機体の中の座標（長さが 0.9）を、滑走路の座標にする */
    const at = (x: number, y: number, h: number) => mad(mad(mad(o, X, x * k), Y, y * k), Z, h * k);

    s.floor = up < 0.02 && Math.abs(p[0]) < 0.19 ? z : NOWHERE; // 高く上がると、影が滑走路の外の斜面に浮いてしまう
    s.add(name, o, scale(X, k), scale(Y, k), scale(Z, k), C.white);
    // 翼の端の灯り、点滅する灯り、着陸灯
    s.glow(at(-0.19, 0.44, 0.03), 0.007, RED, 0.8);
    s.glow(at(-0.19, -0.44, 0.03), 0.007, GREEN, 0.8);
    const beat = wrap(clock, 1.3);
    if (beat < 0.09) s.glow(at(-0.46, 0, 0.06), 0.016, [1, 1, 1]);
    if (beat > 0.3 && beat < 0.39) s.glow(at(0.02, 0, 0.08), 0.014, [1, 0.3, 0.2]);
    const bright = t < TOUCH + 5 || t > HOLD;
    s.glow(at(0.42, 0, -0.05), bright ? 0.02 : 0.0135, LAMP, bright ? 0.9 : 0.315);
    if (bright && up < 0.03)
      s.decal([o[0] + X[0] * 0.05, o[1] + X[1] * 0.05, z + 0.0002], [0.03, 0.009], [1.6, 1.5, 1.3], 0.16, { rot: dir });
    // 接地したときの、タイヤの煙
    const puff = t - TOUCH;
    for (let i = 0; i < 6 && puff > 0 && puff < 1.3; i++) {
      const wheel = i % 2 ? 1 : -1;
      s.decal(
        [DOWN - 0.004 - i * 0.0028 + puff * 0.004, v + wheel * (0.0034 + puff * 0.0016), z + 0.0006 + puff * 0.001],
        [0.0036 + puff * 0.006, 0.0022 + puff * 0.004],
        [0.8, 0.8, 0.8],
        0.5 * (1 - puff / 1.3),
      );
    }
    // 離陸するときの、エンジンの火
    if (t > ROLL && t < ROLL + 5)
      for (const y of [0.17, -0.17])
        s.glow(at(-0.1, y, -0.04), 0.0075, [1, 0.6, 0.3], 0.55 * during(t, ROLL, ROLL + 1.2));
  };
}

/** 駐機場の、荷物の車とバス。同じ道をゆっくり回る */
function ramp(z: number) {
  const lane = line([
    [-0.112, 0.0455],
    [-0.0545, 0.0455],
    [-0.052, 0.043],
    [-0.052, 0.003],
    [-0.049, 0],
    [-0.011, 0],
    [-0.008, 0.003],
    [-0.008, 0.043],
    [-0.0055, 0.0455],
    [0.05, 0.0455],
    [0.053, 0.043],
    [0.053, -0.0015],
    [0.05, -0.0035],
    [-0.112, -0.0035],
    [-0.115, -0.001],
    [-0.115, 0.043],
    [-0.112, 0.0455],
  ]);
  const lap = lengthOf(lane);
  return (s: Stage, clock: number) => {
    /** 道の先頭から d のところに置く箱。up は箱の中心の高さ */
    const box = (d: number, size: Vec3, up: number, col: Vec3) => {
      const { p, dir } = onTrail(lane, wrap(d, lap));
      s.box([p[0], p[1], z + up], size, dir, col);
    };
    const lamp = (d: number) => {
      const { p } = onTrail(lane, wrap(d + 0.0024, lap));
      s.glow([p[0], p[1], z + 0.0012], 0.0046, [1, 0.92, 0.76], 0.7);
    };
    [0.02, 0.19].forEach((from, i) => {
      const d = clock * 0.0145 + from;
      box(d, [0.0036, 0.0022, 0.0016], 0.0012, YELLOW);
      box(d + 0.0004, [0.0014, 0.002, 0.0012], 0.0025, C.dark);
      lamp(d);
      for (let k = 1; k <= 3; k++) {
        const cart = d - k * 0.0046;
        box(cart, [0.0036, 0.0023, 0.0006], 0.0009, C.steel);
        if ((k + i) % 4 !== 3) box(cart + 0.0006, [0.0016, 0.0017, 0.0013], 0.0018, BAGS[(k + i) % 4]);
        if (k !== 2) box(cart - 0.001, [0.0012, 0.0015, 0.001], 0.0017, BAGS[(k * 2 + i + 1) % 4]);
      }
    });
    for (const from of [0.105, 0.3]) {
      const d = clock * 0.013 + from;
      box(d, [0.0088, 0.0029, 0.0032], 0.0022, C.white);
      box(d, [0.0082, 0.00305, 0.0011], 0.0027, BUS);
      lamp(d + 0.002);
    }
  };
}

/** 吹き流し */
function windsock(s: Stage, [x, y, z]: Vec3, clock: number) {
  s.bar([x, y, z], [x, y, z + 0.0105], 0.0004, C.steel, 0, "box");
  let from: Vec3 = [x, y, z + 0.0102];
  for (let i = 0; i < 6; i++) {
    const a = 0.35 + 0.22 * Math.sin(clock * 2.6 - i * 0.6);
    const to: Vec3 = [
      from[0] + 0.0016 * Math.cos(a),
      from[1] + 0.0011 * Math.sin(a),
      from[2] - 0.0003 - 0.0002 * Math.sin(clock * 3.3 - i),
    ];
    s.bar(from, to, 0.0017 - i * 0.00014, i % 2 ? C.white : SOCK);
    from = to;
  }
}

export function airport(marks: Marks): Play {
  const [turn, v, z] = marks.strip;
  const jet = flights(v, z);
  const cars = ramp(z);
  const road = traffic(trail(marks.road), 0.055, 0.0014, 3);
  const [rx, ry, rz] = marks.radar;
  return (s, since, clock) => {
    boats(s, marks, clock);
    road(s, clock);
    s.push(0, 0, 0, turn);
    s.floor = z;
    cars(s, clock);
    windsock(s, [0.1, v + 0.0205, z], clock);
    jet(s, "jet0", wrap(since + 2, LOOP), clock);
    jet(s, "jet1", wrap(since + 2 - LATER, LOOP), clock);
    // 進入灯。滑走路へ向かって光が流れる
    const run = wrap(clock * 1.1, 1) * 9;
    for (let i = 1; i <= 7; i++) {
      const k = clamp(1 - Math.abs(run - (8 - i)) * 1.1, 0, 1);
      if (k > 0) s.glow([-0.196 - i * 0.0135, v, 0.0076], 0.012, [1, 0.97, 0.88], k);
    }
    s.pop();
    // 管制塔の上で回るレーダー
    s.floor = NOWHERE;
    s.box([rx, ry, rz], [0.0072, 0.0007, 0.0017], clock * 1.9, C.white);
    s.box([rx, ry, rz - 0.0012], [0.0009, 0.0009, 0.0012], 0, C.steel);
  };
}
