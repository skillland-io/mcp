import fs from "node:fs/promises";
import type { Category, IndexSkill, SkillIndex } from "./types.js";

/** The public index: one record per skill with its grade and failed rules, no SKILL.md text. */
export const DEFAULT_INDEX_URL = "https://skillland.io/skills.json";

interface PublicIndex {
  generatedAt: string;
  validator?: string | null;
  total?: number;
  categories?: Category[];
  skills: (Partial<IndexSkill> & { id: string; name: string })[];
}

/** Reads the index from a URL or a local file in the shape of https://skillland.io/skills.json. */
export async function loadIndex(source = DEFAULT_INDEX_URL, { timeoutMs = 30_000 } = {}): Promise<SkillIndex> {
  let raw: string;
  if (/^https?:\/\//.test(source)) {
    const res = await fetch(source, { signal: AbortSignal.timeout(timeoutMs), headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`${source} answered ${res.status} ${res.statusText}`);
    raw = await res.text();
  } else {
    raw = await fs.readFile(source, "utf8");
  }
  return parseIndex(JSON.parse(raw) as PublicIndex);
}

/** Fills in what older copies of the public file leave out. */
export function parseIndex(data: PublicIndex): SkillIndex {
  if (!data || !Array.isArray(data.skills)) throw new Error("Not a Skillland index: no skills array.");
  const skills: IndexSkill[] = data.skills.map((s) => ({
    id: s.id,
    name: s.name,
    source: s.source ?? s.id.split("/").slice(0, 2).join("/"),
    url: s.url ?? `https://skillland.io/skills/${s.id}`,
    repo: s.repo ?? `https://github.com/${s.id.split("/").slice(0, 2).join("/")}`,
    skillUrl: s.skillUrl ?? null,
    purpose: s.purpose ?? "other",
    description: s.description ?? null,
    installs: s.installs ?? 0,
    stars: s.stars ?? null,
    official: Boolean(s.official),
    fromGitHub: s.fromGitHub ?? false,
    score: s.score ?? null,
    grade: s.grade ?? null,
    failedRules: s.failedRules ?? [],
  }));
  const categories = data.categories?.length ? data.categories : [...new Set(skills.map((s) => s.purpose))].sort().map((slug) => ({ slug, label: slug }));
  return { generatedAt: data.generatedAt, validator: data.validator ?? null, total: data.total ?? skills.length, skills, categories };
}
