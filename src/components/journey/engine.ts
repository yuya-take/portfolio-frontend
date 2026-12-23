import { type Rgb, SKIES, type SkyName, rgba, skyAt } from "./palette";
import { createPush } from "./push";
import { FINE, LIGHT } from "./world/bake";
import type { Built } from "./world/build";
import { type Eye, type Pose, eyeAt, hidden, project, spotAt, toWorld } from "./world/camera";
import { RELIEF, S } from "./world/land";
import type { Play } from "./world/live";
import {
  TAU,
  type Vec2,
  type Vec3,
  clamp,
  cross,
  dot,
  lerp,
  mad,
  mix3,
  norm,
  scale,
  smoother,
  sstep,
  sub,
  toLinear,
} from "./world/math";
import type { PlaceData, PlaceId } from "./world/places";
import { type Craft, type Spot, type World, createWorld } from "./world/render";
import { type Supply, createSupply } from "./world/supply";

/**
 * トップページの「星をめぐる」動きを受け持つ。
 *
 * 画面（Journey.svelte）が並べた要素を探して、次のことだけを行う。
 * - 星と島を描く（world/）。その上に印と引き出し線を重ねる（2D キャンバス）
 * - 入口 → 上昇 → 上空 → 降下 の切り替えと、スクロール位置に合わせた島から島への移動
 * - 上空の欄の出し入れ（透明度と位置を CSS 変数で渡す）
 * - 1 回の操作（ホイール、トラックパッド、キー）で 1 つずつ進める。指で動かしたときは、CSS の吸着（scroll-snap）に任せる
 *
 * 文章や色の出し分けには触れない。
 */

