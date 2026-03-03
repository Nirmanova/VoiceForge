"use strict";
/**
 * Capture and restore the foreground window for auto-paste.
 * Uses @nut-tree-fork/libnut native addon — instant, no PowerShell.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.setLastExternalHwnd = setLastExternalHwnd;
exports.getAndClearLastExternalHwnd = getAndClearLastExternalHwnd;
exports.getActiveWindowHandle = getActiveWindowHandle;
exports.focusWindow = focusWindow;
exports.sendCtrlV = sendCtrlV;
let libnut = null;
try {
    libnut = require("@nut-tree-fork/libnut-win32");
}
catch (e) {
    console.warn("[VoiceForge] libnut-win32 not available, paste will use fallback", e);
}
let lastExternalHwnd = null;
function setLastExternalHwnd(hwnd) {
    lastExternalHwnd = hwnd;
    if (hwnd != null) {
        console.log("[VoiceForge] foreground-window: stored external HWND", hwnd);
    }
}
function getAndClearLastExternalHwnd() {
    const h = lastExternalHwnd;
    lastExternalHwnd = null;
    return h;
}
function getActiveWindowHandle() {
    if (!libnut)
        return null;
    try {
        const hwnd = libnut.getActiveWindow();
        return hwnd && hwnd !== 0 ? hwnd : null;
    }
    catch (e) {
        console.warn("[VoiceForge] getActiveWindow failed", e);
        return null;
    }
}
function focusWindow(hwnd) {
    if (!libnut || !hwnd)
        return false;
    try {
        libnut.focusWindow(hwnd);
        return true;
    }
    catch (e) {
        console.warn("[VoiceForge] focusWindow failed for HWND", hwnd, e);
        return false;
    }
}
function sendCtrlV() {
    if (!libnut)
        return false;
    try {
        libnut.setKeyboardDelay(50);
        libnut.keyTap("v", "control");
        return true;
    }
    catch (e) {
        console.warn("[VoiceForge] keyTap Ctrl+V failed", e);
        return false;
    }
}
