---
name: knowledge-gate
description: Pre-implementation gate. Use BEFORE the first edit of any non-trivial code change (features, bug fixes incl. one-liners, refactors touching logic, review-feedback rounds, migrations, test logic). Also before forming code-review findings.
---

# Knowledge Gate

The org's memory of past mistakes is an **input** to the change, not a review afterthought.

## Sequence (per task; re-run for each new task or review round)
1. **Scope:** language + frameworks actually imported by the files you'll touch, and the file paths.
2. **Dev rules:** read `knowledge/dev-rules.md`; collect rules whose scope (repo/language/path) matches. They are binding.
   A rule that blocks the requested approach is surfaced to the human, never silently overridden.
3. **Lessons:** read `knowledge/lessons.md`. For **each distinct change** in the diff, pick entries whose tags/intent match.
4. **Bind:** for each applicable rule/lesson, name the line you're about to write that honours it.
5. **After the diff:** re-check it against the same list.

## Report line (in the done-summary)
`gate: rules [R2, R5] applied · lessons searched for "<change 1>" (3 hits: L4 applied, L7 n/a), "<change 2>" (0 hits)`

## Next step
Make the edit (`/apply` step 4b, or a coder's step 2). Re-run the gate for each review round.

## Skip list
Typo-only, comment-only, whitespace, non-executable docs/config.

## Enforcement
`.claude/hooks/kgate.py` blocks Edit/Write on code files until `knowledge/lessons.md` has been read in the
current turn. The hook is a backstop; the obligation exists without it.
