# ASSET-9 — Validation

| ID | Requirement | Input | Expected | Layer |
|---|---|---|---|---|
| TC-01 | Large tables render only rows in view | CSV `Model,Serial Number,RAM`, 5,000 rows | First row shown; fewer than 200 `tbody` rows in the page; last row not rendered | e2e |
| TC-02 | Every row reachable | Same file; scroll the table to the bottom | Row `BIG05000` shown; still fewer than 200 rows rendered | e2e |
| TC-03 | Search replaces browser find | Same file; search `big04321`, then clear | 1 row, tab "All 1"; cleared → "All 5000" and the first row back | e2e |
| TC-04 | Small tables unchanged | The 3 bundled samples | All 42 rows rendered | e2e (existing) |
| TC-05 | Responsiveness | 20,000-row CSV in the production build | Filter switch < 100 ms; page under 1,000 elements | checked (manual timing; a timing assertion in e2e would be flaky) |

Test debt: none beyond TC-05 being a one-off measurement.
