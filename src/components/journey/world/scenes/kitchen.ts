import type { Marks } from ".";
import { C, hex } from "../colors";
import type { Play } from "../live";
import { TAU, type Vec2, type Vec3, lerp, mix3, sstep } from "../math";
import { type Key, between, dice, follow, polar, trail, wrap } from "../motion";
import { type Look, type Pose, STAND, arms, blend, moving, person } from "../people";
import { GROUND, NOWHERE, type Stage } from "../stage";
import { CLOTHES, boats, dress, stroll } from "./common";

// 煙突のある食堂（Insaporire）。料理人が石窯で焼いては台に並べ、少しずつ変えた試作が 1 皿ずつ増える。
// 給仕が店と席を行き来し、客が食べて話している。

const H = 0.0088; // 背の高さ
const BAKE = 9; // 1 枚焼く時間
const TRIP = 7.4; // 給仕が 1 往復する時間

const FIRE: Vec3 = [1, 0.42, 0.12];
const FLAME: Vec3 = [1, 0.7, 0.25];
const DOUGH = hex("#eadfc4");
const CRUST = hex("#d9a35c");
const TOPS = [hex("#c8432c"), hex("#e0b84a"), hex("#7f9a4a"), hex("#b5552f")];
const WINE = hex("#8e2f3a");
const BASKET = hex("#b98d55");

const COOK: Look = { top: C.white, legs: hex("#3d3a35"), cap: C.white };
const FARMER: Look = { top: hex("#7b8f5a"), legs: hex("#4b463c"), cap: hex("#e6d6a8") };
const SIT: Pose = { ...STAND, low: 0.95, legs: [1.25, 1.25] };
const SERVE: Pose = { ...STAND, lean: 0.3, arms: arms([1.35, 0], [0.4, 0.3]) };
const PICK: Pose = { ...STAND, lean: 0.95, low: 0.3, arms: arms([0.7, 0], [0.7, 0.2]) };

/** 菜園で摘む人の道。畝の前で止まっては、かがむ */
const ROUND: Key[] = [
  [0, -0.032, -0.0125, 1.2],
  [2.4, -0.032, -0.0125, 1.2],
  [4, -0.018, -0.0125, 1.4],
  [6.6, -0.018, -0.0125, 1.4],
  [8.4, 0.006, -0.0125, 1.5],
  [11, 0.006, -0.0125, 1.5],
  [12.6, 0.022, -0.0125, 1.7],
  [15, 0.022, -0.0125, 1.7],
  [19, -0.032, -0.0125],
];

