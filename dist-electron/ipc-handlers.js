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
exports.getContextSettings = getContextSettings;
exports.setGetLastExternalFocusTime = setGetLastExternalFocusTime;
exports.setMainWindowRef = setMainWindowRef;
exports.registerIpcHandlers = registerIpcHandlers;
exports.showBackendErrorDialog = showBackendErrorDialog;
const electron_1 = require("electron");
const path = __importStar(require("path"));
const electron_store_1 = __importDefault(require("electron-store"));
let keytar = null;
try {
    keytar = require("keytar");
}
catch {
    keytar = null;
}
const backend_1 = require("./backend");
const hotkeys_1 = require("./hotkeys");
const pill_1 = require("./pill");
const foreground_window_1 = require("./foreground-window");
const context_1 = require("./context");
const db_1 = require("./db");
const vad_1 = require("./vad");
const fs_utils_1 = require("./fs-utils");
const updater_1 = require("./updater");
const utils_1 = require("./utils");
const KEYCHAIN_SERVICE = "VoiceForge";
const API_KEYS = ["sarvam", "openai", "anthropic", "groq", "gemini", "elevenlabs"];
let mainWindowRef = null;
const settingsStore = new electron_store_1.default({ name: "voiceforge-app" });
let getLastExternalFocusTimeRef = () => 0;
let _contextEnabled = true;
let _contextLevel = "app-only";
function getContextSettings() {
    return { enabled: _contextEnabled, level: _contextLevel };
}
function setGetLastExternalFocusTime(fn) {
    getLastExternalFocusTimeRef = fn;
}
function setMainWindowRef(win) {
    mainWindowRef = win;
}
function sendToRenderer(channel, ...args) {
    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
        mainWindowRef.webContents.send(channel, ...args);
    }
}
function getIconPath() {
    const base = electron_1.app.isPackaged ? process.resourcesPath : path.join(electron_1.app.getAppPath(), "build");
    return path.join(base, "icon.ico");
}
function registerIpcHandlers() {
    electron_1.ipcMain.handle("app:get-version", () => electron_1.app.getVersion());
    electron_1.ipcMain.handle("app:get-backend-port", () => (0, backend_1.getBackendPort)());
    electron_1.ipcMain.handle("app:quit", () => {
        global.isQuitting = true;
        electron_1.app.quit();
    });
    electron_1.ipcMain.handle("app:minimize", () => {
        if (mainWindowRef && !mainWindowRef.isDestroyed())
            mainWindowRef.minimize();
    });
    electron_1.ipcMain.handle("app:open-logs", () => electron_1.shell.openPath(electron_1.app.getPath("logs")));
    electron_1.ipcMain.handle("app:open-user-data", () => electron_1.shell.openPath(electron_1.app.getPath("userData")));
    electron_1.ipcMain.handle("app:toggle-window", () => {
        if (!mainWindowRef || mainWindowRef.isDestroyed())
            return;
        if (mainWindowRef.isVisible())
            mainWindowRef.hide();
        else {
            mainWindowRef.show();
            mainWindowRef.focus();
        }
    });
    electron_1.ipcMain.handle("hotkeys:update", async (_e, newHotkeys) => {
        const current = (0, hotkeys_1.getHotkeySettings)();
        const merged = { ...current, ...newHotkeys };
        (0, hotkeys_1.setHotkeySettings)(merged);
        const result = (0, hotkeys_1.registerHotkeys)(merged);
        return result;
    });
    electron_1.ipcMain.handle("hotkeys:validate", async (_e, accelerator) => (0, hotkeys_1.validateHotkey)(accelerator));
    electron_1.ipcMain.handle("paste:execute", async (_e, text) => {
        if (!text || typeof text !== "string") {
            console.log("[VoiceForge] paste:execute skipped: no text");
            return { success: false, fallback: "clipboard" };
        }
        console.log("[VoiceForge] paste:execute start, length:", text.length);
        electron_1.clipboard.writeText(text);
        console.log("[VoiceForge] paste:execute clipboard written (main)");
        const externalHwnd = (0, foreground_window_1.getAndClearLastExternalHwnd)();
        if (externalHwnd != null) {
            console.log("[VoiceForge] paste:execute focusing external HWND", externalHwnd);
            (0, foreground_window_1.focusWindow)(externalHwnd);
            await (0, utils_1.sleep)(120);
            try {
                const ok = (0, foreground_window_1.sendCtrlV)();
                console.log("[VoiceForge] paste:execute sendCtrlV result", ok);
                return ok ? { success: true } : { success: false, fallback: "clipboard" };
            }
            catch (err) {
                console.warn("[VoiceForge] paste:execute sendCtrlV failed (text is in clipboard)", err);
                (0, utils_1.logger)("warn", "Paste Ctrl+V failed", err);
                return { success: false, fallback: "clipboard" };
            }
        }
        return { success: false, fallback: "clipboard" };
    });
    electron_1.ipcMain.handle("keychain:get", async (_e, key) => {
        try {
            if (keytar)
                return await keytar.getPassword(KEYCHAIN_SERVICE, key);
        }
        catch (err) {
            (0, utils_1.logger)("warn", "keytar get failed", key, err);
        }
        return settingsStore.get(`keychain:${key}`) ?? null;
    });
    electron_1.ipcMain.handle("keychain:set", async (_e, key, value) => {
        try {
            if (keytar)
                await keytar.setPassword(KEYCHAIN_SERVICE, key, value);
        }
        catch (err) {
            (0, utils_1.logger)("warn", "keytar set failed, using store", key, err);
        }
        settingsStore.set(`keychain:${key}`, value);
    });
    electron_1.ipcMain.handle("keychain:delete", async (_e, key) => {
        try {
            if (keytar)
                await keytar.deletePassword(KEYCHAIN_SERVICE, key);
        }
        catch {
            // ignore
        }
        settingsStore.delete(`keychain:${key}`);
    });
    electron_1.ipcMain.handle("keychain:get-all", async () => {
        const out = {};
        for (const key of API_KEYS) {
            try {
                if (keytar) {
                    const val = await keytar.getPassword(KEYCHAIN_SERVICE, key);
                    if (val)
                        out[key] = val;
                }
                if (!out[key]) {
                    const fallback = settingsStore.get(`keychain:${key}`);
                    if (typeof fallback === "string")
                        out[key] = fallback;
                }
            }
            catch {
                const fallback = settingsStore.get(`keychain:${key}`);
                if (typeof fallback === "string")
                    out[key] = fallback;
            }
        }
        return out;
    });
    electron_1.ipcMain.handle("pill:update-state", (_e, state) => {
        (0, pill_1.updatePillState)(state);
    });
    electron_1.ipcMain.handle("pill:hide", () => (0, pill_1.hidePill)());
    electron_1.ipcMain.on("pill:close-requested", () => (0, pill_1.hidePill)());
    electron_1.ipcMain.handle("db:history-add", async (_e, entry) => {
        try {
            return await (0, db_1.addHistoryEntry)(entry);
        }
        catch (err) {
            (0, utils_1.logger)("error", "db:history-add failed", err);
            throw err;
        }
    });
    electron_1.ipcMain.handle("db:history-get", (_e, limit) => (0, db_1.getHistory)(limit ?? 100));
    electron_1.ipcMain.handle("db:history-clear", async () => { await (0, db_1.clearHistory)(); });
    electron_1.ipcMain.handle("db:history-delete", async (_e, id) => { await (0, db_1.deleteHistoryEntry)(id); });
    electron_1.ipcMain.handle("settings:get", (_e, key) => {
        if (key == null)
            return settingsStore.store;
        if (key === "desktop:autoPaste") {
            const v = settingsStore.get(key);
            return v !== undefined && v !== null ? v : "cursor";
        }
        return settingsStore.get(key);
    });
    electron_1.ipcMain.handle("settings:set", (_e, key, value) => {
        settingsStore.set(key, value);
    });
    electron_1.ipcMain.handle("startup:get", () => electron_1.app.getLoginItemSettings().openAtLogin);
    electron_1.ipcMain.handle("startup:set", (_e, enabled) => {
        electron_1.app.setLoginItemSettings({ openAtLogin: enabled });
    });
    electron_1.ipcMain.handle("notification:show", (_e, title, body) => {
        if (electron_1.Notification.isSupported()) {
            new electron_1.Notification({ title, body, icon: getIconPath() }).show();
        }
    });
    electron_1.ipcMain.handle("vad:start", async (_e, deviceId, sensitivity) => {
        await (0, vad_1.startVAD)(deviceId, sensitivity ?? 0.5);
    });
    electron_1.ipcMain.handle("vad:stop", async () => { await (0, vad_1.stopVAD)(); });
    electron_1.ipcMain.handle("updater:check", () => (0, updater_1.checkForUpdates)());
    electron_1.ipcMain.handle("updater:download", () => (0, updater_1.downloadUpdate)());
    electron_1.ipcMain.handle("updater:install", () => (0, updater_1.installUpdate)());
    electron_1.ipcMain.handle("updater:get-channel", () => (0, updater_1.getUpdateChannel)());
    electron_1.ipcMain.handle("updater:set-channel", (_e, channel) => (0, updater_1.setUpdateChannel)(channel));
    electron_1.ipcMain.handle("context:get-last", () => {
        return (0, context_1.getStoredContext)();
    });
    electron_1.ipcMain.handle("context:clear", () => {
        (0, context_1.clearStoredContext)();
    });
    electron_1.ipcMain.handle("context:update-settings", (_e, settings) => {
        _contextEnabled = settings.enabled;
        _contextLevel = settings.level;
    });
    electron_1.ipcMain.handle("fs:save-audio", async (_e, buffer, filename) => {
        return (0, fs_utils_1.saveAudioFile)(Buffer.from(buffer), filename);
    });
    electron_1.ipcMain.on("vad:speech-start", () => {
        sendToRenderer("recording:start");
        const pill = (0, pill_1.getPillWindow)();
        if (pill && !pill.isDestroyed()) {
            pill.show();
            pill.webContents.send("pill:show");
        }
    });
    electron_1.ipcMain.on("vad:speech-end", () => {
        sendToRenderer("recording:stop");
    });
}
function showBackendErrorDialog() {
    const opts = {
        type: "error",
        title: "VoiceForge",
        message: "VoiceForge backend failed to start.",
        detail: "Try reinstalling or check if Python is installed. You can open the logs folder to inspect backend output.",
        buttons: ["Open logs folder", "OK"],
    };
    const win = mainWindowRef && !mainWindowRef.isDestroyed() ? mainWindowRef : null;
    (win ? electron_1.dialog.showMessageBox(win, opts) : electron_1.dialog.showMessageBox(opts)).then(({ response }) => {
        if (response === 0) {
            const logsPath = electron_1.app.getPath("logs");
            electron_1.shell.openPath(logsPath);
        }
    });
}
