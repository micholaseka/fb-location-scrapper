import { applyDefaultInput } from "./defaultInput.js";
import { parseProgressMessage } from "./progress.js";

const csvPath = document.getElementById("csvPath");
const locationLevel = document.getElementById("locationLevel");
const locationText = document.getElementById("locationText");
const previewSummary = document.getElementById("previewSummary");
const previewList = document.getElementById("previewList");

const selectCsv = document.getElementById("selectCsv");

const startButton = document.getElementById("startButton");

const stopButton = document.getElementById("stopButton");

const status = document.getElementById("status");

const progressBar = document.getElementById("progressBar");

const progressText = document.getElementById("progressText");

const progressPercent = document.getElementById("progressPercent");

const logContainer = document.getElementById("logContainer");

const MAX_LOG_LINES = 1200;
const MAX_PREVIEW_ITEMS = 200;

// ========================================
// STATUS BADGE
// ========================================

function setStatus(text, state = "idle") {
  status.textContent = text;
  status.dataset.status = state;
}

// ========================================
// LOG
// ========================================

/*
 * Menentukan class warna 1 baris log berdasarkan emoji/kata kunci
 * yang sudah dipakai scraper.js (✅ sukses, ❌ gagal/error,
 * ⚠️ warning/skip, sisanya dianggap info netral).
 */
function classifyLog(line) {
  if (/[✅🏁💾]/.test(line)) {
    return "log-success";
  }

  if (/[❌]/.test(line) || /gagal|error/i.test(line)) {
    return "log-error";
  }

  if (/[⚠️♻️]/.test(line)) {
    return "log-warning";
  }

  return "log-info";
}

function trimLogs() {
  while (logContainer.children.length > MAX_LOG_LINES) {
    logContainer.firstElementChild.remove();
  }
}

function addLog(message) {
  const lines = String(message)
    .split("\n")
    .filter((line) => line.trim() !== "");

  for (const line of lines) {
    const progress = parseProgressMessage(line);
    if (progress) {
      setProgress(progress.current, progress.total);
      continue;
    }

    const log = document.createElement("div");

    log.className = `log ${classifyLog(line)}`;

    const time = new Date().toLocaleTimeString();

    log.textContent = `${time} ${line}`;

    logContainer.appendChild(log);
  }

  trimLogs();
  logContainer.scrollTop = logContainer.scrollHeight;
}

// ========================================
// PROGRESS
// ========================================

function setProgress(current, total) {
  const percent = total > 0 ? Math.round((current / total) * 100) : 0;

  progressBar.style.width = `${percent}%`;

  progressText.textContent = `${current} / ${total} lokasi`;

  progressPercent.textContent = `${percent}%`;
}

// ========================================
// INPUT SOURCE & PREVIEW
// ========================================

function currentSource() {
  if (locationText.value.trim()) {
    return { text: locationText.value, filePath: "" };
  }
  return { text: "", filePath: csvPath.value };
}

function renderPreviewMessage(text) {
  previewSummary.textContent = text;
  previewList.replaceChildren();
}

function levelLabel(entry) {
  if (entry.level === "kabupaten-kota") return "Kabupaten/Kota";
  if (entry.level === "kecamatan") return "Kecamatan";
  if (entry.level === "kelurahan-desa") return "Kelurahan/Desa";
  if (entry.level === "provinsi") return "Provinsi";
  return "?";
}

function hierarchyLabel(entry) {
  return [
    entry.provinsi,
    entry.kabupatenKota,
    entry.kecamatan,
    entry.desaKelurahan,
    entry.kodePos ? `Kode Pos ${entry.kodePos}` : null,
  ]
    .filter(Boolean)
    .join(" > ");
}

function renderPreview(entries) {
  const resolved = entries.filter(
    (entry) => entry.resolutionStatus === "resolved",
  ).length;
  const ambiguous = entries.filter(
    (entry) => entry.resolutionStatus === "ambiguous",
  ).length;
  const unknown = entries.filter(
    (entry) => entry.resolutionStatus === "unknown",
  ).length;
  const skipped = entries.filter(
    (entry) => entry.resolutionStatus === "skipped",
  ).length;

  const parts = [`${entries.length} lokasi terbaca`];
  parts.push(`${resolved} terdeteksi`);
  if (ambiguous > 0) parts.push(`${ambiguous} ambigu`);
  if (unknown > 0) parts.push(`${unknown} tidak ditemukan`);
  if (skipped > 0) parts.push(`${skipped} dilewati (filter level)`);
  previewSummary.textContent = parts.join(" · ");

  previewList.replaceChildren();
  for (const entry of entries.slice(0, MAX_PREVIEW_ITEMS)) {
    const item = document.createElement("div");
    item.className = `preview-item preview-${entry.resolutionStatus}`;

    const left = document.createElement("span");
    left.className = "preview-keyword";
    left.textContent = `${entry.source} → ${entry.keyword}`;

    const right = document.createElement("span");
    right.className = "preview-meta";
    const hierarchy = hierarchyLabel(entry);
    right.textContent = entry.note
      ? `${levelLabel(entry)} · ${entry.note}`
      : hierarchy
        ? `${levelLabel(entry)} · ${hierarchy}`
        : levelLabel(entry);

    item.append(left, right);
    previewList.appendChild(item);
  }

  if (entries.length > MAX_PREVIEW_ITEMS) {
    const more = document.createElement("div");
    more.className = "preview-item";
    more.textContent = `... dan ${entries.length - MAX_PREVIEW_ITEMS} lokasi lainnya.`;
    previewList.appendChild(more);
  }
}

