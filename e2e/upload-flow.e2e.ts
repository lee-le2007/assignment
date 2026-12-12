import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SAMPLES = ["sample_assets_1.xlsx", "sample_assets_2.csv", "unseen_layout.csv"];

async function loadSample(page: Page, name: string) {
  await page.getByRole("button", { name, exact: true }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
}

function summaryCard(page: Page, label: string) {
  return page.getByRole("region", { name: "Fleet summary" }).locator("div", { has: page.getByText(label, { exact: true }) }).last();
}

/** The number shown on a summary card, matched exactly so "1" does not pass for "12". */
function summaryValue(page: Page, label: string) {
  return summaryCard(page, label).locator("p").nth(1);
}

function filePanel(page: Page, fileName: string) {
  return page.getByRole("article").filter({ has: page.getByRole("heading", { name: fileName, exact: true }) });
}

function upload(page: Page, files: Array<{ name: string; mimeType: string; buffer: Buffer }>) {
  return page.locator('input[type="file"]').setInputFiles(files);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("all three samples load and the fleet summary adds up", async ({ page }) => {
  for (const name of SAMPLES) await loadSample(page, name);

  const sample1 = filePanel(page, "sample_assets_1.xlsx");
  await expect(sample1).toContainText("Sheet “Assets” · header on row 4 · 15 assets · 1 row skipped");
  await expect(sample1).toContainText("Sheet “Sheet1 (2)” · header on row 3 · 4 assets");
  await expect(filePanel(page, "sample_assets_2.csv")).toContainText("16 assets");
  await expect(filePanel(page, "unseen_layout.csv")).toContainText("7 assets · 4 rows skipped");

  await expect(summaryValue(page, "Rows extracted")).toHaveText("42");
  await expect(summaryValue(page, "Computers")).toHaveText("38");
  await expect(summaryCard(page, "Computers")).toContainText("1 unclear");
  await expect(summaryValue(page, "Not computers")).toHaveText("3");

  const rows = page.getByRole("region", { name: "Extracted assets" }).locator("tbody tr");
  await expect(rows).toHaveCount(42);
});

test("changing a column mapping re-extracts the table, and reverting restores it", async ({ page }) => {
  await loadSample(page, "sample_assets_1.xlsx");
  const needsReview = page.getByRole("tab", { name: /^Needs review/ });
  await expect(needsReview).toHaveText(/Needs review\s*0$/);

  const assetsSheet = filePanel(page, "sample_assets_1.xlsx").locator("div.rounded-lg", { hasText: "Sheet “Assets”" });
  await assetsSheet.getByRole("button", { name: "Check column mapping" }).click();
  const serialField = assetsSheet.getByRole("combobox", { name: "Field for column S/N" });
  await expect(serialField).toHaveValue("serial");

  const assetTable = page.getByRole("region", { name: "Extracted assets" });
  await expect(assetTable.getByRole("cell", { name: "7HKQ2M3", exact: true })).toHaveCount(1);

  await serialField.selectOption("ignore");
  // Every asset of the "Assets" sheet now lacks a serial and is flagged for review.
  await expect(needsReview).toHaveText(/Needs review\s*15$/);
  await expect(assetTable.getByRole("cell", { name: "7HKQ2M3", exact: true })).toHaveCount(0);

  await serialField.selectOption("serial");
  await expect(needsReview).toHaveText(/Needs review\s*0$/);
  await expect(assetTable.getByRole("cell", { name: "7HKQ2M3", exact: true })).toHaveCount(1);
});

test("a file with no recognisable columns opens its mapping and can be fixed by hand", async ({ page }) => {
  await upload(page, [{ name: "odd.csv", mimeType: "text/csv", buffer: Buffer.from("Thing,Who,Where\nWidget 3000,Sam,Office\n") }]);

  const panel = filePanel(page, "odd.csv");
  await expect(panel).toContainText("no assets recognised — map the columns below");
  await expect(page.getByRole("region", { name: "Fleet summary" })).toHaveCount(0);

  await panel.getByRole("combobox", { name: "Field for column Thing" }).selectOption("model");
  await expect(summaryValue(page, "Rows extracted")).toHaveText("1");
  await expect(page.getByRole("cell", { name: "Widget 3000" })).toBeVisible();
  await expect(summaryValue(page, "Need a second look")).toHaveText("1");
});

test("bad files each get their own message and earlier results stay", async ({ page }) => {
  await loadSample(page, "sample_assets_2.csv");

  await upload(page, [
    { name: "report.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 not a spreadsheet") },
    { name: "broken.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("PK\u0003\u0004 truncated zip") },
    { name: "empty.csv", mimeType: "text/csv", buffer: Buffer.alloc(0) },
  ]);

  await expect(filePanel(page, "report.pdf").getByRole("alert")).toContainText("is not a supported spreadsheet");
  await expect(filePanel(page, "broken.xlsx").getByRole("alert")).toContainText("could not be read");
  await expect(filePanel(page, "empty.csv").getByRole("alert")).toContainText("is empty (0 bytes)");

  await expect(filePanel(page, "sample_assets_2.csv")).toContainText("16 assets");
  await expect(summaryValue(page, "Rows extracted")).toHaveText("16");
});

test("removing a file drops its assets from the summary", async ({ page }) => {
  await loadSample(page, "sample_assets_1.xlsx");
  await loadSample(page, "sample_assets_2.csv");
  await expect(summaryValue(page, "Rows extracted")).toHaveText("35");

  await filePanel(page, "sample_assets_1.xlsx").getByRole("button", { name: "Remove" }).click();
  await expect(filePanel(page, "sample_assets_1.xlsx")).toHaveCount(0);
  await expect(summaryValue(page, "Rows extracted")).toHaveText("16");
});

test("CSV export has a header and one row per asset", async ({ page }) => {
  await loadSample(page, "sample_assets_1.xlsx");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("assets.csv");

  const lines = readFileSync(await download.path(), "utf8").trim().split(/\r?\n/);
  expect(lines).toHaveLength(1 + 19);
  expect(lines.some((line) => line.includes("7HKQ2M3"))).toBe(true);
});

test("an uploaded file never leaves the browser", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" || new URL(request.url()).origin !== new URL(page.url()).origin) {
      requests.push(`${request.method()} ${request.url()}`);
    }
  });

  const csv = readFileSync(join(process.cwd(), "fixtures", "sample_assets_2.csv"));
  await upload(page, [{ name: "my-fleet.csv", mimeType: "text/csv", buffer: csv }]);
  await expect(filePanel(page, "my-fleet.csv")).toContainText("16 assets");

  expect(requests).toEqual([]);
});
