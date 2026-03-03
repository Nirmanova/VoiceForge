"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const allowedChannels = [
    "recording:start",
    "recording:stop",
    "recording:cancel",
    "mode:cycle",
    "reprocess",
    "dualSTT:toggle",
    "updater:update-available",
    "updater:download-progress",
    "updater:ready-to-install",
    "updater:error",
    "backend:ready",
    "backend:error",
    "open-settings",
    "open-history",
];
const _listenerMap = new Map();
electron_1.contextBridge.exposeInMainWorld("electronAPI", {
    getVersion: () => electron_1.ipcRenderer.invoke("app:get-version"),
    getBackendPort: () => electron_1.ipcRenderer.invoke("app:get-backend-port"),
    quit: () => electron_1.ipcRenderer.invoke("app:quit"),
    minimizeWindow: () => electron_1.ipcRenderer.invoke("app:minimize"),
    toggleWindow: () => electron_1.ipcRenderer.invoke("app:toggle-window"),
    openLogsFolder: () => electron_1.ipcRenderer.invoke("app:open-logs"),
    openUserDataFolder: () => electron_1.ipcRenderer.invoke("app:open-user-data"),
    updateHotkeys: (hotkeys) => electron_1.ipcRenderer.invoke("hotkeys:update", hotkeys),
    validateHotkey: (accelerator) => electron_1.ipcRenderer.invoke("hotkeys:validate", accelerator),
    pasteAtCursor: (text) => electron_1.ipcRenderer.invoke("paste:execute", text),
    getApiKey: (key) => electron_1.ipcRenderer.invoke("keychain:get", key),
    setApiKey: (key, value) => electron_1.ipcRenderer.invoke("keychain:set", key, value),
    deleteApiKey: (key) => electron_1.ipcRenderer.invoke("keychain:delete", key),
    getAllApiKeys: () => electron_1.ipcRenderer.invoke("keychain:get-all"),
    updatePillState: (state) => electron_1.ipcRenderer.invoke("pill:update-state", state),
    hidePill: () => electron_1.ipcRenderer.invoke("pill:hide"),
    addHistory: (entry) => electron_1.ipcRenderer.invoke("db:history-add", entry),
    getHistory: (limit) => electron_1.ipcRenderer.invoke("db:history-get", limit),
    clearHistory: () => electron_1.ipcRenderer.invoke("db:history-clear"),
    deleteHistory: (id) => electron_1.ipcRenderer.invoke("db:history-delete", id),
    getSetting: (key) => electron_1.ipcRenderer.invoke("settings:get", key),
    setSetting: (key, val) => electron_1.ipcRenderer.invoke("settings:set", key, val),
    getStartupEnabled: () => electron_1.ipcRenderer.invoke("startup:get"),
    setStartupEnabled: (enabled) => electron_1.ipcRenderer.invoke("startup:set", enabled),
    showNotification: (title, body) => electron_1.ipcRenderer.invoke("notification:show", title, body),
    startVAD: (deviceId) => electron_1.ipcRenderer.invoke("vad:start", deviceId),
    stopVAD: () => electron_1.ipcRenderer.invoke("vad:stop"),
    saveAudioFile: (buffer, filename) => electron_1.ipcRenderer.invoke("fs:save-audio", buffer, filename),
    checkForUpdates: () => electron_1.ipcRenderer.invoke("updater:check"),
    downloadUpdate: () => electron_1.ipcRenderer.invoke("updater:download"),
    installUpdate: () => electron_1.ipcRenderer.invoke("updater:install"),
    getUpdateChannel: () => electron_1.ipcRenderer.invoke("updater:get-channel"),
    setUpdateChannel: (channel) => electron_1.ipcRenderer.invoke("updater:set-channel", channel),
    getLastContext: () => electron_1.ipcRenderer.invoke("context:get-last"),
    clearContext: () => electron_1.ipcRenderer.invoke("context:clear"),
    updateContextSettings: (settings) => electron_1.ipcRenderer.invoke("context:update-settings", settings),
    on: (channel, callback) => {
        if (!allowedChannels.includes(channel))
            return;
        if (_listenerMap.has(callback)) {
            electron_1.ipcRenderer.removeListener(channel, _listenerMap.get(callback));
        }
        const wrapper = (_event, ...args) => callback(...args);
        _listenerMap.set(callback, wrapper);
        electron_1.ipcRenderer.on(channel, wrapper);
    },
    off: (channel, callback) => {
        const wrapper = _listenerMap.get(callback);
        if (wrapper) {
            electron_1.ipcRenderer.removeListener(channel, wrapper);
            _listenerMap.delete(callback);
        }
    },
    setRecordingState: (value) => electron_1.ipcRenderer.send("recording:state", value),
});
