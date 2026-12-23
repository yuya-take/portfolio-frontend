import type { Baked } from "./bake";
import { type Program, bindTexture } from "./gl";
import type { Vec3 } from "./math";
import { Mesh, type MeshData } from "./mesh";
import { STREAK_STEPS } from "./shaders";
import { BODY, type Batch, DECAL, SPARK, Stage } from "./stage";

// 島の上で動くもの（stage.ts に並べたもの）を描く。形ごとに 1 度の命令でまとめて描く（instancing）。

/** 島の上の動き。t はその島へ向かいはじめてからの秒数、clock はずっと進む時刻 */
export type Play = (stage: Stage, t: number, clock: number) => void;

const WHITE: Vec3 = [1, 1, 1];
const shape = (draw: (m: Mesh) => void) => {
  const m = new Mesh();
  m.dye = true;
  draw(m);
  return m.data();
};
/** どの島でも使う形。どれも 1 の大きさに収めてあり、置くときに伸び縮みさせる */
const SHAPES = {
  box: () => shape((m) => m.box(-0.5, 0.5, -0.5, 0.5, -0.5, 0.5, WHITE, { bottom: true })),
  /** 両端の丸い棒。腕や脚、胴に使う */
  limb: () =>
    shape((m) => {
      m.cyl(0, 0, -0.5, -0.38, 0.32, 0.5, 7, WHITE, { cap: false });
      m.cyl(0, 0, -0.38, 0.38, 0.5, 0.5, 7, WHITE, { cap: false });
      m.cyl(0, 0, 0.38, 0.5, 0.5, 0.32, 7, WHITE);
    }),
  ball: () => shape((m) => m.blob(0, 0, 0, 0.5, 0.5, 0.5, 9, 6, WHITE)),
  /** 小さく見えるもの用の、面の少ない球 */
  bead: () => shape((m) => m.blob(0, 0, 0, 0.5, 0.5, 0.5, 6, 4, WHITE)),
  cone: () => shape((m) => m.cyl(0, 0, -0.5, 0.5, 0.5, 0, 9, WHITE)),
  disc: () => shape((m) => m.cyl(0, 0, -0.5, 0.5, 0.5, 0.5, 14, WHITE)),
  /** 葉の茂み */
  bush: () =>
    shape((m) => m.blob(0, 0, 0, 0.42, 0.42, 0.46, 8, 6, WHITE, (i, j) => 0.84 + 0.3 * ((i * 7 + j * 5) % 3) * 0.5)),
};

type Shape = { vao: WebGLVertexArrayObject; count: number };
type List = { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; n: number };
/** 島 1 つぶんの、動くものの置き場 */
export type Troupe = {
  shapes: Map<string, Shape>;
  /** 並べた値を GPU に渡す入れ物 */
  bodies: WebGLBuffer;
  decals: List;
  glows: List;
  streaks: List;
};

