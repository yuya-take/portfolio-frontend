<script lang="ts" module>
  import {
    type Counts,
    DIRECTIONS,
    type Direction,
    FIELD,
    INFIELD_PATH,
    OUTFIELD_PATH,
    RESULTS,
    type Result,
    directionName,
    formatRate,
    hasBattedBall,
    labelOf,
    outsOf,
    rates,
  } from "./models/scorescreen";

  /**
   * ScoreScreen AI：打席の結果をボタンで選ぶと、その打者の打率・出塁率・長打率・OPS がその場で変わる。
   * 数え方と式はアプリと同じ（models/scorescreen.ts）。名前と、これまでの成績は見本。
   */

  const LINEUP: { name: string; counts: Counts }[] = [
    { name: "佐藤", counts: { "1B": 9, "2B": 3, "3B": 1, SO: 6, GO: 12, FO: 7, BB: 5, HBP: 1, SH: 1 } },
    { name: "鈴木", counts: { "1B": 8, "2B": 2, SO: 5, GO: 13, FO: 8, BB: 5, SH: 3 } },
    { name: "高橋", counts: { "1B": 9, "2B": 4, HR: 2, SO: 7, GO: 9, FO: 9, BB: 4, SF: 1 } },
    { name: "田中", counts: { "1B": 6, "2B": 3, "3B": 1, HR: 3, SO: 9, GO: 7, FO: 9, BB: 6, SF: 1 } },
    { name: "伊藤", counts: { "1B": 7, "2B": 2, SO: 8, GO: 11, FO: 8, DP: 1, BB: 3 } },
    { name: "渡辺", counts: { "1B": 6, "2B": 2, SO: 9, GO: 10, FO: 8, E: 1, BB: 4, HBP: 1 } },
    { name: "山本", counts: { "1B": 8, "2B": 1, SO: 6, GO: 12, FO: 7, BB: 2, SH: 2 } },
    { name: "中村", counts: { "1B": 6, "2B": 1, SO: 10, GO: 9, FO: 7, BB: 3 } },
    { name: "小林", counts: { "1B": 5, SO: 13, GO: 8, FO: 4, DP: 1, BB: 2, SH: 3 } },
  ];

  // 誰も触れていない間に、自動で入れて見せる打席
  const SCRIPT: { result: Result; direction?: Direction }[] = [
    { result: "1B", direction: "LC" },
    { result: "BB" },
    { result: "2B", direction: "RC" },
    { result: "SF", direction: "CF" },
    { result: "GO", direction: "SS" },
    { result: "SO" },
    { result: "HR", direction: "LF" },
    { result: "SH", direction: "P" },
  ];

  const STATS = [
    { key: "avg", label: "打率" },
    { key: "obp", label: "出塁率" },
    { key: "slg", label: "長打率" },
    { key: "ops", label: "OPS" },
  ] as const;

  type Rates = ReturnType<typeof rates>;
  type Record = { order: number; text: string; before: Rates; after: Rates };
</script>

<script lang="ts">
  import DemoFrame from "./DemoFrame.svelte";
  import { fade, move, play } from "./motion.svelte";
  import { SMALL, cn } from "./shared";

  // 画面に見えているか（DemoFrame が決める）
  let active = $state(false);

  let lineup = $state(LINEUP.map((batter) => ({ ...batter, counts: { ...batter.counts } })));
  let order = $state(1);
  let inning = $state(3);
  let outs = $state(1);
  let picked = $state<Result | null>(null);
  let direction = $state<Direction | null>(null);
  let last = $state<Record | null>(null);
  let added = $state(0);
  // 誰も触れていない間は、自動で打席を入れて見せる
  let auto = $state(true);

  const batter = $derived(lineup[order]);
  const fieldOpen = $derived(picked !== null && hasBattedBall(picked));
  const shown = $derived(last ?? { order, text: "", before: rates(batter.counts), after: rates(batter.counts) });

  const pick = (result: Result) => {
    picked = result;
    if (!hasBattedBall(result)) direction = null;
  };

  const add = () => {
    if (picked === null) return;
    const before = rates(batter.counts);
    lineup[order].counts[picked] = (batter.counts[picked] ?? 0) + 1;
    const after = rates(lineup[order].counts);
    last = { order, text: `${direction ? `${directionName(direction)} ` : ""}${labelOf(picked)}`, before, after };
    added += 1;
    outs += outsOf(picked);
    if (outs >= 3) {
      outs = 0;
      inning = inning >= 9 ? 1 : inning + 1;
    }
    order = (order + 1) % lineup.length;
    picked = null;
    direction = null;
  };

  // 結果を選ぶ → 向きを選ぶ → 追加する、の順に進める
  $effect(() => {
    if (!active || !auto) return;
    const step = SCRIPT[added % SCRIPT.length];
    const run =
      picked === null
        ? { wait: added === 0 ? 700 : 2100, act: () => pick(step.result) }
        : step.direction && direction === null
          ? { wait: 550, act: () => (direction = step.direction ?? null) }
          : { wait: 750, act: add };
    const timer = window.setTimeout(run.act, run.wait);
    return () => window.clearTimeout(timer);
  });

  const byHand = (act: () => void) => () => {
    auto = false;
    act();
  };
</script>

