const { app, BrowserWindow, ipcMain, dialog } = require("electron");

const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { spawn } = require("child_process");
const { createLineBuffer } = require("./lineBuffer.cjs");

let mainWindow = null;
let scraperProcess = null;
let stopRequested = false;

const ALLOWED_LEVELS = new Set([
  "auto",
  "kabupaten-kota",
  "kecamatan",
  "kelurahan-desa",
]);

function normalizeLevel(value) {
  return ALLOWED_LEVELS.has(value) ? value : "auto";
}

function normalizePayload(payload) {
  if (typeof payload === "string") {
    return { filePath: payload, text: "", locationLevel: "auto" };
  }
  return {
    filePath: typeof payload?.filePath === "string" ? payload.filePath : "",
    text: typeof payload?.text === "string" ? payload.text : "",
    locationLevel: normalizeLevel(payload?.locationLevel),
  };
}

async function loadInputReader() {
  const modulePath = path.join(__dirname, "../inputReader.js");
  return import(pathToFileURL(modulePath).href);
}

function streamLines(stream, channel, logPrefix, consoleFn) {
  const sendLine = (line) => {
    if (!line) return;
    consoleFn(logPrefix, line);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(channel, line);
    }
  };
  const lineBuffer = createLineBuffer(sendLine);
  stream.on("data", (chunk) => lineBuffer.push(chunk));
  stream.on("end", () => lineBuffer.flush());
}

app.disableHardwareAcceleration();

