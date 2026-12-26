import ExcelJS from 'exceljs';
import { extname } from 'node:path';

export function getInputType(filePath) {
  const extension = extname(filePath).toLowerCase();
  if (extension === '.xlsx') return 'xlsx';
  if (extension === '.csv') return 'csv';
  throw new Error(`Unsupported input file extension: ${extension || '(none)'}`);
}

export function normalizeLocationKeyword(location) {
  return location.replace(/^(?:Kabupaten|Kota)\s+/i, '');
}

export function locationsFromRows(values) {
  const seen = new Set();
  const locations = [];
  for (const [value] of values) {
    if (typeof value !== 'string') continue;
    const match = value.match(/^\s*\d+\.\s*(Kabupaten|Kota)\s+.+$/i);
    if (!match) continue;
    const name = value.replace(/^\s*\d+\.\s*/, '').trim().replace(/\s+/g, ' ');
    const key = name.toLocaleLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      locations.push(name);
    }
  }
  return locations;
}

export async function readExcelLocations(filePath) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const worksheet = workbook.worksheets[0];
  const values = [];
  worksheet?.eachRow({ includeEmpty: true }, (row) => values.push([row.getCell(1).value]));
  const locations = locationsFromRows(values);
  if (!locations.length) throw new Error(`No Kabupaten/Kota locations found in ${filePath}`);
  return locations;
}
