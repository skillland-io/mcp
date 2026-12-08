import { AREAS, RULES, RULES_BY_ID, reportToMarkdown, validateSkill, type Grade, type Rule } from "@skillland/validator";
import type { IndexSkill, RuleGuide, SkillIndex } from "./types.js";

/**
 * The work behind the three tools. Each function returns the Markdown text the tool sends back,
 * so the tests can check it without a transport. Every check comes from @skillland/validator:
 * nothing here grades a skill on its own.
 */

export const DEFAULT_SITE_URL = "https://skillland.io";

/**
 * Input caps. The largest SKILL.md in the index is about 61 KB, so 100,000 characters leaves room
 * while keeping one call cheap: a hosted endpoint takes text from anyone.
 */
export const MAX_FILE_CHARS = 100_000;
export const MAX_FILES = 200;
/** All files together, SKILL.md included. */
export const MAX_TOTAL_CHARS = 500_000;
export const MAX_RESULTS = 25;

/** What the tools read besides their arguments. */
export interface ToolContext {
  index: SkillIndex | null;
  siteUrl: string;
  validatorVersion: string;
  ruleGuide?: (rule: Rule) => RuleGuide | undefined;
}

const n = (x: number) => x.toLocaleString("en-US");

export interface ValidateArgs {
  skill_md: string;
  folder_name?: string;
  files?: Record<string, string>;
}

