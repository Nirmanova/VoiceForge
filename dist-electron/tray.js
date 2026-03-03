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
Object.defineProperty(exports, "__esModule", { value: true });
exports.setMainWindowRef = setMainWindowRef;
exports.setIsRecordingRef = setIsRecordingRef;
exports.setCheckForUpdatesRef = setCheckForUpdatesRef;
exports.refreshTrayRecordingState = refreshTrayRecordingState;
exports.createTray = createTray;
exports.destroyTray = destroyTray;
const electron_1 = require("electron");
const path = __importStar(require("path"));
const pill_1 = require("./pill");
const TOOLTIP_NORMAL = "VoiceForge — Click to open";
const TOOLTIP_RECORDING = "VoiceForge — Recording...";
let tray = null;
let mainWindowRef = null;
let isRecordingRef = () => false;
let checkForUpdatesRef = null;
function getIconPath() {
    const base = electron_1.app.isPackaged ? process.resourcesPath : path.join(electron_1.app.getAppPath(), "build");
    return path.join(base, "icon.ico");
}
/** 1x1 solid pixel PNG (fallback when build/icon.ico is missing or empty) */
const FALLBACK_ICON_DATAURL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
function getIconImage() {
    const iconPath = getIconPath();
    const img = electron_1.nativeImage.createFromPath(iconPath);
    if (!img.isEmpty())
        return img;
    return electron_1.nativeImage.createFromDataURL(FALLBACK_ICON_DATAURL);
}
function sendToRenderer(channel) {
    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
        mainWindowRef.webContents.send(channel);
    }
}
function triggerToggleRecording() {
    const recording = isRecordingRef();
    if (recording) {
        sendToRenderer("recording:stop");
    }
    else {
        sendToRenderer("recording:start");
        (0, pill_1.showPill)();
    }
}
function updateTooltip() {
    if (tray && !tray.isDestroyed()) {
        tray.setToolTip(isRecordingRef() ? TOOLTIP_RECORDING : TOOLTIP_NORMAL);
    }
}
function setMainWindowRef(win) {
    mainWindowRef = win;
}
function setIsRecordingRef(fn) {
    isRecordingRef = fn;
}
function setCheckForUpdatesRef(fn) {
    checkForUpdatesRef = fn;
}
function refreshTrayRecordingState() {
    updateTooltip();
}
function createTray() {
    const icon = getIconImage();
    if (icon.isEmpty()) {
        console.log("[VoiceForge] Tray: icon is empty, skipping tray creation");
        return null;
    }
    tray = new electron_1.Tray(icon);
    tray.setToolTip(TOOLTIP_NORMAL);
    console.log("[VoiceForge] Tray created successfully");
    tray.on("double-click", () => {
        if (mainWindowRef && !mainWindowRef.isDestroyed()) {
            if (mainWindowRef.isVisible()) {
                mainWindowRef.hide();
            }
            else {
                mainWindowRef.show();
                mainWindowRef.focus();
            }
        }
    });
    const getStartupEnabled = () => {
        return electron_1.app.getLoginItemSettings().openAtLogin;
    };
    const buildContextMenu = () => {
        const openItem = {
            label: "Open VoiceForge",
            click: () => {
                if (mainWindowRef && !mainWindowRef.isDestroyed()) {
                    mainWindowRef.show();
                    mainWindowRef.focus();
                }
            },
        };
        const startRecordingItem = {
            label: "Start Recording",
            click: triggerToggleRecording,
        };
        const settingsItem = {
            label: "Settings",
            click: () => {
                if (mainWindowRef && !mainWindowRef.isDestroyed()) {
                    mainWindowRef.show();
                    mainWindowRef.focus();
                    sendToRenderer("open-settings");
                }
            },
        };
        const historyItem = {
            label: "History",
            click: () => {
                if (mainWindowRef && !mainWindowRef.isDestroyed()) {
                    mainWindowRef.show();
                    mainWindowRef.focus();
                    sendToRenderer("open-history");
                }
            },
        };
        const startupItem = {
            label: "Launch at Startup",
            type: "checkbox",
            checked: getStartupEnabled(),
            click: (menuItem) => {
                electron_1.app.setLoginItemSettings({ openAtLogin: menuItem.checked });
            },
        };
        const updateItem = {
            label: "Check for Updates",
            click: () => {
                if (checkForUpdatesRef)
                    checkForUpdatesRef();
            },
        };
        const quitItem = {
            label: "Quit VoiceForge",
            click: () => {
                global.isQuitting = true;
                electron_1.app.quit();
            },
        };
        return electron_1.Menu.buildFromTemplate([
            { label: "VoiceForge", enabled: false },
            { type: "separator" },
            openItem,
            startRecordingItem,
            { type: "separator" },
            settingsItem,
            historyItem,
            { type: "separator" },
            startupItem,
            { type: "separator" },
            updateItem,
            { type: "separator" },
            quitItem,
        ]);
    };
    tray.setContextMenu(buildContextMenu());
    return tray;
}
function destroyTray() {
    if (tray && !tray.isDestroyed()) {
        tray.destroy();
        tray = null;
    }
}
