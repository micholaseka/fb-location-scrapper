import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getInputType, readExcelLocations } from "./excelInput.js";

const workbookPath = path.resolve("daftar-kabupaten-kota-di-indonesia-excel.xlsx");
const csvPath = path.resolve("scrap-gresik.csv");
const workbookLocations = await readExcelLocations(workbookPath);
assert.ok(workbookLocations.length > 0);
assert.equal(getInputType(workbookPath), "xlsx");
assert.equal(getInputType(csvPath), "csv");
assert.equal(getInputType("locations.txt"), "text");
assert.throws(() => getInputType("locations.pdf"), /Unsupported input file extension/);

const scraper = fs.readFileSync(new URL("./scraper.js", import.meta.url), "utf8");
const main = fs.readFileSync(new URL("./electron/main.cjs", import.meta.url), "utf8");
const preload = fs.readFileSync(new URL("./electron/preload.cjs", import.meta.url), "utf8");
const renderer = fs.readFileSync(new URL("./renderer/app.js", import.meta.url), "utf8");
const html = fs.readFileSync(new URL("./renderer/index.html", import.meta.url), "utf8");
const packageJson = JSON.parse(fs.readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// Scraper resolves input before launching Chromium and defaults to auto level.
assert.ok(scraper.includes("prepareLocationEntries"));
assert.ok(scraper.includes("{ filePath: inputPath }"));
assert.ok(scraper.includes('Object.hasOwn(LEVEL_LABELS, value) ? value : "auto"'));
assert.ok(scraper.indexOf("const locations =") < scraper.indexOf("chromium.launchPersistentContext"));
assert.ok(scraper.includes("formatProgressMessage"));
assert.ok(scraper.includes("writeJsonAtomic"));
assert.ok(scraper.includes("await closeBrowser()"));
assert.ok(scraper.includes("process.exitCode = 1"));
assert.ok(!scraper.includes("new Promise(() => {})"));
assert.ok(!scraper.includes("AUTOCOMPLETE_WAIT"));
assert.ok(scraper.includes("waitForAutocomplete"));
assert.ok(scraper.includes("waitForOptionsCleared"));
assert.ok(scraper.includes("enterKeyword"));
assert.ok(scraper.includes("autocomplete-only"));
// Autocomplete-only mode: never click suggestions, Apply, or verify URLs.
assert.ok(!scraper.includes("verifyOptionsWithUrl"));
assert.ok(!scraper.includes("applyOptionAndGetUrl"));
assert.ok(!scraper.includes("reopenAndFindOption"));
assert.ok(!scraper.includes("readActiveLocationLabel"));
assert.ok(!scraper.includes("waitForMarketplaceReady"));
assert.ok(!scraper.includes("findVisibleOption"));
assert.ok(!scraper.includes("APPLY_BUTTON_NAME"));
assert.ok(!scraper.includes("VERIFY_MAX_RESULTS"));
assert.ok(!scraper.includes("URL_CHANGE_TIMEOUT"));
assert.ok(scraper.includes("FB_SCRAPER_CONTROL"));
assert.ok(scraper.includes("if (shuttingDown)"));
assert.ok(scraper.includes("process.on(\"SIGTERM\""));

// Main process exposes preview, pasted-text file handoff, line-buffered logs.
assert.ok(main.includes('path.join(app.getAppPath(), "daftar-kabupaten-kota-di-indonesia-excel.xlsx")'));
assert.ok(main.includes('ipcMain.handle("preview-input"'));
assert.ok(main.includes('ipcMain.handle("start-scraping"'));
assert.ok(main.includes('prepareLocationEntries'));
assert.ok(main.includes('pasted-locations.txt'));
assert.ok(main.includes('[scraperPath, inputPath, selectedLocationLevel]'));
assert.ok(main.includes('createLineBuffer'));
assert.ok(main.includes('app.isPackaged'));
assert.ok(main.includes('proc.stdin.write("STOP\\n")'));
assert.ok(main.includes('FB_SCRAPER_CONTROL: "1"'));
assert.ok(main.includes('taskkill'));
assert.ok(main.includes('setTimeout'));

// Preload passes source descriptors through unchanged.
assert.ok(preload.includes('previewInput: (payload)'));
assert.ok(preload.includes('ipcRenderer.invoke("preview-input", payload)'));
assert.ok(preload.includes('startScraping: (payload)'));
assert.ok(preload.includes('ipcRenderer.invoke("start-scraping", payload)'));

// Renderer UI supports auto level, pasted input, preview, and progress protocol.
assert.ok(html.includes('id="locationLevel"'));
assert.ok(html.includes('value="auto"'));
assert.ok(html.includes('value="kabupaten-kota"'));
assert.ok(html.includes('value="kecamatan"'));
assert.ok(html.includes('value="kelurahan-desa"'));
assert.ok(html.includes('id="locationText"'));
assert.ok(html.includes('id="previewSummary"'));
assert.ok(html.includes('id="previewList"'));
assert.ok(renderer.includes('previewInput('));
assert.ok(renderer.includes('parseProgressMessage'));
assert.ok(renderer.includes('startScraping({'));
assert.ok(renderer.includes('locationLevel: locationLevel.value'));
assert.ok(renderer.includes('text: locationText.value'));
assert.ok(renderer.includes('"skipped"'));

// Build includes resolver, reader, storage, and offline dataset.
for (const file of [
  "locationResolver.js",
  "inputReader.js",
  "scraperStorage.js",
  "data/**/*",
]) {
  assert.ok(packageJson.build.files.includes(file), `missing build file ${file}`);
}
assert.ok(packageJson.build.files.includes("daftar-kabupaten-kota-di-indonesia-excel.xlsx"));

console.log("Input dispatch self-check passed");
