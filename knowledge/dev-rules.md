# Development Rules

Human-authored team conventions. Binding. Most specific scope wins on conflict.

| ID | Scope (repo / language / path) | Rule |
|---|---|---|
| R1 | all | Read the nearest sibling file before creating a new one; copy its structure. |
| R2 | typescript | No `any` at module boundaries; narrow with a type guard. |
| R3 | tests | Use the repo's existing test style (`it(` vs `test(`, fixtures/seed helpers). |

<!-- Add rows as the team agrees on them. -->
