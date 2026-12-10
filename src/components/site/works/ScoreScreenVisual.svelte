<script lang="ts">
  import DemoFrame from "./DemoFrame.svelte";
  import { EASE, bounce, fade, move, play } from "./motion.svelte";
  import { SMALL, cn } from "./shared";

  /**
   * ScoreScreen AI：試合を記録すると、スコアボードと打球の分布が埋まっていき、
   * 試合が終わると AI の分析が届く。
   */

  type Game = {
    away: number[];
    home: (number | null)[];
    hits: { away: number[]; home: number[] };
    errors: { away: number; home: number };
    report: string;
  };

  const GAMES: Game[] = [
    {
      away: [0, 1, 0, 0, 2, 0, 0, 1, 0],
      home: [2, 0, 0, 1, 0, 0, 3, 0, null],
      hits: { away: [1, 2, 0, 1, 2, 1, 0, 1, 1], home: [2, 1, 0, 2, 1, 0, 3, 1, 0] },
      errors: { away: 1, home: 0 },
      report:
        "7回の3得点は、すべて2アウトから。下位打線の出塁が流れを変えました。次戦は7番を2番に上げる打順を提案します。",
    },
    {
      away: [1, 0, 0, 3, 0, 0, 0, 0, 1],
      home: [0, 0, 2, 0, 0, 1, 0, 0, 0],
      hits: { away: [2, 0, 1, 3, 0, 1, 0, 1, 2], home: [0, 1, 2, 0, 1, 2, 0, 1, 0] },
      errors: { away: 0, home: 2 },
      report:
        "失点の6割が四球で出した走者から。先発の球数は4回に急増しています。継投の目安を80球に置くことを提案します。",
    },
  ];

  const HALF_INNINGS = 18;
  const STEP_MS = 430;
  const HOLD_MS = 7000;

  // グラウンドの座標系（viewBox 300×200）。ホームベースを中心に左右 45°
  const HOME = { x: 150, y: 188 };
  const FENCE = 165;
  const BASES = [
    [150, 188],
    [193.8, 144.2],
    [150, 100.4],
    [106.2, 144.2],
  ];

  const TEAMS = ["away", "home"] as const;
  const COLUMNS = ["runs", "hits", "errors"] as const;
  type Team = (typeof TEAMS)[number];
  type Dot = { x: number; y: number; team: Team; step: number };

  /** 試合ごとに同じ場所へ打球が落ちるよう、種つきの乱数で散らす */
  const sprayDots = (game: Game, seed: number): Dot[] => {
    let state = seed;
    const random = () => {
      state = (state * 1664525 + 1013904223) % 4294967296;
      return state / 4294967296;
    };
    const dots: Dot[] = [];
    for (let inning = 0; inning < 9; inning++) {
      for (const team of ["away", "home"] as const) {
        for (let i = 0; i < game.hits[team][inning]; i++) {
          const angle = (random() * 2 - 1) * 0.72;
          const reach = (0.4 + random() * 0.52) * FENCE;
          dots.push({
            x: HOME.x + Math.sin(angle) * reach,
            y: HOME.y - Math.cos(angle) * reach,
            team,
            step: inning * 2 + (team === "home" ? 1 : 0),
          });
        }
      }
    }
    return dots;
  };

  const sum = (values: (number | null)[]) => values.reduce<number>((total, value) => total + (value ?? 0), 0);

  // SVG の円や線を、自分の中心を軸に拡大する（framer-motion が SVG に付けていたものと同じ）
  const CENTER = "transform-box: fill-box; transform-origin: 50% 50%";
  const scale = (value: number) => ({ transform: `scale(${value})` });

  let { active }: { active: boolean } = $props();

  let gameIndex = $state(0);
  let step = $state(0);
  let extra = $state<{ x: number; y: number; key: number }[]>([]);

  const game = $derived(GAMES[gameIndex]);
  const dots = $derived(sprayDots(game, 7 + gameIndex * 31));
  const finished = $derived(step >= HALF_INNINGS);

  // 半イニングずつ試合を進める
  $effect(() => {
    if (!active || finished) return;
    const timer = window.setInterval(() => {
      step += 1;
    }, STEP_MS);
    return () => window.clearInterval(timer);
  });

  // レポートを読める時間だけ置いて、次の試合へ
  $effect(() => {
    if (!active || !finished) return;
    const timer = window.setTimeout(() => {
      gameIndex = (gameIndex + 1) % GAMES.length;
      step = 0;
      extra = [];
    }, HOLD_MS);
    return () => window.clearTimeout(timer);
  });

  const shown = (team: Team, inning: number) => step > inning * 2 + (team === "home" ? 1 : 0);
  const totals = (team: Team) => {
    const runs = sum(game[team].filter((_, inning) => shown(team, inning)));
    const hits = sum(game.hits[team].filter((_, inning) => shown(team, inning))) + (team === "home" ? extra.length : 0);
    return { runs, hits, errors: finished ? game.errors[team] : 0 };
  };

  const status = $derived(finished ? "試合終了" : `${Math.floor(step / 2) + 1}回${step % 2 === 0 ? "表" : "裏"}`);

  const hit = (event: PointerEvent & { currentTarget: SVGSVGElement }) => {
    const rect = event.currentTarget.getBoundingClientRect();
    // preserveAspectRatio（中央寄せ）で生じる余白を差し引いて、viewBox の座標に直す
    const ratio = Math.min(rect.width / 300, rect.height / 200);
    const x = (event.clientX - rect.left - (rect.width - 300 * ratio) / 2) / ratio;
    const y = (event.clientY - rect.top - (rect.height - 200 * ratio) / 2) / ratio;
    const dx = x - HOME.x;
    const dy = HOME.y - y;
    if (dy > 0 && Math.abs(dx) <= dy && Math.hypot(dx, dy) <= FENCE) {
      extra = [...extra.slice(-11), { x, y, key: Date.now() }];
    }
  };
