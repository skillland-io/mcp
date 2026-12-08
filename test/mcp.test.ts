import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { RULES } from "@skillland/validator";
import { INDEX } from "./fixture.js";
import { SERVER_VERSION, createHttpHandlers, explainRuleTool, findRules, findValidatorVersion, searchSkills, searchSkillsTool, validateTool, type ToolEvent } from "../src/index.js";

const ctx = { index: INDEX, siteUrl: "https://skillland.io", validatorVersion: "0.10.1" };

const GOOD = `---
name: release-notes
description: Writes release notes from merged pull requests. Use when the user asks for release notes or a changelog entry.
---

# Release notes

1. List the pull requests merged since the last tag.
2. Group them by type.
3. Write one line per change.
`;

const events: ToolEvent[] = [];
const { POST, GET, OPTIONS } = createHttpHandlers({ server: { index: INDEX, onTool: (e) => events.push(e) } });

async function rpc(method: string, params: unknown = {}, id = 1) {
  const res = await POST(
    new Request("https://skillland.io/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "Mcp-Protocol-Version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    }),
  );
  return { status: res.status, headers: res.headers, body: (await res.json()) as { result?: Record<string, unknown>; error?: unknown } };
}

describe("validate_skill", () => {
  it("returns the validator's report with area grades", () => {
    const { text, grade } = validateTool({ skill_md: GOOD, folder_name: "release-notes" }, ctx);
    expect(grade).toBe("A");
    expect(text).toContain("Skillland report: release-notes");
    expect(text).toContain("| Description |");
    expect(text).toContain("@skillland/validator 0.10.1");
  });

  it("reports a missing trigger with a link to the rule", () => {
    const { text } = validateTool({ skill_md: GOOD.replace(" Use when the user asks for release notes or a changelog entry.", "") }, ctx);
    expect(text).toContain("https://skillland.io/validate/rules/description-no-trigger");
  });

  it("refuses too many files", () => {
    const files = Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`f${i}.md`, "x"]));
    expect(() => validateTool({ skill_md: GOOD, files }, ctx)).toThrow(/at most 200/);
  });

  it("refuses more than 500,000 characters in all", () => {
    const files = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`f${i}.md`, "x".repeat(90_000)]));
    expect(() => validateTool({ skill_md: GOOD, files }, ctx)).toThrow(/limit is 500,000/);
  });
});

describe("explain_rule", () => {
  it("explains a rule with its sources and index count", () => {
    const text = explainRuleTool({ rule: "description-no-trigger" }, ctx);
    expect(text).toContain("`description-no-trigger`");
    expect(text).toContain("## Sources");
    expect(text).toContain("2 of 3 scored skills fail this rule (snapshot 2026-12-07)");
  });

  it("uses a written guide when the host has one", () => {
    const text = explainRuleTool(
      { rule: "description-no-trigger" },
      { ...ctx, ruleGuide: () => ({ whyHeading: "Why", fixHeading: "Fix", why: "WRITTEN WHY", fix: "WRITTEN FIX", written: true }) },
    );
    expect(text).toContain("WRITTEN WHY");
    expect(text).not.toContain("Fails:");
  });

  it("leaves out the count without an index", () => {
    expect(explainRuleTool({ rule: "description-no-trigger" }, { ...ctx, index: null })).not.toContain("scored skills fail");
  });

  it("lists every rule when empty", () => {
    const text = explainRuleTool({}, ctx);
    for (const r of RULES) expect(text).toContain(`\`${r.id}\``);
  });

  it("finds rules by words", () => {
    expect(findRules("name format").map((r) => r.id)).toContain("name-format");
    expect(explainRuleTool({ rule: "zzzz-nothing" }, ctx)).toContain("No rule matches");
  });
});

describe("search_skills", () => {
  it("puts an exact name first", () => {
    expect(searchSkills(INDEX, { query: "pdf" }).skills.map((s) => s.name)).toEqual(["pdf", "pdf-tables"]);
  });

  it("applies grade, category and official filters", () => {
    expect(searchSkills(INDEX, { min_grade: "B" }).skills.map((s) => s.name)).toEqual(["find-skills", "pdf"]);
    expect(searchSkills(INDEX, { category: "documents", official_only: true }).skills.map((s) => s.name)).toEqual(["pdf"]);
    expect(searchSkills(INDEX, { limit: 1 }).skills).toHaveLength(1);
  });

  it("formats results with report links, labels and stars for GitHub skills", () => {
    const { text, matched } = searchSkillsTool({ query: "pdf" }, INDEX);
    expect(matched).toBe(2);
    expect(text).toContain("Report: https://skillland.io/skills/anthropics/skills/pdf");
    expect(text).toContain("Source: https://github.com/anthropics/skills/tree/main/skills/pdf");
    expect(text).toContain("· Documents ·");
    expect(text).toContain("1,200 GitHub stars");
    expect(text).toContain("`description-no-trigger`, `name-format`");
  });
});

describe("the HTTP endpoint", () => {
  it("initializes and lists three read-only tools", async () => {
    const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    expect(init.status).toBe(200);
    expect(init.headers.get("access-control-allow-origin")).toBe("*");
    expect(init.body.result?.serverInfo).toMatchObject({ name: "skillland", version: SERVER_VERSION });

    const list = await rpc("tools/list");
    const tools = list.body.result?.tools as { name: string; annotations: { readOnlyHint: boolean; destructiveHint: boolean } }[];
    expect(tools.map((t) => t.name).sort()).toEqual(["explain_rule", "search_skills", "validate_skill"]);
    for (const t of tools) expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  });

  it("runs tool calls and reports them to onTool", async () => {
    events.length = 0;
    const call = await rpc("tools/call", { name: "validate_skill", arguments: { skill_md: GOOD } });
    expect((call.body.result?.content as { text: string }[])[0]?.text).toContain("Score:");
    await rpc("tools/call", { name: "search_skills", arguments: { query: "pdf", category: "documents" } });
    expect(events).toEqual([
      { tool: "validate_skill", grade: "A", input: "skill-md" },
      { tool: "search_skills", query: "pdf", matched: 2 },
    ]);
  });

  it("says search is off when the index is missing", async () => {
    const offline = createHttpHandlers({ server: { index: null } });
    const res = await offline.POST(
      new Request("https://skillland.io/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "Mcp-Protocol-Version": "2025-06-18" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search_skills", arguments: {} } }),
      }),
    );
    const body = (await res.json()) as { result: { isError: boolean; content: { text: string }[] } };
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0]?.text).toContain("validate_skill and explain_rule still work");
  });

  it("sends browsers to the docs page and answers preflight", () => {
    const res = GET(new Request("https://skillland.io/mcp", { headers: { Accept: "text/html" } }));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://skillland.io/tools/mcp");
    expect(GET(new Request("https://skillland.io/mcp", { headers: { Accept: "text/event-stream" } })).status).toBe(405);
    expect(OPTIONS().status).toBe(204);
  });
});

describe("package", () => {
  it("keeps SERVER_VERSION in step with package.json", () => {
    expect(SERVER_VERSION).toBe(JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")).version);
  });

  it("finds the installed validator version", () => {
    expect(findValidatorVersion()).toMatch(/^\d+\.\d+\.\d+/);
  });
});
