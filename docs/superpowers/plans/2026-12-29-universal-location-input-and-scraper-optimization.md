# Universal Location Input and Scraper Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Accept mixed Indonesian postal codes and all-level location names automatically, preview resolutions, write metadata to outputs, and fix scraper completion/performance issues.

**Architecture:** Commit an offline compact dataset and a pure `locationResolver.js`; a shared `inputReader.js` reads xlsx/csv/text then resolves entries. Electron main exposes preview and starts the scraper with file path or generated text file; the scraper resolves with the same module and writes resolution metadata to CSV/JSON. Scraper waits become event-driven, logs/progress structured, JSON atomic/periodic, and completion/signals clean.

**Tech Stack:** Electron, Node.js ESM, ExcelJS, csv-parse, Playwright, Node `assert` self-checks.

**Spec:** `docs/superpowers/specs/2026-12-29-universal-location-input-and-scraper-optimization-design.md`

## Global Constraints

- Offline dataset covers all Indonesia: 38 provinsi, 514 kabupaten/kota, 7,285 kecamatan, 83,762 desa/kelurahan with postal codes; include attribution/license and build files.
- Auto level is default; explicit `kabupaten-kota` / `kecamatan` filters remain supported.
- Bare ambiguous names keep typed keyword and are flagged, not expanded or guessed; unknown names stay with warning.
- Existing xlsx/csv and default workbook input remain supported; outputs/profile stay under Electron `userData`.
- Tests run offline; no live Facebook/network checks.

## Review Focus

- Postal-code entry resolving to multiple village records should produce all deduped keywords with hierarchy metadata.
- Duplicate regency base names (`Kabupaten Bandung` vs `Kota Bandung`) must not collapse to one keyword.
- Pasted text takes precedence only when non-empty; preview and start must resolve the same source.
- Process completion/stop must close browser and notify UI; fatal errors must return non-zero exit code.
- CSV row metadata must stay aligned for multi-result keywords and failed keywords.

---

### Task 1: Offline dataset generator and data

**Files:**
- Create: `scripts/build-location-data.mjs`
- Create: `data/indonesia-locations.json`
- Create: `data/LICENSE-cahyadsn.txt`
- Modify: `package.json`

**Interfaces:**
- Dataset JSON: `{ source, generatedAt, provinsi: string[], kabupatenKota: [provinceIdx, name][], kecamatan: [regencyIdx, name][], desaKelurahan: [districtIdx, name, postalCode][] }`
- Build files include `locationResolver.js`, `inputReader.js`, `progressProtocol.js`, `data/indonesia-locations.json`, `data/LICENSE-cahyadsn.txt`.

- [ ] **Step 1:** Write generator script fetching upstream `wilayah.sql` and `wilayah_kodepos.min.json`, parse SQL properly (handling doubled apostrophes), build compact arrays, write dataset and license copy.
- [ ] **Step 2:** Run generator; assert counts 38/514/7285/83762 and print JSON size (~2.3 MB).
- [ ] **Step 3:** Add build files entries and verify dataset parses.

### Task 2: Resolver module and tests

**Files:**
- Create: `locationResolver.js`
- Create: `test-location-resolver.js`

**Interfaces:**
- `loadLocationData(dataPath?) -> data` (cached)
- `parseTextEntries(text) -> string[]`
- `resolveLocationEntries(rawValues, { level = 'auto' } = {}) -> Entry[]`
- Entry: `{ source, keyword, level, provinsi, kabupatenKota, kecamatan, desaKelurahan, kodePos, resolutionStatus, note }`; level one of `kabupaten-kota`, `kecamatan`, `kelurahan-desa`, or `null` when ambiguous/unknown.
- `normalizeNameKey(value) -> string` exported for tests.

- [ ] **Step 1:** Write failing tests for counts/data integrity, postal lookup hierarchy, prefix levels, bare unique/ambiguous/unknown, duplicate Bandung keyword separation, dedupe, level filter, text parsing.
- [ ] **Step 2:** Implement indexes and resolver; keyword rule: base name unless duplicated at level, then path-qualified/full-name variants; preserve raw text for ambiguous/unknown.
- [ ] **Step 3:** Run `node test-location-resolver.js`; pass.

