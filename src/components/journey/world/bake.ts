import type { Built } from "./build";
import { type Buffers, Program, bindTexture, mipmap, target, texture, vertices } from "./gl";
import { S } from "./land";
import { type Vec3, cross, mad, norm, scale } from "./math";
import * as glsl from "./shaders";

// 島 1 つの下ごしらえ。起伏と地面の色を作り、月と空と灯りの光を焼き付ける。
// 影は、光の来る向きを少しずつ変えながら 200 回ほど描いて足し合わせる。1 度に済ませると画面が止まるので、
// 呼ぶたびに 1 歩ずつ進む形（ジェネレーター）にして、render.ts が毎フレーム少しずつ進める。

export type Tier = {
  /** 起伏と光を持つ細かさ、地面の色の細かさ、影の絵の細かさ */
  land: number;
  color: number;
  depth: number;
  /** 月と空の光を、いくつの向きに分けて足すか */
  moon: number;
  sky: number;
  /** 地面の網の粗さ。近いとき、離れたとき、遠いとき */
  strides: [number, number, number];
};

export const FINE: Tier = { land: 512, color: 1024, depth: 2048, moon: 40, sky: 160, strides: [2, 4, 8] };
export const LIGHT: Tier = { land: 384, color: 768, depth: 1024, moon: 24, sky: 88, strides: [3, 6, 12] };

/** 月（昼は日）の向き。島の上の座標で、左の奥から差す */
export const MOON = norm([-0.6, 0.56, 0.45]);

export type Baked = {
  height: WebGLTexture;
  color: WebGLTexture;
  light: WebGLTexture;
  solid: Buffers & { count: number; light: WebGLTexture };
  glass: (Buffers & { count: number }) | null;
  glow: (Buffers & { count: number }) | null;
  streak: (Buffers & { count: number }) | null;
  smoke: (Buffers & { count: number }) | null;
};

export type Grid = Buffers & { count: number };

