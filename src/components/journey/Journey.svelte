<script lang="ts" module>
  import { type Project, about, contact, facts, profile, projects, skillGroups } from "@/lib/site";
  import { MAX_ISLES, type Stop } from "./engine";
  import { parseRgb } from "./palette";

  const SKY_KEY = "journey-sky";

  // 島を置く場所：進む向きの帯からの横ずれと、島の広がり。案件の並び順に割り当てる
  const ISLES = [
    { x: 0.2, width: 0.062 },
    { x: -0.24, width: 0.052 },
    { x: 0.16, width: 0.068 },
    { x: -0.18, width: 0.055 },
    { x: 0.24, width: 0.064 },
    { x: -0.14, width: 0.05 },
  ];
  const HOME_X = 0.13;

  // 止まる場所：出発地 → 自己紹介 → 案件 → スキル → お問い合わせ（出発地に戻る）。
  // 下の欄（data-block）と右端の目盛り（data-rail）は、この順に並べる
  const stops: Stop[] = [
    { label: "出発地", x: HOME_X },
    { label: "自己紹介", x: 0.1 },
    ...projects.map((project, i) => ({
      label: project.name,
      x: ISLES[i % ISLES.length].x,
      isle: i < MAX_ISLES ? { code: project.code, rgb: parseRgb(project.accent), width: ISLES[i].width } : undefined,
    })),
    { label: "スキル", x: 0.2 },
    { label: "お問い合わせ", x: HOME_X },
  ];
  const FIRST_PROJECT = 2;
  const LAST = stops.length - 1;
  const ISLE_COUNT = Math.min(projects.length, MAX_ISLES);
  // 以前のページ内リンク（/#contact など）で来たときに、入口を飛ばして開く場所
  const ANCHORS: Record<string, number> = {
    "#about": 1,
    "#projects": FIRST_PROJECT,
    "#skills": LAST - 1,
    "#contact": LAST,
  };

  const two = (n: number) => String(n).padStart(2, "0");

  /** 見出しの 1 行を、読点の後ろで切った句に分ける。幅が足りないときは句の間でだけ折り返す */
  const phrases = (line: string) => line.match(/[^、]+、?/g) ?? [line];

  type SheetState = { kind: "demo"; project: Project } | { kind: "contact" };
</script>

<script lang="ts">
  import { GOOGLE_FORM_URL, type ProjectSlug } from "@/lib/site";
  import { onMount } from "svelte";
  import Sheet from "./Sheet.svelte";
  import { type Journey as Engine, createJourney } from "./engine";
  import "./fonts/fonts.css";
  import s from "./journey.module.css";
  import { SKIES, type SkyName, rgba } from "./palette";

  /**
   * トップページ。ENTER で入り、星をひと回りしながら自己紹介・案件・スキル・お問い合わせを読む。
   * 文章と並びはここで組み、星の描画と動きは engine.ts に任せる。
   */

  /** 詳しいページ（/works/<slug>）がある案件。index.astro が src/content/works から渡す */
  let { works = [] }: { works?: ProjectSlug[] } = $props();

  let root = $state<HTMLDivElement>();
  let engine: Engine | null = null;
  let sky = $state<SkyName>("night");
  let seen = $state<string[]>([]);
  let sheet = $state<SheetState | null>(null);

  onMount(() => {
    if (!root) return;
    const journey = createJourney(root, stops, (codes) => {
      seen = codes;
    });
    engine = journey;
    try {
      if (localStorage.getItem(SKY_KEY) === "day") sky = "day";
    } catch {}
    const anchor = ANCHORS[window.location.hash];
    if (anchor !== undefined) journey.skipTo(anchor);
    // サポートページの「お問い合わせフォーム」からは /#contact で来るので、フォームまで開く
    if (window.location.hash === "#contact") sheet = { kind: "contact" };
    return () => {
      journey.destroy();
      engine = null;
    };
  });

  $effect(() => {
    // onMount で engine を作ったあとにも、いまの空の色を渡す
    if (!root) return;
    engine?.setSky(sky);
    // ブラウザの枠の色も、空の色に合わせる
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", sky === "day" ? "#efebe2" : "#12110f");
  });

  const chooseSky = (name: SkyName) => {
    sky = name;
    try {
      localStorage.setItem(SKY_KEY, name);
    } catch {}
  };
  /** 案件の色。夜は明るさを持ち上げた色、昼は元の色 */
  const colorOf = (project: Project) => rgba(SKIES[sky].accent(parseRgb(project.accent)));
