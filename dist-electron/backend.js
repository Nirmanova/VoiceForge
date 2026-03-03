"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.discoverBackendPort = discoverBackendPort;
exports.getBackendPortAsync = getBackendPortAsync;
exports.startBackendIfNotRunning = startBackendIfNotRunning;
exports.startBackend = startBackend;
exports.waitForBackend = waitForBackend;
exports.stopBackend = stopBackend;
exports.getBackendPort = getBackendPort;
const child_process_1 = require("child_process");
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const electron_1 = require("electron");
const electron_store_1 = __importDefault(require("electron-store"));
const utils_1 = require("./utils");
const store = new electron_store_1.default({ name: "voiceforge-app" });
const PORTS_TO_TRY = [8000, 8001, 8002];
const HEALTH_CHECK_INTERVAL_MS = 500;
const HEALTH_CHECK_MAX_WAIT_MS = 30000;
let backendProcess = null;
let currentPort = 8000;
function getProjectRoot() {
    if (electron_1.app.isPackaged) {
        return path.join(process.resourcesPath, "backend");
    }
    return electron_1.app.getAppPath();
}
function getLogDir() {
    const logsPath = electron_1.app.getPath("logs");
    if (!fs.existsSync(logsPath)) {
        fs.mkdirSync(logsPath, { recursive: true });
    }
    return logsPath;
}
async function isPortInUse(port) {
    try {
        const res = await fetch(`http://127.0.0.1:${port}/api/health`, {
            method: "GET",
            signal: AbortSignal.timeout(500),
        });
        return res.ok;
    }
    catch {
        return false;
    }
}
async function tryStartPythonBackend(port) {
    const projectRoot = getProjectRoot();
    const backendDir = path.join(projectRoot, "backend");
    const mainPy = path.join(backendDir, "main.py");
    const logPath = path.join(getLogDir(), "backend.log");
    const logStream = fs.createWriteStream(logPath, { flags: "a" });
    const env = {
        ...process.env,
        PYTHONPATH: backendDir,
        PORT: String(port),
    };
    const proc = (0, child_process_1.spawn)("python", [mainPy], {
        cwd: projectRoot,
        env,
        stdio: ["ignore", "pipe", "pipe"],
    });
    proc.stdout?.on("data", (chunk) => logStream.write(chunk));
    proc.stderr?.on("data", (chunk) => logStream.write(chunk));
    proc.on("error", (err) => (0, utils_1.logger)("error", "Backend process error", err));
    proc.on("exit", (code, signal) => {
        (0, utils_1.logger)("info", "Backend process exited", { code, signal });
        backendProcess = null;
    });
    return proc;
}
function tryStartBundledBackend(port) {
    const resourcesPath = process.resourcesPath;
    const backendExe = path.join(resourcesPath, "backend", "VoiceForge-Backend.exe");
    const logPath = path.join(getLogDir(), "backend.log");
    const logStream = fs.createWriteStream(logPath, { flags: "a" });
    const env = {
        ...process.env,
        PORT: String(port),
    };
    const proc = (0, child_process_1.spawn)(backendExe, [], {
        cwd: path.dirname(backendExe),
        env,
        stdio: ["ignore", "pipe", "pipe"],
    });
    proc.stdout?.on("data", (chunk) => logStream.write(chunk));
    proc.stderr?.on("data", (chunk) => logStream.write(chunk));
    proc.on("error", (err) => (0, utils_1.logger)("error", "Backend process error", err));
    proc.on("exit", (code, signal) => {
        (0, utils_1.logger)("info", "Backend process exited", { code, signal });
        backendProcess = null;
    });
    return proc;
}
/** Probe 8000, 8001, 8002 and set currentPort to the first that responds. Used when SKIP_BACKEND (e.g. .bat or dev). */
async function discoverBackendPort() {
    for (const port of PORTS_TO_TRY) {
        if (await isPortInUse(port)) {
            currentPort = port;
            store.set("backendPort", port);
            return port;
        }
    }
    currentPort = PORTS_TO_TRY[0];
    store.set("backendPort", currentPort);
    return currentPort;
}
const DISCOVERY_CACHE_MS = 2000;
let lastDiscoveryTime = 0;
let lastDiscoveredPort = null;
/** When SKIP_BACKEND, run discovery (cached 2s) so renderer gets the port where backend is actually listening. */
async function getBackendPortAsync() {
    if (process.env.SKIP_BACKEND === "true") {
        const now = Date.now();
        if (now - lastDiscoveryTime > DISCOVERY_CACHE_MS || lastDiscoveredPort === null) {
            lastDiscoveredPort = await discoverBackendPort();
            lastDiscoveryTime = now;
        }
        return lastDiscoveredPort;
    }
    return getBackendPort();
}
/** When SKIP_BACKEND and not packaged, start Python backend if not already running (e.g. "npm run dev" without .bat). */
async function startBackendIfNotRunning() {
    if (process.env.SKIP_BACKEND !== "true" || electron_1.app.isPackaged)
        return false;
    for (const port of PORTS_TO_TRY) {
        if (await isPortInUse(port)) {
            currentPort = port;
            store.set("backendPort", port);
            return true;
        }
    }
    for (const port of PORTS_TO_TRY) {
        try {
            backendProcess = await tryStartPythonBackend(port);
            currentPort = port;
            store.set("backendPort", port);
            return true;
        }
        catch (e) {
            (0, utils_1.logger)("warn", "Backend start failed for port " + port, e);
        }
    }
    return false;
}
async function startBackend() {
    if (process.env.SKIP_BACKEND === "true") {
        await discoverBackendPort();
        return;
    }
    for (const port of PORTS_TO_TRY) {
        const alreadyUp = await isPortInUse(port);
        if (alreadyUp) {
            currentPort = port;
            store.set("backendPort", port);
            return;
        }
    }
    for (const port of PORTS_TO_TRY) {
        try {
            if (electron_1.app.isPackaged) {
                backendProcess = tryStartBundledBackend(port);
            }
            else {
                backendProcess = await tryStartPythonBackend(port);
            }
            currentPort = port;
            store.set("backendPort", port);
            return;
        }
        catch (e) {
            (0, utils_1.logger)("warn", "Backend start failed for port " + port, e);
        }
    }
    throw new Error("Could not start backend on any of " + PORTS_TO_TRY.join(", "));
}
async function waitForBackend(maxWaitMs = HEALTH_CHECK_MAX_WAIT_MS) {
    const start = Date.now();
    while (Date.now() - start < maxWaitMs) {
        try {
            const res = await fetch(`http://127.0.0.1:${currentPort}/api/health`, {
                method: "GET",
                signal: AbortSignal.timeout(2000),
            });
            if (res.ok)
                return true;
        }
        catch {
            // not ready yet
        }
        await (0, utils_1.sleep)(HEALTH_CHECK_INTERVAL_MS);
    }
    return false;
}
function stopBackend() {
    const proc = backendProcess;
    backendProcess = null;
    if (!proc)
        return;
    try {
        proc.kill("SIGTERM");
    }
    catch {
        // ignore
    }
    setTimeout(() => {
        try {
            proc.kill("SIGKILL");
        }
        catch {
            // ignore
        }
    }, 3000);
}
function getBackendPort() {
    const stored = store.get("backendPort");
    if (stored != null)
        return stored;
    return currentPort;
}
