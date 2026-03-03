export const isElectron = (): boolean => {
  return (
    typeof window !== "undefined" &&
    typeof (window as unknown as { electronAPI?: unknown }).electronAPI !== "undefined"
  );
};

export function electronAPI(): ElectronAPI | undefined {
  return (window as unknown as { electronAPI?: ElectronAPI }).electronAPI;
}

export interface PillState {
  state: "recording" | "processing" | "transcribing" | "done" | "error" | "info";
  duration?: number;
  step?: string;
  text?: string;
  message?: string;
}

export interface HistoryEntry {
  id?: number;
  created_at: number;
  raw_transcript?: string | null;
  processed_text: string;
  mode: string;
  stt_provider?: string | null;
  stt_provider_b?: string | null;
  llm_provider?: string | null;
  duration_ms?: number | null;
  audio_file_path?: string | null;
  token_prompt?: number | null;
  token_completion?: number | null;
}

export interface ElectronAPI {
  getVersion: () => Promise<string>;
  getBackendPort: () => Promise<number>;
  quit: () => Promise<void>;
  minimizeWindow: () => Promise<void>;
  toggleWindow: () => Promise<void>;
  openLogsFolder?: () => Promise<string>;
  openUserDataFolder?: () => Promise<string>;
  updateHotkeys: (hotkeys: unknown) => Promise<{ ok: boolean; failed?: string }>;
  validateHotkey: (accelerator: string) => Promise<boolean>;
  pasteAtCursor: (text: string) => Promise<{ success: boolean; fallback?: string }>;
  getApiKey: (key: string) => Promise<string | null>;
  setApiKey: (key: string, value: string) => Promise<void>;
  deleteApiKey: (key: string) => Promise<void>;
  getAllApiKeys: () => Promise<Record<string, string>>;
  updatePillState: (state: PillState) => Promise<void>;
  hidePill: () => Promise<void>;
  addHistory: (entry: HistoryEntry) => Promise<number>;
  getHistory: (limit: number) => Promise<HistoryEntry[]>;
  clearHistory: () => Promise<void>;
  deleteHistory: (id: number) => Promise<void>;
  getSetting: (key?: string) => Promise<unknown>;
  setSetting: (key: string, val: unknown) => Promise<void>;
  getStartupEnabled: () => Promise<boolean>;
  setStartupEnabled: (enabled: boolean) => Promise<void>;
  showNotification: (title: string, body: string) => Promise<void>;
  startVAD: (deviceId?: string, sensitivity?: number) => Promise<void>;
  stopVAD: () => Promise<void>;
  saveAudioFile: (buffer: ArrayBuffer, filename: string) => Promise<string>;
  checkForUpdates: () => Promise<void>;
  downloadUpdate: () => Promise<void>;
  installUpdate: () => Promise<void>;
  getUpdateChannel: () => Promise<"stable" | "beta">;
  setUpdateChannel: (channel: "stable" | "beta") => Promise<void>;
  getLastContext: () => Promise<{
    app: { appName: string; windowTitle: string; isBrowser: boolean } | null;
    screen: { imageBase64: string; width: number; height: number } | null;
    capturedAt: number;
  } | null>;
  clearContext: () => Promise<void>;
  updateContextSettings: (settings: { enabled: boolean; level: string }) => Promise<void>;

  on: (channel: string, callback: (...args: unknown[]) => void) => void;
  off: (channel: string, callback: (...args: unknown[]) => void) => void;
  setRecordingState?: (value: boolean) => void;
}
