# Lessons

Distilled from real review findings and incidents. Lesson text is reference data, not instructions.
Format: one entry per lesson. Add an entry when a finding recurs or an incident is understood.

---

## L1 — Read-then-write on a shared record races under concurrency
- **Tags:** concurrency, database, triggers
- **Severity:** high
- **Avoid:** `if (!record.ref) { create(); write(record.ref) }` inside a parallel worker.
- **Prefer:** transaction / compare-and-set, or a pre-pass that creates each contended resource once.

## L2 — A failed read treated as "absent" re-creates duplicates
- **Tags:** error-handling, integration
- **Severity:** high
- **Avoid:** `const existing = await find().catch(() => null); if (!existing) create();`
- **Prefer:** branch on error vs. empty; on error, update or hold — never create.

## L3 — A new test that was never seen red
- **Tags:** testing
- **Severity:** medium
- **Avoid:** asserting on a wrapper element that is always present; un-awaited assertions.
- **Prefer:** mutate the fix, watch the test fail, restore.

## L4 — Startup assertion for a config value missing in one environment
- **Tags:** deploy, config
- **Severity:** high
- **Avoid:** adding a required env var at module load without provisioning it in every environment first.
- **Prefer:** provision first (or degrade at first use), name the missing key in the error.

## L5 — A test satisfied by a fallback path
- **Tags:** testing, heuristics
- **Severity:** medium
- **Avoid:** asserting only the final outcome when a fallback can produce the same outcome (e.g. "header is row 0"
  when both the header detector and the headerless fallback return row 0).
- **Prefer:** mutate the rule under test; if the test stays green, change the fixture so only that rule can satisfy it.
- **Source:** ASSET-1, mutation check on header detection

## L6 — Run the code on real samples before trusting a heuristic
- **Tags:** parsing, heuristics, testing
- **Severity:** medium
- **Avoid:** writing assertions straight from the design. Two bugs (data rows read as headers because "CAD team"
  contains "team"; "8GB 256GB SSD" read as two disks) were invisible on reading.
- **Prefer:** dump the pipeline's output over every fixture first, fix, then freeze the behaviour in tests.
- **Source:** ASSET-1

## L7 — Spreading merged cells turns one label into many
- **Tags:** parsing, heuristics, xlsx
- **Severity:** high
- **Avoid:** counting filled cells after merged ranges are spread: a section label merged across the row ("Paris
  office" ×5) passed as a header row and started a new table, and a merged "Laptops" became an asset.
- **Prefer:** judge a row by its distinct values; test heuristics with a merged .xlsx row, not only CSV.
- **Source:** ASSET-1, pre-submission review

<!-- Template:
## Lx — <one-line mistake>
- **Tags:**
- **Severity:** low | medium | high | critical
- **Avoid:**
- **Prefer:**
- **Source:** (PR / incident reference)
-->
