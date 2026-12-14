import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

// 案件ごとの詳しいページ（/works/<slug>）の本文。ファイル名を site.ts の slug に合わせる
const works = defineCollection({
  loader: glob({ pattern: "*.md", base: "./src/content/works" }),
  schema: z.object({
    /** ページの題（ブラウザのタブと検索結果に出る） */
    title: z.string(),
    /** 検索結果に出る説明 */
    description: z.string(),
  }),
});

export const collections = { works };
