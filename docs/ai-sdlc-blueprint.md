> **Note (English):** this is the generic AI-workflow framework this repo was set up from, written in Vietnamese.
> The repo uses only part of it; what actually applies here is `CLAUDE.md` and `.claude/`.

# AI-SDLC Blueprint — bộ khung dùng Claude Code cho cả vòng đời một ticket

Bộ khung tổng quát để thử nghiệm một quy trình phát triển phần mềm có AI tham gia ở mọi bước:
điều tra → lập kế hoạch → triển khai → tự review → mở PR → báo cáo. Không gắn với dự án,
công ty hay hạ tầng cụ thể nào — mọi tên riêng đều là placeholder (`PROJ-123`, `my-prod-project`…).

Copy cả thư mục này vào gốc repo/workspace của bạn, đọc mục **Bắt đầu nhanh**, rồi chỉnh dần.

> **Repo này chỉ dùng một phần của bộ khung.** Có: 5 skill `investigate · plan · apply · self-review · deploy` (+ `knowledge-gate`),
> 4 agent `checker · qa-reviewer · tech-lead · nextjs-coder`, 2 hook, `knowledge/`, `work/`.
> Ticket đọc từ Jira (project `ASSET`) qua connector Atlassian ở cấp tài khoản, chỉ đọc, trong `/investigate`.
> Không có: skill `/open-pr`, `/report`, `/status`; `.mcp.json.example` và MCP server trong repo; `sessions/` (app không có
> kho dữ liệu nên không có lần ghi dữ liệu nào cần log). `/apply` chỉ chạy `local`. Các mục bên dưới nhắc tới những thứ
> này là mô tả bộ khung gốc, không phải repo hiện tại — nguồn đúng cho repo là `CLAUDE.md` và `.claude/`.

---

## 1. Kiến trúc — 7 lớp

```
┌──────────────────────────────────────────────────────────────────────┐
│ 1. CLAUDE.md          Hiến pháp: luôn được nạp, trỏ tới các rules     │
├──────────────────────────────────────────────────────────────────────┤
│ 2. .claude/rules/     Luật luôn áp dụng (an toàn, chất lượng, test)   │
│ 3. .claude/skills/    Quy trình theo bước, gọi bằng /tên-skill        │
│ 4. .claude/agents/    Subagent chỉ-đọc: checker, QA, tech-lead        │
│ 5. .claude/hooks/     Hàng rào cứng do harness chạy, model không lách │
├──────────────────────────────────────────────────────────────────────┤
│ 6. MCP servers        Tay chân: issue tracker, code search, DB, KB    │
├──────────────────────────────────────────────────────────────────────┤
│ 7. work/<KEY>/        Artifact cục bộ = nguồn sự thật của mỗi ticket  │
│    sessions/          Nhật ký mọi lần ghi dữ liệu (để rollback)       │
│    knowledge/         Bài học + quy ước team (tra trước khi sửa code) │
└──────────────────────────────────────────────────────────────────────┘
```

| Lớp | Vì sao cần | Điểm thiết kế đáng học |
|---|---|---|
| **Rules** | Prompt-level, luôn trong context | Mỗi rule có *Why*, *trigger* (khi nào áp dụng) và *skip list*. Rule nói "không được", skill nói "làm thế nào". |
| **Skills** | Biến một việc lặp lại thành quy trình có Quality Bar | Mỗi skill có: *NOT this skill if*, các bước đánh số, *Quality Bar*, *Red flags*, *Next step* trỏ sang skill kế tiếp. |
| **Agents** | Kiểm chứng độc lập, context sạch | Chỉ đọc (whitelist tool), trả về **JSON verdict** chứ không phải văn xuôi. Kết quả PASS vẫn phải được agent chính kiểm lại. |
| **Hooks** | Thứ không được phép phụ thuộc vào "model nhớ ra" | Chặn lệnh nguy hiểm theo môi trường; chặn sửa code khi chưa đọc bài học. Exit code `2` = chặn. |
| **MCP** | Truy cập hệ thống ngoài có kiểm soát | Ghi dữ liệu luôn qua một server có **session + rollback**, không gọi CLI/REST trực tiếp. |
| **Artifacts** | Bộ nhớ bền giữa các phiên | Skill sau đọc file của skill trước; `/status` đọc tất cả để biết đang ở đâu. |
| **Knowledge** | Không lặp lại lỗi cũ | Lỗi review lặp lại → thành bài học → thành checklist trong `/self-review`. |

---

## 2. Flow cho một ticket

