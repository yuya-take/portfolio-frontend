import { join } from "node:path";
import type { APIRoute } from "astro";
import sharp from "sharp";

// トップと、案件の画像を持たないページで共有したときに出る画像。
// トップの入口を写したもの（src/assets/share.webp）を、共有先が読める PNG にして出す。入口の見た目を変えたら写し直す
export const GET: APIRoute = async () => {
  const png = await sharp(join(process.cwd(), "src/assets/share.webp"))
    .png({ palette: true, colours: 256, dither: 1, compressionLevel: 9 })
    .toBuffer();
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
};
