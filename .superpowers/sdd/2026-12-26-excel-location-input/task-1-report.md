# Task 1 report: Excel extraction

## TDD evidence

- RED command: `node test-excel-input.js`
- RED result: exit 1, `ERR_MODULE_NOT_FOUND` for `excelInput.js` imported by `test-excel-input.js`. This confirmed test setup and missing API were the failure cause.
- GREEN command: `node test-excel-input.js`
- GREEN result: exit 0 after implementation. Assertions cover filtering title/province/blank/unexpected values, leading numbering removal, case-insensitive dedupe, empty extraction, extension handling, and repository workbook extraction with nonempty Kabupaten/Kota-only results.

## Changes

- Added `excelInput.js`: `readExcelLocations`, `getInputType`, and `locationsFromRows`.
- Added `test-excel-input.js`: Node assert-based self-check using repository workbook.
- Added `exceljs` dependency and updated `package-lock.json`.

## Verification

- `node test-excel-input.js` — passed.
- Did not run scraper or live-network checks, per constraints. Repository has no general test script; `test-scraper.js` launches scraper and is out of scope.

## Concerns

- `npm install exceljs` reported 17 dependency audit findings (8 moderate, 8 high, 1 critical) across installed dependency tree. No `npm audit fix` run because that could alter unrelated dependencies.
- Existing untracked workbook and `docs/` were left untouched and excluded from Task 1 commit.

## Commit

Recorded below after commit.
