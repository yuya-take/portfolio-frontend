import { glsl } from "./shaders";

// WebGL2 の、決まりきった手順をまとめたもの

type Units = Record<string, number>;

export class Program {
  private readonly p: WebGLProgram;
  private readonly shaders: WebGLShader[];
  private readonly at = new Map<string, WebGLUniformLocation | null>();
  private linked = false;

  /** @param units サンプラーの名前と、使うテクスチャの番号 */
  constructor(
    private readonly gl: WebGL2RenderingContext,
    vs: string,
    fs: string,
    private readonly units: Units = {},
  ) {
    // ここでは確かめずに先へ進む。ブラウザが並行して変換できる
    this.shaders = [[gl.VERTEX_SHADER, vs] as const, [gl.FRAGMENT_SHADER, fs] as const].map(([type, source]) => {
      const shader = gl.createShader(type) as WebGLShader;
      gl.shaderSource(shader, glsl(source));
      gl.compileShader(shader);
      return shader;
    });
    this.p = gl.createProgram() as WebGLProgram;
    for (const shader of this.shaders) gl.attachShader(this.p, shader);
    gl.linkProgram(this.p);
  }
  /** 変換が終わったか。終わる前に使うと、終わるまで画面が止まる */
  ready(ext: { COMPLETION_STATUS_KHR: number } | null) {
    return this.linked || !ext || this.gl.getProgramParameter(this.p, ext.COMPLETION_STATUS_KHR) === true;
  }
  use() {
    const { gl, p } = this;
    if (!this.linked) {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const logs = this.shaders.map((shader) => gl.getShaderInfoLog(shader)).concat(gl.getProgramInfoLog(p));
        throw new Error(logs.filter(Boolean).join("\n") || "WebGL のプログラムを作れませんでした");
      }
      for (const shader of this.shaders) gl.deleteShader(shader);
      gl.useProgram(p);
      for (const [name, unit] of Object.entries(this.units)) gl.uniform1i(this.u(name), unit);
      const block = gl.getUniformBlockIndex(p, "Frame");
      if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, block, 0);
      this.linked = true;
    } else gl.useProgram(p);
    return this;
  }
  u(name: string) {
    let loc = this.at.get(name);
    if (loc === undefined) {
      loc = this.gl.getUniformLocation(this.p, name);
      this.at.set(name, loc);
    }
    return loc;
  }
}

export type TextureSpec = {
  w: number;
  h: number;
  /** 内部の形式、渡すデータの形式と型 */
  as: readonly [number, number, number];
  data?: ArrayBufferView | null;
  linear?: boolean;
  repeat?: boolean;
};

export function texture(
  gl: WebGL2RenderingContext,
  { w, h, as, data = null, linear = true, repeat = false }: TextureSpec,
) {
  const t = gl.createTexture() as WebGLTexture;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, as[0], w, h, 0, as[1], as[2], data);
  const filter = linear ? gl.LINEAR : gl.NEAREST;
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return t;
}

/** 縮めて見るときのための、小さな写しを作る */
export function mipmap(gl: WebGL2RenderingContext, t: WebGLTexture) {
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
}

export const bindTexture = (gl: WebGL2RenderingContext, unit: number, t: WebGLTexture) => {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, t);
};

/** 描き込む先。テクスチャ 1 枚を色として持つ */
export function target(gl: WebGL2RenderingContext, t: WebGLTexture) {
  const fb = gl.createFramebuffer() as WebGLFramebuffer;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  return fb;
}

export type Attribute = {
  /** シェーダーの location、成分の数、型 */
  loc: number;
  size: number;
  type: number;
  normalized?: boolean;
  stride?: number;
  offset?: number;
  /** 1 つの実体ごとに進む */
  each?: boolean;
};
export type Buffers = { vao: WebGLVertexArrayObject; buffers: WebGLBuffer[] };

export function vertices(
  gl: WebGL2RenderingContext,
  parts: { data: ArrayBufferView; attrs: Attribute[] }[],
  index: Uint32Array | null = null,
): Buffers {
  const vao = gl.createVertexArray() as WebGLVertexArrayObject;
  gl.bindVertexArray(vao);
  const buffers: WebGLBuffer[] = [];
  const buffer = (kind: number, data: ArrayBufferView) => {
    const b = gl.createBuffer() as WebGLBuffer;
    buffers.push(b);
    gl.bindBuffer(kind, b);
    gl.bufferData(kind, data, gl.STATIC_DRAW);
  };
  for (const { data, attrs } of parts) {
    buffer(gl.ARRAY_BUFFER, data);
    for (const { loc, size, type, normalized = false, stride = 0, offset = 0, each = false } of attrs) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, type, normalized, stride, offset);
      if (each) gl.vertexAttribDivisor(loc, 1);
    }
  }
  if (index) buffer(gl.ELEMENT_ARRAY_BUFFER, index);
  gl.bindVertexArray(null);
  return { vao, buffers };
}
