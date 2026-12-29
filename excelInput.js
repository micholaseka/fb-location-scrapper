import ExcelJS from 'exceljs';
import { extname } from 'node:path';

export function getInputType(filePath) {
  const extension = extname(filePath).toLowerCase();
  if (extension === '.xlsx') return 'xlsx';
  if (extension === '.csv') return 'csv';
  if (extension === '.txt') return 'text';
  throw new Error(`Unsupported input file extension: ${extension || '(none)'}`);
}

export function normalizeLocationKeyword(location, locationLevel = 'kabupaten-kota') {
  if (typeof location !== 'string') return '';
  const name = location.trim().replace(/^\d+\.\s*/, '').replace(/\s+/g, ' ');
  if (!name || /^\d+(?:[.,]\d+)*$/.test(name) || /^(?:daftar\b|provinsi\b)/i.test(name) || /^(?:nama\s+)?(?:kabupaten(?:\/kota)?|kota|kecamatan|lokasi)$/i.test(name)) {
    return '';
  }

  const match = name.match(/^(Kabupaten|Kota|Kecamatan)\s+(.+)$/i);
  if (!match) return name;
  if (locationLevel === 'kecamatan') {
    return match[1].toLowerCase() === 'kecamatan' ? match[2] : '';
  }
  return match[1].toLowerCase() === 'kecamatan' ? '' : match[2];
}

export function locationsFromRows(values, locationLevel = 'kabupaten-kota') {
  const seen = new Set();
  const locations = [];
  for (const [value] of values) {
    const name = normalizeLocationKeyword(value, locationLevel);
    const key = name.toLocaleLowerCase();
    if (name && !seen.has(key)) {
      seen.add(key);
      locations.push(name);
    }
  }
  return locations;
}

export async function readExcelRawValues(filePath) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const worksheet = workbook.worksheets[0];
  const values = [];
  worksheet?.eachRow({ includeEmpty: false }, (row) => {
    const value = row.getCell(1).value;
    if (typeof value === 'string') {
      const text = value.trim();
      if (text) values.push(text);
    } else if (typeof value === 'number') {
      values.push(String(value));
    }
  });
  return values;
}

export async function readExcelLocations(filePath, locationLevel = 'kabupaten-kota') {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const worksheet = workbook.worksheets[0];
  const values = [];
  worksheet?.eachRow({ includeEmpty: true }, (row) => values.push([row.getCell(1).value]));
  const locations = locationsFromRows(values, locationLevel);
  const levelName = locationLevel === 'kecamatan' ? 'Kecamatan' : 'Kabupaten/Kota';
  if (!locations.length) throw new Error(`No ${levelName} locations found in ${filePath}`);
  return locations;
}
