"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getHotkeySettings = getHotkeySettings;
exports.setHotkeySettings = setHotkeySettings;
exports.setMainWindowRef = setMainWindowRef;
exports.setPillWindowRef = setPillWindowRef;
exports.setIsRecordingRef = setIsRecordingRef;
exports.setRecordingStateSetter = setRecordingStateSetter;
exports.unregisterHotkeys = unregisterHotkeys;
exports.registerHotkeys = registerHotkeys;
exports.validateHotkey = validateHotkey;
const electron_1 = require("electron");
const electron_store_1 = __importDefault(require("electron-store"));
const utils_1 = require("./utils");
const pill_1 = require("./pill");
const foreground_window_1 = require("./foreground-window");
const context_1 = require("./context");
const ipc_handlers_1 = require("./ipc-handlers");
const DEFAULT_HOTKEYS = {
    toggleRecording: "CommandOrControl+Shift+9",
    cycleMode: "CommandOrControl+Shift+7",
    reprocess: "CommandOrControl+Shift+8",
    toggleDualSTT: "CommandOrControl+Shift+6",
    cancel: "Escape",
};
const STORE_KEY = "hotkeys";
const store = new electron_store_1.default({ name: "voiceforge-app" });
let mainWindowRef = null;
let pillWindowRef = null;
let isRecordingRef = () => false;
let setRecordingStateRef = null;
let registered = [];
let _hotkeyLock = false;
function getHotkeySettings() {
    const saved = store.get(STORE_KEY);
    if (saved && typeof saved === "object") {
        return {
            toggleRecording: saved.toggleRecording ?? DEFAULT_HOTKEYS.toggleRecording,
            cycleMode: saved.cycleMode ?? DEFAULT_HOTKEYS.cycleMode,
            reprocess: saved.reprocess ?? DEFAULT_HOTKEYS.reprocess,
            toggleDualSTT: saved.toggleDualSTT ?? DEFAULT_HOTKEYS.toggleDualSTT,
            cancel: saved.cancel ?? DEFAULT_HOTKEYS.cancel,
        };
    }
    return { ...DEFAULT_HOTKEYS };
}
function setHotkeySettings(settings) {
    const current = getHotkeySettings();
    const next = { ...current, ...settings };
    store.set(STORE_KEY, next);
}
function setMainWindowRef(win) {
    mainWindowRef = win;
}
function setPillWindowRef(fn) {
    pillWindowRef = fn;
}
function setIsRecordingRef(fn) {
    isRecordingRef = fn;
}
function setRecordingStateSetter(fn) {
    setRecordingStateRef = fn;
}
function sendToRenderer(channel, ...args) {
    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
        mainWindowRef.webContents.send(channel, ...args);
    }
}
function getWindowHwnd(win) {
    if (!win || win.isDestroyed())
        return null;
    try {
        const buf = win.getNativeWindowHandle();
        if (!buf || buf.length === 0)
            return null;
        return buf.length >= 8 ? Number(buf.readBigUInt64LE(0)) : buf.readUInt32LE(0);
    }
    catch {
        return null;
    }
}
function showPill() {
    if (pillWindowRef) {
        const pill = pillWindowRef();
        if (pill && !pill.isDestroyed()) {
            pill.show();
            pill.webContents.send("pill:show");
        }
    }
}
function sendPillState(state) {
    if (pillWindowRef) {
        const pill = pillWindowRef();
        if (pill && !pill.isDestroyed()) {
            pill.webContents.send("pill:state", state);
        }
    }
}
function hidePill() {
    if (pillWindowRef) {
        const pill = pillWindowRef();
        if (pill && !pill.isDestroyed()) {
            pill.webContents.send("pill:hide-request");
        }
    }
}
function unregisterHotkeys() {
    for (const acc of registered) {
        try {
            electron_1.globalShortcut.unregister(acc);
        }
        catch {
            // ignore
        }
    }
    registered = [];
}
function registerHotkeys(settings) {
    unregisterHotkeys();
    const hotkeys = settings ?? getHotkeySettings();
    const toRegister = [
        {
            accelerator: hotkeys.toggleRecording,
            action: () => {
                const recording = isRecordingRef();
                if (recording) {
                    _hotkeyLock = false;
                    if (setRecordingStateRef)
                        setRecordingStateRef(false);
                    sendToRenderer("recording:stop");
                }
                else {
                    if (_hotkeyLock)
                        return;
                    _hotkeyLock = true;
                    setTimeout(() => { _hotkeyLock = false; }, 2000);
                    if (setRecordingStateRef)
                        setRecordingStateRef(true);
                    // Use foreground window identity, NOT isFocused(). When a global hotkey fires,
                    // Windows may already have given our app focus, so isFocused() would be true
                    // and we'd wrongly treat this as in-app. Instead: get foreground HWND first;
                    // if it's not our main/pill window, user was in an external app → auto-paste.
                    const fgHwnd = (0, foreground_window_1.getActiveWindowHandle)();
                    const mainHwnd = getWindowHwnd(mainWindowRef);
                    const pill = pillWindowRef?.();
                    const pillHwnd = pill && !pill.isDestroyed() ? getWindowHwnd(pill) : null;
                    const isExternal = (fgHwnd != null && fgHwnd !== mainHwnd && fgHwnd !== pillHwnd) ||
                        (fgHwnd == null && mainWindowRef != null && !mainWindowRef.isFocused());
                    console.log("[VoiceForge] hotkey: fgHwnd=", fgHwnd, "mainHwnd=", mainHwnd, "pillHwnd=", pillHwnd, "isExternal=", isExternal);
                    if (isExternal) {
                        (0, foreground_window_1.setLastExternalHwnd)(fgHwnd);
                        (0, pill_1.showPillInactive)();
                        const ctxSettings = (0, ipc_handlers_1.getContextSettings)();
                        if (ctxSettings.enabled && fgHwnd != null) {
                            const includeScreen = ctxSettings.level !== "app-only";
                            (0, context_1.captureAndStoreContext)(fgHwnd, includeScreen).catch(() => { });
                        }
                    }
                    else {
                        (0, foreground_window_1.setLastExternalHwnd)(null);
                        (0, context_1.clearStoredContext)();
                        showPill();
                    }
                    sendPillState({ state: "recording", duration: 0 });
                    sendToRenderer("recording:start", !isExternal);
                }
            },
        },
        {
            accelerator: hotkeys.cycleMode,
            action: () => {
                showPill();
                sendToRenderer("mode:cycle");
            },
        },
        {
            accelerator: hotkeys.reprocess,
            action: () => {
                console.log("[VoiceForge] Reprocess hotkey fired, sending 'reprocess' to renderer");
                showPill();
                sendPillState({ state: "processing", step: "Reprocessing..." });
                sendToRenderer("reprocess");
            },
        },
        {
            accelerator: hotkeys.toggleDualSTT,
            action: () => {
                showPill();
                sendToRenderer("dualSTT:toggle");
            },
        },
    ];
    toRegister.push({
        accelerator: hotkeys.cancel,
        action: () => {
            sendToRenderer("recording:cancel");
            hidePill();
        },
    });
    for (const { accelerator, action } of toRegister) {
        const ok = electron_1.globalShortcut.register(accelerator, action);
        console.log(`[VoiceForge] Hotkey registered: ${accelerator} → ${ok}`);
        if (ok) {
            registered.push(accelerator);
        }
        else {
            unregisterHotkeys();
            (0, utils_1.logger)("warn", "Hotkey registration failed", accelerator);
            console.warn(`[VoiceForge] Hotkey failed to register: ${accelerator}`);
            return { ok: false, failed: accelerator };
        }
    }
    return { ok: true };
}
function validateHotkey(accelerator) {
    if (!accelerator || accelerator.trim() === "")
        return false;
    const ok = electron_1.globalShortcut.register(accelerator, () => { });
    if (ok) {
        electron_1.globalShortcut.unregister(accelerator);
        return true;
    }
    return false;
}
