import type { PlaceData } from ".";
import { Island } from "../kit";
import { type Vec2, type Vec3, noise, sstep } from "../math";

/** 名前だけの島。専用の島をまだ作っていない案件に使う。data.values[0] で形が変わる */
export function village(_accent: Vec3, res: number, data: PlaceData) {
  const seed = 101 + (data.values?.[0] ?? 0) * 7;
  const isle = new Island(
    {
      seed,
      blobs: [
        [0.0, 0.0, 0.165, 1.12],
        [-0.12, 0.05, 0.1, 0.72],
        [0.12, 0.03, 0.1, 0.7],
        [0.02, 0.14, 0.09, 0.42],
      ],
      hills: [
        [0.08, 0.15, 0.085, 0.048, -0.25, 0.085],
        [-0.11, 0.13, 0.06, 0.042, 0.3, 0.05],
      ],
      sites: [[0.0, -0.02, 0.09, 0.055, 0, 0.0095, 0.7]],
    },
    [0.0, -0.01, 0.075],
    [0.0, -0.01, 0.018],
    res,
  );
  const ring: Vec2[] = [
    [-0.09, -0.01],
    [-0.05, -0.05],
    [0.02, -0.06],
    [0.08, -0.03],
    [0.07, 0.02],
    [0.0, 0.035],
    [-0.06, 0.03],
  ];
  const main = isle.road([...ring, ring[0]], 0.006);
  isle.street(main, { skip: 0.1 });
  isle.posts(main, 0.022);
  const q = isle.shore(0.02, -0.06, -1.5);
  isle.road([[0.02, -0.06], q], 0.005);
  isle.pier(q[0], q[1], -1.5, 0.04);
  isle.boat(q[0] + 0.02, q[1] - 0.02, 1.4, 0.95);
  isle.boat(-0.1, -0.18, 0.3, 1.05);
  isle.forest(420, (x, y, z) => 0.2 + 0.8 * sstep(-0.1, 0.3, noise(x * 15, y * 15, seed)) * sstep(0.1, 0.055, z), {
    pine: 0.5,
  });
  return isle;
}
