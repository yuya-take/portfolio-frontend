import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

// 案件ごとの詳しいページ（/works/<slug>）の本文。ファイル名を site.ts の slug に合わせる
const works = defineCollection({
  loader: glob({ pattern: "*.mdx", base: "./src/content/works" }),
  schema: ({ image }) =>
    z.object({
      /** アプリの実物の画面。並びのまま横に置く */
      screens: z.array(z.object({ src: image(), alt: z.string(), caption: z.string() })).default([]),
      /** 画面の中のデータが見本であることの断り書き */
      screensNote: z.string().optional(),
      /** 共有用の画像（/og/<slug>.png）に載せる画面。src/content/works からの相対パス */
      share: z.string().optional(),
    }),
});

export const collections = { works };
