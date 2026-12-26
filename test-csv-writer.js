import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { appendResultCsv, initializeResultsCsv } from "./csvWriter.js";

const directory = fs.mkdtempSync(path.join(os.tmpdir(), "csv-writer-"));
const outputFile = path.join(directory, "results.csv");
const header = "\ufeffKeyword Dicari,Nama (Autocomplete),Detail (Autocomplete),Kota Terverifikasi,Radius,Status Scrape,Status URL,URL Marketplace\r\n";

try {
  fs.writeFileSync(outputFile, "stale output");
  initializeResultsCsv(outputFile);
  assert.equal(fs.readFileSync(outputFile, "utf8"), header);

  appendResultCsv({
    keyword: "Jakarta",
    status: "success",
    results: [
      { name: "Jakarta, Barat", detail: 'Detail "one"', activeCity: "Jakarta", activeRadius: "10 km", urlStatus: "new", url: "https://example.test/1" },
      { name: "Jakarta Timur", detail: "Detail two", urlStatus: "duplicate", url: "https://example.test/2" },
    ],
  }, outputFile);
  appendResultCsv({ keyword: "Empty", status: "failed", results: [] }, outputFile);
  const csv = fs.readFileSync(outputFile, "utf8");
  assert.equal(csv.split("\r\n")[0], header.trimEnd());
  assert.equal(csv.match(/Keyword Dicari/g)?.length, 1);
  assert.ok(csv.includes('Jakarta,"Jakarta, Barat","Detail ""one""",Jakarta,10 km,success,new,https://example.test/1\r\n'));
  assert.ok(csv.includes("Jakarta,Jakarta Timur,Detail two,,,success,duplicate,https://example.test/2\r\n"));
  assert.ok(csv.endsWith("Empty,,,,,failed,,\r\n"));
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}

console.log("CSV writer self-check passed");
