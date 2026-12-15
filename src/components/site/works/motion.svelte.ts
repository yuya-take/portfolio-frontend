/**
 * デモの動き。以前 framer-motion（11）で書いていたときと同じ時間・曲線・バネで動かす。
 *
 * framer-motion の既定に合わせている値：
 * - 時間だけを指定した動きは easeInOut
 * - 何も指定しない動きは、透明度が 0.3 秒の [0.25, 0.1, 0.35, 1]、位置がバネ（強さ 500・減衰 25）
 * - OS の「視差効果を減らす」が有効なときは、位置・大きさ・回転だけを止め（すぐ終わりの形に置く）、透明度などは動かす
 */

export type Bezier = readonly [number, number, number, number];

export const EASE = {
  inOut: [0.42, 0, 0.58, 1],
  in: [0.42, 0, 1, 1],
  out: [0, 0, 0.58, 1],
  /** 何も指定しないときの透明度 */
  soft: [0.25, 0.1, 0.35, 1],
} as const satisfies Record<string, Bezier>;

export const bezier = (b: Bezier) => `cubic-bezier(${b.join(", ")})`;

export const reducedMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 3 次ベジェの曲線で、進み具合 x（0〜1）に対する値を求める */
export function easeAt([x1, y1, x2, y2]: Bezier, x: number) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const cx = (t: number) => 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
  const cy = (t: number) => 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (cx(mid) < x) lo = mid;
    else hi = mid;
  }
  return cy((lo + hi) / 2);
}

export type SpringOptions = { stiffness: number; damping: number; mass?: number; restSpeed?: number };

/**
 * from から to へのバネの動きを、1/60 秒ごとの値で返す（最後は to）。
 * 式と止まる条件は framer-motion の spring と同じ（減衰振動の解析解）。
 */
export function springFrames(from: number, to: number, { stiffness, damping, mass = 1, restSpeed }: SpringOptions) {
  const delta = to - from;
  const granular = Math.abs(delta) < 5;
  const speedLimit = restSpeed ?? (granular ? 0.01 : 2);
  const distLimit = granular ? 0.005 : 0.5;
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const at = (t: number) => {
    const envelope = Math.exp(-zeta * w0 * t);
    if (zeta < 1) {
      const wd = w0 * Math.sqrt(1 - zeta * zeta);
      return to - envelope * (((zeta * w0 * delta) / wd) * Math.sin(wd * t) + delta * Math.cos(wd * t));
    }
    if (zeta === 1) return to - envelope * (delta + w0 * delta * t);
    const wd = w0 * Math.sqrt(zeta * zeta - 1);
    const f = Math.min(wd * t, 300);
    return to - (envelope * (zeta * w0 * delta * Math.sinh(f) + wd * delta * Math.cosh(f))) / wd;
  };
  const frames = [from];
  for (let i = 1; i < 600; i++) {
    const t = i / 60;
    const x = at(t);
    const speed = Math.abs(at(t) - at(t - 0.005)) / 0.005;
    if (speed <= speedLimit && Math.abs(to - x) <= distLimit) break;
    frames.push(x);
  }
  frames.push(to);
  return frames;
}

/** 要素が置かれたときに一度だけ動かす（use:play={(el) => ...}） */
export function play(node: Element, run: (node: Element) => void) {
  run(node);
}

/** 透明度や線の長さを、時間で動かす。視差効果を減らす設定でも動かす */
export function fade(
  el: Element,
  keyframes: Keyframe[],
  { duration, delay = 0, ease = EASE.inOut }: { duration: number; delay?: number; ease?: Bezier },
) {
  return el.animate(
    keyframes.map((frame) => ({ easing: bezier(ease), ...frame })),
    { duration: duration * 1000, delay: delay * 1000, fill: "both" },
  );
}

/** 位置・大きさ・回転を、時間で動かす。視差効果を減らす設定では、すぐ終わりの形に置く */
export function move(
  el: Element,
  keyframes: Keyframe[],
  { duration, delay = 0, ease = EASE.inOut }: { duration: number; delay?: number; ease?: Bezier },
) {
  if (reducedMotion()) return el.animate([keyframes[keyframes.length - 1]], { duration: 0, fill: "forwards" });
  return el.animate(
    keyframes.map((frame) => ({ easing: bezier(ease), ...frame })),
    { duration: duration * 1000, delay: delay * 1000, fill: "both" },
  );
}

/** 位置・大きさ・回転を、バネで動かす。frame は値から CSS の形を作る */
export function bounce(
  el: Element,
  from: number,
  to: number,
  frame: (value: number) => Keyframe,
  { delay = 0, ...spring }: SpringOptions & { delay?: number },
) {
  if (reducedMotion()) return el.animate([frame(to)], { duration: 0, fill: "forwards" });
  const values = springFrames(from, to, spring);
  return el.animate(values.map(frame), {
    duration: ((values.length - 1) / 60) * 1000,
    delay: delay * 1000,
    easing: "linear",
    fill: "both",
  });
}

