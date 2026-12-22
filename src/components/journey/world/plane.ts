import { C } from "./colors";
import { TAU, type Vec3 } from "./math";
import type { Mesh } from "./mesh";

/** 小さな旅客機を足す。機首が +x で、長さは 0.9。tail は尾翼の色 */
export function addPlane(m: Mesh, tail: Vec3 = C.white) {
  m.push(0, 0, 0, 0, 0.9);
  // 胴体：[位置, 太さ, 中心の高さ]
  const body: Vec3[] = [
    [-0.5, 0.005, 0.03],
    [-0.42, 0.022, 0.024],
    [-0.28, 0.045, 0.01],
    [-0.1, 0.055, 0],
    [0.28, 0.055, 0],
    [0.4, 0.046, -0.004],
    [0.47, 0.026, -0.012],
    [0.5, 0.004, -0.018],
  ];
  const seg = 12;
  for (let i = 0; i < body.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const at = (k: number, t: number): Vec3 => {
        const [x, r, z] = body[k];
        return [x, Math.cos((t / seg) * TAU) * r, Math.sin((t / seg) * TAU) * r + z];
      };
      const mid: Vec3 = [(body[i][0] + body[i + 1][0]) / 2, 0, (body[i][2] + body[i + 1][2]) / 2];
      m.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), C.white, 0, mid);
    }
  }
  /** 薄い板。前縁の付け根、前縁の先、後縁の先、後縁の付け根 */
  const plate = (p: [Vec3, Vec3, Vec3, Vec3], t: number, col: Vec3) => {
    const off = (v: Vec3, k: number): Vec3 => [v[0], v[1], v[2] + k];
    const up = p.map((v) => off(v, t / 2)) as [Vec3, Vec3, Vec3, Vec3];
    const dn = p.map((v) => off(v, -t / 2)) as [Vec3, Vec3, Vec3, Vec3];
    const mid = (i: 0 | 1 | 2) => (p[0][i] + p[1][i] + p[2][i] + p[3][i]) / 4;
    const c: Vec3 = [mid(0), mid(1), mid(2)];
    m.quad(...up, col, 0, off(c, -1));
    m.quad(...dn, col, 0, off(c, 1));
    for (let i = 0; i < 4; i++) m.quad(up[i], up[(i + 1) % 4], dn[(i + 1) % 4], dn[i], col, 0, c);
  };
  for (const s of [-1, 1]) {
    plate(
      [
        [0.12, s * 0.03, -0.015],
        [-0.16, s * 0.48, 0.03],
        [-0.235, s * 0.48, 0.03],
        [-0.1, s * 0.03, -0.015],
      ],
      0.01,
      C.white,
    );
    plate(
      [
        [-0.36, s * 0.01, 0.03],
        [-0.47, s * 0.17, 0.045],
        [-0.51, s * 0.17, 0.045],
        [-0.46, s * 0.01, 0.03],
      ],
      0.008,
      C.white,
    );
    m.push(0.02, s * 0.17, -0.04);
    m.box(-0.06, 0.06, -0.02, 0.02, -0.02, 0.02, C.steel, { bottom: true });
    m.pop();
  }
  // 垂直尾翼
  for (const s of [-1, 1]) {
    const y = s * 0.005;
    m.quad([-0.33, y, 0.045], [-0.46, y, 0.19], [-0.51, y, 0.19], [-0.47, y, 0.03], tail, 0, [-0.44, -s, 0.1]);
  }
  m.pop();
}
