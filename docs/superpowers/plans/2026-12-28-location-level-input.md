# Location-Level Input Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users choose Kabupaten/Kota or Kecamatan and scrape one-name-per-row Excel/CSV input, including bare names.

**Architecture:** Add a selector to the renderer and pass its value through preload/main IPC as a scraper argument. Keep location parsing in `excelInput.js`; accept bare and legacy numbered/prefixed rows, discard obvious headers/province rows, and normalize type prefixes before autocomplete.

**Tech Stack:** Electron, Node.js ESM, ExcelJS, assert-based Node self-checks.

**Spec:** `docs/superpowers/specs/2026-12-28-location-level-input-design.md`

## Global Constraints

- One selected location level applies to the whole file.
- `kabupaten-kota` is the default and preserves current behavior.
- Excel input remains first worksheet, first column.
- No added dependency; no Facebook or live-network test.
- Keep existing autocomplete interactions and result formats unchanged.

## Review Focus

- Bare Excel city/regency row gets included: test in Task 1.
- Bare Excel Kecamatan row gets included for Kecamatan mode: test in Task 1.
- Existing numbered/prefixed workbook rows remain accepted and normalized: test in Task 1.
- Header, title, province, blank, and non-string cells do not become keywords: test in Task 1.
- UI choice reaches child process and default is backward compatible: test in Task 2.

---

### Task 1: Parse bare names for selected location level

**Files:**
- Modify: `excelInput.js`
- Test: `test-excel-input.js`

**Interfaces:**
- `normalizeLocationKeyword(location, locationLevel = 'kabupaten-kota') -> string` strips leading numbering and matching `Kabupaten`, `Kota`, or `Kecamatan` prefix; returns `''` for metadata or a prefixed row from the other level.
- `locationsFromRows(values, locationLevel = 'kabupaten-kota') -> string[]`
- `readExcelLocations(filePath, locationLevel = 'kabupaten-kota') -> Promise<string[]>`
- Supported `locationLevel` values: `'kabupaten-kota'` and `'kecamatan'`.

- [ ] **Step 1: Add failing parser assertions** in `test-excel-input.js`: bare city/regency names survive in `kabupaten-kota` mode; bare district survives in `kecamatan` mode; numbered/prefixed old rows normalize; title/header/province, blank, and numeric values are excluded; other-level prefixed rows are excluded; `normalizeLocationKeyword` returns the same outcomes for CSV strings.
- [ ] **Step 2: Run `node test-excel-input.js` and confirm expected assertion failure.**
- [ ] **Step 3: Implement parser and level filtering** in `excelInput.js`, preserving first-column extraction and case-insensitive dedupe.
- [ ] **Step 4: Run `node test-excel-input.js`; expect exit 0.**

### Task 2: Expose selector and pass level into scraper

**Files:**
- Modify: `renderer/index.html`
- Modify: `renderer/app.js`
- Modify: `renderer/style.css` only if existing form styles do not cover native select
- Modify: `renderer/defaultInput.js` only if a small pure validation helper is needed
- Modify: `electron/preload.cjs`
- Modify: `electron/main.cjs`
- Modify: `scraper.js`
- Test: `test-input-dispatch.js`

**Interfaces:**
- UI select `#locationLevel`: `kabupaten-kota` (default) or `kecamatan`.
- `window.electronAPI.startScraping(csvPath, locationLevel)`.
- Main process starts `scraper.js` with `[scraperPath, csvFilePath, locationLevel]`.
- Scraper uses `process.argv[3]`, defaults missing/invalid CLI value to `'kabupaten-kota'`, and passes level into `readExcelLocations`; CSV uses same location normalization/filtering.

- [ ] **Step 1: Add failing dispatch assertions** in `test-input-dispatch.js` for both levels reaching `startScraping`, main's child arguments, and scraper defaulting to Kabupaten/Kota when no level argument exists.
- [ ] **Step 2: Run `node test-input-dispatch.js` and confirm expected assertion failure.**
- [ ] **Step 3: Add selector and wire its value through renderer → preload → IPC → child process → scraper.** Log the selected level before parsing; do not change scraping interactions.
- [ ] **Step 4: Run `node test-input-dispatch.js`, `node test-excel-input.js`, and `node test-csv-writer.js`; expect all exit 0.**
- [ ] **Step 5: Run `node --check` on changed JavaScript files and `git diff --check`; expect no errors.**
