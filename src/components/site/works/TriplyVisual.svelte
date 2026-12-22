<script lang="ts" module>
  /**
   * Triply：旅先で残した日記と支出が 1 本のタイムラインに並び、同じ支出から予算の残りが出る。
   * タイムラインも予算も同じ記録（RECORDS）から作るので、合計は必ずそろう。
   *
   * アプリの入力欄に合わせ、日記は日時・メモ・写真、支出は日時・カテゴリ・金額・メモだけを持つ
   * （日記や支出に場所を結びつける欄は、アプリにまだ無い）。
   */

  type Category = "accommodation" | "food" | "sightseeing" | "shopping";

  type Entry = { kind: "entry"; at: string; note: string; photos: number };
  type Expense = { kind: "expense"; at: string; category: Category; amount: number; memo: string };
  type TripRecord = Entry | Expense;

  const CATEGORIES: { id: Category; label: string; budget: number }[] = [
    { id: "accommodation", label: "宿泊", budget: 16000 },
    { id: "food", label: "食事", budget: 8000 },
    { id: "sightseeing", label: "観光", budget: 3000 },
    { id: "shopping", label: "ショッピング", budget: 3000 },
  ];

  // アプリと同じく、端末の時刻をタイムゾーンなしの文字列で持つ
  const RECORDS: TripRecord[] = [
    { kind: "entry", at: "2026-10-10T10:20", note: "伏見稲荷。千本鳥居を上まで歩いた。朝は人が少ない。", photos: 4 },
    { kind: "expense", at: "2026-10-10T12:10", category: "food", amount: 1480, memo: "きつねうどん" },
    { kind: "entry", at: "2026-10-10T15:30", note: "清水寺。舞台からの紅葉は、まだ色づきはじめ。", photos: 6 },
    { kind: "expense", at: "2026-10-10T15:45", category: "sightseeing", amount: 500, memo: "拝観料" },
    { kind: "expense", at: "2026-10-10T18:30", category: "accommodation", amount: 14800, memo: "町家の宿" },
    { kind: "entry", at: "2026-10-11T09:10", note: "錦市場で、だし巻きと漬物を食べ歩き。", photos: 3 },
    { kind: "expense", at: "2026-10-11T10:30", category: "shopping", amount: 3600, memo: "お土産" },
  ];

  const VIEWS = ["タイムライン", "予算"] as const;
  type View = (typeof VIEWS)[number];

  // アプリのタイムラインにある絞り込みと同じ 3 つ
  const FILTERS = ["すべて", "日記", "支出"] as const;
  type Filter = (typeof FILTERS)[number];

  const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

  const yen = (value: number) => `¥${String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
  const timeOf = (at: string) => at.slice(11, 16);
  const categoryLabel = (id: Category) => CATEGORIES.find((category) => category.id === id)?.label ?? "";
  const isEntry = (record: TripRecord): record is Entry => record.kind === "entry";
  const isExpense = (record: TripRecord): record is Expense => record.kind === "expense";
  const sum = (expenses: Expense[]) => expenses.reduce((total, expense) => total + expense.amount, 0);

  /** `10/10 (土)`。曜日は UTC で求めるので、見る人のタイムゾーンで日がずれない */
  const dayLabel = (date: string) => {
    const [year, month, day] = date.split("-").map(Number);
    return `${month}/${day} (${WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]})`;
  };

  const ENTRIES = RECORDS.filter(isEntry);
  const EXPENSES = RECORDS.filter(isExpense);
  const BUDGET = CATEGORIES.reduce((total, category) => total + category.budget, 0);
  const SPENT = sum(EXPENSES);
  const PHOTOS = ENTRIES.reduce((total, entry) => total + entry.photos, 0);
  const TOTALS = [
    { label: "予算", value: BUDGET },
    { label: "支出", value: SPENT },
    { label: "残り", value: BUDGET - SPENT },
  ];

  /** 日ごとにまとめる。新しい日が上、同じ日の中も新しい順（アプリのタイムラインと同じ並び）。行の番号は、上から順に出すための通し番号 */
  const groupByDay = (records: TripRecord[]) => {
    let index = 0;
    return [...new Set(records.map((record) => record.at.slice(0, 10)))]
      .sort()
      .reverse()
      .map((date) => ({
        date,
        records: records
          .filter((record) => record.at.startsWith(date))
          .sort((a, b) => (a.at < b.at ? 1 : -1))
          .map((record) => ({ record, index: index++ })),
      }));
  };

  const DAYS: Record<Filter, ReturnType<typeof groupByDay>> = {
    すべて: groupByDay(RECORDS),
    日記: groupByDay(ENTRIES),
    支出: groupByDay(EXPENSES),
  };

  const BY_CATEGORY = CATEGORIES.map((category) => ({
    ...category,
    spent: sum(EXPENSES.filter((expense) => expense.category === category.id)),
  }));

  const ROW = "border-b border-ink/10";
  // 行の上下の余白。行の多いタイムラインは詰め、予算は広めに取る
  const TIGHT = "py-[clamp(0.3rem,1.05cqh,0.6rem)]";
  const LOOSE = "py-[clamp(0.45rem,2.1cqh,1.1rem)]";
  const MUTED = "text-sub";
</script>

<script lang="ts">
  import DemoFrame from "./DemoFrame.svelte";
  import Segmented from "./Segmented.svelte";
  import { toggle } from "./motion.svelte";
  import { cn } from "./shared";

  // 画面に見えているか（DemoFrame が決める）
  let active = $state(false);
  // 一度画面に入ったら、行は出したままにする
  let shown = $state(false);
  $effect(() => {
    if (active) shown = true;
  });

  let view = $state<View>("タイムライン");
  let filter = $state<Filter>("すべて");

  /** 見方や絞り込みを切り替えたときと、画面に入ったときに、行を順に出す */
  const row = (index: number) => ({
    on: shown,
    off: { opacity: 0, transform: "translateY(8px)" },
    at: { opacity: 1, transform: "translateY(0px)" },
    duration: 0.5,
    delay: 0.05 + index * 0.05,
  });

  const bar = (delay: number) => ({
    on: shown,
    off: { transform: "scaleX(0)" },
    at: { transform: "scaleX(1)" },
    duration: 0.9,
    delay,
    ease: [0.16, 1, 0.3, 1] as const,
  });
</script>

{#snippet meter(ratio: number, over: boolean, delay: number)}
  <span class="block h-[0.42em] overflow-hidden bg-ink/10">
    <span
      class={cn("block h-full origin-left", over ? "bg-[#BA1A1A]" : "bg-accent")}
      style:width={`${Math.min(ratio, 1) * 100}%`}
      use:toggle={bar(delay)}
    ></span>
  </span>
{/snippet}

{#snippet control()}
  <Segmented label="見方" options={VIEWS} value={view} onChange={(value) => (view = value)} />
{/snippet}

<DemoFrame title="Triply" bind:active {control} hint="日記と支出を、1 本のタイムラインに">
  <div class="mt-[clamp(0.6rem,2.6cqh,1.4rem)] text-[clamp(11.5px,2.05cqw,16px)] leading-[1.5]">
    <p class="flex flex-wrap items-baseline justify-between gap-x-4">
      <span class="font-medium"
        >京都 1泊2日<span class={cn("ml-[0.7em] text-[0.86em] font-normal", MUTED)}>10/10 – 10/11</span></span
      >
      <span class={cn("tabular-nums text-[0.86em]", MUTED)}>日記 {ENTRIES.length} ・ 写真 {PHOTOS}</span>
    </p>
    <dl class="mt-[0.5em] grid grid-cols-3 gap-x-3">
      {#each TOTALS as item (item.label)}
        <div class="flex flex-col-reverse">
          <dd class="tabular-nums text-[1.3em] font-semibold leading-[1.3] tracking-[-0.01em]">{yen(item.value)}</dd>
          <dt class={cn("text-[0.82em]", MUTED)}>{item.label}</dt>
        </div>
      {/each}
    </dl>
    <span class="mt-[0.5em] block">{@render meter(SPENT / BUDGET, false, 0.2)}</span>
  </div>

  {#key view}
    <div class="mt-[clamp(0.5rem,2.2cqh,1.2rem)] min-h-0 flex-1 text-[clamp(11.5px,2.05cqw,16px)] leading-[1.5]">
      {#if view === "タイムライン"}
        <div>
          <fieldset class="flex gap-x-[1.1em] text-[0.86em]">
            <legend class="sr-only">タイムラインの絞り込み</legend>
            {#each FILTERS as option (option)}
              <button
                type="button"
                aria-pressed={option === filter}
                onclick={() => (filter = option)}
                class={cn(
                  "border-b pb-[0.1em] transition-colors duration-300",
                  option === filter ? "border-accent font-medium text-accent" : cn("border-transparent hover:text-ink", MUTED),
                )}>{option}</button
              >
            {/each}
          </fieldset>

          {#key filter}
            <div>
              {#each DAYS[filter] as day (day.date)}
                <section class="mt-[clamp(0.35rem,1.4cqh,0.8rem)]" aria-label={dayLabel(day.date)}>
                  <p class={cn("tabular-nums text-[0.82em] font-medium", MUTED)}>{dayLabel(day.date)}</p>
                  <ul>
                    {#each day.records as { record, index } (record.at)}
                      <li
                        class={cn(ROW, TIGHT, "grid grid-cols-[2.9em_1fr_auto] items-baseline gap-x-[0.6em]")}
                        use:toggle={row(index)}
                      >
                        <span class={cn("tabular-nums text-[0.86em]", MUTED)}>{timeOf(record.at)}</span>
                        {#if isEntry(record)}
                          <span class="line-clamp-2">{record.note}</span>
                          <span class={cn("tabular-nums text-[0.82em]", MUTED)}>写真 {record.photos}枚</span>
                        {:else}
                          <span class="flex min-w-0 items-baseline gap-x-[0.6em]">
                            <span class="shrink-0 font-medium">{categoryLabel(record.category)}</span>
                            <span class={cn("truncate text-[0.9em]", MUTED)}>{record.memo}</span>
                          </span>
                          <span class="tabular-nums font-semibold">{yen(record.amount)}</span>
                        {/if}
                      </li>
                    {/each}
                  </ul>
                </section>
              {/each}
            </div>
          {/key}
        </div>
      {:else}
        <ul>
          {#each BY_CATEGORY as category, i (category.id)}
            {@const rest = category.budget - category.spent}
            <li class={cn(ROW, LOOSE)} use:toggle={row(i)}>
              <span class="flex items-baseline justify-between gap-x-3">
                <span class="font-medium">{category.label}</span>
                <span class="tabular-nums"
                  ><span class="font-semibold">{yen(category.spent)}</span><span class={cn("text-[0.86em]", MUTED)}
                    >{` / ${yen(category.budget)}`}</span
                  ></span
                >
              </span>
              <span class="mt-[0.45em] block">{@render meter(category.spent / category.budget, rest < 0, 0.15 + i * 0.07)}</span>
              <span
                class={cn("tabular-nums mt-[0.3em] block text-right text-[0.86em]", rest < 0 ? "font-medium text-[#BA1A1A]" : MUTED)}
                >{rest < 0 ? `超過 ${yen(-rest)}` : `残り ${yen(rest)}`}</span
              >
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/key}
</DemoFrame>
