import type { Rgb, Sky } from "../palette";
import { type Baked, type Grid, type Tier, createBaker } from "./bake";
import type { Built } from "./build";
import { type Buffers, Program, bindTexture, mipmap, target, texture, vertices } from "./gl";
import { S } from "./land";
import { type Troupe, createLive } from "./live";
import { type Vec3, dot, toLinear } from "./math";
import { Mesh } from "./mesh";
import { addPlane } from "./plane";
import * as glsl from "./shaders";
import type { Stage } from "./stage";

// 星と島を描く。島は add() で渡されたあと、work() のたびに少しずつ下ごしらえが進み、終わったものから描かれる。

/** 島を置く場所。中心の向きと、そこでの右と前 */
export type Spot = { C: Vec3; E1: Vec3; E2: Vec3 };

export type View = Spot & {
  /** 視点の位置と向き */
  pos: Vec3;
  r: Vec3;
  u: Vec3;
  f: Vec3;
  /** 画角の半分の tan と、画面の中心からのずらし（画面の高さの半分 = 1） */
  tan: number;
  sx: number;
  sy: number;
  sun: Vec3;
  /** 波や煙の時刻（秒） */
  time: number;
  /** 帯の上で視点がいる角度。波の模様をここに合わせる */
  belt: number;
  /** これより遠くは、もやがかかる */
  clear: number;
  sky: Sky;
  /** 描く島の番号と、灯りがついている度合い、海に沈んでいる深さ、島の上で動くものを並べる関数 */
  isles: { id: number; seen: number; sink: number; play: ((stage: Stage) => void) | null }[];
  craft: Craft | null;
  /** 灯台の光の向き */
  beam: number;
};
export type Craft = { turn: Float32Array; at: Vec3; up: Vec3; size: number };

export type World = {
  resize(w: number, h: number): void;
  /** 島を加える。下ごしらえは、加えた順に work() で進む */
  add(id: number, built: Built, spot: Spot): void;
  /** 下ごしらえを少し進める。残りがあれば true。毎フレーム 1 度ずつ呼ぶ */
  work(): boolean;
  has(id: number): boolean;
  /** 描けたら true。シェーダーの準備ができるまでは何もしない */
  draw(view: View): boolean;
  /** いちばん手前の島に、球のように速く動くものがあるか */
  readonly lively: boolean;
};

const NEAR = 0.02;
const FAR = 6;

/** 画面に出したい色から、明るさをならす前（tone の前）の値を逆算する */
const untone = (c: Rgb): Vec3 => {
  const f = (v: number) => {
    const y = toLinear(v / 255);
    const b = 1 - 0.62 * y;
    return (Math.sqrt(b * b + 0.48 * y) - b) / 0.24;
  };
  return [f(c[0]), f(c[1]), f(c[2])];
};

