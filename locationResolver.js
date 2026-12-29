import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DATA_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "data",
  "indonesia-locations.json",
);

const PREFIX_PATTERN =
  /^(Kabupaten|Kab\.?|Kota|Kecamatan|Kec\.?|Kelurahan|Kel\.?|Desa|Kampung|Provinsi|Prov\.?)\s+(.+)$/i;

const PROVINCE_ALIASES = new Map([
  ["dki jakarta", "daerah khusus ibukota jakarta"],
  ["jakarta", "daerah khusus ibukota jakarta"],
  ["di yogyakarta", "daerah istimewa yogyakarta"],
  ["diy", "daerah istimewa yogyakarta"],
]);

let cachedData = null;
const indexCache = new WeakMap();

export function loadLocationData(dataPath = DATA_PATH) {
  if (dataPath === DATA_PATH && cachedData) return cachedData;
  const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
  if (dataPath === DATA_PATH) cachedData = data;
  return data;
}

export function normalizeNameKey(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function cleanInput(value) {
  return String(value ?? "")
    .trim()
    .replace(/^\d+\.\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parsePrefix(cleaned) {
  const match = cleaned.match(PREFIX_PATTERN);
  if (!match) return null;

  const token = match[1].toLowerCase().replace(/\.$/, "");
  const name = match[2].trim();
  if (!name) return null;

  if (token === "kabupaten" || token === "kab") {
    return { level: "kabupaten-kota", regencyType: "kabupaten", name };
  }
  if (token === "kota") {
    return { level: "kabupaten-kota", regencyType: "kota", name };
  }
  if (token === "provinsi" || token === "prov") {
    return { level: "provinsi", name };
  }
  if (token === "kecamatan" || token === "kec") {
    return { level: "kecamatan", name };
  }
  if (
    token === "kelurahan" ||
    token === "kel" ||
    token === "desa" ||
    token === "kampung"
  ) {
    return { level: "kelurahan-desa", name };
  }
  return null;
}

function buildIndex(data) {
  const provinces = data.provinsi.map((rawName, provIdx) => {
    const name = String(rawName).trim();
    return { name, provIdx, key: normalizeNameKey(name) };
  });
  const regencies = data.kabupatenKota.map(([provIdx, rawName], regIdx) => {
    const officialName = String(rawName).trim();
    const type = /^Kabupaten\s+/i.test(officialName) ? "kabupaten" : "kota";
    const baseName = officialName.replace(
      /^(Kabupaten|Kota)\s+(?:Administrasi\s+)?/i,
      "",
    );
    return {
      name: baseName,
      officialName,
      type,
      provIdx,
      regIdx,
      key: normalizeNameKey(baseName),
      officialKey: normalizeNameKey(officialName),
    };
  });
  const districts = data.kecamatan.map(([regIdx, rawName], distIdx) => {
    const name = String(rawName).trim();
    return {
      name,
      regIdx,
      distIdx,
      key: normalizeNameKey(name),
    };
  });
  const villages = data.desaKelurahan.map(
    ([distIdx, rawName, postal], vilIdx) => {
      const name = String(rawName).trim();
      return {
        name,
        postal,
        distIdx,
        vilIdx,
        key: normalizeNameKey(name),
      };
    },
  );

  const regencyBaseCounts = new Map();
  for (const regency of regencies) {
    regencyBaseCounts.set(
      regency.key,
      (regencyBaseCounts.get(regency.key) ?? 0) + 1,
    );
  }
  const districtCounts = new Map();
  for (const district of districts) {
    districtCounts.set(
      district.key,
      (districtCounts.get(district.key) ?? 0) + 1,
    );
  }
  const villageCounts = new Map();
  for (const village of villages) {
    villageCounts.set(
      village.key,
      (villageCounts.get(village.key) ?? 0) + 1,
    );
  }

  const nameIndex = new Map();
  const addName = (key, candidate) => {
    if (!key) return;
    const list = nameIndex.get(key);
    if (list) list.push(candidate);
    else nameIndex.set(key, [candidate]);
  };

  for (const province of provinces) {
    addName(province.key, {
      level: "provinsi",
      provIdx: province.provIdx,
    });
  }
  for (const regency of regencies) {
    addName(regency.key, {
      level: "kabupaten-kota",
      regIdx: regency.regIdx,
    });
  }
  for (const district of districts) {
    addName(district.key, { level: "kecamatan", distIdx: district.distIdx });
  }
  for (const village of villages) {
    addName(village.key, {
      level: "kelurahan-desa",
      vilIdx: village.vilIdx,
    });
  }

  const postalIndex = new Map();
  for (const village of villages) {
    if (!village.postal) continue;
    const list = postalIndex.get(village.postal);
    if (list) list.push(village.vilIdx);
    else postalIndex.set(village.postal, [village.vilIdx]);
  }

  const officialRegencyIndex = new Map();
  for (const regency of regencies) {
    const list = officialRegencyIndex.get(regency.officialKey);
    if (list) list.push(regency.regIdx);
    else officialRegencyIndex.set(regency.officialKey, [regency.regIdx]);
  }

  return {
    data,
    provinces,
    regencies,
    districts,
    villages,
    regencyBaseCounts,
    districtCounts,
    villageCounts,
    nameIndex,
    postalIndex,
    officialRegencyIndex,
  };
}

function getIndex(data) {
  let index = indexCache.get(data);
  if (!index) {
    index = buildIndex(data);
    indexCache.set(data, index);
  }
  return index;
}

function regencyKeyword(index, regIdx) {
  const regency = index.regencies[regIdx];
  const count = index.regencyBaseCounts.get(regency.key) ?? 0;
  return count > 1 ? regency.officialName : regency.name;
}

function regencyQualifier(index, regIdx) {
  const regency = index.regencies[regIdx];
  const count = index.regencyBaseCounts.get(regency.key) ?? 0;
  return count > 1 ? regency.officialName : regency.name;
}

function districtKeyword(index, distIdx) {
  const district = index.districts[distIdx];
  const count = index.districtCounts.get(district.key) ?? 0;
  if (count <= 1) return district.name;
  return `${district.name}, ${regencyQualifier(index, district.regIdx)}`;
}

function villageKeyword(index, vilIdx) {
  const village = index.villages[vilIdx];
  const count = index.villageCounts.get(village.key) ?? 0;
  if (count <= 1) return village.name;
  const district = index.districts[village.distIdx];
  const districtCount = index.districtCounts.get(district.key) ?? 0;
  const parent =
    districtCount > 1
      ? `${district.name}, ${regencyQualifier(index, district.regIdx)}`
      : district.name;
  return `${village.name}, ${parent}`;
}

function baseEntry(source, keyword, fields = {}) {
  return {
    source,
    keyword,
    level: fields.level ?? null,
    provinsi: fields.provinsi ?? null,
    kabupatenKota: fields.kabupatenKota ?? null,
    kecamatan: fields.kecamatan ?? null,
    desaKelurahan: fields.desaKelurahan ?? null,
    kodePos: fields.kodePos ?? null,
    resolutionStatus: fields.resolutionStatus ?? "resolved",
    note: fields.note ?? "",
  };
}

function entryFromProvince(index, provIdx, source) {
  const province = index.provinces[provIdx];
  return baseEntry(source, province.name, {
    level: "provinsi",
    provinsi: province.name,
  });
}

function entryFromRegency(index, regIdx, source) {
  const regency = index.regencies[regIdx];
  const province = index.provinces[regency.provIdx];
  return baseEntry(source, regencyKeyword(index, regIdx), {
    level: "kabupaten-kota",
    provinsi: province.name,
    kabupatenKota: regency.officialName,
  });
}

function entryFromDistrict(index, distIdx, source) {
  const district = index.districts[distIdx];
  const regency = index.regencies[district.regIdx];
  const province = index.provinces[regency.provIdx];
  return baseEntry(source, districtKeyword(index, distIdx), {
    level: "kecamatan",
    provinsi: province.name,
    kabupatenKota: regency.officialName,
    kecamatan: district.name,
  });
}

function entryFromVillage(index, vilIdx, source, postalCode = null) {
  const village = index.villages[vilIdx];
  const district = index.districts[village.distIdx];
  const regency = index.regencies[district.regIdx];
  const province = index.provinces[regency.provIdx];
  return baseEntry(source, villageKeyword(index, vilIdx), {
    level: "kelurahan-desa",
    provinsi: province.name,
    kabupatenKota: regency.officialName,
    kecamatan: district.name,
    desaKelurahan: village.name,
    kodePos: postalCode ?? village.postal ?? null,
  });
}

function entryFromCandidate(index, candidate, source) {
  if (candidate.level === "provinsi") {
    return entryFromProvince(index, candidate.provIdx, source);
  }
  if (candidate.level === "kabupaten-kota") {
    return entryFromRegency(index, candidate.regIdx, source);
  }
  if (candidate.level === "kecamatan") {
    return entryFromDistrict(index, candidate.distIdx, source);
  }
  return entryFromVillage(index, candidate.vilIdx, source);
}

function unknownEntry(source, note) {
  return baseEntry(source, source, {
    resolutionStatus: "unknown",
    note,
  });
}

function skippedEntry(source, note) {
  return baseEntry(source, source, {
    resolutionStatus: "skipped",
    note,
  });
}

function candidateSummary(candidates) {
  const counts = {};
  for (const candidate of candidates) {
    counts[candidate.level] = (counts[candidate.level] ?? 0) + 1;
  }
  return Object.entries(counts)
    .map(([level, count]) => `${level}: ${count}`)
    .join(", ");
}

function resolveCandidates(index, candidates, source, filterLevel) {
  const filtered =
    filterLevel === "auto"
      ? candidates
      : candidates.filter((candidate) => candidate.level === filterLevel);

  if (filtered.length === 0) {
    return [
      skippedEntry(
        source,
        `Tidak cocok dengan filter level ${filterLevel} (kandidat: ${candidateSummary(candidates)}).`,
      ),
    ];
  }

  if (filtered.length === 1) {
    return [entryFromCandidate(index, filtered[0], source)];
  }

  return [
    baseEntry(source, source, {
      resolutionStatus: "ambiguous",
      note: `${filtered.length} kandidat (${candidateSummary(filtered)})`,
    }),
  ];
}

function resolvePrefixed(index, prefix, source, filterLevel) {
  const key = normalizeNameKey(prefix.name);

  if (prefix.level === "provinsi") {
    const lookupKey = PROVINCE_ALIASES.get(key) ?? key;
    const matches = index.provinces.filter(
      (province) => province.key === lookupKey,
    );
    if (matches.length === 0) {
      return [unknownEntry(source, `Lokasi "${prefix.name}" tidak ditemukan.`)];
    }
    if (filterLevel !== "auto" && filterLevel !== "provinsi") {
      return [
        skippedEntry(
          source,
          `Tidak cocok dengan filter level ${filterLevel}.`,
        ),
      ];
    }
    return matches.map((province) =>
      entryFromProvince(index, province.provIdx, source),
    );
  }

  if (prefix.level === "kabupaten-kota") {
    const matches = index.regencies.filter(
      (regency) => regency.key === key && regency.type === prefix.regencyType,
    );
    if (matches.length === 0) {
      return [unknownEntry(source, `Lokasi "${prefix.name}" tidak ditemukan.`)];
    }
    if (filterLevel !== "auto" && filterLevel !== "kabupaten-kota") {
      return [
        skippedEntry(
          source,
          `Tidak cocok dengan filter level ${filterLevel}.`,
        ),
      ];
    }
    return matches.map((regency) =>
      entryFromRegency(index, regency.regIdx, source),
    );
  }

  if (prefix.level === "kecamatan") {
    const matches = index.districts.filter(
      (district) => district.key === key,
    );
    if (matches.length === 0) {
      return [unknownEntry(source, `Lokasi "${prefix.name}" tidak ditemukan.`)];
    }
    if (filterLevel !== "auto" && filterLevel !== "kecamatan") {
      return [
        skippedEntry(
          source,
          `Tidak cocok dengan filter level ${filterLevel}.`,
        ),
      ];
    }
    return matches.map((district) =>
      entryFromDistrict(index, district.distIdx, source),
    );
  }

  const matches = index.villages.filter((village) => village.key === key);
  if (matches.length === 0) {
    return [unknownEntry(source, `Lokasi "${prefix.name}" tidak ditemukan.`)];
  }
  if (filterLevel !== "auto" && filterLevel !== "kelurahan-desa") {
    return [
      skippedEntry(source, `Tidak cocok dengan filter level ${filterLevel}.`),
    ];
  }
  return matches.map((village) =>
    entryFromVillage(index, village.vilIdx, source),
  );
}

function resolveSingle(index, cleaned, filterLevel) {
  const source = cleaned;

  if (/^\d{5}$/.test(cleaned)) {
    const villages = index.postalIndex.get(cleaned) ?? [];
    if (villages.length === 0) {
      return [unknownEntry(source, `Kode pos ${cleaned} tidak ditemukan.`)];
    }
    if (filterLevel !== "auto" && filterLevel !== "kelurahan-desa") {
      return [
        skippedEntry(
          source,
          `Kode pos ${cleaned} tidak cocok dengan filter level ${filterLevel} (kandidat: kelurahan-desa).`,
        ),
      ];
    }
    return villages.map((vilIdx) =>
      entryFromVillage(index, vilIdx, source, cleaned),
    );
  }

  const key = normalizeNameKey(cleaned);

  // Exact official regency names (e.g. "Kota Padang", "Kabupaten Bandung",
  // "Kota Administrasi Jakarta Selatan") must win over prefix parsing.
  const officialRegencies = index.officialRegencyIndex.get(key) ?? [];
  if (officialRegencies.length > 0) {
    if (filterLevel !== "auto" && filterLevel !== "kabupaten-kota") {
      return [
        skippedEntry(source, `Tidak cocok dengan filter level ${filterLevel}.`),
      ];
    }
    return officialRegencies.map((regIdx) =>
      entryFromRegency(index, regIdx, source),
    );
  }

  // Real dataset names that begin with a prefix token ("Kampung Paya",
  // "Kota Palak", "Kota Baru", ...) must resolve as their own name before
  // trying to interpret the first word as a type prefix.
  const exactCandidates = index.nameIndex.get(key) ?? [];
  if (exactCandidates.length > 0) {
    return resolveCandidates(index, exactCandidates, source, filterLevel);
  }

  const prefix = parsePrefix(cleaned);
  if (prefix) {
    return resolvePrefixed(index, prefix, source, filterLevel);
  }

  const aliasKey = PROVINCE_ALIASES.get(key) ?? key;
  const candidates = index.nameIndex.get(aliasKey) ?? [];

  if (candidates.length === 0) {
    return [
      unknownEntry(
        source,
        filterLevel === "auto"
          ? "Tidak ditemukan di data wilayah Indonesia."
          : `Tidak ditemukan di level ${filterLevel}.`,
      ),
    ];
  }

  return resolveCandidates(index, candidates, source, filterLevel);
}

export function resolveLocationEntries(rawValues, options = {}) {
  const requestedLevel = options.level ?? "auto";
  const allowed = new Set([
    "auto",
    "provinsi",
    "kabupaten-kota",
    "kecamatan",
    "kelurahan-desa",
  ]);
  const filterLevel = allowed.has(requestedLevel) ? requestedLevel : "auto";
  const data = loadLocationData();
  const index = getIndex(data);

  const entries = [];
  for (const raw of rawValues) {
    if (raw === null || raw === undefined) continue;
    const cleaned = cleanInput(raw);
    if (!cleaned) continue;
    entries.push(...resolveSingle(index, cleaned, filterLevel));
  }

  const seen = new Set();
  const deduped = [];
  for (const entry of entries) {
    const key = entry.keyword.toLowerCase().replace(/\s+/g, " ").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(entry);
  }
  return deduped;
}

export function parseTextEntries(text) {
  return String(text ?? "")
    .split(/[\r\n,;]+/)
    .map((value) => value.trim())
    .filter(Boolean);
}
