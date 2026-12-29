import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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
fs.writeFileSync(csvPath, "Lokasi\nKota Bandung\n60111\n", "utf8");
fs.writeFileSync(txtPath, "Aceh Barat\n", "utf8");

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

  const filtered = await prepareLocationEntries(
    { text: "Sukamaju" },
    "kecamatan",
  );
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].level, "kecamatan");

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
