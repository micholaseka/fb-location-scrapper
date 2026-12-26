# Task 3 Report: Incremental CSV Output

## Status

Implemented and verified. Scraper/browser and Facebook/network were not run.

## TDD evidence

1. Added `test-csv-writer.js` first, asserting prior-file truncation, BOM/header once, multiple autocomplete rows, CSV escaping, failed/empty result row, and ordered second append.
2. Ran `node test-csv-writer.js` before production changes. RED: ESM import failed because `csvWriter.js` did not export `appendResultCsv`.
3. Implemented initialization and append functions, then adjusted one test expectation to correctly encode a quoted field and the exact empty-column count.
4. Ran test again: GREEN, `CSV writer self-check passed`.

## Changes

- `csvWriter.js`: added `initializeResultsCsv()` and `appendResultCsv()` using current headers and escaping; kept `writeResultsCsv()` as compatibility wrapper.
- `scraper.js`: initialize CSV once after location loading and append only most recently completed record; JSON/error snapshots remain per keyword.
- `test-csv-writer.js`: isolated filesystem self-check.

## Verification

- `node test-csv-writer.js` — passed.
- `node test-excel-input.js` — passed (no output on success).
- `node test-input-dispatch.js` — passed.
- `git diff --check` — passed.

## Concerns

- Existing `writeResultsCsv()` remains exported for `scraper_backup.js` compatibility; primary scraper uses incremental API.
- Two unrelated untracked `docs/` files were left untouched and excluded from commit.
