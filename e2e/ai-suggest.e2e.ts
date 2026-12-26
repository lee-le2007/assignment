import { expect, test, type Page, type Route } from "@playwright/test";

// Needs a build with NEXT_PUBLIC_AI_ASSIST=on (`npm run e2e` does that). The endpoint is stubbed: no model is called.

const FILE = "fleet-vi.csv";
const CSV = [
  "Model,Serial,Owner,Dung lượng,Hệ điều hành,Bàn giao",
  "Latitude 5440,ABC1234,Nguyen Van A,16GB,Windows 11,yes",
  "MacBook Pro 14,C02XYZ123,Tran Thi B,32GB,macOS 14,no",
  "ThinkPad T14,PF3XYZ12,Le Van C,8GB,Windows 10,yes",
].join("\n");
const STATUS_FOR_HANDOVER = { suggestions: [{ columnIndex: 5, role: "status", reason: "yes/no handover flag" }] };

function filePanel(page: Page) {
  return page.getByRole("article").filter({ has: page.getByRole("heading", { name: FILE, exact: true }) });
}

async function openMappingWithAi(page: Page) {
  await page.locator('input[type="file"]').setInputFiles([{ name: FILE, mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") }]);
  const panel = filePanel(page);
  await panel.getByRole("button", { name: "Check column mapping" }).click();
  return panel;
}

/** Captures every POST to the AI endpoint and answers each with `answer`. */
async function stubEndpoint(page: Page, answer: (route: Route) => Promise<void>) {
  const bodies: unknown[] = [];
  await page.route("**/api/suggest-mapping", async (route) => {
    bodies.push(route.request().postDataJSON());
    await answer(route);
  });
  return bodies;
}

const json = (body: unknown, status = 200) => (route: Route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("nothing is sent before the preview is confirmed, and only the ticked columns are sent", async ({ page }) => {
  const bodies = await stubEndpoint(page, json(STATUS_FOR_HANDOVER));
  const panel = await openMappingWithAi(page);

  await panel.getByRole("button", { name: "Ask AI" }).click();
  const preview = panel.getByRole("group", { name: "Values to send to AI" });
  await expect(preview.getByRole("checkbox")).toHaveCount(2);
  await expect(preview).not.toContainText("ABC1234");
  await expect(preview).not.toContainText("Nguyen Van A");
  expect(bodies).toEqual([]);

  await preview.getByRole("checkbox", { name: "Send column E (Hệ điều hành)" }).uncheck();
  await preview.getByRole("button", { name: "Send to AI" }).click();
  await expect(panel.getByRole("region", { name: "AI suggestions" })).toBeVisible();

  expect(bodies).toEqual([
    { columns: [{ columnIndex: 5, header: "Bàn giao", samples: ["yes", "no", "yes"] }], takenRoles: ["model", "serial", "assignedTo", "ram"] },
  ]);
});

test("accepting a suggestion changes the column's field", async ({ page }) => {
  await stubEndpoint(page, json(STATUS_FOR_HANDOVER));
  const panel = await openMappingWithAi(page);
  const handover = panel.getByRole("combobox", { name: "Field for column Bàn giao" });
  await expect(handover).toHaveValue("ignore");
  const rows = page.getByRole("region", { name: "Asset rows" });
  await expect(rows.getByRole("columnheader", { name: "Status" })).toHaveCount(0);

  await panel.getByRole("button", { name: "Ask AI" }).click();
  await panel.getByRole("button", { name: "Send to AI" }).click();
  await panel.getByRole("button", { name: "Accept Status for column F (Bàn giao)" }).click();

  await expect(handover).toHaveValue("status");
  await expect(panel.getByRole("region", { name: "AI suggestions" })).toContainText("no further suggestions");
  await expect(rows.getByRole("columnheader", { name: "Status" })).toBeVisible();
  await expect(rows.getByRole("cell", { name: "yes", exact: true }).first()).toBeVisible();
});

test("rejecting a suggestion leaves the mapping as it was", async ({ page }) => {
  await stubEndpoint(page, json(STATUS_FOR_HANDOVER));
  const panel = await openMappingWithAi(page);

  await panel.getByRole("button", { name: "Ask AI" }).click();
  await panel.getByRole("button", { name: "Send to AI" }).click();
  await panel.getByRole("button", { name: "Reject suggestion for column F (Bàn giao)" }).click();

  await expect(panel.getByRole("combobox", { name: "Field for column Bàn giao" })).toHaveValue("ignore");
  await expect(panel.getByRole("region", { name: "AI suggestions" })).toContainText("no further suggestions");
});

test("a refused request shows a message and the mapping still works by hand", async ({ page }) => {
  await stubEndpoint(page, json({ error: "Daily limit reached" }, 429));
  const panel = await openMappingWithAi(page);

  await panel.getByRole("button", { name: "Ask AI" }).click();
  await panel.getByRole("button", { name: "Send to AI" }).click();
  await expect(panel.getByRole("alert")).toContainText("today's limit is reached");

  const handover = panel.getByRole("combobox", { name: "Field for column Bàn giao" });
  await handover.selectOption("status");
  await expect(handover).toHaveValue("status");
});

test("an answer that arrives after the mapping changed is not shown", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await stubEndpoint(page, async (route) => {
    await held;
    await json(STATUS_FOR_HANDOVER)(route);
  });
  const panel = await openMappingWithAi(page);

  await panel.getByRole("button", { name: "Ask AI" }).click();
  await panel.getByRole("button", { name: "Send to AI" }).click();
  await expect(panel.getByRole("status")).toHaveText("Asking AI…");
  await panel.getByRole("combobox", { name: "Field for column Hệ điều hành" }).selectOption("notes");
  release();

  await expect(panel.getByRole("alert")).toContainText("The mapping changed while AI was answering");
  await expect(panel.getByRole("button", { name: /^Accept / })).toHaveCount(0);
});

test("suggestions disappear when the file is re-uploaded with other values", async ({ page }) => {
  await stubEndpoint(page, json(STATUS_FOR_HANDOVER));
  const panel = await openMappingWithAi(page);
  await panel.getByRole("button", { name: "Ask AI" }).click();
  await panel.getByRole("button", { name: "Send to AI" }).click();
  await expect(panel.getByRole("button", { name: "Accept Status for column F (Bàn giao)" })).toBeVisible();

  const changed = CSV.replaceAll(",yes", ",đã nhận").replace(",no", ",chưa");
  await page.locator('input[type="file"]').setInputFiles([{ name: FILE, mimeType: "text/csv", buffer: Buffer.from(changed, "utf8") }]);

  await expect(panel.getByRole("button", { name: /^Accept / })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Ask AI" })).toBeVisible();
});
