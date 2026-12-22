export const GOOGLE_FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSf8jjgUoocAqTmnFxuqNiUGeRmjdY1931C_3YJSFyscA7Dx4A/viewform?embedded=true";

export const profile = {
  name: "Yuya Takemasa",
  role: "Full Stack Developer",
  /** トップの星で、出発地を呼ぶ符号 */
  code: "YUY",
  /** 出発地の見出し。iOS アプリの題材を、下の projects の並び順に挙げる（案件を足したらここも直す）。配列は改行位置 */
  tagline: ["野球、メモ、水やり、料理、旅の", "iOS アプリを作っています。"],
  avatar: "https://github.com/yuya-take.png?size=320",
  links: [
    { label: "GitHub", href: "https://github.com/yuya-take" },
    { label: "LinkedIn", href: "https://linkedin.com/in/yuya-takemasa-456763285" },
  ],
};

export const facts = [
  { label: "出身地", value: "千葉県" },
  { label: "学歴", value: "千葉大学大学院 修士課程修了" },
  { label: "趣味", value: "ゴルフ・旅行" },
];

export const about = [
  "大学では、実験装置を制御する Python のプログラムを書いていました。必要なときは回路も設計し、C++ のシミュレーションで実験結果と理想値の差を確かめて、装置を校正しました。",
  "仕事では React / Next.js のフロントエンド、Rust / Python のバックエンド、AWS のインフラを担当しています。",
];

export type ProjectSlug = "scorescreen" | "latent" | "dew" | "insaporire" | "triply" | "yuya-claude-code";

export type ProjectLink = { href: string; label: string };

export type Project = {
  slug: ProjectSlug;
  name: string;
  /** トップの星で、この案件の島を呼ぶ符号（空港コードのような英大文字 3 字） */
  code: string;
  /** 何のアプリかを 1 行で */
  summary: string;
  /** 補足。2 文まで。続きはデモに任せる */
  detail: string;
  tech: string[];
  status?: string;
  /** ボタンで出すリンク。http で始まるものは外部サイトとして別タブで開く。公開しているページが無い案件は省く */
  link?: ProjectLink;
  /** ボタンの横に小さく添えるリンク。ストアに出したアプリのサポートページなど */
  subLink?: ProjectLink;
  /** デモの差し色。space separated RGB。面はこの色を薄く混ぜた紙色になり、その上で文字にも使うので、暗めの色にする */
  accent: string;
};

export const projects: Project[] = [
  {
    slug: "scorescreen",
    name: "ScoreScreen AI",
    code: "SSA",
    summary: "野球のスコアをつけると、打率や OPS がその場で出る iOS アプリ",
    detail:
      "打席の結果をボタンで選び、打球の向きやコースも残せます。名前の AI は、これから作る試合レポートのことです。",
    tech: ["iOS", "React Native", "Expo", "FastAPI", "Supabase", "AWS Lambda"],
    status: "TestFlight",
    link: { href: "https://scorescreen-ai-lp.vercel.app/", label: "ランディングページを見る" },
    accent: "140 84 0",
  },
  {
    slug: "latent",
    name: "Latent",
    code: "LTN",
    summary: "アイデアが時間とともに冷めていく iOS メモアプリ",
    detail:
      "触れないメモはインクの色が薄れていき、冷めかけたものが 1 日 1 件だけホームに浮かびます。開いたり書き足したりすると、色が少し戻ります。",
    tech: ["iOS", "React Native", "Expo", "SQLite"],
    status: "App Store",
    // 日本のストアの URL。名前の部分を省いた形（/jp/app/id…）は、ブラウザで開くとエラー画面になることがある
    link: {
      href: "https://apps.apple.com/jp/app/latent-%E5%86%B7%E3%82%81%E3%81%A6%E3%81%84%E3%81%8F%E3%83%A1%E3%83%A2/id6810672477",
      label: "App Store で見る",
    },
    subLink: { href: "/latent", label: "サポートページ" },
    accent: "160 68 16",
  },
  {
    slug: "dew",
    name: "Dew",
    code: "DEW",
    summary: "水やりの間隔を設定させず、記録から学習する iOS アプリ",
    detail:
      "水をあげたら 1 タップで記録し、そこから株ごとの間隔を学んで季節で補正します。記録は端末の中にだけ保存します。",
    tech: ["iOS", "React Native", "Expo", "TypeScript"],
    status: "App Store",
    // 日本のストアの URL。Latent と同じく、名前の部分は省かない
    link: {
      href: "https://apps.apple.com/jp/app/dew-%E6%B0%B4%E3%82%84%E3%82%8A%E8%A8%98%E9%8C%B2/id6814168647",
      label: "App Store で見る",
    },
    subLink: { href: "/dew", label: "サポートページ" },
    accent: "61 90 69",
  },
  {
    slug: "insaporire",
    name: "Insaporire",
    code: "INS",
    summary: "料理の試作をバージョンで重ね、違いと気づきを残す iOS アプリ",
    detail:
      "作り直すたびに新しいバージョンとして残し、2 つを並べて違いを見ます。基準の材料を決めると、比率と分量を自動で換算します。",
    tech: ["iOS", "React Native", "Expo", "SQLite"],
    status: "TestFlight",
    link: { href: "/insaporire", label: "サポートページを見る" },
    accent: "138 63 31",
  },
  {
    slug: "triply",
    name: "Triply",
    code: "TRP",
    summary: "旅の日記と支出を 1 本のタイムラインに残す iOS アプリ",
    detail:
      "日記はメモと写真、支出は金額とカテゴリを入力します。予算の残りがその場で分かり、行った場所は地図に残せます。",
    tech: ["iOS", "React Native", "Expo", "FastAPI", "Supabase", "AWS Lambda"],
    status: "TestFlight",
    link: { href: "/triply", label: "サポートページを見る" },
    accent: "0 106 96",
  },
  {
    slug: "yuya-claude-code",
    name: "yuya-claude-code",
    code: "YCC",
    summary: "必要な pack だけをプロジェクトに入れる、Claude Code の設定集",
    detail:
      "skills・agents・rules・hooks を用途ごとの pack にまとめています。コマンド 1 つで .claude/ に展開され、手元で変えたファイルは上書きしません。",
    tech: ["Claude Code", "Shell", "Python", "MIT License"],
    status: "オープンソース",
    link: { href: "https://github.com/yuya-take/yuya-claude-code", label: "GitHub で見る" },
    accent: "32 78 150",
  },
];

export const skillGroups = [
  {
    name: "フロントエンド",
    skills: [
      "TypeScript",
      "React",
      "Next.js",
      "Vue.js",
      "Nuxt",
      "Svelte",
      "SvelteKit",
      "Tauri",
      "React Native",
      "Flutter",
    ],
  },
  { name: "バックエンド", skills: ["Rust", "Python", "Axum", "FastAPI", "Django", "REST API"] },
  { name: "データベース", skills: ["MySQL", "PostgreSQL", "DynamoDB"] },
  { name: "DevOps", skills: ["Docker", "CI/CD", "AWS", "CloudFormation"] },
  { name: "その他", skills: ["Go", "C++", "Kafka", "EMQX"] },
];

export const contact = {
  lead: ["ご相談やご質問は、", "フォームか SNS からどうぞ。"],
};
