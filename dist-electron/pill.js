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
exports.createPillWindow = createPillWindow;
exports.getPillWindow = getPillWindow;
exports.showPill = showPill;
exports.showPillInactive = showPillInactive;
exports.hidePill = hidePill;
exports.updatePillState = updatePillState;
const electron_1 = require("electron");
const path = __importStar(require("path"));
const electron_store_1 = __importDefault(require("electron-store"));
const STORE_KEY = "pillPosition";
const PILL_WIDTH = 240;
const PILL_HEIGHT = 52;
const EDGE_OFFSET = 24;
const HIDE_ANIMATION_MS = 400;
const store = new electron_store_1.default({ name: "voiceforge-app" });
let pillWindow = null;
let hideTimeout = null;
function getPillPreloadPath() {
    return path.join(__dirname, "pill-preload.js");
}
function getPillHtmlPath() {
    return path.join(__dirname, "..", "electron-pill", "pill.html");
}
function getDefaultPosition() {
    const primary = electron_1.screen.getPrimaryDisplay();
    const { width, height } = primary.workAreaSize;
    const { x: workX, y: workY } = primary.workArea;
    return {
        x: workX + width - PILL_WIDTH - EDGE_OFFSET,
        y: workY + height - PILL_HEIGHT - EDGE_OFFSET,
    };
}
function createPillWindow() {
    if (pillWindow && !pillWindow.isDestroyed()) {
        return pillWindow;
    }
    const saved = store.get(STORE_KEY);
    const position = saved?.pillPosition ?? getDefaultPosition();
    pillWindow = new electron_1.BrowserWindow({
        width: PILL_WIDTH,
        height: PILL_HEIGHT,
        x: position.x,
        y: position.y,
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: false,
        frame: false,
        transparent: true,
        show: false,
        movable: true,
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            preload: getPillPreloadPath(),
        },
    });
    pillWindow.setAlwaysOnTop(true, "screen-saver");
    pillWindow.loadFile(getPillHtmlPath());
    pillWindow.on("closed", () => {
        pillWindow = null;
    });
    pillWindow.on("moved", () => {
        if (pillWindow && !pillWindow.isDestroyed()) {
            const [x, y] = pillWindow.getPosition();
            store.set(STORE_KEY, { pillPosition: { x, y } });
        }
    });
    return pillWindow;
}
function getPillWindow() {
    return pillWindow;
}
function showPill() {
    if (hideTimeout) {
        clearTimeout(hideTimeout);
        hideTimeout = null;
    }
    const win = pillWindow ?? createPillWindow();
    if (!win.isDestroyed()) {
        win.show();
        win.webContents.send("pill:show");
    }
}
/** Show pill without stealing focus (for external hotkey recording). */
function showPillInactive() {
    if (hideTimeout) {
        clearTimeout(hideTimeout);
        hideTimeout = null;
    }
    const win = pillWindow ?? createPillWindow();
    if (!win.isDestroyed()) {
        if (typeof win.showInactive === "function") {
            win.showInactive();
        }
        else {
            win.show();
        }
        win.webContents.send("pill:show");
    }
}
function hidePill() {
    if (!pillWindow || pillWindow.isDestroyed())
        return;
    pillWindow.webContents.send("pill:hide-request");
    if (hideTimeout)
        clearTimeout(hideTimeout);
    hideTimeout = setTimeout(() => {
        hideTimeout = null;
        if (pillWindow && !pillWindow.isDestroyed()) {
            pillWindow.hide();
        }
    }, HIDE_ANIMATION_MS);
}
function updatePillState(state) {
    if (pillWindow && !pillWindow.isDestroyed()) {
        pillWindow.webContents.send("pill:state", state);
    }
}
