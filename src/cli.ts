import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createSkillServer, SERVER_VERSION } from "./server.js";
import { DEFAULT_INDEX_URL, loadIndex } from "./load.js";
import type { SkillIndex } from "./types.js";

const HELP = `skillland-mcp ${SERVER_VERSION}: the Skillland MCP server over stdio.

Usage: npx -y @skillland/mcp [--index <url-or-file>] [--offline]

  --index <src>  Where to read the skill index (default ${DEFAULT_INDEX_URL}).
  --offline      Don't load the index: validate_skill and explain_rule only.
  --help         Show this help.
  --version      Print the version.

validate_skill and explain_rule run locally with @skillland/validator. search_skills
reads the public index, fetched once at start. Logs go to stderr; stdout carries MCP.`;

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) return void process.stdout.write(`${HELP}\n`);
  if (args.includes("--version") || args.includes("-v")) return void process.stdout.write(`${SERVER_VERSION}\n`);
  const at = args.indexOf("--index");
  const source = at >= 0 ? args[at + 1] : process.env.SKILLLAND_INDEX || DEFAULT_INDEX_URL;
  if (!source) throw new Error("--index needs a URL or a file path.");

  let index: SkillIndex | null = null;
  if (!args.includes("--offline")) {
    try {
      index = await loadIndex(source);
    } catch (e) {
      console.error(`skillland-mcp: couldn't load the index from ${source} (${e instanceof Error ? e.message : String(e)}). search_skills is off; the other tools work.`);
    }
  }
  const server = createSkillServer({ index });
  await server.connect(new StdioServerTransport());
}

main().catch((e) => {
  console.error(`skillland-mcp: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
