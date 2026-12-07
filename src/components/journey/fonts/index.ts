import localFont from "next/font/local";

// トップページの欧文だけ Web フォントを読み込む（名前や案件名の大きな見出しと、符号・数字）。
// 和文は、ほかのページと同じく端末に入っている書体で表示する。
// ファイルは @fontsource の Latin サブセット（どちらも SIL Open Font License。同じフォルダの OFL-*.txt）。
// Google から取り寄せる next/font/google は、開発時の Turbopack で JetBrains Mono の解決に失敗したので使っていない。

export const display = localFont({
  src: [
    { path: "./barlow-condensed-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./barlow-condensed-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
  display: "swap",
  variable: "--font-display",
  fallback: ["Arial Narrow", "Helvetica Neue", "sans-serif"],
});

export const mono = localFont({
  src: [
    { path: "./jetbrains-mono-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./jetbrains-mono-latin-500-normal.woff2", weight: "500", style: "normal" },
  ],
  display: "swap",
  variable: "--font-mono",
  fallback: ["ui-monospace", "Menlo", "monospace"],
});
