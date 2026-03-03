import { contextBridge, ipcRenderer } from "electron";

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

const _listenerMap = new Map<Function, (...args: unknown[]) => void>();

contextBridge.exposeInMainWorld("electronAPI", {
  getVersion: () => ipcRenderer.invoke("app:get-version"),
  getBackendPort: () => ipcRenderer.invoke("app:get-backend-port"),
  quit: () => ipcRenderer.invoke("app:quit"),
  minimizeWindow: () => ipcRenderer.invoke("app:minimize"),
  toggleWindow: () => ipcRenderer.invoke("app:toggle-window"),
  openLogsFolder: () => ipcRenderer.invoke("app:open-logs"),
  openUserDataFolder: () => ipcRenderer.invoke("app:open-user-data"),

  updateHotkeys: (hotkeys: unknown) => ipcRenderer.invoke("hotkeys:update", hotkeys),
  validateHotkey: (accelerator: string) => ipcRenderer.invoke("hotkeys:validate", accelerator),

  pasteAtCursor: (text: string) => ipcRenderer.invoke("paste:execute", text),

  getApiKey: (key: string) => ipcRenderer.invoke("keychain:get", key),
  setApiKey: (key: string, value: string) => ipcRenderer.invoke("keychain:set", key, value),
  deleteApiKey: (key: string) => ipcRenderer.invoke("keychain:delete", key),
  getAllApiKeys: () => ipcRenderer.invoke("keychain:get-all"),

  updatePillState: (state: unknown) => ipcRenderer.invoke("pill:update-state", state),
  hidePill: () => ipcRenderer.invoke("pill:hide"),

  addHistory: (entry: unknown) => ipcRenderer.invoke("db:history-add", entry),
  getHistory: (limit: number) => ipcRenderer.invoke("db:history-get", limit),
  clearHistory: () => ipcRenderer.invoke("db:history-clear"),
  deleteHistory: (id: number) => ipcRenderer.invoke("db:history-delete", id),

  getSetting: (key?: string) => ipcRenderer.invoke("settings:get", key),
  setSetting: (key: string, val: unknown) => ipcRenderer.invoke("settings:set", key, val),

  getStartupEnabled: () => ipcRenderer.invoke("startup:get"),
  setStartupEnabled: (enabled: boolean) => ipcRenderer.invoke("startup:set", enabled),

  showNotification: (title: string, body: string) =>
    ipcRenderer.invoke("notification:show", title, body),

  startVAD: (deviceId?: string) => ipcRenderer.invoke("vad:start", deviceId),
  stopVAD: () => ipcRenderer.invoke("vad:stop"),
  saveAudioFile: (buffer: ArrayBuffer, filename: string) =>
    ipcRenderer.invoke("fs:save-audio", buffer, filename),

  checkForUpdates: () => ipcRenderer.invoke("updater:check"),
  downloadUpdate: () => ipcRenderer.invoke("updater:download"),
  installUpdate: () => ipcRenderer.invoke("updater:install"),
  getUpdateChannel: () => ipcRenderer.invoke("updater:get-channel"),
  setUpdateChannel: (channel: "stable" | "beta") => ipcRenderer.invoke("updater:set-channel", channel),

  getLastContext: () => ipcRenderer.invoke("context:get-last"),
  clearContext: () => ipcRenderer.invoke("context:clear"),
  updateContextSettings: (settings: { enabled: boolean; level: string }) =>
    ipcRenderer.invoke("context:update-settings", settings),

  on: (channel: string, callback: (...args: unknown[]) => void) => {
    if (!allowedChannels.includes(channel)) return;
    if (_listenerMap.has(callback)) {
      ipcRenderer.removeListener(channel, _listenerMap.get(callback)!);
    }
    const wrapper = (_event: unknown, ...args: unknown[]) => callback(...args);
    _listenerMap.set(callback, wrapper);
    ipcRenderer.on(channel, wrapper);
  },
  off: (channel: string, callback: (...args: unknown[]) => void) => {
    const wrapper = _listenerMap.get(callback);
    if (wrapper) {
      ipcRenderer.removeListener(channel, wrapper);
      _listenerMap.delete(callback);
    }
  },

  setRecordingState: (value: boolean) => ipcRenderer.send("recording:state", value),
});
