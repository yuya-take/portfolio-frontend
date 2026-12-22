/**
 * yuya-claude-code の pack。依存関係と中身の数は、配布元の packs/<pack>/ に合わせている。
 * 並びは配布元の一覧（.claude-plugin/marketplace.json）と同じ。
 */

export type PackName = "core" | "review" | "dev-flow" | "python" | "frontend" | "expo" | "rust" | "writing";

export type Pack = {
  name: PackName;
  needs: PackName[];
  items: string;
  skills: number;
  agents: number;
  rules: number;
  hooks: number;
};

export const PACKS: Pack[] = [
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
    name: "expo",
    needs: ["core"],
    items: "/sim-check、Jest と配信の rules",
    skills: 1,
    agents: 0,
    rules: 2,
    hooks: 0,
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
  { name: "writing", needs: [], items: "/deslop、文章の rule", skills: 1, agents: 0, rules: 1, hooks: 0 },
];

/** 選んだ pack に、依存する pack をたどって足す */
export const withNeeds = (chosen: PackName[]) => {
  const all = new Set<PackName>();
  const add = (name: PackName) => {
    if (all.has(name)) return;
    all.add(name);
    for (const need of PACKS.find((pack) => pack.name === name)?.needs ?? []) add(need);
  };
  chosen.forEach(add);
  return all;
};
