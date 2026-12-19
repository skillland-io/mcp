import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { RULES } from "@skillland/validator";
import { DEFAULT_SITE_URL, MAX_FILE_CHARS, MAX_FILES, MAX_RESULTS, MAX_TOTAL_CHARS, explainRuleTool, searchSkillsTool, validateTool, type ToolContext } from "./tools.js";
import type { SkillServerOptions } from "./types.js";

export const SERVER_NAME = "skillland";
/** Kept in step with package.json by a test. */
export const SERVER_VERSION = "1.1.1";

/** Every tool only reads: it changes nothing on Skillland's side or the user's. */
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const failure = (e: unknown) => ({ content: [{ type: "text" as const, text: e instanceof Error ? e.message : String(e) }], isError: true });

let installedValidator: string | undefined;
/** The @skillland/validator version next to this package. Its exports don't include package.json, so walk up from its entry file. */
export function findValidatorVersion(): string {
  if (installedValidator) return installedValidator;
  try {
    let dir = path.dirname(createRequire(import.meta.url).resolve("@skillland/validator"));
    for (let i = 0; i < 4; i++, dir = path.dirname(dir)) {
      const file = path.join(dir, "package.json");
      if (!fs.existsSync(file)) continue;
      const pkg = JSON.parse(fs.readFileSync(file, "utf8")) as { name?: string; version?: string };
      if (pkg.name === "@skillland/validator" && pkg.version) return (installedValidator = pkg.version);
    }
  } catch {
    // Bundled hosts may hide node_modules; they can pass validatorVersion instead.
  }
  return "unknown";
}

/**
 * A new MCP server with the three Skillland tools. Connect it to any transport: stdio for a local
 * install (see cli.ts) or Streamable HTTP for a hosted endpoint (see http.ts).
 */
export function createSkillServer(options: SkillServerOptions): McpServer {
  const source = options.index;
  const getIndex = () => (typeof source === "function" ? source() : source);
  const siteUrl = (options.siteUrl ?? DEFAULT_SITE_URL).replace(/\/+$/, "");
  const onTool = options.onTool ?? (() => {});
  const ctx = (): ToolContext => ({
    index: getIndex(),
    siteUrl,
    validatorVersion: options.validatorVersion ?? findValidatorVersion(),
    ruleGuide: options.ruleGuide,
  });

  const index = getIndex();
  const indexed = index ? ` and keeps a scored index of ${index.total.toLocaleString("en-US")} popular skills` : "";
  const server = new McpServer(
    { name: SERVER_NAME, title: "Skillland", version: SERVER_VERSION, websiteUrl: `${siteUrl}/tools/mcp` },
    {
      instructions: `Skillland checks agent skills (SKILL.md files for Claude Code, Codex and Grok Build) with the open @skillland/validator${indexed}. Use validate_skill on a SKILL.md the user is writing, explain_rule for any rule id in a report, and search_skills to find indexed skills and their grades. Grades measure structure against the Agent Skills specification and vendor docs, not whether a skill works.`,
    },
  );

  server.registerTool(
    "validate_skill",
    {
      title: "Validate a SKILL.md",
      description: `Check an agent skill's SKILL.md against the ${RULES.length} Skillland validator rules (Agent Skills specification, Claude Code, Codex and Grok Build docs). Returns a 0-100 score, a grade for each area (Specification, Description, Structure and content, Security) and every finding with its fix and a link to the rule. Use when the user writes, edits or reviews a skill, or asks why a skill doesn't trigger. Pass the other files of the skill folder to also run the folder checks (broken links, scripts, hidden instructions in bundled files).`,
      inputSchema: {
        skill_md: z.string().min(1).max(MAX_FILE_CHARS).describe("The full text of SKILL.md, frontmatter included."),
        folder_name: z.string().max(200).optional().describe("Name of the folder that holds SKILL.md. Checked against the `name` field."),
        files: z
          .record(z.string(), z.string())
          .optional()
          .describe(`Other text files in the skill folder, keyed by path relative to it (for example "scripts/run.py"). Up to ${MAX_FILES} files and ${MAX_TOTAL_CHARS.toLocaleString("en-US")} characters in all.`),
      },
      annotations: { title: "Validate a SKILL.md", ...READ_ONLY },
    },
    async (args) => {
      try {
        const { text: report, grade } = validateTool(args, ctx());
        onTool({ tool: "validate_skill", grade, input: args.files && Object.keys(args.files).length ? "folder" : "skill-md" });
        return text(report);
      } catch (e) {
        return failure(e);
      }
    },
  );

  server.registerTool(
    "explain_rule",
    {
      title: "Explain a validator rule",
      description:
        "Explain one Skillland validator rule: why it exists, how to fix it, a failing and a passing example, the official sources it quotes word for word, and how many indexed skills fail it. Pass a rule id from a report (such as description-no-trigger) or a few words (such as \"allowed-tools\"). With no rule, lists every rule by area.",
      inputSchema: {
        rule: z.string().max(200).optional().describe("A rule id such as description-no-trigger, or words to search the rules for. Leave empty to list all rules."),
      },
      annotations: { title: "Explain a validator rule", ...READ_ONLY },
    },
    async ({ rule }) => {
      try {
        onTool({ tool: "explain_rule" });
        return text(explainRuleTool({ rule }, ctx()));
      } catch (e) {
        return failure(e);
      }
    },
  );

  const categories = index?.categories ?? [];
  const category = categories.length
    ? z.enum(categories.map((c) => c.slug) as [string, ...string[]]).describe(`Only skills in this category: ${categories.map((c) => `${c.slug} (${c.label})`).join(", ")}.`)
    : z.string().max(100).describe("Only skills in this category (a category slug).");

  server.registerTool(
    "search_skills",
    {
      title: "Search the skill index",
      description:
        "Search Skillland's index of popular agent skills for Claude Code, Codex and Grok Build. Each result has the skill's score and grade, category, install count, the rules it fails and links to its Skillland report and source. Use when the user looks for a skill for a task or wants to compare skills or see how a known skill scores.",
      inputSchema: {
        query: z.string().max(200).optional().describe("Words to match in the skill's name, repo or description, or an exact owner/repo/skill id. Leave empty to browse."),
        category: category.optional(),
        min_grade: z.enum(["A", "B", "C", "D", "F"]).optional().describe("Only skills graded this or better."),
        official_only: z.boolean().optional().describe("Only skills published by the tool's own company."),
        sort: z.enum(["installs", "score"]).optional().describe("Order after relevance: most installs (default) or highest score."),
        limit: z.number().int().min(1).max(MAX_RESULTS).optional().describe(`How many skills to return, 1-${MAX_RESULTS}. Default 10.`),
      },
      annotations: { title: "Search the skill index", ...READ_ONLY },
    },
    async (args) => {
      try {
        const current = getIndex();
        if (!current) return failure(new Error(`The skill index couldn't be loaded, so search is unavailable. validate_skill and explain_rule still work. Browse the index at ${siteUrl}/skills.`));
        const { text: result, matched } = searchSkillsTool(args, current);
        onTool({ tool: "search_skills", query: args.query?.trim() || undefined, matched });
        return text(result);
      } catch (e) {
        return failure(e);
      }
    },
  );

  return server;
}
