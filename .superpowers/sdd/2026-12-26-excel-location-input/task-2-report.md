# Task 2 report — Default workbook and supported file selection

## Result

Implemented Task 2. Default input resolves to `daftar-kabupaten-kota-di-indonesia-excel.xlsx` beside the packaged app via `app.getAppPath()`. File picker accepts `.xlsx` and `.csv`; scraper dispatches Excel files to `readExcelLocations()` and retains existing CSV parsing. Location loading finishes before Chromium launch. Outputs and browser profile remain relative to scraper working directory, which Electron sets to `app.getPath("userData")`.

## TDD evidence

- **RED:** Added `test-input-dispatch.js` first and ran `node test-input-dispatch.js`. It failed with `AssertionError` because `scraper.js` lacked `getInputType(inputPath)` dispatch. No production changes were retained before this RED run.
- **GREEN:** Implemented dispatch and integration, then ran `node test-input-dispatch.js`; output: `Input dispatch self-check passed`.
- The self-check also reads bundled workbook and confirms non-empty extraction, checks supported/unsupported extensions, confirms Excel/CSV branches, checks input load occurs before Chromium launch, checks default path construction, and confirms Electron build list includes `excelInput.js` and workbook.

## Files changed

- `scraper.js` — import Excel helpers; choose input via `getInputType`; keep CSV parser path; reject unsupported extensions before browser launch.
- `electron/main.cjs` — add `get-default-input` IPC using `app.getAppPath()`; picker offers Excel/CSV; update missing-file message.
- `electron/preload.cjs` — expose `getDefaultInput()`.
- `renderer/app.js` — initialize default workbook, update selection and input labels.
- `renderer/index.html` — label input as Excel/CSV.
- `package.json` — include `excelInput.js` and default workbook in Electron build files.
- `test-input-dispatch.js` — dispatch and bundled-workbook self-check.
- `daftar-kabupaten-kota-di-indonesia-excel.xlsx` — bundled default workbook.

Existing untracked plan/spec files under `docs/superpowers/` were left untouched and excluded from commit.

## Verification

Passed:

- `node test-input-dispatch.js`
- `node --check scraper.js`
- `node --check renderer/app.js`
- `node --check electron/main.cjs`
- `node --check electron/preload.cjs`
- `git diff --check`

Did not launch Electron or scraper. No Facebook or live-network checks run. No CSV output logic changed.

## Concerns

- Packaged `app.getAppPath()` behavior is verified through code-level path construction and build-file inclusion, not by creating/running a packaged Electron app.
- CSV parsing remains existing implementation; dispatch self-check verifies its existing parser is still the `.csv` branch, without starting scraper/browser.

## Commit

`Add default Excel input and file selection`.
