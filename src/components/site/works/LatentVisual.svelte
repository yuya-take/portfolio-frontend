<script lang="ts" module>
  /**
   * Latent：アイデアは温度を持ち、触れないと冷めて色が薄れる。開いて書き足すと少し温まる。
   * 冷める速さ、上がる温度、色はアプリと同じ（models/latent.ts）。時間だけ、1 秒を 1 日に縮めている。
   */

  type Idea = {
    id: number;
    text: string;
    /** 最後に触れたときの温度と、それからの日数 */
    base: number;
    age: number;
    /** 冷めきったところから、もう一度触れた回数 */
    revived: number;
  };

  const IDEAS = [
    { text: "雨の日だけ開く本屋", age: 0 },
    { text: "駅ごとの発車メロディを集める", age: 4 },
    { text: "祖母の味噌汁を聞き書きする", age: 9 },
    { text: "忘れることを、設計に組み込む", age: 16 },
    { text: "温度のあるメモ帳", age: 34 },
  ];
  // 誰も触れていない間に、自動で書き足す思いつき
  const MORE = ["切手の絵柄だけで旅程を組む", "夜の公園で、星の名前を当てる", "階段だけの写真集", ...IDEAS.map((idea) => idea.text)];
  const ROWS = IDEAS.length;
  const TICK = 200;
  // 触れたときのにじみが広がって消えるまで
  const BURST = { duration: 1.6, ease: [0.16, 1, 0.3, 1] as const };
</script>

<script lang="ts">
  import { flip } from "svelte/animate";
  import DemoFrame from "./DemoFrame.svelte";
  import Segmented from "./Segmented.svelte";
  import {
    GAIN,
    REIGNITE,
    SPEEDS,
    SURFACE_MAX,
    SURFACE_MIN,
    type Speed,
    ageLabel,
    bloom,
    coolingDays,
    dot,
    heatAfter,
    ink,
  } from "./models/latent";
  import { fade, move, play, reducedMotion, slideFade } from "./motion.svelte";
  import { SMALL, cn } from "./shared";

  // 画面に見えているか（DemoFrame が決める）
  let active = $state(false);

  let nextId = IDEAS.length;
  let ideas = $state<Idea[]>(IDEAS.map((idea, id) => ({ id, text: idea.text, base: GAIN.create, age: idea.age, revived: 0 })));
  let speed = $state<Speed>("ふつう");
  let draft = $state("");
  // 広がっている途中のにじみ。消え終わったものから外す
  let bursts = $state<{ id: number; key: number }[]>([]);
  let burstKey = 0;
  let surfaced = $state<number | null>(null);
  // 誰も触れていない間は、自動で書き足して見せる
  let auto = $state(true);
  let written = 0;

  const tau = $derived(coolingDays(speed));
  const heatOf = (idea: Idea) => heatAfter(idea.base, idea.age, tau);
  // アプリの一覧の既定と同じ、濃い順
  const sorted = $derived([...ideas].sort((a, b) => heatOf(b) - heatOf(a)));

  const flash = (id: number) => {
    bursts = [...bursts, { id, key: ++burstKey }];
  };

  /** 開いて書き足す。開いたぶんと書き足したぶんだけ温まり、そこからまた冷めていく */
  const touch = (idea: Idea) => {
    const heat = heatOf(idea);
    idea.base = Math.min(100, heat + GAIN.open + GAIN.edit);
    idea.age = 0;
    if (heat <= REIGNITE) idea.revived = Math.min(idea.revived + 1, 3);
    if (surfaced === idea.id) surfaced = null;
    flash(idea.id);
  };

  /** 新しく書く。行は増やさず、いちばん冷めたものと入れ替える */
  const write = (text: string) => {
    const coldest = sorted[sorted.length - 1].id;
    if (surfaced === coldest) surfaced = null;
    const idea: Idea = { id: nextId++, text, base: GAIN.create, age: 0, revived: 0 };
    ideas = [idea, ...ideas.filter((item) => item.id !== coldest)].slice(0, ROWS);
    flash(idea.id);
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    auto = false;
    draft = "";
    write(text);
  };

  // 1 秒を 1 日として進める
  $effect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      for (const idea of ideas) idea.age += TICK / 1000;
    }, TICK);
    return () => window.clearInterval(timer);
  });

  // 冷めかけた（温度 15〜35 の）ものから 1 件を選んで見せる。範囲から外れたら選び直す
  $effect(() => {
    if (!active) return;
    const inRange = (idea: Idea) => heatOf(idea) >= SURFACE_MIN && heatOf(idea) <= SURFACE_MAX;
    const current = ideas.find((idea) => idea.id === surfaced);
    if (current && inRange(current)) return;
    surfaced = sorted.find(inRange)?.id ?? null;
  });

  // 触れずに見ている人には、書き足すところを自動で見せる
  $effect(() => {
    if (!active || !auto) return;
    const timer = window.setInterval(() => {
      const target = ideas.find((idea) => idea.id === surfaced);
      if (written % 2 === 0 && target) touch(target);
      else write(MORE[Math.floor(written / 2) % MORE.length]);
      written += 1;
    }, 4200);
    return () => window.clearInterval(timer);
  });
