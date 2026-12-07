// 星を描くシェーダー（WebGL2）。画面いっぱいの三角形 1 枚の上で、視線と球の交点を解いて塗る。
// 島の数（6）と陸のかたまりの数（6）は、engine.ts の MAX_ISLES・LAND と合わせてある。

export const VERT = `#version 300 es
in vec2 aPosition;
void main() { gl_Position = vec4(aPosition, 0.0, 1.0); }`;

export const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uDpr;
uniform float uReveal;
uniform vec3 uPos;
uniform vec3 uR;
uniform vec3 uU;
uniform vec3 uF;
uniform float uTan;
uniform vec2 uShift;
uniform vec2 uRot;
uniform vec4 uBlob[6];
uniform vec4 uIsle[6];
uniform vec3 uIsleCol[6];
uniform float uAct[6];
uniform vec4 uDrop[4];
uniform float uDropT[4];
uniform vec3 uSky;
uniform vec3 uHaze;
uniform vec3 uSea;
uniform vec3 uShoal;
uniform vec3 uLand;
uniform vec3 uLandLit;
uniform vec3 uLandShade;
uniform vec3 uLine;
uniform float uGrat;
uniform float uDim;
uniform float uStars;
uniform vec3 uSun;
uniform float uHazeH;
uniform float uSeen[6];
uniform vec3 uLight;
uniform float uLightK;
uniform float uFar;
out vec4 fragColor;

// Simplex 3D noise — Ian McEwan, Ashima Arts (MIT)
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
    i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  // 0.6 だと格子の境目に小さな段差が残り、線がそこで切れて見える。0.5 なら連続する
  vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
// 星と一緒に回る座標へ戻す（x 軸まわり）
vec3 unrot(vec3 n, vec2 sc) { return vec3(n.x, n.y * sc.y + n.z * sc.x, -n.y * sc.x + n.z * sc.y); }

// 細かさの違う起伏を重ねる。x はなだらかな起伏（岸の出入り）、y は尾根（山のひだ）。z と w は陰影用で、同じものをもう少し粗くしたもの。
// fp は 1 px が星の上で占める角度。画面で 10 px（陰影は 15 px）より細かくなる起伏は足さないので、遠くから見るほど形が単純になる
vec4 terrain(vec3 p, float fp) {
  vec4 s = vec4(0.0);
  float a = 0.5;
  float f = 2.6;
  for (int i = 0; i < 8; i++) {
    float w = 1.0 - smoothstep(0.05, 0.12, f * fp);
    if (w > 0.0) {
      float v = snoise(p * f + vec3(17.0 * float(i), 3.0, 9.0 - 5.0 * float(i)));
      float r = 1.0 - sqrt(v * v + 0.04); // 尾根の角を丸める
      float w2 = 1.0 - smoothstep(0.04, 0.1, f * fp);
      s += a * vec4(w * v, w * r * r, w2 * v, w2 * r * r);
    }
    f *= 2.1;
    a *= 0.5;
  }
  return s;
}
// 経線・緯線 1 本ぶん。v は目盛りの単位、w はその 1 px あたりの変化。目が minCell px より細かくなったら消す
float gridLine(float v, float w, float minCell) {
  float d = abs(fract(v + 0.5) - 0.5);
  float cell = 1.0 / max(w, 1e-6) / uDpr;
  return (1.0 - smoothstep(0.3, 1.0, d * cell)) * smoothstep(minCell, minCell * 2.2, cell);
}

