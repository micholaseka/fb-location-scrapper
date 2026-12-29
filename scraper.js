import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { appendResultCsv, initializeResultsCsv } from "./csvWriter.js";
import { getInputType } from "./excelInput.js";
import { prepareLocationEntries } from "./inputReader.js";
import { writeJsonAtomic } from "./scraperStorage.js";
import { formatProgressMessage } from "./renderer/progress.js";

const FACEBOOK_URL = "https://www.facebook.com/marketplace/";

const AUTOCOMPLETE_TIMEOUT = 4000;
const AUTOCOMPLETE_STABLE_MS = 250;
const BETWEEN_LOCATION_WAIT = 200;

const MAX_RETRIES = 2;
const RETRY_DELAY = 2000;

const OUTPUT_FILE = path.resolve("autocomplete-results.json");
const CSV_OUTPUT_FILE = path.resolve("scraped-locations.csv");
const ERROR_FILE = path.resolve("scraper-errors.json");

/*
|--------------------------------------------------------------------------
| PROFIL BROWSER PERSISTEN
|--------------------------------------------------------------------------
|
| Folder ini menyimpan cookies, localStorage, dan session Facebook —
| persis seperti profil Chrome/Firefox biasa. Dengan ini, setelah
| login manual SATU KALI, bot akan tetap login di sesi berikutnya
| tanpa perlu login ulang, selama folder ini tidak dihapus.
|
| PENTING: folder ini berisi data sesi login akun Facebook — jangan
| pernah di-commit ke git atau dibagikan ke orang lain (sudah
| ditambahkan ke .gitignore).
|
*/
const USER_DATA_DIR = path.resolve("browser-profile");

/*
|--------------------------------------------------------------------------
| SELECTOR LOKASI (BILINGUAL)
|--------------------------------------------------------------------------
|
| Facebook menampilkan UI dalam Bahasa Indonesia ATAU Bahasa Inggris
| tergantung akun/browser. Selector di bawah ini sengaja ditulis
| dengan format "selectorA, selectorB" (koma) supaya Playwright
| mencari elemen yang cocok dengan SALAH SATU dari keduanya —
| jadi bot tetap jalan baik saat UI Indonesia maupun Inggris.
|
| CATATAN: kita SENGAJA tidak pakai class CSS Facebook (mis. "x193iq5w")
| karena class itu acak dan berubah tiap Facebook deploy versi baru.
| Kita pakai aria-label & role karena itu jauh lebih stabil.
|
*/

// Tombol trigger di sidebar Marketplace, bentuknya:
// <div role="button" aria-label="Lokasi: <nama tempat>, Dalam <radius>">
// Kita pakai "starts with" (^=) karena nama tempat & radius di
// dalam aria-label selalu berubah-ubah, cuma prefix-nya yang tetap.
const LOCATION_TRIGGER_SELECTOR =
  'div[role="button"][aria-label^="Lokasi:"], div[role="button"][aria-label^="Location:"]';

// Input combobox di dalam modal "Ubah Lokasi" / "Edit Location".
// Ini adalah selector yang SUDAH ADA sebelumnya di scraper ini
// (terbukti bekerja), sekarang ditambah versi Bahasa Indonesia.
const LOCATION_INPUT_SELECTOR =
  'input[role="combobox"][aria-label="Lokasi"], input[role="combobox"][aria-label="Location"]';

// Berapa lama bot menunggu modal "Ubah Lokasi" muncul setelah
// tombol trigger diklik.
const LOCATION_MODAL_TIMEOUT = 15_000;

// Berapa lama bot mengecek apakah input lokasi SUDAH terbuka
// sebelum mencoba klik tombol trigger (mis. modal kebetulan
// masih terbuka dari sesi sebelumnya).
const LOCATION_ALREADY_OPEN_CHECK_TIMEOUT = 3_000;

/*
|--------------------------------------------------------------------------
| INPUT
|--------------------------------------------------------------------------
*/

