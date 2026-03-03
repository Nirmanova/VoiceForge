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
exports.initDb = initDb;
exports.addHistoryEntry = addHistoryEntry;
exports.getHistory = getHistory;
exports.deleteHistoryEntry = deleteHistoryEntry;
exports.clearHistory = clearHistory;
exports.getHistoryCount = getHistoryCount;
exports.closeDb = closeDb;
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const electron_1 = require("electron");
const utils_1 = require("./utils");
let db = null;
let dbPath = "";
let initPromise = null;
function getDbPath() {
    const userData = electron_1.app.getPath("userData");
    return path.join(userData, "voiceforge.db");
}
async function persist() {
    if (!db || !dbPath)
        return;
    try {
        const data = db.export();
        const buffer = Buffer.from(data);
        await fs.promises.writeFile(dbPath, buffer);
    }
    catch (e) {
        (0, utils_1.logger)("error", "SQLite persist failed", e);
    }
}
function initDb() {
    if (initPromise)
        return initPromise;
    initPromise = (async () => {
        if (db)
            return;
        try {
            dbPath = getDbPath();
            const initSqlJs = require("sql.js");
            const SQL = await initSqlJs();
            const fileBuffer = fs.existsSync(dbPath) ? fs.readFileSync(dbPath) : undefined;
            const database = new SQL.Database(fileBuffer);
            db = database;
            database.run(`
        CREATE TABLE IF NOT EXISTS history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at INTEGER NOT NULL,
          raw_transcript TEXT,
          processed_text TEXT NOT NULL,
          mode TEXT NOT NULL,
          stt_provider TEXT,
          stt_provider_b TEXT,
          llm_provider TEXT,
          duration_ms INTEGER,
          audio_file_path TEXT,
          token_prompt INTEGER,
          token_completion INTEGER
        )
      `);
            database.run("CREATE INDEX IF NOT EXISTS idx_history_created_at ON history(created_at DESC)");
            // Migrate: add audio_file_path column if upgrading from old schema
            try {
                database.exec("SELECT audio_file_path FROM history LIMIT 0");
            }
            catch {
                try {
                    database.run("ALTER TABLE history ADD COLUMN audio_file_path TEXT");
                }
                catch { /* already exists */ }
            }
            await persist();
        }
        catch (e) {
            (0, utils_1.logger)("error", "SQLite init failed (history will be disabled)", e);
            db = null;
        }
    })();
    return initPromise;
}
function getDb() {
    if (!db)
        throw new Error("Database not initialized");
    return db;
}
async function addHistoryEntry(entry) {
    if (!db)
        return 0;
    try {
        const database = getDb();
        database.run(`INSERT INTO history (
        created_at, raw_transcript, processed_text, mode,
        stt_provider, stt_provider_b, llm_provider, duration_ms,
        audio_file_path, token_prompt, token_completion
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
            entry.created_at,
            entry.raw_transcript ?? null,
            entry.processed_text,
            entry.mode,
            entry.stt_provider ?? null,
            entry.stt_provider_b ?? null,
            entry.llm_provider ?? null,
            entry.duration_ms ?? null,
            entry.audio_file_path ?? null,
            entry.token_prompt ?? null,
            entry.token_completion ?? null,
        ]);
        const row = database.exec("SELECT last_insert_rowid() as id");
        const id = row.length > 0 && row[0].values.length > 0 ? row[0].values[0][0] : 0;
        await persist();
        return id;
    }
    catch (e) {
        (0, utils_1.logger)("error", "SQLite addHistoryEntry failed", e);
        return 0;
    }
}
function getHistory(limit) {
    if (!db)
        return [];
    try {
        const database = getDb();
        const result = database.exec("SELECT * FROM history ORDER BY created_at DESC LIMIT " + Math.max(0, limit));
        if (result.length === 0 || result[0].values.length === 0)
            return [];
        const { columns } = result[0];
        const col = (name) => columns.indexOf(name);
        const idx = {
            id: col("id"),
            created_at: col("created_at"),
            raw_transcript: col("raw_transcript"),
            processed_text: col("processed_text"),
            mode: col("mode"),
            stt_provider: col("stt_provider"),
            stt_provider_b: col("stt_provider_b"),
            llm_provider: col("llm_provider"),
            duration_ms: col("duration_ms"),
            audio_file_path: col("audio_file_path"),
            token_prompt: col("token_prompt"),
            token_completion: col("token_completion"),
        };
        return result[0].values.map((row) => ({
            id: row[idx.id],
            created_at: row[idx.created_at],
            raw_transcript: row[idx.raw_transcript],
            processed_text: row[idx.processed_text],
            mode: row[idx.mode],
            stt_provider: row[idx.stt_provider],
            stt_provider_b: row[idx.stt_provider_b],
            llm_provider: row[idx.llm_provider],
            duration_ms: row[idx.duration_ms],
            audio_file_path: idx.audio_file_path >= 0 ? row[idx.audio_file_path] : null,
            token_prompt: row[idx.token_prompt],
            token_completion: row[idx.token_completion],
        }));
    }
    catch (e) {
        (0, utils_1.logger)("error", "SQLite getHistory failed", e);
        return [];
    }
}
async function deleteHistoryEntry(id) {
    if (!db)
        return;
    try {
        const database = getDb();
        database.run("DELETE FROM history WHERE id = ?", [id]);
        await persist();
    }
    catch (e) {
        (0, utils_1.logger)("error", "SQLite deleteHistoryEntry failed", e);
    }
}
async function clearHistory() {
    if (!db)
        return;
    try {
        const database = getDb();
        database.run("DELETE FROM history");
        await persist();
    }
    catch (e) {
        (0, utils_1.logger)("error", "SQLite clearHistory failed", e);
    }
}
function getHistoryCount() {
    if (!db)
        return 0;
    try {
        const database = getDb();
        const result = database.exec("SELECT COUNT(*) as c FROM history");
        if (result.length === 0 || result[0].values.length === 0)
            return 0;
        return result[0].values[0][0] || 0;
    }
    catch (e) {
        (0, utils_1.logger)("error", "SQLite getHistoryCount failed", e);
        return 0;
    }
}
async function closeDb() {
    if (db) {
        await persist();
        db.close();
        db = null;
    }
    initPromise = null;
}
