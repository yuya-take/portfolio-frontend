import { type Order, buffersOf, build } from "./build";

// 島の組み立ては 1 つ数十ミリ秒かかる（スマートフォンではもっと長い）ので、画面の動きを止めないように別の流れで行う

addEventListener("message", ({ data: { id, order } }: MessageEvent<{ id: number; order: Order }>) => {
  const built = build(order);
  postMessage({ id, built }, { transfer: buffersOf(built) });
});