export function createBaker(
  gl: WebGL2RenderingContext,
  tier: Tier,
  grids: Map<number, Grid>,
  empty: WebGLVertexArrayObject,
) {
  const make = (vs: string, fs: string, units: Record<string, number>) => new Program(gl, vs, fs, units);
  const P = {
    height: make(glsl.FULL, glsl.HEIGHT, {}),
    normal: make(glsl.FULL, glsl.NORMAL, { tH: 0 }),
    ground: make(glsl.FULL, glsl.GROUND, { tH: 0, tPaint: 1 }),
    depthGround: make(glsl.DEPTH_GROUND, glsl.DEPTH_FS, { tH: 0 }),
    depthProps: make(glsl.DEPTH_PROPS, glsl.DEPTH_FS, {}),
    gatherGround: make(glsl.FULL, glsl.GATHER_GROUND, { tH: 0, tN: 1, tD: 2 }),
    gatherProps: make(glsl.FULL, glsl.GATHER_PROPS, { tP: 0, tN: 1, tD: 2 }),
    lampGround: make(glsl.FULL, glsl.LAMP_GROUND, { tH: 0, tN: 1 }),
    lampProps: make(glsl.FULL, glsl.LAMP_PROPS, { tP: 0, tN: 1 }),
  };
  const N = tier.land;
  const cell = (2 * S) / N;
  const float4 = [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] as const;

  // 影の絵の範囲。島はこの中に収まる（外は平らな海なので、影を落とさない）
  const BOX = [0, 0, 0.03, 0.34] as const;
  let shadow: { t: WebGLTexture; fb: WebGLFramebuffer } | null = null;
  function shadowMap() {
    if (shadow) return shadow;
    const t = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, tier.depth, tier.depth);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer() as WebGLFramebuffer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.drawBuffers([gl.NONE]);
    shadow = { t, fb };
    return shadow;
  }

  /** 光を足し込む向きと重さ */
  function directions(): { d: Vec3; w: [number, number, number, number]; fine: boolean }[] {
    const GOLD = Math.PI * (3 - Math.sqrt(5));
    const a = norm(cross([0, 0, 1], MOON));
    const b = cross(MOON, a);
    const moon = Array.from({ length: tier.moon }, (_, i) => {
      // 月に少し大きさを持たせて、影の縁をぼかす
      const r = Math.sqrt((i + 0.5) / tier.moon) * 0.05;
      const d = norm(mad(mad(MOON, a, r * Math.cos(i * GOLD)), b, r * Math.sin(i * GOLD)));
      return { d, w: [1 / tier.moon, 0, 0, 0] as [number, number, number, number], fine: true };
    });
    const ring = Array.from({ length: tier.sky }, (_, i) => {
      const z = (i + 0.5) / tier.sky;
      const r = Math.sqrt(1 - z * z);
      return { d: [Math.cos(i * GOLD) * r, Math.sin(i * GOLD) * r, z] as Vec3, l: 0.7 + 0.6 * z };
    });
    const sum = ring.reduce((s, { d, l }) => s + l * d[2], 0);
    const sky = ring.map(({ d, l }) => ({ d, w: [0, l / sum, 0, 0] as [number, number, number, number], fine: false }));
    return [...moon, ...sky];
  }

  return {
    programs: Object.values(P),
    /** 下ごしらえを 1 歩ずつ進める。next() を呼ぶたびに GPU へ少しだけ仕事を渡し、終わると結果を返す */
    *bake(built: Built): Generator<void, Baked> {
      const { shape, solid, glass, paint } = built;
      const hills = shape.hills ?? [];
      const sites = shape.sites ?? [];
      const full = (w: number, h: number) => {
        gl.viewport(0, 0, w, h);
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.bindVertexArray(empty);
      };

      // 起伏
      const height = texture(gl, { w: N, h: N, as: [gl.R16F, gl.RED, gl.HALF_FLOAT] });
      let fb = target(gl, height);
      full(N, N);
      P.height.use();
      gl.uniform1f(P.height.u("uCell"), cell);
      gl.uniform1i(P.height.u("uSeed"), shape.seed);
      gl.uniform1f(P.height.u("uBump"), shape.bump ?? 1);
      gl.uniform3i(P.height.u("uCount"), shape.blobs.length, hills.length, sites.length);
      gl.uniform4fv(P.height.u("uBlob"), shape.blobs.flat());
      if (hills.length)
        gl.uniform4fv(
          P.height.u("uHill"),
          hills.flatMap(([x, y, a, b, rot, amp]) => [x, y, a, b, rot, amp, 0, 0]),
        );
      if (sites.length)
        gl.uniform4fv(
          P.height.u("uSite"),
          sites.flatMap(([x, y, a, b, rot, z, soft, rough = 0]) => [x, y, a, b, rot, z, soft, rough]),
        );
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.deleteFramebuffer(fb);
      yield;

      const normal = texture(gl, { w: N, h: N, as: float4, linear: false });
      fb = target(gl, normal);
      full(N, N);
      P.normal.use();
      gl.uniform1f(P.normal.u("uCell"), cell);
      bindTexture(gl, 0, height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.deleteFramebuffer(fb);
      yield;

      // 地面の色
      const painted = texture(gl, {
        w: paint.n,
        h: paint.n,
        as: [gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE],
        data: paint.px,
      });
      yield;
      const C = tier.color;
      const color = texture(gl, { w: C, h: C, as: [gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE] });
      fb = target(gl, color);
      full(C, C);
      P.ground.use();
      gl.uniform1f(P.ground.u("uCell"), (2 * S) / C);
      const [sand, grass, rock] = built.ground;
      gl.uniform3fv(P.ground.u("uSand"), sand);
      gl.uniform3fv(P.ground.u("uGrass"), grass);
      gl.uniform3fv(P.ground.u("uRock"), rock);
      bindTexture(gl, 0, height);
      bindTexture(gl, 1, painted);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.deleteFramebuffer(fb);
      gl.deleteTexture(painted);
      gl.activeTexture(gl.TEXTURE0);
      mipmap(gl, color);
      yield;

      // 置いたもの。位置と向きは、光を焼き付けるあいだだけ表としても持つ
      const rows = Math.max(1, Math.ceil(solid.count / glsl.ROW));
      const pad = <T extends Int16Array | Int8Array>(from: T, to: T) => {
        to.set(from);
        return to;
      };
      const at = texture(gl, {
        w: glsl.ROW,
        h: rows,
        as: [gl.RGBA16I, gl.RGBA_INTEGER, gl.SHORT],
        data: pad(solid.pos, new Int16Array(glsl.ROW * rows * 4)),
        linear: false,
      });
      const facing = texture(gl, {
        w: glsl.ROW,
        h: rows,
        as: [gl.RGBA8I, gl.RGBA_INTEGER, gl.BYTE],
        data: pad(solid.nrm, new Int8Array(glsl.ROW * rows * 4)),
        linear: false,
      });
      const position = { loc: 0, size: 4, type: gl.SHORT, normalized: true };
      const colour = { loc: 1, size: 4, type: gl.UNSIGNED_BYTE, normalized: true };
      const props = vertices(gl, [
        { data: solid.pos, attrs: [position] },
        { data: solid.col, attrs: [colour] },
      ]);
      yield;

      // 光。地面は升目ごと、置いたものは頂点ごとに受け止める
      const parts = [
        { gather: P.gatherGround, lamp: P.lampGround, w: N, h: N, a: height, b: normal, linear: true },
        { gather: P.gatherProps, lamp: P.lampProps, w: glsl.ROW, h: rows, a: at, b: facing, linear: false },
      ].map((part) => {
        const light = texture(gl, { w: part.w, h: part.h, as: float4, linear: part.linear });
        const into = target(gl, light);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return { ...part, light, into };
      });
      const adding = (part: (typeof parts)[number]) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, part.into);
        full(part.w, part.h);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        bindTexture(gl, 0, part.a);
        bindTexture(gl, 1, part.b);
      };
      for (const { d, w, fine } of directions()) {
        const a = norm(cross(Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], d));
        const b = cross(d, a);
        const c = scale(d, -1);
        const view = [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]];
        const map = shadowMap();
        gl.bindFramebuffer(gl.FRAMEBUFFER, map.fb);
        gl.viewport(0, 0, tier.depth, tier.depth);
        gl.disable(gl.BLEND);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.depthFunc(gl.LEQUAL);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        const stride = tier.strides[fine ? 0 : 1];
        const grid = grids.get(stride) as Grid;
        P.depthGround.use();
        gl.uniform1i(P.depthGround.u("uStride"), stride);
        gl.uniform1f(P.depthGround.u("uCell"), cell);
        gl.uniformMatrix3fv(P.depthGround.u("uView"), false, view);
        gl.uniform4fv(P.depthGround.u("uBox"), BOX);
        bindTexture(gl, 0, height);
        gl.bindVertexArray(grid.vao);
        gl.drawElements(gl.TRIANGLES, grid.count, gl.UNSIGNED_INT, 0);
        P.depthProps.use();
        gl.uniformMatrix3fv(P.depthProps.u("uView"), false, view);
        gl.uniform4fv(P.depthProps.u("uBox"), BOX);
        gl.bindVertexArray(props.vao);
        gl.drawArrays(gl.TRIANGLES, 0, solid.count);
        for (const part of parts) {
          adding(part);
          const p = part.gather.use();
          if (part.linear) gl.uniform1f(p.u("uCell"), cell);
          gl.uniformMatrix3fv(p.u("uView"), false, view);
          gl.uniform4fv(p.u("uBox"), BOX);
          gl.uniform3fv(p.u("uDir"), d);
          gl.uniform4fv(p.u("uWeight"), w);
          bindTexture(gl, 2, map.t);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        yield;
      }
      const lamps = built.lampAt.length / 4;
      for (let from = 0; from < lamps; from += glsl.LAMPS) {
        const n = Math.min(glsl.LAMPS, lamps - from);
        for (const part of parts) {
          adding(part);
          const p = part.lamp.use();
          if (part.linear) gl.uniform1f(p.u("uCell"), cell);
          gl.uniform1i(p.u("uN"), n);
          gl.uniform4fv(p.u("uAt"), built.lampAt.subarray(from * 4, (from + n) * 4));
          gl.uniform4fv(p.u("uTo"), built.lampTo.subarray(from * 4, (from + n) * 4));
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        yield;
      }
      gl.disable(gl.BLEND);
      gl.activeTexture(gl.TEXTURE0);
      mipmap(gl, parts[0].light);
      for (const part of parts) gl.deleteFramebuffer(part.into);
      for (const t of [normal, at, facing]) gl.deleteTexture(t);

      const FLOAT = gl.FLOAT;
      // 8 つずつの値を 4 つと 4 つに分けて渡す。each は、1 つぶんで帯 1 本を描くもの（0 番には使わない値を入れておく）
      const pairs = (data: Float32Array, each = false) =>
        data.length
          ? {
              ...vertices(gl, [
                ...(each ? [{ data: new Uint8Array(64), attrs: [{ loc: 0, size: 1, type: gl.UNSIGNED_BYTE }] }] : []),
                {
                  data,
                  attrs: [
                    { loc: each ? 1 : 0, size: 4, type: FLOAT, stride: 32, each },
                    { loc: each ? 2 : 1, size: 4, type: FLOAT, stride: 32, offset: 16, each },
                  ],
                },
              ]),
              count: data.length / 8,
            }
          : null;
      const PUFFS = 22;
      const puffs = Float32Array.from(
        built.smoke.flatMap((p) => Array.from({ length: PUFFS }, (_, i) => [...p, i / PUFFS]).flat()),
      );
      return {
        height,
        color,
        light: parts[0].light,
        solid: { ...props, count: solid.count, light: parts[1].light },
        glass: glass.count
          ? {
              ...vertices(gl, [
                { data: glass.pos, attrs: [position] },
                { data: glass.col, attrs: [colour] },
                { data: glass.nrm, attrs: [{ loc: 2, size: 4, type: gl.BYTE, normalized: true }] },
              ]),
              count: glass.count,
            }
          : null,
        glow: pairs(built.glows),
        streak: pairs(built.streaks, true),
        smoke: puffs.length
          ? { ...vertices(gl, [{ data: puffs, attrs: [{ loc: 0, size: 4, type: FLOAT }] }]), count: puffs.length / 4 }
          : null,
      };
    },
    /** 影の絵は大きいので、どの島の下ごしらえも終わったら手放す */
    rest() {
      if (!shadow) return;
      gl.deleteTexture(shadow.t);
      gl.deleteFramebuffer(shadow.fb);
      shadow = null;
    },
  };
}
