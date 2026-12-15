import { SKIES, parseRgb, rgba } from "@/components/journey/palette";
import { MUTED, PAPER, PLANE, SKY, h, renderPng } from "@/lib/og";
import { type Project, profile, projects } from "@/lib/site";
import type { APIRoute, GetStaticPaths } from "astro";

// 案件のページ（サポート、プライバシー、詳しいページ）を共有したときに出る画像。
// トップの星で出発地からこの案件の島へ飛ぶ区間を、符号と飛行機で描く

export const getStaticPaths = (() =>
  projects.map((project) => ({ params: { slug: project.slug }, props: { project } }))) satisfies GetStaticPaths;

const picture = (project: Project, host: string) => {
  // 案件の色は紙の上で読む暗い色なので、トップの夜の空と同じだけ明るくする
  const accent = rgba(SKIES.night.accent(parseRgb(project.accent)));
  return h(
    "div",
    {
      style: {
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "72px 80px",
        background: SKY,
        color: PAPER,
      },
    },
    h(
      "div",
      { style: { display: "flex", alignItems: "center", fontSize: 30, color: MUTED } },
      h("div", { style: { display: "flex", width: 20, height: 20, marginRight: 20, background: accent } }),
      profile.name,
    ),
    h(
      "div",
      { style: { display: "flex", flexDirection: "column" } },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", fontSize: 34, letterSpacing: "0.08em", color: MUTED } },
        profile.code,
        h(
          "svg",
          { width: "380", height: "40", viewBox: "0 0 380 40", fill: "none", style: { margin: "0 24px" } },
          h("path", { d: "M6 20H318", stroke: accent, strokeWidth: "2", strokeDasharray: "3 9" }),
          h("g", { transform: "translate(350 20) scale(1.7)" }, h("path", { d: PLANE, fill: PAPER })),
        ),
        h("span", { style: { color: PAPER } }, project.code),
      ),
      h(
        "div",
        {
          style: {
            display: "flex",
            marginTop: 28,
            fontSize: project.name.length > 12 ? 104 : 128,
            lineHeight: 1,
            letterSpacing: "-0.02em",
          },
        },
        project.name,
      ),
    ),
    h("div", { style: { display: "flex", fontSize: 28, color: MUTED } }, host),
  );
};

export const GET: APIRoute = ({ props, site }) =>
  renderPng(picture((props as { project: Project }).project, site?.host ?? ""));
