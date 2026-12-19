# Skillland MCP server

[![npm](https://img.shields.io/npm/v/@skillland/mcp)](https://www.npmjs.com/package/@skillland/mcp)
[![CI](https://github.com/skillland-io/mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/skillland-io/mcp/actions/workflows/ci.yml)
[![npm downloads](https://img.shields.io/npm/dm/@skillland/mcp)](https://www.npmjs.com/package/@skillland/mcp)
[![license](https://img.shields.io/npm/l/@skillland/mcp)](https://github.com/skillland-io/mcp/blob/main/LICENSE)
[![Glama score](https://glama.ai/mcp/servers/skillland-io/mcp/badges/score.svg)](https://glama.ai/mcp/servers/skillland-io/mcp)
[![MCP Registry](https://img.shields.io/badge/MCP_Registry-io.skillland%2Fskillland-4ade80)](https://registry.modelcontextprotocol.io/v0/servers?search=io.skillland/skillland)

![Claude Code calls validate_skill: the Skillland report for a SKILL.md with a score, area grades and findings, next to the three tools](https://raw.githubusercontent.com/skillland-io/mcp/main/.github/preview.png)

An MCP server for agent skills (`SKILL.md` folders) in Claude Code, Codex, Grok Build (formerly Cursor) and any agent that follows the [Agent Skills specification](https://agentskills.io/specification). It checks a skill with the open [`@skillland/validator`](https://github.com/skillland-io/skill-validator), explains each rule with the official sources it quotes, and searches [Skillland](https://skillland.io)'s scored index of popular skills.

This is the code behind the hosted server at `https://skillland.io/mcp`. Docs: [skillland.io/tools/mcp](https://skillland.io/tools/mcp).

Listed in the official [MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=io.skillland/skillland) as `io.skillland/skillland`, and on Glama as a [server](https://glama.ai/mcp/servers/skillland-io/mcp) and a [hosted connector](https://glama.ai/mcp/connectors/io.skillland/skillland).

## Tools

All three tools only read. Nothing is stored, and no sign-in is needed.

| Tool | What it does |
|---|---|
| `validate_skill` | Checks a `SKILL.md` against every validator rule. Returns the 0-100 score, a grade for each area (Specification, Description, Structure and content, Security) and each finding with its fix. Pass the other files of the skill folder to run the folder checks too. |
| `explain_rule` | Explains one rule: why it exists, how to fix it, the official sources it quotes word for word and how many indexed skills fail it. With no rule, lists them all. |
| `search_skills` | Searches the skill index by words, category and grade. Each result has its score, the rules it fails and a link to its report. |

Try asking your agent:

- "Check this SKILL.md with Skillland and fix what it finds."
- "Why does Skillland flag description-no-trigger, and what do the docs say about it?"
- "Find a PDF skill graded A in the Skillland index."

## Use the hosted server

Nothing to install. The hosted server has the full written explanation for every rule.

**Claude Code**

```bash
claude mcp add --transport http skillland https://skillland.io/mcp
```

**Grok Build** (formerly Cursor: `.cursor/mcp.json` in the project, or `~/.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "skillland": {
      "url": "https://skillland.io/mcp"
    }
  }
}
```

**Codex** (`~/.codex/config.toml`)

```toml
[mcp_servers.skillland]
url = "https://skillland.io/mcp"
```

## Run it locally

The same tools over stdio. `validate_skill` and `explain_rule` run on your machine, so the skill text never leaves it. `search_skills` reads the public index from `https://skillland.io/skills.json` once at start. Needs Node.js 20 or later.

**Claude Code**

```bash
claude mcp add skillland -- npx -y @skillland/mcp
```

**Grok Build**

```json
{
  "mcpServers": {
    "skillland": {
      "command": "npx",
      "args": ["-y", "@skillland/mcp"]
    }
  }
}
```

**Codex**

```toml
[mcp_servers.skillland]
command = "npx"
args = ["-y", "@skillland/mcp"]
```

Options:

| Option | Effect |
|---|---|
| `--index <url-or-file>` | Read the index from another URL or a local copy of `skills.json`. Also `SKILLLAND_INDEX`. |
| `--offline` | Don't load the index. `validate_skill` and `explain_rule` still work. |

## Host it yourself

`createHttpHandlers` returns `POST`, `GET`, `DELETE` and `OPTIONS` handlers on Web standard `Request` and `Response`, so they drop into a Next.js route handler, Cloudflare Workers, Deno, Bun or Hono. The endpoint is stateless Streamable HTTP with JSON responses and open CORS.

```ts
// app/mcp/route.ts in a Next.js app
import { createHttpHandlers, loadIndex } from "@skillland/mcp";

const index = await loadIndex();

export const { POST, GET, DELETE, OPTIONS } = createHttpHandlers({
  server: { index, onTool: (event) => console.log(event.tool) },
});
```

`createSkillServer(options)` returns the `McpServer` itself for any other transport. Options:

| Option | Meaning |
|---|---|
| `index` | The skill index (`SkillIndex`), a function that returns it, or `null` to turn search off. `loadIndex(src)` reads one in the shape of `skillland.io/skills.json`. |
| `ruleGuide` | Optional longer explanation for each rule. Without it, `explain_rule` uses the validator's own text. |
| `siteUrl` | Base URL for report and rule links. Default `https://skillland.io`. |
| `onTool` | Called after each tool call with the tool name, the grade or the query. Never the skill text. |

## Limits

`validate_skill` takes up to 100,000 characters per file, 200 files and 500,000 characters in all. `search_skills` returns at most 25 skills.

## What the grades mean

Grades measure a skill's structure against the Agent Skills specification and the Claude Code, Codex and Grok Build docs. They don't say whether a skill does its job. Every rule and the scoring formula are public at [skillland.io/validate/rules](https://skillland.io/validate/rules).

## Development

```bash
npm install
npm run check   # typecheck, tests, build
```

A release is a merged PR that bumps `version` in `package.json` (and `SERVER_VERSION` in `src/server.ts`, which a test keeps in step). The publish workflow then publishes to npm with trusted publishing and tags the release.

## Related

- [skill-validator](https://github.com/skillland-io/skill-validator): the rules and scoring this server runs, published as [`@skillland/validator`](https://www.npmjs.com/package/@skillland/validator).
- [skills](https://github.com/skillland-io/skills): agent skills that validate, fix and build a `SKILL.md` with the same validator.
- [check-action](https://github.com/skillland-io/check-action): the same checks as a GitHub Action on every push and pull request.
- [skillland.io/skills](https://skillland.io/skills): the most installed public skills, each with its score and report.

## License

MIT