</script>

{#snippet control()}
  <span class={cn(SMALL, "flex items-center gap-2 text-sub")}>
    <span class={cn("h-1.5 w-1.5 rounded-full", finished ? "bg-ink/30" : "animate-pulse bg-accent")}></span>
    {status}
  </span>
{/snippet}

{#snippet footer()}
  <div class="mb-4 border-t border-ink/15 pt-[clamp(0.6rem,2cqw,1rem)]">
    <p class={cn(SMALL, "mb-1.5 text-accent")}>AI レポート</p>
    <!-- 文章の長さぶんの高さを先に確保して、切り替えで上下に揺れないようにする -->
    <p class="relative text-[clamp(11.5px,2.1cqw,17px)] leading-[1.85]"><span class="invisible" aria-hidden="true">{game.report}</span><span
        class={cn("absolute inset-0 transition-opacity duration-700", finished ? "opacity-0" : "opacity-100")}
        aria-hidden={finished}><span class="text-sub">試合を記録しています。終了すると、ここに分析が届きます。</span></span><span
        class={cn("absolute inset-0 transition-opacity duration-700", finished ? "opacity-100" : "opacity-0")}
        aria-hidden={!finished}>{game.report}</span></p>
  </div>
{/snippet}

<DemoFrame title="ScoreScreen AI" {control} {footer} hint="グラウンドをクリックで、安打を記録">
  <!-- スコアボード -->
  <div class="tabular-nums mt-[2.5cqh] text-[clamp(10.5px,2.2cqw,20px)] leading-none" aria-hidden="true">
    <div class="grid grid-cols-[3.4em_repeat(9,minmax(0,1fr))_0.8em_repeat(3,minmax(0,1.25fr))] gap-y-[0.75em] text-center">
      <span></span>
      {#each { length: 9 }, inning}
        <span class="text-[0.8em] text-sub">{inning + 1}</span>
      {/each}
      <span></span>
      {#each ["R", "H", "E"] as label (label)}
        <span class="text-[0.8em] text-sub">{label}</span>
      {/each}

      {#each TEAMS as team (team)}
        {@const total = totals(team)}
        <span class="flex h-[1.9em] items-center text-[0.8em] text-sub">{team === "away" ? "AWAY" : "HOME"}</span>
        {#each game[team] as runs, inning}
          {@const current = !finished && step === inning * 2 + (team === "home" ? 1 : 0)}
          <span
            class={cn(
              "relative flex h-[1.9em] items-center justify-center",
              current && "bg-accent/10 ring-1 ring-inset ring-accent/60",
            )}
          >
            {#if shown(team, inning)}
              <span
                class={cn(runs ? "font-medium text-accent" : "text-ink/45")}
                use:play={(el) => {
                  fade(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 0.3 });
                  move(el, [{ transform: "translateY(-6px)" }, { transform: "translateY(0px)" }], { duration: 0.3 });
                }}>{runs ?? "x"}</span
              >
            {:else}
              <span class="text-ink/25">·</span>
            {/if}
          </span>
        {/each}
        <span></span>
        {#each COLUMNS as key (key)}
          <span
            class={cn("flex h-[1.9em] items-center justify-center font-medium", key === "runs" ? "text-accent" : "text-ink")}
            >{total[key]}</span
          >
        {/each}
      {/each}
    </div>
  </div>

  <div class="relative my-[1.5cqh] min-h-0 flex-1">
    <svg
      viewBox="0 0 300 200"
      class="h-full w-full cursor-crosshair overflow-visible"
      onpointerdown={hit}
      role="img"
      aria-label="打球の分布図"
    >
      <g fill="none" stroke="rgb(25 23 20 / 0.28)" stroke-width="1">
        <path d="M150 188 L33.3 71.3 A165 165 0 0 1 266.7 71.3 Z" fill="rgb(25 23 20 / 0.03)" />
        <path d="M82.8 120.8 A95 95 0 0 1 217.2 120.8" stroke-dasharray="2 4" />
        <path d="M150 188 L193.8 144.2 L150 100.4 L106.2 144.2 Z" />
      </g>
      {#each BASES as [x, y] (`${x}-${y}`)}
        <rect x={x - 3} y={y - 3} width="6" height="6" transform={`rotate(45 ${x} ${y})`} fill="rgb(25 23 20 / 0.75)" />
      {/each}

      <!-- 試合ごとに並びが決まっているので、並び順で数える -->
      {#each dots as dot, i (i)}
        {#if step > dot.step}
          <g>
            <!-- 打球の線は、ホームから伸ばしてから薄くする -->
            <line
              x1={HOME.x}
              y1={HOME.y}
              x2={dot.x}
              y2={dot.y}
              stroke={dot.team === "home" ? "rgb(var(--accent))" : "rgb(25 23 20)"}
              stroke-width="0.8"
              pathLength="1"
              stroke-dasharray="1 1"
              use:play={(el) => {
                fade(el, [{ strokeDashoffset: "1" }, { strokeDashoffset: "0" }], { duration: 0.45, ease: EASE.out });
                fade(el, [{ opacity: 0.9 }, { opacity: 0.14 }], { duration: 1.6, delay: 0.4 });
              }}
            />
            <circle
              cx={dot.x}
              cy={dot.y}
              r="3.2"
              fill={dot.team === "home" ? "rgb(var(--accent))" : "var(--sheet)"}
              stroke={dot.team === "home" ? "rgb(var(--accent))" : "rgb(25 23 20 / 0.75)"}
              stroke-width="1.2"
              style={CENTER}
              use:play={(el) => bounce(el, 0, 1, scale, { stiffness: 400, damping: 14, delay: 0.35 })}
            />
          </g>
        {/if}
      {/each}

      {#each extra as dot (dot.key)}
        <g>
          <circle
            cx={dot.x}
            cy={dot.y}
            r="4"
            fill="none"
            stroke="rgb(var(--accent))"
            stroke-width="1"
            style={CENTER}
            use:play={(el) => {
              fade(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 1.1, ease: EASE.out });
              move(el, [scale(0.5), scale(5)], { duration: 1.1, ease: EASE.out });
            }}
          />
          <circle
            cx={dot.x}
            cy={dot.y}
            r="3.6"
            fill="rgb(var(--accent))"
            style={CENTER}
            use:play={(el) => bounce(el, 0, 1, scale, { stiffness: 400, damping: 12 })}
          />
        </g>
      {/each}
    </svg>
    <div class="pointer-events-none absolute left-0 top-0 flex flex-col gap-2 text-[clamp(10.5px,1.05cqw,13px)] text-sub">
      <span class="flex items-center gap-2">
        <span class="h-1.5 w-1.5 rounded-full bg-accent"></span>
        Home
      </span>
      <span class="flex items-center gap-2">
        <span class="h-1.5 w-1.5 rounded-full border border-ink/75"></span>
        Away
      </span>
    </div>
  </div>
</DemoFrame>
