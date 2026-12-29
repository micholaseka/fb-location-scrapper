import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(ROOT, "data");
const WILAYAH_SQL_URL =
  "https://raw.githubusercontent.com/cahyadsn/wilayah/master/db/wilayah.sql";
const KODEPOS_JSON_URL =
  "https://raw.githubusercontent.com/cahyadsn/wilayah_kodepos/master/json/wilayah_kodepos.min.json";
const LICENSE_URL =
  "https://raw.githubusercontent.com/cahyadsn/wilayah/master/LICENSE";

function parseWilayahSql(sql) {
  const blocks = sql.matchAll(
    /INSERT INTO wilayah \(kode, nama\)\s*VALUES\s*([\s\S]*?);/g,
  );
  const tuple = /\('([^']*)',\s*'((?:[^']|'')*)'\)/g;
  const rows = [];

  for (const block of blocks) {
    for (const match of block[1].matchAll(tuple)) {
      rows.push([match[1], match[2].replace(/''/g, "'")]);
    }
  }

  return rows;
}

function buildCompactDataset(rows, postalByCode) {
  const provinsi = [];
  const kabupatenKota = [];
  const kecamatan = [];
  const desaKelurahan = [];
  const provinceIndex = new Map();
  const regencyIndex = new Map();
  const districtIndex = new Map();

  for (const [code, name] of rows) {
    if (code.split(".").length === 1) {
      provinceIndex.set(code, provinsi.length);
      provinsi.push(name);
    }
  }
  for (const [code, name] of rows) {
    if (code.split(".").length === 2) {
      regencyIndex.set(code, kabupatenKota.length);
      kabupatenKota.push([provinceIndex.get(code.split(".")[0]), name]);
    }
  }
  for (const [code, name] of rows) {
    if (code.split(".").length === 3) {
      districtIndex.set(code, kecamatan.length);
      const parent = code.split(".").slice(0, -1).join(".");
      kecamatan.push([regencyIndex.get(parent), name]);
    }
  }
  for (const [code, name] of rows) {
    if (code.split(".").length === 4) {
      const parent = code.split(".").slice(0, -1).join(".");
      desaKelurahan.push([
        districtIndex.get(parent),
        name,
        postalByCode.get(code) ?? "",
      ]);
    }
  }

  return { provinsi, kabupatenKota, kecamatan, desaKelurahan };
}

async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status}`);
  }
  return response.text();
}

async function main() {
  console.log("Fetching upstream region and postal-code data...");
  const [sql, kodeposText, license] = await Promise.all([
    fetchText(WILAYAH_SQL_URL),
    fetchText(KODEPOS_JSON_URL),
    fetchText(LICENSE_URL),
  ]);

  const rows = parseWilayahSql(sql);
  const postalByCode = new Map(Object.entries(JSON.parse(kodeposText)));
  const compact = buildCompactDataset(rows, postalByCode);

  const dataset = {
    source:
      "cahyadsn/wilayah + cahyadsn/wilayah_kodepos (Kepmendagri 2025, MIT)",
    generatedAt: new Date().toISOString().slice(0, 10),
    ...compact,
  };

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const outputPath = path.join(DATA_DIR, "indonesia-locations.json");
  const json = JSON.stringify(dataset);
  fs.writeFileSync(outputPath, json, "utf8");
  fs.writeFileSync(
    path.join(DATA_DIR, "LICENSE-cahyadsn.txt"),
    `${license.replace(/\n+$/, "")}\n`,
    "utf8",
  );

  console.log(
    JSON.stringify({
      provinsi: compact.provinsi.length,
      kabupatenKota: compact.kabupatenKota.length,
      kecamatan: compact.kecamatan.length,
      desaKelurahan: compact.desaKelurahan.length,
      bytes: Buffer.byteLength(json),
    }),
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
