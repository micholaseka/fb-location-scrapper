import assert from 'node:assert/strict';
import { locationsFromRows, getInputType, readExcelLocations } from './excelInput.js';

const values = [
  ['Daftar Kabupaten/Kota'],
  ['Provinsi Jawa Barat'],
  [null],
  ['  1. Kabupaten   Bandung  '],
  ['2. Kota Bandung'],
  ['3. kabupaten BANDUNG'],
  ['4. Kota Cimahi'],
  [42],
  ['Kabupaten tanpa nomor'],
  ['5. Kota'],
];
assert.deepEqual(locationsFromRows(values), ['Kabupaten Bandung', 'Kota Bandung', 'Kota Cimahi']);
assert.deepEqual(locationsFromRows([['judul'], [null]]), []);
assert.equal(getInputType('locations.XLSX'), 'xlsx');
assert.equal(getInputType('locations.csv'), 'csv');
assert.throws(() => getInputType('locations.txt'), /unsupported/i);
const locations = await readExcelLocations('./daftar-kabupaten-kota-di-indonesia-excel.xlsx');
assert.ok(locations.length > 0);
assert.ok(locations.every((name) => /^(Kabupaten|Kota)\s+.+$/i.test(name)));
