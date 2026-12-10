<script lang="ts" module>
  /**
   * yuya-claude-code：入れる pack を選ぶと、依存する pack も一緒に入る。
   * 依存関係と中身の数は、配布元の packs/<pack>/ に合わせている。
   */

  type PackName = "core" | "review" | "dev-flow" | "python" | "frontend" | "rust";

  type Pack = {
    name: PackName;
    needs: PackName[];
    items: string;
    skills: number;
    agents: number;
    rules: number;
    hooks: number;
  };

  const PACKS: Pack[] = [
    { name: "core", needs: [], items: "/setup /explain /skill-create", skills: 3, agents: 0, rules: 1, hooks: 0 },
    {
      name: "review",
      needs: ["core"],
      items: "/rv /refactor-clean、reviewer agent",
      skills: 2,
      agents: 9,
      rules: 1,
      hooks: 0,
    },
    {
      name: "dev-flow",
      needs: ["core", "review"],
      items: "/issue-create /issue-refine /dev /orchestrate /pr /sync",
      skills: 6,
      agents: 0,
      rules: 0,
      hooks: 0,
    },
    {
      name: "python",
      needs: ["core"],
      items: "/troubleshooting、ruff の自動フォーマット",
      skills: 1,
      agents: 0,
      rules: 4,
      hooks: 1,
    },
    {
      name: "frontend",
      needs: ["core"],
      items: "/unslop-design、biome の自動フォーマット",
      skills: 1,
      agents: 0,
      rules: 2,
      hooks: 1,
    },
    {
      name: "rust",
      needs: ["core"],
      items: "Rust の rules、cargo の permissions",
      skills: 0,
      agents: 0,
      rules: 1,
      hooks: 0,
    },
  ];

  const INSTALL = "curl -fsSL https://raw.githubusercontent.com/yuya-take/yuya-claude-code/main/install.sh | bash";
  const COUNTED = ["skills", "agents", "rules", "hooks"] as const;

  /** 選んだ pack に、依存する pack をたどって足す */
  const withNeeds = (chosen: PackName[]) => {
    const all = new Set<PackName>();
    const add = (name: PackName) => {
      if (all.has(name)) return;
      all.add(name);
      for (const need of PACKS.find((pack) => pack.name === name)?.needs ?? []) add(need);
    };
    chosen.forEach(add);
    return all;
  };
</script>

<script lang="ts">
  import DemoFrame from "./DemoFrame.svelte";
  import { fade, play, toggle } from "./motion.svelte";
  import { SMALL, cn } from "./shared";

  let { active }: { active: boolean } = $props();

  let chosen = $state<PackName[]>(["dev-flow"]);
  let copied = $state(false);

  const installed = $derived(withNeeds(chosen));
  // install.sh の一覧と同じ順に並べる
  const ordered = $derived(PACKS.filter((pack) => chosen.includes(pack.name)).map((pack) => pack.name));
  const option = $derived(ordered.length > 0 ? ` -s -- --packs ${ordered.join(",")}` : "");
  const command = $derived(INSTALL + option);

  $effect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => {
      copied = false;
    }, 2000);
    return () => window.clearTimeout(timer);
  });

  const toggleChosen = (name: PackName) => {
    copied = false;
    chosen = chosen.includes(name) ? chosen.filter((item) => item !== name) : [...chosen, name];
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      copied = true;
    } catch {
      // クリップボードが使えない環境では、表示されているコマンドを手で選んでもらう
    }
  };
</script>