/**
 * 目標が途中で変わり続ける値を、バネで追わせる（Dew の葉）。
 * 目標が変わったら、そのときの位置と速さのまま新しい目標へ向かう（framer-motion と同じふるまい）。
 */
export class Spring {
  current = $state(0);
  #target = 0;
  #velocity = 0;
  #frame = 0;
  #last = 0;
  #options: SpringOptions;

  constructor(value: number, options: SpringOptions) {
    this.current = value;
    this.#target = value;
    this.#options = options;
  }

  set target(value: number) {
    this.#target = value;
    if (reducedMotion()) {
      this.stop();
      this.current = value;
      this.#velocity = 0;
      return;
    }
    if (!this.#frame && value !== this.current) {
      this.#last = performance.now();
      this.#frame = requestAnimationFrame(this.#step);
    }
  }

  #step = (now: number) => {
    const { stiffness, damping, mass = 1 } = this.#options;
    const elapsed = Math.min(64, now - this.#last);
    this.#last = now;
    const steps = Math.max(1, Math.ceil(elapsed));
    const h = elapsed / steps / 1000;
    let x = this.current;
    let v = this.#velocity;
    for (let i = 0; i < steps; i++) {
      v += ((-stiffness * (x - this.#target) - damping * v) / mass) * h;
      x += v * h;
    }
    if (Math.abs(v) <= 0.01 && Math.abs(this.#target - x) <= 0.005) {
      this.current = this.#target;
      this.#velocity = 0;
      this.#frame = 0;
      return;
    }
    this.current = x;
    this.#velocity = v;
    this.#frame = requestAnimationFrame(this.#step);
  };

  stop() {
    // サーバーで描くとき（/works のページ）も onDestroy から呼ばれる。動いていなければ何もしない
    if (this.#frame) cancelAnimationFrame(this.#frame);
    this.#frame = 0;
  }
}

/**
 * 出入りする小さな札（Latent の「浮上」）。framer-motion で transition を指定しなかったときと同じく、
 * 透明度は 0.3 秒の既定の曲線、横の位置はバネ（強さ 500・減衰 25）で動かす
 */
export function slideFade(_node: Element, { x = 8 }: { x?: number } = {}, options?: { direction?: string }) {
  const reduced = reducedMotion();
  const toward = options?.direction === "out" ? 0 : 1;
  // 入るときは x → 0、出るときは 0 → x
  const xs =
    toward === 1
      ? springFrames(x, 0, { stiffness: 500, damping: 25, restSpeed: 10 })
      : springFrames(0, x, { stiffness: 500, damping: 25, restSpeed: 10 });
  const duration = Math.max(300, ((xs.length - 1) / 60) * 1000);
  return {
    duration,
    css: (t: number, u: number) => {
      // 入るとき t は 0 → 1、出るとき u が 0 → 1 に進む
      const ms = (toward === 1 ? t : u) * duration;
      const o = easeAt(EASE.soft, Math.min(1, ms / 300));
      const opacity = toward === 1 ? o : 1 - o;
      const i = Math.min(xs.length - 1, Math.floor((ms / 1000) * 60));
      const dx = reduced ? (toward === 1 ? 0 : x) : xs[i];
      return `opacity: ${opacity}; transform: translateX(${dx}px);`;
    },
  };
}

type Look = { opacity?: number; transform?: string };
export type Toggle = {
  /** 見せるか */
  on: boolean;
  /** 隠れているときの形。置かれたときも、この形から始める */
  off: Look;
  /** 見せるときの形 */
  at: Look;
  duration: number;
  delay?: number;
  ease?: Bezier;
};

/**
 * 状態に合わせて、透明度と位置・大きさを切り替える（CSS の transition）。
 * 置かれたときは隠れた形から始めるので、あとから置かれた行も順に現れる（use:toggle={{ ... }}）
 */
export function toggle(node: HTMLElement | SVGElement, params: Toggle) {
  const set = (look: Look) => {
    if (look.opacity !== undefined) node.style.opacity = String(look.opacity);
    if (look.transform !== undefined) node.style.transform = look.transform;
  };
  const apply = (p: Toggle) => {
    const timing = `${p.duration}s ${bezier(p.ease ?? EASE.inOut)} ${p.delay ?? 0}s`;
    const properties: string[] = [];
    if (p.at.opacity !== undefined) properties.push(`opacity ${timing}`);
    if (p.at.transform !== undefined && !reducedMotion()) properties.push(`transform ${timing}`);
    node.style.transition = properties.join(", ");
    set(p.on ? p.at : p.off);
  };
  node.style.transition = "none";
  set(params.off);
  // 隠れた形を一度確定させてから、次の形へ移す（そうしないと transition が始まらない）
  node.getBoundingClientRect();
  apply(params);
  return { update: apply };
}
