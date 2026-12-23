import type { Marks } from ".";
import { C, hex } from "../colors";
import type { Play } from "../live";
import { type Vec2, type Vec3, clamp, lerp, mix3, sstep } from "../math";
import { type Key, between, dice, follow, polar, spring, wrap } from "../motion";
import { type Look, type Pose, STAND, arms, blend, moving, person } from "../people";
import { GROUND, NOWHERE, type Stage } from "../stage";
import { boats } from "./common";

// 温室と畑（Dew）。1 人が水をやって歩くと、そのあとから芽が伸びて実や花がつく。少し先を歩くもう 1 人が、育ったものを穫る。
// 温室では、水を降らせる棒が行き来し、しおれかけた苗が立ち直る。

const H = 0.0082;
const ROW = 5.2; // 1 列に水をやる時間
const HOP = 0.7; // 次の列へ移る時間
const AHEAD = 8.5; // 穫る人が、どれだけ先を歩くか

const LEAF = [hex("#5f9a4c"), hex("#79a957"), hex("#4c8447"), hex("#8fb45c")];
const YELLOW = hex("#f0b429");
const RED = hex("#d8422c");
const PINK = [hex("#e58a8f"), hex("#f1c9a6"), hex("#c9668a")];
const HEART = hex("#b6cf7e"); // 葉物の芯
const SEEDS = hex("#5a3517"); // ひまわりの中心
const DRY = hex("#8d9a55"); // しおれかけた葉
const WET: Vec3 = [0.012, 0.009, 0.006];
const WATER: Vec3 = [0.75, 0.88, 1];
const CAN = hex("#8fa9b5"); // じょうろ
const BASKET = hex("#b98d55");

const GARDENER: Look = { top: hex("#e8e0cc"), legs: hex("#3f5f7d"), cap: hex("#d9b85f") };
const PICKER: Look = { top: hex("#b9553a"), legs: hex("#4b463c"), cap: hex("#e6d6a8") };
const FARMER: Look = { top: hex("#6f8a5a"), legs: hex("#55503f"), cap: hex("#d9b85f") };

/** 列ごとの作物。手前が低く、奥が高い */
type Kind = "leaf" | "flower" | "tomato" | "sun";
const KINDS: Kind[] = ["leaf", "flower", "leaf", "tomato", "tomato", "sun", "sun"];
/** 株の間隔 */
const APART: Record<Kind, number> = { leaf: 0.0049, flower: 0.0052, tomato: 0.0049, sun: 0.0056 };

/** 株を 1 つ描く。g は育ち具合（0〜1）、w は風の揺れ、n は株ごとの違いを決める番号 */
function crop(s: Stage, kind: Kind, [x, y, z]: Vec3, g: number, n: number, w: number) {
  if (g < 0.03) return;
  const green = LEAF[Math.floor(dice(n) * 4)];
  const a = g * (0.86 + 0.28 * dice(n + 0.5));
  const lean = w * 0.0009 * g;
  /** 葉の茂み。上へ行くほど風で傾く */
  const bush = (tall: number, up: number, wide: number, col: Vec3) =>
    s.add("bush", [x + lean * 0.5, y, z + up], [wide, 0, 0], [0, wide, 0], [lean, 0, tall], col);
  if (kind === "leaf") {
    bush(0.0034 * a, 0.0013 * a, 0.0062 * a, green);
    bush(0.003 * a, 0.0026 * a, 0.0034 * a, mix3(green, HEART, 0.5));
  } else if (kind === "tomato") {
    bush(0.0074 * a, 0.0034 * a, 0.0052 * a, green);
    // 実は、育ちきるころに青から赤へ
    const ripe = sstep(0.72, 1, g);
    for (let i = 0; i < 3 && ripe > 0; i++) {
      const p: Vec3 = [
        x - 0.0018 + dice(n * 3 + i) * 0.0036 + lean,
        y - 0.0021 * a,
        z + (0.0018 + 0.0036 * dice(n + i * 5)) * a,
      ];
      s.ball(p, 0.00085 * ripe, mix3(LEAF[1], RED, sstep(0.4, 1, ripe)), 0, "bead");
    }
  } else if (kind === "flower") {
    const open = sstep(0.6, 1, g);
    for (let i = 0; i < 3; i++) {
      const px = x + (i - 1) * 0.0016;
      const py = y + (dice(n + i) - 0.5) * 0.0022;
      const top: Vec3 = [px + lean, py, z + 0.0056 * a * (0.8 + 0.3 * dice(n + i * 9))];
      s.bar([px, py, z], top, 0.0004, green, 0, "box");
      const col = open > 0.1 ? PINK[Math.floor(dice(n + i * 7) * 3)] : green;
      s.ball(top, 0.0004 + 0.0009 * open, col, 0, "bead");
    }
    bush(0.0024 * g, 0.0009 * g, 0.0046 * g, green);
  } else {
    const h = 0.0125 * a;
    s.bar([x, y, z], [x + lean * 1.6, y, z + h], 0.0006, LEAF[2], 0, "box");
    for (const side of [-1, 1]) {
      const at = h * (side < 0 ? 0.35 : 0.57);
      const l = 0.0024 * Math.min(1, g * 1.4);
      const [long, wide]: Vec3[] = [
        [l * 1.7, 0, side * l * 0.6],
        [0, l, 0],
      ];
      s.add("ball", [x + side * l * 0.8, y, z + at + l * 0.2], long, wide, [0, 0, 0.0006], green);
    }
    // 花は、手前の空を向く円い板
    const open = sstep(0.62, 1, g);
    const face = (r: number, near: number, thick: number, col: Vec3) =>
      s.add(
        "disc",
        [x + lean * 1.6, y - 0.0004 - near, z + h + 0.0004 + near * 1.25],
        [r * 2, 0, 0],
        [0, 0.78 * r * 2, 0.62 * r * 2],
        [0, -0.62 * thick, 0.78 * thick],
        col,
      );
    const r = 0.0011 + 0.0021 * open;
    face(r, 0, 0.0006, open > 0.05 ? YELLOW : LEAF[1]);
    if (open > 0.3) face(r * 0.45, 0.0004, 0.0005, SEEDS);
  }
}

