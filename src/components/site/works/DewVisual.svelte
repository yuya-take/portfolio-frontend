<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import DemoFrame from "./DemoFrame.svelte";
  import Segmented from "./Segmented.svelte";
  import { ANCHORS, type Ignored, type Observation, type Soil, learn, scheduledInterval } from "./models/dew";
  import { EASE, Spring, fade, move, play } from "./motion.svelte";
  import { type Rgb, SMALL, cn, mixRgb } from "./shared";

  /**
   * Dew：水やりの間隔を設定させない。「水をあげた」の 1 タップと、
   * 任意の土の回答から株ごとの間隔を学習し、季節で伸び縮みさせる。
   * 間隔の決め方はアプリと同じ計算（models/dew.ts）。
   */

  const GREEN: Rgb = [61, 90, 69];
  const DRY: Rgb = [176, 150, 84];

  // 季節の係数。アプリは年 4 点のあいだを折れ線でつなぐ。ここでは、その 4 点を選ぶ
  const [WINTER, SPRING, SUMMER, AUTUMN] = ANCHORS;
  const SEASONS = { 春: SPRING.f, 夏: SUMMER.f, 秋: AUTUMN.f, 冬: WINTER.f };
  type Season = keyof typeof SEASONS;
  const SEASON_NAMES = Object.keys(SEASONS) as Season[];

  const ANSWERS: { soil: Soil; label: string }[] = [
    { soil: "dry", label: "カラカラだった" },
    { soil: "ok", label: "ちょうど乾いてた" },
    { soil: "wet", label: "まだ湿ってた" },
  ];
  // 学習に使わなかった理由
  const IGNORED: Record<Ignored, string> = {
    "on-schedule": "予定どおりだったので、間隔はそのままです。",
    "late-anyway": "予定をだいぶ過ぎていたので、乾いていて当然です。間隔は変えません。",
    "early-anyway": "予定よりだいぶ早いので、湿っていて当然です。間隔は変えません。",
  };
  // 誰も触れていない間に、自動で答える順（ANSWERS の番号）
  const SCRIPT = [0, 1, 2, 1];

  const DAYS_PER_SECOND = 0.55;
  const TICK = 100;

  const LEAVES = [
    { y: 128, side: 1, rest: -18, size: 0.9 },
    { y: 122, side: -1, rest: -22, size: 0.95 },
    { y: 98, side: 1, rest: -30, size: 1.05 },
    { y: 92, side: -1, rest: -34, size: 1 },
    { y: 68, side: 1, rest: -44, size: 0.85 },
    { y: 64, side: -1, rest: -48, size: 0.8 },
  ];

  const RING = 2 * Math.PI * 96;
  // 下の段（土の質問と、水やりのボタン）を入れ替えるときの動き
  const SWAP = { duration: 0.35 };

  // 画面に見えているか（DemoFrame が決める）
  let active = $state(false);

  let base = $state(4);
  // これまでに学習した回数。最初の 3 回は大きく動かす
  let count = $state(0);
  let season = $state<Season>("春");
  let elapsed = $state(1.6);
  let history = $state([3, 4, 4]);
  let asking = $state(false);
  let note = $state<string | null>(null);
  let splash = $state(0);
  // 水をあげたときの観測。土の様子を答えたら、これで学習する
  let observed: Observation = { elapsed: 0, scheduled: 0, daysLate: 0 };
  // 誰も触れていない間は、自動で水やりを繰り返して見せる
  let auto = $state(true);

  const interval = $derived(scheduledInterval(base, SEASONS[season]));
  const dryness = $derived(elapsed / interval);
  const remaining = $derived(Math.ceil(interval - elapsed - 0.001));
  const due = $derived(remaining <= 0);
  // 水やりの日が来たら、差し色から琥珀色に変えて知らせる
  const accent = $derived(due ? "rgb(176 106 20)" : "rgb(var(--accent))");

  // 葉のしおれ具合は、バネ（強さ 60・減衰 9）で追いかける。開いたときは、いまの乾き具合から始める
  const droopOf = (value: number) => Math.min(value, 1.2) * 34;
  const droop = new Spring(
    untrack(() => droopOf(dryness)),
    { stiffness: 60, damping: 9 },
  );
  $effect(() => {
    droop.target = droopOf(dryness);
  });
  onDestroy(() => droop.stop());
  const leaf = $derived(mixRgb(GREEN, DRY, Math.max(0, dryness - 0.55) * 1.4));

  $effect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      elapsed = Math.min(elapsed + (DAYS_PER_SECOND * TICK) / 1000, 12);
    }, TICK);
    return () => window.clearInterval(timer);
  });

  const water = () => {
    observed = { elapsed, scheduled: interval, daysLate: Math.round(elapsed) - Math.round(interval) };
    const days = Math.max(1, Math.round(elapsed));
    history = [...history.slice(-2), days];
    elapsed = 0;
    splash += 1;
    asking = true;
    note = null;
  };

  const answer = (index: number) => {
    const result = learn(base, count, ANSWERS[index].soil, observed, SEASONS[season]);
    if ("ignored" in result) {
      note = IGNORED[result.ignored];
    } else {
      note = `間隔を ${base.toFixed(1)} 日から ${result.base.toFixed(1)} 日に${result.base < base ? "縮めました" : "延ばしました"}。`;
      ({ base, count } = result);
    }
    asking = false;
  };

  $effect(() => {
    if (!active || !auto) return;
    if (asking) {
      const timer = window.setTimeout(() => answer(SCRIPT[(splash - 1) % SCRIPT.length]), 2200);
      return () => window.clearTimeout(timer);
    }
    if (dryness >= 1.12) water();
  });

  /*
   * 下の段の入れ替え。いま出ている段が消え終わってから、次の段を出す（framer-motion の mode="wait" と同じ）。
   * 最初に開いたときは動かさない
   */
  let panel = $state<"ask" | "water">("water");
  let panelEl = $state<HTMLElement>();
  let panelKey = $state(0);
  let swapping = false;
  $effect(() => {
    const next = asking ? "ask" : "water";
    if (next === panel || swapping || !panelEl) return;
    swapping = true;
    const outgoing = panelEl;
    const out = fade(outgoing, [{ opacity: 1 }, { opacity: 0 }], SWAP);
    move(outgoing, [{ transform: "translateY(0px)" }, { transform: "translateY(-10px)" }], SWAP);
    out.finished
      .catch(() => {})
      .then(() => {
        panel = asking ? "ask" : "water";
        panelKey += 1;
        swapping = false;
      });
  });
  const enterPanel = (el: Element) => {
    if (panelKey === 0) return;
    fade(el, [{ opacity: 0 }, { opacity: 1 }], SWAP);
    move(el, [{ transform: "translateY(10px)" }, { transform: "translateY(0px)" }], SWAP);
  };
