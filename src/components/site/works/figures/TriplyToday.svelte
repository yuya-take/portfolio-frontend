<script lang="ts">
  import Figure from "./Figure.svelte";

  /**
   * Triply：旅行中の「今日あといくら」。アプリの src/features/trip/today-budget.ts と同じ式。
   * 1 日の目安 =（予算 − 昨日までに使った額）÷ 残りの日数（今日を含む）。今日あと = 1 日の目安 − 今日使った額
   */
  const BUDGET = 60000;
  const PAST = [14200, 9800];
  const DAYS = 5;
  const MAX = 21000;
  const TODAY = PAST.length;

  const yen = (value: number) => `¥${Math.round(value).toLocaleString("ja-JP")}`;

  let today = $state(6000);
  let measured = $state(760);
  // 測れるまでの一瞬は 0 になるので、下限を決めておく
  const width = $derived(Math.max(measured, 260));
  const height = $derived(width < 520 ? 210 : 230);
  const TOP = 26;
  const BOTTOM = 44;

  const spent = $derived([...PAST, today]);
  /** その日の朝の、1 日の目安（1 円未満は切り捨て） */
  const allowance = $derived(
    Array.from({ length: DAYS }, (_, i) => {
      const used = spent.slice(0, i).reduce((sum, value) => sum + value, 0);
      return Math.max(0, Math.floor((BUDGET - used) / (DAYS - Math.min(i, TODAY + 1))));
    }),
  );
  const left = $derived(allowance[TODAY] - today);
  const y = (value: number) => TOP + (1 - value / MAX) * (height - TOP - BOTTOM);
  const slot = $derived(width / DAYS);
  const bar = 24;
  // 目安の線の半分の長さ。幅があるときは、金額を線の左端の上に置いて棒と重ならないようにする
  const half = $derived(Math.min(slot * 0.42, 62));
  const wide = $derived(half > 58);
</script>

<Figure
  title="5 日の旅行の 3 日目。今日いくら使うかを動かす"
  note="棒は使った額、横線はその日の目安です。予算は 6 万円にしています。"
>
  <div class="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
    <p class="leading-tight">
      <span class="block text-[12.5px] text-sub">{left < 0 ? "今日の目安を超えた額" : "今日あと"}</span>
      <span class="text-[clamp(1.9rem,8vw,2.75rem)] font-semibold tracking-[-0.01em]">{yen(Math.abs(left))}</span>
    </p>
    <label class="min-w-[220px] flex-1 text-[12.5px] text-sub sm:max-w-[340px]">
      今日使った額 <b class="tabular-nums font-semibold text-ink">{yen(today)}</b>
      <input
        type="range"
        class="scale-range"
        min="0"
        max="20000"
        step="500"
        bind:value={today}
        aria-valuetext={yen(today)}
        style:--range-progress={`${(today / 20000) * 100}%`}
        style:--range-fill="rgb(var(--accent))"
        style:--range-track="rgb(25 23 20 / 0.15)"
      />
    </label>
  </div>

  <div class="mt-4" bind:clientWidth={measured}>
    <svg {width} {height} class="block w-full overflow-visible" role="img" aria-label={`3 日目の目安は ${yen(allowance[2])}、4 日目と 5 日目の目安は ${yen(allowance[3])}`}>
      <path d={`M0 ${y(0)}H${width}`} stroke="rgb(25 23 20 / 0.3)" shape-rendering="crispEdges" />
      {#each allowance as goal, i (i)}
        {@const cx = slot * (i + 0.5)}
        {#if i <= TODAY}
          <rect
            x={cx - bar / 2}
            y={y(spent[i])}
            width={bar}
            height={y(0) - y(spent[i])}
            fill={i === TODAY ? "rgb(var(--accent))" : "rgb(25 23 20 / 0.32)"}
          />
        {/if}
        <path d={`M${cx - half} ${y(goal)}H${cx + half}`} stroke="rgb(25 23 20)" stroke-width="2" />
        <text
          x={wide ? cx - half : cx}
          y={y(wide ? goal : Math.max(goal, i <= TODAY ? spent[i] : 0)) - 8}
          text-anchor={wide ? "start" : "middle"}
          class="tabular-nums fill-ink text-[12px]">{yen(goal)}</text
        >
        <text x={cx} y={height - 24} text-anchor="middle" class={["text-[12px]", i === TODAY ? "fill-ink font-semibold" : "fill-sub"]}
          >{i === TODAY ? "今日" : `${i + 1} 日目`}</text
        >
        <text x={cx} y={height - 7} text-anchor="middle" class="tabular-nums fill-sub text-[11.5px]">{i <= TODAY ? yen(spent[i]) : ""}</text>
      {/each}
    </svg>
  </div>
</Figure>
