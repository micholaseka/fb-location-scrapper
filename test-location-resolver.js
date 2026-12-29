import assert from "node:assert/strict";
import {
  loadLocationData,
  normalizeNameKey,
  parseTextEntries,
  resolveLocationEntries,
} from "./locationResolver.js";

const data = loadLocationData();
assert.equal(data.provinsi.length, 38);
assert.equal(data.kabupatenKota.length, 514);
assert.equal(data.kecamatan.length, 7285);
assert.equal(data.desaKelurahan.length, 83762);
assert.ok(
  data.desaKelurahan.every(([, name, postal]) => name && /^\d{5}$/.test(postal)),
);

const postal = resolveLocationEntries(["60111"]);
assert.equal(postal.length, 1);
assert.deepEqual(
  {
    keyword: postal[0].keyword,
    level: postal[0].level,
    provinsi: postal[0].provinsi,
    kabupatenKota: postal[0].kabupatenKota,
    kecamatan: postal[0].kecamatan,
    desaKelurahan: postal[0].desaKelurahan,
    kodePos: postal[0].kodePos,
    resolutionStatus: postal[0].resolutionStatus,
  },
  {
    keyword: "Keputih",
    level: "kelurahan-desa",
    provinsi: "Jawa Timur",
    kabupatenKota: "Kota Surabaya",
    kecamatan: "Sukolilo",
    desaKelurahan: "Keputih",
    kodePos: "60111",
    resolutionStatus: "resolved",
  },
);

const multiPostal = resolveLocationEntries(["99085"]);
assert.equal(multiPostal.length, 108);
assert.equal(new Set(multiPostal.map((item) => item.keyword)).size, 108);

const district = resolveLocationEntries(["Kecamatan Cibeunying Kaler"]);
assert.equal(district[0].keyword, "Cibeunying Kaler");
assert.equal(district[0].level, "kecamatan");
assert.equal(district[0].kabupatenKota, "Kota Bandung");
assert.equal(district[0].resolutionStatus, "resolved");

const village = resolveLocationEntries(["Kelurahan Keputih"]);
assert.equal(village[0].keyword, "Keputih");
assert.equal(village[0].level, "kelurahan-desa");
assert.equal(village[0].kodePos, "60111");

const regencies = resolveLocationEntries(["Kabupaten Bandung", "Kota Bandung"]);
assert.equal(regencies[0].keyword, "Kabupaten Bandung");
assert.equal(regencies[1].keyword, "Kota Bandung");
assert.notEqual(regencies[0].keyword.toLowerCase(), regencies[1].keyword.toLowerCase());
assert.equal(regencies[0].level, "kabupaten-kota");
assert.equal(regencies[1].kabupatenKota, "Kota Bandung");

const bareRegency = resolveLocationEntries(["Aceh Barat"]);
assert.equal(bareRegency[0].keyword, "Aceh Barat");
assert.equal(bareRegency[0].level, "kabupaten-kota");
assert.equal(bareRegency[0].provinsi, "Aceh");

const ambiguous = resolveLocationEntries(["Sukamaju"]);
assert.equal(ambiguous.length, 1);
assert.equal(ambiguous[0].keyword, "Sukamaju");
assert.equal(ambiguous[0].level, null);
assert.equal(ambiguous[0].resolutionStatus, "ambiguous");
assert.match(ambiguous[0].note, /66/);

const duplicateDistrict = resolveLocationEntries(["Kecamatan Sukajadi"]);
assert.equal(duplicateDistrict.length, 2);
assert.ok(duplicateDistrict[0].keyword.startsWith("Sukajadi, "));
assert.ok(duplicateDistrict[1].keyword.startsWith("Sukajadi, "));
assert.notEqual(
  duplicateDistrict[0].keyword.toLowerCase(),
  duplicateDistrict[1].keyword.toLowerCase(),
);

const unknown = resolveLocationEntries(["Lokasi Fiktif 123"]);
assert.equal(unknown[0].keyword, "Lokasi Fiktif 123");
assert.equal(unknown[0].level, null);
assert.equal(unknown[0].resolutionStatus, "unknown");

const filteredMismatch = resolveLocationEntries(["Kabupaten Bandung"], {
  level: "kecamatan",
});
assert.equal(filteredMismatch.length, 0);

const filteredDistrict = resolveLocationEntries(["Sukamaju"], {
  level: "kecamatan",
});
assert.equal(filteredDistrict.length, 1);
assert.equal(filteredDistrict[0].resolutionStatus, "resolved");
assert.equal(filteredDistrict[0].level, "kecamatan");

const numbered = resolveLocationEntries(["1. Kabupaten Aceh Barat"]);
assert.equal(numbered[0].keyword, "Aceh Barat");

const deduped = resolveLocationEntries([
  "Aceh Barat",
  "aceh barat",
  "60111",
  "Keputih",
]);
assert.deepEqual(
  deduped.map((item) => item.keyword),
  ["Aceh Barat", "Keputih"],
);

assert.deepEqual(
  parseTextEntries("60111\nAceh Barat, Kota Bandung; Kecamatan Cibeunying Kaler\n\n"),
  ["60111", "Aceh Barat", "Kota Bandung", "Kecamatan Cibeunying Kaler"],
);
assert.equal(normalizeNameKey("  Kec. Cibeunying—Kaler "), "kec cibeunying kaler");

console.log("Location resolver self-check passed");
