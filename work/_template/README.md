# work/<KEY>/ — artifacts of one ticket

| File | Written by | Read by |
|---|---|---|
| `rca.md` | /investigate | /plan, /report, /status |
| `spec.md` | /plan | /apply, /open-pr, /status |
| `validation.md` | /plan (qa-reviewer) | /apply (qa-reviewer), /report |
| `session-log.md` | /apply (data writes) | /status (drift check), rollback |
| `apply-result.md` | /apply | /report, /open-pr |
| `evidence/` | /apply, manual | /report |
| `.last-checked` | /status | /status |

Copy `rca.md` from this folder to start. Other files are created by their skills.
