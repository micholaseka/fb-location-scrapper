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
| "Kota Terverifikasi" & "Radius" diambil dari teks biru
| "📍 <kota> · <radius>" yang tampil di Marketplace setelah lokasi
| di-apply (dibaca oleh readActiveLocationLabel() di scraper.js) —
| ini dianggap sebagai kota RESMI dari hasil autocomplete tersebut,
| bukan sekadar teks mentah dari dropdown autocomplete.
|
| Kolom ini HANYA terisi untuk keyword yang lolos verifikasi
| apply+URL (hasil autocomplete <= 2). Untuk keyword yang di-skip
| dari verifikasi (>2 hasil), kolom ini dikosongkan.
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
 *
 * "Status URL" yang mungkin muncul:
 *   - "new"       -> URL baru, sukses dicek
 *   - "duplicate" -> lokasi ini sudah pernah di-apply sebelumnya
 *                    di run yang sama (URL atau signature-nya sama)
 *   - "not_found" -> opsi autocomplete tidak ketemu lagi saat verifikasi
 *   - "error"     -> proses verifikasi gagal (detail error ada di JSON)
 *   - "" (kosong) -> keyword ini punya >2 hasil autocomplete, jadi
 *                    verifikasi apply+URL di-skip sepenuhnya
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
