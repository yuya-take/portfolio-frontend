import type { Config } from "tailwindcss";

export default {
  content: ["./src/components/**/*.{ts,tsx}", "./src/app/**/*.{ts,tsx}"],
  // タッチ端末でホバーの見た目が貼り付かないようにする
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      colors: {
        // 墨と紙。地は生成り、文字は墨、デモは明るい紙（globals.css の .sheet）に載せる
        paper: "#efebe2",
        ink: "#191714",
        sub: "#625d55",
        line: "#d8d2c5",
        // 案件ごとの差し色（projects[].accent）。デモの中の、いちばん見せたい箇所にだけ使う
        accent: "rgb(var(--accent) / <alpha-value>)",
      },
      fontFamily: {
        // 端末に入っている書体で組む（トップページの欧文だけは components/journey/fonts の Web フォントを読み込む）
        sans: [
          '"Helvetica Neue"',
          "Helvetica",
          "Arial",
          '"Hiragino Sans"',
          '"Hiragino Kaku Gothic ProN"',
          '"BIZ UDPGothic"',
          "Meiryo",
          "sans-serif",
        ],
        mincho: ['"Hiragino Mincho ProN"', '"Yu Mincho"', "YuMincho", '"Noto Serif JP"', "serif"],
      },
      transitionTimingFunction: {
        expo: "cubic-bezier(0.16, 1, 0.3, 1)",
      },
    },
  },
} satisfies Config;
