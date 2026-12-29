# Universal Indonesian location input and scraper optimization design

## Intent

Let the user feed a mixed list of Indonesian postal codes, kelurahan/desa, kecamatan, and kabupaten/kota names — from Excel, CSV, or pasted text — and have the app detect the location type and resolve it automatically against an offline, all-Indonesia reference dataset. At the same time, fix the correctness bugs and wasteful waits/writes found in the audit so long runs finish reliably and faster.

## Goals

- Accept per-entry input as: 5-digit postal code, kelurahan/desa name, kecamatan name, or kabupaten/kota name, with or without type prefixes, from all of Indonesia.
- Resolve each entry offline (no runtime network lookup) to its hierarchy: provinsi, kabupaten/kota, kecamatan, desa/kelurahan, kode pos.
- Auto-detect input level by default; keep explicit level filters (`Kabupaten/Kota`, `Kecamatan`) as optional narrowing.
- Support both file input (existing Excel first-column / CSV) and pasted text (one entry per line or comma-separated).
- Show a resolution preview before scraping so wrong/skipped entries are visible before browser work starts.
- Preserve incremental CSV/JSON output and add resolution metadata to output rows.
- Fix completion/exit-code bugs, make logging/progress structured, reduce avoidable waits and full JSON rewrites.

## Non-goals

- No live Facebook selector/verification-threshold changes beyond making existing waits event-driven.
- No automatic Facebook login.
- No online geocoding or external API dependency at runtime.
- No automatic expansion of a bare ambiguous name into every matching region (Facebook autocomplete already returns the candidate options for that name).

## Constraints

- Dataset must cover all of Indonesia, all four levels, and postal codes; bundled with the app and included in Electron build files.
- Scraper still parses/validates input before launching Chromium; outputs/profile stay under Electron `userData`.
- Existing `.xlsx`/`.csv` input and default workbook remain supported.
- Tests must not hit Facebook or the network; dataset files are committed so tests run offline.

## Approaches

- **Selected: bundled offline dataset from `cahyadsn/wilayah` + `cahyadsn/wilayah_kodepos`.** Both are MIT-licensed (Kepmendagri 2025). The committed compact JSON is ~2.3 MB: 38 provinces, 514 kabupaten/kota, 7,285 kecamatan, 83,762 desa/kelurahan, each village with its postal code. All queries are local and deterministic. Trade-off: repo/build grows by ~2.3 MB plus attribution file, and data updates require regenerating the file.
- **Rejected: runtime lookup to an external API.** Adds network dependency, failure modes, rate limits, and privacy concerns during scraping.
- **Rejected: using only the existing kabupaten/kota workbook.** Does not cover postal codes, kecamatan, or desa/kelurahan, and cannot disambiguate duplicate names.

For input resolution:

- **Selected: auto-detect per entry against a name/postal index.** Postal codes map to village-level records; prefixed names pick their level; bare names match across all levels. Unique match gives full metadata. Ambiguous bare name keeps the user's text as the search keyword and is flagged `ambiguous` with candidate count/level summary instead of guessing one region or exploding into dozens of keywords.
- **Rejected: expand ambiguous bare names to every matching region.** Produces huge unintended scrape lists and duplicate keywords.
- **Rejected: require explicit type per row / separate columns.** Adds manual formatting work and contradicts the automatic input request.

For scraper optimization:

- **Selected: event-driven autocomplete waits + line-buffered structured logs + periodic atomic JSON snapshots + graceful completion/shutdown.** Keeps Facebook interaction semantics but removes fixed sleeps where a DOM signal exists and stops the UI from hanging after the loop.
- **Rejected: parallel browser tabs/requests.** Higher throttling/blocking risk on Facebook accounts.

## Design

### Dataset and generator

- Add `scripts/build-location-data.mjs` (or equivalent committed generator script) documenting how `data/indonesia-locations.json` is produced from upstream SQL/JSON, plus `data/LICENSE-cahyadsn.txt` and source/date metadata inside the JSON.
- Compact shape (index-based to keep size ~2.3 MB):
  - `provinsi: string[]`
  - `kabupatenKota: [provinsiIndex, name][]`
  - `kecamatan: [kabupatenKotaIndex, name][]`
  - `desaKelurahan: [kecamatanIndex, name, postalCode][]`
- Include `data/**/*` in `package.json` `build.files`.

### Resolver (`locationResolver.js`)

