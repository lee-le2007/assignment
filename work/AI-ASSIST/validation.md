# Validation: AI-ASSIST

Acceptance criteria (from the approved spec):
- **AC1** With the flag off, nothing changes: no AI control, no extra request.
- **AC2** Nothing is sent until the user confirms a preview, and what is sent equals the preview.
- **AC3** Columns mapped to serial, assigned-to, hostname or asset tag, and second serial columns, are never sent.
- **AC4** A suggestion is applied only when the user accepts it, through the existing remap path.
- **AC5** Bad replies, failures, throttling and stale replies leave the app working as today, with a message.
- **AC6** The endpoint validates input, enforces the daily cap and never logs cell text.
- **AC7** uat and prod builds cannot contain the AI code.

| ID | AC | Input | Expected | Layer |
|---|---|---|---|---|
| TC-01 | AC1 | `isAiAssistOn` with undefined, "", "true", "on" | Only "on" enables | unit |
| TC-02 | AC1, AC2 | Load samples, map a column (flag on) | No request other than same-origin GETs (existing privacy tests) | e2e |
| TC-03 | AC2 | Ask AI, untick one column, Send | No POST before Send; posted body lists exactly the ticked columns with the previewed text | e2e |
| TC-04 | AC2 | Cell of 200 chars, 9 samples | Sent cell cut to 80 chars, 5 samples | unit |
| TC-05 | AC3 | Mapping with serial, assignedTo, hostname, assetTag, second-serial (`role-taken: serial`) columns | None is eligible | unit |
| TC-06 | AC3 | Unread, unmapped and low-confidence columns | Eligible; confident columns are not | unit |
| TC-07 | AC4 | Stubbed reply suggesting a field, Accept | Column's field changes, table re-extracts | e2e |
| TC-08 | AC4 | Stubbed reply, Reject | Mapping unchanged | e2e |
| TC-09 | AC5 | Reply with unknown role, unknown column, wrong shape | Dropped / "no usable answer" message | unit |
| TC-10 | AC5 | Stubbed 429 | Message shown, mapping editor still works | e2e |
| TC-11 | AC5 | Mapping changes while the request is in flight | Reply ignored, user asked to retry | e2e |
| TC-12 | AC6 | Body over 16 KB, invalid JSON, wrong shape, GET | 400 / 400 / 400 / 405 | unit |
| TC-13 | AC6 | Counter says exhausted / counter throws | 429 / 503, model not called | unit |
| TC-14 | AC6 | Model throws, refusal, max_tokens, invalid JSON | 502 | unit |
| TC-15 | AC6 | Any request | Log lines contain no header or cell text | unit |
| TC-16 | AC6 | Counter at cap | Conditional update refuses the 201st call | unit (fake client) |
| TC-17 | AC7 | `deploy.sh uat` on a build containing the AI code | Blocked | checked |
| TC-18 | all | Live call on dev with `unseen_layout.csv` | Sensible suggestion within 30 s | manual (live third party) |
| TC-19 | AC3 | A column the user set by hand, including to "ignore" | Not eligible | unit |
| TC-20 | AC5 | Re-upload the same file name with other values while suggestions are shown | Suggestions gone, Ask AI again | e2e |
| TC-21 | AC5 | Request over 16 KB (non-Latin text) | Message to untick columns, nothing sent | unit |
| TC-22 | AC1 | Existing browser tests on the `off` build (`npm run e2e:prod`) | All pass | e2e |
| TC-23 | AC6 | Model reply error | Log has error name and stop reason, never free text | unit |

Test debt: TC-18 needs the AWS stack (pending go-ahead). Suggestion quality (about 20 headers with known answers) is
declared, not built.
