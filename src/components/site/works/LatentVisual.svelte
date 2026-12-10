<script lang="ts">
  import DemoFrame from "./DemoFrame.svelte";
  import Segmented from "./Segmented.svelte";
  import { fade, move, play, slideFade } from "./motion.svelte";
  import { type Rgb, SMALL, cn, mixRgb } from "./shared";

  /**
   * Latent：アイデアは温度を持ち、放っておくと指数関数的に冷めて色が薄れる。
   * 触れると「再燃」して、にじみが広がり色が戻る。
   */

  const WARM: Rgb = [178, 78, 22];
  const COLD: Rgb = [146, 157, 170];

  const IDEAS = [
    { text: "雨の日だけ開く本屋", age: 0 },
    { text: "忘れることを、設計に組み込む", age: 4 },
    { text: "駅ごとの発車メロディを集める", age: 13 },
    { text: "祖母の味噌汁を聞き書きする", age: 30 },
    { text: "温度のあるメモ帳", age: 75 },
  ];

  // 冷める速さ。実際のアプリと同じ 3 段階（時定数は日数）
  const SPEEDS = { ゆっくり: 70, ふつう: 26, はやい: 9 } as const;
  type Speed = keyof typeof SPEEDS;
  const SPEED_NAMES = Object.keys(SPEEDS) as Speed[];

  const DAYS_PER_SECOND = 2.2;
  const TICK = 200;
  // 再燃のにじみが広がって消えるまで
  const BURST = { duration: 1.6, ease: [0.16, 1, 0.3, 1] as const };

  const ageLabel = (days: number) => {
    if (days < 1) return "たった今";
    if (days < 7) return `${Math.floor(days)}日前`;
    if (days < 30) return `${Math.floor(days / 7)}週間前`;
    if (days < 365) return `${Math.floor(days / 30)}か月前`;
    return "1年以上前";
  };

  let { active }: { active: boolean } = $props();

  let ages = $state(IDEAS.map((idea) => idea.age));
  let speed = $state<Speed>("ふつう");
  // 広がっている途中のにじみ。消え終わったものから外す
  let bursts = $state<{ index: number; key: number }[]>([]);
  let surfaced = $state<number | null>(null);
  let burstKey = 0;

  const tau = $derived(SPEEDS[speed]);
  // 小数の桁を丸めておく（色や透明度の値が、描くたびに細かく揺れないようにする）
  const temps = $derived(ages.map((age) => Math.round(Math.exp(-age / tau) * 1000) / 1000));
  const hottest = $derived(Math.max(...temps));

  const ignite = (index: number) => {
    ages = ages.map((age, i) => (i === index ? 0 : age));
    bursts = [...bursts, { index, key: ++burstKey }];
    if (surfaced === index) surfaced = null;
  };

  // 時間を早送りで進める
  $effect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      ages = ages.map((age) => Math.min(age + (DAYS_PER_SECOND * TICK) / 1000, 400));
    }, TICK);
    return () => window.clearInterval(timer);
  });

  // すべてが冷めかけたら、いちばん古いアイデアを「浮上」させる
  $effect(() => {
    if (!active || surfaced !== null || hottest > 0.3) return;
    surfaced = ages.indexOf(Math.max(...ages));
  });

  // 浮上したまま触れられなければ、少し待ってから自分で再燃させて見せる
  $effect(() => {
    if (!active || surfaced === null) return;
    const index = surfaced;
    const timer = window.setTimeout(() => ignite(index), 2600);
    return () => window.clearTimeout(timer);
  });
</script>

{#snippet control()}
  <Segmented label="冷める速さ" options={SPEED_NAMES} value={speed} onChange={(value) => (speed = value)} />
{/snippet}

{#snippet footer()}
  <div class="mb-3 flex items-center gap-3 text-[clamp(10px,0.95cqw,12.5px)] text-sub">
    <span>温</span>
    <span
      aria-hidden="true"
      class="h-[3px] flex-1"
      style:background={`linear-gradient(to right, rgb(${WARM.join(" ")}), rgb(${COLD.join(" ")} / 0.35))`}
    ></span>
    <span>冷</span>
  </div>
{/snippet}

<DemoFrame title="Latent" {control} {footer} hint="なぞると、再燃します">
  <ul class="-my-1">
    {#each IDEAS as idea, i (idea.text)}
      {@const temp = temps[i]}
      <li class="relative">
        <button
          type="button"
          class="group relative flex w-full items-baseline justify-between gap-4 py-[clamp(0.5rem,2.1cqh,1.15rem)] text-left"
          onpointerenter={(event) => {
            if (event.pointerType === "mouse") ignite(i);
          }}
          onclick={() => ignite(i)}
          aria-label={`${idea.text}（${ageLabel(ages[i])}）を再燃させる`}
        >
          <!-- 温かいアイデアほど、紙の上に光がにじむ -->
          <span
            aria-hidden="true"
            class="pointer-events-none absolute -inset-x-[6%] inset-y-0 rounded-[50%] blur-2xl transition-opacity duration-700 ease-linear"
            style:background={`radial-gradient(closest-side, rgb(${WARM.join(" ")} / 0.42), transparent)`}
            style:opacity={Number((temp ** 1.6).toFixed(3))}
          ></span>
          {#each bursts.filter((burst) => burst.index === i) as burst (burst.key)}
            <span
              aria-hidden="true"
              class="pointer-events-none absolute left-[12%] top-1/2 h-[220%] w-[60%] -translate-y-1/2 rounded-[50%] blur-xl"
              style:background={`radial-gradient(closest-side, rgb(${WARM.join(" ")} / 0.6), transparent)`}
              use:play={(el) => {
                const done = fade(el, [{ opacity: 0.9 }, { opacity: 0 }], BURST);
                move(el, [{ transform: "scale(0.1)" }, { transform: "scale(1.5)" }], BURST);
                done.onfinish = () => {
                  bursts = bursts.filter((item) => item.key !== burst.key);
                };
              }}
            ></span>
          {/each}

          <span
            class="relative font-mincho text-[clamp(1.02rem,3.5cqw,2.5rem)] font-medium leading-snug tracking-[0.06em] transition-[color,opacity] duration-700 ease-linear"
            style:color={mixRgb(COLD, WARM, temp ** 0.75)}
            style:opacity={Number((0.3 + 0.7 * temp).toFixed(3))}>{idea.text}</span
          >
          <span class={cn(SMALL, "relative flex shrink-0 items-center gap-2 text-sub")}>
            {#if surfaced === i}
              <span
                class="border border-accent/50 px-2 py-1 text-[clamp(10px,0.95cqw,12.5px)] leading-none text-accent"
                in:slideFade
                out:slideFade>浮上</span
              >
            {/if}
            <span class="tabular-nums">{ageLabel(ages[i])}</span>
          </span>
        </button>
        <span aria-hidden="true" class="block h-px bg-ink/10"></span>
      </li>
    {/each}
  </ul>
</DemoFrame>