/** テラス。客は 4 つの椅子のうちいくつかに座り、給仕が 2 人で運ぶ */
function terrace(list: number[], wall: number, accent: Vec3) {
  const door = -wall - 0.0016;
  const tables: Vec2[] = [];
  for (let i = 0; i < list.length; i += 2) tables.push([list[i], list[i + 1]]);
  const guests = tables.flatMap(([x, y], t) =>
    [0, 1, 2, 3].flatMap((i) => {
      const n = t * 4 + i;
      const a = (i / 4) * TAU + 0.5;
      const [dx, dy] = polar(a, 0.0044);
      return dice(n + 0.3) > 0.62 ? [] : [{ x: x + dx, y: y + dy, dir: a + Math.PI, n, look: dress(n) }];
    }),
  );
  const legs = mix3(accent, C.dark, 0.35);
  const waiters = [
    { order: [2, 6, 0, 8, 4], shift: 0, look: { top: hex("#efe7d6"), legs } },
    { order: [9, 3, 5, 1, 7], shift: 3.1, look: { top: hex("#d8c4a4"), legs } },
  ].map(({ order, ...rest }) => {
    // 入口 → 壁ぎわの通路 → 席の横 → 通路 → 入口
    const aisle = -0.0255;
    const keys = order.flatMap((n, i): Key[] => {
      const [x, y] = tables[n];
      const t = i * TRIP;
      const side = x < 0 ? 0.0064 : -0.0064;
      const face = side > 0 ? Math.PI : 0;
      return [
        [t, 0, door + 0.001, -Math.PI / 2],
        [t + 0.5, 0, door - 0.004],
        [t + 2.2, x + side, aisle],
        [t + 2.9, x + side, y + 0.0012, face],
        [t + 3.9, x + side, y + 0.0012, face],
        [t + 4.6, x + side, aisle],
        [t + 6.2, 0, door - 0.004],
        [t + 6.6, 0, door + 0.001],
      ];
    });
    const loop = order.length * TRIP;
    keys.push([loop, 0, door + 0.001]);
    return { ...rest, keys, loop };
  });

  return (s: Stage, since: number, clock: number) => {
    // 話しながら、ときどきグラスを上げたり、うなずいたりする
    for (const { x, y, dir, n, look } of guests) {
      const q = dice(n + 0.7) * 20;
      const sip = between(wrap(clock + q, 7 + dice(n) * 4), 1, 2.6, 0.5);
      const lean = 0.16 + 0.07 * Math.sin(clock * (1.3 + dice(n)) + q);
      const twist = 0.2 * Math.sin(clock * 0.5 + q);
      person(
        s,
        [x, y, 0],
        dir,
        H,
        look,
        { ...SIT, lean, twist, arms: arms([0.95, 0.1], [lerp(0.95, 2.05, sip), 0.1]) },
        {
          hold: (_, [hx, hy, hz]) => s.ball([hx + 0.03, hy, hz + 0.04], 0.045, WINE, 0, "bead"),
        },
      );
    }
    // 席に出ている皿
    tables.forEach(([x, y], i) => {
      for (const k of [0, 1]) {
        const [dx, dy] = polar(dice(i * 2 + k) * 6, 0.0014);
        s.disc([x + dx, y + dy, 0.004], 0.00085, 0.0003, C.white);
        s.disc([x + dx, y + dy, 0.0042], 0.00055, 0.0004, TOPS[(i + k) % 4]);
      }
    });
    // 給仕。行きは皿を持ち、帰りは手ぶら
    waiters.forEach(({ keys, shift, loop, look }, i) => {
      const t = wrap(since + shift + 1.2, loop);
      const { x, y, dir, v, dist } = follow(keys, t, 0.3);
      const at = wrap(t, TRIP);
      const full = at < 3.4;
      const walk = moving(dist, v, H);
      const carry: Pose = full ? { ...walk, arms: arms([1.5, 0.15], walk.arms[1]) } : walk;
      person(s, [x, y, 0], dir, H, look, blend(carry, SERVE, between(at, 2.95, 3.95, 0.35)), {
        hold: ([hx, hy, hz]) => {
          if (!full) return;
          s.disc([hx + 0.05, hy, hz + 0.04], 0.13, 0.03, C.white);
          s.disc([hx + 0.05, hy, hz + 0.07], 0.095, 0.05, TOPS[Math.floor(t / TRIP + i) % 4]);
        },
      });
    });
  };
}

