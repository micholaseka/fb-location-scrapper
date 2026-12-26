# Excel location input and scraper performance design

## Intent

Run the existing location scrape automatically from `daftar-kabupaten-kota-di-indonesia-excel.xlsx`, without requiring manual CSV conversion. Reduce avoidable local work during long runs.

## Approaches

- **Selected: parse `.xlsx` in the app.** Add an Excel reader dependency, load the first worksheet, extract numbered `Kabupaten` and `Kota` rows, then pass the resulting names through the existing scraper flow. Bundle the workbook with packaged builds. Keep manual CSV input as fallback.
- CSV-only input: no new dependency, but requires manual conversion and does not meet the request.
- Custom ZIP/XML parsing: avoids dependency but adds brittle format-specific code; rejected.

## Scope

- Make the workbook the default input when present; retain CSV selection.
- Ignore title, province-heading, and blank rows. Preserve `Kabupaten`/`Kota` labels; remove only leading numbering such as `1. `; deduplicate case-insensitively.
- Show the selected/default source in the UI and keep current progress/results behavior.
- Reduce repeated full-output serialization/writes during a run, while preserving progress recovery after interruption. Avoid changing Facebook interaction semantics.
- Do not add parallel browser requests or change fixed waits without evidence; both could cause flaky results or account throttling.

## Constraints and calls

- Workbook sits beside project files in development and must be included in Electron packaging.
- Scraper outputs and browser profile remain under Electron `userData`.
- CSV remains supported. Invalid or empty workbook input must fail clearly, not silently scrape a partial list.
- Add one small test for worksheet-row extraction and filtering. Do not run Facebook or other live network checks.

## Not in scope

Security audit, changing selectors or retry behavior, scraping live endpoints during tests, and redesigning output formats.
