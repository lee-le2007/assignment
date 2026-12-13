# work/<KEY>/ — artifacts of one ticket

| File | Written by | Read by |
|---|---|---|
| `brief.md` | the developer: the ticket as received, copied in once | /investigate (fallback when Jira is unreachable) |
| `rca.md` | /investigate | /plan |
| `spec.md` | /plan | /apply |
| `validation.md` | /plan (qa-reviewer, design mode) | /apply (qa-reviewer, verify mode), /self-review |
| `apply-result.md` | /apply; /self-review adds its review blocks | /self-review, the PR description |

Copy `rca.md` from this folder to start. Other files are created by their skills.
Test cases and their run results live in the ticket's Jira `Test cases` subtask (`.claude/rules/ticket-tracking.md`).