function ask(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

/*
|--------------------------------------------------------------------------
| INPUT LOKASI (Excel / CSV / teks) + RESOLUSI OTOMATIS
|--------------------------------------------------------------------------
*/

const LEVEL_LABELS = {
  auto: "Otomatis (semua level)",
  "kabupaten-kota": "Kabupaten/Kota",
  kecamatan: "Kecamatan",
  "kelurahan-desa": "Kelurahan/Desa",
};

function normalizeLevelArgument(value) {
  return Object.hasOwn(LEVEL_LABELS, value) ? value : "auto";
}

async function loadLocations() {
  const argumentPath = process.argv[2];
  const locationLevel = normalizeLevelArgument(process.argv[3]);

  let inputPath;

  if (argumentPath) {
    inputPath = path.resolve(argumentPath);
  } else {
    console.log("");
    console.log("📄 Masukkan path file Excel/CSV:");

    inputPath = path.resolve(await ask("> "));
  }

  if (!fs.existsSync(inputPath)) {
    throw new Error(`File tidak ditemukan:\n${inputPath}`);
  }

  const inputType = getInputType(inputPath);
  console.log("");
  console.log(`📁 Input ${inputType.toUpperCase()}: ${inputPath}`);
  console.log(`📍 Jenis lokasi: ${LEVEL_LABELS[locationLevel]}`);

  const entries = await prepareLocationEntries(
    { filePath: inputPath },
    locationLevel,
  );

  const skipped = entries.filter(
    (entry) => entry.resolutionStatus === "skipped",
  );
  const processable = entries.filter(
    (entry) => entry.resolutionStatus !== "skipped",
  );
  const ambiguous = processable.filter(
    (entry) => entry.resolutionStatus === "ambiguous",
  );
  const unknown = processable.filter(
    (entry) => entry.resolutionStatus === "unknown",
  );

  console.log(`📊 Total lokasi siap diproses: ${processable.length}`);
  if (skipped.length > 0) {
    console.log(
      `⏭️ ${skipped.length} lokasi dilewati karena tidak cocok dengan filter level:`,
    );
    for (const entry of skipped.slice(0, 10)) {
      console.log(`   - ${entry.source}: ${entry.note}`);
    }
    if (skipped.length > 10) {
      console.log(`   ... dan ${skipped.length - 10} lainnya.`);
    }
  }
  if (ambiguous.length > 0) {
    console.log(
      `⚠️ ${ambiguous.length} nama ambigu (tetap dicari apa adanya, lihat preview):`,
    );
    for (const entry of ambiguous.slice(0, 10)) {
      console.log(`   - ${entry.source}: ${entry.note}`);
    }
    if (ambiguous.length > 10) {
      console.log(`   ... dan ${ambiguous.length - 10} lainnya.`);
    }
  }
  if (unknown.length > 0) {
    console.log(
      `⚠️ ${unknown.length} lokasi tidak ditemukan di data wilayah Indonesia:`,
    );
    for (const entry of unknown.slice(0, 10)) {
      console.log(`   - ${entry.source}: ${entry.note}`);
    }
    if (unknown.length > 10) {
      console.log(`   ... dan ${unknown.length - 10} lainnya.`);
    }
  }

  if (processable.length === 0) {
    throw new Error(
      "Tidak ada lokasi yang dapat diproses pada level yang dipilih.",
    );
  }

  return processable;
}

/*
|--------------------------------------------------------------------------
| FILE STORAGE
|--------------------------------------------------------------------------
*/

function saveResults(results) {
  writeJsonAtomic(OUTPUT_FILE, results);
}

function saveErrors(errors) {
  writeJsonAtomic(ERROR_FILE, errors);
}

/*
|--------------------------------------------------------------------------
| DETEKSI & BUKA INPUT LOKASI (OTOMATIS)
|--------------------------------------------------------------------------
|
| Sebelumnya, user harus klik manual tombol "Lokasi" di sidebar
| Marketplace, lalu klik kolom input di dalam modal "Ubah Lokasi",
| baru scraper bisa mulai mengisi keyword.
|
| Fungsi-fungsi di bawah ini menggantikan langkah klik manual itu:
| bot sendiri yang mencari tombol trigger, mengkliknya, menunggu
| modal terbuka, lalu mencari kolom input di dalamnya.
|
| Login manual Facebook TETAP diperlukan (tidak diotomatisasi) —
| ini cuma menghilangkan langkah klik filter lokasi setelah login.
|
*/

/**
 * Mengecek apakah input lokasi SUDAH terlihat di layar tanpa
 * perlu klik apa pun. Berguna kalau modal "Ubah Lokasi" kebetulan
 * sudah terbuka (mis. sisa sesi sebelumnya, atau Facebook
 * langsung menampilkannya).
 *
 * Mengembalikan locator jika ditemukan, atau null jika tidak.
 */
async function findAlreadyOpenLocationInput(page) {
  const input = page.locator(LOCATION_INPUT_SELECTOR).first();

  try {
    await input.waitFor({
      state: "visible",
      timeout: LOCATION_ALREADY_OPEN_CHECK_TIMEOUT,
    });

    return input;
  } catch {
    // Belum ada / belum terlihat — nanti bot yang buka lewat trigger.
    return null;
  }
}

/**
 * Mencari & mengklik tombol trigger lokasi di sidebar
 * (mis. "Suruhan, Jawa Timur, Indonesia · Dalam 5 km"),
 * lalu menunggu modal "Ubah Lokasi" terbuka.
 */
async function openLocationModal(page) {
  const trigger = page.locator(LOCATION_TRIGGER_SELECTOR).first();

  console.log("🔍 Mencari tombol filter lokasi di sidebar...");

  await trigger.waitFor({
    state: "visible",
    timeout: LOCATION_MODAL_TIMEOUT,
  });

  console.log("🖱️ Klik tombol filter lokasi...");

  await trigger.click();

  console.log("⏳ Menunggu modal 'Ubah Lokasi' terbuka...");

  const input = page.locator(LOCATION_INPUT_SELECTOR).first();

  await input.waitFor({
    state: "visible",
    timeout: LOCATION_MODAL_TIMEOUT,
  });

  return input;
}

/**
 * Fungsi utama: memastikan input lokasi siap dipakai, dengan
 * urutan berikut —
 *
 * 1. Cek dulu apakah input sudah terbuka (tanpa klik apa pun).
 * 2. Kalau belum, cari & klik tombol trigger, lalu tunggu modal.
 *
 * Ini yang dipanggil dari main() menggantikan waitFor pasif
 * yang lama.
 */
async function ensureLocationInput(page) {
  const alreadyOpen = await findAlreadyOpenLocationInput(page);

  if (alreadyOpen) {
    console.log("✅ Input lokasi sudah terbuka, lanjut tanpa klik trigger.");

    return alreadyOpen;
  }

  const input = await openLocationModal(page);

  console.log("✅ Input Location ditemukan.");

  return input;
}

/*
|--------------------------------------------------------------------------
| SCRAPE AUTOCOMPLETE
|--------------------------------------------------------------------------
*/

async function readOptionsSignature(options) {
  try {
    const count = await options.count();
    if (count === 0) return "";
    const texts = (await options.allInnerTexts()).map((text) =>
      text.replace(/\s+/g, " ").trim(),
    );
    return `${count}|${texts.join("\u0001")}`;
  } catch {
    return "";
  }
}

async function waitForOptionsCleared(page, timeout = 800) {
  const options = page.locator('[role="option"]:visible');
  const deadline = Date.now() + timeout;

  while (Date.now() < deadline) {
    try {
      if ((await options.count()) === 0) return true;
    } catch {
      // Coba lagi sampai batas waktu.
    }
    await page.waitForTimeout(80);
  }
  return false;
}

async function enterKeyword(page, locationInput, keyword) {
  await locationInput.click();
  try {
    await locationInput.fill("");
  } catch {
    // Abaikan; fill keyword di bawah tetap dicoba.
  }
  await waitForOptionsCleared(page);

  const options = page.locator('[role="option"]:visible');
  const staleSignature = await readOptionsSignature(options);

  await locationInput.fill(keyword);
  console.log(`⌨️ Input: ${keyword}`);

  return staleSignature;
}

async function waitForAutocomplete(page, staleSignature = "") {
  const options = page.locator('[role="option"]:visible');
  const deadline = Date.now() + AUTOCOMPLETE_TIMEOUT;
  let lastSignature = "";
  let stableSince = 0;

  while (Date.now() < deadline) {
    const signature = await readOptionsSignature(options);

    if (signature && signature !== staleSignature) {
      if (signature === lastSignature) {
        if (Date.now() - stableSince >= AUTOCOMPLETE_STABLE_MS) {
          return;
        }
      } else {
        lastSignature = signature;
        stableSince = Date.now();
      }
    } else {
      lastSignature = "";
      stableSince = 0;
    }

    await page.waitForTimeout(100);
  }
}

async function readOptionValues(option) {
  const spans = option.locator("span");
  const spanCount = await spans.count();
  const values = [];

  for (let j = 0; j < spanCount; j++) {
    const text = (await spans.nth(j).innerText()).replace(/\s+/g, " ").trim();

    if (text && !values.includes(text)) {
      values.push(text);
    }
  }

  return {
    name: values[0] ?? "",
    detail: values[1] ?? "",
  };
}

async function scrapeAutocomplete(page, locationInput, keyword) {
  const staleSignature = await enterKeyword(page, locationInput, keyword);

  await waitForAutocomplete(page, staleSignature);

  const options = page.locator('[role="option"]:visible');
  const count = await options.count();

  console.log(`📋 Option ditemukan (mentah): ${count}`);

  const results = [];

  // Facebook kadang merender opsi autocomplete yang SAMA lebih dari
  // sekali di DOM (mis. elemen lama belum benar-benar hilang saat
  // yang baru muncul), jadi selector [role="option"]:visible bisa
  // menghitung 1 lokasi sebagai 2 elemen berbeda. Kita dedupe
  // berdasarkan isi (nama+detail) supaya hasil akhirnya tetap sesuai
  // jumlah lokasi ASLI, bukan jumlah elemen DOM.
  const seenSignatures = new Set();

  for (let i = 0; i < count; i++) {
    const values = await readOptionValues(options.nth(i));

    if (!values.name && !values.detail) {
      continue;
    }

    const signature = `${values.name}|||${values.detail}`.toLowerCase();

    if (seenSignatures.has(signature)) {
      continue;
    }

    seenSignatures.add(signature);

    results.push(values);
  }

  if (count !== results.length) {
    console.log(
      `🧹 ${count - results.length} opsi duplikat (elemen DOM ganda) dibuang — hasil final: ${results.length}`,
    );
  }

  return results;
}

/*
|--------------------------------------------------------------------------
| RETRY
|--------------------------------------------------------------------------
*/

async function scrapeWithRetry(page, locationInput, keyword) {
  let lastError = null;

  for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
    console.log(`🔄 Percobaan ${attempt}/${MAX_RETRIES + 1}`);

    try {
      const results = await scrapeAutocomplete(page, locationInput, keyword);

      return {
        success: true,
        results,
      };
    } catch (error) {
      lastError = error;

      if (shuttingDown) {
        return {
          success: false,
          error: "Scraper dihentikan.",
        };
      }

      console.error(`❌ Percobaan ${attempt} gagal:`);
      console.error(error.message);

      if (attempt <= MAX_RETRIES) {
        console.log(`⏳ Retry dalam ${RETRY_DELAY}ms...`);
        await page.waitForTimeout(RETRY_DELAY);
      }
    }
  }

  return {
    success: false,
    error: lastError?.message ?? "Unknown error",
  };
}

