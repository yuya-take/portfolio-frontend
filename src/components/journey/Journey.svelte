<script lang="ts" module>
  import { COOLING_DAYS, heatAfter } from "@/components/site/works/models/latent";
  import { PACKS } from "@/components/site/works/models/packs";
  import { type Project, type ProjectSlug, about, contact, facts, profile, projects, skillGroups } from "@/lib/site";
  import type { Stop } from "./engine";
  import { parseRgb } from "./palette";

  const SKY_KEY = "journey-sky";

  // 案件ごとの島。place は島の形（world/places）、x は進む向きの帯からの横ずれ（次の島が、いまの島の山に隠れないように左右に振る）、
  // data は島の中身を決める値、close は着いたあとに寄って、島の中の動き（world/scenes）を見せるときの見方
  const ISLES: Record<ProjectSlug, Pick<Stop, "place" | "x" | "data" | "view" | "close">> = {
    scorescreen: { place: "ballpark", x: -0.1, close: { at: [-0.008, -0.002, 0.012], far: 0.38, el: 43 } },
    // 灯籠は 30 個。1 個ごとに 1.35 日ずつ前のメモとみなし、アプリと同じ式で冷ました温度を明るさにする
    latent: {
      place: "pond",
      x: 0.17,
      data: { values: Array.from({ length: 30 }, (_, i) => heatAfter(100, i * 1.35, COOLING_DAYS) / 100) },
      close: { at: [0, 0, 0.006], far: 0.4, el: 40 },
    },
    dew: { place: "greenhouse", x: -0.1, close: { at: [0.045, -0.034, 0.012], far: 0.31, el: 40 } },
    insaporire: { place: "kitchen", x: 0.17, close: { at: [0.007, -0.002, 0.014], far: 0.3, el: 37 } },
    triply: { place: "airport", x: -0.1, close: { at: [-0.028, -0.014, 0.012], far: 0.5, el: 37 } },
    // コンテナの数は pack の数
    "yuya-claude-code": {
      place: "port",
      x: 0.17,
      data: { values: [PACKS.length] },
      close: { at: [-0.018, -0.056, 0.018], far: 0.4, el: 33 },
    },
  };
  const HOME: Pick<Stop, "place" | "x"> = { place: "home", x: -0.06 };

  // 止まる場所：出発地 → 自己紹介 → 案件 → スキル → お問い合わせ（出発地に戻る）。
  // 下の欄（data-block）と右端の目盛り（data-rail）は、この順に並べる
  const stops: (Stop & { hash?: string })[] = [
    { label: "出発地", ...HOME, view: { far: 1.02, at: [0, 0.02, 0] }, close: { at: [-0.012, -0.014, 0.01], far: 0.74 } },
    { label: "自己紹介", place: "golf", x: 0.2, hash: "#about", close: { at: [-0.026, 0.004, 0.012], far: 0.47, el: 42 } },
    ...projects.map((project) => ({
      label: project.name,
      hash: `#${project.slug}`,
      isle: { code: project.code, rgb: parseRgb(project.accent) },
      ...ISLES[project.slug],
    })),
    // ビルの階の数は、分野ごとのスキルの数
    {
      label: "スキル",
      place: "tower",
      x: -0.1,
      hash: "#skills",
      close: { at: [0, 0.004, 0.032], far: 0.5 },
      data: { values: skillGroups.map((group) => group.skills.length), labels: skillGroups.map((group) => group.name) },
    },
    // 同じ港町を、灯台の側から見る
    {
      label: "お問い合わせ",
      ...HOME,
      view: { far: 0.68, at: [0.085, -0.06, 0.01], el: 24, az: 24 },
      close: { far: 0.52, at: [0.09, -0.075, 0.012] },
      toBeacon: true,
    },
  ];
  const FIRST_PROJECT = 2;
  const LAST = stops.length - 1;
  /**
   * /#dew のように来たときに、入口を飛ばして開く場所。止まった場所は URL に書いておくので、
   * 別のページから戻ったときや再読み込みでも、同じ場所から続く。
   * お問い合わせだけは書かない（/#contact は、フォームまで開くリンクとして使っているため）
   */
  const ANCHORS: Record<string, number> = {
    "#projects": FIRST_PROJECT,
    "#contact": LAST,
    ...Object.fromEntries(stops.flatMap((stop, i) => (stop.hash ? [[stop.hash, i]] : []))),
  };

  const two = (n: number) => String(n).padStart(2, "0");

  /** 見出しの 1 行を、読点の後ろで切った句に分ける。幅が足りないときは句の間でだけ折り返す */
  const phrases = (line: string) => line.match(/[^、]+、?/g) ?? [line];

  type SheetState = { kind: "demo"; project: Project } | { kind: "contact" };
