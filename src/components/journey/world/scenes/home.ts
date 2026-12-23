import type { Marks } from ".";
import { C, WARM, hex } from "../colors";
import type { Play } from "../live";
import { TAU, type Vec3, clamp, lerp, sstep } from "../math";
import { type Trail, dice, lengthOf, onTrail, trail, wrap } from "../motion";
import { GROUND, NOWHERE, type Stage } from "../stage";
import { boats, dress, sail, stroll, traffic } from "./common";

// 港町（出発地とお問い合わせ）。岸壁の通りを路面電車が往復し、漁船が入り江を回り、かもめが飛ぶ。
// 時計塔の針は、見ている人の時刻を指す。

const H = 0.0062; // 背の高さ
const SPEED = 0.017; // 電車の速さ
const REST = 3.2; // 端の停留所で休む時間
const CAR = 0.0128; // 1 両の長さ

const BODY = hex("#2f6b5c");
const ROOF = hex("#e6dfcf");
const SEA = hex("#7d8f96");
const INK: Vec3 = [0.02, 0.018, 0.016];

/** 2 両つないだ路面電車。線路の端から端まで行っては戻る */
function tram(track: Trail) {
  const long = lengthOf(track) - CAR * 2.3;
  const ride = long / SPEED;
  return (s: Stage, clock: number) => {
    const t = wrap(clock, (ride + REST) * 2);
    const u = t < ride + REST ? clamp(t / ride, 0, 1) : 1 - clamp((t - ride - REST) / ride, 0, 1);
    const d = CAR * 0.6 + long * lerp(u, u * u * (3 - 2 * u), 0.25);
    s.floor = GROUND;
    for (const [i, from] of [d, d + CAR * 1.06].entries()) {
      const [a, b] = [onTrail(track, from).p, onTrail(track, from + CAR * 0.8).p];
      const dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
      s.push((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, dir);
      s.box([0, 0, 0.0004], [CAR * 0.7, 0.003, 0.0008], 0, C.dark);
      s.box([0, 0, 0.0014], [CAR * 0.94, 0.0042, 0.0018], 0, BODY);
      s.box([0, 0, 0.0032], [CAR * 0.94, 0.004, 0.0019], 0, WARM, 0.9);
      s.box([0, 0, 0.0045], [CAR * 0.97, 0.0045, 0.0008], 0, ROOF);
      for (let k = 0; k <= 5; k++) s.box([(k / 5 - 0.5) * CAR * 0.92, 0, 0.0032], [0.0006, 0.0043, 0.002], 0, BODY);
      // 集電器
      s.bar([-0.001, 0, 0.0049], [0.0008, 0, 0.0066], 0.0003, C.dark, 0, "box");
      s.bar([0.0008, -0.0014, 0.0066], [0.0008, 0.0014, 0.0066], 0.0003, C.dark, 0, "box");
      for (const y of [-0.0036, 0.0036]) s.glow([0, y, 0.0032], 0.017, [1, 0.7, 0.4], 0.24);
      s.glow([(i ? 1 : -1) * CAR * 0.49, 0, 0.0016], 0.0095, [1, 0.95, 0.82], 0.7);
      s.pop();
    }
  };
}

/** かもめ。入り江の上を回りながら、羽ばたいては滑る */
function gull(s: Stage, i: number, clock: number) {
  const q = dice(i) * 10;
  const a = clock * (0.26 + 0.05 * dice(i + 3)) + q;
  const r = 0.034 + 0.028 * dice(i + 5);
  const x = -0.012 + 0.05 * (dice(i + 8) - 0.5) + Math.cos(a) * r * 1.5;
  const z = 0.04 + 0.018 * dice(i + 9) + 0.005 * Math.sin(a * 2.3 + q);
  s.push(x, -0.085 + Math.sin(a) * r, z, Math.atan2(Math.cos(a), -Math.sin(a) * 1.5), 0.0052);
  s.add("bead", [0, 0, 0], [0.75, 0, 0], [0, 0.2, 0], [0, 0, 0.2], C.white, 0.12);
  const flap = 0.55 * Math.sin(clock * 11 + q) * sstep(-0.2, 0.5, Math.sin(clock * 0.9 + q)) + 0.18;
  const [c, n] = [Math.cos(flap), Math.sin(flap)];
  for (const side of [1, -1]) {
    // 翼の付け根のほうと、先のほう
    const up: Vec3 = [0, -n * side * 0.03, c * 0.03];
    s.add("box", [0.04, side * c * 0.42, n * 0.42], [0.26, 0, 0], [0, side * c * 0.84, n * 0.84], up, C.white, 0.12);
    const tip: Vec3 = [-0.02, side * c * 0.95, n * 0.95 - 0.03];
    s.add("box", tip, [0.18, 0, 0], [-0.1, side * c * 0.36, n * 0.2], [0, 0, 0.03], C.steel, 0.1);
  }
  s.pop();
}

/** 時計塔の針。4 つの面とも、見ている人の時刻を指す */
function hands(s: Stage, [x, y, z]: number[]) {
  const now = new Date();
  const minute = now.getMinutes() / 60;
  const hour = ((now.getHours() % 12) + minute) / 12;
  for (let k = 0; k < 4; k++) {
    s.push(x, y, z, (k / 4) * TAU);
    for (const [turn, long, thick] of [
      [hour, 0.0013, 0.0004],
      [minute, 0.002, 0.0003],
    ]) {
      const tip: Vec3 = [Math.sin(turn * TAU) * long, -0.00445, Math.cos(turn * TAU) * long];
      s.bar([0, -0.00445, 0], tip, thick, INK, 0, "box");
    }
    s.pop();
  }
}

export function home(marks: Marks): Play {
  const cars = tram(trail(marks.tram));
  const street = traffic(trail(marks.street), 0.12, 0.0013, 5);
  const walk = trail(marks.walk, marks.walkLight);
  const [inner, outer] = [trail(marks.sail0), trail(marks.sail1)];
  // 岸壁を散歩する人。歩く速さ、歩きはじめの場所、服、道のまん中からのずれ
  const people = Array.from({ length: 9 }, (_, i) => ({
    v: 0.0052 + 0.0018 * dice(i + 60),
    from: dice(i + 70) * lengthOf(walk) * 2,
    look: dress(i + 80),
    side: (i % 3) * 0.0011 - 0.0011,
  }));
  return (s, _since, clock) => {
    boats(s, marks, clock);
    sail(s, inner, wrap(clock * 0.0125 + 0.02, lengthOf(inner)), 1.15, C.white, clock, 91);
    sail(s, outer, wrap(clock * 0.0155 + 0.36, lengthOf(outer)), 1.5, SEA, clock, 57);
    cars(s, clock + 6);
    street(s, clock);
    s.floor = GROUND;
    for (const { v, from, look, side } of people) stroll(s, walk, clock * v + from, v, H, look, side);
    s.floor = NOWHERE;
    for (let i = 0; i < 6; i++) gull(s, i, clock);
    hands(s, marks.clock);
  };
}
