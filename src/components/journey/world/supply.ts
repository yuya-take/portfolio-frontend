import type { Built, Order } from "./build";

export type Supply = {
  /** 島を 1 つ頼む。できたら onBuilt が呼ばれる */
  order(id: number, order: Order): void;
  stop(): void;
};

/** 島の組み立てを Worker に頼む。Worker が使えないブラウザでは、画面の側で組み立てる */
export function createSupply(onBuilt: (id: number, built: Built) => void): Supply {
  let stopped = false;
  let worker: Worker | null = null;
  const waiting = new Map<number, Order>();
  const here = async (id: number, order: Order) => {
    const { build } = await import("./build");
    if (stopped) return;
    waiting.delete(id);
    onBuilt(id, build(order));
  };
  try {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<{ id: number; built: Built }>) => {
      waiting.delete(data.id);
      onBuilt(data.id, data.built);
    };
    // 読み込めなかったときは、頼んだままになっているものを画面の側で組み立てる
    worker.onerror = () => {
      worker?.terminate();
      worker = null;
      for (const [id, order] of waiting) here(id, order);
    };
  } catch {}
  return {
    order(id, order) {
      waiting.set(id, order);
      if (worker) worker.postMessage({ id, order });
      else here(id, order);
    },
    stop() {
      stopped = true;
      worker?.terminate();
    },
  };
}
