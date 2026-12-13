# Subagent Safety

- **A1** Every dispatch prompt cites `secrets-and-output.md` and `data-and-env-safety.md`; code-writing dispatches also cite `code-quality.md`.
- **A2** Subagents are read-only by default. The tool whitelist in each agent file leaves out Edit and Write; `Bash` stays
  so they can run tests, so read-only shell use is held by the prompt, not the whitelist.
  Verification uses the `checker` agent, never a general-purpose agent.
- **A3** A positive verdict is a hypothesis: re-read the file, re-run the check, before acting on it.
- **A4** Subagents end with a fenced JSON block (schema below). Prose without JSON = dispatch failed.
- **A5** On `FAIL` / `BLOCKED`: add context or split the task, or escalate. Never re-dispatch unchanged, never downgrade a FAIL.
- **A6** Subagents never dispatch subagents.
- **A7** Dispatch prompts are self-contained: role, full task, inputs (inline), output schema.
- **A8** Never put a secret value in a dispatch prompt.

## Shared verdict schema

```json
{
  "verdict": "PASS | WARN | FAIL",
  "checks": [
    { "id": "Q1", "status": "pass | fail | n/a", "evidence": "file:line or quoted value", "fix": "what to change" }
  ],
  "blocking": ["Q3"],
  "summary": "one sentence"
}
```

## Exception: write-capable coder subagents (`.claude/agents/*-coder.md`)
The one approved write-capable role. A coder:
- is dispatched by `/apply` for **one task part** in its stack; a multi-stack task is split, one coder per part;
- edits only the files of that part, never commits or pushes, never writes data or external systems;
- runs the knowledge gate itself before its first edit and reports every file it changed in its JSON report.

The coordinator keeps architecture, scope, writer census and the final diff review, and verifies the coder's
work (A3) before anything is committed.

To add a coder for another stack, copy `nextjs-coder.md` and replace the description, the NEVER/DO/PREFER lens
and the verify commands. Keep the lens to the mistakes that stack really produces — a short list beats a style guide.
