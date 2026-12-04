"use client";

import { motion } from "framer-motion";
import { useState } from "react";
import { DemoFrame, SMALL, cn } from "./shared";

/**
 * Insaporire：同じ料理を作り直すたびにバージョンを重ね、2 つを並べて違いを見る。
 * 基準材料を決めた料理では、比率を保ったまま分量を換算できる。
 */

type Row = { name: string; base?: boolean; v3: number | null; v4: number | null };

// 基準材料（強力粉）を 100 とした比率
const ROWS: Row[] = [
  { name: "強力粉", base: true, v3: 100, v4: 100 },
  { name: "水", v3: 70, v4: 75 },
  { name: "塩", v3: 2, v4: 2 },
  { name: "ドライイースト", v3: 0.6, v4: 0.4 },
  { name: "はちみつ", v3: null, v4: 3 },
];

const META = [
  { label: "その日の条件", v3: "室温 26℃ ・ 発酵 90 分", v4: "室温 19℃ ・ 発酵 150 分" },
  { label: "気づき", v3: "クラムが詰まり気味。加水を上げたい。", v4: "気泡が大きくなった。次は焼成を 5 分短く。" },
];

const MIN = 150;
const MAX = 1000;

const grams = (ratio: number | null, flour: number) => {
  if (ratio === null) return "—";
  const value = (ratio / 100) * flour;
  return value >= 20 ? String(Math.round(value)) : value.toFixed(1);
};

const percent = (ratio: number | null) => (ratio === null ? "" : `${ratio}%`);

function Cell({
  ratio,
  flour,
  changed,
  delay,
  active,
}: {
  ratio: number | null;
  flour: number;
  changed?: boolean;
  delay: number;
  active: boolean;
}) {
  return (
    <span className="relative flex items-baseline justify-end gap-2 px-[clamp(0.5rem,1.8cqw,0.9rem)] py-[clamp(0.4rem,1.7cqh,0.72rem)]">
      {changed && (
        // 前のバージョンから変わった箇所を塗って強調する
        <motion.span
          aria-hidden
          className="absolute inset-x-0 inset-y-[3px] origin-left bg-accent/[0.12]"
          initial={{ scaleX: 0 }}
          animate={{ scaleX: active ? 1 : 0 }}
          transition={{ duration: 0.9, ease: [0.76, 0, 0.24, 1], delay }}
        />
      )}
      <span className={cn("tabular-nums relative font-medium", changed && "text-accent")}>
        {grams(ratio, flour)}
        {ratio !== null && <span className="ml-0.5 text-[0.78em] font-normal opacity-60">g</span>}
      </span>
      <span className="tabular-nums relative w-[3.4em] text-right text-[0.82em] opacity-55">{percent(ratio)}</span>
    </span>
  );
}

export function InsaporireVisual({ active }: { active: boolean }) {
  const [flour, setFlour] = useState(300);
  const progress = ((flour - MIN) / (MAX - MIN)) * 100;

  return (
    <DemoFrame
      title="Insaporire"
      control={
        <p className={cn(SMALL, "text-right text-sub")}>
          カンパーニュ ・ <span className="font-medium text-ink">v3 と v4 を比較</span>
        </p>
      }
      footer={
        <label className="mb-4 grid grid-cols-[auto_1fr_auto] items-center gap-x-4 text-[clamp(11.5px,1.2cqw,15.5px)]">
          <span className="text-sub">
            スケール
            <span className="ml-2 hidden sm:inline">基準の強力粉を</span>
          </span>
          <input
            type="range"
            className="scale-range"
            min={MIN}
            max={MAX}
            step={10}
            value={flour}
            onChange={(event) => setFlour(Number(event.target.value))}
            aria-label="基準材料（強力粉）の分量"
            aria-valuetext={`${flour} グラム`}
            style={
              {
                "--range-progress": `${progress}%`,
                "--range-fill": "rgb(var(--accent))",
                "--range-track": "rgb(25 23 20 / 0.15)",
              } as React.CSSProperties
            }
          />
          <span className="tabular-nums w-[4.2em] text-right text-[1.9em] font-light leading-none tracking-[-0.02em] text-accent">
            {flour}
            <span className="ml-0.5 text-[0.42em] font-normal tracking-normal">g</span>
          </span>
        </label>
      }
      hint="比率を保ったまま、分量が変わります"
    >
      <div className="text-[clamp(11.5px,2.15cqw,18px)]">
        <div className="grid grid-cols-[1.25fr_1fr_1fr] items-end border-b border-ink/75 pb-2 text-[0.82em] text-sub">
          <span>材料</span>
          <span className="px-[clamp(0.5rem,1.8cqw,0.9rem)] text-right">
            <span className="mr-1.5 text-[1.25em] font-semibold text-ink">v3</span>
            6月12日
          </span>
          <span className="px-[clamp(0.5rem,1.8cqw,0.9rem)] text-right">
            <span className="mr-1.5 text-[1.25em] font-semibold text-accent">v4</span>
            10月3日
          </span>
        </div>

        {ROWS.map((row, i) => (
          <motion.div
            key={row.name}
            className="grid grid-cols-[1.25fr_1fr_1fr] items-center border-b border-ink/10"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: active ? 1 : 0, y: active ? 0 : 10 }}
            transition={{ duration: 0.6, delay: 0.15 + i * 0.07 }}
          >
            <span className="flex items-center gap-2">
              {row.name}
              {row.base && (
                <span className="border border-accent/50 px-1.5 py-0.5 text-[0.72em] leading-none text-accent">
                  基準
                </span>
              )}
            </span>
            <Cell ratio={row.v3} flour={flour} delay={0} active={active} />
            <Cell ratio={row.v4} flour={flour} changed={row.v3 !== row.v4} delay={0.6 + i * 0.1} active={active} />
          </motion.div>
        ))}

        {META.map((item, i) => (
          // 狭いときは見出しを上に出して、2 つのバージョンを左右に並べる
          <motion.div
            key={item.label}
            className="grid grid-cols-2 items-start gap-y-1 border-b border-ink/10 py-[clamp(0.4rem,1.7cqh,0.72rem)] text-[0.86em] leading-relaxed [@container(min-width:520px)]:grid-cols-[1.25fr_1fr_1fr]"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: active ? 1 : 0, y: active ? 0 : 10 }}
            transition={{ duration: 0.6, delay: 0.55 + i * 0.07 }}
          >
            <span className="col-span-2 text-sub [@container(min-width:520px)]:col-span-1">{item.label}</span>
            <span className="pr-3 text-ink/70 [@container(min-width:520px)]:px-[clamp(0.5rem,1.8cqw,0.9rem)]">
              {item.v3}
            </span>
            <span className="text-accent [@container(min-width:520px)]:px-[clamp(0.5rem,1.8cqw,0.9rem)]">
              {item.v4}
            </span>
          </motion.div>
        ))}
      </div>
    </DemoFrame>
  );
}
