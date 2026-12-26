# Excel Location Input Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Use `daftar-kabupaten-kota-di-indonesia-excel.xlsx` as default scrape input while retaining CSV selection and avoiding repeated full CSV rewrites.

**Architecture:** Add a small Excel reader module that extracts numbered Kabupaten/Kota entries from the first worksheet. Electron exposes the bundled workbook path as the default input and accepts both `.xlsx` and `.csv`; scraper keeps CSV handling and delegates Excel extraction. CSV output gets initialized once and appended one completed keyword at a time, while JSON progress remains saved per keyword.

**Tech Stack:** Node.js ESM, Electron IPC, ExcelJS, Node `assert` self-check.

**Spec:** `docs/superpowers/specs/2026-12-26-excel-location-input-design.md`

## Global Constraints

- Use first worksheet; include rows whose first cell matches numbered `Kabupaten` or `Kota` entries; remove only leading numbering; deduplicate case-insensitively.
- Keep CSV input supported and outputs/browser profile under Electron `userData`.
- Bundle the workbook in Electron builds.
- Do not run Facebook or live-network checks.

## Review Focus

- Workbook missing or empty: fail clearly before browser launch; test both cases.
- Province headers, title, blank rows, and unexpected cell values: ignore; test filtering.
- Duplicate/case-variant place names: keep first occurrence only; test dedupe.
- Packaged app workbook path: resolve beside packaged scraper via `app.getAppPath()`; verify build file list includes workbook.
- Repeated CSV writes: initialize once and append each record without retaining stale data from prior run; test header and appended rows.

---

### Task 1: Excel extraction

**Files:**
- Create: `excelInput.js`
- Create: `test-excel-input.js`
- Modify: `package.json`, `package-lock.json`

**Interfaces:**
- Produces: `readExcelLocations(filePath) -> Promise<string[]>`; `getInputType(filePath) -> "xlsx" | "csv"`, throws for unsupported extensions; `locationsFromRows(values) -> string[]` for deterministic extraction assertions.

- [ ] **Step 1: Write failing assertions** in `test-excel-input.js` for row extraction, title/province/blank filtering, numbering removal, case-insensitive dedupe, and empty input.
- [ ] **Step 2: Run `node test-excel-input.js`** and confirm failure because `excelInput.js` is missing.
- [ ] **Step 3: Add ExcelJS and implement `readExcelLocations(filePath)`**. Read first worksheet, map first-column cell values, match only `/^\s*\d+\.\s*(Kabupaten|Kota)\s+.+$/i`, strip numbering, dedupe normalized whitespace/case, and reject empty results. Keep row extraction as a small pure helper export for deterministic assertions.
- [ ] **Step 4: Add an assertion using the repository workbook** that results are nonempty and contain only `Kabupaten`/`Kota` names; run `node test-excel-input.js` and confirm pass.

### Task 2: Default workbook and supported file selection

**Files:**
- Modify: `electron/main.cjs`, `electron/preload.cjs`, `renderer/index.html`, `renderer/app.js`, `scraper.js`, `package.json`

**Interfaces:**
- Main IPC: `get-default-input` returns the workbook path under `app.getAppPath()`.
- Existing `start-scraping(filePath)` accepts `.xlsx` or `.csv`; renderer initializes its input to the default workbook.

- [ ] **Step 1: Add a failing unit-level assertion for the input type dispatch**: `.xlsx` uses Excel extraction, `.csv` retains existing parsing, unsupported extension is rejected.
- [ ] **Step 2: Run the self-check** and confirm failure before dispatch exists.
- [ ] **Step 3: Update the file picker** to offer Excel and CSV; expose default workbook path via preload IPC; set default on renderer startup and update visible label to “Input Excel/CSV”. Include workbook in Electron `build.files`.
- [ ] **Step 4: Update `scraper.js`** to dispatch by `.xlsx`/`.csv` extension, keep existing CSV parser path, reject unsupported files clearly, and load Excel before starting Chromium.
- [ ] **Step 5: Run extraction and dispatch self-checks**; verify startup input resolves to the bundled workbook path in development and packaged path construction uses `app.getAppPath()`.

### Task 3: Incremental CSV output

**Files:**
- Modify: `csvWriter.js`, `scraper.js`
- Modify: `test-excel-input.js` or create `test-csv-writer.js`

**Interfaces:**
- `initializeResultsCsv(outputFile) -> void` truncates/creates output and writes header once.
- `appendResultCsv(record, outputFile) -> void` appends CSV rows for one completed keyword using existing escaping and headers.

- [ ] **Step 1: Write assertions** for CSV header initialization, one result with multiple autocomplete options, failed/empty result row, and second append.
- [ ] **Step 2: Run CSV self-check** and confirm failure before functions exist.
- [ ] **Step 3: Implement initialize/append using existing `HEADERS` and `escapeCsvValue`; preserve BOM and CRLF format.**
- [ ] **Step 4: Initialize CSV once before the scrape loop and append each completed record; remove per-keyword full CSV rewrite.** Keep per-keyword JSON/error snapshots for interruption recovery.
- [ ] **Step 5: Run CSV self-check and extraction tests; confirm old output is truncated at start and rows append in order.**

### Task 4: Final verification

**Files:** none

- [ ] Run `node test-excel-input.js` and CSV self-check.
- [ ] Run `node --check scraper.js`, `node --check excelInput.js`, and `node --check csvWriter.js`.
- [ ] Confirm no Facebook process/network test ran; report that live selector behavior remains unverified.
