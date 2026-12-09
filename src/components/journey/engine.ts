import { INK, type Rgb, SKIES, type SkyName, rgba } from "./palette";
import { FRAG, VERT } from "./shader";

/**
 * トップページの「星をめぐる」動きを受け持つ。
 *
 * 画面（journey.tsx）が並べた要素を探して、次のことだけを行う。
 * - 星を描く（WebGL2）。その上に航路・印・飛行機・引き出し線を重ねる（2D キャンバス）
 * - 入口 → 上昇 → 上空 → 降下 の切り替えと、スクロール位置に合わせた星の回転
 * - 上空の欄の出し入れ（透明度と位置を CSS 変数で渡す）
 *
 * 文章や色の出し分けには触れない。
 */

type Vec3 = [number, number, number];

export type Stop = {
  /** 星の上の印に添える名前 */
  label: string;
  /** 進む向きの帯（星をひと回りする大円）からの横ずれ */
  x: number;
  /** 案件の島なら、その呼び名・色・大きさ */
  isle?: { code: string; rgb: Rgb; width: number };
};

export type Journey = {
  enter(): void;
  leave(): void;
  goTo(index: number): void;
  /** 入口を飛ばして、上空の指定の場所から始める */
  skipTo(index: number): void;
  setSky(name: SkyName): void;
  resetSeen(): void;
  destroy(): void;
};

/** シェーダーが持てる島の数 */
export const MAX_ISLES = 6;
const SEEN_KEY = "journey-seen";

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const sstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const smoother = (t: number) => t * t * t * (t * (6 * t - 15) + 10);

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/** x 軸まわりに回す。星は、この向きに回って場所を正面へ運ぶ */
const rotX = (v: Vec3, a: number): Vec3 => {
  const s = Math.sin(a);
  const c = Math.cos(a);
  return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
};
/** 帯に沿って alpha だけ進み、横に x だけずれた点 */
const onBelt = (alpha: number, x: number): Vec3 => {
  const y = Math.sqrt(1 - x * x);
  return [x, y * Math.cos(alpha), -y * Math.sin(alpha)];
};
const slerp = (a: Vec3, b: Vec3, t: number): Vec3 => {
  const w = Math.acos(clamp(dot(a, b), -1, 1));
  const sw = Math.sin(w) || 1;
  const ka = Math.sin((1 - t) * w) / sw;
  const kb = Math.sin(t * w) / sw;
  return [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
};

// 出発地・自己紹介・スキルが載る、ひと続きの陸（帯の −55°〜+45° あたり）。[帯に沿った位置, 横ずれ, 広がり]。
// 帯の少し右に寄せてあるので、入口ではその西の岸に沿って飛ぶことになる
const LAND = [
  [-0.9, 0.16, 0.03],
  [-0.62, 0.2, 0.045],
  [-0.3, 0.15, 0.055],
  [0.02, 0.14, 0.06],
  [0.36, 0.17, 0.05],
  [0.7, 0.1, 0.04],
].flatMap(([alpha, x, width]) => [...onBelt(alpha, x), width]);

const H0 = 0.045; // 入口での高さ（星の半径 = 1）
const TAN_G = Math.tan(30 * DEG); // 入口では広く見る
const TAN_O = Math.tan(20 * DEG); // 上空では狭く見る
const PSI0 = 0.38; // 入口では、出発地の少し手前の岸沿いから飛びはじめる（rad）
const GLIDE = 40; // 出発地に近づくほどゆっくりになる。その時定数（秒）
const LIFT = 0.075; // 航路の弧が、星の表面からいちばん浮く高さ
const SUN = norm([-0.35, 0.55, -0.75]);
// 上から見た飛行機。機首が +x
// スクロールをこれだけ戻したら、飛行機の向きを返す（止まる場所 1 つぶん = 1）
const TURN = 0.012;
const PLANE_PATH =
  "M11.5 0 L3.5 -1.7 L-2 -9.5 L-4.8 -9.5 L-2.2 -1.6 L-7.6 -1.3 L-9.6 -4.2 L-11.4 -4.2 L-10.2 0 L-11.4 4.2 L-9.6 4.2 L-7.6 1.3 L-2.2 1.6 L-4.8 9.5 L-2 9.5 L3.5 1.7 Z";

const UNIFORMS = [
  "uRes",
  "uDpr",
  "uReveal",
  "uPos",
  "uR",
  "uU",
  "uF",
  "uTan",
  "uShift",
  "uRot",
  "uBlob",
  "uIsle",
  "uIsleCol",
  "uAct",
  "uDrop",
  "uDropT",
  "uSky",
  "uHaze",
  "uSea",
  "uShoal",
  "uLand",
  "uLandLit",
  "uLandShade",
  "uLine",
  "uGrat",
  "uDim",
  "uStars",
  "uSun",
  "uHazeH",
  "uSeen",
  "uLight",
  "uLightK",
  "uFar",
] as const;
type Uniforms = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

function setupGl(canvas: HTMLCanvasElement): { gl: WebGL2RenderingContext; U: Uniforms } | null {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" });
  if (!gl) return null;
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn(gl.getShaderInfoLog(shader));
      return null;
    }
    return shader;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  const program = gl.createProgram();
  if (!vs || !fs || !program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn(gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "aPosition");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const U = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)])) as Uniforms;
  return { gl, U };
}

