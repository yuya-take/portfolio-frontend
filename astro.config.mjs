import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import svelte from "@astrojs/svelte";
import { defineConfig } from "astro/config";

// OG 画像などの絶対 URL の基準。Vercel では本番ドメインが自動で入る。
// それ以外の環境に置くときは SITE_URL を設定する。
const site =
  process.env.SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:4321");

export default defineConfig({
  site,
  // mdx は詳しいページの本文（src/content/works）、sitemap は sitemap-index.xml（robots.txt から案内する）
  integrations: [svelte(), mdx(), sitemap()],
  // /dew や /dew/privacy を、末尾のスラッシュなしの URL のまま出す。
  // dew.html のように書き出し、Vercel の cleanUrls（vercel.json）で拡張子なしの URL に当てる
  build: { format: "file" },
  trailingSlash: "never",
});
