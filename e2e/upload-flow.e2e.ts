import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import * as XLSX from "xlsx";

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

/** Records every request that is not a same-origin GET, so a test can prove the file stayed in the browser. */
function recordOutgoingRequests(page: Page): string[] {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" || new URL(request.url()).origin !== new URL(page.url()).origin) {
      requests.push(`${request.method()} ${request.url()}`);
    }
  });
  return requests;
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
  await expect(page.getByText(/not read — check the mapping/)).toHaveCount(0);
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
  const assetTable = page.getByRole("region", { name: "Extracted assets" });
  await expect(assetTable.getByRole("cell", { name: "Widget 3000" })).toBeVisible();
  await expect(summaryValue(page, "Need a second look")).toHaveText("1");

  // The editor stays open while the user keeps fixing the table, and Hide closes it.
  const whoField = panel.getByRole("combobox", { name: "Field for column Who" });
  await expect(whoField).toBeVisible();
  await whoField.selectOption("serial");
  await expect(assetTable.getByRole("cell", { name: "Sam" })).toBeVisible();
  await panel.getByRole("button", { name: "Hide column mapping" }).click();
  await expect(whoField).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Check column mapping" })).toBeVisible();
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
  const requests = recordOutgoingRequests(page);

  const csv = readFileSync(join(process.cwd(), "fixtures", "sample_assets_2.csv"));
  await upload(page, [{ name: "my-fleet.csv", mimeType: "text/csv", buffer: csv }]);
  await expect(filePanel(page, "my-fleet.csv")).toContainText("16 assets");

  expect(requests).toEqual([]);
});

/** Opens a file's column mapping, where every column's sample values are shown. */
async function openMapping(page: Page, fileName: string) {
  const panel = filePanel(page, fileName);
  await panel.getByRole("button", { name: "Check column mapping" }).click();
  return panel;
}

test("UTF-8 and UTF-16 CSVs show the same accented names", async ({ page }) => {
  const requests = recordOutgoingRequests(page);
  const text = "Owner,City,Gerätetyp\nJürgen Müller,Zürich,Laptop\n";
  await upload(page, [
    { name: "utf8.csv", mimeType: "text/csv", buffer: Buffer.from(text, "utf8") },
    { name: "utf16.csv", mimeType: "text/csv", buffer: Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]) },
  ]);

  for (const fileName of ["utf8.csv", "utf16.csv"]) {
    const panel = await openMapping(page, fileName);
    await expect(panel).toContainText("· 1 assets");
    await expect(panel.getByRole("cell", { name: "Jürgen Müller", exact: true })).toHaveCount(1);
  }
  await expect(summaryValue(page, "Rows extracted")).toHaveText("2");
  await expect(page.locator("body")).not.toContainText("Ã");
  expect(requests).toEqual([]);
});

test("a windows-1252 CSV reads next to a sample", async ({ page }) => {
  const requests = recordOutgoingRequests(page);
  const legacy = Buffer.from("Serial;Owner;Note\nWN0004;J\xfcrgen;Caf\xe9 \x80 99\n", "latin1");
  await upload(page, [
    { name: "win1252.csv", mimeType: "text/csv", buffer: legacy },
    { name: "sample_assets_2.csv", mimeType: "text/csv", buffer: readFileSync(join(process.cwd(), "fixtures", "sample_assets_2.csv")) },
  ]);

  await expect(filePanel(page, "sample_assets_2.csv")).toContainText("16 assets");
  const panel = await openMapping(page, "win1252.csv");
  await expect(panel).toContainText("· 1 assets");
  await expect(panel.getByRole("cell", { name: "Jürgen", exact: true })).toHaveCount(1);
  await expect(panel.getByRole("cell", { name: "Café € 99", exact: true })).toHaveCount(1);
  const assetTable = page.getByRole("region", { name: "Extracted assets" });
  await expect(assetTable.getByRole("cell", { name: "WN0004", exact: true })).toHaveCount(1);
  expect(requests).toEqual([]);
});

const DUPLICATE_SERIAL_CSV = { name: "dup.csv", mimeType: "text/csv", buffer: Buffer.from("Serial,Serial,Model\nAA0001,BB0001,Latitude 5440\n") };

test("a second Serial column is reported as not read until the user decides", async ({ page }) => {
  await upload(page, [DUPLICATE_SERIAL_CSV]);
  const panel = filePanel(page, "dup.csv");
  await expect(panel).toContainText("· 1 assets");
  const badge = panel.getByText("1 column not read — check the mapping", { exact: true });
  await expect(badge).toBeVisible();

  await openMapping(page, "dup.csv");
  await expect(
    panel.getByRole("cell", { name: `"Serial number" already comes from column A ("Serial"); values here were not read`, exact: true }),
  ).toBeVisible();
  await panel.getByRole("combobox", { name: "Field for column Serial" }).nth(1).selectOption("ignore");
  await expect(badge).toHaveCount(0);
  await expect(panel.getByText(/not read — check the mapping/)).toHaveCount(0);
});