```
Ticket được giao
  │
  ├─ /investigate PROJ-123  → work/PROJ-123/rca.md        (bằng chứng, nguyên nhân gốc, câu hỏi mở)
  │        └─ agent: checker (chấm Quality Bar)
  ├─ /plan PROJ-123         → spec.md + validation.md      (phương án, rollback, test case theo tầng)
  │        └─ agents: tech-lead (phản biện) + qa-reviewer (thiết kế test)
  ├─ /apply PROJ-123 dev    → sửa code / ghi dữ liệu dev   (gate kiến thức → test đỏ → sửa → xanh)
  │        └─ agent: qa-reviewer (chạy test thật, ghi kết quả)
  │
  ├── thay đổi cấu hình/dữ liệu? ──► /apply PROJ-123 staging ──► (prod qua pipeline)
  └── thay đổi code?             ──► /self-review ──► /open-pr ──► review ──► vòng sửa
  │
  ├─ /report PROJ-123       → comment cho QA/stakeholder (không lộ dấu vết AI/tool)
  └─ /status PROJ-123       → bất cứ lúc nào: đang ở bước nào, làm gì tiếp
```

**Đi ngược khi cần** (tài liệu "sống"): spec lộ lỗ hổng bằng chứng → chạy lại `/investigate`;
apply lộ đường dẫn spec chưa tính → chạy lại `/plan`. File cục bộ là nguồn sự thật, skill sau tự đọc lại.

**AI dừng lại chờ bạn ở:** câu hỏi mơ hồ còn lại sau khi đã tự tra · mỗi lần ghi dữ liệu ·
lên môi trường cao hơn · commit/push/PR/đăng comment · mọi thứ ở prod.

---

## 3. Những nguyên tắc cốt lõi (rút gọn)

1. **Bằng chứng trước khẳng định** — mỗi claim có nguồn đã truy vấn; tách *verified / inferred / assumed*.
2. **Hỏi, đừng đoán — nhưng chỉ sau khi đã tự tìm** (ticket, môi trường khác, lịch sử thay đổi, default của code).
3. **Tầng test thấp nhất có thể thất bại**; "pass" nghĩa là *đã chạy*, và test mới phải được thấy *đỏ* trước.
4. **Một ticket, một cơ chế** — khai báo những thứ liên quan nhưng ngoài phạm vi thay vì sửa lan.
5. **Ghi dữ liệu luôn có session + log trạng thái trước + rollback**; mỗi lần ghi được duyệt riêng.
6. **Môi trường cao = chỉ đọc log**; dữ liệu qua server có audit; không bao giờ đọc giá trị secret.
7. **Tương xứng** — việc nhỏ làm nhỏ; gate bắt buộc không bao giờ bị bỏ, chỉ phần "tuỳ chọn" co giãn.
8. **Output sạch** — tài liệu gửi người khác đọc như của một developer viết: không tên tool, không đường dẫn cục bộ.

---

## 4. Bắt đầu nhanh

```bash
cp -R ai-sdlc-blueprint/. /path/to/your-repo/
cd /path/to/your-repo
python3 .claude/hooks/env-guard.test.py          # kiểm tra hook chặn lệnh
python3 .claude/hooks/kgate.test.py              # kiểm tra hook gate kiến thức
```

1. Sửa `.claude/hooks/env-guard.json`: điền tên project/cluster môi trường **staging/prod** của bạn.
2. Copy `.mcp.json.example` → `.mcp.json`, giữ những server bạn thực sự có (mọi server đều tuỳ chọn).
3. Ghi 3–5 bài học đầu tiên vào `knowledge/lessons.md` và quy ước vào `knowledge/dev-rules.md`.
4. Mở Claude Code trong repo, thử: `/investigate PROJ-1` với một issue thật nhỏ.

---

## 5. Gợi ý thử nghiệm (research)

- **Đo lường:** số vòng review/PR, số finding lặp lại, tỉ lệ revert, token/ticket. So sánh có/không có `/self-review`.
- **Thử bỏ từng lớp:** tắt hook gate → model có còn tự đọc `knowledge/` không? Tắt checker → chất lượng RCA giảm bao nhiêu?
- **Chi phí context:** CLAUDE.md + rules luôn được nạp. Giữ tổng dưới ~20 KB; phần chuyên sâu đưa vào skill (chỉ nạp khi gọi).
- **Vòng học:** mỗi finding review lặp lại ≥2 lần → thêm vào `knowledge/lessons.md` → thêm một mục RC vào `/self-review`.

## 6. Cấu trúc thư mục

```
CLAUDE.md
.mcp.json.example
.claude/
  settings.json                hooks + permissions
  rules/                       9 rule luôn nạp
  skills/                      investigate · plan · apply · self-review · open-pr · report · status · knowledge-gate
  agents/                      checker · qa-reviewer · tech-lead
  hooks/                       env-guard.py (+test, +config) · kgate.py (+test)
knowledge/                     lessons.md · dev-rules.md
work/_template/                khung artifact cho một ticket
sessions/running-log.md        chỉ mục mọi session ghi dữ liệu
```
