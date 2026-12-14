import { LIGHT, MUTED, PAPER, PLANE, SKY, h, renderPng } from "@/lib/og";
import { profile } from "@/lib/site";
import type { APIRoute } from "astro";

// トップと、案件の画像を持たないページで共有したときに出る画像

// トップの星に合わせた絵：陸と島、町の灯り、島から島へ飛ぶ航路
const lamps = [
  [196, 150],
  [214, 176],
  [178, 204],
  [226, 232],
  [204, 262],
  [246, 286],
  [330, 318],
  [346, 338],
  [112, 300],
];

const outline = { fill: "#2c2923", stroke: PAPER, strokeOpacity: "0.8", strokeWidth: "1.5" };

const picture = h(
  "div",
  {
    style: {
      width: "100%",
      height: "100%",
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      padding: 64,
      background: SKY,
      color: PAPER,
    },
  },
  h(
    "div",
    { style: { display: "flex", flexDirection: "column", justifyContent: "space-between", height: "100%" } },
    h("div", { style: { display: "flex", fontSize: 30, color: MUTED } }, profile.role),
    h("div", { style: { display: "flex", fontSize: 76, letterSpacing: "-0.02em" } }, profile.name),
  ),
  h(
    "svg",
    { width: "470", height: "470", viewBox: "0 0 470 470", fill: "none" },
    h("circle", {
      cx: "235",
      cy: "235",
      r: "222",
      fill: "#151412",
      stroke: PAPER,
      strokeOpacity: "0.4",
      strokeWidth: "1.5",
    }),
    h("ellipse", { cx: "235", cy: "235", rx: "222", ry: "74", stroke: PAPER, strokeOpacity: "0.09" }),
    h("ellipse", { cx: "235", cy: "235", rx: "222", ry: "158", stroke: PAPER, strokeOpacity: "0.09" }),
    h("ellipse", { cx: "235", cy: "235", rx: "80", ry: "222", stroke: PAPER, strokeOpacity: "0.09" }),
    h("ellipse", { cx: "235", cy: "235", rx: "164", ry: "222", stroke: PAPER, strokeOpacity: "0.09" }),
    // 出発地の陸
    h("path", {
      d: "M176 98c26-14 60-8 70 14 8 18-10 34-2 54 8 22 34 30 36 58 2 26-22 38-16 62 4 18 24 30 14 50-10 18-38 16-50-2-10-16 2-32-10-50-12-20-40-22-48-48-8-24 12-40 8-62-4-24-28-44-2-76z",
      ...outline,
    }),
    // 案件の島
    h("path", { d: "M318 292c16-8 38-2 44 14 6 16-4 34-22 38-18 4-36-6-38-24-2-12 4-22 16-28z", ...outline }),
    h("path", { d: "M92 276c12-8 30-4 36 8 6 12 0 28-14 32-14 4-28-4-30-18-2-8 2-16 8-22z", ...outline }),
    ...lamps.map(([cx, cy]) => h("circle", { cx: String(cx), cy: String(cy), r: "2.2", fill: LIGHT })),
    // 航路と飛行機
    h("path", { d: "M214 176C262 150 318 210 336 316", stroke: PAPER, strokeOpacity: "0.75", strokeWidth: "1.5" }),
    h("path", {
      d: "M336 316C300 372 170 372 110 302",
      stroke: PAPER,
      strokeOpacity: "0.5",
      strokeWidth: "1.5",
      strokeDasharray: "2 7",
    }),
    h(
      "g",
      { transform: "translate(296 226) rotate(58) scale(1.5)" },
      h("path", { d: PLANE, fill: PAPER, stroke: SKY, strokeWidth: "1.6" }),
    ),
  ),
);

export const GET: APIRoute = () => renderPng(picture);