export function createLive(gl: WebGL2RenderingContext) {
  const stage = new Stage();
  let packed = new Float32Array(BODY * 256);
  const make = () => gl.createBuffer() as WebGLBuffer;

  /** 4 つずつの値を、location を 1 つずつ使って読む */
  const read = (buffer: WebGLBuffer, size: number, from: number, first: number, each: boolean) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let k = 0; k * 4 < size; k++) {
      gl.enableVertexAttribArray(from + k);
      gl.vertexAttribPointer(from + k, Math.min(4, size - k * 4), gl.FLOAT, false, size * 4, first * size * 4 + k * 16);
      if (each) gl.vertexAttribDivisor(from + k, 1);
    }
  };
  const still = (data: ArrayBufferView) => {
    const b = make();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  };
  type Geometry = { buffers: WebGLBuffer[]; count: number };
  const load = ({ pos, col, nrm, count }: MeshData): Geometry => ({
    buffers: [still(pos), still(col), still(nrm)],
    count,
  });
  const common = Object.entries(SHAPES).map(([name, build]): [string, Geometry] => [name, load(build())]);

  /** 染み、にじみ、筋の置き場。each は、1 つぶんの値で四角や帯を 1 つ描くもの */
  const list = (from: number, size: number, each: boolean): List => {
    const vao = gl.createVertexArray() as WebGLVertexArrayObject;
    const buffer = make();
    gl.bindVertexArray(vao);
    if (each) {
      // 0 番が空だと遅くなる環境があるので、使わない値を入れておく
      gl.bindBuffer(gl.ARRAY_BUFFER, still(new Float32Array(64)));
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 0, 0);
    }
    read(buffer, size, from, 0, each);
    gl.bindVertexArray(null);
    return { vao, buffer, n: 0 };
  };
  const send = (into: List, batch: Batch) => {
    into.n = batch.n;
    if (!batch.n) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, into.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, batch.data.subarray(0, batch.n * batch.size), gl.STREAM_DRAW);
  };

  return {
    /** 島の分を用意する。models は、その島だけで使う形 */
    gather(models: Record<string, MeshData>): Troupe {
      const shapes = new Map<string, Shape>();
      const own = Object.entries(models).map(([name, data]): [string, Geometry] => [name, load(data)]);
      for (const [name, { buffers, count }] of [...common, ...own]) {
        const vao = gl.createVertexArray() as WebGLVertexArrayObject;
        gl.bindVertexArray(vao);
        [gl.SHORT, gl.UNSIGNED_BYTE, gl.BYTE].forEach((type, i) => {
          gl.bindBuffer(gl.ARRAY_BUFFER, buffers[i]);
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, 4, type, true, 0, 0);
        });
        shapes.set(name, { vao, count });
      }
      gl.bindVertexArray(null);
      return {
        shapes,
        bodies: make(),
        decals: list(1, DECAL, true),
        glows: list(0, SPARK, false),
        streaks: list(1, SPARK, true),
      };
    },

    /**
     * 透けないもの（動くもの、影、足もとの染み）を描く。島の地面と置いたものを描いた直後に呼ぶ。
     * 速く動くものがあれば true
     */
    perform(
      troupe: Troupe,
      baked: Baked,
      play: (stage: Stage) => void,
      day: number,
      use: { actor(): Program; cast(): Program; decal(): Program },
    ) {
      stage.clear();
      stage.day = day;
      play(stage);
      const runs: { shape: Shape; first: number; n: number }[] = [];
      let total = 0;
      for (const { n } of stage.bodies.values()) total += n;
      if (packed.length < total * BODY) packed = new Float32Array(total * BODY * 2);
      let first = 0;
      for (const [name, batch] of stage.bodies) {
        const shape = troupe.shapes.get(name);
        if (!batch.n || !shape) continue;
        packed.set(batch.data.subarray(0, batch.n * BODY), first * BODY);
        runs.push({ shape, first, n: batch.n });
        first += batch.n;
      }
      send(troupe.decals, stage.decals);
      send(troupe.glows, stage.glows);
      send(troupe.streaks, stage.streaks);
      bindTexture(gl, 0, baked.height);
      bindTexture(gl, 2, baked.light);
      bindTexture(gl, 3, baked.solid.light);

      gl.enable(gl.BLEND);
      gl.depthMask(false);
      if (troupe.decals.n) {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        use.decal();
        gl.bindVertexArray(troupe.decals.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, troupe.decals.n);
      }
      const draw = () => {
        for (const run of runs) {
          gl.bindVertexArray(run.shape.vao);
          read(troupe.bodies, BODY, 3, run.first, true);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, run.shape.count, run.n);
        }
      };
      if (runs.length) {
        gl.bindBuffer(gl.ARRAY_BUFFER, troupe.bodies);
        gl.bufferData(gl.ARRAY_BUFFER, packed.subarray(0, first * BODY), gl.STREAM_DRAW);
        // 影。同じ画素に 2 度は掛けない
        gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
        gl.enable(gl.STENCIL_TEST);
        gl.stencilFunc(gl.EQUAL, 0, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
        use.cast();
        draw();
        gl.disable(gl.STENCIL_TEST);
      }
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      if (runs.length) {
        use.actor();
        draw();
      }
      return stage.lively;
    },

    /** 灯りのにじみと、水面の筋を描く。透けるものを描く番になってから呼ぶ */
    shine({ glows, streaks }: Troupe, use: { glow(): Program; streak(): Program }) {
      if (streaks.n) {
        use.streak();
        gl.bindVertexArray(streaks.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (STREAK_STEPS + 1) * 2, streaks.n);
      }
      if (glows.n) {
        use.glow();
        gl.bindVertexArray(glows.vao);
        gl.drawArrays(gl.POINTS, 0, glows.n);
      }
    },
  };
}