/** 畑。水をやる人と穫る人が、同じ道を時間をずらして歩く */
function field([cx, cy, cz, rot, w, d, rows]: number[]) {
  const pitch = (2 * d) / rows;
  const rowY = (i: number) => -d + pitch * (i + 0.5);
  const [x0, x1] = [-w - 0.002, w + 0.002];
  // 列の手前を、行きと帰りで向きを変えながら奥へ進む
  const keys: Key[] = [];
  for (let i = 0; i < rows; i++) {
    const t = i * (ROW + HOP);
    const y = rowY(i) - pitch / 2;
    const [a, b] = i % 2 ? [x1, x0] : [x0, x1];
    keys.push([t, a, y], [t + ROW, b, y]);
  }
  // 奥まで行ったら、畑の外を回って手前へ戻る
  const [far] = keys[keys.length - 1];
  const LOOP = far + 7;
  keys.push([far + 2.3, x1 + 0.0035, -d], [far + 2.7, x1 - 0.002, -d - 0.006], [far + 5.9, x0, -d - 0.006]);
  keys.push([LOOP, x0, rowY(0) - pitch / 2]);
  /** 列の手前を歩いている最中か（列から列へ移っているときは、手を休める） */
  const working = (t: number) => t % (ROW + HOP) < ROW && t < rows * (ROW + HOP);

  // 作物。水をもらう時刻は、列と並びで決まる
  const crops: { at: Vec3; kind: Kind; wet: number }[] = [];
  for (let i = 0; i < rows; i++) {
    const kind = KINDS[i % KINDS.length];
    for (let x = -w + 0.0034; x < w - 0.002; x += APART[kind]) {
      const u = (x - x0) / (x1 - x0);
      crops.push({ at: [x, rowY(i), 0.0014], kind, wet: i * (ROW + HOP) + (i % 2 ? 1 - u : u) * ROW });
    }
  }

  const waterer = (s: Stage, t: number, clock: number) => {
    const { x, y, dir, v, dist } = follow(keys, t, 0.12);
    const walk = moving(dist, v, H);
    const on = working(t);
    const side = Math.cos(dir) >= 0 ? 1 : -1; // 列は奥側にあるので、行きは左手、帰りは右手で持つ
    const [near, off]: Vec2[] = [
      [1.0, 0.75],
      [1.05, 0.1],
    ];
    const pose = on ? { ...walk, lean: 0.16, arms: side > 0 ? arms(near, off) : arms(off, near) } : walk;
    person(s, [x, y, 0], dir, H, GARDENER, pose, {
      hold: (left, right) => {
        const [hx, hy, hz] = side > 0 ? left : right;
        s.box([hx, hy + side * 0.03, hz - 0.1], [0.17, 0.15, 0.17], 0, CAN);
        s.bar([hx + 0.03, hy + side * 0.08, hz - 0.13], [hx + 0.08, hy + side * 0.3, hz - 0.02], 0.045, CAN);
      },
    });
    for (let i = 0; i < 14 && on; i++) {
      const a = wrap(clock * 2.6 + i / 14, 1);
      const p: Vec3 = [
        x + Math.cos(dir) * 0.001 + (dice(i + 9) - 0.5) * 0.0024 * a,
        y + 0.0026 + 0.0022 * a + dice(i * 3.7) * 0.0008,
        0.0044 - 0.0034 * a * a + 0.0004 * a,
      ];
      s.ball(p, 0.00026, WATER, 0.55, "bead");
    }
  };
  const picker = (s: Stage, t: number) => {
    const { x, y, dir, v, dist } = follow(keys, t, 0.12);
    const walk = moving(dist, v, H);
    const on = working(t) ? 1 : 0;
    const bow = on * (0.35 + 0.5 * (0.5 + 0.5 * Math.sin(t * 5.2)));
    const pick: Pose = { ...walk, lean: 0.75, low: 0.2, twist: 0, arms: arms([0.75, 0.1], [0.55, 0.5]) };
    person(s, [x, y, 0], dir, H, PICKER, blend(walk, pick, bow), {
      // 背中のかごに、穫ったものがたまっていく
      hold: () => {
        s.add("disc", [-0.25, 0, 0.38], [0.3, 0, 0], [0, 0.3, 0], [0, 0, 0.2], BASKET);
        const full = clamp(t / (rows * (ROW + HOP)), 0, 1) * 7;
        for (let i = 0; i < full; i++) {
          const p: Vec3 = [-0.25 + Math.cos(i * 2.4) * 0.08, Math.sin(i * 2.4) * 0.08, 0.5 + 0.02 * (i % 3)];
          s.ball(p, 0.055, [RED, LEAF[1], YELLOW][i % 3], 0, "bead");
        }
      },
    });
  };

  return (s: Stage, since: number, clock: number, wind: (x: number, y: number) => number) => {
    // 着いてすぐ、奥のひまわりが伸びるところを見せる
    const t = wrap(since + 4 * (ROW + HOP) + 2.4, LOOP);
    s.push(cx, cy, cz, rot);
    s.floor = cz + 0.0014;
    crops.forEach(({ at, kind, wet }, n) => {
      const age = wrap(t - wet, LOOP); // 水をもらってからの秒数
      const left = LOOP - AHEAD - age; // 穫られるまでの秒数
      // 芽から育ちきるまで 3.6 秒。穫ったあとは、少しして次の芽が出る
      const g =
        left > 0
          ? lerp(0.16, 1, spring((age - 0.15) / 3.6)) * sstep(0, 0.18, left)
          : 0.16 * sstep(AHEAD - 5.5, AHEAD - 2.5, -left);
      // 水をやった土は濃い色になり、だんだん乾く
      const damp = sstep(0, 0.25, age) * (1 - sstep(6, 15, age));
      if (damp > 0.02) s.decal([at[0], at[1], at[2] - 0.0003], [0.0042, 0.0034], WET, 0.6 * damp);
      crop(s, kind, at, g, n, wind(at[0], at[1]));
    });
    s.floor = cz;
    waterer(s, t, clock);
    picker(s, wrap(t + AHEAD, LOOP));
    s.pop();
  };
}