/** Runs the validator and returns its Markdown report plus the grade. */
export function validateTool({ skill_md, folder_name, files }: ValidateArgs, ctx: Pick<ToolContext, "siteUrl" | "validatorVersion">): { text: string; grade: Grade } {
  const entries = Object.entries(files ?? {});
  if (entries.length > MAX_FILES) throw new Error(`Send at most ${MAX_FILES} files; got ${entries.length}.`);
  for (const [name, text] of entries) {
    if (text.length > MAX_FILE_CHARS) throw new Error(`\`${name}\` is over ${n(MAX_FILE_CHARS)} characters.`);
  }
  const total = entries.reduce((sum, [, text]) => sum + text.length, skill_md.length);
  if (total > MAX_TOTAL_CHARS) throw new Error(`The files add up to ${n(total)} characters; the limit is ${n(MAX_TOTAL_CHARS)}.`);
  const folder = folder_name?.trim() || undefined;
  const report = validateSkill({
    skillMd: skill_md,
    folderName: folder,
    files: entries.length ? Object.fromEntries(entries.map(([k, v]) => [k.replace(/\\/g, "/").replace(/^\.\//, ""), v])) : undefined,
  });
  const lines = [reportToMarkdown(report, folder)];
  if (!folder) lines.push("", "Pass `folder_name` to also check that the name matches the skill's folder.");
  lines.push(
    "",
    `Checked by @skillland/validator ${ctx.validatorVersion}. The score measures structure against the Agent Skills specification and vendor docs, not whether the skill does its job. Paste the same file at ${ctx.siteUrl}/validate for the full report.`,
  );
  return { text: lines.join("\n"), grade: report.grade };
}

const areaLabel = (rule: Rule) => AREAS.find((a) => a.id === rule.category)?.label ?? rule.category;

/** Rules whose id, title or summary contains every word of the query. */
export function findRules(query: string): Rule[] {
  const q = query.trim().toLowerCase().replace(/^\/?validate\/rules\//, "");
  if (!q) return [];
  if (RULES_BY_ID[q]) return [RULES_BY_ID[q]!];
  const words = q.split(/[^a-z0-9]+/).filter(Boolean);
  return RULES.filter((r) => {
    const hay = `${r.id} ${r.title} ${r.problem} ${r.summary}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

function ruleList(rules: Rule[]): string {
  return AREAS.map((area) => {
    const own = rules.filter((r) => r.category === area.id);
    if (!own.length) return "";
    return [`## ${area.label}`, "", ...own.map((r) => `- \`${r.id}\` (${r.severity}): ${r.title}`), ""].join("\n");
  })
    .filter(Boolean)
    .join("\n");
}

/** How many scored skills fail each rule, cached per index object. */
const hitCache = new WeakMap<SkillIndex, { scored: number; hits: Map<string, number> }>();
function ruleHits(index: SkillIndex) {
  let cached = hitCache.get(index);
  if (!cached) {
    const hits = new Map<string, number>();
    let scored = 0;
    for (const s of index.skills) {
      if (!s.grade) continue;
      scored += 1;
      for (const id of new Set(s.failedRules)) hits.set(id, (hits.get(id) ?? 0) + 1);
    }
    cached = { scored, hits };
    hitCache.set(index, cached);
  }
  return cached;
}

function ruleDetail(rule: Rule, ctx: ToolContext): string {
  const guide = ctx.ruleGuide?.(rule) ?? { whyHeading: rule.whyHeading, fixHeading: rule.fixHeading, why: rule.why, fix: rule.fix, written: false };
  const lines = [
    `# ${rule.title} (\`${rule.id}\`)`,
    "",
    `Severity: ${rule.severity}. Area: ${areaLabel(rule)}.${rule.needsFolder ? " Runs only when the whole skill folder is checked." : ""}`,
    "",
    rule.summary,
    "",
    `## ${guide.whyHeading}`,
    "",
    guide.why,
    "",
    `## ${guide.fixHeading}`,
    "",
    guide.fix,
    "",
    // A written guide carries its own example; the validator's short text doesn't.
    ...(guide.written ? [] : ["Fails:", "", "```markdown", rule.bad, "```", "", "Passes:", "", "```markdown", rule.good, "```", ""]),
    "## Sources",
    "",
    ...rule.sources.map((s) => `- [${s.label}](${s.url}): "${s.quote}"`),
  ];
  if (rule.ourCall) lines.push("", `Skillland's call (the part the sources leave open): ${rule.ourCall}`);
  if (ctx.index) {
    const { scored, hits } = ruleHits(ctx.index);
    lines.push("", `In the Skillland index, ${n(hits.get(rule.id) ?? 0)} of ${n(scored)} scored skills fail this rule (snapshot ${ctx.index.generatedAt}).`);
  }
  lines.push("", `Rule page: ${ctx.siteUrl}/validate/rules/${rule.id}`);
  return lines.join("\n");
}

/** One rule in full, a short list when the query matches several, or every rule when it's empty. */
export function explainRuleTool({ rule }: { rule?: string }, ctx: ToolContext): string {
  if (!rule?.trim()) {
    return [`# ${RULES.length} Skillland validator rules`, "", ruleList(RULES), `Ask again with a rule id for its full explanation. All rules: ${ctx.siteUrl}/validate/rules`].join("\n");
  }
  const found = findRules(rule);
  if (found.length === 1) return ruleDetail(found[0]!, ctx);
  if (!found.length) return [`No rule matches "${rule.trim()}". These are all ${RULES.length} rules:`, "", ruleList(RULES)].join("\n");
  return [`${found.length} rules match "${rule.trim()}". Ask again with one id:`, "", ruleList(found)].join("\n");
}

export interface SearchArgs {
  query?: string;
  category?: string;
  min_grade?: Grade;
  official_only?: boolean;
  sort?: "installs" | "score";
  limit?: number;
}

const GRADE_ORDER: Grade[] = ["A", "B", "C", "D", "F"];
const skillIdOf = (s: IndexSkill) => s.id.slice(s.id.lastIndexOf("/") + 1);

function relevance(s: IndexSkill, q: string, words: string[]): number {
  if (!words.length) return 0;
  const name = s.name.toLowerCase();
  if (name === q || skillIdOf(s).toLowerCase() === q || s.id.toLowerCase() === q) return 3;
  const hay = `${s.id} ${s.name} ${s.description ?? ""}`.toLowerCase();
  if (!words.every((w) => hay.includes(w))) return -1;
  return words.every((w) => name.includes(w) || s.source.toLowerCase().includes(w)) ? 2 : 1;
}

/** Skills from the index that match every word of the query, best match first, then by installs or score. */
export function searchSkills(index: SkillIndex, { query = "", category, min_grade, official_only, sort = "installs", limit = 10 }: SearchArgs): { skills: IndexSkill[]; matched: number } {
  const q = query.trim().toLowerCase();
  const words = q.split(/[^a-z0-9]+/).filter(Boolean);
  const maxGrade = min_grade ? GRADE_ORDER.indexOf(min_grade) : -1;
  const hits = index.skills
    .filter((s) => (!category || s.purpose === category) && (!official_only || s.official))
    .filter((s) => maxGrade < 0 || (s.grade && GRADE_ORDER.indexOf(s.grade) <= maxGrade))
    .map((s) => ({ s, r: relevance(s, q, words) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => b.r - a.r || (sort === "score" ? (b.s.score ?? -1) - (a.s.score ?? -1) : 0) || b.s.installs - a.s.installs);
  return { skills: hits.slice(0, Math.min(Math.max(1, limit), MAX_RESULTS)).map((x) => x.s), matched: hits.length };
}

const shorten = (text: string, max = 280) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
/** Notes don't lower the score, so they aren't listed as failures. */
const isFailure = (id: string) => RULES_BY_ID[id]?.severity !== "note";

export function searchSkillsTool(args: SearchArgs, index: SkillIndex): { text: string; matched: number } {
  const { skills, matched } = searchSkills(index, args);
  const label = (slug: string) => index.categories.find((c) => c.slug === slug)?.label ?? slug;
  if (!skills.length) {
    return {
      text: `No skill in the Skillland index matches. The index holds ${n(index.total)} skills (snapshot ${index.generatedAt}). Try fewer words or drop a filter.`,
      matched,
    };
  }
  const lines = [
    `${n(matched)} of ${n(index.total)} indexed skills match; showing ${skills.length}. Snapshot ${index.generatedAt}, scored by @skillland/validator ${index.validator ?? "unknown"}. Install counts come from skills.sh.`,
    "",
  ];
  for (const s of skills) {
    const failed = [...new Set(s.failedRules.filter(isFailure))];
    lines.push(
      `## ${s.name} (${s.source})`,
      "",
      `- Grade: ${s.grade ? `${s.grade} (${s.score}/100)` : "not scored"}${s.official ? " · official" : ""} · ${label(s.purpose)} · ${s.fromGitHub ? `${n(s.stars ?? 0)} GitHub stars` : `${n(s.installs)} installs`}`,
      `- Report: ${s.url}`,
      `- Source: ${s.skillUrl ?? s.repo}`,
    );
    if (s.description) lines.push(`- Description: ${shorten(s.description.replace(/\s+/g, " "))}`);
    if (failed.length) lines.push(`- Failed rules: ${failed.map((id) => `\`${id}\``).join(", ")}`);
    lines.push("");
  }
  lines.push("Grades measure the SKILL.md structure against the spec and vendor docs, not whether a skill works. Use explain_rule for any failed rule.");
  return { text: lines.join("\n"), matched };
}