</script>

<!-- 見出しを、決めた位置で改行する。幅が足りないときは読点の後ろでだけ折り返し、語の途中では切らない -->
{#snippet lines(list: string[])}{#each list as line (line)}<span class="block">{#each phrases(line) as part (part)}<span class="inline-block">{part}</span>{/each}</span>{/each}{/snippet}

<!-- http で始まるものは外部サイトとして別タブで開く -->
{#snippet siteLink(href: string, className: string, label: string)}{#if href.startsWith("http")}<a {href} target="_blank" rel="noopener noreferrer" class={className}>{label} ↗</a>{:else}<a {href} class={className}>{label}</a>{/if}{/snippet}

<div bind:this={root} class={s.journey} data-ui="gate" data-sky={sky === "day" ? "day" : undefined} style="--stops: {LAST}">
  <canvas data-gl class="{s.scene} {s.gl}" aria-hidden="true"></canvas>
  <canvas data-overlay class="{s.scene} {s.ov}" aria-hidden="true"></canvas>

  <header class={s.bar}
    ><span class={s.mark}>{profile.name}</span><div class={s.barRight}
      ><fieldset class={s.sky}
        ><legend class={s.sr}>空の色</legend><button type="button" aria-pressed={sky === "night"} onclick={() => chooseSky("night")}
          >夜</button
        ><button type="button" aria-pressed={sky === "day"} onclick={() => chooseSky("day")}>昼</button></fieldset
      ><button type="button" class={s.back} onclick={() => engine?.leave()}>入口へ戻る</button></div
    ></header
  >

  <main>
    <section class={s.gate} aria-labelledby="journey-name">
      <div class={s.gateTop}
        ><p class={s.role}>{profile.role}</p><h1 class={s.name} id="journey-name">{profile.name}</h1></div
      >
      <div class={s.gateBottom}
        ><button type="button" class={s.enter} data-enter onclick={() => engine?.enter()}
          ><span>ENTER</span><kbd aria-hidden="true">↵</kbd></button
        ><p class={s.hint}><span class={s.fine}>Enter キーかスクロールでも入れます</span><span class={s.coarse}>タップするか、上にスワイプ</span></p>
      </div>
    </section>

    <div class={s.stage}>
      <article data-block tabindex="-1" class={s.block}>
        <p data-eyebrow class={s.eyebrow}><i class={s.swatch}></i><span class={s.jp}>出発地</span></p>
        <h2 class={s.leadTitle}>{@render lines(profile.tagline)}</h2>
        <!-- 行き先のチケット。選ぶと、その島まで飛ぶ -->
        <div class={s.board}>
          <p class={s.boardHead}
            ><span>行き先を選ぶか、そのままスクロール</span><span
              >訪問 {seen.length} / {ISLE_COUNT}<button type="button" hidden={seen.length === 0} onclick={() => engine?.resetSeen()}
                >最初から</button
              ></span
            ></p
          >
          <div class={s.boardGrid}>
            {#each projects as project, i (project.slug)}
              <button
                type="button"
                class={seen.includes(project.code) ? `${s.tk} ${s.seen}` : s.tk}
                style:--c={colorOf(project)}
                aria-label={`${project.name} へ飛ぶ`}
                onclick={() => engine?.goTo(FIRST_PROJECT + i)}><i></i><b>{project.code}</b><span>{project.name}</span></button
              >
            {/each}
          </div>
        </div>
      </article>

      <article data-block tabindex="-1" class={s.block}>
        <h2 data-eyebrow class={s.eyebrow}><i class={s.swatch}></i><span class={s.jp}>自己紹介</span></h2>
        {#each about as paragraph (paragraph)}
          <p class={s.bio}>{paragraph}</p>
        {/each}
        <div class={s.who}
          ><img src={profile.avatar} alt={profile.name} width="68" height="68" class={s.avatar} /><dl class={s.facts}>
            {#each facts as fact (fact.label)}
              <div class="contents"><dt>{fact.label}</dt><dd>{fact.value}</dd></div>
            {/each}
          </dl>
        </div>
      </article>

      {#each projects as project, i (project.slug)}
        <article data-block data-pass tabindex="-1" class="{s.block} {s.pass}" style:--c={colorOf(project)}>
          <p data-eyebrow class={s.eyebrow}
            ><i class={s.swatch}></i><span>{two(i + 1)} / {two(projects.length)}{project.status ? ` ・ ${project.status}` : ""}</span
            ><!-- 前の場所からこの島までの区間 --><span class={s.leg} aria-hidden="true"
              ><b>{i === 0 ? profile.code : projects[i - 1].code}</b><i><u></u></i><b>{project.code}</b></span
            ></p
          >
          <h2 class={s.title}>{project.name}</h2>
          <p class={s.sum}>{project.summary}</p>
          <p class={s.detail}>{project.detail}</p>
          <p class={s.tech}>{#each project.tech as tech (tech)}<span>{tech}</span>{/each}</p>
          <div class={s.links}
            ><button type="button" class={s.lnk} onclick={() => (sheet = { kind: "demo", project })}>デモを触る</button
            >{#if project.link}{@render siteLink(project.link.href, s.lnk, project.link.label)}{/if}{#if project.subLink}{@render siteLink(
                project.subLink.href,
                s.sublnk,
                project.subLink.label,
              )}{/if}{#if works.includes(project.slug)}<a href="/works/{project.slug}" class={s.sublnk}>しくみ</a>{/if}</div
          >
        </article>
      {/each}

      <article data-block tabindex="-1" class={s.block}>
        <h2 data-eyebrow class={s.eyebrow}><i class={s.swatch}></i><span class={s.jp}>スキル</span></h2>
        <dl class={s.skills}>
          {#each skillGroups as group (group.name)}
            <div>
              <dt>{group.name}</dt>
              <dd>{#each group.skills as skill (skill)}<span>{skill}</span>{/each}</dd>
            </div>
          {/each}
        </dl>
      </article>

      <article data-block tabindex="-1" class={s.block}>
        <p data-eyebrow class={s.eyebrow}><i class={s.swatch}></i><span class={s.jp}>お問い合わせ</span></p>
        <h2 class={s.leadTitle}>{@render lines(contact.lead)}</h2>
        <div class={s.links}
          ><button type="button" class={s.lnk} onclick={() => (sheet = { kind: "contact" })}>フォームを開く</button
          >{#each profile.links as link (link.href)}{@render siteLink(link.href, s.lnk, link.label)}{/each}</div
        >
        <p class={s.copy}>© {profile.name}</p>
      </article>
    </div>

    <nav class={s.rail} aria-label="ページ内の移動">
      {#each stops as stop, i (`${i}-${stop.label}`)}
        <!-- 幅の狭い画面では、星に重ならないよう短い呼び名にする -->
        <button type="button" data-rail aria-label={`${stop.label} へ移動`} onclick={() => engine?.goTo(i)}
          ><span class={s.railFull}>{stop.isle ? `${two(i - FIRST_PROJECT + 1)} ${stop.label}` : stop.label}</span><span
            class={s.railShort}>{stop.isle ? stop.isle.code : stop.label}</span
          ></button
        >
      {/each}
    </nav>
  </main>

  <!-- スクロールの長さだけを持つ、空の要素 -->
  <div class={s.track} aria-hidden="true"></div>

  {#if sheet?.kind === "demo"}
    {@const project = sheet.project}
    {#key project.slug}
      <Sheet title={`${project.name} のデモ`} accent={project.accent} onClose={() => (sheet = null)}>
        <!-- デモは「デモを触る」を押したときに初めて読み込む -->
        {#await import("@/components/site/ProjectVisual.svelte")}
          <p>デモを読み込んでいます</p>
        {:then { default: ProjectVisual }}
          <ProjectVisual slug={project.slug} />
        {/await}
      </Sheet>
    {/key}
  {/if}
  {#if sheet?.kind === "contact"}
    <Sheet title="お問い合わせフォーム" onClose={() => (sheet = null)}>
      <iframe src={GOOGLE_FORM_URL} title="お問い合わせフォーム" class={s.sheetFrame}></iframe>
    </Sheet>
  {/if}
</div>
