/** Insaporire の、分量の換算と手順の差分。アプリの src/domain（ratio.ts・format.ts・steps.ts）と同じ式。 */

/** 小数 digits 桁に丸める。4.1 × 750 ÷ 500 = 6.1499… のような誤差を、丸める前に落とす */
const roundTo = (n: number, digits: number) => {
  const scale = 10 ** digits;
  return Math.round(Number((n * scale).toPrecision(12))) / scale;
};

/** 換算した分量の丸め方。100 g 以上は整数、100 g 未満は小数 1 桁（1.5 g のイーストを 2 g にしない） */
export const roundScaled = (n: number) => (n >= 100 ? Math.round(n) : roundTo(n, 1));

/** 1552 → 1,552、6.0 → 6 */
export const formatNumber = (n: number) => {
  const [int, frac] = String(roundTo(n, 3)).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return frac ? `${grouped}.${frac}` : grouped;
};

/** 1 行を 1 手順として分ける。空の行は落とす */
export const splitSteps = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

type StepDiff = { kind: "same" | "removed" | "added"; text: string; a: number; b: number };

/**
 * 手順 a → b の差分。行単位の最長共通部分列で、文字が同じ手順を対応させる。
 * 書き換えた手順は、無くした手順と足した手順の組になる
 */
export function diffSteps(a: readonly string[], b: readonly string[]): StepDiff[] {
  // lcs[i][j] は、a の i 番目から後ろと b の j 番目から後ろの、共通部分列の長さ
  const lcs = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const result: StepDiff[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      result.push({ kind: "same", text: a[i], a: i++, b: j++ });
    } else if (j >= b.length || (i < a.length && lcs[i + 1][j] >= lcs[i][j + 1])) {
      result.push({ kind: "removed", text: a[i], a: i++, b: -1 });
    } else {
      result.push({ kind: "added", text: b[j], a: -1, b: j++ });
    }
  }
  return result;
}

export type StepCell = { text: string; index: number };
export type StepRow = { left: StepCell | null; right: (StepCell & { changed: boolean }) | null };

/** 差分を左右 2 列にそろえる。同じ手順にはさまれた変更は、上から順に同じ行へ並べる */
export function alignSteps(diff: readonly StepDiff[]): StepRow[] {
  const rows: StepRow[] = [];
  let removed: StepCell[] = [];
  let added: StepCell[] = [];
  const flush = () => {
    for (let k = 0; k < Math.max(removed.length, added.length); k++) {
      const right = added[k];
      rows.push({ left: removed[k] ?? null, right: right ? { ...right, changed: true } : null });
    }
    removed = [];
    added = [];
  };
  for (const d of diff) {
    if (d.kind === "removed") removed.push({ text: d.text, index: d.a });
    else if (d.kind === "added") added.push({ text: d.text, index: d.b });
    else {
      flush();
      rows.push({ left: { text: d.text, index: d.a }, right: { text: d.text, index: d.b, changed: false } });
    }
  }
  flush();
  return rows;
}
