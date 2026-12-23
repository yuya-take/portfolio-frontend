/**
 * ホイールとトラックパッドの信号から、「1 回の操作」を見つける。
 *
 * トラックパッドを 1 回はじくと、指を離したあとも慣性の信号が 1 秒以上続く。全部をそのまま動きにすると、
 * 軽いと届かず、強いといくつも先まで飛んでしまう。そこで、押しはじめに 1 回だけ返し、慣性のぶんは捨てる。
 * 慣性は弱まる一方なので、いったん弱まってから強まったら、もう一度押したとみなす。
 */

/** これだけ途切れたら、別の操作とみなす（ミリ秒） */
const PAUSE = 150;
/** 動かしたとみなす量（px）。触れただけでは動かさない。マウスのホイールは 1 目盛りが 4px 以上で届くので、1 目盛りで動かす */
const LIGHT = 20;
const NOTCH = 4;
/** 続けて返すときの、最短の間隔（ミリ秒）。マウスは 1 目盛りずつ届くので、何目盛りか回しただけで進みすぎないよう長くする */
const REST = 320;
const REST_NOTCH = 600;
/** 押しはじめからこの間は、強さの上がり下がりを見ない（まだ指が動いている） */
const HOLD = 300;
/** 弱まらずに続いているなら、回し続けているとみなし、この間隔で返す */
const KEEP = 800;
/** 信号の間隔がこれより長ければ、マウスのように 1 つずつ届いている（ミリ秒） */
const APART = 125;
/** 強さを測る長さ（ミリ秒）。信号は、2 つ同時に届いたり、1 つ遅れたりするので、まとめて測る */
const SPAN = 80;

/** 信号の時刻（ミリ秒）と、進んだ量（px。下が正）を渡す。進むときは 1、戻るときは -1、何もしないときは 0 を返す */
export function createPush() {
  let dir = 0;
  let at = Number.NEGATIVE_INFINITY;
  let every = PAUSE; // 信号が届く間隔
  let pushed = Number.NEGATIVE_INFINITY;
  let ready = true;
  let sum = 0;
  let need = LIGHT;
  let recent: [time: number, size: number][] = []; // 直近の信号。先頭は、測りはじめの時刻だけを使う
  let level = 0; // 強さ（1 ミリ秒あたりの px）
  let peak = 0; // いちばん強かったとき
  let low = 0; // 弱まってから、いちばん弱いとき
  let faded = false; // 弱まったか

  return (time: number, delta: number): number => {
    const size = Math.abs(delta);
    if (!size) return 0;
    const gap = Math.max(time - at, 1);
    const turned = Math.sign(delta) !== dir;
    at = time;
    dir = Math.sign(delta);
    // 画面の更新がつかえると、慣性の信号がまとまって遅れて届く。途切れたのとは区別する
    const late = every < 60 && gap < 500 && size / gap <= level && size / gap > level * 0.3;

    if (turned || (gap > PAUSE && !late)) {
      ready = true;
      sum = turned ? 0 : sum * Math.exp(-gap / 600);
      // 細かい信号が続いた直後なら、マウスの 1 目盛りではなく、慣性の残り
      need = size >= NOTCH && (every > APART || gap > 400) ? NOTCH : LIGHT;
      recent = [[time - Math.min(gap, 100), 0]];
      every = PAUSE;
    } else {
      every += (Math.min(gap, PAUSE) - every) * 0.4;
    }
    recent.push([time, size]);
    while (recent.length > 2 && time - recent[1][0] >= SPAN) recent.shift();
    level = recent.slice(1).reduce((total, [, px]) => total + px, 0) / Math.max(time - recent[0][0], 8);

    if (ready || time - pushed < HOLD) {
      peak = level;
      faded = false;
    } else if (faded) {
      low = Math.min(low, level);
      ready = level > low * 3 + 0.12;
    } else {
      peak = Math.max(peak, level);
      faded = level < peak * 0.6;
      low = level;
      ready = !faded && time - pushed > KEEP;
    }

    if (!ready) return 0;
    sum += size;
    if (sum < need || time - pushed < (every > APART ? REST_NOTCH : REST)) return 0;
    ready = false;
    sum = 0;
    pushed = time;
    return dir;
  };
}
