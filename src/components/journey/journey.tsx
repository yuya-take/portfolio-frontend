"use client";

import { GOOGLE_FORM_URL, type Project, about, contact, facts, profile, projects, skillGroups } from "@/lib/site";
import dynamic from "next/dynamic";
import Link from "next/link";
import { type CSSProperties, useEffect, useId, useRef, useState } from "react";
import { type Journey as Engine, MAX_ISLES, type Stop, createJourney } from "./engine";
import { display, mono } from "./fonts";
import s from "./journey.module.css";
import { SKIES, type SkyName, parseRgb, rgba } from "./palette";

// デモは「デモを触る」を押したときに初めて読み込む
const ProjectVisual = dynamic(() => import("@/components/site/project-visual").then((mod) => mod.ProjectVisual), {
  ssr: false,
  loading: () => <p>デモを読み込んでいます</p>,
});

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

type SheetState = { kind: "demo"; project: Project } | { kind: "contact" };

/** http で始まるものは外部サイトとして別タブで開く */
function SiteLink({ href, className, children }: { href: string; className: string; children: React.ReactNode }) {
  return href.startsWith("http") ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children} ↗
    </a>
  ) : (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

/** 星の上に重ねて開く紙。案件のデモと、お問い合わせフォームを載せる */
function Sheet({
  title,
  accent,
  onClose,
  children,
}: {
  title: string;
  accent?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: 紙の外（幕）を押したら閉じる。キーボードでは Esc で閉じられる
    <dialog
      ref={ref}
      className={s.sheet}
      aria-labelledby={titleId}
      style={accent ? ({ "--accent": accent } as CSSProperties) : undefined}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className={s.sheetHead}>
        <h2 id={titleId}>{title}</h2>
        <button type="button" onClick={() => ref.current?.close()}>
          閉じる
        </button>
      </div>
      <div className={s.sheetBody}>{children}</div>
    </dialog>
  );
}

/**
 * トップページ。ENTER で入り、星をひと回りしながら自己紹介・案件・スキル・お問い合わせを読む。
 * 文章と並びはここで組み、星の描画と動きは engine.ts に任せる。
 */
export function Journey() {
  const rootRef = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const [sky, setSky] = useState<SkyName>("night");
  const [seen, setSeen] = useState<string[]>([]);
  const [sheet, setSheet] = useState<SheetState | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const journey = createJourney(root, stops, setSeen);
    engine.current = journey;
    try {
      if (localStorage.getItem(SKY_KEY) === "day") setSky("day");
    } catch {}
    const anchor = ANCHORS[window.location.hash];
    if (anchor !== undefined) journey.skipTo(anchor);
    // サポートページの「お問い合わせフォーム」からは /#contact で来るので、フォームまで開く
    if (window.location.hash === "#contact") setSheet({ kind: "contact" });
    return () => {
      journey.destroy();
      engine.current = null;
    };
  }, []);

  useEffect(() => {
    engine.current?.setSky(sky);
    // ブラウザの枠の色も、空の色に合わせる
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", sky === "day" ? "#efebe2" : "#12110f");
  }, [sky]);

  const chooseSky = (name: SkyName) => {
    setSky(name);
    try {
      localStorage.setItem(SKY_KEY, name);
    } catch {}
  };
  /** 案件の色。夜は明るさを持ち上げた色、昼は元の色 */
  const colorOf = (project: Project) => ({ "--c": rgba(SKIES[sky].accent(parseRgb(project.accent))) }) as CSSProperties;

  return (
    <div
      ref={rootRef}
      className={`${s.journey} ${display.variable} ${mono.variable}`}
      data-ui="gate"
      data-sky={sky === "day" ? "day" : undefined}
      style={{ "--stops": LAST } as CSSProperties}
    >
      {/* JS が無効でも、文章は上から順に読めるようにする */}
      <noscript>
        <style>{`.${s.scene},.${s.gate},.${s.rail},.${s.barRight}{display:none!important}.${s.stage}{position:static!important;opacity:1!important;visibility:visible!important;display:grid;gap:72px;padding:96px 20px;pointer-events:auto!important}.${s.block}{position:static!important;opacity:1!important;transform:none!important;width:auto!important;max-width:40em;pointer-events:auto!important}.${s.mark}{opacity:1!important}`}</style>
      </noscript>

      <canvas data-gl className={`${s.scene} ${s.gl}`} aria-hidden />
      <canvas data-overlay className={`${s.scene} ${s.ov}`} aria-hidden />

      <header className={s.bar}>
        <span className={s.mark}>{profile.name}</span>
        <div className={s.barRight}>
          <span className={s.alt}>
            高度 <b data-altitude>45</b> m
          </span>
          <fieldset className={s.sky}>
            <legend className={s.sr}>空の色</legend>
            <button type="button" aria-pressed={sky === "night"} onClick={() => chooseSky("night")}>
              夜
            </button>
            <button type="button" aria-pressed={sky === "day"} onClick={() => chooseSky("day")}>
              昼
            </button>
          </fieldset>
          <button type="button" className={s.back} onClick={() => engine.current?.leave()}>
            入口へ戻る
          </button>
        </div>
      </header>

      <main>
        <section className={s.gate} aria-labelledby="journey-name">
          <div className={s.gateTop}>
            <p className={s.role}>{profile.role}</p>
            <h1 className={s.name} id="journey-name">
              {profile.name}
            </h1>
            <p className={s.route}>
              <span>{profile.route[0]}</span>
              <span className={s.sr}>から</span>
              <i aria-hidden />
              <span>{profile.route[1]}</span>
              <span className={s.sr}>へ</span>
            </p>
          </div>
          <div className={s.gateBottom}>
            <button type="button" className={s.enter} data-enter onClick={() => engine.current?.enter()}>
              <span>ENTER</span>
              <kbd aria-hidden>↵</kbd>
            </button>
            <p className={s.hint}>
              <span className={s.fine}>Enter キーでも、スクロールでも入れます</span>
              <span className={s.coarse}>タップするか、上にスワイプ</span>
            </p>
          </div>
        </section>

        <div className={s.stage}>
          <article data-block tabIndex={-1} className={s.block}>
            <p data-eyebrow className={s.eyebrow}>
              <i className={s.swatch} />
              <span className={s.jp}>出発地</span>
            </p>
            <h2 className={s.leadTitle}>
              {profile.tagline.map((line) => (
                <span key={line} className="block">
                  {line}
                </span>
              ))}
            </h2>
            <p className={s.sum}>{profile.lead}</p>
            {/* 行き先のチケット。選ぶと、その島まで飛ぶ */}
            <div className={s.board}>
              <p className={s.boardHead}>
                <span>行き先を選ぶか、スクロールで順に巡ります</span>
                <span>
                  訪問 {seen.length} / {ISLE_COUNT}
                  <button type="button" hidden={seen.length === 0} onClick={() => engine.current?.resetSeen()}>
                    最初から
                  </button>
                </span>
              </p>
              <div className={s.boardGrid}>
                {projects.map((project, i) => (
                  <button
                    key={project.slug}
                    type="button"
                    className={seen.includes(project.code) ? `${s.tk} ${s.seen}` : s.tk}
                    style={colorOf(project)}
                    aria-label={`${project.name} へ飛ぶ`}
                    onClick={() => engine.current?.goTo(FIRST_PROJECT + i)}
                  >
                    <i />
                    <b>{project.code}</b>
                    <span>{project.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </article>

          <article data-block tabIndex={-1} className={s.block}>
            <h2 data-eyebrow className={s.eyebrow}>
              <i className={s.swatch} />
              <span className={s.jp}>自己紹介</span>
            </h2>
            {about.map((paragraph) => (
              <p key={paragraph} className={s.bio}>
                {paragraph}
              </p>
            ))}
            <div className={s.who}>
              {/* eslint-disable-next-line @next/next/no-img-element -- GitHub のアイコンをそのまま出すだけなので最適化は通さない */}
              <img src={profile.avatar} alt={profile.name} width={68} height={68} className={s.avatar} />
              <dl className={s.facts}>
                {facts.map((fact) => (
                  <div key={fact.label} className="contents">
                    <dt>{fact.label}</dt>
                    <dd>{fact.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </article>

          {projects.map((project, i) => (
            <article
              key={project.slug}
              data-block
              data-pass
              tabIndex={-1}
              className={`${s.block} ${s.pass}`}
              style={colorOf(project)}
            >
              <p data-eyebrow className={s.eyebrow}>
                <i className={s.swatch} />
                <span>
                  {two(i + 1)} / {two(projects.length)}
                  {project.status && ` ・ ${project.status}`}
                </span>
                {/* 前の場所からこの島までの区間 */}
                <span className={s.leg} aria-hidden>
                  <b>{i === 0 ? profile.code : projects[i - 1].code}</b>
                  <i>
                    <u />
                  </i>
                  <b>{project.code}</b>
                </span>
              </p>
              <h2 className={s.title}>{project.name}</h2>
              <p className={s.sum}>{project.summary}</p>
              <p className={s.detail}>{project.detail}</p>
              <p className={s.tech}>
                {project.tech.map((tech) => (
                  <span key={tech}>{tech}</span>
                ))}
              </p>
              <div className={s.links}>
                <button type="button" className={s.lnk} onClick={() => setSheet({ kind: "demo", project })}>
                  デモを触る
                </button>
                {project.link && (
                  <SiteLink href={project.link.href} className={s.lnk}>
                    {project.link.label}
                  </SiteLink>
                )}
                {project.subLink && (
                  <SiteLink href={project.subLink.href} className={s.sublnk}>
                    {project.subLink.label}
                  </SiteLink>
                )}
              </div>
            </article>
          ))}

          <article data-block tabIndex={-1} className={s.block}>
            <h2 data-eyebrow className={s.eyebrow}>
              <i className={s.swatch} />
              <span className={s.jp}>スキル</span>
            </h2>
            <dl className={s.skills}>
              {skillGroups.map((group) => (
                <div key={group.name}>
                  <dt>{group.name}</dt>
                  <dd>
                    {group.skills.map((skill) => (
                      <span key={skill}>{skill}</span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </article>

          <article data-block tabIndex={-1} className={s.block}>
            <p data-eyebrow className={s.eyebrow}>
              <i className={s.swatch} />
              <span className={s.jp}>お問い合わせ</span>
            </p>
            <h2 className={s.leadTitle}>
              {contact.lead.map((line) => (
                <span key={line} className="block">
                  {line}
                </span>
              ))}
            </h2>
            <div className={s.links}>
              <button type="button" className={s.lnk} onClick={() => setSheet({ kind: "contact" })}>
                フォームを開く
              </button>
              {profile.links.map((link) => (
                <SiteLink key={link.href} href={link.href} className={s.lnk}>
                  {link.label}
                </SiteLink>
              ))}
            </div>
            <p className={s.copy}>© {profile.name}</p>
          </article>
        </div>

        <nav className={s.rail} aria-label="ページ内の移動">
          {stops.map((stop, i) => (
            <button
              key={`${i}-${stop.label}`}
              type="button"
              data-rail
              aria-label={`${stop.label} へ移動`}
              onClick={() => engine.current?.goTo(i)}
            >
              <span>{stop.isle ? `${two(i - FIRST_PROJECT + 1)} ${stop.label}` : stop.label}</span>
            </button>
          ))}
        </nav>
      </main>

      {/* スクロールの長さだけを持つ、空の要素 */}
      <div className={s.track} aria-hidden />

      {sheet?.kind === "demo" && (
        <Sheet
          key={sheet.project.slug}
          title={`${sheet.project.name} のデモ`}
          accent={sheet.project.accent}
          onClose={() => setSheet(null)}
        >
          <ProjectVisual slug={sheet.project.slug} />
        </Sheet>
      )}
      {sheet?.kind === "contact" && (
        <Sheet title="お問い合わせフォーム" onClose={() => setSheet(null)}>
          <iframe src={GOOGLE_FORM_URL} title="お問い合わせフォーム" className={s.sheetFrame} />
        </Sheet>
      )}
    </div>
  );
}
