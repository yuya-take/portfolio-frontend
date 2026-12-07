"use client";

import type { ProjectSlug } from "@/lib/site";
import { MotionConfig, useInView } from "framer-motion";
import { useRef } from "react";
import { ClaudeCodeVisual } from "./works/claude-code-visual";
import { DewVisual } from "./works/dew-visual";
import { InsaporireVisual } from "./works/insaporire-visual";
import { LatentVisual } from "./works/latent-visual";
import { ScoreScreenVisual } from "./works/scorescreen-visual";
import { TriplyVisual } from "./works/triply-visual";

const visuals: Record<ProjectSlug, (props: { active: boolean }) => React.ReactNode> = {
  scorescreen: ScoreScreenVisual,
  latent: LatentVisual,
  dew: DewVisual,
  insaporire: InsaporireVisual,
  triply: TriplyVisual,
  "yuya-claude-code": ClaudeCodeVisual,
};

/** 案件ごとのコンセプトデモ。どの案件も同じ面に載せ、画面に入っている間だけ動かす。 */
export function ProjectVisual({ slug }: { slug: ProjectSlug }) {
  const ref = useRef<HTMLDivElement>(null);
  const active = useInView(ref, { amount: 0.25 });
  const Visual = visuals[slug];

  return (
    <div
      ref={ref}
      // 狭い画面ほど中身が折り返して縦に伸びるので、幅が狭いほど面を高くする
      className="sheet relative h-[max(min(128vw,560px),calc(900px_-_100vw))] overflow-hidden [container-type:size] sm:h-[620px]"
    >
      {/* デモの動きも、OS の「視差効果を減らす」に従わせる */}
      <MotionConfig reducedMotion="user">
        <Visual active={active} />
      </MotionConfig>
    </div>
  );
}