/** WebGL2 が使えないとき（または、光を焼き付ける形式が使えないとき）は null */
export function createWorld(canvas: HTMLCanvasElement, tier: Tier): World | null {
  const context = canvas.getContext("webgl2", {
    alpha: false,
    antialias: true,
    depth: true,
    stencil: true,
    powerPreference: "high-performance",
  });
  if (!context) return null;
  const gl: WebGL2RenderingContext = context;
  if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return null;
  const parallel = gl.getExtension("KHR_parallel_shader_compile");

  const make = (vs: string, fs: string, units: Record<string, number> = {}) => new Program(gl, vs, fs, units);
  const P = {
    sky: make(glsl.FULL, glsl.SKY_FS, { tWave: 4 }),
    land: make(glsl.LAND_VS, glsl.LAND_FS, { tH: 0, tColor: 1, tLight: 2, tWave: 4, tGrain: 5 }),
    props: make(glsl.PROPS_VS, glsl.PROPS_FS, { tLight: 2 }),
    actor: make(glsl.ACTOR_VS, glsl.PROPS_FS, { tH: 0, tLight: 2, tSolid: 3 }),
    cast: make(glsl.CAST_VS, glsl.CAST_FS, { tH: 0, tLight: 2, tSolid: 3 }),
    decal: make(glsl.DECAL_VS, glsl.DECAL_FS, { tH: 0, tLight: 2, tSolid: 3 }),
    glass: make(glsl.GLASS_VS, glsl.GLASS_FS),
    glow: make(glsl.GLOW_VS, glsl.GLOW_FS),
    streak: make(glsl.STREAK_VS, glsl.STREAK_FS, { tWave: 4 }),
    smoke: make(glsl.SMOKE_VS, glsl.SMOKE_FS, { tGrain: 5 }),
    beam: make(glsl.BEAM_VS, glsl.BEAM_FS),
    plane: make(glsl.PLANE_VS, glsl.PLANE_FS),
    nav: make(glsl.NAV_VS, glsl.GLOW_FS),
  };
  const waves = make(glsl.FULL, glsl.WAVES);
  const grain = make(glsl.FULL, glsl.GRAIN);

  // 地面の網。どの島でも同じものを使い、高さはシェーダーが表から読む
  const grids = new Map<number, Grid>();
  for (const stride of tier.strides) {
    const n = Math.ceil(tier.land / stride) + 1;
    const at = new Uint16Array(n * n * 2);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) at.set([i, j], (j * n + i) * 2);
    const index = new Uint32Array((n - 1) * (n - 1) * 6);
    let k = 0;
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i;
        index.set(
          (i + j) % 2 ? [a, a + 1, a + n + 1, a, a + n + 1, a + n] : [a, a + 1, a + n, a + 1, a + n + 1, a + n],
          k,
        );
        k += 6;
      }
    }
    const grid = vertices(gl, [{ data: at, attrs: [{ loc: 0, size: 2, type: gl.UNSIGNED_SHORT }] }], index);
    grids.set(stride, { ...grid, count: index.length });
  }
  // 頂点のデータが要らない描画で使う。0 番が空だと遅くなる環境があるので、使わない値を入れておく
  const empty = vertices(gl, [{ data: new Uint8Array(64), attrs: [{ loc: 0, size: 1, type: gl.UNSIGNED_BYTE }] }]).vao;
  const baker = createBaker(gl, tier, grids, empty);
  const live = createLive(gl);
  let lively = false;

  // 飛行機
  const model = new Mesh();
  addPlane(model);
  const body = model.data();
  const plane: Buffers = vertices(gl, [
    { data: body.pos, attrs: [{ loc: 0, size: 4, type: gl.SHORT, normalized: true }] },
    { data: body.col, attrs: [{ loc: 1, size: 4, type: gl.UNSIGNED_BYTE, normalized: true }] },
    { data: body.nrm, attrs: [{ loc: 2, size: 4, type: gl.BYTE, normalized: true }] },
  ]);
  const frame = new Float32Array(14 * 4);
  const block = gl.createBuffer();
  gl.bindBuffer(gl.UNIFORM_BUFFER, block);
  gl.bufferData(gl.UNIFORM_BUFFER, frame.byteLength, gl.DYNAMIC_DRAW);

  // 組み立てた形（built）は大きいので、下ごしらえが終わったら手放す
  type Isle = { spot: Spot; foot: Vec3; beacon: Vec3 | null; baked: Baked | null; troupe: Troupe };
  const isles = new Map<number, Isle>();
  const queue: { isle: Isle; steps: Generator<void, Baked> }[] = [];
  // 1 度に進める歩数。GPU が次のフレームまでに終えられる量に合わせて、増やしたり減らしたりする
  let pace = 8;
  let sent: { fence: WebGLSync | null; frames: number } | null = null;
  let tiles: { wave: WebGLTexture; grain: WebGLTexture } | null = null;
  let W = 1;
  let H = 1;

  /** くり返して並べる模様を作る */
  function tile(program: Program, size: number, as: readonly [number, number, number]) {
    const t = texture(gl, { w: size, h: size, as, repeat: true });
    const fb = target(gl, t);
    gl.viewport(0, 0, size, size);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(empty);
    program.use();
    gl.uniform1f(program.u("uSize"), size);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.deleteFramebuffer(fb);
    mipmap(gl, t);
    return t;
  }

  /** 画面に入りうるか。星の裏側と、視野の外の島は描かない */
  function inView(spot: Spot, view: View) {
    const d = Math.hypot(...view.pos);
    const reach = Math.acos(1 / d) + Math.acos(1 / 1.12) + 0.28;
    if (Math.acos(Math.min(1, dot(view.pos, spot.C) / d)) > reach) return false;
    const v: Vec3 = [spot.C[0] - view.pos[0], spot.C[1] - view.pos[1], spot.C[2] - view.pos[2]];
    const z = dot(v, view.f);
    const R = 0.34;
    if (z < -R) return false;
    const x = Math.abs(dot(v, view.r) / view.tan + view.sx * z);
    const y = Math.abs(dot(v, view.u) / view.tan + view.sy * z);
    return x < (W / H) * Math.max(z, 0) + (R / view.tan) * 1.8 && y < Math.max(z, 0) + (R / view.tan) * 1.8;
  }

  function send(view: View) {
    const { sky } = view;
    const put = (i: number, v: readonly number[], w: number) => frame.set([v[0], v[1], v[2], w], i * 4);
    put(0, view.pos, view.tan);
    put(1, view.r, W / H);
    put(2, view.u, view.sx);
    put(3, view.f, view.sy);
    put(4, view.sun, view.time);
    frame.set([W, H, NEAR, FAR], 20);
    put(6, untone(sky.sky), sky.stars);
    put(7, untone(sky.haze), view.clear);
    put(8, untone(sky.sea), sky.glitter);
    put(9, untone(sky.shoal), sky.fog);
    put(10, untone(sky.line), 1);
    put(11, sky.moon, sky.lamp);
    put(12, sky.ambient, sky.paper);
    frame.set([Math.cos(view.belt), Math.sin(view.belt), view.belt, sky.swell], 52);
    gl.bindBuffer(gl.UNIFORM_BUFFER, block);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, frame);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, block);
  }

  return {
    resize(w, h) {
      W = w;
      H = h;
    },
    add(id, built, spot) {
      const { foot, beacon, models } = built;
      const isle: Isle = { spot, foot, beacon, baked: null, troupe: live.gather(models) };
      isles.set(id, isle);
      queue.push({ isle, steps: baker.bake(built) });
    },
    has: (id) => isles.get(id)?.baked != null,
    work() {
      if (!queue.length) return false;
      if (!baker.programs.every((p) => p.ready(parallel))) return true;
      if (sent) {
        // 前に渡したぶんがまだ終わっていなければ、待つ
        sent.frames += 1;
        const { fence } = sent;
        if (fence && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return true;
        gl.deleteSync(fence);
        pace = sent.frames <= 1 ? Math.min(48, pace * 1.5) : Math.max(2, (pace / sent.frames) * 1.2);
      }
      for (let i = 0; i < pace && queue.length; i++) {
        const { done, value } = queue[0].steps.next();
        if (!done) continue;
        queue[0].isle.baked = value;
        queue.shift();
      }
      sent = queue.length ? { fence: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), frames: 0 } : null;
      gl.flush();
      if (!queue.length) baker.rest();
      return queue.length > 0;
    },
    draw(view) {
      if (!tiles) {
        if (![...Object.values(P), waves, grain].every((p) => p.ready(parallel))) return false;
        tiles = {
          wave: tile(waves, 256, [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT]),
          grain: tile(grain, 256, [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE]),
        };
      }
      send(view);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      bindTexture(gl, 4, tiles.wave);
      bindTexture(gl, 5, tiles.grain);

      gl.bindVertexArray(empty);
      P.sky.use();
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      const shown = view.isles.flatMap(({ id, seen, sink, play }) => {
        const isle = isles.get(id);
        if (!isle?.baked || !inView(isle.spot, view)) return [];
        const { C } = isle.spot;
        const dist = Math.hypot(C[0] - view.pos[0], C[1] - view.pos[1], C[2] - view.pos[2]);
        return [{ ...isle, baked: isle.baked, seen, sink, play, dist }];
      });
      shown.sort((a, b) => b.dist - a.dist);
      const place = (p: Program, isle: (typeof shown)[number]) => {
        p.use();
        gl.uniform3fv(p.u("uC"), isle.spot.C);
        gl.uniform3fv(p.u("uE1"), isle.spot.E1);
        gl.uniform3fv(p.u("uE2"), isle.spot.E2);
        gl.uniform3f(p.u("uSeen"), isle.seen, isle.foot[0], isle.foot[1]);
        gl.uniform1f(p.u("uSink"), isle.sink);
        return p;
      };

      lively = false;
      for (const isle of shown) {
        const { baked, play } = isle;
        // 網の 1 目が、画面でおよそ 3 px より細かくならないようにする
        const px = ((2 * S) / tier.land / isle.dist / view.tan) * (H / 2);
        const stride = tier.strides.find((s) => s * px > 3) ?? tier.strides[2];
        const grid = grids.get(stride) as Grid;
        place(P.land, isle);
        gl.uniform1i(P.land.u("uStride"), stride);
        gl.uniform1f(P.land.u("uCell"), (2 * S) / tier.land);
        bindTexture(gl, 0, baked.height);
        bindTexture(gl, 1, baked.color);
        bindTexture(gl, 2, baked.light);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(grid.vao);
        gl.drawElements(gl.TRIANGLES, grid.count, gl.UNSIGNED_INT, 0);
        gl.disable(gl.BLEND);
        place(P.props, isle);
        bindTexture(gl, 2, baked.solid.light);
        gl.bindVertexArray(baked.solid.vao);
        gl.drawArrays(gl.TRIANGLES, 0, baked.solid.count);
        if (!play) continue;
        // 遠い島から順に描くので、最後に残るのは、いちばん手前の島のもの
        lively = live.perform(isle.troupe, baked, play, view.sky.paper, {
          actor: () => place(P.actor, isle),
          cast: () => place(P.cast, isle),
          decal: () => place(P.decal, isle),
        });
      }

      const { craft } = view;
      if (craft) {
        for (const p of [P.plane, P.nav]) {
          p.use();
          gl.uniformMatrix3fv(p.u("uTurn"), false, craft.turn);
          gl.uniform3fv(p.u("uAt"), craft.at);
          gl.uniform1f(p.u("uSize"), craft.size);
        }
        P.plane.use();
        gl.uniform3fv(P.plane.u("uUp"), craft.up);
        gl.bindVertexArray(plane.vao);
        gl.drawArrays(gl.TRIANGLES, 0, body.count);
      }

      // ここからは透けるもの。奥行きは調べるだけで、書き込まない
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      for (const isle of shown) {
        const { glass, streak, glow, smoke } = isle.baked;
        if (glass) {
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          place(P.glass, isle);
          gl.bindVertexArray(glass.vao);
          gl.drawArrays(gl.TRIANGLES, 0, glass.count);
        }
        gl.blendFunc(gl.ONE, gl.ONE);
        if (view.sky.lamp > 0.01) {
          if (streak) {
            place(P.streak, isle);
            gl.bindVertexArray(streak.vao);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (glsl.STREAK_STEPS + 1) * 2, streak.count);
          }
          if (glow) {
            place(P.glow, isle);
            gl.bindVertexArray(glow.vao);
            gl.drawArrays(gl.POINTS, 0, glow.count);
          }
          if (isle.play)
            live.shine(isle.troupe, { glow: () => place(P.glow, isle), streak: () => place(P.streak, isle) });
          if (isle.beacon && isle.seen > 0.5) {
            place(P.beam, isle);
            gl.uniform3fv(P.beam.u("uAt"), isle.beacon);
            gl.uniform1f(P.beam.u("uTurn"), view.beam);
            gl.bindVertexArray(empty);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (glsl.BEAM_STEPS + 1) * 2, 2);
          }
        }
        if (smoke) {
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          place(P.smoke, isle);
          gl.bindVertexArray(smoke.vao);
          gl.drawArrays(gl.POINTS, 0, smoke.count);
        }
      }
      if (craft && view.sky.lamp > 0.01) {
        gl.blendFunc(gl.ONE, gl.ONE);
        P.nav.use();
        gl.bindVertexArray(empty);
        gl.drawArrays(gl.POINTS, 0, 4);
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
      return true;
    },
    get lively() {
      return lively;
    },
  };
}