test("re-uploading a removed file counts its unread columns once", async ({ page }) => {
  await upload(page, [DUPLICATE_SERIAL_CSV]);
  await filePanel(page, "dup.csv").getByRole("button", { name: "Remove" }).click();
  await expect(filePanel(page, "dup.csv")).toHaveCount(0);

  await upload(page, [DUPLICATE_SERIAL_CSV]);
  const panel = filePanel(page, "dup.csv");
  await expect(panel.getByText(/not read — check the mapping/)).toHaveText("1 column not read — check the mapping");
  await expect(summaryValue(page, "Rows extracted")).toHaveText("1");
});

test("a hidden sheet is read and marked next to its name", async ({ page }) => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Model", "Serial"], ["Latitude 5420", "VS000001"]]), "Visible");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Model", "Serial"], ["Latitude 7400", "OL000002"]]), "Old");
  workbook.Workbook = { Sheets: [{ name: "Visible", Hidden: 0 }, { name: "Old", Hidden: 1 }] };
  const buffer = Buffer.from(XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer);
  await upload(page, [{ name: "hidden.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer }]);

  const panel = filePanel(page, "hidden.xlsx");
  const oldSheet = panel.locator("div.rounded-lg", { hasText: "Sheet “Old”" });
  const visibleSheet = panel.locator("div.rounded-lg", { hasText: "Sheet “Visible”" });
  const note = "This sheet is hidden in the workbook. Its rows are included; check they are still current.";
  await expect(oldSheet.getByText("hidden sheet", { exact: true })).toBeVisible();
  await expect(oldSheet.getByText(note, { exact: true })).toBeVisible();
  await expect(visibleSheet.getByText("hidden sheet", { exact: true })).toHaveCount(0);
  await expect(panel.getByText(note, { exact: true })).toHaveCount(1);

  const assetTable = page.getByRole("region", { name: "Extracted assets" });
  await expect(assetTable.getByRole("cell", { name: "VS000001", exact: true })).toHaveCount(1);
  await expect(assetTable.getByRole("cell", { name: "OL000002", exact: true })).toHaveCount(1);
  await expect(summaryValue(page, "Rows extracted")).toHaveText("2");
});

function largeCsv(count: number): Buffer {
  const lines = ["Model,Serial Number,RAM"];
  for (let i = 1; i <= count; i++) lines.push(`Latitude 5440,BIG${String(i).padStart(5, "0")},16 GB`);
  return Buffer.from(lines.join("\n"));
}

test("a large sheet renders only the rows in view, and every row can still be reached", async ({ page }) => {
  await upload(page, [{ name: "large.csv", mimeType: "text/csv", buffer: largeCsv(5000) }]);
  await expect(summaryValue(page, "Rows extracted")).toHaveText("5000");

  const assetTable = page.getByRole("region", { name: "Extracted assets" });
  const rows = assetTable.locator("tbody tr");
  await expect(assetTable.getByRole("cell", { name: "BIG00001", exact: true })).toBeVisible();
  expect(await rows.count()).toBeLessThan(200);
  await expect(assetTable.getByRole("cell", { name: "BIG05000", exact: true })).toHaveCount(0);

  const scroller = assetTable.getByRole("region", { name: "Asset rows" });
  await scroller.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
  await expect(assetTable.getByRole("cell", { name: "BIG05000", exact: true })).toBeVisible();
  expect(await rows.count()).toBeLessThan(200);
});

test("searching finds a row by serial without scrolling, and clearing the search brings every row back", async ({ page }) => {
  await upload(page, [{ name: "large.csv", mimeType: "text/csv", buffer: largeCsv(5000) }]);
  const assetTable = page.getByRole("region", { name: "Extracted assets" });
  const search = assetTable.getByRole("searchbox", { name: "Search assets" });

  await search.fill("big04321");
  await expect(assetTable.getByRole("cell", { name: "BIG04321", exact: true })).toBeVisible();
  await expect(assetTable.locator("tbody tr")).toHaveCount(1);
  await expect(assetTable.getByRole("tab", { name: /^All/ })).toContainText("1");

  await search.fill("");
  await expect(assetTable.getByRole("tab", { name: /^All/ })).toContainText("5000");
  await expect(assetTable.getByRole("cell", { name: "BIG00001", exact: true })).toBeVisible();
});