const IDLE: Journey = {
  enter() {},
  leave() {},
  goTo() {},
  skipTo() {},
  setSky() {},
  resetSeen() {},
  destroy() {},
};

/**
 * @param root 画面全体を包む要素。data-ui（gate / flight / orbit）と data-track をここに書く
 * @param stops 止まる場所。先頭が出発地で、最後は出発地に戻る
 * @param onSeen 訪れた島（呼び名の一覧）が変わったときに呼ぶ
 */
export function createJourney(root: HTMLElement, stops: Stop[], onSeen: (codes: string[]) => void): Journey {
  const found = {
    gl: root.querySelector<HTMLCanvasElement>("canvas[data-gl]"),
    overlay: root.querySelector<HTMLCanvasElement>("canvas[data-overlay]"),
  };
  const found2d = found.overlay?.getContext("2d");
  if (!found.gl || !found.overlay || !found2d || stops.length < 2) return IDLE;
  const glc: HTMLCanvasElement = found.gl;
  const ovc: HTMLCanvasElement = found.overlay;
  const ctx: CanvasRenderingContext2D = found2d;
  const enterEl = root.querySelector<HTMLElement>("[data-enter]");

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const doc = document.documentElement;
  const LAST = stops.length - 1;
  const SEG = TAU / LAST;
  const places = stops.map((stop, i) => onBelt(SEG * i, stop.x));
  // 島の番号（シェーダーの配列の位置）と、止まる場所の番号の対応
  const isleStops = stops.flatMap((stop, i) => (stop.isle ? [i] : [])).slice(0, MAX_ISLES);
  const isleOf = stops.map((_, i) => isleStops.indexOf(i));
  const isles = isleStops.map((i) => stops[i].isle as NonNullable<Stop["isle"]>);
  const N = isles.length;

  const blocks = Array.from(root.querySelectorAll<HTMLElement>("[data-block]")).map((el) => ({
    el,
    eyebrow: el.querySelector<HTMLElement>("[data-eyebrow]") ?? el,
    pass: el.hasAttribute("data-pass"),
    o: -1,
    dy: 0,
    on: false,
    p: -1,
  }));
  const railButtons = Array.from(root.querySelectorAll<HTMLElement>("[data-rail]"));

  // キャンバスに書く文字は、CSS で決めた書体に合わせる
  const style = getComputedStyle(root);
  const textFont = `500 11px ${style.getPropertyValue("--text").trim() || "sans-serif"}`;
  const monoFont = `500 10px ${style.getPropertyValue("--mono").trim() || "monospace"}`;

  /* ---------- 訪れた島の記録（この端末の中にだけ残す） ---------- */
  const seen = new Set<string>();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
    if (Array.isArray(saved)) {
      for (const code of saved) if (isles.some((isle) => isle.code === code)) seen.add(code);
    }
  } catch {}
  const seenK = new Float32Array(MAX_ISLES); // 島ごとの、灯りがともっている度合い
  isles.forEach((isle, j) => {
    seenK[j] = seen.has(isle.code) ? 1 : 0;
  });
  const publishSeen = () => {
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
    } catch {}
    onSeen([...seen]);
  };
  onSeen([...seen]);

  /* ---------- 状態 ---------- */
  const state = {
    mode: "gate" as "gate" | "up" | "orbit" | "down",
    u: 0, // 0 = 入口の高さ、1 = 上空
    t0: 0,
    psi: reduced ? -0.25 : -PSI0, // 入口で飛んでいる位置（出発地が 0）
    psiE: 0, // ENTER を押したときの位置と速さ
    vE: 0,
    rot: 0, // 星の回転
    rotFrom: 0,
    rotTo: 0,
    s: 0, // スクロール位置（0〜LAST）
    sS: 0, // なめらかに追いかける値
    dir: 1, // 飛行機が進んでいる向き（1 = 先へ、-1 = 戻る）
    turnAt: 0, // いまの向きで、いちばん先まで進んだ位置
    back: 0, // 機首の向き（0 = 先へ、1 = 戻る）。dir をなめらかに追いかける
    time: 3,
    reveal: reduced ? 1 : 0,
    ui: 0, // 上空の欄が出ている度合い（引き出し線をこれに合わせる）
    quality: 1,
    slowFrames: 0,
    slowTotal: 0,
  };
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  const drops = [0, 1, 2, 3].map(() => ({ q: [0, 1, 0] as Vec3, t: -1, w: 0 }));
  let nextDrop = 0;
  let dirty = true;
  let sky = SKIES.night;
  let W = 1;
  let H = 1;
  let lay = { r: 0.7, cx: 0, cy: 0 };
  root.dataset.ui = "gate";
  delete root.dataset.track;

  /* ---------- 視点。入口の高さから上空までを 1 つの式でつなぐ ---------- */
  function camera(u: number) {
    const k = u * u * (3 - 2 * u);
    const tan = lerp(TAN_G, TAN_O, k);
    const dEnd = Math.sqrt(1 + 1 / (lay.r * TAN_O) ** 2);
    const h = H0 * ((dEnd - 1) / H0) ** u; // 高さは倍々で上げる
    const d = 1 + h;
    const rho = Math.asin(1 / d); // 星の見かけの半径（角度）
    // 地平線を画面中央より少し上に保ったまま、最後は星の中心を向く
    const a = lerp(Math.atan(0.16 * TAN_G), Math.asin(1 / dEnd), k);
    const th = Math.PI / 2 - rho + a;
    const s = Math.sin(th);
    const c = Math.cos(th);
    const up0: Vec3 = [0, c, -s];
    const px = ptr.x * 0.035 * (1 - 0.5 * k);
    const py = ptr.y * 0.022 * (1 - 0.5 * k);
    const f = norm([px, -s + up0[1] * py, -c + up0[2] * py]);
    const r = norm(cross(f, up0));
    const up = cross(r, f);
    const shift = sstep(0.4, 1, u);
    return { pos: [0, d, 0] as Vec3, r, up, f, tan, sx: lay.cx * shift, sy: lay.cy * shift, h };
  }
  let cam = camera(0);

  const project = (P: Vec3): [number, number] | null => {
    const v: Vec3 = [P[0] - cam.pos[0], P[1] - cam.pos[1], P[2] - cam.pos[2]];
    const z = dot(v, cam.f);
    if (z <= 1e-4) return null;
    const x = dot(v, cam.r) / z / cam.tan + cam.sx;
    const y = dot(v, cam.up) / z / cam.tan + cam.sy;
    return [W / 2 + (x * H) / 2, H / 2 - (y * H) / 2];
  };
  /** 画面の点から星の表面へ。当たらなければ null */
  const pick = (clientX: number, clientY: number): Vec3 | null => {
    const x = ((clientX - W / 2) / (H / 2) - cam.sx) * cam.tan;
    const y = ((H / 2 - clientY) / (H / 2) - cam.sy) * cam.tan;
    const rd = norm([
      cam.r[0] * x + cam.up[0] * y + cam.f[0],
      cam.r[1] * x + cam.up[1] * y + cam.f[1],
      cam.r[2] * x + cam.up[2] * y + cam.f[2],
    ]);
    const b = dot(cam.pos, rd);
    const disc = b * b - (dot(cam.pos, cam.pos) - 1);
    if (disc <= 0 || b >= 0) return null;
    const t = -b - Math.sqrt(disc);
    return norm([cam.pos[0] + rd[0] * t, cam.pos[1] + rd[1] * t, cam.pos[2] + rd[2] * t]);
  };
  /** スクロール位置から星の回転へ。止まる場所の正面で少しとどまる */
  const phiOf = (s: number) => {
    const i = Math.min(Math.floor(s), LAST - 1);
    const fr = s - i;
    return (i + lerp(fr, fr * fr * (3 - 2 * fr), 0.7)) * SEG;
  };

  /* ---------- 星を描く ---------- */
  const webgl = setupGl(glc);
  if (!webgl) glc.hidden = true;
  const blobBuf = new Float32Array(LAND);
  const isleBuf = new Float32Array(MAX_ISLES * 4);
  const isleCol = new Float32Array(MAX_ISLES * 3);
  const actBuf = new Float32Array(MAX_ISLES);
  const dropBuf = new Float32Array(16);
  const dropAge = new Float32Array(4);
  // 使わない島の枠は、広がりをごく小さくして何も描かせない
  for (let j = 0; j < MAX_ISLES; j++) isleBuf[j * 4 + 3] = 1e-4;
  isles.forEach((isle, j) => {
    isleBuf.set([...places[isleStops[j]], isle.width], j * 4);
  });

  function drawScene(k: number) {
    if (!webgl) return;
    const { gl, U } = webgl;
    const c3 = (loc: WebGLUniformLocation | null, c: Rgb) => gl.uniform3f(loc, c[0] / 255, c[1] / 255, c[2] / 255);
    gl.uniform2f(U.uRes, glc.width, glc.height);
    gl.uniform1f(U.uDpr, glc.height / H);
    gl.uniform1f(U.uReveal, state.reveal);
    gl.uniform1f(U.uHazeH, lerp(0.035, 0.02, k));
    gl.uniform1f(U.uFar, k);
    gl.uniform3fv(U.uPos, cam.pos);
    gl.uniform3fv(U.uR, cam.r);
    gl.uniform3fv(U.uU, cam.up);
    gl.uniform3fv(U.uF, cam.f);
    gl.uniform1f(U.uTan, cam.tan);
    gl.uniform2f(U.uShift, cam.sx, cam.sy);
    gl.uniform2f(U.uRot, Math.sin(state.rot), Math.cos(state.rot));
    isles.forEach((isle, j) => {
      const c = sky.accent(isle.rgb);
      isleCol.set([c[0] / 255, c[1] / 255, c[2] / 255], j * 3);
    });
    gl.uniform4fv(U.uBlob, blobBuf);
    gl.uniform4fv(U.uIsle, isleBuf);
    gl.uniform3fv(U.uIsleCol, isleCol);
    gl.uniform1fv(U.uAct, actBuf);
    gl.uniform1fv(U.uSeen, seenK);
    drops.forEach((drop, i) => {
      dropBuf.set(drop.q, i * 4);
      dropBuf[i * 4 + 3] = drop.w;
      dropAge[i] = drop.t < 0 ? -1 : state.time - drop.t;
    });
    gl.uniform4fv(U.uDrop, dropBuf);
    gl.uniform1fv(U.uDropT, dropAge);
    c3(U.uSky, sky.sky);
    c3(U.uHaze, sky.haze);
    c3(U.uSea, sky.sea);
    c3(U.uShoal, sky.shoal);
    c3(U.uLand, sky.land);
    c3(U.uLandLit, sky.lit);
    c3(U.uLandShade, sky.shade);
    c3(U.uLine, sky.line);
    c3(U.uLight, sky.light);
    gl.uniform1f(U.uLightK, sky.lightK);
    gl.uniform1f(U.uGrat, sky.grat);
    gl.uniform1f(U.uDim, sky.dim);
    gl.uniform1f(U.uStars, sky.stars);
    gl.uniform3fv(U.uSun, SUN);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /* ---------- 上に重ねる線：航路、場所の印、飛行機、欄から場所への引き出し線 ---------- */
  /** 星の上の点を画面へ。裏側なら null。vis は縁に近いほど 0 */
  const place = (q: Vec3) => {
    const P = rotX(q, state.rot);
    const facing = dot(P, cam.pos);
    if (facing <= 1.0) return null;
    const s = project(P);
    return s ? { x: s[0], y: s[1], vis: sstep(1.0, 1.0 + 0.22 * cam.h, facing) } : null;
  };
  /** 星から浮いた点を画面へ。星の陰に入っていれば null */
  const placeAt = (q: Vec3) => {
    const P = rotX(q, state.rot);
    const D: Vec3 = [P[0] - cam.pos[0], P[1] - cam.pos[1], P[2] - cam.pos[2]];
    const a = dot(D, D);
    const b = dot(cam.pos, D);
    const disc = b * b - a * (dot(cam.pos, cam.pos) - 1);
    if (disc > 0) {
      const t = (-b - Math.sqrt(disc)) / a;
      if (t > 0 && t < 0.9995) return null;
    }
    const s = project(P);
    return s ? { x: s[0], y: s[1] } : null;
  };
  /** 航路は、止まる場所どうしを結ぶ弧。途中で星の表面から少し浮く */
  const arcAt = (i: number, t: number): Vec3 => {
    const g = norm(slerp(places[i], places[i + 1], t));
    const r = 1 + LIFT * Math.sin(Math.PI * t);
    return [g[0] * r, g[1] * r, g[2] * r];
  };
  const plane = new Path2D(PLANE_PATH);
  let heading = -Math.PI / 2;
  function drawPlane(x: number, y: number, scale: number, fill: string, edge: string | null, alpha: number) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(heading);
    ctx.scale(scale, scale);
    ctx.globalAlpha = Math.min(1, alpha);
    if (edge) {
      ctx.lineWidth = 2.6 / scale;
      ctx.lineJoin = "round";
      ctx.strokeStyle = edge;
      ctx.stroke(plane);
    }
    ctx.fillStyle = fill;
    ctx.fill(plane);
    ctx.restore();
  }

  function drawOverlay(k: number) {
    const dpr = ovc.width / W;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!webgl || k < 0.02) return;
    const day = sky === SKIES.day;
    const at = clamp(state.sS, 0, LAST); // 飛行機がいる位置
    const leg = Math.min(Math.floor(at), LAST - 1);
    const fr = at - leg;

    // 航路：飛んだところは実線、これから飛ぶところは点線
    ctx.lineWidth = 1;
    const strokeArc = (i: number, t0: number, t1: number, dashed: boolean, alpha: number) => {
      if (t1 - t0 < 1e-3) return;
      const n = Math.max(2, Math.ceil(26 * (t1 - t0)));
      ctx.setLineDash(dashed ? [2, 5] : []);
      ctx.strokeStyle = rgba(sky.line, alpha * k);
      ctx.beginPath();
      let open = false;
      for (let j = 0; j <= n; j++) {
        const s = placeAt(arcAt(i, lerp(t0, t1, j / n)));
        if (!s) {
          open = false;
          continue;
        }
        if (open) ctx.lineTo(s.x, s.y);
        else ctx.moveTo(s.x, s.y);
        open = true;
      }
      ctx.stroke();
    };
    for (let i = 0; i < LAST; i++) {
      if (i < leg) strokeArc(i, 0, 1, false, 0.5);
      else if (i > leg) strokeArc(i, 0, 1, true, 0.45);
      else {
        strokeArc(i, 0, fr, false, 0.8);
        strokeArc(i, fr, 1, true, 0.45);
      }
    }
    ctx.setLineDash([]);

    // 場所の印。案件の島は、訪れるまで中が空の四角
    ctx.textBaseline = "middle";
    const marks = places.map(place);
    marks.forEach((m, i) => {
      if (!m || i === LAST) return;
      const a = m.vis * k;
      const j = isleOf[i];
      if (j < 0) {
        const r = i === 0 ? 4.5 : 3;
        ctx.fillStyle = rgba(sky.sky, 0.9 * a);
        ctx.strokeStyle = rgba(sky.line, 0.9 * a);
        ctx.beginPath();
        ctx.arc(m.x, m.y, r, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = rgba(sky.line, 0.78 * a);
        ctx.font = textFont;
        ctx.fillText(stops[i].label, m.x + r + 7, m.y - 10);
        return;
      }
      const been = seenK[j] > 0.5;
      const c = sky.accent(isles[j].rgb);
      const half = 3 + actBuf[j] * 1.5;
      ctx.fillStyle = been ? rgba(c, a) : rgba(sky.sky, 0.9 * a);
      ctx.fillRect(m.x - half, m.y - half, half * 2, half * 2);
      if (!been) {
        ctx.strokeStyle = rgba(c, a);
        ctx.strokeRect(m.x - half + 0.5, m.y - half + 0.5, half * 2 - 1, half * 2 - 1);
      }
      ctx.fillStyle = rgba(sky.line, (been ? 0.85 : 0.55) * a);
      ctx.font = monoFont;
      ctx.fillText(isles[j].code, m.x + 10, m.y - 10);
    });

    // 飛行機。弧の上にいて、真下の地面に影を落とす
    const sp = placeAt(arcAt(leg, fr));
    if (sp) {
      const e = 0.015;
      // 戻る向きで止まる場所の真上にいるときは、来た道（1 つ前の区間）に機首を合わせる
      const onPrev = state.dir < 0 && fr < 1e-4 && leg > 0;
      const hl = onPrev ? leg - 1 : leg;
      const hf = onPrev ? 1 : fr;
      const pa = placeAt(arcAt(hl, Math.max(0, hf - e)));
      const pb = placeAt(arcAt(hl, Math.min(1, hf + e)));
      if (pa && pb && Math.hypot(pb.x - pa.x, pb.y - pa.y) > 0.3) {
        heading = Math.atan2(pb.y - pa.y, pb.x - pa.x) + Math.PI * state.back;
      }
      const lift = Math.sin(Math.PI * fr);
      const d = cam.pos[1];
      const radius = H / 2 / (cam.tan * Math.sqrt(d * d - 1)); // 星の見かけの半径（px）
      const size = clamp(radius / 324, 0.62, 1) * (0.82 + 0.4 * lift);
      const ground = place(norm(slerp(places[leg], places[leg + 1], fr)));
      if (ground && lift > 0.03) {
        const shadow = (day ? 0.16 : 0.34) * lift * ground.vis * k;
        drawPlane(ground.x, ground.y, size * 0.8, rgba(day ? INK : [0, 0, 0]), null, shadow);
      }
      drawPlane(sp.x, sp.y, size, rgba(sky.line), rgba(sky.sky), k);
    }

    // いま読んでいる欄から、その場所へ線を引く。チケットでは、切り取り線の端から引く
    if (state.ui < 0.02) return;
    blocks.forEach((b, i) => {
      if (b.o < 0.05) return;
      const m = marks[i];
      if (!m) return;
      const rect = b.eyebrow.getBoundingClientRect();
      const x0 = rect.right;
      const y0 = b.pass ? rect.bottom - 0.5 : rect.top + rect.height / 2;
      const dx = m.x - x0;
      const dy = m.y - y0;
      const j = isleOf[i];
      ctx.strokeStyle = rgba(j >= 0 ? sky.accent(isles[j].rgb) : sky.line, 0.85 * b.o * m.vis * k * state.ui);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      if (Math.abs(dx) > Math.abs(dy)) ctx.lineTo(m.x - Math.sign(dx) * Math.abs(dy), y0);
      else ctx.lineTo(x0, m.y - Math.sign(dy) * Math.abs(dx));
      ctx.lineTo(m.x, m.y);
      ctx.stroke();
    });
  }

  /* ---------- 上空の欄と右端の目盛りを、スクロール位置に合わせる ---------- */
  let railAt = -1;
  function updateBlocks(s: number) {
    blocks.forEach((b, i) => {
      const o = Math.round(clamp(1 - Math.abs(s - i) * 2.4, 0, 1) * 1000) / 1000;
      const dy = Math.round((i - s) * 44 * 10) / 10;
      if (o !== b.o) {
        b.o = o;
        b.el.style.setProperty("--o", String(o));
      }
      if (dy !== b.dy && (o > 0 || b.dy !== 0)) {
        b.dy = dy;
        b.el.style.setProperty("--dy", `${dy}px`);
      }
      const on = o > 0.6;
      if (on !== b.on || b.el.inert === on) {
        b.on = on;
        b.el.toggleAttribute("data-on", on);
        b.el.inert = !on;
      }
      // チケットの上の区間：前の場所からどこまで飛んだか
      if (b.pass && o > 0) {
        const p = Math.round(clamp(s - (i - 1), 0, 1) * 200) / 200;
        if (p !== b.p) {
          b.p = p;
          b.el.style.setProperty("--p", String(p));
        }
      }
    });
    const at = clamp(Math.round(s), 0, LAST);
    if (at !== railAt) {
      railAt = at;
      railButtons.forEach((button, i) => button.setAttribute("aria-current", i === at ? "true" : "false"));
    }
  }

  /* ---------- 画面の大きさ ---------- */
  function readScroll() {
    const max = doc.scrollHeight - innerHeight;
    state.s = max > 4 ? clamp(scrollY / max, 0, 1) * LAST : 0;
    dirty = true;
  }
  function resize() {
    W = glc.clientWidth || innerWidth;
    H = glc.clientHeight || innerHeight;
    const asp = W / H;
    // 横長：欄を左、星を右。縦長：星を上、欄を下
    lay =
      asp >= 1.15
        ? { r: Math.min(0.72, 0.45 * asp), cx: asp * 0.36, cy: -0.02 }
        : { r: Math.min(0.4, 0.8 * asp), cx: 0, cy: 0.46 };
    const base = Math.min(devicePixelRatio || 1, 2);
    // 4K などでも重くなりすぎないよう、総ピクセル数に上限を設ける
    const scale = Math.min(base, Math.sqrt(3200000 / (W * H))) * state.quality;
    glc.width = Math.max(1, Math.round(W * scale));
    glc.height = Math.max(1, Math.round(H * scale));
    ovc.width = Math.max(1, Math.round(W * base));
    ovc.height = Math.max(1, Math.round(H * base));
    webgl?.gl.viewport(0, 0, glc.width, glc.height);
    readScroll();
  }
  const scrollToStop = (index: number, behavior: ScrollBehavior) => {
    const max = doc.scrollHeight - innerHeight;
    scrollTo({ top: (max * clamp(index, 0, LAST)) / LAST, behavior });
  };

  /* ---------- 入る、戻る ---------- */
  function enter() {
    if (state.mode !== "gate") return;
    state.mode = "up";
    state.t0 = performance.now();
    state.psiE = state.psi;
    state.vE = reduced ? 0 : -state.psi / GLIDE;
    root.dataset.ui = "flight";
    dirty = true;
  }
  function arrive() {
    root.dataset.ui = "orbit";
    root.dataset.track = "on";
    blocks[0]?.el.focus({ preventScroll: true });
  }
  function leave() {
    if (state.mode !== "orbit") return;
    state.mode = "down";
    state.t0 = performance.now();
    // 降りながら、入口で飛びはじめる場所へ、近いほうの向きで星を回す
    const to = reduced ? -0.25 : -PSI0;
    state.rotFrom = state.rot;
    state.rotTo = to + TAU * Math.round((state.rot - to) / TAU);
    root.dataset.ui = "flight";
    delete root.dataset.track;
    scrollTo({ top: 0, behavior: "instant" });
    state.s = 0;
    dirty = true;
  }
  /** 飛行機を、先へ進む向きに戻す */
  function faceForward() {
    state.dir = 1;
    state.back = 0;
    state.turnAt = state.sS;
  }
  function landed() {
    state.psi = reduced ? -0.25 : -PSI0;
    state.sS = 0;
    faceForward();
    updateBlocks(0);
    enterEl?.focus({ preventScroll: true });
  }
  function skipTo(index: number) {
    state.mode = "orbit";
    state.u = 1;
    state.psi = 0;
    state.reveal = 1;
    root.dataset.ui = "orbit";
    root.dataset.track = "on";
    // スクロールできる長さは、上の属性が効いてから伸びる。伸びたあとの長さで位置を決める
    scrollToStop(index, "instant");
    readScroll();
    state.sS = state.s;
    faceForward();
    dirty = true;
  }

  /* ---------- 毎フレーム ---------- */
  let raf = 0;
  let last = 0;
  let drawn: number[] = [];
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const elapsed = (now - (last || now)) / 1000;
    last = now;
    const dt = Math.min(elapsed, 0.05);

    // 直近 45 フレームの平均が 40fps を下回っていたら、解像度を 2 割落とす
    if (!reduced && elapsed > 0 && elapsed < 0.25) {
      state.slowFrames += 1;
      state.slowTotal += elapsed;
      if (state.slowFrames >= 45) {
        if (state.slowTotal / state.slowFrames > 1 / 40 && state.quality > 0.45) {
          state.quality *= 0.8;
          resize();
        }
        state.slowFrames = 0;
        state.slowTotal = 0;
      }
    }

    if (state.mode === "up" || state.mode === "down") {
      const up = state.mode === "up";
      const span = reduced ? 0.001 : up ? 4.6 : 3.8;
      const tt = (now - state.t0) / 1000;
      const p = clamp(tt / span, 0, 1);
      const e = 6 * p * p - 8 * p * p * p + 3 * p * p * p * p; // 出だしで加速し、長くなめらかに止まる
      state.u = up ? e : 1 - e;
      // 上がりながら、押したときの速さのまま前へ進み、出発地の真上で止まる
      if (up) state.psi = (state.psiE + state.vE * Math.min(tt, span)) * (1 - smoother(clamp(p / 0.86, 0, 1)));
      else state.rot = lerp(state.rotFrom, state.rotTo, smoother(p));
      if (up && p >= 0.72 && root.dataset.ui !== "orbit") arrive();
      if (!up && p >= 0.8 && root.dataset.ui !== "gate") root.dataset.ui = "gate";
      if (p >= 1) {
        if (!up) landed();
        state.mode = up ? "orbit" : "gate";
      }
      dirty = true;
    } else if (state.mode === "gate" && !reduced) {
      state.psi -= state.psi * (1 - Math.exp(-dt / GLIDE));
    }

    const uiTo = root.dataset.ui === "orbit" ? 1 : 0;
    if (state.ui !== uiTo) {
      state.ui = reduced ? uiTo : state.ui + (uiTo - state.ui) * (1 - Math.exp(-dt * 4));
      if (Math.abs(uiTo - state.ui) < 0.004) state.ui = uiTo;
      dirty = true;
    }
    if (!reduced) {
      state.time += dt;
      state.reveal = Math.min(1, state.reveal + dt / 2.6);
      const ease = 1 - Math.exp(-dt * 5);
      ptr.x += (ptr.tx - ptr.x) * ease;
      ptr.y += (ptr.ty - ptr.y) * ease;
      state.sS += (state.s - state.sS) * (1 - Math.exp(-dt * 5.5));
      if (Math.abs(state.s - state.sS) < 0.0004) state.sS = state.s;
    } else {
      state.sS = state.s;
    }
    if (state.mode === "orbit") state.rot = phiOf(state.sS);
    else if (state.mode !== "down") state.rot = state.psi + phiOf(state.sS);

    // スクロールを戻したら、飛行機は機首を返して来た道を戻る。小さな揺り戻しでは返さない
    if (state.mode === "orbit") {
      const ahead = (state.sS - state.turnAt) * state.dir;
      if (ahead > 0) state.turnAt = state.sS;
      else if (ahead < -TURN) {
        state.dir = -state.dir;
        state.turnAt = state.sS;
      }
    }
    const backTo = state.dir < 0 ? 1 : 0;
    if (state.back !== backTo) {
      state.back = reduced ? backTo : state.back + (backTo - state.back) * (1 - Math.exp(-dt * 7));
      if (Math.abs(backTo - state.back) < 0.004) state.back = backTo;
    }

    // 案件の島の真上で止まったら、その島を「訪れた」ことにして灯りをともす
    if (state.mode === "orbit") {
      const stop = Math.round(state.sS);
      const j = isleOf[stop] ?? -1;
      const settled = Math.abs(state.sS - stop) < 0.08 && Math.abs(state.s - state.sS) < 0.15;
      if (j >= 0 && settled && !seen.has(isles[j].code)) {
        seen.add(isles[j].code);
        publishSeen();
      }
    }
    for (let j = 0; j < N; j++) {
      const to = seen.has(isles[j].code) ? 1 : 0;
      if (seenK[j] !== to) seenK[j] = reduced || !to ? to : Math.min(1, seenK[j] + dt / 1.7);
    }

    // 前のフレームから何も変わっていなければ、描き直さない
    const wet = drops.some((drop) => drop.t >= 0 && state.time - drop.t < 16);
    const lit = seenK.reduce((sum, v) => sum + v, 0);
    const sig = [
      state.rot,
      state.u,
      ptr.x,
      ptr.y,
      state.sS,
      state.reveal,
      state.ui,
      wet ? state.time : 0,
      lit,
      state.back,
    ];
    if (!dirty && sig.every((v, i) => Math.abs(v - drawn[i]) < 1e-6)) return;
    drawn = sig;
    dirty = false;

    cam = camera(state.u);
    const k = sstep(0.3, 0.95, state.u);
    isleStops.forEach((stop, j) => {
      actBuf[j] = clamp(1 - Math.abs(state.sS - stop) * 1.5, 0, 1) * k;
    });
    if (state.mode !== "down") updateBlocks(state.sS);
    drawScene(k);
    drawOverlay(k);
  }
  const play = () => {
    if (raf) return;
    last = 0;
    raf = requestAnimationFrame(frame);
  };
  const pause = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };

  /* ---------- 操作 ---------- */
  const listeners = new AbortController();
  const { signal } = listeners;
  const passive = { passive: true, signal } as const;
  const sheetOpen = () => document.querySelector("dialog[open]") !== null;

  addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Enter" || state.mode !== "gate" || sheetOpen()) return;
      // 夜と昼のスイッチなど、ほかのボタンの上で押したときはそちらを優先する
      if (e.target instanceof Element && e.target.closest("button, a") && e.target !== enterEl) return;
      e.preventDefault();
      enter();
    },
    { signal },
  );
  addEventListener(
    "wheel",
    (e) => {
      if (state.mode === "gate" && e.deltaY > 6 && !sheetOpen()) enter();
    },
    passive,
  );
  let touchY: number | null = null;
  addEventListener(
    "touchstart",
    (e) => {
      touchY = e.touches[0]?.clientY ?? null;
    },
    passive,
  );
  addEventListener(
    "touchmove",
    (e) => {
      const y = e.touches[0]?.clientY;
      if (state.mode === "gate" && touchY !== null && y !== undefined && touchY - y > 40 && !sheetOpen()) enter();
    },
    passive,
  );
  addEventListener("scroll", readScroll, passive);
  addEventListener("resize", resize, { signal });
  const observer = new ResizeObserver(resize);
  observer.observe(glc);
  document.addEventListener("visibilitychange", () => (document.hidden ? pause() : play()), { signal });
  addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse" || reduced) return;
      ptr.tx = clamp((e.clientX / W) * 2 - 1, -1, 1);
      ptr.ty = clamp(1 - (e.clientY / H) * 2, -1, 1);
    },
    passive,
  );
  // 星を押すと、そこがしばらく盛り上がる
  addEventListener(
    "pointerdown",
    (e) => {
      if (reduced || e.button !== 0) return;
      if (e.target instanceof Element && e.target.closest("a, button, dialog")) return;
      const hit = pick(e.clientX, e.clientY);
      if (!hit) return;
      const drop = drops[nextDrop];
      nextDrop = (nextDrop + 1) % drops.length;
      drop.q = rotX(hit, -state.rot);
      drop.t = state.time;
      drop.w = 0.8;
    },
    passive,
  );

  resize();
  updateBlocks(0);
  document.fonts?.ready.then(() => {
    dirty = true;
  });
  play();

  return {
    enter,
    leave,
    skipTo,
    goTo: (index) => scrollToStop(index, reduced ? "instant" : "smooth"),
    setSky(name) {
      sky = SKIES[name];
      dirty = true;
    },
    resetSeen() {
      seen.clear();
      seenK.fill(0);
      publishSeen();
      dirty = true;
    },
    destroy() {
      pause();
      listeners.abort();
      observer.disconnect();
      delete root.dataset.track;
      root.dataset.ui = "gate";
      for (const b of blocks) {
        b.el.inert = false;
        b.el.removeAttribute("data-on");
      }
    },
  };
}