let previewTimer = null;
let previewSequence = 0;

async function refreshPreview() {
  const sequence = ++previewSequence;
  const source = currentSource();

  if (!source.text.trim() && !source.filePath) {
    renderPreviewMessage("Belum ada input lokasi.");
    return;
  }

  previewSummary.textContent = "⏳ Menghitung resolusi lokasi...";
  previewList.replaceChildren();

  try {
    const result = await window.electronAPI.previewInput({
      filePath: source.filePath,
      text: source.text,
      locationLevel: locationLevel.value,
    });

    if (sequence !== previewSequence) return;

    if (!result.ok) {
      renderPreviewMessage(`⚠️ ${result.error}`);
      return;
    }

    renderPreview(result.entries);
  } catch (error) {
    if (sequence !== previewSequence) return;
    renderPreviewMessage(`❌ Gagal membaca input: ${error.message}`);
  }
}

function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(refreshPreview, 250);
}

locationText.addEventListener("input", schedulePreview);
locationLevel.addEventListener("change", schedulePreview);

// ========================================
// DEFAULT INPUT + FILE PICKER
// ========================================

window.electronAPI.getDefaultInput().then((filePath) => {
  applyDefaultInput(csvPath, filePath);
  setStatus("Excel siap", "ready");
  refreshPreview();
});

selectCsv.addEventListener("click", async () => {
  addLog("📂 Membuka file picker...");

  try {
    const filePath = await window.electronAPI.selectCsv();

    if (!filePath) {
      addLog("⚠️ Pemilihan Excel/CSV dibatalkan.");

      return;
    }

    csvPath.value = filePath;
    locationText.value = "";

    setStatus("Input siap", "ready");

    addLog(`✅ Input dipilih: ${filePath}`);
    refreshPreview();
  } catch (error) {
    console.error(error);

    addLog(`❌ Gagal memilih Excel/CSV: ${error.message}`);
  }
});

// ========================================
// MULAI SCRAPING
// ========================================

startButton.addEventListener("click", async () => {
  const source = currentSource();

  if (!source.text.trim() && !source.filePath) {
    addLog("⚠️ Pilih file Excel/CSV atau tempel daftar lokasi terlebih dahulu.");

    setStatus("Pilih input", "warning");

    return;
  }

  addLog("🚀 Memulai scraper...");

  if (source.text.trim()) {
    addLog("📝 Input: teks tempelan");
  } else {
    addLog(`📄 Input: ${source.filePath}`);
  }
  addLog(`📍 Jenis lokasi: ${locationLevel.selectedOptions[0].textContent}`);

  setStatus("Berjalan", "running");

  startButton.disabled = true;

  stopButton.disabled = false;

  setProgress(0, 0);

  try {
    await window.electronAPI.startScraping({
      filePath: source.text.trim() ? "" : source.filePath,
      text: source.text,
      locationLevel: locationLevel.value,
    });
  } catch (error) {
    console.error(error);

    addLog(`❌ Gagal menjalankan scraper: ${error.message}`);

    setStatus("Error", "error");

    startButton.disabled = false;

    stopButton.disabled = true;
  }
});

// ========================================
// STOP
// ========================================

stopButton.addEventListener("click", async () => {
  addLog("⛔ Menghentikan scraper...");

  try {
    await window.electronAPI.stopScraping();
  } catch (error) {
    console.error(error);

    addLog(`❌ Gagal menghentikan scraper: ${error.message}`);
  }
});

// ========================================
// TERIMA LOG SCRAPER
// ========================================

window.electronAPI.onLog((message) => {
  addLog(message);
});

// ========================================
// TERIMA ERROR
// ========================================

window.electronAPI.onError((message) => {
  addLog(`❌ ${message}`);
});

// ========================================
// SCRAPER SELESAI
// ========================================

window.electronAPI.onFinished((result) => {
  startButton.disabled = false;

  stopButton.disabled = true;

  if (result.stopped) {
    setStatus("Dihentikan", "warning");

    addLog("⛔ Scraper dihentikan oleh pengguna.");
  } else if (result.success) {
    setStatus("Selesai", "success");

    addLog("================================");

    addLog("✅ SCRAPING SELESAI");

    addLog("================================");
  } else {
    setStatus("Gagal", "error");

    addLog(`❌ Scraper berhenti. Exit code: ${result.code}`);
  }
});

// ========================================
// INIT
// ========================================

setProgress(0, 0);

setStatus("Siap", "idle");

renderPreviewMessage("Preview lokasi akan tampil di sini.");

addLog("🟢 Sistem siap digunakan.");
