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
exports.getLastExternalFocusTime = getLastExternalFocusTime;
const electron_1 = require("electron");
const path = __importStar(require("path"));
const electron_store_1 = __importDefault(require("electron-store"));
const backend_1 = require("./backend");
const tray_1 = require("./tray");
const hotkeys_1 = require("./hotkeys");
const pill_1 = require("./pill");
const ipc_handlers_1 = require("./ipc-handlers");
const db_1 = require("./db");
const updater_1 = require("./updater");
const utils_1 = require("./utils");
const isDev = process.env.NODE_ENV === "development" || !electron_1.app.isPackaged;
const MIN_WIDTH = 520;
const MIN_HEIGHT = 420;
const DEFAULT_WIDTH = 680;
const DEFAULT_HEIGHT = 540;
const STORE_KEY_BOUNDS = "mainWindowBounds";
const store = new electron_store_1.default({
    name: "voiceforge-app",
});
let mainWindow = null;
let isRecording = false;
let lastExternalFocusTime = 0;
function getIsRecording() {
    return isRecording;
}
function getLastExternalFocusTime() {
    return lastExternalFocusTime;
}
function getPreloadPath() {
    return path.join(__dirname, "preload.js");
}
function createMainWindow() {
    const bounds = store.get(STORE_KEY_BOUNDS) ?? {
        x: 0,
        y: 0,
        width: DEFAULT_WIDTH,
        height: DEFAULT_HEIGHT,
    };
    const win = new electron_1.BrowserWindow({
        width: bounds.width,
        height: bounds.height,
        x: bounds.x,
        y: bounds.y,
        minWidth: MIN_WIDTH,
        minHeight: MIN_HEIGHT,
        title: "VoiceForge",
        frame: true,
        show: false,
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            preload: getPreloadPath(),
        },
    });
    win.on("close", (e) => {
        if (!global.isQuitting) {
            e.preventDefault();
            win.hide();
        }
        else {
            const b = win.getBounds();
            store.set(STORE_KEY_BOUNDS, b);
        }
    });
    win.on("closed", () => {
        mainWindow = null;
    });
    win.on("blur", () => {
        lastExternalFocusTime = Date.now();
        (0, tray_1.refreshTrayRecordingState)();
    });
    if (isDev) {
        win.loadURL("http://localhost:5000");
    }
    else {
        win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
    }
    return win;
}
function setupCsp() {
    electron_1.session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        const csp = isDev
            ? "default-src * 'unsafe-inline' 'unsafe-eval' data: blob:;"
            : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' http://localhost:* https:;";
        callback({
            responseHeaders: {
                ...details.responseHeaders,
                "Content-Security-Policy": [csp],
            },
        });
    });
}
electron_1.app.disableHardwareAcceleration?.();
electron_1.app.commandLine.appendSwitch("disable-features", "OutOfBlinkCors");
if (!electron_1.app.requestSingleInstanceLock()) {
    electron_1.app.quit();
    process.exit(0);
}
electron_1.app.on("second-instance", () => {
    if (mainWindow) {
        if (mainWindow.isMinimized())
            mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
    }
});
electron_1.app.on("window-all-closed", () => {
    // Keep running in tray; do not quit
});
electron_1.app.on("before-quit", () => {
    global.isQuitting = true;
    (0, backend_1.stopBackend)();
    (0, db_1.closeDb)();
    (0, utils_1.closeLogger)();
    (0, updater_1.stopUpdater)();
});
electron_1.app.whenReady().then(async () => {
    setupCsp();
    if (process.env.SKIP_BACKEND !== "true") {
        try {
            await (0, backend_1.startBackend)();
            const ready = await (0, backend_1.waitForBackend)(30000);
            if (!ready) {
                (0, ipc_handlers_1.showBackendErrorDialog)();
                return;
            }
        }
        catch (err) {
            (0, ipc_handlers_1.showBackendErrorDialog)();
            return;
        }
    }
    else {
        // Backend started externally (.bat or manual): wait up to 15s for it on 8000/8001/8002
        const skipWaitMs = 15000;
        const skipIntervalMs = 500;
        const skipDeadline = Date.now() + skipWaitMs;
        let backendUp = false;
        while (Date.now() < skipDeadline) {
            const port = await (0, backend_1.discoverBackendPort)();
            try {
                const res = await fetch(`http://127.0.0.1:${port}/api/health`, {
                    method: "GET",
                    signal: AbortSignal.timeout(500),
                });
                if (res.ok) {
                    backendUp = true;
                    break;
                }
            }
            catch {
                // not ready yet
            }
            await new Promise((r) => setTimeout(r, skipIntervalMs));
        }
        // If still not up and we're in dev (not packaged), start the backend ourselves so "npm run dev" works without .bat
        if (!backendUp && (await (0, backend_1.startBackendIfNotRunning)())) {
            await (0, backend_1.waitForBackend)(20000);
        }
    }
    await (0, db_1.initDb)();
    mainWindow = createMainWindow();
    (0, pill_1.createPillWindow)();
    (0, ipc_handlers_1.setMainWindowRef)(mainWindow);
    (0, tray_1.setMainWindowRef)(mainWindow);
    (0, hotkeys_1.setMainWindowRef)(mainWindow);
    (0, hotkeys_1.setPillWindowRef)(() => (0, pill_1.getPillWindow)());
    (0, updater_1.setMainWindowRef)(mainWindow);
    (0, hotkeys_1.setIsRecordingRef)(getIsRecording);
    (0, tray_1.setIsRecordingRef)(getIsRecording);
    (0, hotkeys_1.setRecordingStateSetter)((value) => {
        isRecording = value;
        (0, tray_1.refreshTrayRecordingState)();
    });
    const hotkeyResult = (0, hotkeys_1.registerHotkeys)((0, hotkeys_1.getHotkeySettings)());
    if (!hotkeyResult.ok && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("backend:error", `Hotkey ${hotkeyResult.failed ?? "unknown"} could not be registered. Change it in Settings.`);
    }
    (0, tray_1.createTray)();
    (0, ipc_handlers_1.registerIpcHandlers)();
    (0, ipc_handlers_1.setGetLastExternalFocusTime)(getLastExternalFocusTime);
    electron_1.ipcMain.on("recording:state", (_e, value) => {
        isRecording = Boolean(value);
        (0, tray_1.refreshTrayRecordingState)();
    });
    if (electron_1.app.isPackaged) {
        (0, updater_1.setupUpdater)();
        (0, tray_1.setCheckForUpdatesRef)(updater_1.checkForUpdates);
    }
    mainWindow.show();
    mainWindow.focus();
});
