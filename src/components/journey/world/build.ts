import { C } from "./colors";
import type { Label, Lamp } from "./kit";
import { RELIEF, S, type Shape } from "./land";
import { type Vec3, clamp, mix3 } from "./math";
import type { MeshData } from "./mesh";
import { PLACES, type PlaceData, type PlaceId } from "./places";

// 島 1 つを組み立てて、GPU に渡す形にする。時間がかかるので worker.ts の中で動かす

export type Order = { place: PlaceId; accent: Vec3; data: PlaceData; res: number };

export type Built = {
  shape: Shape;
  pin: Vec3;
  foot: Vec3;
  labels: Label[];
  solid: MeshData;
  glass: MeshData;
  paint: { n: number; px: Uint8Array };
  /** 地面の地の色：砂、草、岩 */
  ground: [Vec3, Vec3, Vec3];
  /** 照らす灯り。[x, y, z, 強さ] と [向き x, y, z, 投光器なら 1] */
  lampAt: Float32Array;
  lampTo: Float32Array;
  /** 灯りのにじみ。[x, y, z, 大きさ, r, g, b, 点滅の周期] */
  glows: Float32Array;
  /** 水面に筋を引く灯り。[x, y, z, 強さ, r, g, b, 0] */
  streaks: Float32Array;
  smoke: Vec3[];
  beacon: Vec3 | null;
  /** 動くもの（scenes/）に渡す、位置の控えと形 */
  marks: Record<string, number[]>;
  models: Record<string, MeshData>;
  /** 粗い起伏。遠くの島の印が、手前の山に隠れるかを調べるために使う */
  relief: Float32Array;
};

const colorOf = (lamp: Lamp): Vec3 => lamp.color ?? (lamp.cool ? [1, 0.9, 0.7] : [1, 0.58, 0.24]);

/** 近くに海がある灯りを選ぶ。強くて水に近いものから、最大 max 個 */
function nearWater(lamps: Lamp[], h: (x: number, y: number) => number, max: number) {
  const list: { lamp: Lamp; k: number }[] = [];
  for (const lamp of lamps) {
    if (lamp.I <= 0 || lamp.n || lamp.dim) continue;
    const [x, y] = lamp.p;
    let k = 0;
    for (let i = 0; i < 10; i++) {
      // 手前側（目のある側）の水ほど、筋がよく見える
      const a = -Math.PI * (0.02 + (0.96 * i) / 9);
      for (const d of [0.006, 0.016, 0.03]) if (h(x + Math.cos(a) * d, y + Math.sin(a) * d) < 0) k += 1 / (d + 0.01);
    }
    if (k > 0) list.push({ lamp, k: k * lamp.I });
  }
  return list
    .sort((a, b) => b.k - a.k)
    .slice(0, max)
    .map(({ lamp }) => lamp);
}

export function build({ place, accent, data, res }: Order): Built {
  const isle = PLACES[place](accent, res, data);
  const lit = isle.lamps.filter((lamp) => lamp.I > 0);
  const seen = isle.lamps.filter((lamp) => lamp.glow > 0 && !lamp.dim);
  const at = (i: number) => (((i + 0.5) / RELIEF) * 2 - 1) * S;
  const relief = Float32Array.from({ length: RELIEF * RELIEF }, (_, k) =>
    isle.h(at(k % RELIEF), at(Math.floor(k / RELIEF))),
  );
  return {
    shape: isle.shape,
    pin: isle.pin,
    foot: isle.foot,
    labels: isle.labels,
    solid: isle.m.data(),
    glass: isle.glass.data(),
    paint: { n: isle.paint.n, px: isle.paint.px },
    ground: [C.sand, mix3(isle.grass, accent, 0.1), C.rock],
    lampAt: Float32Array.from(lit.flatMap((lamp) => [...lamp.p, lamp.I])),
    lampTo: Float32Array.from(lit.flatMap((lamp) => [...(lamp.n ?? [0, 0, 0]), lamp.cool ? 1 : 0])),
    glows: Float32Array.from(
      seen.flatMap((lamp) => [...lamp.p, lamp.size, ...colorOf(lamp).map((v) => v * lamp.glow), lamp.blink]),
    ),
    streaks: Float32Array.from(
      nearWater(isle.lamps, isle.h, 110).flatMap((lamp) => [
        ...lamp.p,
        lamp.I * clamp(0.4 + lamp.glow * 0.6, 0, 1),
        ...colorOf(lamp),
        0,
      ]),
    ),
    smoke: isle.smoke,
    beacon: isle.beacon,
    marks: isle.marks,
    models: isle.models,
    relief,
  };
}

/** Worker から渡すときに、写さずに移すもの */
export const buffersOf = (b: Built) =>
  [b.solid, b.glass, ...Object.values(b.models)]
    .flatMap(({ pos, nrm, col }) => [pos.buffer, nrm.buffer, col.buffer])
    .concat(
      b.paint.px.buffer,
      b.lampAt.buffer,
      b.lampTo.buffer,
      b.glows.buffer,
      b.streaks.buffer,
      b.relief.buffer,
    ) as ArrayBuffer[];
