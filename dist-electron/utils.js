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
exports.logger = logger;
exports.sleep = sleep;
exports.retry = retry;
exports.closeLogger = closeLogger;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const electron_1 = require("electron");
const LOG_DIR = "logs";
const LOG_FILE = "voiceforge.log";
let logStream = null;
function getLogPath() {
    const userData = electron_1.app?.getPath?.("userData") ?? process.cwd();
    const logDir = path.join(userData, LOG_DIR);
    if (!fs.existsSync(logDir)) {
        fs.mkdirSync(logDir, { recursive: true });
    }
    return path.join(logDir, LOG_FILE);
}
function ensureLogStream() {
    if (logStream)
        return logStream;
    try {
        const logPath = getLogPath();
        logStream = fs.createWriteStream(logPath, { flags: "a" });
        return logStream;
    }
    catch {
        return null;
    }
}
function logger(level, message, ...args) {
    const ts = new Date().toISOString();
    const line = `[${ts}] [${level.toUpperCase()}] ${message} ${args.length ? JSON.stringify(args) : ""}\n`;
    const stream = ensureLogStream();
    if (stream) {
        stream.write(line);
    }
    if (process.env.NODE_ENV === "development") {
        const fn = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
        fn(`[VoiceForge]`, message, ...args);
    }
}
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
async function retry(fn, options = {}) {
    const { maxAttempts = 5, delayMs = 500, backoff = false } = options;
    let lastError;
    let delay = delayMs;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            return await fn();
        }
        catch (e) {
            lastError = e instanceof Error ? e : new Error(String(e));
            if (attempt === maxAttempts)
                break;
            await sleep(delay);
            if (backoff)
                delay *= 2;
        }
    }
    throw lastError;
}
function closeLogger() {
    if (logStream) {
        logStream.end();
        logStream = null;
    }
}