</script>

{#snippet control()}
  <Segmented
    label="季節"
    options={SEASON_NAMES}
    value={season}
    onChange={(value) => {
      auto = false;
      season = value;
    }}
  />
{/snippet}

{#snippet footer()}
  <div class="relative mb-4 flex min-h-[78px] items-end [@container(min-width:520px)]:min-h-[48px]">
    {#key panelKey}
      {#if panel === "ask"}
        <div class="flex w-full flex-wrap items-center gap-1.5" bind:this={panelEl} use:play={enterPanel}>
          <span class={cn(SMALL, "mr-1 w-full text-sub [@container(min-width:520px)]:w-auto")}>土はどうでしたか？（任意）</span>
          {#each ANSWERS as choice, i (choice.label)}
            <button
              type="button"
              onclick={() => {
                auto = false;
                answer(i);
              }}
              class="border border-accent/40 px-3 py-2 text-[clamp(11.5px,1.2cqw,15.5px)] leading-none text-accent transition-colors duration-300 hover:bg-accent hover:text-white"
              >{choice.label}</button
            >
          {/each}
        </div>
      {:else}
        <div class="flex w-full items-center gap-4" bind:this={panelEl} use:play={enterPanel}>
          <button
            type="button"
            onclick={() => {
              auto = false;
              water();
            }}
            class="relative flex shrink-0 items-center gap-2.5 bg-accent py-3.5 pl-4 pr-5 text-[clamp(13px,1.35cqw,16.5px)] font-medium leading-none text-white transition-transform duration-300 active:scale-95"
          >
            {#if due}
              <span class="absolute inset-0 animate-ping bg-accent/35 [animation-duration:1.8s]"></span>
            {/if}
            <svg viewBox="0 0 16 16" class="relative h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
              <path d="M8 1 C 5 5.5, 3.5 7.5, 3.5 10 a4.5 4.5 0 0 0 9 0 C 12.5 7.5, 11 5.5, 8 1 Z" />
            </svg>
            <span class="relative">水をあげた</span>
          </button>
          <p class="text-[clamp(11.5px,1.2cqw,15.5px)] leading-relaxed text-sub">
            {note ?? "間隔を決める欄はありません。記録するだけで、株ごとに学習します。"}
          </p>
        </div>
      {/if}
    {/key}
  </div>
{/snippet}

<DemoFrame title="Dew" bind:active {control} {footer} hint="水をあげて、季節を変えてみてください">
  <!-- 狭いときは「鉢・残り日数／内訳」の 2 段、広いときは鉢の右に残り日数と内訳を積む -->
  <div
    class="grid min-h-0 flex-1 grid-cols-[auto_1fr] content-center items-center gap-x-[5cqw] gap-y-[3cqh] py-[2cqh] [grid-template-areas:'plant_count''detail_detail'] [@container(min-width:520px)]:[grid-template-areas:'plant_count''plant_detail'] [@container(min-width:520px)]:[grid-template-rows:1fr_1fr]"
  >
    <div class="relative aspect-square w-[min(38cqw,34cqh)] [grid-area:plant] [@container(min-width:520px)]:w-[min(44cqw,56cqh)]">
      <!-- 土が乾いていく進み具合 -->
      <svg viewBox="0 0 200 200" class="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="100" cy="100" r="96" fill="none" stroke="rgb(25 23 20 / 0.1)" stroke-width="2" />
        <circle
          cx="100"
          cy="100"
          r="96"
          fill="none"
          stroke={accent}
          stroke-width="3"
          stroke-linecap="round"
          stroke-dasharray={RING}
          stroke-dashoffset={RING * (1 - Math.min(dryness, 1))}
          style="transition: stroke-dashoffset 0.4s linear, stroke 0.6s"
        />
      </svg>
      <div class="absolute inset-[13%]">
        <svg viewBox="0 0 200 220" class="h-full w-full overflow-visible" aria-hidden="true">
          <path d="M100 142 C 98 110, 103 80, 100 48" fill="none" stroke={leaf} stroke-width="3" stroke-linecap="round" />
          {#each LEAVES as item (item.y)}
            <g transform={`translate(100 ${item.y}) scale(${item.side * item.size} ${item.size})`}>
              <path
                d="M0 0 C 12 -15, 36 -15, 48 0 C 36 13, 12 13, 0 0 Z"
                fill={leaf}
                style="transform-box: fill-box; transform-origin: 0% 50%"
                style:transform={`rotate(${item.rest + droop.current}deg)`}
              />
            </g>
          {/each}
          <path
            d="M100 50 C 90 36, 92 22, 100 12 C 108 22, 110 36, 100 50 Z"
            fill={leaf}
            style="transform-box: fill-box; transform-origin: 50% 100%"
            style:transform={`rotate(${droop.current * 0.5}deg)`}
          />

          <!-- 鉢 -->
          <path
            d="M58 142 h84 a3 3 0 0 1 3 3 v8 a3 3 0 0 1 -3 3 h-84 a3 3 0 0 1 -3 -3 v-8 a3 3 0 0 1 3 -3 Z"
            fill="#C97B55"
          />
          <path d="M62 156 h76 l-8 46 a7 7 0 0 1 -7 6 h-46 a7 7 0 0 1 -7 -6 Z" fill="#B96B47" />
          <ellipse cx="100" cy="143" rx="38" ry="3.5" fill={mixRgb([74, 56, 44], [148, 124, 100], dryness)} />

          <!-- 水をあげた瞬間のしずく -->
          {#if splash > 0}
            {#key splash}
              <g>
                <path
                  d="M100 0 C 94 9, 92 13, 92 17 a8 8 0 0 0 16 0 C 108 13, 106 9, 100 0 Z"
                  fill="#7FB2C9"
                  style="transform-box: fill-box; transform-origin: 50% 50%"
                  use:play={(el) => {
                    fade(
                      el,
                      [
                        { opacity: 0, offset: 0 },
                        { opacity: 1, offset: 0.15 },
                        { opacity: 1, offset: 0.85 },
                        { opacity: 0, offset: 1 },
                      ],
                      { duration: 0.75, ease: EASE.in },
                    );
                    move(el, [{ transform: "translateY(-30px)" }, { transform: "translateY(108px)" }], {
                      duration: 0.75,
                      ease: EASE.in,
                    });
                  }}
                />
                <ellipse
                  cx="100"
                  cy="143"
                  rx="38"
                  ry="3.5"
                  fill="none"
                  stroke="#7FB2C9"
                  stroke-width="1.5"
                  style="transform-box: fill-box; transform-origin: 50% 50%"
                  use:play={(el) => {
                    fade(el, [{ opacity: 0 }, { opacity: 0.9 }, { opacity: 0 }], {
                      duration: 1.1,
                      delay: 0.7,
                      ease: EASE.out,
                    });
                    move(el, [{ transform: "scale(0.2)" }, { transform: "scale(1.5)" }], {
                      duration: 1.1,
                      delay: 0.7,
                      ease: EASE.out,
                    });
                  }}
                />
              </g>
            {/key}
          {/if}
        </svg>
      </div>
    </div>

    <div class="min-w-0 [grid-area:count] [@container(min-width:520px)]:self-end">
      <p class={cn(SMALL, "text-sub")}>バジル ・ 次の水やりまで</p>
      <p class="mt-2 flex h-[clamp(3.2rem,15cqw,9rem)] items-baseline gap-2 leading-none" style:color={accent}>
        {#if due}
          <span class="self-center text-[clamp(1.9rem,8cqw,4.6rem)] font-medium">きょう</span>
        {:else}
          <span class="text-[clamp(0.85rem,2.6cqw,1.5rem)] font-medium">あと</span>
          <span class="tabular-nums text-[clamp(3.2rem,15cqw,9rem)] font-extralight tracking-[-0.04em]">{remaining}</span>
          <span class="text-[clamp(0.85rem,2.6cqw,1.5rem)] font-medium">日</span>
        {/if}
      </p>
    </div>

    <dl
      class="min-w-0 space-y-2 border-t border-ink/15 pt-3 text-[clamp(11.5px,1.2cqw,15.5px)] [grid-area:detail] [@container(min-width:520px)]:self-start"
    >
      <div class="flex items-baseline justify-between gap-3">
        <dt class="text-sub">学習した間隔</dt>
        <dd class="tabular-nums whitespace-nowrap font-medium">
          {#key base}<span
              class="inline-block"
              use:play={(el) => {
                fade(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 0.5 });
                move(el, [{ transform: "translateY(8px)" }, { transform: "translateY(0px)" }], { duration: 0.5 });
              }}>{base.toFixed(1)}</span
            >{/key}{" "}日
        </dd>
      </div>
      <div class="flex items-baseline justify-between gap-3">
        <dt class="text-sub">季節の補正（{season}）</dt>
        <dd class="tabular-nums whitespace-nowrap font-medium">× {SEASONS[season].toFixed(2)}</dd>
      </div>
      <div class="flex items-baseline justify-between gap-3">
        <dt class="text-sub">これまでの間隔</dt>
        <dd class="tabular-nums flex items-center gap-1.5 whitespace-nowrap font-medium">
          <!-- 並びがそのまま履歴の順 -->
          {#each history as days, i (i)}
            <span class="flex items-center gap-1.5">
              {#if i > 0}<span class="h-px w-2 bg-ink/25"></span>{/if}
              {days}日
            </span>
          {/each}
        </dd>
      </div>
    </dl>
  </div>
</DemoFrame>