/** 温室。水を降らせる棒が行き来し、頭の上を通ると苗が立ち直る */
function glasshouse([hx, hy, hz, hr, L, D, eaves]: number[], list: number[]) {
  const TURN = 15; // 端から端まで動く時間
  const top = eaves * 0.93;
  const bench: { x: number; y: number; row: number; probe: number }[] = [];
  for (let i = 0; i < list.length; i += 4) {
    const [x, y, row, probe] = list.slice(i, i + 4);
    bench.push({ x, y, row, probe });
  }
  return (s: Stage, clock: number, wind: (x: number, y: number) => number) => {
    s.push(hx, hy, hz, hr);
    s.floor = NOWHERE;
    const u = wrap(clock / TURN, 2);
    const bar = lerp(-L + 0.006, L - 0.006, u < 1 ? u : 2 - u);
    s.bar([bar, -D * 0.9, top], [bar, D * 0.9, top], 0.0009, C.steel);
    for (const y of [-1, 1]) s.box([bar, y * D * 0.9, top + 0.0006], [0.003, 0.0014, 0.0016], 0, hex("#c98a3a"));
    for (let i = 0; i < 42; i++) {
      const a = wrap(clock * 1.7 + dice(i), 1);
      const x = bar + (dice(i * 3.3) - 0.5) * 0.006 * (0.4 + a);
      const y = lerp(-0.021, 0.021, dice(i * 7.1));
      s.ball([x, y, top - 0.0005 - (top - 0.008) * a * a], 0.00024, WATER, 0.6, "bead");
    }
    bench.forEach(({ x, y, row, probe }, i) => {
      // 棒が頭の上を通ってからの秒数。行きと帰りの、近いほう
      const pass = clamp((x + L - 0.006) / (2 * L - 0.012), 0, 1) * TURN;
      const age = Math.min(wrap(clock - pass, TURN * 2), wrap(clock - (TURN * 2 - pass), TURN * 2));
      const fresh = spring(age / 2.4) * (1 - 0.75 * sstep(4, 20, age));
      const k = 0.72 + 0.4 * dice(i);
      const tall = (row === 1 ? 1.55 : 1.05) * lerp(0.62, 1.12, fresh) * k;
      const wide = lerp(1.12, 1, fresh) * k;
      const sway = wind(x, y) * 0.00022;
      s.probe = probe;
      s.add(
        "bush",
        [x + sway, y, 0.0052 + 0.0036 * tall],
        [0.0068 * wide, 0, 0],
        [0, 0.0072 * wide, 0],
        [sway * 2, 0, 0.0086 * tall],
        mix3(DRY, LEAF[i % 4], lerp(0.25, 1, fresh)),
      );
      if (row === 1 && i % 2 === 0)
        s.ball([x + sway * 2, y - 0.0022, 0.0052 + 0.006 * tall], 0.0009, i % 4 ? YELLOW : RED, 0, "bead");
    });
    s.probe = -1;
    s.pop();
  };
}

