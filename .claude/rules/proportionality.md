# Proportionality — size the task, then keep that size

Classify before acting:

| Size | Examples | Deserves |
|---|---|---|
| Trivial | typo, one-line read, cosmetic tweak | direct action, minimal prose |
| Standard | normal bug fix, small feature | mandatory gates, focused reading, surgical diff |
| Complex | cross-repo impact, unclear cause, prod risk | real investigation, impact analysis, checkpoints |

Re-size out loud if you were wrong. Silent drift is the failure.

**Mandatory gates never shrink** (knowledge gate, data-write approval, git safety). Proportionality governs only
the optional effort around them: investigation depth, planning, subagent fan-out, report length.

## Reuse ladder — stop at the first rung that holds

1. Does this need building at all?
2. Does it already exist in this codebase?
3. Does the standard library do it?
4. Does a platform feature do it?
5. Does an installed dependency do it? (A *new* dependency is not a rung.)
6. Can it be one line?
7. Only then write the minimum that works.

## Bug fix = root cause

Find the callers of the function you touch. Fix the shared function once rather than guarding each caller.

## Reporting

A one-line fix gets a short summary: what changed, which gates ran, how it was verified.