- Pure module usable by Electron main and scraper.
- Normalization: trim, collapse whitespace, strip leading numbering, case-insensitive key (diacritics/punctuation-tolerant as needed), preserve display name.
- Entry detection:
  1. **5 digits**: postal-code index → one or more village records. Each yields a resolved entry with full hierarchy.
  2. **Prefixed** (`Kabupaten`, `Kota`, `Kecamatan`, `Kelurahan`, `Desa`, plus common variants like `Kel.`/`Kec.`): resolve within that level; strip prefix for matching only.
  3. **Bare name**: search province/kabupaten-kota/kecamatan/desa indices. One exact match → resolved metadata. Multiple matches → `ambiguous` (keep keyword as typed, record candidate count/types). Zero matches → `unknown` (still allowed as keyword, warning shown).
- Search keyword rule: use the most specific resolved name; if that name is duplicated at its level, qualify with its immediate parent name (`"<name>, <parent>"`) to reduce collisions. Deduplicate final entries case-insensitively by keyword; keep first metadata.
- Explicit level filter (`kabupaten-kota` / `kecamatan`) narrows accepted matches; `auto` (default) accepts all levels. Old workbooks still resolve correctly in auto mode.
- Input readers:
  - Excel: first worksheet, first column (existing behavior).
  - CSV: existing delimiter/header-aware extraction.
  - Pasted text: split on newlines/commas/semicolons.
- Each resolved entry: `{ source, keyword, level, provinsi, kabupatenKota, kecamatan, desaKelurahan, kodePos, resolutionStatus, note }`.

### UI and IPC

- Input section gets a mode switch or both: paste area (`textarea`) and file picker; whichever is used becomes the source. Default remains bundled workbook when nothing pasted/selected.
- Location level select gains `auto` ("Otomatis — semua level", default) while retaining `Kabupaten/Kota` and `Kecamatan` filters.
- `preview-input` IPC returns resolver output for current source/level; renderer shows count, resolved rows, and warnings (ambiguous/unknown/skipped) before Start.
- `start-scraping` accepts source descriptor (file path or pasted text) + level. Pasted text is passed to scraper via a generated input file under `userData` (or temp run file) so CLI args stay simple. Scraper resolves the same way standalone.
- Output CSV appends resolution metadata columns: `Level`, `Provinsi`, `Kabupaten/Kota`, `Kecamatan`, `Kelurahan/Desa`, `Kode Pos` (existing columns preserved order first). JSON records include resolved metadata per keyword.
- Package build includes resolver module and data file.

### Scraper reliability and performance

- Replace fixed `AUTOCOMPLETE_WAIT` polls with waiting until visible options exist and stabilize (short quiet-window check, bounded timeout); reduce/remove `BETWEEN_LOCATION_WAIT` and `slowMo`; wait for Marketplace trigger/login readiness instead of fixed 5 s where possible.
- After the loop: close the persistent context, flush JSON, and exit 0 so Electron receives `scraper-finished` and UI resets to "Selesai". Fatal errors set `process.exitCode = 1`.
- Handle SIGTERM/SIGINT: close browser, write final JSON, exit cleanly.
- Write JSON atomically (temp + rename) periodically and at end/on signal instead of rewriting after every keyword; keep CSV incremental. Avoid rewriting empty error file every iteration.
- Main process line-buffers child stdout/stderr before forwarding; renderer caps log DOM lines.
- Add structured progress line protocol (e.g. `@@PROGRESS|<current>|<total>`) consumed by renderer instead of regex over arbitrary logs.
- Gate DevTools behind development-mode/env rather than always opening.
- Shared helper for option extraction to remove duplicated parsing in scrape/verify paths.

### Tests and verification

- Resolver self-check: postal code → full hierarchy; each level with prefix; bare unique name; bare ambiguous name; unknown name; duplicate-name keyword qualification; dedupe; level filter; pasted-text parsing.
- Dataset integrity check: expected counts and non-empty postal codes for villages.
- Update `test-excel-input.js`, `test-input-dispatch.js`, `test-csv-writer.js` for new columns/API/args.
- Add unit-level checks for progress protocol/line buffering/JSON snapshot helper without launching Chromium.
- Run all self-checks, `node --check`, `git diff --check`; no live Facebook/network tests.

## Calls left to implementation

- Exact option-stability quiet window and timeout values (tuned conservatively to avoid flakiness).
- Exact CSV column header wording and JSON metadata field names.
- Pasted-text temp file naming under `userData`.
- Generator script language (Node preferred for repo consistency) and exact upstream fetch pin/date recorded in metadata.