</script>

{#snippet control()}
  <Segmented label="冷め方" options={SPEEDS.map((item) => item.label)} value={speed} onChange={(value) => (speed = value)} />
{/snippet}

{#snippet footer()}
  <form class="mb-[clamp(0.6rem,2.2cqh,1.1rem)] flex items-stretch gap-2" onsubmit={submit}>
    <label class="sr-only" for="latent-draft">思いついたことを書く</label>
    <!-- 16px より小さいと、iPhone で入力欄を選んだときに画面が拡大される -->
    <input
      id="latent-draft"
      type="text"
      maxlength="24"
      autocomplete="off"
      placeholder="思いついたことを書く"
      bind:value={draft}
      class="min-w-0 flex-1 border-0 border-b border-ink/40 bg-transparent px-0 py-2 font-mincho text-[max(16px,1.9cqw)] text-ink placeholder:text-ink/40 focus:border-accent focus:outline-none"
    />
    <button
      type="submit"
      class="shrink-0 border border-ink/40 px-4 text-[clamp(12px,1.35cqw,15px)] leading-none transition-colors duration-300 hover:bg-ink hover:text-white"
      >残す</button
    >
  </form>
{/snippet}

<DemoFrame title="Latent" bind:active {control} {footer} hint="1 秒が 1 日。押すと少し濃くなります">
  <ul>
    {#each sorted as idea (idea.id)}
      {@const heat = heatOf(idea)}
      <li class="relative" animate:flip={{ duration: reducedMotion() ? 0 : 500 }}>
        <button
          type="button"
          class="group relative flex w-full items-center gap-[clamp(0.6rem,1.6cqw,1rem)] py-[clamp(0.5rem,2cqh,1.05rem)] text-left"
          onclick={() => {
            auto = false;
            touch(idea);
          }}
          aria-label={`${idea.text}（${ageLabel(idea.age)}）を開いて書き足す`}
        >
          <!-- 文字の下のにじみ。温かいうちは暖色、冷めると薄い青 -->
          <span
            aria-hidden="true"
            class="pointer-events-none absolute -left-[3%] top-1/2 h-[118%] w-[72%] -translate-y-1/2"
            style:background={`radial-gradient(closest-side, ${bloom(heat)}, transparent)`}
          ></span>
          {#each bursts.filter((burst) => burst.id === idea.id) as burst (burst.key)}
            <span
              aria-hidden="true"
              class="pointer-events-none absolute left-[2%] top-1/2 h-[240%] w-[62%] -translate-y-1/2"
              style="background: radial-gradient(closest-side, oklch(0.84 0.1 62 / 0.85), transparent)"
              use:play={(el) => {
                const done = fade(el, [{ opacity: 0.9 }, { opacity: 0 }], BURST);
                move(el, [{ transform: "scale(0.2)" }, { transform: "scale(1.3)" }], BURST);
                done.onfinish = () => {
                  bursts = bursts.filter((item) => item.key !== burst.key);
                };
              }}
            ></span>
          {/each}

          <span aria-hidden="true" class="relative h-[7px] w-[7px] shrink-0 rounded-full" style:background={dot(heat)}></span>
          <span
            class="relative min-w-0 flex-1 truncate font-mincho text-[clamp(1rem,3cqw,1.9rem)] font-medium leading-snug tracking-[0.04em]"
            style:color={ink(heat)}>{idea.text}</span
          >
          <span class={cn(SMALL, "relative flex shrink-0 items-center gap-2 text-sub")}>
            {#if surfaced === idea.id}
              <span
                class="border border-accent/50 px-2 py-1 text-[clamp(10px,0.95cqw,12.5px)] leading-none text-accent"
                in:slideFade
                out:slideFade>今日の 1 件</span
              >
            {/if}
            {#if idea.revived > 0}
              <!-- アプリと同じく、もう一度触れた回数を点の数で示す -->
              <span class="flex gap-1" aria-label={`冷めてから ${idea.revived} 回触れた`}>
                {#each { length: idea.revived }, i (i)}<span class="h-1 w-1 rounded-full bg-accent"></span>{/each}
              </span>
            {/if}
            <span class="tabular-nums w-[4.2em] text-right">{ageLabel(idea.age)}</span>
          </span>
        </button>
        <span aria-hidden="true" class="block h-px bg-ink/10"></span>
      </li>
    {/each}
  </ul>
</DemoFrame>