{#snippet control()}
  <p class={cn(SMALL, "flex items-center gap-3 text-sub")}>
    <span class="tabular-nums">{inning}回</span>
    <span class="flex items-center gap-1.5">
      {#each [0, 1] as i (i)}
        <span aria-hidden="true" class={cn("h-2 w-2 rounded-full border border-accent transition-colors duration-300", outs > i && "bg-accent")}></span>
      {/each}
      <span>{outs}アウト</span>
    </span>
  </p>
{/snippet}

{#snippet footer()}
  <div class="mb-[clamp(0.6rem,2cqh,1rem)] border-t border-ink/75 pt-[clamp(0.5rem,1.6cqh,0.9rem)]">
    <p class={cn(SMALL, "flex items-baseline gap-x-3")}>
      <span class="font-medium">{shown.order + 1}番 {lineup[shown.order].name}</span>
      <span class="text-accent">{shown.text}</span>
      <span class="ml-auto text-sub">{shown.after.atBats} 打数 {shown.after.hits} 安打</span>
    </p>
    <dl class="mt-[clamp(0.3rem,1cqh,0.6rem)] grid grid-cols-4 gap-x-3">
      {#each STATS as stat (stat.key)}
        {@const before = formatRate(shown.before[stat.key])}
        {@const after = formatRate(shown.after[stat.key])}
        <div>
          <dt class="text-[clamp(10.5px,1.05cqw,13px)] text-sub">{stat.label}</dt>
          <dd class="tabular-nums leading-tight">
            {#key added}<span
                class={cn(
                  "inline-block text-[clamp(1.05rem,3.6cqw,2rem)] font-medium tracking-[-0.01em]",
                  before !== after && "text-accent",
                )}
                use:play={(el) => {
                  if (before === after) return;
                  fade(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 0.4 });
                  move(el, [{ transform: "translateY(6px)" }, { transform: "translateY(0px)" }], { duration: 0.4 });
                }}>{after}</span
              >{/key}
            <span class="block text-[clamp(10px,1cqw,12.5px)] text-sub">{last ? `前 ${before}` : " "}</span>
          </dd>
        </div>
      {/each}
    </dl>
  </div>
{/snippet}

<DemoFrame title="ScoreScreen AI" bind:active {control} {footer} hint="結果を選んで、打席を追加">
  <div
    class="grid min-h-0 flex-1 content-center items-center gap-x-[5cqw] gap-y-[1.6cqh] py-[1.6cqh] [@container(min-width:560px)]:grid-cols-[1.15fr_1fr]"
  >
    <div class="min-w-0">
      <p class="text-[clamp(0.95rem,2.4cqw,1.4rem)] font-semibold leading-tight">
        <span class="tabular-nums">{order + 1}番</span> {batter.name}
      </p>
      <div class="mt-[clamp(0.4rem,1.6cqh,1rem)] grid gap-[clamp(0.3rem,1cqh,0.6rem)]">
        {#each RESULTS as group (group.label)}
          <div class="flex items-center gap-[clamp(3px,0.7cqw,6px)]" role="group" aria-label={group.label}>
            <span class="w-[3.4em] shrink-0 text-[clamp(10px,1.05cqw,13px)] text-sub">{group.label}</span>
            {#each group.items as item (item.id)}
              <button
                type="button"
                aria-pressed={picked === item.id}
                onclick={byHand(() => pick(item.id))}
                class={cn(
                  "min-w-0 flex-1 whitespace-nowrap border py-[clamp(0.45rem,1.5cqh,0.7rem)] text-[clamp(10.5px,1.2cqw,14.5px)] leading-none transition-colors duration-200",
                  picked === item.id ? "border-accent bg-accent text-white" : "border-ink/20 hover:border-ink/60",
                )}>{item.label}</button
              >
            {/each}
          </div>
        {/each}
      </div>
      <button
        type="button"
        disabled={picked === null}
        onclick={byHand(add)}
        class="mt-[clamp(0.5rem,1.8cqh,1.1rem)] w-full bg-ink py-[clamp(0.6rem,1.8cqh,0.9rem)] text-[clamp(12px,1.35cqw,16px)] font-medium leading-none text-white transition-opacity duration-200 disabled:opacity-25"
        >打席を追加</button
      >
    </div>

    <!-- 打球の向き。打球が飛ばない結果（三振・四球・死球）のときは薄くして押せなくする -->
    <div
      class={cn(
        "relative mx-auto aspect-[300/290] w-[min(62cqw,31cqh)] transition-opacity duration-300 [@container(min-width:560px)]:w-[min(100%,58cqh)]",
        !fieldOpen && "opacity-40",
      )}
      role="group"
      aria-label="打球の向き（任意）"
    >
      <svg viewBox={`0 0 ${FIELD.width} ${FIELD.height}`} class="absolute inset-0 h-full w-full" aria-hidden="true">
        <path d={OUTFIELD_PATH} fill="rgb(25 23 20 / 0.03)" stroke="rgb(25 23 20 / 0.28)" />
        <path d={INFIELD_PATH} fill="none" stroke="rgb(25 23 20 / 0.28)" />
      </svg>
      {#each DIRECTIONS as spot (spot.id)}
        <button
          type="button"
          disabled={!fieldOpen}
          aria-pressed={direction === spot.id}
          aria-label={spot.name}
          onclick={byHand(() => (direction = direction === spot.id ? null : spot.id))}
          class={cn(
            "absolute grid aspect-square w-[13.5%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border text-[clamp(9px,1.25cqw,13px)] leading-none transition-colors duration-200",
            direction === spot.id ? "border-accent bg-accent text-white" : "border-ink/30 bg-[var(--sheet)] enabled:hover:border-ink/80",
          )}
          style:left={`${(spot.x / FIELD.width) * 100}%`}
          style:top={`${(spot.y / FIELD.height) * 100}%`}>{spot.short}</button
        >
      {/each}
    </div>
  </div>
</DemoFrame>
