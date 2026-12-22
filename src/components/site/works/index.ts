import type { ProjectSlug } from "@/lib/site";
import type { Component } from "svelte";

/** 案件ごとのデモ。開いた案件のものだけを読み込む */
export const demos: Record<ProjectSlug, () => Promise<{ default: Component }>> = {
  scorescreen: () => import("./ScoreScreenVisual.svelte"),
  latent: () => import("./LatentVisual.svelte"),
  dew: () => import("./DewVisual.svelte"),
  insaporire: () => import("./InsaporireVisual.svelte"),
  triply: () => import("./TriplyVisual.svelte"),
  "yuya-claude-code": () => import("./ClaudeCodeVisual.svelte"),
};
