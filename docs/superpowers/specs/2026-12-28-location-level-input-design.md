# Location-level input design

## Intent

Let users choose whether one input file contains Kabupaten/Kota or Kecamatan names, and let plain Excel names such as `Aceh Barat` work without a type prefix.

## Approach

- **Chosen:** Add a `Kabupaten/Kota` / `Kecamatan` selector in the Electron UI. Pass that choice through preload and main IPC to the scraper. Parse one location per row from Excel or CSV; accept bare names and legacy numbered/prefixed forms; remove numbering and known type prefixes before searching. Keep `Kabupaten/Kota` as the default for backward compatibility.
- **Rejected:** Infer granularity from text. Bare names do not encode whether they mean a city/regency or district, so inference cannot reliably choose.
- **Rejected:** Only broaden Excel parsing without a selector. This fixes bare names but leaves no explicit way to tell the user or engine which granularity the list represents.

## Scope and constraints

- UI selection applies to the entire file; mixed-level files are out of scope.
- Existing CSV/Excel selection, default workbook, autocomplete flow, outputs, and browser behavior remain unchanged.
- First worksheet, first column remains Excel input source. Ignore empty rows and obvious title/header/province rows; preserve valid location names whether prefixed or bare.
- Scraper continues sending the selected name as Facebook autocomplete keyword; it does not add a location hierarchy lookup.
- Tests cover both selected types, bare names, old prefixed/numbered rows, and irrelevant workbook headings.
