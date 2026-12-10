<script lang="ts">
  import type { ProjectSlug } from "@/lib/site";
  import type { Component } from "svelte";
  import ClaudeCodeVisual from "./works/ClaudeCodeVisual.svelte";
  import DewVisual from "./works/DewVisual.svelte";
  import InsaporireVisual from "./works/InsaporireVisual.svelte";
  import LatentVisual from "./works/LatentVisual.svelte";
  import ScoreScreenVisual from "./works/ScoreScreenVisual.svelte";
  import TriplyVisual from "./works/TriplyVisual.svelte";

  /** 案件ごとのコンセプトデモ。どの案件も同じ面に載せ、画面に入っている間だけ動かす。 */

  const visuals: Record<ProjectSlug, Component<{ active: boolean }>> = {
    scorescreen: ScoreScreenVisual,
    latent: LatentVisual,
    dew: DewVisual,
    insaporire: InsaporireVisual,
    triply: TriplyVisual,
    "yuya-claude-code": ClaudeCodeVisual,
  };

  let { slug }: { slug: ProjectSlug } = $props();

  let frame = $state<HTMLDivElement>();
  let active = $state(false);
  const Visual = $derived(visuals[slug]);

  // 面の 4 分の 1 以上が見えている間だけ動かす
  $effect(() => {
    if (!frame) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        active = entry.isIntersecting;
      },
      { threshold: 0.25 },
    );
    observer.observe(frame);
    return () => observer.disconnect();
  });
</script>

<!-- 狭い画面ほど中身が折り返して縦に伸びるので、幅が狭いほど面を高くする。デモの動きは、OS の「視差効果を減らす」に従う（motion.svelte.ts） -->
<div
  bind:this={frame}
  class="sheet relative h-[max(min(128vw,560px),calc(900px_-_100vw))] overflow-hidden [container-type:size] sm:h-[620px]"
>
  <Visual {active} />
</div>
