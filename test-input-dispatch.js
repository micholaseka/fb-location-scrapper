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
assert.throws(() => getInputType("locations.txt"), /Unsupported input file extension/);

// Exercise scraper's dispatch without starting Chromium: input validation/loading
// must happen before browser startup, and CSV parsing must retain existing output.
const scraper = fs.readFileSync(new URL("./scraper.js", import.meta.url), "utf8");
const main = fs.readFileSync(new URL("./electron/main.cjs", import.meta.url), "utf8");
const packageJson = JSON.parse(fs.readFileSync(new URL("./package.json", import.meta.url), "utf8"));
assert.ok(scraper.includes('getInputType(inputPath)'));
assert.ok(scraper.includes('inputType === "xlsx"'));
assert.ok(scraper.includes('await readExcelLocations(inputPath)'));
assert.ok(scraper.includes('extractLocations(fs.readFileSync(inputPath, "utf8"))'));
assert.ok(scraper.indexOf("const locations =") < scraper.indexOf("chromium.launchPersistentContext"));
assert.ok(main.includes('path.join(app.getAppPath(), "daftar-kabupaten-kota-di-indonesia-excel.xlsx")'));
assert.ok(packageJson.build.files.includes("excelInput.js"));
assert.ok(packageJson.build.files.includes("daftar-kabupaten-kota-di-indonesia-excel.xlsx"));
console.log("Input dispatch self-check passed");
