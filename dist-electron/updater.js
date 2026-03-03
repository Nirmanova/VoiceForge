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
exports.setUpdateChannel = setUpdateChannel;
exports.getUpdateChannel = getUpdateChannel;
exports.setMainWindowRef = setMainWindowRef;
exports.setupUpdater = setupUpdater;
exports.checkForUpdates = checkForUpdates;
exports.downloadUpdate = downloadUpdate;
exports.installUpdate = installUpdate;
exports.stopUpdater = stopUpdater;
const electron_updater_1 = require("electron-updater");
const electron_1 = require("electron");
const path = __importStar(require("path"));
const electron_2 = require("electron");
const electron_store_1 = __importDefault(require("electron-store"));
const utils_1 = require("./utils");
const CHECK_DELAY_MS = 10000;
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const updateChannelStore = new electron_store_1.default({ name: "voiceforge-app" });
let mainWindowRef = null;
let checkInterval = null;
function setUpdateChannel(channel) {
    updateChannelStore.set("updateChannel", channel);
    electron_updater_1.autoUpdater.channel = channel;
}
function getUpdateChannel() {
    return updateChannelStore.get("updateChannel") ?? "stable";
}
function send(channel, ...args) {
    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
        mainWindowRef.webContents.send(channel, ...args);
    }
}
function getIconPath() {
    const base = electron_2.app.isPackaged ? process.resourcesPath : path.join(electron_2.app.getAppPath(), "build");
    return path.join(base, "icon.ico");
}
function setMainWindowRef(win) {
    mainWindowRef = win;
}
function setupUpdater() {
    if (!electron_2.app.isPackaged)
        return;
    electron_updater_1.autoUpdater.channel = getUpdateChannel();
    electron_updater_1.autoUpdater.autoDownload = false;
    electron_updater_1.autoUpdater.autoInstallOnAppQuit = true;
    electron_updater_1.autoUpdater.on("update-available", (info) => {
        (0, utils_1.logger)("info", "Update available", info.version);
        send("updater:update-available", { version: info.version, releaseNotes: info.releaseNotes });
        if (electron_1.Notification.isSupported()) {
            new electron_1.Notification({
                title: "VoiceForge",
                body: `Version ${info.version} is available`,
                icon: getIconPath(),
            }).show();
        }
    });
    electron_updater_1.autoUpdater.on("download-progress", (progress) => {
        send("updater:download-progress", {
            percent: progress.percent,
            bytesPerSecond: progress.bytesPerSecond,
            transferred: progress.transferred,
            total: progress.total,
        });
    });
    electron_updater_1.autoUpdater.on("update-downloaded", () => {
        (0, utils_1.logger)("info", "Update downloaded");
        send("updater:ready-to-install");
        if (electron_1.Notification.isSupported()) {
            new electron_1.Notification({
                title: "VoiceForge",
                body: "Update ready. Will install on next restart.",
                icon: getIconPath(),
            }).show();
        }
    });
    electron_updater_1.autoUpdater.on("error", (err) => {
        (0, utils_1.logger)("error", "Updater error", err);
        send("updater:error", err.message);
    });
    setTimeout(() => {
        electron_updater_1.autoUpdater.checkForUpdates().catch((e) => (0, utils_1.logger)("warn", "Initial update check failed", e));
    }, CHECK_DELAY_MS);
    checkInterval = setInterval(() => {
        electron_updater_1.autoUpdater.checkForUpdates().catch((e) => (0, utils_1.logger)("warn", "Scheduled update check failed", e));
    }, CHECK_INTERVAL_MS);
}
function checkForUpdates() {
    if (!electron_2.app.isPackaged)
        return;
    electron_updater_1.autoUpdater.checkForUpdates().catch((e) => {
        (0, utils_1.logger)("warn", "Manual update check failed", e);
        send("updater:error", e.message);
    });
}
function downloadUpdate() {
    if (!electron_2.app.isPackaged)
        return;
    electron_updater_1.autoUpdater.downloadUpdate().catch((e) => {
        (0, utils_1.logger)("error", "Update download failed", e);
        send("updater:error", e.message);
    });
}
function installUpdate() {
    if (!electron_2.app.isPackaged)
        return;
    electron_updater_1.autoUpdater.quitAndInstall(false, true);
}
function stopUpdater() {
    if (checkInterval) {
        clearInterval(checkInterval);
        checkInterval = null;
    }
}