/** 小さい畑。回るスプリンクラーが、弧を描いて水をまく */
function sprinkler([px, py, pz, pr, w, d, rows]: number[]) {
  return (s: Stage, clock: number, wind: (x: number, y: number) => number) => {
    s.push(px, py, pz, pr);
    s.floor = pz + 0.0014;
    let n = 400;
    for (let i = 0; i < rows; i++) {
      const y = -d + (2 * d * (i + 0.5)) / rows;
      for (let x = -w + 0.003; x < w - 0.002; x += 0.0049) {
        const g = 0.86 + 0.1 * Math.sin(clock * 0.5 + x * 60);
        crop(s, i % 2 ? "flower" : "leaf", [x, y, 0.0014], g, n++, wind(x, y));
      }
    }
    s.floor = NOWHERE;
    s.bar([0, 0, 0], [0, 0, 0.0062], 0.0007, C.steel);
    const spin = clock * 1.5;
    s.box([0, 0, 0.0063], [0.0042, 0.0006, 0.0005], spin, C.steel);
    for (const arm of [0, Math.PI])
      for (let i = 0; i < 15; i++) {
        // 口を出てからの秒数。出たときに口が向いていた方へ、まっすぐ飛ぶ
        const age = (i + wrap(clock * 14, 1)) * 0.055;
        const [x, y] = polar(spin - age * 1.5 + arm, 0.002 + age * 0.026);
        const z = 0.0064 + age * 0.019 - age * age * 0.031;
        if (z > 0.001) s.ball([x, y, z], 0.00022 + age * 0.0002, WATER, 0.6, "bead");
      }
    s.pop();
  };
}

export function greenhouse(marks: Marks): Play {
  const rows = field(marks.field);
  const house = glasshouse(marks.house, marks.bench);
  const patch = sprinkler(marks.patch);
  const [x, y, z] = marks.stand;
  return (s, since, clock) => {
    const wind = (x: number, y: number) =>
      Math.sin(clock * 1.7 + x * 90 + y * 40) + 0.5 * Math.sin(clock * 2.9 + x * 210);
    boats(s, marks, clock);
    rows(s, since, clock, wind);
    house(s, clock, wind);
    patch(s, clock, wind);
    // 農家の人が、温室の前で様子を見ている
    s.floor = GROUND;
    const nod = between(wrap(clock, 9), 2, 5, 0.6);
    person(s, [x, y, z], 1.9, H, FARMER, { ...STAND, arms: arms([1.1 * nod + 0.1, 0.2], [2.0 * nod + 0.1, 0.2]) });
  };
}
