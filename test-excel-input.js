import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { locationsFromRows, getInputType, normalizeLocationKeyword, readExcelLocations, readExcelRawValues } from './excelInput.js';
import { applyDefaultInput } from './renderer/defaultInput.js';

const values = [
  ['Daftar Kabupaten/Kota'],
  ['Provinsi Jawa Barat'],
  [null],
  ['  1. Kabupaten   Bandung  '],
  ['2. Kota Bandung'],
  ['3. kabupaten BANDUNG'],
  ['4. Kota Cimahi'],
  ['Aceh Barat'],
  [42],
  ['42'],
  ['Kabupaten tanpa nomor'],
  ['5. Kota'],
];
assert.deepEqual(locationsFromRows(values), ['Bandung', 'Cimahi', 'Aceh Barat', 'tanpa nomor']);
assert.deepEqual(locationsFromRows([['Lokasi'], [null]]), []);
assert.deepEqual(locationsFromRows([
  ['Daftar Kecamatan'],
  ['Provinsi Jawa Barat'],
  ['1. Kecamatan Cibeunying Kaler'],
  ['Kecamatan Sukajadi'],
  ['2. Kabupaten Bandung'],
  ['Nama Kecamatan'],
  [null],
  [42],
], 'kecamatan'), ['Cibeunying Kaler', 'Sukajadi']);
assert.equal(getInputType('locations.XLSX'), 'xlsx');
assert.equal(getInputType('locations.csv'), 'csv');
assert.equal(normalizeLocationKeyword('1. Kabupaten Aceh Barat'), 'Aceh Barat');
assert.equal(normalizeLocationKeyword('Kecamatan Cibeunying Kaler', 'kecamatan'), 'Cibeunying Kaler');
assert.equal(normalizeLocationKeyword('Kabupaten Bandung', 'kecamatan'), '');
assert.equal(normalizeLocationKeyword('Provinsi Jawa Barat'), '');
assert.equal(getInputType('locations.txt'), 'text');
assert.throws(() => getInputType('locations.pdf'), /unsupported/i);
const input = { value: '' };
input.value = '/picked.csv';
applyDefaultInput(input, '/late-default.xlsx');
assert.equal(input.value, '/picked.csv');
const unsetInput = { value: '' };
applyDefaultInput(unsetInput, '/default.xlsx');
assert.equal(unsetInput.value, '/default.xlsx');

const tempDir = await mkdtemp(join(tmpdir(), 'excel-input-'));
try {
  await assert.rejects(readExcelLocations(join(tempDir, 'missing.xlsx')));
  const emptyWorkbookPath = join(tempDir, 'empty.xlsx');
  const ExcelJS = (await import('exceljs')).default;
  await new ExcelJS.Workbook().xlsx.writeFile(emptyWorkbookPath);
  await assert.rejects(readExcelLocations(emptyWorkbookPath), /No Kabupaten\/Kota locations found/);
} finally {
  await rm(tempDir, { recursive: true, force: true });
}

const locations = await readExcelLocations('./daftar-kabupaten-kota-di-indonesia-excel.xlsx');
assert.ok(locations.length > 0);
assert.ok(locations.every((name) => !/^(Kabupaten|Kota|Kecamatan)\s+/i.test(name)));

const rawWorkbookDir = await mkdtemp(join(tmpdir(), 'excel-raw-'));
try {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Sheet1');
  sheet.addRow(['Location']);
  sheet.addRow(['Kota Bandung']);
  sheet.addRow([60111]);
  sheet.addRow([{ formula: 'A3', result: 60112 }]);
  sheet.getCell('A5').value = { richText: [{ text: 'Aceh ' }, { text: 'Barat' }] };
  sheet.addRow(['Daftar Nama Kabupaten dan Kota']);
  sheet.addRow(['sumber oleh www.example.test']);
  const workbookPath = join(rawWorkbookDir, 'raw.xlsx');
  await workbook.xlsx.writeFile(workbookPath);
  assert.deepEqual(await readExcelRawValues(workbookPath), [
    'Kota Bandung',
    '60111',
    '60112',
    'Aceh Barat',
  ]);
} finally {
  await rm(rawWorkbookDir, { recursive: true, force: true });
}
