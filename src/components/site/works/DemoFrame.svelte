<script lang="ts">
  import type { Snippet } from "svelte";

  /**
   * デモの面と枠。どのデモも、上に名前と操作、下に注記を同じ位置・同じ大きさで置く。
   * 色は ink / sub / accent だけを使う（面の色は globals.css の .sheet が持つ）。
   * 面の 4 分の 1 以上が見えている間だけ active にするので、デモはその間だけ時間を進める。
   */
  let {
    title,
    active = $bindable(false),
    control,
    footer,
    hint,
    children,
  }: {
    title: string;
    /** 画面に見えているか（bind:active で受け取る） */
    active?: boolean;
    /** 見出しの右に置く操作や状態 */
    control?: Snippet;
    /** 注記のすぐ上に置く操作 */
    footer?: Snippet;
    /** 触り方のひとこと */
    hint: string;
    children: Snippet;
  } = $props();

  let frame = $state<HTMLDivElement>();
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
  <!-- 上下の余白は、横長の面で中身の高さを削らないよう、面の高さにも合わせる -->
  <div class="flex h-full flex-col justify-between px-[clamp(1.1rem,4.5cqw,2.75rem)] py-[clamp(1.1rem,min(4.5cqw,6cqh),2.75rem)] text-ink">
    <div class="flex items-center justify-between gap-3">
      <span class="text-[clamp(1.05rem,2.5cqw,1.5rem)] font-semibold leading-none tracking-[-0.01em]">{title}</span>
      {@render control?.()}
    </div>
    {@render children()}
    <div>
      {@render footer?.()}
      <!-- デモが実際の画面ではなく、考え方の再現であることを示す一行 -->
      <p class="flex items-center justify-between gap-4 text-[clamp(10.5px,1.05cqw,13px)] text-sub">
        <span class="shrink-0">コンセプトデモ</span>
        <span>{hint}</span>
      </p>
    </div>
  </div>
</div>
