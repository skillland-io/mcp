# Changelog

## 1.2.0 (2026-12-19)

- Uses `@skillland/validator` 0.12.0 (64 rules, new `misspelled-field`). `validate_skill` and `explain_rule` follow its rule changes.
- Cursor is now Grok Build in tool descriptions and the README. Grok Build still reads `.cursor/mcp.json`.

## 1.1.1 (2026-12-08)

- First release published from GitHub Actions with npm trusted publishing, so the package carries a provenance statement that links it to this repo's source and build.

## 1.1.0 (2026-12-08)

First release as a package. The same server has run at https://skillland.io/mcp since December 1, 2026 (version 1.0.0 there).

- `createSkillServer` with the three read-only tools: `validate_skill`, `explain_rule`, `search_skills`.
- `createHttpHandlers` for a stateless Streamable HTTP endpoint on Web standard `Request`/`Response`.
- `skillland-mcp` command (`npx -y @skillland/mcp`): the server over stdio, with the index read from https://skillland.io/skills.json.