function createWindow() {
  console.log("================================");
  console.log("FB LOCATION SCRAPPER");
  console.log("================================");

  mainWindow = new BrowserWindow({
    width: 1100,
    height: 750,
    minWidth: 900,
    minHeight: 600,
    show: true,

    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const htmlPath = path.join(__dirname, "../renderer/index.html");

  console.log("Loading:", htmlPath);

  mainWindow.loadFile(htmlPath);

  if (!app.isPackaged || process.env.FB_SCRAPER_DEVTOOLS === "1") {
    mainWindow.webContents.openDevTools();
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

// ========================================
// PILIH INPUT
// ========================================

ipcMain.handle("get-default-input", () =>
  path.join(app.getAppPath(), "daftar-kabupaten-kota-di-indonesia-excel.xlsx"),
);

ipcMain.handle("select-csv", async () => {
  const result = await dialog.showOpenDialog({
    title: "Pilih File Excel/CSV/TXT",
    properties: ["openFile"],

    filters: [
      {
        name: "Excel/CSV/TXT Files",
        extensions: ["xlsx", "csv", "txt"],
      },
      {
        name: "All Files",
        extensions: ["*"],
      },
    ],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }

  return result.filePaths[0];
});

// ========================================
// PREVIEW INPUT
// ========================================

ipcMain.handle("preview-input", async (_event, payload) => {
  const source = normalizePayload(payload);
  try {
    const { prepareLocationEntries } = await loadInputReader();
    const entries = await prepareLocationEntries(
      { filePath: source.filePath, text: source.text },
      source.locationLevel,
    );
    return { ok: true, entries };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

// ========================================
// MULAI SCRAPING
// ========================================

function killScraperProcess() {
  const proc = scraperProcess;
  if (!proc) return false;
  stopRequested = true;

  let sentGracefully = false;
  if (proc.stdin && !proc.stdin.destroyed && !proc.stdin.writableEnded) {
    try {
      proc.stdin.write("STOP\n");
      sentGracefully = true;
    } catch {
      sentGracefully = false;
    }
  }

  const forceKill = () => {
    if (proc.exitCode !== null) return;
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(proc.pid), "/T", "/F"], {
        stdio: "ignore",
      });
    } else {
      try {
        proc.kill("SIGTERM");
      } catch {
        // Proses mungkin sudah selesai.
      }
    }
  };

  if (!sentGracefully) {
    forceKill();
  } else {
    setTimeout(forceKill, 5000);
  }

  return true;
}

ipcMain.handle("start-scraping", async (_event, payload) => {
  const source = normalizePayload(payload);

  if (scraperProcess) {
    throw new Error("Scraper sedang berjalan.");
  }

  const outputDir = app.getPath("userData");
  fs.mkdirSync(outputDir, { recursive: true });

  let inputPath = source.filePath;
  if (source.text.trim()) {
    inputPath = path.join(outputDir, "pasted-locations.txt");
    fs.writeFileSync(inputPath, source.text, "utf8");
  }

  if (!inputPath) {
    throw new Error("File Excel/CSV belum dipilih atau teks lokasi kosong.");
  }

  console.log("");
  console.log("================================");
  console.log("START SCRAPER");
  console.log("================================");
  const selectedLocationLevel = source.locationLevel;
  console.log("INPUT:", inputPath);
  console.log("LOCATION LEVEL:", selectedLocationLevel);

  const scraperPath = path.join(__dirname, "../scraper.js");

  console.log("SCRAPER:", scraperPath);

  /*
   * Kita menggunakan executable Electron itu sendiri (process.execPath),
   * BUKAN "node" dari sistem — user akhir tidak wajib install Node.js.
   *
   * ELECTRON_RUN_AS_NODE=1 membuat Electron menjalankan file yang
   * diberikan sebagai script Node biasa (bukan membuka window Electron
   * baru). Ini teknik standar buat Electron app yang perlu jalanin
   * child script Node tanpa bergantung pada instalasi Node terpisah.
   *
   * Sebelumnya di sini pakai spawn("node", ...) yang cuma jalan kalau
   * kebetulan ada Node.js ter-install di komputer user — di komputer
   * "bersih" (tanpa Node) ini gagal dengan error "spawn node ENOENT".
   */

  // Folder tempat hasil (JSON/CSV/error) & profil browser disimpan.
  // WAJIB folder yang bisa ditulis — folder aplikasi yang sudah
  // di-package (app.asar) itu READ-ONLY, jadi tidak boleh dipakai
  // sebagai cwd buat scraper.js menyimpan file.
  console.log("OUTPUT DIR:", outputDir);

  stopRequested = false;

  scraperProcess = spawn(
    process.execPath,
    [scraperPath, inputPath, selectedLocationLevel],
    {
      cwd: outputDir,

      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: "1",
        FB_SCRAPER_CONTROL: "1",
      },

      stdio: ["pipe", "pipe", "pipe"],
    },
  );

  scraperProcess.stdin.on("error", () => {
    // Pipe bisa tertutup lebih dulu saat proses sudah selesai.
  });

  // ====================================
  // STDOUT / STDERR (line-buffered)
  // ====================================

  streamLines(scraperProcess.stdout, "scraper-log", "[SCRAPER]", console.log);
  streamLines(
    scraperProcess.stderr,
    "scraper-error",
    "[SCRAPER ERROR]",
    console.error,
  );

  // ====================================
  // PROCESS ERROR
  // ====================================

  scraperProcess.on("error", (error) => {
    console.error("Gagal menjalankan scraper:", error);

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("scraper-error", error.message);

      mainWindow.webContents.send("scraper-finished", {
        success: false,
        code: null,
        error: error.message,
      });
    }

    scraperProcess = null;
  });

  // ====================================
  // PROCESS SELESAI
  // ====================================

  scraperProcess.on("close", (code) => {
    console.log("Scraper selesai. Exit code:", code);

    const wasStopped = stopRequested;
    stopRequested = false;

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("scraper-finished", {
        success: code === 0,
        stopped: wasStopped,
        code,
      });
    }

    scraperProcess = null;
  });

  return {
    started: true,
  };
});

// ========================================
// STOP SCRAPER
// ========================================

ipcMain.handle("stop-scraping", async () => {
  if (!scraperProcess) {
    return {
      stopped: false,
      message: "Tidak ada scraper yang sedang berjalan.",
    };
  }

  console.log("Menghentikan scraper...");

  killScraperProcess();

  return {
    stopped: true,
  };
});

// ========================================
// ELECTRON READY
// ========================================

app.whenReady().then(() => {
  console.log("Electron READY");

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// ========================================
// CLOSE APP
// ========================================

app.on("window-all-closed", () => {
  if (scraperProcess) {
    killScraperProcess();

    scraperProcess = null;
  }

  if (process.platform !== "darwin") {
    app.quit();
  }
});
