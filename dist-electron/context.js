"use strict";
/**
 * Contextual awareness — captures what the user is looking at when
 * they press the hotkey.  Uses Electron's built-in desktopCapturer
 * so there are zero extra native dependencies.
 *
 * Two capture levels:
 *   "app-only"   — window title + app name  (tiny 1×1 thumbnails, fast)
 *   "screen-ocr" — above + JPEG screenshot  (max 1280 px wide)
 *   "vision"     — same as screen-ocr data, renderer decides how to use it
 *
 * Data is stored in memory only.  Never written to disk.  Auto-expires
 * after 90 seconds (stale context from a previous recording is useless).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.captureAndStoreContext = captureAndStoreContext;
exports.getStoredContext = getStoredContext;
exports.clearStoredContext = clearStoredContext;
const electron_1 = require("electron");
const BROWSERS = [
    "chrome", "firefox", "edge", "brave", "opera",
    "vivaldi", "safari", "arc", "chromium",
];
const CONTEXT_TTL_MS = 90000;
let _stored = null;
function deriveAppName(title) {
    const parts = title.split(" - ");
    return parts.length > 1 ? parts[parts.length - 1].trim() : title || "Unknown";
}
function isBrowserTitle(title) {
    const lower = title.toLowerCase();
    return BROWSERS.some((b) => lower.includes(b));
}
function matchSourceToHwnd(sources, hwnd) {
    return sources.find((s) => {
        const parts = s.id.split(":");
        if (parts.length < 2)
            return false;
        return parseInt(parts[1], 10) === hwnd;
    });
}
/**
 * Capture context for the window identified by `hwnd`.
 *
 * @param hwnd         Native window handle of the active (external) window
 * @param includeScreen  Whether to grab a screenshot (heavier, ~200-400 ms)
 */
async function captureAndStoreContext(hwnd, includeScreen = false) {
    try {
        const thumbSize = includeScreen
            ? { width: 1280, height: 960 }
            : { width: 1, height: 1 };
        const sources = await electron_1.desktopCapturer.getSources({
            types: ["window"],
            thumbnailSize: thumbSize,
            fetchWindowIcons: false,
        });
        const source = matchSourceToHwnd(sources, hwnd);
        if (!source) {
            console.log("[VoiceForge] context: no desktopCapturer source matched HWND", hwnd);
            _stored = { app: null, screen: null, capturedAt: Date.now() };
            return;
        }
        const app = {
            appName: deriveAppName(source.name),
            windowTitle: source.name,
            isBrowser: isBrowserTitle(source.name),
        };
        let screen = null;
        if (includeScreen) {
            const thumb = source.thumbnail;
            if (thumb && !thumb.isEmpty()) {
                const size = thumb.getSize();
                const jpeg = thumb.toJPEG(85);
                screen = {
                    imageBase64: jpeg.toString("base64"),
                    width: size.width,
                    height: size.height,
                };
            }
        }
        _stored = { app, screen, capturedAt: Date.now() };
        console.log("[VoiceForge] context captured:", app.appName, "|", app.windowTitle.slice(0, 60), "| screen:", screen ? `${screen.width}x${screen.height}` : "none");
    }
    catch (e) {
        console.warn("[VoiceForge] context capture failed:", e);
        _stored = { app: null, screen: null, capturedAt: Date.now() };
    }
}
function getStoredContext() {
    if (!_stored)
        return null;
    if (Date.now() - _stored.capturedAt > CONTEXT_TTL_MS) {
        _stored = null;
        return null;
    }
    return _stored;
}
function clearStoredContext() {
    _stored = null;
}