/*
|--------------------------------------------------------------------------
| MAIN
|--------------------------------------------------------------------------
*/

const results = [];
const errors = [];
let activeContext = null;
let shuttingDown = false;

async function closeBrowser() {
  if (!activeContext) return;
  const context = activeContext;
  activeContext = null;
  try {
    await context.close();
  } catch {
    // Browser mungkin sudah tertutup manual oleh user.
  }
}

function saveSnapshots() {
  saveResults(results);
  saveErrors(errors);
}

async function handleShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`⛔ ${signal} diterima — menyimpan progress dan menutup browser...`);
  try {
    saveSnapshots();
  } catch (error) {
    console.error(`⚠️ Gagal menyimpan snapshot: ${error.message}`);
  }
  await closeBrowser();
  process.exit(0);
}

process.on("SIGTERM", () => {
  void handleShutdown("SIGTERM");
});
process.on("SIGINT", () => {
  void handleShutdown("SIGINT");
});

if (process.env.FB_SCRAPER_CONTROL === "1") {
  const control = readline.createInterface({ input: process.stdin });
  control.on("line", (line) => {
    if (line.trim().toUpperCase() === "STOP") {
      void handleShutdown("STOP");
    }
  });
}

function buildResolution(entry) {
  return {
    level: entry.level ?? "",
    provinsi: entry.provinsi ?? "",
    kabupatenKota: entry.kabupatenKota ?? "",
    kecamatan: entry.kecamatan ?? "",
    desaKelurahan: entry.desaKelurahan ?? "",
    kodePos: entry.kodePos ?? "",
  };
}

