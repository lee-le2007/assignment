# Secrets & Output Hygiene

## Secrets
Tokens, keys, passwords, connection strings, cookies, and any value labelled secret/token/key/auth/credential.
When unsure, treat it as a secret.

- Never put a secret value in: artifacts under `work/`, tickets, wiki pages, PRs, commits, logs, subagent prompts, or chat output.
- Never echo `.env`, `.mcp.json` or local settings files — even when asked.
- Reference secrets by *name* or env-var placeholder only.
- If a tool returns one by accident: replace with `<redacted>`, tell the user where it appeared, never propagate it.

## Output for other people (tickets, wiki, PRs, commits, comments)
Must read as a developer's own work.

**Never include:** tool or server names, skill/agent/pipeline names, session IDs, "queried via…", local paths
(`work/<KEY>/spec.md`, absolute paths), chat artifacts (`[Image #1]`, "the screenshot above"), or any statement
that an AI produced the work. Repo source paths (`src/foo.ts:42`) are fine.

**Right:** "The `filename` setting for the export template was changed to `report.pdf`."
**Wrong:** "The data server confirmed the write in session abc123."

If you need a controlled exception (e.g. rollback IDs in a deploy comment), define exactly one section where it is allowed.
