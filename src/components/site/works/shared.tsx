export type Rgb = readonly [number, number, number];

export const cn = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

export const mixRgb = (from: Rgb, to: Rgb, t: number): string => {
  const k = Math.min(1, Math.max(0, t));
  return `rgb(${from.map((channel, i) => Math.round(channel + (to[i] - channel) * k)).join(" ")})`;
};

/** デモの中の小さい文字（見出しの右、注記）の大きさ */
export const SMALL = "text-[clamp(11px,1.12cqw,14.5px)]";

/**
 * デモの枠。どのデモも、上に名前と操作、下に注記を同じ位置・同じ大きさで置く。
 * 色は ink / sub / accent だけを使う（面の色は globals.css の .sheet が持つ）。
 */
export function DemoFrame({
  title,
  control,
  footer,
  hint,
  children,
}: {
  title: string;
  /** 見出しの右に置く操作や状態 */
  control?: React.ReactNode;
  /** 注記のすぐ上に置く操作 */
  footer?: React.ReactNode;
  /** 触り方のひとこと */
  hint: string;
  children: React.ReactNode;
}) {
  return (
    // 上下の余白は、横長の面で中身の高さを削らないよう、面の高さにも合わせる
    <div className="flex h-full flex-col justify-between px-[clamp(1.1rem,4.5cqw,2.75rem)] py-[clamp(1.1rem,min(4.5cqw,6cqh),2.75rem)] text-ink">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[clamp(1.05rem,2.5cqw,1.5rem)] font-semibold leading-none tracking-[-0.01em]">
          {title}
        </span>
        {control}
      </div>
      {children}
      <div>
        {footer}
        {/* デモが実際の画面ではなく、考え方の再現であることを示す一行 */}
        <p className="flex items-center justify-between gap-4 text-[clamp(10.5px,1.05cqw,13px)] text-sub">
          <span>コンセプトデモ</span>
          <span>{hint}</span>
        </p>
      </div>
    </div>
  );
}

/** 選択肢が横に並ぶ切り替え */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <fieldset className="flex min-w-0 items-center border border-ink/20">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === value}
          onClick={() => onChange(option)}
          className={cn(
            SMALL,
            "px-3 py-2 leading-none transition-colors duration-300",
            option === value ? "bg-ink text-white" : "text-sub hover:text-ink",
          )}
        >
          {option}
        </button>
      ))}
    </fieldset>
  );
}