type View = Partial<Pick<Pose, "at" | "far" | "el" | "az">>;
export type Stop = {
  /** 場所の名前 */
  label: string;
  /** 星をひと回りする帯（大円）からの横ずれ */
  x: number;
  /** 置く島と、その中身を決める値 */
  place: PlaceId;
  data?: PlaceData;
  /** 島の見方。省いたところは、どの島も同じ見方になる */
  view?: View;
  /** 着いたあとに寄って、島の中の動きを見せるときの見方。省いたところは view と同じ */
  close?: View;
  /** 案件の島なら、その呼び名と色 */
  isle?: { code: string; rgb: Rgb };
  /** 引き出し線の先を、島の目印ではなく灯台にする */
  toBeacon?: boolean;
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

const SEEN_KEY = "journey-seen";
/** 何も操作されないまま、これだけたったら（ミリ秒）、島の上の動きや波をゆっくり止めて描くのをやめる */
const IDLE_AFTER = 90_000;
/** 島が海から浮かび上がる前に、沈めておく深さ */
const SINK = 0.13;
/** 島に着いてから、中が見えるところまで寄る時間と、離れるときに戻る時間（秒） */
const [LEAN_IN, LEAN_OUT] = [3, 0.6];

const IDLE: Journey = {
  enter() {},
  leave() {},
  goTo() {},
  skipTo() {},
  setSky() {},
  resetSeen() {},
  destroy() {},
};

/** 立つ場所（帯の上の角度と横ずれ）と、そこからの見方 */
type Stand = { alpha: number; x: number; pose: Pose };
const mixStand = (a: Stand, b: Stand, t: number): Stand => ({
  alpha: lerp(a.alpha, b.alpha, t),
  x: lerp(a.x, b.x, t),
  pose: {
    at: mix3(a.pose.at, b.pose.at, t),
    far: a.pose.far * (b.pose.far / a.pose.far) ** t, // 距離は倍々で変える
    el: lerp(a.pose.el, b.pose.el, t),
    az: lerp(a.pose.az, b.pose.az, t),
    fov: lerp(a.pose.fov, b.pose.fov, t),
    sx: lerp(a.pose.sx, b.pose.sx, t),
    sy: lerp(a.pose.sy, b.pose.sy, t),
  },
});

/**
 * @param root 画面全体を包む要素。data-ui（gate / flight / orbit）と data-track をここに書く
 * @param stops 止まる場所。先頭が出発地で、最後は出発地に戻る
 * @param onSeen 訪れた島（呼び名の一覧）が変わったときに呼ぶ
 * @param onStop 上空で、ある場所に止まったときに呼ぶ。入口に戻ったときは null
 */
export function createJourney(
  root: HTMLElement,
  stops: Stop[],
  onSeen: (codes: string[]) => void,
  onStop: (index: number | null) => void,
): Journey {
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
  const coarse = matchMedia("(pointer: coarse)").matches;
  const doc = document.documentElement;
  const LAST = stops.length - 1;
  const SEG = TAU / LAST;
  const spots = stops.map((stop, i) => spotAt(SEG * i, stop.x));

  const blocks = Array.from(root.querySelectorAll<HTMLElement>("[data-block]")).map((el) => ({
    el,
    eyebrow: el.querySelector<HTMLElement>("[data-eyebrow]") ?? el,
    pass: el.hasAttribute("data-pass"),
    o: -1,
    dy: 0,
    on: false,
    p: -1,
    show: 0, // 出してよい度合い
  }));
  const lastSnap = root.querySelector<HTMLElement>("[data-snap]:last-of-type");
  const railButtons = Array.from(root.querySelectorAll<HTMLElement>("[data-rail]"));

  // キャンバスに書く文字は、CSS で決めた書体に合わせる
  const style = getComputedStyle(root);
  const textFont = `500 11px ${style.getPropertyValue("--text").trim() || "sans-serif"}`;
  const monoFont = `500 10px ${style.getPropertyValue("--mono").trim() || "monospace"}`;

  /* ---------- 島。最後の場所は出発地と同じ島なので、数は止まる場所より 1 つ少ない ---------- */
  type Isle = {
    stop: Stop;
    spot: Spot;
    asked: boolean;
    /** 組み立てが終わったあとの、印や文字の位置 */
    info: Pick<Built, "pin" | "foot" | "beacon" | "labels" | "relief"> | null;
    /** 海から浮かび上がった度合いと、灯りがついた度合い */
    rise: number;
    lit: number;
    /** 島の上の動きと、それが始まった時刻（この島へ向かいはじめたとき） */
    play: Play | null;
    since: number;
  };
  const CLOCK = 3; // 波や煙の時刻の始まり。0 では、煙がまだ上がっていない
  const isles: Isle[] = stops
    .slice(0, LAST)
    .map((stop, i) => ({ stop, spot: spots[i], asked: false, info: null, rise: 0, lit: 0, play: null, since: CLOCK }));
  const isleAt = (stop: number) => isles[stop % LAST];

  /* ---------- 訪れた島の記録（この端末の中にだけ残す） ---------- */
  const codes = stops.flatMap((stop) => (stop.isle ? [stop.isle.code] : []));
  const seen = new Set<string>();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
    if (Array.isArray(saved)) for (const code of saved) if (codes.includes(code)) seen.add(code);
  } catch {}
  for (const isle of isles) if (isle.stop.isle && seen.has(isle.stop.isle.code)) isle.lit = 1;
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
    u: 0, // 0 = 入口、1 = 上空
    t0: 0,
    s: 0, // スクロール位置（0〜LAST）。絵の向かう先
    sS: 0, // 絵の位置と、その速さ。s をなめらかに追いかける
    v: 0,
    left: 0, // 絵が最後に落ち着いた場所
    near: 0, // その場所で、島に寄っている度合い
    high: 0, // 遠くまで飛ぶあいだ、高く上がっている度合い
    clock: CLOCK, // 波、揺れ、飛行機、島の上の動きの時刻。操作が無ければ止まる
    pace: 1, // clock の進む速さ
    wake: performance.now(), // 最後に操作された時刻
    ui: 0, // 上空の欄が出ている度合い（引き出し線をこれに合わせる）
    quality: 1, // 描く細かさ
  };
  /** 重いときに細かさを落とすための記録。before は、落とす前の 1 コマの時間 */
  const load = { frames: 0, total: 0, cuts: 0, before: 0, fixed: false };
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  /** つかんで回したぶん（度）と、放したあとの勢い */
  const spin = { az: 0, el: 0, vaz: 0, vel: 0, id: -1, x: 0, y: 0, at: 0 };
  /** 降りはじめたときに立っていた場所 */
  let from: Stand | null = null;
  let dirty = true;
  /** 向かっている（着いている）島。変わったら、その島の動きを初めから見せる */
  let heading = isles[0];
  let sky = SKIES.night;
  /** 昼の度合いと、向かう先。はじめに決まる空へは、移り変わりを見せずに切り替える */
  const sun = { at: 0, to: 0, set: false };
  let W = 1;
  let H = 1;
  root.dataset.ui = "gate";
  delete root.dataset.track;

  /* ---------- 立つ場所と見方 ---------- */
  let tall = false; // 縦長の画面
  let gatePose: Pose = { at: [0, 0, 0.02], far: 0.4, el: 11, az: 0, fov: 30, sx: 0, sy: 0 };
  let poses: Pose[] = [];
  let closes: Pose[] = [];
  function layout() {
    const asp = W / H;
    tall = asp < 1.15;
    // 横長：欄を左、島を右。縦長：島を上、欄を下
    const far = tall ? 1.62 * Math.sqrt(0.46 / asp) : clamp(1.55 / asp, 1, 1.3);
    const sx = tall ? 0 : asp * 0.36;
    const sy = tall ? 0.5 : -0.04;
    const pose = (view: View): Pose => ({
      at: view.at ?? [0, 0.015, 0],
      far: (view.far ?? 0.86) * far,
      el: view.el ?? 34,
      az: view.az ?? -5,
      fov: 20,
      sx,
      sy,
    });
    poses = stops.map(({ view = {} }) => pose(view));
    // 縦長では、右端の目盛りに隠れないように、寄ったときだけ少し左へずらす
    closes = stops.map(({ view = {}, close = {} }) => ({ ...pose({ ...view, ...close }), sx: tall ? -0.05 : sx }));
    gatePose = { ...gatePose, far: 0.4 * Math.max(1, 1.6 / asp) ** 0.54, el: tall ? 14 : 11, sy: tall ? -0.06 : -0.02 };
  }
  /** 入口。港の沖から町を見て、ゆっくり近づきながら回り込む */
  function gateStand(): Stand {
    const t = state.clock - CLOCK;
    const near = reduced ? 1 : 1 + 0.16 * Math.exp(-t / 26);
    const az = (reduced ? 0 : 7 * Math.cos(t * 0.045 + 0.4)) - ptr.x * 3 + spin.az;
    const el = clamp(gatePose.el + ptr.y * 1.5 + spin.el, 6, 60);
    return { alpha: 0, x: stops[0].x, pose: { ...gatePose, far: gatePose.far * near, az, el } };
  }
  /** 上空。止まる場所の正面で少しとどまり、間では高く上がる */
  function orbitStand(s: number): Stand {
    const i = Math.min(Math.floor(s), LAST - 1);
    const f = s - i;
    const e = lerp(f, f * f * (3 - 2 * f), 0.7);
    const at = (k: number): Stand => {
      const wide: Stand = { alpha: SEG * k, x: stops[k].x, pose: poses[k] };
      return k === state.left ? mixStand(wide, { ...wide, pose: closes[k] }, smoother(state.near)) : wide;
    };
    const stand = mixStand(at(i), at(i + 1), e);
    const hop = 1 - (1 - Math.sin(Math.PI * f) ** 1.3) * (1 - state.high);
    const t = state.clock;
    const calm = 1 - 0.6 * hop;
    const { pose } = stand;
    pose.far += (tall ? 1.15 : 0.85) * hop;
    pose.el = clamp(pose.el + 20 * hop + (0.9 * Math.sin(t * 0.083 + 1) + ptr.y * 2.2 + spin.el) * calm, 8, 82);
    pose.az += (4.2 * Math.sin(t * 0.11) - ptr.x * 4.5 + spin.az) * calm;
    return stand;
  }
  function stand(): Stand {
    if (state.mode === "orbit") return orbitStand(state.sS);
    const high = Math.sin(Math.PI * state.u);
    const down = state.mode === "down" && from;
    const top = down || orbitStand(0);
    const gate = gateStand();
    // 星を半周以上していたら、先へ進んで出発地へ戻る
    if (down) gate.alpha = TAU * Math.round(down.alpha / TAU);
    const mid = mixStand(gate, top, state.u);
    const trip = down ? Math.abs(down.alpha - gate.alpha) / Math.PI : 0;
    mid.pose.far += high ** 1.2 * ((tall ? 1.1 : 0.75) + 0.9 * trip);
    mid.pose.el += high * (22 + 12 * trip);
    return mid;
  }

  /* ---------- 星を描く準備と、島の組み立て ---------- */
  const tier = coarse || (navigator.hardwareConcurrency || 8) <= 4 ? LIGHT : FINE;
  let world: World | null = null;
  let supply: Supply | null = null;
  let carrying = false; // 島を 1 つ組み立てている最中か
  let working = false;
  /** 島ごとの動き。初めの表示を待たせないように、あとから読み込む */
  const scenes = import("./world/scenes").catch(() => null); // 読み込めなければ、動かない島のままにする
  function start() {
    supply?.stop();
    carrying = false;
    for (const isle of isles) {
      isle.asked = false;
      isle.info = null;
      isle.play = null;
      isle.rise = 0;
      if (!isle.stop.isle) isle.lit = 0;
    }
    try {
      world = createWorld(glc, tier);
    } catch (error) {
      console.warn(error);
      world = null;
    }
    glc.hidden = !world;
    if (!world) return;
    world.resize(glc.width, glc.height);
    supply = createSupply((id, built) => {
      carrying = false;
      world?.add(id, built, isles[id].spot);
      const { pin, foot, beacon, labels, relief, marks } = built;
      isles[id].info = { pin, foot, beacon, labels, relief };
      scenes.then((found) => {
        isles[id].play = found?.playOf(isles[id].stop.place, marks, reduced) ?? null;
        dirty = true;
      });
      ask();
    });
    ask();
  }
  /** まだ組み立てていない島のうち、いまいる場所に近いものから頼む */
  function ask() {
    if (carrying || !supply) return;
    const here = state.mode === "gate" ? 0 : clamp(Math.round(state.s), 0, LAST);
    const away = (i: number) => {
      const d = (i - here + LAST) % LAST;
      return Math.min(d, (LAST - d) * 1.5); // 先の島を少し優先する
    };
    const next = isles
      .map((isle, i) => ({ isle, i }))
      .filter(({ isle }) => !isle.asked)
      .sort((a, b) => away(a.i) - away(b.i))[0];
    if (!next) {
      supply.stop();
      supply = null;
      return;
    }
    next.isle.asked = true;
    carrying = true;
    const rgb = next.isle.stop.isle ? SKIES.night.accent(next.isle.stop.isle.rgb) : ([168, 161, 149] as const);
    supply.order(next.i, {
      place: next.isle.stop.place,
      accent: [toLinear(rgb[0] / 255), toLinear(rgb[1] / 255), toLinear(rgb[2] / 255)],
      data: next.isle.stop.data ?? {},
      res: tier.color,
    });
  }
  /** WebGL で続けられなくなったら、星をやめて文字だけにする */
  function giveUp(error: unknown) {
    console.warn(error);
    supply?.stop();
    supply = null;
    world = null;
    glc.hidden = true;
  }

  /* ---------- 飛行機。島のまわりを回り、次の島へは帯に沿って飛ぶ ---------- */
  const plane = { at: [0, 1.2, 0] as Vec3, dir: [1, 0, 0] as Vec3, roll: 0, fresh: true };
  function flyPlane(here: Stand, dt: number): Craft {
    const { sS } = state;
    const f = sS - Math.floor(sS);
    // 間では輪を小さくして、視点と一緒にまっすぐ進む
    const wide = 1 - 0.86 * (1 - (1 - Math.sin(Math.PI * f) ** 1.2) * (1 - state.high));
    const a = state.clock * 0.16 + 0.9;
    const spot = spotAt(here.alpha, here.x);
    // 島に寄っているあいだは、目の前を横切らないように奥を回る
    const at = toWorld(spot, [
      Math.cos(a) * 0.215 * wide,
      0.02 + 0.2 * smoother(state.near) + Math.sin(a) * 0.2 * wide,
      0.128 + 0.014 * Math.sin(a * 2) + 0.1 * (1 - wide),
    ]);
    const up = norm(at);
    const move = sub(at, plane.at);
    const flat = mad(move, up, -dot(move, up));
    const speed = Math.hypot(...flat);
    // 進んだ向きへ、機首を少しずつ回す。戻るときは、その場で向き直る
    const tangent = norm(cross(cross(up, plane.dir), up));
    if (plane.fresh || reduced) {
      plane.dir = norm(mad(scale(spot.E1, -Math.sin(a)), spot.E2, Math.cos(a)));
      plane.fresh = false;
    } else if (speed > 1e-6 && dt > 0) {
      const want = scale(flat, 1 / speed);
      const off = Math.atan2(dot(cross(tangent, want), up), dot(tangent, want));
      const turn = clamp(off * (1 - Math.exp(-dt * 7)), -5 * dt, 5 * dt);
      const side = cross(up, tangent);
      plane.dir = norm(mad(scale(tangent, Math.cos(turn)), side, Math.sin(turn)));
      plane.roll += (clamp((-turn / dt) * 0.55, -0.55, 0.55) - plane.roll) * (1 - Math.exp(-dt * 3));
    }
    plane.at = at;
    const x = norm(mad(plane.dir, up, -dot(plane.dir, up)));
    const y0 = cross(up, x);
    const y = mad(scale(y0, Math.cos(plane.roll)), up, Math.sin(plane.roll));
    return { turn: new Float32Array([...x, ...y, ...cross(x, y)]), at, up, size: 0.055 };
  }

  /* ---------- 上に重ねる線：場所の印、欄から島への引き出し線、島の中の文字 ---------- */
  let eye: Eye = eyeAt(spots[0], gatePose);
  const onScreen = (P: Vec3): Vec2 | null => {
    const p = project(eye, W / H, P);
    return p && [p[0] * W, p[1] * H];
  };
  /** 点が、手前の島の山に隠れているか */
  const behind = (isle: Isle, P: Vec3) => {
    const { info, spot } = isle;
    if (!info || isle.rise < 0.9) return false;
    const ray = sub(P, eye.pos);
    const far = Math.hypot(...ray);
    const from = Math.hypot(...sub(spot.C, eye.pos)) - S * 1.3;
    for (let i = 0; i < 44; i++) {
      const t = (from + (S * 2.6 * i) / 43) / far;
      if (t <= 0 || t >= 1) continue;
      const Q = mad(eye.pos, ray, t);
      const up = dot(Q, spot.C);
      const x = dot(Q, spot.E1) / up;
      const y = dot(Q, spot.E2) / up;
      if (Math.abs(x) >= S || Math.abs(y) >= S) continue;
      const at = (v: number) => Math.min(RELIEF - 1, Math.floor(((v + S) / (2 * S)) * RELIEF));
      if (Math.hypot(...Q) - 1 < info.relief[at(y) * RELIEF + at(x)]) return true;
    }
    return false;
  };
  /** 印の位置と、そこから下ろす線の先 */
  const markOf = (stop: number): { pin: Vec3; foot: Vec3 } | null => {
    const { info } = isleAt(stop);
    if (!info) return null;
    const { beacon } = info;
    if (!stops[stop].toBeacon || !beacon) return info;
    return { pin: [beacon[0], beacon[1], beacon[2] + 0.03], foot: [beacon[0], beacon[1], beacon[2] + 0.007] };
  };
  /** 島や海の上でも読めるように、空の色で縁取った文字 */
  const write = (text: string, x: number, y: number, alpha: number) => {
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.strokeStyle = rgba(sky.sky, 0.75 * alpha);
    ctx.strokeText(text, x, y);
    ctx.fillStyle = rgba(sky.line, alpha);
    ctx.fillText(text, x, y);
    ctx.lineWidth = 1;
  };
  /** 縦長の画面では、島に寄ると印が上のボタンに重なるので、印と引き出し線を消す */
  const leadOff = () => (tall ? smoother(state.near) : 0);
  /** 欄から出ている横線の、右端と高さ。島の名前がこれに重なるときは、下へよける */
  let lead = { to: 0, y: -99 };
  function drawOverlay(k: number) {
    const dpr = ovc.width / W;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!world || k < 0.02) return;
    ctx.lineWidth = 1;
    ctx.textBaseline = "middle";
    const { sS } = state;
    isles.forEach((isle, i) => {
      const { info, spot, stop } = isle;
      if (!info || isle.rise < 0.6) return;
      // 出発地の島には、最後の場所（お問い合わせ）としても着く
      const here = i === 0 && sS > LAST / 2 ? LAST : i;
      const mark = markOf(here) ?? info;
      const P = toWorld(spot, mark.pin);
      const front = isleAt(Math.round(sS));
      if (hidden(eye, P) || (isle !== front && behind(front, P))) return;
      const p = onScreen(P);
      if (!p) return;
      const F = toWorld(spot, mark.foot);
      const f = hidden(eye, F) ? null : onScreen(F);
      const near = clamp(1 - Math.abs(sS - here) * 1.4, 0, 1);
      const a = k * sstep(0.6, 1, isle.rise) * lerp(0.62, 1, near) * (here === state.left ? 1 - leadOff() : 1);
      const color = stop.isle ? sky.accent(stop.isle.rgb) : sky.line;
      const [x, y] = p;
      if (f) {
        // 寄っているあいだは、島の中の動きに重なるので薄くする
        const thin = here === state.left ? 1 - 0.7 * smoother(state.near) : 1;
        ctx.strokeStyle = rgba(color, 0.8 * a * thin);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(...f);
        ctx.stroke();
      }
      // 案件の島は、訪れるまで中が空の四角
      const half = 3 + near * 1.2;
      const been = !stop.isle || isle.lit > 0.3;
      ctx.fillStyle = been ? rgba(color, a) : rgba(sky.sky, 0.9 * a);
      ctx.fillRect(x - half, y - half, half * 2, half * 2);
      if (!been) {
        ctx.strokeStyle = rgba(color, a);
        ctx.strokeRect(x - half + 0.5, y - half + 0.5, half * 2 - 1, half * 2 - 1);
      }
      // 名前は、離れて見ているときだけ添える（目の前の島の名前は、欄に大きく出ている）
      // 縦長の画面では右端の目盛りと重なるので、飛んでいるあいだだけにする
      const far = tall ? sstep(0.12, 0.4, Math.abs(sS - Math.round(sS))) : 1;
      const name = a * (1 - sstep(0.35, 0.8, near)) * 0.9 * far;
      if (name > 0.02) {
        ctx.font = stop.isle ? monoFont : textFont;
        const text = stop.isle?.code ?? stops[here].label;
        const right = x + 9 + ctx.measureText(text).width < W - 8;
        ctx.textAlign = right ? "start" : "end";
        const clear = x < lead.to && Math.abs(y - lead.y) < 11 ? lead.y + 15 : y;
        write(text, right ? x + 9 : x - 9, clear, name);
        ctx.textAlign = "start";
      }
      // 島の中の文字（スキルのビルの名前）
      if (W >= 1000 && H >= 560 && near > 0.4 && info.labels.length) {
        ctx.font = textFont;
        ctx.textAlign = "center";
        for (const label of info.labels) {
          const [q, g] = [onScreen(toWorld(spot, label.p)), onScreen(toWorld(spot, label.foot))];
          if (!q || !g) continue;
          const shown = k * sstep(0.4, 0.9, near);
          ctx.strokeStyle = rgba(sky.line, 0.4 * shown);
          ctx.beginPath();
          ctx.moveTo(...q);
          ctx.lineTo(...g);
          ctx.stroke();
          write(label.text, q[0], q[1] - 8, 0.95 * shown);
        }
        ctx.textAlign = "start";
      }
    });

    // いま読んでいる欄から、その島の印へ線を引く。チケットでは、切り取り線の端から引く
    lead = { to: 0, y: -99 };
    if (state.ui < 0.02) return;
    blocks.forEach((b, i) => {
      if (b.o < 0.05) return;
      const isle = isleAt(i);
      const mark = isle.rise > 0.6 ? markOf(i) : null;
      const p = mark && onScreen(toWorld(isle.spot, mark.pin));
      if (!p) return;
      const rect = b.eyebrow.getBoundingClientRect();
      const x0 = rect.right;
      const y0 = b.pass ? rect.bottom - 0.5 : rect.top + rect.height / 2;
      const [dx, dy] = [p[0] - x0, p[1] - y0];
      ctx.strokeStyle = rgba(
        isle.stop.isle ? sky.accent(isle.stop.isle.rgb) : sky.line,
        0.85 * b.o * k * state.ui * sstep(0.6, 1, isle.rise) * (1 - leadOff()),
      );
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      if (tall) {
        // 島の上を斜めに横切らないように、端を上がってから、印の高さで横へ渡す
        const c = Math.min(12, Math.abs(dx), Math.abs(dy));
        ctx.lineTo(x0, p[1] - Math.sign(dy) * c);
        ctx.lineTo(x0 + Math.sign(dx) * c, p[1]);
      } else if (Math.abs(dx) > Math.abs(dy)) {
        lead = { to: p[0] - Math.sign(dx) * Math.abs(dy), y: y0 };
        ctx.lineTo(lead.to, y0);
      } else ctx.lineTo(x0, p[1] - Math.sign(dy) * Math.abs(dx));
      ctx.lineTo(...p);
      ctx.stroke();
    });
  }

  /* ---------- 上空の欄と右端の目盛りを、スクロール位置に合わせる ---------- */
  let railAt = -1;
  let veil = -1;
  /** 着いたら読み上げと操作を続けられるように、フォーカスを移す欄。飛んでいるあいだは移せないので、覚えておく */
  let focusTo = -1;
  function focusOn(index: number) {
    const b = blocks[index];
    focusTo = b && !b.on ? index : -1;
    if (b?.on) b.el.focus({ preventScroll: true });
  }
  function updateBlocks(s: number, dt = 1) {
    // 出すのは、出てきた場所と向かう先の欄だけ。遠くまで飛ぶときに、途中の欄をちらつかせない
    const goal = Math.round(state.s);
    const fade = reduced ? 1 : 1 - Math.exp(-dt * 12);
    blocks.forEach((b, i) => {
      const show = i === goal || i === state.left ? 1 : 0;
      b.show = Math.abs(show - b.show) < 0.01 ? show : lerp(b.show, show, fade);
      if (b.show !== show) dirty = true;
      const o = Math.round(sstep(0, 1, 1.1 - Math.abs(s - i) * 2.2) * b.show * 1000) / 1000;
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
        if (on && focusTo === i) focusOn(i);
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
    // 縦長の画面で、文字の下に敷く地の濃さ。欄が出ているあいだだけ敷く
    const most = blocks.reduce((m, b) => Math.max(m, b.o), 0);
    if (most !== veil) {
      veil = most;
      root.style.setProperty("--veil", String(most));
    }
    const at = clamp(Math.round(s), 0, LAST);
    if (at !== railAt) {
      railAt = at;
      railButtons.forEach((button, i) => button.setAttribute("aria-current", i === at ? "true" : "false"));
    }
  }

  /* ---------- 画面の大きさ ---------- */
  let span = 0; // 最初の場所から最後の場所までの、スクロールの長さ
  let rest = 0; // 最後に止まった場所
  let snaps = false; // CSS の吸着が効いているか
  const measure = () => {
    span = lastSnap && root.dataset.track ? lastSnap.getBoundingClientRect().top + scrollY : 0;
    snaps = getComputedStyle(doc).scrollSnapType.startsWith("y");
  };
  /** 行き先を決めて飛んだ直後は、そこだけを見る。指で動かした直後は、吸着の動きが残っていて位置が揺れる */
  const fixed = { stop: 0, until: 0 };
  const scrolled = () => (span > 4 ? clamp(scrollY / span, 0, 1) * LAST : 0);
  function readScroll() {
    state.s = performance.now() < fixed.until ? fixed.stop : scrolled();
    dirty = true;
  }
  function resize() {
    W = glc.clientWidth || innerWidth;
    H = glc.clientHeight || innerHeight;
    layout();
    const base = Math.min(devicePixelRatio || 1, 2);
    // 4K などでも重くなりすぎないよう、総ピクセル数に上限を設ける
    const most = coarse ? 2_200_000 : 3_600_000;
    const ratio = Math.min(base, Math.sqrt(most / (W * H))) * state.quality;
    glc.width = Math.max(1, Math.round(W * ratio));
    glc.height = Math.max(1, Math.round(H * ratio));
    ovc.width = Math.max(1, Math.round(W * base));
    ovc.height = Math.max(1, Math.round(H * base));
    world?.resize(glc.width, glc.height);
    // 窓の大きさを変えると止まる場所の間隔も変わり、同じスクロール量でも違う場所になる。いた場所に合わせ直す。
    // スマートフォンで上下の帯が出入りしただけなら間隔は変わらないので、何もしない
    const before = span;
    measure();
    const relaid = Math.abs(span - before) > 1 && state.mode === "orbit";
    if (relaid) scrollToStop(rest);
    readScroll();
    if (relaid) state.sS = state.s;
  }
  const scrollToStop = (index: number, behavior: ScrollBehavior = "instant") => {
    scrollTo({ top: (span * clamp(index, 0, LAST)) / LAST, behavior });
  };

  /* ---------- 止まる場所へ移る ---------- */
  /**
   * 指で動かして離したあとの見張り。はじけば吸着が次の場所へ送るが、指を止めてから離すと、近いほう（たいてい元の場所）へ戻される。
   * 戻りはじめたら、動かしていた向きへ進める。stop は指を置いたときに居た場所、most はいちばん進んだところまでの量、
   * far は離したあとに進んだ量（どちらも、下へ進むと正）
   */
  const pull = { on: false, stop: 0, most: 0, far: 0 };
  /** 指定の場所へ飛ぶ。スクロール位置は先に移してしまい、絵が追いかける */
  function travel(index: number, byKey = false) {
    wake();
    const to = clamp(index, 0, LAST);
    scrollToStop(to);
    Object.assign(fixed, { stop: to, until: performance.now() + 1000 });
    pull.on = false;
    readScroll();
    stopped(to);
    settleSoon(700);
    // 欄が入れ替わると、前の欄にあったフォーカスが失われる。キーボードの人には、着いた欄から続けてもらう
    if (byKey) focusOn(to);
  }
  function stopped(index: number) {
    if (index !== rest) onStop(index);
    rest = index;
  }
  // 指やスクロールバーで動かしたあと。吸着で止まる場所へ送られるので、どこに着いたかを見る
  let touching = false;
  let settleTimer = 0;
  function settle() {
    if (state.mode !== "orbit" || touching || document.querySelector("dialog[open]")) return;
    pull.on = false;
    if (fixed.until) {
      const wait = fixed.until - performance.now();
      if (wait > 0) return settleSoon(wait + 20);
      // 残った動きで行き先からずれて止まっていたら、合わせ直す
      fixed.until = 0;
      if (Math.abs(scrolled() - fixed.stop) > 0.002) scrollToStop(fixed.stop);
    }
    readScroll();
    const to = Math.round(state.s);
    if (Math.abs(state.s - to) < 0.03) stopped(to);
    // 吸着が効かないブラウザでは、近い場所まで送る。効いているときに送ると、吸着とぶつかって揺れる
    else if (!snaps) scrollToStop(to, reduced ? "instant" : "smooth");
  }
  const settleSoon = (wait: number) => {
    clearTimeout(settleTimer);
    settleTimer = window.setTimeout(settle, wait);
  };

  /* ---------- 入る、戻る ---------- */
  const wake = () => {
    state.wake = performance.now();
  };
  function enter() {
    if (state.mode !== "gate") return;
    wake();
    state.mode = "up";
    state.t0 = performance.now();
    root.dataset.ui = "flight";
    dirty = true;
  }
  function arrive() {
    root.dataset.ui = "orbit";
    root.dataset.track = "on";
    measure();
    rest = 0;
    // 欄が見えるようになるのは次の描画からなので、少し待ってからフォーカスを移す
    window.setTimeout(() => focusOn(0), 50);
  }
  function leave() {
    if (state.mode !== "orbit") return;
    wake();
    from = stand();
    state.mode = "down";
    state.t0 = performance.now();
    root.dataset.ui = "flight";
    delete root.dataset.track;
    measure();
    scrollTo({ top: 0, behavior: "instant" });
    fixed.until = 0;
    state.s = 0;
    dirty = true;
    onStop(null);
  }
  function landed() {
    state.sS = 0;
    state.left = 0;
    state.near = 0;
    state.v = 0;
    state.high = 0;
    from = null;
    plane.fresh = true;
    updateBlocks(0);
    enterEl?.focus({ preventScroll: true });
  }
  function skipTo(index: number) {
    wake();
    state.mode = "orbit";
    state.u = 1;
    root.dataset.ui = "orbit";
    root.dataset.track = "on";
    // スクロールできる長さは、上の属性が効いてから伸びる。伸びたあとの長さで位置を決める
    measure();
    scrollToStop(index);
    fixed.until = 0;
    pull.on = false;
    readScroll();
    state.sS = state.s;
    state.v = 0;
    rest = clamp(index, 0, LAST);
    state.left = rest;
    state.near = 0;
    plane.fresh = true;
    dirty = true;
    ask();
    onStop(rest);
  }

  /* ---------- 毎フレーム ---------- */
  let raf = 0;
  let last = 0;
  let painted = 0;
  let drawn: number[] = [];
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const elapsed = (now - (last || now)) / 1000;
    last = now;
    const dt = Math.min(elapsed, 0.05);

    // 島の下ごしらえを少し進める
    if (world) {
      try {
        working = world.work();
      } catch (error) {
        giveUp(error);
      }
    }
    // 直近 45 フレームの平均が 40fps を下回っていたら、解像度を 2 割落とす。
    // 2 回落としても速くならなければ、原因は描く重さではない（省電力で 30fps に抑えられているなど）ので、元に戻す
    if (!reduced && !working && !load.fixed && elapsed > 0 && elapsed < 0.25) {
      load.frames += 1;
      load.total += elapsed;
      if (load.frames >= 45) {
        const mean = load.total / load.frames;
        if (mean > 1 / 40) {
          if (load.cuts === 0) load.before = mean;
          if (load.cuts === 2 && mean > load.before * 0.9) {
            state.quality = 1;
            load.fixed = true;
          } else if (state.quality > 0.45) {
            state.quality *= 0.8;
            load.cuts += 1;
          }
          resize();
        }
        load.frames = 0;
        load.total = 0;
      }
    }

    if (state.mode === "up" || state.mode === "down") {
      const up = state.mode === "up";
      const span = reduced ? 0.001 : up ? 4.4 : 3.8;
      const p = clamp((now - state.t0) / 1000 / span, 0, 1);
      state.u = up ? smoother(p) : 1 - smoother(p);
      if (up && p >= 0.74 && root.dataset.ui !== "orbit") arrive();
      if (!up && p >= 0.8 && root.dataset.ui !== "gate") root.dataset.ui = "gate";
      if (p >= 1) {
        if (!up) landed();
        state.mode = up ? "orbit" : "gate";
        // 着く直前からスクロールはできる。そのあいだに動いていたら、ここで場所に合わせる
        if (up) settleSoon(60);
      }
      dirty = true;
    }

    if (sun.at !== sun.to) {
      const step = reduced ? 1 : dt / 0.9;
      sun.at = sun.to > sun.at ? Math.min(sun.to, sun.at + step) : Math.max(sun.to, sun.at - step);
      sky = skyAt(sstep(0, 1, sun.at));
      dirty = true;
    }
    const uiTo = root.dataset.ui === "orbit" ? 1 : 0;
    if (state.ui !== uiTo) {
      state.ui = reduced ? uiTo : state.ui + (uiTo - state.ui) * (1 - Math.exp(-dt * 4));
      if (Math.abs(uiTo - state.ui) < 0.004) state.ui = uiTo;
      dirty = true;
    }
    if (!reduced) {
      const paceTo = now - state.wake < IDLE_AFTER ? 1 : 0;
      state.pace += (paceTo - state.pace) * (1 - Math.exp(-dt * 0.9));
      if (!paceTo && state.pace < 0.004) state.pace = 0;
      state.clock += dt * state.pace;
      const ease = 1 - Math.exp(-dt * 4);
      ptr.x += (ptr.tx - ptr.x) * ease;
      ptr.y += (ptr.ty - ptr.y) * ease;
      // スクロール位置を追いかける。隣の島へは 1 秒ほどで着き、遠い島へはゆっくり加速してから速く飛ぶ
      const gap = state.s - state.sS;
      const far = Math.max(0, Math.abs(gap) - 1);
      const top = 1.25 + 3 * far ** 0.7;
      state.v += (clamp(gap * 6, -top, top) - state.v) * (1 - Math.exp((-dt * 14) / (1 + far)));
      state.sS = clamp(state.sS + state.v * dt, 0, LAST);
      if (Math.abs(gap) < 0.0006 && Math.abs(state.v) < 0.004) {
        state.sS = state.s;
        state.v = 0;
      }
      const highTo = clamp((Math.abs(state.v) - 1.5) / 1.4, 0, 1);
      state.high += (highTo - state.high) * (1 - Math.exp(-dt * (highTo > state.high ? 5 : 2.4)));
      if (state.high < 0.001 && !highTo) state.high = 0;
      // つかんで回したぶん。放すと勢いのぶんだけ回って止まり、島を離れると元の向きに戻る
      if (spin.id < 0) {
        spin.az += spin.vaz * dt;
        spin.el += spin.vel * dt;
        const drag = Math.exp(-dt * 3.2);
        spin.vaz *= drag;
        spin.vel *= drag;
        const away = clamp(Math.abs(state.sS - Math.round(state.sS)) * 4, 0, 1) + (state.mode === "orbit" ? 0 : 1);
        const back = Math.exp(-dt * 3 * away);
        spin.az *= back;
        spin.el *= back;
      }
    } else {
      // 動きを減らす設定では、放したところで止め、島を移ったら元の向きに戻す
      if (Math.round(state.s) !== Math.round(state.sS)) Object.assign(spin, { az: 0, el: 0 });
      state.sS = state.s;
    }
    spin.el = clamp(spin.el, -24, 40);

    // 案件の島の前で止まったら、その島を「訪れた」ことにして灯りをともす
    if (state.mode === "orbit") {
      const stop = Math.round(state.sS);
      const isle = isleAt(stop);
      const settled = Math.abs(state.sS - stop) < 0.1 && Math.abs(state.s - state.sS) < 0.15;
      if (settled) state.left = stop;
      const goal = isleAt(Math.round(state.s));
      if (goal !== heading) {
        heading = goal;
        goal.since = state.clock;
      }
      // 着いて少ししたら寄りはじめ、離れるときは先に引く
      const stay = Math.abs(state.s - state.left) < 0.02 && Math.abs(state.sS - state.left) < 0.02;
      const near = reduced ? Number(stay) : clamp(state.near + (stay ? dt / LEAN_IN : -dt / LEAN_OUT), 0, 1);
      if (near !== state.near) dirty = true;
      state.near = near;
      if (settled && isle.stop.isle && !seen.has(isle.stop.isle.code)) {
        seen.add(isle.stop.isle.code);
        publishSeen();
      }
    }
    isles.forEach((isle, i) => {
      if (!world?.has(i)) return;
      if (isle.rise < 1) {
        isle.rise = reduced ? 1 : Math.min(1, isle.rise + dt / 1.5);
        dirty = true;
      }
      const to = !isle.stop.isle || seen.has(isle.stop.isle.code) ? 1 : 0;
      if (isle.lit === to || (to && isle.rise < 0.72)) return;
      isle.lit = reduced || !to ? to : Math.min(1, isle.lit + dt / 2.1);
      dirty = true;
    });

    // 前のフレームから何も変わっていなければ描き直さない。島の上の動きだけのときは、1 秒に 60 回までにする。
    // 電池で動くスマートフォンと、描くのが重い環境では、球のように速いものが無ければ 30 回に減らす
    const every = world?.lively || (!coarse && !load.cuts) ? 14 : 30;
    const sig = [state.u, ptr.x, ptr.y, state.sS, state.high, state.ui, spin.az, spin.el];
    const still = !dirty && sig.every((v, i) => Math.abs(v - drawn[i]) < 1e-5);
    if (still && (!world || reduced || state.pace === 0 || now - painted < every)) return;
    drawn = sig;
    dirty = false;

    const here = stand();
    const k = state.mode === "orbit" ? 1 : sstep(0.55, 0.95, state.u);
    if (state.mode !== "down") updateBlocks(state.sS, dt);
    const spot = spotAt(here.alpha, here.x);
    eye = eyeAt(spot, here.pose);
    if (world) {
      const craft = flyPlane(here, now - painted > 250 ? 0 : (now - painted) / 1000);
      try {
        const ok = world.draw({
          ...spot,
          ...eye,
          time: state.clock,
          belt: here.alpha,
          clear: here.pose.far + 0.3,
          sky,
          // 入口では出発地の島だけを見せ、ほかの島は上がっていくあいだに浮かべる
          isles: isles.map(({ lit, rise, play, since }, id) => ({
            id,
            seen: lit,
            sink: SINK * (1 - smoother(rise) * (id && state.mode !== "orbit" ? sstep(0, 0.12, state.u) : 1)),
            play: play && ((stage) => play(stage, state.clock - since, state.clock)),
          })),
          craft: state.mode === "gate" ? null : craft,
          beam: state.clock * 0.5,
        });
        if (ok) glc.dataset.live = "";
        else dirty = true; // シェーダーの準備を待っている
      } catch (error) {
        giveUp(error);
      }
    }
    painted = now;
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
  const zoomed = () => (visualViewport?.scale ?? 1) > 1.01;

  // 矢印・PageUp / PageDown・スペースは 1 つずつ、Home / End は端まで動かす
  const STEPS: Record<string, number> = {
    ArrowDown: 1,
    ArrowRight: 1,
    PageDown: 1,
    ArrowUp: -1,
    ArrowLeft: -1,
    PageUp: -1,
    Home: Number.NEGATIVE_INFINITY,
    End: Number.POSITIVE_INFINITY,
  };
  addEventListener(
    "keydown",
    (e) => {
      wake();
      if (state.mode !== "orbit" || sheetOpen() || e.metaKey || e.ctrlKey || e.altKey) return;
      const onControl = e.target instanceof Element && e.target.closest("button, a") !== null;
      const step = e.key === " " && !onControl ? (e.shiftKey ? -1 : 1) : STEPS[e.key];
      if (!step) return;
      e.preventDefault();
      // 押しっぱなしのときは、着くのを待ってから次へ進む
      if (e.repeat && Math.abs(state.s - state.sS) > 0.2) return;
      travel(Math.round(state.s) + step, true);
    },
    { signal },
  );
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
  // ホイールとトラックパッドは、1 回の操作で 1 つ進める（push.ts）
  const push = createPush();
  addEventListener(
    "wheel",
    (e) => {
      wake();
      // 拡大の操作、横への動き、上に重ねた紙の中では、ブラウザに任せる。ブラウザがもう動かしはじめていて、止められないときも同じ
      if (e.ctrlKey || !e.cancelable || zoomed() || sheetOpen() || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      const unit = [1, 16, innerHeight][e.deltaMode] ?? 1;
      const step = push(e.timeStamp, e.deltaY * unit);
      if (step > 0 && state.mode === "gate") enter();
      // 着く直前（欄が出たところ）からは、次へ進める
      else if (step && root.dataset.track) travel(Math.round(state.s) + step);
    },
    { passive: false, signal },
  );
  let touchY: number | null = null;
  addEventListener(
    "touchstart",
    (e) => {
      wake();
      touchY = e.touches[0]?.clientY ?? null;
      if (!touching) Object.assign(pull, { stop: Math.round(state.s), most: 0 });
      pull.on = false;
      touching = true;
      fixed.until = 0;
    },
    passive,
  );
  for (const type of ["touchend", "touchcancel"] as const) {
    addEventListener(
      type,
      (e) => {
        touching = e.touches.length > 0;
        if (touching) return;
        settleSoon(180);
        if (type === "touchcancel" || !root.dataset.track || zoomed()) return;
        readScroll();
        pull.far = state.s - pull.stop;
        // 触れただけのときと、進めてから自分で戻したときは、そのまま戻す
        pull.on = Math.abs(pull.far) > 0.07 && Math.abs(pull.most - pull.far) < 0.05;
      },
      passive,
    );
  }
  addEventListener(
    "touchmove",
    (e) => {
      const y = e.touches[0]?.clientY;
      if (state.mode === "gate" && touchY !== null && y !== undefined && touchY - y > 40 && !sheetOpen()) enter();
    },
    passive,
  );
  // スクロールが終わったら、着いた場所を確かめる。scrollend が無いブラウザでは、動きが途切れたことで判断する。
  // なめらかなスクロールを切った Firefox では、scrollend が届かないことがある。そのときも、少し長く待ってから見る
  const hasScrollEnd = "onscrollend" in window;
  addEventListener(
    "scroll",
    () => {
      wake();
      readScroll();
      settleSoon(hasScrollEnd ? 700 : 180);
      const far = state.s - pull.stop;
      if (touching) {
        if (far * pull.most <= 0 || Math.abs(far) > Math.abs(pull.most)) pull.most = far;
      } else if (pull.on) {
        const way = Math.sign(pull.far);
        if (far * way < pull.far * way - 0.01) travel(pull.stop + way);
        else pull.far = far;
        // 半分を越えたら、吸着が次の場所へ送る
        if (far * way > 0.6) pull.on = false;
      }
    },
    passive,
  );
  if (hasScrollEnd) addEventListener("scrollend", () => settleSoon(60), passive);
  addEventListener("resize", resize, { signal });
  const observer = new ResizeObserver(resize);
  observer.observe(glc);
  document.addEventListener("visibilitychange", () => (document.hidden ? pause() : play()), { signal });

  // 島をつかんで回す。スマートフォンでは横に動かしたときだけ（縦はスクロールになる）
  const turn = coarse ? 0.32 : 0.24; // 1px で回る角度（度）
  glc.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0 || spin.id >= 0) return;
      glc.setPointerCapture(e.pointerId);
      Object.assign(spin, { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, vaz: 0, vel: 0 });
      glc.dataset.held = "";
    },
    { signal },
  );
  glc.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerId !== spin.id) return;
      wake();
      const [dx, dy] = [e.clientX - spin.x, e.clientY - spin.y];
      const dt = Math.max((e.timeStamp - spin.at) / 1000, 0.004);
      spin.az -= dx * turn;
      if (e.pointerType === "mouse") spin.el += dy * turn * 0.6;
      spin.vaz = lerp(spin.vaz, clamp((-dx * turn) / dt, -110, 110), 0.4);
      spin.vel = e.pointerType === "mouse" ? lerp(spin.vel, clamp((dy * turn * 0.6) / dt, -60, 60), 0.4) : 0;
      Object.assign(spin, { x: e.clientX, y: e.clientY, at: e.timeStamp });
    },
    { signal },
  );
  for (const type of ["pointerup", "pointercancel"] as const) {
    glc.addEventListener(
      type,
      (e) => {
        if (e.pointerId !== spin.id) return;
        // 止めてから放したときは、勢いをつけない
        if (e.timeStamp - spin.at > 90) Object.assign(spin, { vaz: 0, vel: 0 });
        spin.id = -1;
        delete glc.dataset.held;
      },
      { signal },
    );
  }
  if (!reduced) {
    addEventListener(
      "pointermove",
      (e) => {
        wake();
        if (e.pointerType !== "mouse" || spin.id >= 0) return;
        ptr.tx = clamp((e.clientX / W) * 2 - 1, -1, 1);
        ptr.ty = clamp(1 - (e.clientY / H) * 2, -1, 1);
      },
      passive,
    );
  }
  // 長く裏に回っていたときなどに、WebGL の中身が失われることがある。戻ったら作り直す
  glc.addEventListener(
    "webglcontextlost",
    (e) => {
      e.preventDefault();
      supply?.stop();
      supply = null;
      world = null;
    },
    { signal },
  );
  glc.addEventListener("webglcontextrestored", () => start(), { signal });

  resize();
  start();
  updateBlocks(0);
  document.fonts?.ready.then(() => {
    dirty = true;
  });
  play();

  return {
    enter,
    leave,
    skipTo,
    goTo: (index) => travel(index),
    setSky(name) {
      wake();
      sun.to = name === "day" ? 1 : 0;
      if (!sun.set) {
        sun.at = sun.to;
        sky = SKIES[name];
      }
      sun.set = true;
      dirty = true;
    },
    resetSeen() {
      seen.clear();
      publishSeen();
      dirty = true;
    },
    destroy() {
      pause();
      supply?.stop();
      clearTimeout(settleTimer);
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
