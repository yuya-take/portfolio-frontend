import { MAX_BLOBS, MAX_HILLS, MAX_SITES, MOON, S } from "./land";
import { RANGE } from "./mesh";

// 星と島を描くシェーダー（WebGL2）。
// 前半は、島ごとに 1 度だけ走る下ごしらえ（起伏、地面の色、光の焼き付け）。後半が、毎フレーム走る描画。

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp isampler2D;
const float S = ${S.toFixed(4)};
const float RANGE = ${RANGE.toFixed(4)};
`;
export const glsl = (source: string) => HEAD + source;

/** 画面いっぱいの三角形 1 枚。頂点のデータは要らない */
export const FULL =
  "void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }";

/** 置いたものの頂点は、この幅の表に並べて光を持たせる */
export const ROW = 1024;

/* ================ 下ごしらえ ================ */

// math.ts の noise・fbm・ridged と同じ式
const NOISE = `
vec2 grad(ivec2 p, int s) {
  uint h = uint(p.x) * 374761393u ^ uint(p.y) * 668265263u ^ uint(s) * 1274126177u;
  h = (h ^ (h >> 13)) * 1103515245u;
  float a = float((h ^ (h >> 16)) & 255u) * ${((Math.PI * 2) / 256).toFixed(10)};
  return vec2(cos(a), sin(a));
}
float noise(vec2 p, int s) {
  vec2 i = floor(p);
  vec2 f = p - i;
  ivec2 c = ivec2(i);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(grad(c, s), f);
  float b = dot(grad(c + ivec2(1, 0), s), f - vec2(1.0, 0.0));
  float d = dot(grad(c + ivec2(0, 1), s), f - vec2(0.0, 1.0));
  float e = dot(grad(c + ivec2(1, 1), s), f - vec2(1.0, 1.0));
  return 1.41 * mix(mix(a, b, u.x), mix(d, e, u.x), u.y);
}
float fbm(vec2 p, int n, int s) {
  float sum = 0.0;
  float a = 0.5;
  for (int i = 0; i < n; i++) {
    sum += a * noise(p, s + i * 31);
    p = vec2(p.x * 1.62 - p.y * 1.24, p.x * 1.24 + p.y * 1.62);
    a *= 0.5;
  }
  return sum;
}
float ridged(vec2 p, int n, int s) {
  float sum = 0.0;
  float a = 0.55;
  float w = 1.0;
  for (int i = 0; i < n; i++) {
    float v = max(0.0, 1.0 - abs(noise(p, s + i * 17)) * 1.5);
    v *= v;
    sum += a * v * w;
    w = min(1.0, v * 1.6);
    p = vec2(p.x * 1.7 - p.y * 1.1, p.x * 1.1 + p.y * 1.7);
    a *= 0.5;
  }
  return sum;
}
`;

/** 島の高さ。land.ts の heightOf と同じ式 */
export const HEIGHT = `${NOISE}
uniform float uCell;
uniform int uSeed;
uniform float uBump;
uniform ivec3 uCount;
uniform vec4 uBlob[${MAX_BLOBS}];
uniform vec4 uHill[${MAX_HILLS * 2}];
uniform vec4 uSite[${MAX_SITES * 2}];
out vec4 o;
void main() {
  vec2 p = gl_FragCoord.xy * uCell - S;
  vec2 w = p;
  w.x += 0.03 * noise(p * 9.0 + vec2(3.0, 0.0), uSeed) + 0.011 * noise(p * 27.0, uSeed + 1) + 0.002 * noise(p * 80.0, uSeed + 2);
  w.y += 0.03 * noise(p * 9.0 + vec2(0.0, 5.0), uSeed + 3) + 0.011 * noise(p * 27.0, uSeed + 4) + 0.002 * noise(p * 80.0, uSeed + 5);
  float mass = 0.0;
  for (int i = 0; i < uCount.x; i++) {
    vec2 d = w - uBlob[i].xy;
    mass += uBlob[i].w * exp(-dot(d, d) / (uBlob[i].z * uBlob[i].z));
  }
  float c = mass - 0.5;
  float z = c * 0.17;
  if (c > 0.0) {
    float land = smoothstep(0.0, 0.4, c);
    z = 0.0058 * smoothstep(0.0, 0.055, c) + 0.008 * land + 0.013 * uBump * land * (fbm(p * 13.0, 5, uSeed + 9) + 0.2);
    float edge = smoothstep(0.0, 0.12, c);
    for (int i = 0; i < uCount.y; i++) {
      vec4 a = uHill[i * 2];
      vec2 b = uHill[i * 2 + 1].xy;
      vec2 d = w - a.xy;
      vec2 q = vec2(d.x * cos(b.x) + d.y * sin(b.x), -d.x * sin(b.x) + d.y * cos(b.x)) / a.zw;
      float g = exp(-dot(q, q));
      if (g > 1e-4) z += b.y * g * (0.3 + 0.95 * ridged(p * 9.0 + vec2(float(uSeed), 0.0), 6, uSeed + 20)) * edge;
    }
  }
  for (int i = 0; i < uCount.z; i++) {
    vec4 a = uSite[i * 2];
    vec4 b = uSite[i * 2 + 1];
    vec2 d = mix(p, w, b.w) - a.xy;
    vec2 q = vec2(d.x * cos(b.x) + d.y * sin(b.x), -d.x * sin(b.x) + d.y * cos(b.x)) / a.zw;
    z = mix(z, b.y, 1.0 - smoothstep(1.0, 1.0 + b.z, length(q)));
  }
  o = vec4(z, 0.0, 0.0, 1.0);
}`;

/** 地面の向き。海は平らな面とみなす */
export const NORMAL = `
uniform sampler2D tH;
uniform float uCell;
out vec4 o;
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  ivec2 m = textureSize(tH, 0) - 1;
  #define AT(x, y) max(texelFetch(tH, clamp(t + ivec2(x, y), ivec2(0), m), 0).r, 0.0)
  o = vec4(normalize(vec3(AT(-1, 0) - AT(1, 0), AT(0, -1) - AT(0, 1), 2.0 * uCell)), 0.0);
}`;

/** 地面の色。高さと傾きで砂・草・岩を分け、上から道などを塗る */
export const GROUND = `${NOISE}
uniform sampler2D tH;
uniform sampler2D tPaint;
uniform float uCell;
uniform vec3 uSand;
uniform vec3 uGrass;
uniform vec3 uRock;
out vec4 o;
float at(vec2 p) { return texture(tH, p / (2.0 * S) + 0.5).r; }
void main() {
  vec2 p = gl_FragCoord.xy * uCell - S;
  float z = at(p);
  const float e = 0.002;
  float slope = length(vec2(at(p + vec2(e, 0.0)) - at(p - vec2(e, 0.0)), at(p + vec2(0.0, e)) - at(p - vec2(0.0, e)))) / (2.0 * e);
  float f = fbm(p * 40.0, 4, 5);
  vec3 c = mix(uSand, uGrass, smoothstep(0.0045, 0.0075, z + f * 0.002));
  c = mix(c, uRock, smoothstep(0.55, 0.95, slope + f * 0.25));
  c = mix(c, uRock, 0.8 * smoothstep(0.045, 0.07, z + f * 0.012));
  c *= 1.0 + 0.22 * f + 0.07 * noise(p * 420.0, 8);
  vec4 q = texture(tPaint, p / (2.0 * S) + 0.5);
  c = mix(c, q.rgb * (1.0 + 0.10 * f + 0.05 * noise(p * 420.0, 8)), q.a);
  o = vec4(max(c, 0.0), 1.0);
}`;

/** ある向きから見た奥行き（影を調べるための絵）。地面と、置いたもの */
export const DEPTH_GROUND = `
layout(location = 0) in vec2 g;
uniform sampler2D tH;
uniform int uStride;
uniform float uCell;
uniform mat3 uView;
uniform vec4 uBox;
void main() {
  ivec2 t = min(ivec2(g) * uStride, textureSize(tH, 0) - 1);
  vec3 q = uView * (vec3((vec2(t) + 0.5) * uCell - S, max(texelFetch(tH, t, 0).r, 0.0)) - uBox.xyz) / uBox.w;
  gl_Position = vec4(q, 1.0);
}`;
export const DEPTH_PROPS = `
layout(location = 0) in vec4 p;
uniform mat3 uView;
uniform vec4 uBox;
void main() { gl_Position = vec4(uView * (p.xyz * RANGE - uBox.xyz) / uBox.w, 1.0); }`;
export const DEPTH_FS = "void main() {}";

// 光を受ける点。地面は升目ごと、置いたものは頂点ごとに 1 点
const POINT_GROUND = `
uniform sampler2D tH;
uniform sampler2D tN;
uniform float uCell;
void point(out vec3 p, out vec3 n) {
  ivec2 t = ivec2(gl_FragCoord.xy);
  p = vec3(gl_FragCoord.xy * uCell - S, max(texelFetch(tH, t, 0).r, 0.0));
  n = texelFetch(tN, t, 0).xyz;
}`;
const POINT_PROPS = `
uniform isampler2D tP;
uniform isampler2D tN;
void point(out vec3 p, out vec3 n) {
  ivec2 t = ivec2(gl_FragCoord.xy);
  p = vec3(texelFetch(tP, t, 0).xyz) * (RANGE / 32767.0);
  n = normalize(vec3(texelFetch(tN, t, 0).xyz) + 1e-4);
}`;

/**
 * 1 方向ぶんの光を足す。r が月、g が空。
 * 奥行きの比較は自分で行う。比較つきのサンプラー（sampler2DShadow）は、iOS のシミュレータの Safari でいつも 0 を返した
 */
const GATHER = `
uniform sampler2D tD;
uniform mat3 uView;
uniform vec4 uBox;
uniform vec3 uDir;
uniform vec4 uWeight;
out vec4 o;
float open(vec3 s) {
  ivec2 m = textureSize(tD, 0) - 1;
  vec2 p = s.xy * vec2(m + 1) - 0.5;
  vec2 i = floor(p);
  vec2 f = p - i;
  ivec2 c = ivec2(i);
  float z = clamp(s.z, 0.0, 1.0);
  #define Z(x, y) step(z, texelFetch(tD, clamp(c + ivec2(x, y), ivec2(0), m), 0).r)
  return mix(mix(Z(0, 0), Z(1, 0), f.x), mix(Z(0, 1), Z(1, 1), f.x), f.y);
}
void main() {
  vec3 p, n;
  point(p, n);
  float nl = dot(n, uDir);
  if (nl <= 0.0) discard;
  vec3 q = uView * (p + n * 0.0011 + uDir * 0.0009 - uBox.xyz) / uBox.w;
  o = uWeight * nl * open(q * 0.5 + 0.5);
}`;
export const GATHER_GROUND = POINT_GROUND + GATHER;
export const GATHER_PROPS = POINT_PROPS + GATHER;

/** 灯りを足す。b が電球、a が投光器 */
export const LAMPS = 48;
const GLOWING = `
uniform int uN;
uniform vec4 uAt[${LAMPS}];
uniform vec4 uTo[${LAMPS}];
out vec4 o;
void main() {
  vec3 p, n;
  point(p, n);
  vec2 sum = vec2(0.0);
  for (int i = 0; i < uN; i++) {
    vec3 v = uAt[i].xyz - p;
    float d2 = dot(v, v);
    bool cool = uTo[i].w > 0.5;
    float reach = cool ? 0.16 : 0.085;
    float win = 1.0 - (d2 * d2) / (reach * reach * reach * reach);
    if (win <= 0.0) continue;
    vec3 l = v * inversesqrt(d2);
    float k = max(dot(n, l) * 0.85 + 0.15, 0.0);
    if (dot(uTo[i].xyz, uTo[i].xyz) > 0.0) k *= smoothstep(0.1, 0.75, dot(-l, uTo[i].xyz));
    float e = uAt[i].w * k * win * win / (d2 + 0.000012);
    if (cool) sum.y += e; else sum.x += e;
  }
  o = vec4(0.0, 0.0, sum);
}`;
export const LAMP_GROUND = POINT_GROUND + GLOWING;
export const LAMP_PROPS = POINT_PROPS + GLOWING;

/** 波の傾き。継ぎ目なく並べられる。rg が傾き、ba がその 2 乗（縮めて見たときの、ざらつきの分になる） */
export const WAVES = `
uniform float uSize;
out vec4 o;
float h11(float v) { return fract(sin(v * 91.345) * 47453.5453); }
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 s = vec2(0.0);
  for (int i = 0; i < 72; i++) {
    float f = float(i);
    float k = 2.0 * pow(26.0, (f + h11(f + 0.7)) / 72.0);
    float a = 0.9 + (h11(f + 11.0) + h11(f + 23.0) - 1.0) * 1.5;
    vec2 v = floor(vec2(cos(a), sin(a)) * k + 0.5);
    if (dot(v, v) < 0.5) continue;
    s += normalize(v) * cos(6.2831853 * (dot(v, uv) + h11(f + 37.0)));
  }
  s *= ${Math.sqrt(2 / 72).toFixed(5)};
  o = vec4(s, s * s);
}`;

/** 地面のざらつき。継ぎ目なく並べられる。r が濃淡、gb がその傾き */
export const GRAIN = `
uniform float uSize;
out vec4 o;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cell(vec2 p, float n) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  #define G(x, y) h21(mod(i + vec2(x, y), n) + n)
  return mix(mix(G(0, 0), G(1, 0), f.x), mix(G(0, 1), G(1, 1), f.x), f.y);
}
float at(vec2 uv) {
  float s = 0.0;
  float a = 0.5;
  for (float n = 8.0; n < 100.0; n *= 2.0) {
    s += a * cell(uv * n, n);
    a *= 0.62;
  }
  return s / 1.12;
}
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  float e = 1.0 / uSize;
  float v = at(uv);
  o = vec4(v, 0.5 + 2.0 * (at(uv + vec2(e, 0.0)) - v), 0.5 + 2.0 * (at(uv + vec2(0.0, e)) - v), 1.0);
}`;

/* ================ 毎フレームの描画 ================ */

// 視点と空の色。フレームごとに 1 度だけ送り、どのシェーダーからも読む（render.ts の並びと合わせる）
const FRAME = `
layout(std140) uniform Frame {
  vec4 fPos;   // 視点の位置、画角（半分）の tan
  vec4 fR;     // 視点の右、縦横比
  vec4 fU;     // 視点の上、横のずらし
  vec4 fF;     // 視点の前、縦のずらし
  vec4 fSun;   // 月（昼は日）の向き、時刻
  vec4 fRes;   // 幅、高さ、近い端、遠い端
  vec4 fSky;   // 空の色、星の濃さ
  vec4 fHaze;  // もやの色、もやがかかり始める距離
  vec4 fSea;   // 沖の色、月の照り返し
  vec4 fShoal; // 浅瀬の色、もやの濃さ
  vec4 fLine;  // 線の色
  vec4 fMoon;  // 月明かり、灯りの強さ
  vec4 fAmb;   // 空の明るさ、昼の度合い
  vec4 fBelt;  // 帯の上の位置（cos、sin、角度）、波の陰影の強さ
};
vec4 clip(vec3 P) {
  vec3 v = P - fPos.xyz;
  float z = dot(v, fF.xyz);
  float n = fRes.z;
  float f = fRes.w;
  return vec4((dot(v, fR.xyz) / fPos.w + fU.w * z) / fR.w, dot(v, fU.xyz) / fPos.w + fF.w * z, (z * (f + n) - 2.0 * f * n) / (f - n), z);
}
vec3 tone(vec3 c) {
  c = max(c, 0.0);
  c = c * (1.0 + c * 0.12) / (1.0 + c * 0.62);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
// 昼は、色味を残したまま明るい紙の色に寄せる
vec3 onPaper(vec3 c) {
  float k = fAmb.w;
  if (k <= 0.0) return c;
  c = pow(c, vec3(mix(1.0, 0.58, k)));
  c = max(mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 1.0 + 0.55 * k), 0.0);
  return mix(c, vec3(0.86, 0.84, 0.79), 0.34 * k);
}
vec3 fog(vec3 c, float dist) { return mix(fHaze.rgb, c, exp(-max(dist - fHaze.w, 0.0) * fShoal.w)); }
`;

// 島の上の平らな座標（x = 右、y = 奥、z = 上）を、球に沿わせて曲げる
// uSink は、島が海から浮かび上がる前に沈んでいる深さ
const BEND = `
uniform vec3 uC;
uniform vec3 uE1;
uniform vec3 uE2;
uniform float uSink;
vec3 dirOf(vec2 l) { return normalize(uC + uE1 * l.x + uE2 * l.y); }
vec3 bend(vec3 l) { return dirOf(l.xy) * (1.0 + l.z - uSink); }
`;

// 灯りがついているか。着いたときに、目印から外へ順につく（uSeen は 0 → 1）
const LIT = `
const vec3 WARM = vec3(1.0, 0.6, 0.25);
const vec3 COOL = vec3(1.0, 0.93, 0.76);
uniform vec3 uSeen; // 進み具合、目印の位置
float lampOn(vec2 l) { return smoothstep(0.0, 0.16, uSeen.x * 1.16 - length(l - uSeen.yz) / 0.42); }
vec3 lampLight(vec4 li, vec2 l) { return (WARM * li.b + COOL * li.a) * fMoon.w * lampOn(l); }
`;

// 海面。波の傾きの平均とばらつきから、空の映り込みと月の照り返しを求める
const SEA = `
uniform sampler2D tWave;
// 球の上の点を、波の模様の座標にする。継ぎ目は、いつも視点の裏側に来る
vec2 seaUv(vec3 n) {
  float up = n.y * fBelt.x - n.z * fBelt.y;
  float fw = -n.y * fBelt.y - n.z * fBelt.x;
  return vec2(asin(clamp(n.x, -1.0, 1.0)), fBelt.z + atan(fw, up));
}
void swell(vec2 p, out vec2 m, out vec2 s2) {
  float t = fSun.w;
  const mat2 A = mat2(0.80, 0.60, -0.60, 0.80);
  const mat2 B = mat2(0.42, -0.9075, 0.9075, 0.42);
  vec4 a = texture(tWave, p * 3.1 + t * vec2(0.0021, 0.0034));
  vec4 b = texture(tWave, A * p * 11.3 + t * vec2(-0.0060, 0.0047));
  vec4 c = texture(tWave, B * p * 34.0 + t * vec2(0.0110, 0.0090));
  const vec3 k = vec3(0.046, 0.074, 0.086);
  m = k.x * a.rg + k.y * (b.rg * A) + k.z * (c.rg * B);
  vec2 va = max(a.ba - a.rg * a.rg, 0.0);
  vec2 vb = max(b.ba - b.rg * b.rg, 0.0);
  vec2 vc = max(c.ba - c.rg * c.rg, 0.0);
  s2 = 0.0004 + k.x * k.x * va + k.y * k.y * vb + k.z * k.z * vc;
}
// ある向きの光が、波の面で跳ね返って目に届く量
float glint(vec3 n, vec3 T, vec3 B, vec3 V, vec3 L, vec2 m, vec2 s2) {
  vec3 H = normalize(V + L);
  float hz = max(dot(H, n), 1e-3);
  vec2 d = -vec2(dot(H, T), dot(H, B)) / hz - m;
  float f = 0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
  float hz2 = hz * hz;
  return f * exp(-0.5 * dot(d * d, 1.0 / s2)) / (6.2832 * sqrt(s2.x * s2.y) * hz2 * hz2 * 4.0 * max(dot(n, V), 0.06));
}
void tangent(vec3 n, out vec3 T, out vec3 B) {
  T = normalize(vec3(1.0, 0.0, 0.0) - n * n.x);
  B = cross(n, T);
}
vec3 sea(vec3 n, vec3 rd, vec3 base, float moon) {
  vec3 T, B;
  tangent(n, T, B);
  vec2 m, s2;
  swell(seaUv(n), m, s2);
  vec3 N = normalize(n - T * m.x - B * m.y);
  float nv = max(dot(N, -rd), 0.0);
  float rough = sqrt(s2.x + s2.y);
  float f = 0.02 + 0.98 * pow(1.0 - nv, 5.0) / (1.0 + 14.0 * rough);
  float up = dot(reflect(rd, N), n);
  vec3 sky = mix(fHaze.rgb, fSky.rgb, smoothstep(0.0, 0.42, up + rough));
  // 月の側へ傾いた面を少し明るくして、照り返しの外でも波が分かるようにする
  vec3 c = mix(base * (1.0 + fBelt.w * dot(m, normalize(vec2(dot(fSun.xyz, T), dot(fSun.xyz, B))))), sky, clamp(f, 0.0, 0.9));
  return c + fMoon.rgb * fSea.w * moon * min(glint(n, T, B, -rd, fSun.xyz, m, s2), 5.0);
}
`;

/** 空と、島の無い海 */
export const SKY_FS = `${FRAME}${SEA}
out vec4 o;
float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * fRes.xy) / (0.5 * fRes.y) - vec2(fU.w, fF.w);
  vec3 rd = normalize(fR.xyz * (p.x * fPos.w) + fU.xyz * (p.y * fPos.w) + fF.xyz);
  // 視線と球の交点。空の画素でも、いちばん近い表面の点を求めておく
  float b = dot(fPos.xyz, rd);
  float d2 = dot(fPos.xyz, fPos.xyz);
  float t = -b - sqrt(max(b * b - (d2 - 1.0), 0.0));
  vec3 n = normalize(fPos.xyz + t * rd);
  float dc = sqrt(max(d2 - b * b, 0.0));
  float px = fPos.w / (0.5 * fRes.y) * max(-b, 1e-4);
  float cover = clamp((1.0 - dc) / px + 0.5, 0.0, 1.0) * step(b, 0.0);
  // 地平線のもや
  float high = max(b < 0.0 ? dc - 1.0 : sqrt(d2) - 1.0 + b * 0.6, 0.0);
  float near = exp(-high / 0.03);
  vec3 col = fSky.rgb + (fHaze.rgb - fSky.rgb) * (0.75 * near + 0.16 * exp(-high / 0.16));
  if (cover < 1.0 && fSky.w > 0.0) {
    vec3 q = rd * 70.0;
    vec3 c = floor(q);
    float star = step(0.93, hash3(c)) * (1.0 - smoothstep(0.02, 0.075, length(fract(q) - 0.5))) * mix(0.25, 1.0, hash3(c + 3.3));
    col += fLine.rgb * star * fSky.w * (1.0 - near);
  }
  gl_FragDepth = 1.0;
  if (cover > 0.0) {
    vec3 s = sea(n, rd, fSea.rgb, 1.0);
    s = mix(s, fHaze.rgb, 0.55 * pow(1.0 - max(dot(n, -rd), 0.0), 4.0));
    col = mix(col, fog(s, t), cover);
    float z = t * dot(rd, fF.xyz);
    gl_FragDepth = 0.5 * (z * (fRes.w + fRes.z) - 2.0 * fRes.w * fRes.z) / (fRes.w - fRes.z) / z + 0.5;
  }
  // 暗い空の色の段を、細かなむらで目立たなくする
  float dither = (hash2(gl_FragCoord.xy) + hash2(gl_FragCoord.xy + 91.7) - 1.0) / 255.0;
  o = vec4(tone(col) + dither, 1.0);
}`;

/** 島の地面と、そのまわりの浅い海 */
export const LAND_VS = `${FRAME}${BEND}
layout(location = 0) in vec2 g;
uniform sampler2D tH;
uniform int uStride;
uniform float uCell;
out vec2 vL;
out vec3 vW;
void main() {
  ivec2 t = min(ivec2(g) * uStride, textureSize(tH, 0) - 1);
  vL = (vec2(t) + 0.5) * uCell - S;
  vW = bend(vec3(vL, max(texelFetch(tH, t, 0).r, 0.0) + 0.0004));
  gl_Position = clip(vW);
}`;
export const LAND_FS = `${FRAME}${SEA}${LIT}
uniform sampler2D tH;
uniform sampler2D tColor;
uniform sampler2D tLight;
uniform sampler2D tGrain;
in vec2 vL;
in vec3 vW;
out vec4 o;
void main() {
  vec2 uv = vL / (2.0 * S) + 0.5;
  float z = texture(tH, uv).r;
  float land = clamp(z / max(fwidth(z), 1e-6) + 0.5, 0.0, 1.0);
  float deep = max(-z, 0.0);
  float a = max(land, 1.0 - smoothstep(0.012, 0.029, deep));
  if (a <= 0.0) discard;
  vec4 li = texture(tLight, uv);
  vec3 lamp = lampLight(li, vL);
  vec3 rd = vW - fPos.xyz;
  float dist = length(rd);
  rd /= dist;
  vec3 c = vec3(0.0);
  if (land > 0.0) {
    // 近くで見たときに、地面がのっぺりしないようにする
    vec4 g1 = texture(tGrain, uv * 19.0);
    vec4 g2 = texture(tGrain, uv.yx * 71.0);
    float g = (g1.r - 0.5) * 0.9 + (g2.r - 0.5) * 0.7;
    float lean = dot(g1.gb + g2.gb - 1.0, vec2(-0.73, 0.68));
    vec3 alb = onPaper(texture(tColor, uv).rgb * (1.0 + g * 0.55));
    c = alb * (fMoon.rgb * li.r * (1.0 + lean * 2.2) + fAmb.rgb * li.g + lamp);
  }
  if (land < 1.0) {
    // 浅いところは底が透け、岸の際に白い筋が残る
    float k = exp(-deep * 210.0);
    vec3 base = mix(fSea.rgb, fShoal.rgb, k) * (0.45 + 0.55 * min(li.g, 1.0));
    vec3 w = sea(normalize(vW), rd, base, mix(0.3, 1.0, smoothstep(0.0, 0.5, li.r)));
    w += lamp * (0.05 + 0.10 * k);
    w += fLine.rgb * 0.045 * (1.0 - smoothstep(0.0, 0.0016, deep)) * (fMoon.rgb + 0.2);
    c = mix(w, c, land);
  }
  o = vec4(tone(fog(c, dist)), a);
}`;

/** 島に置いたもの */
export const PROPS_VS = `${FRAME}${BEND}${LIT}
layout(location = 0) in vec4 p;
layout(location = 1) in vec4 c;
uniform sampler2D tLight;
out vec3 vC;
out vec3 vE;
out float vGlow;
out float vDist;
void main() {
  vec3 l = p.xyz * RANGE;
  vec4 li = texelFetch(tLight, ivec2(gl_VertexID % ${ROW}, gl_VertexID / ${ROW}), 0);
  vE = fMoon.rgb * li.r + fAmb.rgb * li.g + lampLight(li, l.xy);
  // 灯りがついていない窓は、暗いガラスにする（光る強さが 0.5 より小さいものは白線などなので、色のまま）
  float on = lampOn(l.xy) * fMoon.w;
  vGlow = c.a * on;
  vC = mix(c.rgb * c.rgb, vec3(0.035, 0.036, 0.038), step(0.5, c.a) * (1.0 - on));
  vec3 W = bend(l + vec3(0.0, 0.0, 0.0004));
  vDist = distance(W, fPos.xyz);
  gl_Position = clip(W);
}`;
export const PROPS_FS = `${FRAME}
in vec3 vC;
in vec3 vE;
in float vGlow;
in float vDist;
out vec4 o;
void main() {
  o = vec4(tone(fog(mix(onPaper(vC) * vE, vC * 2.6, vGlow), vDist)), 1.0);
}`;

// 動くもの（stage.ts の Stage.add）の置き方と、足もとの地面
const ACTOR = `
layout(location = 0) in vec4 p;
layout(location = 1) in vec4 c;
layout(location = 2) in vec4 n;
layout(location = 3) in vec4 m0; // 置き方（3 行 4 列）
layout(location = 4) in vec4 m1;
layout(location = 5) in vec4 m2;
layout(location = 6) in vec4 tint; // 色と光る強さ
layout(location = 7) in vec2 how; // 影を落とす床、光を借りる点
`;
const UNDER = `
const vec3 L = vec3(${MOON.map((v) => v.toFixed(5)).join(", ")});
uniform sampler2D tH;
uniform sampler2D tLight;
uniform sampler2D tSolid;
vec2 uvOf(vec2 l) { return l / (2.0 * S) + 0.5; }
float groundAt(vec2 l) { return max(textureLod(tH, uvOf(l), 0.0).r, 0.0); }
// 足もとに焼き付けた光。番号があれば、置いたものの上の点（Mesh.probe）から借りる
vec4 lightAt(vec2 l, float probe) {
  if (probe >= 0.0) return texelFetch(tSolid, ivec2(int(probe) % ${ROW}, int(probe) / ${ROW}), 0);
  return textureLod(tLight, uvOf(l), 0.0);
}
`;

/** 動くもの。光は、真下の地面（または決めた点）に焼き付けたものを借り、面の向きで濃淡をつける */
export const ACTOR_VS = `${FRAME}${BEND}${LIT}${UNDER}${ACTOR}
out vec3 vC;
out vec3 vE;
out float vGlow;
out float vDist;
void main() {
  vec4 q = vec4(p.xyz * RANGE, 1.0);
  vec3 l = vec3(dot(m0, q), dot(m1, q), dot(m2, q));
  // 伸び縮みさせても面の向きが正しくなるように、軸どうしの外積で回す
  vec3 X = vec3(m0.x, m1.x, m2.x);
  vec3 Y = vec3(m0.y, m1.y, m2.y);
  vec3 Z = vec3(m0.z, m1.z, m2.z);
  vec3 N = normalize(cross(Y, Z) * n.x + cross(Z, X) * n.y + cross(X, Y) * n.z);
  vec4 li = lightAt(l.xy, how.y);
  // 高く上がったものは、建物や木の影から出る
  if (how.y < 0.0) li = mix(li, vec4(L.z, 1.0, li.ba * 0.6), smoothstep(0.012, 0.05, l.z - groundAt(l.xy)));
  vE = fMoon.rgb * li.r * max(dot(N, L), 0.0) / L.z + fAmb.rgb * li.g * (0.6 + 0.4 * N.z) + lampLight(li, l.xy) * (0.75 + 0.25 * N.z);
  float on = lampOn(l.xy) * fMoon.w;
  vGlow = max(c.a, tint.a) * on;
  vC = c.rgb * c.rgb * mix(vec3(1.0), tint.rgb, n.w);
  vC = mix(vC, vec3(0.035, 0.036, 0.038), step(0.5, c.a) * (1.0 - on));
  vec3 W = bend(l);
  vDist = distance(W, fPos.xyz);
  gl_Position = clip(W);
}`;

/** 動くものが床に落とす、月（昼は日）の影。もとの色に掛けて暗くする */
export const CAST_VS = `${FRAME}${BEND}${LIT}${UNDER}${ACTOR}
out float vK;
void main() {
  if (how.x > 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 q = vec4(p.xyz * RANGE, 1.0);
  vec3 l = vec3(dot(m0, q), dot(m1, q), dot(m2, q));
  bool along = how.x < -0.5;
  float z = along ? groundAt(vec2(m0.w, m1.w)) : how.x;
  l.xy -= L.xy / L.z * max(l.z - z, 0.0);
  if (along) z = groundAt(l.xy);
  vec4 li = lightAt(l.xy, how.y);
  float rest = dot(fAmb.rgb * li.g + lampLight(li, l.xy), vec3(0.33));
  vK = pow(rest / (rest + dot(fMoon.rgb * li.r, vec3(0.33)) + 1e-4), 0.38);
  gl_Position = clip(bend(vec3(l.xy, z + 0.0005)));
}`;
export const CAST_FS = `
in float vK;
out vec4 o;
void main() { o = vec4(vec3(vK), 1.0); }`;

/** 地面や水面に敷く染み（stage.ts の Stage.decal） */
export const DECAL_VS = `${FRAME}${BEND}${LIT}${UNDER}
layout(location = 1) in vec4 at; // 位置と向き
layout(location = 2) in vec4 how; // 大きさ、輪の太さ、濃さ
layout(location = 3) in vec4 tint; // 色、光を借りる点
out vec2 vQ;
out vec3 vC;
flat out vec2 vHow;
void main() {
  vQ = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vec2 d = vQ * how.xy;
  float s = sin(at.w);
  float c = cos(at.w);
  vec2 l = at.xy + vec2(d.x * c - d.y * s, d.x * s + d.y * c);
  float z = at.z < -0.5 ? groundAt(l) + 0.0002 : at.z;
  vec4 li = lightAt(l, tint.w);
  vC = tint.rgb * (fMoon.rgb * li.r + fAmb.rgb * li.g + lampLight(li, l));
  vHow = how.zw;
  gl_Position = clip(bend(vec3(l, z + 0.0006)));
}`;
export const DECAL_FS = `${FRAME}
in vec2 vQ;
in vec3 vC;
flat in vec2 vHow;
out vec4 o;
void main() {
  float d = dot(vQ, vQ);
  if (d > 1.0) discard;
  float r = sqrt(d);
  float k = vHow.x > 0.0 ? smoothstep(1.0 - vHow.x, 1.0 - vHow.x * 0.5, r) * smoothstep(1.0, 1.0 - vHow.x * 0.5, r) : (1.0 - d) * (1.0 - d);
  k *= vHow.y;
  o = vec4(tone(vC) * k, k);
}`;

/** 温室などのガラス */
export const GLASS_VS = `${FRAME}${BEND}${LIT}
layout(location = 0) in vec4 p;
layout(location = 1) in vec4 c;
layout(location = 2) in vec4 n;
out vec3 vC;
out float vRim;
void main() {
  vec3 l = p.xyz * RANGE;
  vec3 W = bend(l);
  vec3 u = dirOf(l.xy);
  vec3 r = normalize(uE1 - u * dot(uE1, u));
  vec3 N = normalize(r * n.x + cross(u, r) * n.y + u * n.z);
  vRim = 1.0 - abs(dot(N, normalize(fPos.xyz - W)));
  vC = c.rgb * c.rgb * c.a * mix(0.25, 1.0, lampOn(l.xy) * fMoon.w);
  gl_Position = clip(W);
}`;
export const GLASS_FS = `${FRAME}
in vec3 vC;
in float vRim;
out vec4 o;
void main() {
  float k = 0.10 + 0.5 * vRim * vRim * vRim;
  o = vec4(tone(vC * k * 0.55), 0.12 + 0.2 * vRim * vRim);
}`;

/** 灯りのにじみ */
export const GLOW_VS = `${FRAME}${BEND}${LIT}
layout(location = 0) in vec4 p; // 位置、大きさ
layout(location = 1) in vec4 c; // 色、点滅の周期
out vec3 vC;
void main() {
  vec3 W = bend(p.xyz);
  float on = lampOn(p.xy) * fMoon.w;
  if (c.w > 0.0) on *= smoothstep(0.55, 0.9, 0.5 + 0.5 * cos(6.2832 * fract(fSun.w / c.w + p.x * 37.0)));
  vC = c.rgb * on;
  gl_Position = on < 0.002 ? vec4(2.0, 2.0, 2.0, 1.0) : clip(W + normalize(fPos.xyz - W) * 0.004);
  gl_PointSize = max(2.0, p.w * 0.5 * fRes.y / fPos.w / gl_Position.w);
}`;
export const GLOW_FS = `
in vec3 vC;
out vec4 o;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = dot(q, q);
  if (d > 1.0) discard;
  o = vec4(vC * (pow(1.0 - d, 3.0) * 0.30 + 0.9 * exp(-d * 60.0)), 1.0);
}`;

/** 水面に伸びる灯りの筋。灯りから目のほうへ向かう細長い帯に、波の跳ね返りだけを描く。帯は海の丸みに沿うように分ける */
export const STREAK_STEPS = 10;
export const STREAK_VS = `${FRAME}${BEND}${LIT}
layout(location = 1) in vec4 p; // 位置、強さ
layout(location = 2) in vec4 c; // 色
out vec3 vW;
flat out vec3 vL;
flat out vec3 vC;
out vec2 vQ;
void main() {
  vec2 q = vec2(float(gl_VertexID >> 1) / ${STREAK_STEPS.toFixed(1)}, float(gl_VertexID & 1));
  vec3 L = bend(p.xyz);
  vec3 to = fPos.xyz - L;
  vec2 d = normalize(vec2(dot(to, uE1), dot(to, uE2)));
  float len = 0.16;
  vec2 at = p.xy + d * mix(-0.012, len, q.x) + vec2(-d.y, d.x) * (q.y - 0.5) * 0.044;
  vL = L;
  vC = c.rgb * p.w * 4.0 * lampOn(p.xy) * fMoon.w;
  vQ = q;
  vW = bend(vec3(at, 0.0009));
  gl_Position = clip(vW);
}`;
export const STREAK_FS = `${FRAME}${SEA}
in vec3 vW;
flat in vec3 vL;
flat in vec3 vC;
in vec2 vQ;
out vec4 o;
void main() {
  vec3 n = normalize(vW);
  vec3 T, B;
  tangent(n, T, B);
  vec2 m, s2;
  swell(seaUv(n), m, s2);
  vec3 l = vL - vW;
  float d2 = dot(l, l);
  float e = glint(n, T, B, normalize(fPos.xyz - vW), l * inversesqrt(d2), m, s2 * 1.4) * max(dot(n, l) * inversesqrt(d2), 0.0) / (d2 + 0.00002);
  float edge = smoothstep(0.0, 0.25, min(vQ.y, 1.0 - vQ.y)) * smoothstep(0.0, 0.5, 1.0 - vQ.x);
  o = vec4(tone(vC * e * edge), 1.0);
}`;

/** 煙突の煙。粒の位置は時刻から決まる */
export const SMOKE_VS = `${FRAME}${BEND}${LIT}
layout(location = 0) in vec4 p; // 煙突の先、粒の番号（0〜1）
out vec4 vC;
out float vTurn;
void main() {
  float age = fract(fSun.w * 0.055 + p.w);
  float sway = sin(p.w * 40.0 + fSun.w * 0.4) * 0.004;
  vec3 l = p.xyz + vec3(0.034 * age * age + sway * age, 0.010 * age, 0.052 * pow(age, 0.8));
  vec3 W = bend(l);
  float a = smoothstep(0.0, 0.08, age) * pow(1.0 - age, 1.6) * 0.34;
  vec3 light = fMoon.rgb * 0.34 + fAmb.rgb * 1.6 + WARM * 0.5 * exp(-age * 9.0) * lampOn(p.xy) * fMoon.w;
  vC = vec4(light * mix(0.8, 1.0, fAmb.w), a);
  vTurn = p.w * 30.0;
  gl_Position = clip(W);
  gl_PointSize = (0.006 + 0.022 * age) * 0.5 * fRes.y / fPos.w / gl_Position.w;
}`;
export const SMOKE_FS = `${FRAME}
uniform sampler2D tGrain;
in vec4 vC;
in float vTurn;
out vec4 o;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = dot(q, q);
  if (d > 1.0) discard;
  float s = sin(vTurn);
  float c = cos(vTurn);
  float n = texture(tGrain, mat2(c, s, -s, c) * q * 0.06 + vTurn).r;
  float a = vC.a * (1.0 - d) * (1.0 - d) * smoothstep(0.2, 0.75, n + 0.25);
  o = vec4(tone(vC.rgb) * a, a);
}`;

/** 灯台の光の帯。反対向きに 2 本 */
export const BEAM_STEPS = 16;
export const BEAM_VS = `${FRAME}${BEND}
uniform vec3 uAt;
uniform float uTurn;
out vec2 vQ;
out float vFace;
void main() {
  vQ = vec2(float(gl_VertexID >> 1) / ${BEAM_STEPS.toFixed(1)}, float(gl_VertexID & 1) * 2.0 - 1.0);
  float a = uTurn + float(gl_InstanceID) * 3.14159265;
  vec3 A = bend(uAt);
  vec3 to = bend(uAt + vec3(cos(a), sin(a), 0.03) * 0.01) - A;
  vec3 dir = normalize(to);
  vec3 V = normalize(fPos.xyz - A);
  vFace = max(dot(dir, V), 0.0);
  vec3 side = normalize(cross(dir, V));
  gl_Position = clip(A + dir * vQ.x * 0.34 + side * vQ.y * mix(0.0012, 0.026, vQ.x));
}`;
export const BEAM_FS = `${FRAME}
in vec2 vQ;
in float vFace;
out vec4 o;
void main() {
  // 根もとから先へ、中心から縁へ、なめらかに消える
  float r = 1.0 - vQ.x;
  float y = 1.0 - vQ.y * vQ.y;
  float k = r * r * sqrt(r) * y * y * smoothstep(0.0, 0.03, vQ.x) * (0.13 + 0.4 * pow(vFace, 8.0));
  o = vec4(vec3(1.0, 0.9, 0.7) * k * fMoon.w, 1.0);
}`;

/** 飛行機 */
export const PLANE_VS = `${FRAME}
layout(location = 0) in vec4 p;
layout(location = 1) in vec4 c;
layout(location = 2) in vec4 n;
uniform mat3 uTurn;
uniform vec3 uAt;
uniform float uSize;
out vec3 vC;
out vec3 vN;
void main() {
  vC = c.rgb * c.rgb;
  vN = uTurn * n.xyz;
  gl_Position = clip(uAt + uTurn * p.xyz * RANGE * uSize);
}`;
export const PLANE_FS = `${FRAME}
uniform vec3 uUp;
in vec3 vC;
in vec3 vN;
out vec4 o;
void main() {
  vec3 n = normalize(vN);
  vec3 e = fMoon.rgb * (max(dot(n, fSun.xyz), 0.0) + 0.10) + fAmb.rgb * (0.9 + 0.8 * dot(n, uUp));
  o = vec4(tone(vC * e), 1.0);
}`;
/** 飛行機の灯り：左が赤、右が緑、尾と腹で白が点滅する */
export const NAV_VS = `${FRAME}
uniform mat3 uTurn;
uniform vec3 uAt;
uniform float uSize;
out vec3 vC;
void main() {
  vec3 at[4] = vec3[4](vec3(-0.19, 0.44, 0.03), vec3(-0.19, -0.44, 0.03), vec3(-0.46, 0.0, 0.05), vec3(0.02, 0.0, -0.06));
  vec3 col[4] = vec3[4](vec3(1.0, 0.16, 0.10), vec3(0.15, 1.0, 0.4), vec3(1.0), vec3(1.0));
  float beat = fract(fSun.w / 1.3);
  float on = gl_VertexID < 2 ? 0.75 : 1.0 - smoothstep(0.0, 0.08, abs(beat - (gl_VertexID == 2 ? 0.1 : 0.32)));
  vC = col[gl_VertexID] * on * fMoon.w;
  vec3 W = uAt + uTurn * at[gl_VertexID] * uSize;
  gl_Position = clip(W + normalize(fPos.xyz - W) * 0.003);
  gl_PointSize = max(3.0, (gl_VertexID < 2 ? 0.007 : 0.016) * 0.5 * fRes.y / fPos.w / gl_Position.w);
}`;