</script>

<script lang="ts">
  import { GOOGLE_FORM_URL } from "@/lib/site";
  import { demos } from "@/components/site/works";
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

  /** 詳しいページ（/works/<slug>）がある案件と、チケットに載せる実物の画面。index.astro が src/content/works から渡す */
  type Work = { slug: ProjectSlug; screen?: { src: string; srcset: string } };
  let { works = [] }: { works?: Work[] } = $props();
  const workOf = (slug: ProjectSlug) => works.find((work) => work.slug === slug);

  let root = $state<HTMLDivElement>();
  let engine: Engine | null = null;
  let sky = $state<SkyName>("night");
  let seen = $state<string[]>([]);
  let sheet = $state<SheetState | null>(null);

  onMount(() => {
    if (!root) return;
    const journey = createJourney(
      root,
      stops,
      (codes) => {
        seen = codes;
      },
      (index) => {
        const hash = index === null ? "" : (stops[index].hash ?? "");
        if (location.hash !== hash) history.replaceState(history.state, "", location.pathname + location.search + hash);
      },
    );
    engine = journey;
    try {
      if (localStorage.getItem(SKY_KEY) === "day") sky = "day";
    } catch {}
    const open = () => {
      const { hash } = location;
      const anchor = ANCHORS[hash];
      if (anchor !== undefined) journey.skipTo(anchor);
      // サポートページの「お問い合わせフォーム」からは /#contact で来るので、フォームまで開く
      if (hash === "#contact") sheet = { kind: "contact" };
    };
    open();
    // 入口を隠していた印（index.astro が付ける）を外す。このあとは data-ui で決まる
    delete document.documentElement.dataset.direct;
    addEventListener("hashchange", open);
    return () => {
      removeEventListener("hashchange", open);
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
              >訪問 {seen.length} / {projects.length}<button type="button" hidden={seen.length === 0} onclick={() => engine?.resetSeen()}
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
          <p class={s.turn}><span class={s.fine}>島はドラッグで回せます</span><span class={s.coarse}>島は横になぞると回せます</span></p>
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
        {@const work = workOf(project.slug)}
        <article data-block data-pass tabindex="-1" class="{s.block} {s.pass}" style:--c={colorOf(project)}>
          <p data-eyebrow class={s.eyebrow}
            ><i class={s.swatch}></i><span>{two(i + 1)} / {two(projects.length)}{project.status ? ` ・ ${project.status}` : ""}</span
            ><!-- 前の場所からこの島までの区間 --><span class={s.leg} aria-hidden="true"
              ><b>{i === 0 ? profile.code : projects[i - 1].code}</b><i><u></u></i><b>{project.code}</b></span
            ></p
          >
          <!-- 実物の画面。押すと詳しいページへ -->
          {#if work?.screen}<a href="/works/{project.slug}" class={s.peek} tabindex="-1" aria-hidden="true"
              ><img src={work.screen.src} srcset={work.screen.srcset} sizes="(max-aspect-ratio: 115/100) 84px, 150px" alt="" loading="lazy" decoding="async" /></a
            >{/if}
          <h2 class={s.title}>{project.name}</h2>
          <p class={s.sum}>{project.summary}</p>
          <p class={s.detail}>{project.detail}</p>
          <p class={s.tech}>{#each project.tech as tech (tech)}<span>{tech}</span>{/each}</p>
          <div class={s.links}
            >{#if work}<a href="/works/{project.slug}" class={s.lnk}>くわしく見る</a>{/if}<button
              type="button"
              class={s.lnk}
              onclick={() => (sheet = { kind: "demo", project })}>デモを触る</button
            >{#if project.link}{@render siteLink(project.link.href, s.lnk, project.link.label)}{/if}{#if project.subLink}{@render siteLink(
                project.subLink.href,
                s.sublnk,
                project.subLink.label,
              )}{/if}</div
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

  <!-- スクロールの長さと、止まる場所の印だけを持つ、空の要素 -->
  <div class={s.track} aria-hidden="true">{#each stops as stop, i (`${i}-${stop.label}`)}<i data-snap style="--i: {i}"></i>{/each}</div>

  {#if sheet?.kind === "demo"}
    {@const project = sheet.project}
    {#key project.slug}
      <Sheet title={`${project.name} のデモ`} accent={project.accent} onClose={() => (sheet = null)}>
        <!-- デモは「デモを触る」を押したときに、その案件のものだけを読み込む -->
        {#await demos[project.slug]()}
          <p>デモを読み込んでいます</p>
        {:then { default: Demo }}
          <Demo />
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
