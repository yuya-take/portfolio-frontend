import type { APIRoute } from "astro";

// 検索エンジン向け。すべてのページを許可し、サイトマップの場所を伝える
export const GET: APIRoute = ({ site }) =>
  new Response(`User-agent: *\nAllow: /\n\nSitemap: ${new URL("/sitemap-index.xml", site).href}\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
