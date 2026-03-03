import { spawn, spawnSync, ChildProcess } from "child_process";
import * as path from "path";
import * as fs from "fs";
import { app } from "electron";
import Store from "electron-store";
import { logger, sleep } from "./utils";

const store = new Store<{ backendPort?: number }>({ name: "voiceforge-app" });
const PORTS_TO_TRY = [8000, 8001, 8002];
const HEALTH_CHECK_INTERVAL_MS = 500;
const HEALTH_CHECK_MAX_WAIT_MS = 30000;

let backendProcess: ChildProcess | null = null;
let currentPort: number = 8000;

function getProjectRoot(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "backend");
  }
  return app.getAppPath();
}

function getLogDir(): string {
  const logsPath = app.getPath("logs");
  if (!fs.existsSync(logsPath)) {
    fs.mkdirSync(logsPath, { recursive: true });
  }
  return logsPath;
}

async function isPortInUse(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, {
      method: "GET",
      signal: AbortSignal.timeout(500),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function findPythonExe(): string {
  for (const exe of ["python", "python3", "py"]) {
    try {
      const r = spawnSync(exe, ["--version"], { timeout: 3000 });
      if (r.status === 0) return exe;
    } catch { continue; }
  }
  throw new Error("Python not found. Install Python 3.9+ and add to system PATH.");
}

async function tryStartPythonBackend(port: number): Promise<ChildProcess> {
  const projectRoot = getProjectRoot();
  const backendDir = path.join(projectRoot, "backend");
  const mainPy = path.join(backendDir, "main.py");
  const logPath = path.join(getLogDir(), "backend.log");
  const logStream = fs.createWriteStream(logPath, { flags: "a" });

  const tesseractDir = path.join(app.getAppPath(), "tesseract");
  const env = {
    ...process.env,
    PYTHONPATH: backendDir,
    PORT: String(port),
    ...(fs.existsSync(tesseractDir) ? {
      VOICEFORGE_TESSERACT_CMD: path.join(tesseractDir, "tesseract.exe"),
      TESSDATA_PREFIX: path.join(tesseractDir, "tessdata"),
    } : {}),
  };

  const pythonExe = findPythonExe();
  const proc = spawn(pythonExe, [mainPy], {
    cwd: projectRoot,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  proc.stdout?.on("data", (chunk: Buffer) => logStream.write(chunk));
  proc.stderr?.on("data", (chunk: Buffer) => logStream.write(chunk));
  proc.on("error", (err) => logger("error", "Backend process error", err));
  proc.on("exit", (code, signal) => {
    logger("info", "Backend process exited", { code, signal });
    backendProcess = null;
  });

  return proc;
}

function tryStartBundledBackend(port: number): ChildProcess {
  const resourcesPath = process.resourcesPath;
  const backendExe = path.join(resourcesPath, "backend", "VoiceForge-Backend", "VoiceForge-Backend.exe");
  const logPath = path.join(getLogDir(), "backend.log");
  const logStream = fs.createWriteStream(logPath, { flags: "a" });

  const tesseractDir = path.join(resourcesPath, "tesseract");
  const env = {
    ...process.env,
    PORT: String(port),
    ...(fs.existsSync(tesseractDir) ? {
      VOICEFORGE_TESSERACT_CMD: path.join(tesseractDir, "tesseract.exe"),
      TESSDATA_PREFIX: path.join(tesseractDir, "tessdata"),
    } : {}),
  };

  const proc = spawn(backendExe, [], {
    cwd: path.dirname(backendExe),
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  proc.stdout?.on("data", (chunk: Buffer) => logStream.write(chunk));
  proc.stderr?.on("data", (chunk: Buffer) => logStream.write(chunk));
  proc.on("error", (err) => logger("error", "Backend process error", err));
  proc.on("exit", (code, signal) => {
    logger("info", "Backend process exited", { code, signal });
    backendProcess = null;
  });

  return proc;
}

/**
 * Starts the backend: first checks if one is already running on known ports,
 * then tries to start one if not. Works for both dev (Python) and packaged (exe).
 */
export async function startBackend(): Promise<void> {
  for (const port of PORTS_TO_TRY) {
    if (await isPortInUse(port)) {
      currentPort = port;
      store.set("backendPort", port);
      logger("info", `Backend already running on port ${port}`);
      return;
    }
  }

  for (const port of PORTS_TO_TRY) {
    try {
      if (app.isPackaged) {
        backendProcess = tryStartBundledBackend(port);
      } else {
        backendProcess = await tryStartPythonBackend(port);
      }
      currentPort = port;
      store.set("backendPort", port);
      logger("info", `Starting backend on port ${port}`);
      return;
    } catch (e) {
      logger("warn", "Backend start failed for port " + port, e);
    }
  }

  throw new Error("Could not start backend on any of " + PORTS_TO_TRY.join(", "));
}

export async function waitForBackend(maxWaitMs: number = HEALTH_CHECK_MAX_WAIT_MS): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${currentPort}/api/health`, {
        method: "GET",
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) return true;
    } catch {
      // not ready yet
    }
    await sleep(HEALTH_CHECK_INTERVAL_MS);
  }
  return false;
}

export function stopBackend(): void {
  const proc = backendProcess;
  backendProcess = null;
  if (!proc) return;
  try {
    proc.kill("SIGTERM");
  } catch {
    // ignore
  }
  setTimeout(() => {
    try {
      proc.kill("SIGKILL");
    } catch {
      // ignore
    }
  }, 3000);
}

export function getBackendPort(): number {
  const stored = store.get("backendPort");
  if (stored != null) return stored;
  return currentPort;
}