{#snippet control()}
  <p class={cn(SMALL, "text-right text-sub")}>入れる pack を選ぶ</p>
{/snippet}

{#snippet footer()}
  <p class="break-all font-mono text-[clamp(10.5px,1.72cqw,13.5px)] leading-[1.6] text-sub">{INSTALL}<span class="text-accent">{option}</span></p>
  <div
    class="mb-[clamp(0.6rem,2.4cqh,1rem)] mt-[clamp(0.4rem,1.6cqh,0.9rem)] flex items-center justify-between gap-3 text-[clamp(11px,1.5cqw,14px)]"
  >
    {#if ordered.length > 0}
      <dl class="flex flex-wrap gap-x-[0.9em] text-sub">
        {#each COUNTED as kind (kind)}
          <div class="flex items-baseline gap-x-[0.4em]">
            <dt>{kind}</dt>
            <dd class="tabular-nums font-medium text-ink">
              {PACKS.reduce((sum, pack) => sum + (installed.has(pack.name) ? pack[kind] : 0), 0)}
            </dd>
          </div>
        {/each}
      </dl>
    {:else}
      <p class="text-sub">指定しないときは core・review・dev-flow と、検出した言語の pack が入ります</p>
    {/if}
    <button
      type="button"
      onclick={copy}
      class="shrink-0 border border-ink/40 px-3 py-1.5 leading-none transition-colors duration-300 hover:bg-ink hover:text-white"
    >
      <span aria-live="polite">{#if copied}コピーしました{:else}<span class="sr-only">コマンドを</span>コピー{/if}</span>
    </button>
  </div>
{/snippet}

<DemoFrame title="yuya-claude-code" {control} {footer} hint="依存する pack は自動で入ります">
  <ul class="border-t border-ink/75 text-[clamp(12px,2.1cqw,16.5px)]">
    {#each PACKS as pack, i (pack.name)}
      {@const picked = chosen.includes(pack.name)}
      {@const needed = !picked && installed.has(pack.name)}
      <li
        use:toggle={{
          on: active,
          off: { opacity: 0, transform: "translateY(10px)" },
          at: { opacity: 1, transform: "translateY(0px)" },
          duration: 0.6,
          delay: 0.15 + i * 0.07,
        }}
      >
        <button
          type="button"
          aria-pressed={picked}
          onclick={() => toggleChosen(pack.name)}
          class="group grid w-full grid-cols-[auto_1fr] items-start gap-x-[0.9em] border-b border-ink/10 py-[clamp(0.35rem,1.4cqh,0.8rem)] [@container(min-width:520px)]:py-[clamp(0.6rem,2.7cqh,1.3rem)] text-left leading-[1.45] [@container(min-width:520px)]:leading-[1.55] [@container(min-width:520px)]:grid-cols-[auto_12.5em_1fr]"
        >
          <span
            aria-hidden="true"
            class={cn(
              "mt-[0.28em] grid h-[1em] w-[1em] place-items-center border transition-colors duration-300",
              picked ? "border-accent bg-accent" : needed ? "border-accent/80" : "border-ink/40 group-hover:border-ink/80",
            )}
          >
            {#if picked}
              <!-- 装飾。状態は aria-pressed で伝えている -->
              <svg viewBox="0 0 10 10" class="h-[0.62em] w-[0.62em]" fill="none" stroke="#fff">
                <path d="M1.5 5.2l2.4 2.4 4.6-5" stroke-width="1.6" />
              </svg>
            {/if}
            {#if needed}<span class="h-[0.36em] w-[0.36em] bg-accent"></span>{/if}
          </span>
          <span class="flex flex-wrap items-baseline gap-x-[0.7em]">
            <span class={cn("font-mono font-medium transition-colors duration-300", !installed.has(pack.name) && "text-sub")}
              >{pack.name}</span
            >
            {#if needed}
              <span
                class="text-[0.76em] text-accent"
                use:play={(el) => fade(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 0.4 })}>依存で追加</span
              >
            {/if}
          </span>
          <span
            class={cn(
              "col-start-2 text-[0.82em] transition-colors duration-300 [@container(min-width:520px)]:col-start-3 [@container(min-width:520px)]:pt-[0.12em]",
              installed.has(pack.name) ? "text-ink/80" : "text-sub",
            )}>{pack.items}</span
          >
        </button>
      </li>
    {/each}
  </ul>
</DemoFrame>
