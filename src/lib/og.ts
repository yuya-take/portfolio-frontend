import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";

// 共有したときに出る画像（1200×630）を、ビルドのときに描いて PNG にする

export const WIDTH = 1200;
export const HEIGHT = 630;

export const SKY = "#12110f";
export const PAPER = "#efebe2";
export const MUTED = "#a8a195";
export const LIGHT = "#ffd08a";

/** 飛行機（右向き。トップの星の上を飛ぶものと同じ形） */
export const PLANE =
  "M11.5 0 L3.5 -1.7 L-2 -9.5 L-4.8 -9.5 L-2.2 -1.6 L-7.6 -1.3 L-9.6 -4.2 L-11.4 -4.2 L-10.2 0 L-11.4 4.2 L-9.6 4.2 L-7.6 1.3 L-2.2 1.6 L-4.8 9.5 L-2 9.5 L3.5 1.7 Z";

export type Node = { type: string; props: Record<string, unknown> };

/** satori に渡す要素を組む（React を使わずに、同じ形のオブジェクトを作る） */
export const h = (type: string, props: Record<string, unknown>, ...children: (Node | string)[]): Node => ({
  type,
  props: { ...props, children: children.length === 1 ? children[0] : children },
});

export const renderPng = async (tree: Node) => {
  // 文字は Noto Sans（@fontsource の Latin サブセット。SIL Open Font License）。日本語の字形は無いので、画像には欧文だけを書く
  const font = await readFile(
    join(process.cwd(), "node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff"),
  );
  const svg = await satori(tree as Parameters<typeof satori>[0], {
    width: WIDTH,
    height: HEIGHT,
    fonts: [{ name: "Noto Sans", data: font, weight: 400, style: "normal" }],
  });
  const png = new Resvg(svg, { fitTo: { mode: "width", value: WIDTH } }).render().asPng();
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
};