async function main() {
  let savedErrorCount = -1;

  try {
    console.log("");
    console.log("========================================");
    console.log(" FB MARKETPLACE LOCATION SCRAPER");
    console.log("========================================");
    console.log("📝 Mode: autocomplete-only (tanpa klik opsi/apply)");

    const locations = await loadLocations();
    initializeResultsCsv(CSV_OUTPUT_FILE);

    console.log("");
    console.log("🚀 Menjalankan Chromium...");
    console.log(`💾 Profil browser: ${USER_DATA_DIR}`);

    // launchPersistentContext = browser + context jadi satu, dan
    // datanya (cookies, login, dll) disimpan ke USER_DATA_DIR di disk.
    // Ini menggantikan chromium.launch() + browser.newContext() yang
    // lama, yang sesinya selalu hilang tiap browser ditutup.
    activeContext = await chromium.launchPersistentContext(USER_DATA_DIR, {
      headless: false,
      viewport: {
        width: 1366,
        height: 768,
      },
    });
    const context = activeContext;

    const page = context.pages()[0] ?? (await context.newPage());

    await page.goto(FACEBOOK_URL, {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });

    console.log("✅ Marketplace terbuka.");
    console.log("🔐 Login Facebook jika diperlukan (cukup sekali saja).");

    for (let i = 0; i < locations.length; i++) {
      if (shuttingDown) break;

      const entry = locations[i];
      const keyword = entry.keyword;

      console.log(formatProgressMessage(i + 1, locations.length, keyword));

      console.log("");
      console.log("========================================");
      console.log(`📍 ${i + 1}/${locations.length}`);
      console.log(`🔎 ${keyword}`);
      const hierarchy = [
        entry.provinsi,
        entry.kabupatenKota,
        entry.kecamatan,
        entry.desaKelurahan,
        entry.kodePos ? `Kode Pos ${entry.kodePos}` : null,
      ]
        .filter(Boolean)
        .join(" > ");
      if (hierarchy) {
        console.log(`🧭 ${hierarchy}`);
      }
      if (entry.resolutionStatus && entry.resolutionStatus !== "resolved") {
        console.log(`⚠️ Status resolusi: ${entry.resolutionStatus} — ${entry.note}`);
      }
      console.log("========================================");

      // Pastikan modal input lokasi tersedia; kalau sudah terbuka
      // dari keyword sebelumnya, ensureLocationInput() memakainya
      // langsung tanpa klik trigger lagi.
      const locationInput = await ensureLocationInput(page);

      const response = await scrapeWithRetry(page, locationInput, keyword);
      const resolution = buildResolution(entry);

      if (response.success) {
        const finalResults = response.results;

        const record = {
          keyword,
          resolution,
          results: finalResults,
          resultCount: finalResults.length,
          status: "success",
        };

        results.push(record);

        console.log(`✅ ${finalResults.length} hasil autocomplete`);
      } else {
        const errorRecord = {
          keyword,
          resolution,
          status: "failed",
          error: response.error,
        };

        errors.push(errorRecord);

        console.log(`❌ Gagal: ${keyword}`);

        results.push({
          keyword,
          resolution,
          results: [],
          resultCount: 0,
          status: "failed",
        });
      }

      appendResultCsv(results[results.length - 1], CSV_OUTPUT_FILE);

      const processed = i + 1;
      const shouldSaveJson =
        processed % 5 === 0 || processed === locations.length;
      if (shouldSaveJson) {
        saveResults(results);
        console.log("💾 JSON progress tersimpan.");
      }
      if (errors.length !== savedErrorCount) {
        saveErrors(errors);
        savedErrorCount = errors.length;
      }
      console.log("💾 CSV progress tersimpan.");

      if (i < locations.length - 1) {
        await page.waitForTimeout(BETWEEN_LOCATION_WAIT);
      }
    }

    saveResults(results);
    saveErrors(errors);

    const successCount = results.filter(
      (item) => item.status === "success",
    ).length;

    const failedCount = results.filter(
      (item) => item.status === "failed",
    ).length;

    const totalAutocomplete = results.reduce(
      (total, item) => total + item.resultCount,
      0,
    );

    console.log("");
    console.log("========================================");
    console.log("🏁 SCRAPING SELESAI");
    console.log("========================================");
    console.log(`📍 Total lokasi : ${locations.length}`);
    console.log(`✅ Berhasil     : ${successCount}`);
    console.log(`❌ Gagal        : ${failedCount}`);
    console.log(`📋 Total hasil  : ${totalAutocomplete}`);
    console.log("");
    console.log(`💾 CSV     : ${CSV_OUTPUT_FILE}`);
    console.log(`💾 JSON    : ${OUTPUT_FILE}`);
    console.log(`⚠️ Errors  : ${ERROR_FILE}`);
    console.log("");
    console.log("✅ Browser ditutup.");

    await closeBrowser();
  } catch (error) {
    if (shuttingDown) {
      await closeBrowser();
      return;
    }

    console.error("");
    console.error("❌ FATAL ERROR");
    console.error("----------------------------------------");
    console.error(error.message);
    console.error("----------------------------------------");
    process.exitCode = 1;
    try {
      saveSnapshots();
    } catch {
      // Abaikan kegagalan snapshot saat fatal error.
    }
    await closeBrowser();
  }
}

main();
