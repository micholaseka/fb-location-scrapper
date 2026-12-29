import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ExcelJS from "exceljs";
import {
  extractCsvLocations,
  prepareLocationEntries,
} from "./inputReader.js";

assert.deepEqual(
  extractCsvLocations("Lokasi,Extra\nKota Bandung,x\n60111,y\n"),
  ["Kota Bandung", "60111"],
);
assert.deepEqual(extractCsvLocations("Aceh Barat\n60111\n"), [
  "Aceh Barat",
  "60111",
]);
assert.deepEqual(
  extractCsvLocations('lokasi;catatan\n"Kota Bandung";x\n'),
  ["Kota Bandung"],
);

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "input-reader-"));
const csvPath = path.join(tempDir, "locations.csv");
const txtPath = path.join(tempDir, "locations.txt");
const xlsxPath = path.join(tempDir, "locations.xlsx");
fs.writeFileSync(csvPath, "Lokasi\nKota Bandung\n60111\n", "utf8");
fs.writeFileSync(txtPath, "Aceh Barat\n", "utf8");

const syntheticWorkbook = new ExcelJS.Workbook();
const sheet = syntheticWorkbook.addWorksheet("Sheet1");
sheet.addRow(["Location"]);
sheet.addRow(["Kota Bandung"]);
sheet.addRow([60111]);
await syntheticWorkbook.xlsx.writeFile(xlsxPath);

try {
  const fromCsv = await prepareLocationEntries({ filePath: csvPath });
  assert.deepEqual(
    fromCsv.map((entry) => entry.keyword),
    ["Kota Bandung", "Keputih"],
  );

  const fromText = await prepareLocationEntries({ text: "Aceh Barat\n60111" });
  assert.deepEqual(
    fromText.map((entry) => entry.keyword),
    ["Aceh Barat", "Keputih"],
  );

  const textWins = await prepareLocationEntries({
    filePath: path.join(tempDir, "missing.csv"),
    text: "60111",
  });
  assert.equal(textWins[0].keyword, "Keputih");

  const fromTxtFile = await prepareLocationEntries({ filePath: txtPath });
  assert.equal(fromTxtFile[0].keyword, "Aceh Barat");

  const fromWorkbook = await prepareLocationEntries({
    filePath: path.resolve("daftar-kabupaten-kota-di-indonesia-excel.xlsx"),
  });
  assert.ok(fromWorkbook.length > 0);
  assert.ok(fromWorkbook.every((entry) => entry.keyword));
  assert.ok(
    fromWorkbook.every(
      (entry) => !/^(?:daftar\b|sumber\b|provinsi\b)/i.test(entry.source),
    ),
  );

  const fromSyntheticXlsx = await prepareLocationEntries({
    filePath: xlsxPath,
  });
  assert.deepEqual(
    fromSyntheticXlsx.map((entry) => entry.source),
    ["Kota Bandung", "60111"],
  );

  const filtered = await prepareLocationEntries(
    { text: "Sukamaju" },
    "kecamatan",
  );
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].level, "kecamatan");

  const visibleSkipped = await prepareLocationEntries(
    { text: "Kabupaten Bandung" },
    "kecamatan",
  );
  assert.equal(visibleSkipped.length, 1);
  assert.equal(visibleSkipped[0].resolutionStatus, "skipped");

  const postalVillage = await prepareLocationEntries(
    { text: "60111" },
    "kelurahan-desa",
  );
  assert.equal(postalVillage[0].keyword, "Keputih");

  await assert.rejects(
    prepareLocationEntries({ filePath: path.join(tempDir, "missing.csv") }),
    /tidak ditemukan/i,
  );
  await assert.rejects(
    prepareLocationEntries({ filePath: path.join(tempDir, "file.pdf") }),
    /unsupported/i,
  );
  await assert.rejects(prepareLocationEntries({}), /belum dipilih|kosong/i);
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}

console.log("Input reader self-check passed");
