import fs from "node:fs";
import { parse } from "csv-parse/sync";
import {
  getInputType,
  readExcelRawValues,
} from "./excelInput.js";
import {
  parseTextEntries,
  resolveLocationEntries,
} from "./locationResolver.js";

function detectDelimiter(csvText) {
  const firstLine =
    csvText.split(/\r?\n/).find((line) => line.trim().length > 0) || "";
  const candidates = [",", ";", "\t", "|"];

  let bestDelimiter = ",";
  let bestCount = 0;
  for (const delimiter of candidates) {
    const count = firstLine.split(delimiter).length - 1;
    if (count > bestCount) {
      bestDelimiter = delimiter;
      bestCount = count;
    }
  }
  return bestDelimiter;
}

function normalizeHeader(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
}

const HEADER_NAMES = [
  "location",
  "lokasi",
  "city",
  "kota",
  "town",
  "region",
  "wilayah",
  "place",
];

function looksLikeHeader(row) {
  return row.some((cell) => HEADER_NAMES.includes(normalizeHeader(cell)));
}

function findLocationColumn(headers) {
  for (let i = 0; i < headers.length; i++) {
    if (HEADER_NAMES.includes(normalizeHeader(headers[i]))) return i;
  }
  return null;
}

export function extractCsvLocations(csvText) {
  const delimiter = detectDelimiter(csvText);
  const rows = parse(csvText, {
    delimiter,
    bom: true,
    skip_empty_lines: true,
    relax_column_count: true,
    trim: true,
  });

  if (rows.length === 0) return [];

  const firstRow = rows[0];
  if (looksLikeHeader(firstRow)) {
    const columnIndex = findLocationColumn(firstRow);
    if (columnIndex === null) {
      throw new Error("Kolom lokasi tidak ditemukan.");
    }
    return rows
      .slice(1)
      .map((row) => String(row[columnIndex] ?? "").trim())
      .filter(Boolean);
  }

  return rows.map((row) => String(row[0] ?? "").trim()).filter(Boolean);
}

async function readRawEntries(source) {
  const text = typeof source?.text === "string" ? source.text : "";
  if (text.trim()) return parseTextEntries(text);

  const filePath = source?.filePath ? String(source.filePath) : "";
  if (!filePath) {
    throw new Error("File Excel/CSV belum dipilih atau teks lokasi kosong.");
  }

  const inputType = getInputType(filePath);
  if (!fs.existsSync(filePath)) {
    throw new Error(`File tidak ditemukan: ${filePath}`);
  }

  if (inputType === "xlsx") return readExcelRawValues(filePath);
  const content = fs.readFileSync(filePath, "utf8");
  if (inputType === "csv") return extractCsvLocations(content);
  return parseTextEntries(content);
}

export async function prepareLocationEntries(source, level = "auto") {
  const rawEntries = await readRawEntries(source);
  if (rawEntries.length === 0) {
    throw new Error("Tidak ada lokasi di dalam input.");
  }

  const entries = resolveLocationEntries(rawEntries, { level });
  if (entries.length === 0) {
    throw new Error("Tidak ada lokasi yang cocok dengan level yang dipilih.");
  }
  return entries;
}
