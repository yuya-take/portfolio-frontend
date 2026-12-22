<script lang="ts">
  import DemoFrame from "./DemoFrame.svelte";
  import { formatNumber, roundScaled } from "./models/insaporire";
  import { toggle } from "./motion.svelte";
  import { SMALL, cn } from "./shared";

  /**
   * Insaporire：同じ料理を作り直すたびにバージョンを重ね、2 つを並べて違いを見る。
   * 基準材料を決めた料理では、比率を保ったまま分量を換算できる。丸め方はアプリと同じ（models/insaporire.ts）。
   */

  type Row = { name: string; base?: boolean; v3: number | null; v4: number | null };

  // 基準材料（強力粉）を 100 とした比率
  const ROWS: Row[] = [
    { name: "強力粉", base: true, v3: 100, v4: 100 },
    { name: "水", v3: 70, v4: 75 },
    { name: "塩", v3: 2, v4: 2 },
    { name: "ドライイースト", v3: 0.6, v4: 0.4 },
    { name: "はちみつ", v3: null, v4: 3 },
  ];

  const META = [
    { label: "その日の条件", v3: "室温 26℃ ・ 発酵 90 分", v4: "室温 19℃ ・ 発酵 150 分" },
    { label: "気づき", v3: "クラムが詰まり気味。加水を上げたい。", v4: "気泡が大きくなった。次は焼成を 5 分短く。" },
  ];

  const MIN = 150;
  const MAX = 1000;

  const grams = (ratio: number | null, flour: number) =>
    ratio === null ? "—" : formatNumber(roundScaled((ratio * flour) / 100));

  const percent = (ratio: number | null) => (ratio === null ? "" : `${ratio}%`);

  // 行は下から少し持ち上がりながら現れる
  const rise = (on: boolean, delay: number) => ({
    on,
    off: { opacity: 0, transform: "translateY(10px)" },
    at: { opacity: 1, transform: "translateY(0px)" },
    duration: 0.6,
    delay,
  });

  // 画面に見えているか（DemoFrame が決める）
  let active = $state(false);
  // 一度画面に入ったら、行は出したままにする
  let shown = $state(false);
  $effect(() => {
    if (active) shown = true;
  });

  let flour = $state(300);
  const progress = $derived(((flour - MIN) / (MAX - MIN)) * 100);
</script>

{#snippet cell(ratio: number | null, changed: boolean, delay: number)}
  <span
    class="relative flex items-baseline justify-end gap-2 px-[clamp(0.5rem,1.8cqw,0.9rem)] py-[clamp(0.38rem,1.3cqh,0.72rem)]"
  >
    {#if changed}
      <!-- 前のバージョンから変わった箇所を塗って強調する -->
      <span
        aria-hidden="true"
        class="absolute inset-x-0 inset-y-[3px] origin-left bg-accent/[0.12]"
        use:toggle={{
          on: shown,
          off: { transform: "scaleX(0)" },
          at: { transform: "scaleX(1)" },
          duration: 0.9,
          delay,
          ease: [0.76, 0, 0.24, 1],
        }}
      ></span>
    {/if}
    <span class={cn("tabular-nums relative font-medium", changed && "text-accent")}
      >{grams(ratio, flour)}{#if ratio !== null}<span class="ml-0.5 text-[0.78em] font-normal opacity-60">g</span>{/if}</span
    >
    <span class="tabular-nums relative w-[3.4em] text-right text-[0.82em] opacity-75">{percent(ratio)}</span>
  </span>
{/snippet}

{#snippet control()}
  <p class={cn(SMALL, "text-right text-sub")}>カンパーニュ ・ <span class="font-medium text-ink">v3 と v4 を比較</span></p>
{/snippet}

{#snippet footer()}
  <label class="mb-4 grid grid-cols-[auto_1fr_auto] items-center gap-x-4 text-[clamp(11.5px,1.2cqw,15.5px)]">
    <span class="text-sub">スケール<span class="ml-2 hidden sm:inline">基準の強力粉を</span></span>
    <input
      type="range"
      class="scale-range"
      min={MIN}
      max={MAX}
      step={10}
      bind:value={flour}
      aria-label="基準材料（強力粉）の分量"
      aria-valuetext={`${flour} グラム`}
      style:--range-progress={`${progress}%`}
      style:--range-fill="rgb(var(--accent))"
      style:--range-track="rgb(25 23 20 / 0.15)"
    />
    <span class="tabular-nums w-[4.2em] text-right text-[1.9em] font-light leading-none tracking-[-0.02em] text-accent"
      >{flour}<span class="ml-0.5 text-[0.42em] font-normal tracking-normal">g</span></span
    >
  </label>
{/snippet}

<DemoFrame title="Insaporire" bind:active {control} {footer} hint="比率を保ったまま、分量が変わります">
  <div class="text-[clamp(11.5px,2.15cqw,18px)]">
    <div class="grid grid-cols-[1.25fr_1fr_1fr] items-end border-b border-ink/75 pb-2 text-[0.82em] text-sub">
      <span>材料</span>
      <span class="px-[clamp(0.5rem,1.8cqw,0.9rem)] text-right"
        ><span class="mr-1.5 text-[1.25em] font-semibold text-ink">v3</span>6月12日</span
      >
      <span class="px-[clamp(0.5rem,1.8cqw,0.9rem)] text-right"
        ><span class="mr-1.5 text-[1.25em] font-semibold text-accent">v4</span>10月3日</span
      >
    </div>

    {#each ROWS as row, i (row.name)}
      <div class="grid grid-cols-[1.25fr_1fr_1fr] items-center border-b border-ink/10" use:toggle={rise(shown, 0.15 + i * 0.07)}>
        <span class="flex items-center gap-2">
          {row.name}
          {#if row.base}
            <span class="border border-accent/50 px-1.5 py-0.5 text-[0.72em] leading-none text-accent">基準</span>
          {/if}
        </span>
        {@render cell(row.v3, false, 0)}
        {@render cell(row.v4, row.v3 !== row.v4, 0.6 + i * 0.1)}
      </div>
    {/each}

    {#each META as item, i (item.label)}
      <!-- 狭いときは見出しを上に出して、2 つのバージョンを左右に並べる -->
      <div
        class="grid grid-cols-2 items-start gap-y-1 border-b border-ink/10 py-[clamp(0.38rem,1.3cqh,0.72rem)] text-[0.86em] leading-relaxed [@container(min-width:520px)]:grid-cols-[1.25fr_1fr_1fr]"
        use:toggle={rise(shown, 0.55 + i * 0.07)}
      >
        <span class="col-span-2 text-sub [@container(min-width:520px)]:col-span-1">{item.label}</span>
        <span class="pr-3 [@container(min-width:520px)]:px-[clamp(0.5rem,1.8cqw,0.9rem)]">{item.v3}</span>
        <span class="[@container(min-width:520px)]:px-[clamp(0.5rem,1.8cqw,0.9rem)]">{item.v4}</span>
      </div>
    {/each}
  </div>
</DemoFrame>