### Task 3: Shared input reader and API

**Files:**
- Modify: `excelInput.js` (add `readExcelRawValues`)
- Create: `inputReader.js`
- Create: `test-input-reader.js`

**Interfaces:**
- `getInputType(filePath)` supports `.xlsx`, `.csv`, `.txt` (update existing behavior/test expectations accordingly).
- `extractCsvLocations(csvText) -> string[]` moved from scraper.
- `prepareLocationEntries({ filePath, text }, level = 'auto') -> Promise<Entry[]>`

- [ ] **Step 1:** Add tests for CSV header/plain parsing, text source, xlsx raw first-column extraction, unsupported type rejection.
- [ ] **Step 2:** Implement reader using resolver.
- [ ] **Step 3:** Run reader tests and existing excel-input/csv tests; pass.

### Task 4: Scraper uses resolved entries, metadata output, reliability/performance

**Files:**
- Create: `scraperStorage.js` (atomic JSON write)
- Create: `renderer/progress.js` (marker format/parse)
- Create: `test-scraper-runtime.js`
- Modify: `scraper.js`
- Modify: `csvWriter.js`, `test-csv-writer.js`

**Interfaces:**
- Progress marker line: `@@PROGRESS|<current>|<total>|<keyword>`; `parseProgressMessage(message) -> { current, total, keyword } | null`.
- CSV headers append `Level,Provinsi,Kabupaten/Kota,Kecamatan,Kelurahan/Desa,Kode Pos`.
- Scraper records include `resolution` metadata; `loadLocations()` uses `prepareLocationEntries` and returns entries; dedupe by keyword.
- `writeJsonAtomic(file, data)` uses temp+rename.

- [ ] **Step 1:** Add failing tests for progress parser, atomic write, CSV metadata headers/escaping.
- [ ] **Step 2:** Implement helpers and update CSV writer.
- [ ] **Step 3:** Refactor scraper: resolved entries, record metadata, shared option extraction, event-driven autocomplete wait, reduced fixed waits, periodic atomic JSON, remove infinite wait, close browser on finish, non-zero fatal exit, SIGTERM/SIGINT cleanup, emit progress markers.
- [ ] **Step 4:** Run runtime/csv tests; pass.

### Task 5: UI/IPC preview, pasted input, auto level

**Files:**
- Create: `electron/lineBuffer.cjs`, `test-line-buffer.cjs`
- Modify: `electron/main.cjs`, `electron/preload.cjs`, `renderer/index.html`, `renderer/app.js`, `renderer/style.css`, `test-input-dispatch.js`

**Interfaces:**
- IPC `preview-input` accepts `{ filePath, text, locationLevel }` -> `{ ok, entries }` or throws.
- IPC `start-scraping` accepts same source descriptor; pasted text written to `userData/pasted-locations.txt`; spawn args remain `[scraperPath, inputPath, level]`.
- Preload exposes `previewInput(payload)` and `startScraping(payload)`.
- Main line-buffers stdout/stderr; stop kills process tree on Windows fallback; DevTools only dev/env.

- [ ] **Step 1:** Add tests for line buffer, IPC/source payload wiring, default input preservation.
- [ ] **Step 2:** Implement main/preload changes and scraper dispatch compatibility for `.txt`.
- [ ] **Step 3:** Update renderer: auto option default + kelurahan/desa, textarea, debounced preview list/summary, source precedence, progress marker parsing, log cap, stopped state handling.
- [ ] **Step 4:** Run input-dispatch test and `node --check`; pass.

### Task 6: Full verification

- [ ] Run all self-check scripts (`test-excel-input.js`, `test-input-dispatch.js`, `test-csv-writer.js`, `test-location-resolver.js`, `test-input-reader.js`, `test-scraper-runtime.js`, `test-line-buffer.cjs`).
- [ ] Run `node --check` on changed JS/CJS files and `git diff --check`.
- [ ] Confirm no live network/Facebook test ran.