// 町の灯り。星の表面を立方体の 6 面に分け、面の上の格子ひとマスに 1 つ置く。
// S は格子の細かさ、fp は 1 px が星の上で占める角度、prob はそのマスに灯りがある確率。
// qdx・qdy は、画面で 1 px 動いたときに星の上の点が動く量
float lamps(vec3 q, vec3 qdx, vec3 qdy, float S, float fp, float prob, float seed) {
  float vis = 1.0 - smoothstep(0.045, 0.075, fp * S); // ひとマスが 16 px より小さく見える距離では出さない
  if (vis <= 0.0 || prob <= 0.0) return 0.0;
  vec3 a = abs(q);
  vec3 f;
  vec3 fx;
  vec3 fy;
  float face;
  if (a.x >= a.y && a.x >= a.z) { f = q.xyz; fx = qdx.xyz; fy = qdy.xyz; face = 0.0; }
  else if (a.y >= a.z) { f = q.yzx; fx = qdx.yzx; fy = qdy.yzx; face = 2.0; }
  else { f = q.zxy; fx = qdx.zxy; fy = qdy.zxy; face = 4.0; }
  float sg = f.x < 0.0 ? -1.0 : 1.0;
  vec2 uv = f.yz / abs(f.x);
  vec2 c = floor(uv * S);
  vec3 key = vec3(c, face + sg + seed * 11.0);
  // 町はかたまって現れる：3 マス四方ごとに、町のある区画とない区画に分ける
  if (hash3(vec3(floor(c / 3.0), key.z + 0.5)) > 0.62 || hash3(key + 3.3) > prob) return 0.0;
  vec2 o = (c + 0.5 + 0.3 * (vec2(hash3(key), hash3(key + 7.1)) * 2.0 - 1.0)) / S;
  vec3 dlt = normalize(vec3(sg, o)) - f;
  // 画面の上での距離（px）に直して、どの角度から見ても丸い点にする
  float xx = dot(fx, fx);
  float xy = dot(fx, fy);
  float yy = dot(fy, fy);
  vec2 rhs = vec2(dot(fx, dlt), dot(fy, dlt));
  vec2 off = vec2(yy * rhs.x - xy * rhs.y, xx * rhs.y - xy * rhs.x) / max(xx * yy - xy * xy, 1e-24);
  float d = length(off) / uDpr;
  float size = mix(0.85, 1.9, pow(hash3(key + 9.9), 2.0)); // 大きな町は少なく
  float core = 1.0 - smoothstep(0.4 * size, 1.1 * size, d);
  float halo = 0.3 * exp(-d * d / (1.6 * size * size));
  return max(core, halo) * vis * mix(0.55, 1.0, hash3(key + 5.5));
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * uRes.y) - uShift;
  vec3 rd = normalize(uR * (p.x * uTan) + uU * (p.y * uTan) + uF);
  float b = dot(uPos, rd);
  float d2 = dot(uPos, uPos);
  float disc = b * b - (d2 - 1.0);
  // 空の画素でも、いちばん近い表面の点で模様を計算しておく（縁で微分が乱れないように）
  float t = -b - sqrt(max(disc, 0.0));
  vec3 n = normalize(uPos + t * rd);

  float pix = uTan / (0.5 * uRes.y);
  float dc = sqrt(max(d2 - b * b, 0.0));
  float edgePx = (1.0 - dc) / max(pix * max(-b, 1e-4), 1e-7);
  float front = step(b, 0.0);
  float cover = clamp(edgePx + 0.5, 0.0, 1.0) * front;
  float facing = max(dot(n, -rd), 0.0);

  vec3 q = unrot(n, uRot);
  vec3 dnx = dFdx(n);
  vec3 dny = dFdy(n);
  float fp = max(length(dnx), length(dny)) * uDpr;

  // ---- 高さ。0 が海面 ----
  // 岸を不規則にするため、大きな形を少しゆがめる
  vec2 wn = vec2(snoise(q * 1.9 + vec3(3.1, 0.0, 7.7)), snoise(q * 1.9 + vec3(19.7, 4.0, 0.0)));
  vec3 wq = q + 0.14 * vec3(wn.x, wn.y, 0.4 * wn.y - 0.6 * wn.x);
  float base = 0.0;
  for (int i = 0; i < 6; i++) {
    vec3 dd = wq - uBlob[i].xyz;
    base += exp(-dot(dd, dd) / uBlob[i].w);
  }
  base *= 0.82;
  // 案件の島。頂上は印の真下に来るよう、ゆがめる前の座標で置く
  vec3 tint = vec3(0.0);
  float tw = 0.0;
  float act = 0.0;
  float dark = 0.0; // まだ訪れていない島の度合い
  vec3 wipe = vec3(0.0); // 訪れたとき、島の中心から広がる色の輪
  float wipeK = 0.0;
  for (int i = 0; i < 6; i++) {
    vec3 dd = wq - uIsle[i].xyz;
    float g = exp(-dot(dd, dd) / uIsle[i].w);
    vec3 ds = q - uIsle[i].xyz;
    base += 0.92 * g + 0.34 * exp(-dot(ds, ds) / 0.0055);
    float isle = smoothstep(0.08, 0.3, g);
    float m = isle * mix(0.2, 1.0, uAct[i]);
    tint += uIsleCol[i] * m;
    tw += m;
    act += isle * uAct[i];
    float on = smoothstep(0.0, 0.14, uSeen[i] * 1.2 - (1.0 - g));
    float ring = isle * on * (1.0 - on) * 4.0;
    dark += isle * (1.0 - on);
    wipe += uIsleCol[i] * ring;
    wipeK += ring;
  }
  // 帯から離れたところにある、名前のない陸
  float extra = 1.1 * max(snoise(q * 1.3 + vec3(40.0, 2.0, 9.0)) - 0.08, 0.0) * smoothstep(0.3, 0.62, abs(q.x));
  float mass = base + extra;
  float inland = smoothstep(0.25, 0.9, mass);
  vec4 tn = terrain(q, fp);
  float h = mass - 0.4 + tn.x * (0.21 + 0.09 * inland) + (tn.y - 0.5) * 0.55 * inland;
  float hShade = mass + tn.z * (0.21 + 0.09 * inland) + tn.w * 0.55 * inland;

  // 触った場所が盛り上がり、しばらくして沈む
  for (int i = 0; i < 4; i++) {
    float age = uDropT[i];
    if (age > 0.0) {
      float sg = 0.02 + 0.1 * (1.0 - exp(-age * 0.7));
      float am = uDrop[i].w * smoothstep(0.0, 0.4, age) * exp(-age * 0.28);
      vec3 dd = q - uDrop[i].xyz;
      h += am * exp(-dot(dd, dd) / (2.0 * sg * sg));
    }
  }

  // ---- 岸 ----
  float reveal = uReveal * uReveal * (3.0 - 2.0 * uReveal);
  float hw = max(fwidth(h), 1e-6);
  float hpx = h / hw / uDpr; // 岸までの距離（px）。陸が正
  float land = clamp(h / hw + 0.5, 0.0, 1.0);
  float coast = 1.0 - smoothstep(0.25, 0.8, abs(hpx));
  // 上空では、星の縁に向かって線を消していく
  float rimFade = mix(1.0, smoothstep(0.04, 0.26, facing), uFar);
  float lit = 1.0 - clamp(dark, 0.0, 1.0);

  // ---- 陰影。高さの傾きから、地図の「ぼかし」をつける ----
  float dhx = dFdx(hShade);
  float dhy = dFdy(hShade);
  vec3 r1 = cross(dny, n);
  vec3 r2 = cross(n, dnx);
  float det = dot(dnx, r1);
  vec3 grad = (r1 * dhx + r2 * dhy) / (abs(det) < 1e-14 ? 1e-14 : det);
  grad *= smoothstep(0.03, 0.2, facing) * land;
  grad *= min(1.0, 7.0 / max(length(grad), 1e-4));
  float shadeK = dot(normalize(n - 0.2 * grad), uSun) - dot(n, uSun);
  vec3 landc = mix(uLand, shadeK > 0.0 ? uLandLit : uLandShade, clamp(abs(shadeK) * 1.9, 0.0, 1.0));
  landc = mix(landc, uLandLit, 0.16 * smoothstep(0.0, 1.0, h));
  // まだ訪れていない島は、起伏のない暗い影にしておく
  landc = mix(mix(uSea, uLand, 0.55), landc, lit);

  // ---- 町の灯り。岸に近い低い土地に多い。近づくほど小さな町まで見える ----
  float settle = land * lit * (0.3 + 0.7 * smoothstep(0.5, 0.02, h)) * (0.4 + 0.6 * smoothstep(-0.35, 0.35, wn.y));
  vec3 qdx = unrot(dnx, uRot);
  vec3 qdy = unrot(dny, uRot);
  float lamp = 0.0;
  float cells = 6.5;
  for (int i = 0; i < 8; i++) {
    lamp = max(lamp, lamps(q, qdx, qdy, cells, fp, settle * (1.0 - 0.07 * float(i)), float(i) + 1.0));
    cells *= 2.0;
  }
  lamp *= reveal * smoothstep(0.02, 0.12, facing);
  vec3 seac = mix(uSea, uShoal, exp(min(h, 0.0) * 13.0));

  // ---- 経線と緯線（15°、近づくと 5°、1°）----
  const float S15 = 0.2617994;
  const float S5 = 0.0872665;
  const float S1 = 0.0174533;
  float latr = asin(clamp(q.x, -1.0, 1.0));
  float lonA = atan(q.z, q.y);
  float lonB = atan(-q.z, -q.y);
  float wLon = min(fwidth(lonA), fwidth(lonB));
  float wLat = fwidth(latr);
  float grat = max(gridLine(lonA / S15, wLon / S15, 22.0), gridLine(latr / S15, wLat / S15, 22.0));
  grat = max(grat, 0.7 * max(gridLine(lonA / S5, wLon / S5, 34.0), gridLine(latr / S5, wLat / S5, 34.0)));
  grat = max(grat, 0.5 * max(gridLine(lonA / S1, wLon / S1, 44.0), gridLine(latr / S1, wLat / S1, 44.0)));
  grat *= smoothstep(1.5, 1.25, abs(latr)) * rimFade * reveal;

  float tk = clamp(tw, 0.0, 1.0);
  float ak = clamp(act, 0.0, 1.0);
  vec3 tcol = tint / max(tw, 1e-4);
  vec3 lcol = mix(uLine, tcol, tk);

  vec3 surf = mix(seac, landc, land);
  surf = mix(surf, tcol, 0.14 * ak * land * lit);
  surf = mix(surf, uLine, grat * uGrat * (1.0 - 0.7 * land));
  surf = mix(surf, lcol, coast * mix(0.36, 0.8, lit) * mix(1.0, rimFade, 0.6));
  surf = mix(surf, wipe / max(wipeK, 1e-4), clamp(wipeK, 0.0, 1.0) * 0.8 * land);
  surf *= mix(uDim, 1.0, smoothstep(-0.35, 0.75, dot(n, uSun)));
  // 灯りは、星の暗い側でも暗くしない
  surf = mix(surf, uLight, clamp(lamp * uLightK, 0.0, 1.0));

  // 空。星の縁にだけ薄いもや
  float hgt = b < 0.0 ? dc - 1.0 : (sqrt(d2) - 1.0) + b * 0.6;
  float haze = exp(-max(hgt, 0.0) / uHazeH);
  vec3 col = mix(uSky, uHaze, haze * 0.9);
  vec3 sd = rd * 70.0;
  vec3 cell = floor(sd);
  float star = step(0.94, hash3(cell)) * (1.0 - smoothstep(0.03, 0.09, length(fract(sd) - 0.5))) * mix(0.35, 1.0, hash3(cell + 3.3));
  col = mix(col, uLine, star * uStars * (1.0 - haze));

  col = mix(col, surf, cover);
  float rim = (1.0 - smoothstep(0.0, 1.3, abs(edgePx) / uDpr)) * front;
  col = mix(col, uLine, rim * 0.3);
  fragColor = vec4(col, 1.0);
}`;
