<script lang="ts">
  import type { Snippet } from "svelte";

  /** 詳しいページの図の枠。題と操作を上に、読み方を下に置く。面の色はデモと同じ（globals.css の .sheet） */
  let {
    title,
    note,
    control,
    children,
  }: {
    title: string;
    /** 図の読み方 */
    note: string;
    control?: Snippet;
    children: Snippet;
  } = $props();
</script>

<figure class="sheet px-4 py-5 text-ink sm:px-8 sm:py-7">
  <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
    <p class="text-[15px] font-semibold leading-snug">{title}</p>
    {@render control?.()}
  </div>
  <div class="mt-5">{@render children()}</div>
  <figcaption class="mt-4 text-[12.5px] leading-relaxed text-sub">{note}</figcaption>
</figure>
