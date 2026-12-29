import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { appendResultCsv, initializeResultsCsv } from "./csvWriter.js";

const directory = fs.mkdtempSync(path.join(os.tmpdir(), "csv-writer-"));
const outputFile = path.join(directory, "results.csv");
const header = "\ufeffKeyword Dicari,Nama (Autocomplete),Detail (Autocomplete),Kota Terverifikasi,Radius,Status Scrape,Status URL,URL Marketplace,Level,Provinsi,Kabupaten/Kota,Kecamatan,Kelurahan/Desa,Kode Pos\r\n";

try {
  fs.writeFileSync(outputFile, "stale output");
  initializeResultsCsv(outputFile);
  assert.equal(fs.readFileSync(outputFile, "utf8"), header);

  appendResultCsv({
    keyword: "Jakarta",
    status: "success",
    resolution: {
      level: "kabupaten-kota",
      provinsi: "DKI Jakarta",
      kabupatenKota: "Kota Jakarta",
      kecamatan: "",
      desaKelurahan: "",
      kodePos: "",
    },
    results: [
      { name: "Jakarta, Barat", detail: 'Detail "one"', activeCity: "Jakarta", activeRadius: "10 km", urlStatus: "new", url: "https://example.test/1" },
      { name: "Jakarta Timur", detail: "Detail two", urlStatus: "duplicate", url: "https://example.test/2" },
    ],
  }, outputFile);
  appendResultCsv({
    keyword: "AutocompleteOnly",
    status: "success",
    resolution: {
      level: "kecamatan",
      provinsi: "Jawa Barat",
      kabupatenKota: "Kota Bandung",
      kecamatan: "Sukolilo",
      desaKelurahan: "",
      kodePos: "",
    },
    results: [{ name: "Sukolilo, Jawa Timur", detail: "12 orang pernah singgah di sini" }],
  }, outputFile);
  appendResultCsv({
    keyword: "Empty",
    status: "failed",
    results: [],
    resolution: {
      level: "",
      provinsi: "",
      kabupatenKota: "",
      kecamatan: "",
      desaKelurahan: "",
      kodePos: "",
    },
  }, outputFile);
  const csv = fs.readFileSync(outputFile, "utf8");
  assert.equal(csv.split("\r\n")[0], header.trimEnd());
  assert.equal(csv.match(/Keyword Dicari/g)?.length, 1);
  assert.ok(csv.includes('Jakarta,"Jakarta, Barat","Detail ""one""",Jakarta,10 km,success,new,https://example.test/1,kabupaten-kota,DKI Jakarta,Kota Jakarta,,,\r\n'));
  assert.ok(csv.includes("Jakarta,Jakarta Timur,Detail two,,,success,duplicate,https://example.test/2,kabupaten-kota,DKI Jakarta,Kota Jakarta,,,\r\n"));
  const autoRow = [
    "AutocompleteOnly",
    '"Sukolilo, Jawa Timur"',
    "12 orang pernah singgah di sini",
    "",
    "",
    "success",
    "",
    "",
    "kecamatan",
    "Jawa Barat",
    "Kota Bandung",
    "Sukolilo",
    "",
    "",
  ].join(",");
  assert.ok(csv.includes(`${autoRow}\r\n`));
  const failedRow = ["Empty", "", "", "", "", "failed", "", "", "", "", "", "", "", ""].join(",");
  assert.ok(csv.endsWith(`${failedRow}\r\n`));
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}

console.log("CSV writer self-check passed");