/** 石窯と料理人：台で生地をのせる → 窯に入れる → 焼けるのを待つ → 出して台に並べる */
function bakery(s: Stage, since: number, clock: number, floor: number) {
  const t = wrap(since + 1.5, BAKE);
  const made = Math.floor((since + 1.5) / BAKE) + 2; // 着いたときには、もう 2 皿できている
  const topOf = (n: number) => TOPS[wrap(n, 4)];

  // 火。ゆらめいて、焼いているあいだは強くなる
  const roar = 0.75 + 0.35 * between(t, 2.2, 5.6, 0.6);
  s.floor = NOWHERE;
  for (let i = 0; i < 5; i++) {
    const h = (0.0017 + 0.0013 * Math.abs(Math.sin(clock * (5 + i) + i * 2))) * roar;
    const at: Vec3 = [-0.0022 + i * 0.0011, -0.0088, 0.0066 + h / 2];
    s.add("cone", at, [0.0011, 0, 0], [0, 0.0011, 0], [0, 0, h], i % 2 ? FLAME : FIRE, 1);
  }
  const lick = 0.82 + 0.18 * Math.sin(clock * 11) * Math.sin(clock * 7.3 + 1);
  s.glow([0, -0.0125, 0.0082], 0.03, FIRE, 0.75 * roar * lick);

  s.floor = floor;
  const facing = sstep(1.3, 1.9, t) * (1 - sstep(6.6, 7.2, t)); // 窯のほうを向いている度合い
  const push = between(t, 1.9, 3.0, 0.45) + between(t, 5.4, 6.4, 0.45); // 窯の奥へ差し入れる度合い
  const loaded = (t > 0.7 && t < 2.5) || (t > 5.9 && t < 7.6);
  const reach = lerp(0.24, 0.52, push);
  const wipe = between(t, 3.2, 4.6, 0.3) * (0.5 + 0.5 * Math.sin(clock * 6)); // 待つあいだ、額の汗をぬぐう
  const pose = blend(STAND, { ...STAND, lean: 0.35, legs: [0.4, -0.35] }, push);
  const tired: Pose = { ...pose, lean: 0.12, arms: arms([0.3, 0.3], [2.2, -0.4 * wipe]) };
  const at: Vec3 = [lerp(0.0105, 0, facing), -0.0225, 0];
  person(s, at, lerp(0.35, Math.PI / 2, facing), H, COOK, wipe > 0 ? tired : pose, {
    reach:
      wipe > 0
        ? undefined
        : [
            [reach, 0.05, 0.62],
            [reach - 0.2, -0.06, 0.58],
          ],
    // 長い柄のへら
    hold: ([x, y]) => {
      s.bar([x - 0.42, y - 0.02, 0.6], [x + 0.55, y + 0.02, 0.66], 0.035, C.wood);
      s.box([x + 0.68, y + 0.02, 0.67], [0.3, 0.26, 0.02], 0, C.wood);
      if (!loaded) return;
      s.disc([x + 0.68, y + 0.02, 0.695], 0.125, 0.03, t < 3 ? DOUGH : CRUST);
      s.disc([x + 0.68, y + 0.02, 0.71], 0.09, 0.02, topOf(made));
    },
  });
  // 台の上に並ぶ試作。4 皿たまったら、また 1 皿目から
  const first = made - wrap(made, 4);
  for (let n = first; n < made + (t > 7.5 ? 1 : 0); n++) {
    const x = 0.0142 + (n - first) * 0.0029;
    s.disc([x, -0.0165, 0.0044], 0.00135, 0.0004, CRUST);
    s.disc([x, -0.0165, 0.0047], 0.00095, 0.0004, topOf(n));
  }
}

/** 菜園で摘む人と、足もとのかご */
function garden(s: Stage, clock: number) {
  const { x, y, dir, v, dist } = follow(ROUND, wrap(clock, 19));
  const bow = v < 1e-4 ? 0.5 + 0.5 * Math.sin(clock * 3.4) : 0;
  person(s, [x, y, 0], dir, H, FARMER, blend(moving(dist, v, H), PICK, bow));
  s.disc([x - 0.004, y - 0.001, 0.0012], 0.0018, 0.0022, BASKET);
  TOPS.forEach((col, i) => {
    const [dx, dy] = polar(i * 1.6, 0.0009);
    s.ball([x - 0.004 + dx, y - 0.001 + dy, 0.0024], 0.0007, col, 0, "bead");
  });
}

export function kitchen(marks: Marks): Play {
  const [yx, yy, yz, yr] = marks.yard;
  const [ox, oy, , or] = marks.oven;
  const [bx, by, bz, br] = marks.beds;
  const seats = terrace(marks.tables, marks.wall[0], marks.accent as Vec3);
  const lane = trail(marks.lane);
  return (s, since, clock) => {
    boats(s, marks, clock);
    s.push(yx, yy, yz, yr);
    s.floor = yz;
    seats(s, since, clock);
    s.push(ox, oy, 0, or);
    bakery(s, since, clock, yz);
    s.pop();
    // 焼きあがりを見に来た客
    const look = arms([0.4, 0.2], [1.7 + 0.2 * Math.sin(clock * 1.3), -0.5]);
    person(s, [ox + 0.0185, oy - 0.021, 0], 2.5 + 0.1 * Math.sin(clock * 0.7), H, CLOTHES[4], { ...STAND, arms: look });
    s.pop();

    // 道を行き来する客
    s.floor = GROUND;
    stroll(s, lane, clock * 0.0085 + 0.05, 0.0085, H, CLOTHES[1], 0.0012);
    stroll(s, lane, clock * 0.0085 + 0.052, 0.0085, H * 0.95, CLOTHES[2], -0.0014);
    stroll(s, lane, clock * 0.0098 + 0.16, 0.0098, H, CLOTHES[5]);

    s.push(bx, by, bz, br);
    s.floor = bz;
    garden(s, clock);
    s.pop();
  };
}
