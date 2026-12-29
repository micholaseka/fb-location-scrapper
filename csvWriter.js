import fs from "node:fs";
import path from "node:path";

/**
 * Escape a value so it is safe inside a CSV cell.
 */
function escapeCsvValue(value) {
  const text = String(value ?? "");

  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

/*
|--------------------------------------------------------------------------
| KOLOM CSV
|--------------------------------------------------------------------------
|
| Scraper berjalan dalam mode autocomplete-only: bot hanya
| menangkap daftar saran dari dropdown autocomplete Facebook dan
| tidak mengklik opsi maupun tombol Terapkan. Karena itu kolom
| "Kota Terverifikasi", "Radius", "Status URL", dan "URL Marketplace"
| tetap dipertahankan untuk kompatibilitas format, tetapi kosong.
|
*/
const HEADERS = [
  "Keyword Dicari",
  "Nama (Autocomplete)",
  "Detail (Autocomplete)",
  "Kota Terverifikasi",
  "Radius",
  "Status Scrape",
  "Status URL",
  "URL Marketplace",
  "Level",
  "Provinsi",
  "Kabupaten/Kota",
  "Kecamatan",
  "Kelurahan/Desa",
  "Kode Pos",
];

function resolutionCells(record) {
  const resolution = record.resolution ?? {};
  return [
    resolution.level ?? "",
    resolution.provinsi ?? "",
    resolution.kabupatenKota ?? "",
    resolution.kecamatan ?? "",
    resolution.desaKelurahan ?? "",
    resolution.kodePos ?? "",
  ];
}

/**
 * Convert scraper records into a flat, mudah-dibaca CSV.
 * Satu hasil autocomplete = satu baris CSV.
 * Field verifikasi lama (activeCity/activeRadius/urlStatus/url)
 * didukung jika ada, tetapi kosong pada mode autocomplete-only.
 */
function recordRows(record) {
  const meta = resolutionCells(record);
  if (record.results?.length) {
    return record.results.map((item) => [
      record.keyword,
      item.name,
      item.detail,
      item.activeCity ?? "",
      item.activeRadius ?? "",
      record.status,
      item.urlStatus ?? "",
      item.url ?? "",
      ...meta,
    ]);
  }

  return [[record.keyword, "", "", "", "", record.status, "", "", ...meta]];
}

export function initializeResultsCsv(outputFile) {
  fs.mkdirSync(path.dirname(outputFile), { recursive: true });
  fs.writeFileSync(outputFile, `\ufeff${HEADERS.map(escapeCsvValue).join(",")}\r\n`, "utf8");
}

export function appendResultCsv(record, outputFile) {
  const rows = recordRows(record).map((row) => row.map(escapeCsvValue).join(",")).join("\r\n");
  fs.appendFileSync(outputFile, `${rows}\r\n`, "utf8");
}

export function writeResultsCsv(results, outputFile) {
  initializeResultsCsv(outputFile);
  for (const record of results) appendResultCsv(record, outputFile);
}
