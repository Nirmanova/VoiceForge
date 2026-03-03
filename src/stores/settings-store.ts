import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Mode, DictionaryEntry, ApiKeys, AudioSettings, AdvancedSettings } from "@/types";
import { DEFAULT_MODES } from "@/lib/constants";

interface Hotkeys {
  toggleRecording: string;
  cycleMode: string;
  reprocess: string;
  toggleDualSTT: string;
}

interface SettingsState {
  apiKeys: ApiKeys;
  sttProvider: string;
  sttModel: string;
  sttLanguage: string;
  llmProvider: string;
  llmModel: string;
  selectedModeId: string;
  modes: Mode[];
  dictionary: DictionaryEntry[];
  audioSettings: AudioSettings;
  advancedSettings: AdvancedSettings;
  hotkeys: Hotkeys;
  historyLimit: number;
  saveAudioInHistory: boolean;
  autoCopyToClipboard: boolean;
  showCopyNotification: boolean;
  dualSTTEnabled: boolean;
  secondarySTTProvider: string;
  secondarySTTModel: string;
  secondarySTTLanguage: string;

  setApiKey: (provider: keyof ApiKeys, key: string) => void;
  setSTTProvider: (provider: string) => void;
  setSTTModel: (model: string) => void;
  setSTTLanguage: (language: string) => void;
  setLLMProvider: (provider: string) => void;
  setLLMModel: (model: string) => void;
  setSelectedMode: (modeId: string) => void;
  addMode: (mode: Mode) => void;
  updateMode: (id: string, updates: Partial<Mode>) => void;
  deleteMode: (id: string) => void;
  resetMode: (id: string) => void;
  addDictionaryEntry: (entry: DictionaryEntry) => void;
  updateDictionaryEntry: (id: string, updates: Partial<DictionaryEntry>) => void;
  deleteDictionaryEntry: (id: string) => void;
  importDictionary: (entries: DictionaryEntry[]) => void;
  setAudioSettings: (settings: Partial<AudioSettings>) => void;
  setAdvancedSettings: (settings: Partial<AdvancedSettings>) => void;
  setHotkey: (action: keyof Hotkeys, hotkey: string) => void;
  setHistoryLimit: (limit: number) => void;
  setSaveAudioInHistory: (save: boolean) => void;
  setAutoCopyToClipboard: (auto: boolean) => void;
  setShowCopyNotification: (show: boolean) => void;
  setDualSTTEnabled: (enabled: boolean) => void;
  toggleDualSTT: () => void;
  setSecondarySTTProvider: (provider: string) => void;
  setSecondarySTTModel: (model: string) => void;
  setSecondarySTTLanguage: (language: string) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      apiKeys: {
        sarvam: "",
        elevenlabs: "",
        openai: "",
        gemini: "",
        groq: "",
        anthropic: "",
        local_whisper: "",
        indic_whisper: "",
      },
      sttProvider: "openai",
      sttModel: "whisper-1",
      sttLanguage: "en",
      llmProvider: "groq",
      llmModel: "llama-3.3-70b-versatile",
      selectedModeId: "clean",
      modes: DEFAULT_MODES,
      dictionary: [],
      audioSettings: {
        deviceId: "default",
        noiseCancellation: true,
        vadSensitivity: 0.5,
        autoStopOnSilence: true,
        autoStopSeconds: 3,
        maxRecordingDuration: 300,
        enhanceAudioQuality: true,
        silenceRemovalSensitivity: 0.5,
      },
      advancedSettings: {
        requestTimeout: 60,
        sttTimeout: 60,
        llmTimeout: 30,
        enableDiarization: false,
        proxyUrl: "",
        smartPostProcessing: true,
        enableContext: true,
        contextLevel: "app-only" as const,
      },
      hotkeys: {
        toggleRecording: "Ctrl+Shift+9",
        cycleMode: "Ctrl+Shift+7",
        reprocess: "Ctrl+Shift+8",
        toggleDualSTT: "Ctrl+Shift+6",
      },
      historyLimit: 50,
      saveAudioInHistory: false,
      autoCopyToClipboard: true,
      showCopyNotification: true,
      dualSTTEnabled: false,
      secondarySTTProvider: "sarvam",
      secondarySTTModel: "saaras:v3",
      secondarySTTLanguage: "en-IN",

      setApiKey: (provider, key) =>
        set((s) => ({ apiKeys: { ...s.apiKeys, [provider]: key } })),
      setSTTProvider: (provider) => {
        const currentSecondary = get().secondarySTTProvider;
        const updates: any = { sttProvider: provider };
        if (currentSecondary === provider) {
          const alternatives = ["sarvam", "openai", "elevenlabs", "gemini", "groq", "local_whisper", "indic_whisper"].filter(p => p !== provider);
          updates.secondarySTTProvider = alternatives[0];
        }
        set(updates);
      },
      setSTTModel: (model) => set({ sttModel: model }),
      setSTTLanguage: (language) => set({ sttLanguage: language }),
      setLLMProvider: (provider) => set({ llmProvider: provider }),
      setLLMModel: (model) => set({ llmModel: model }),
      setSelectedMode: (modeId) => set({ selectedModeId: modeId }),
      addMode: (mode) => set((s) => ({ modes: [...s.modes, mode] })),
      updateMode: (id, updates) =>
        set((s) => ({
          modes: s.modes.map((m) => (m.id === id ? { ...m, ...updates } : m)),
        })),
      deleteMode: (id) =>
        set((s) => ({
          modes: s.modes.filter((m) => m.id !== id),
          selectedModeId: s.selectedModeId === id ? "clean" : s.selectedModeId,
        })),
      resetMode: (id) => {
        const defaultMode = DEFAULT_MODES.find((m) => m.id === id);
        if (defaultMode) {
          set((s) => ({
            modes: s.modes.map((m) => (m.id === id ? { ...defaultMode } : m)),
          }));
        }
      },
      addDictionaryEntry: (entry) =>
        set((s) => ({ dictionary: [...s.dictionary, entry] })),
      updateDictionaryEntry: (id, updates) =>
        set((s) => ({
          dictionary: s.dictionary.map((d) =>
            d.id === id ? { ...d, ...updates } : d
          ),
        })),
      deleteDictionaryEntry: (id) =>
        set((s) => ({
          dictionary: s.dictionary.filter((d) => d.id !== id),
        })),
      importDictionary: (entries) => set({ dictionary: entries }),
      setAudioSettings: (settings) =>
        set((s) => ({
          audioSettings: { ...s.audioSettings, ...settings },
        })),
      setAdvancedSettings: (settings) =>
        set((s) => ({
          advancedSettings: { ...s.advancedSettings, ...settings },
        })),
      setHotkey: (action, hotkey) =>
        set((s) => ({ hotkeys: { ...s.hotkeys, [action]: hotkey } })),
      setHistoryLimit: (historyLimit) => set({ historyLimit }),
      setSaveAudioInHistory: (saveAudioInHistory) => set({ saveAudioInHistory }),
      setAutoCopyToClipboard: (autoCopyToClipboard) => set({ autoCopyToClipboard }),
      setShowCopyNotification: (showCopyNotification) => set({ showCopyNotification }),
      setDualSTTEnabled: (dualSTTEnabled) => set({ dualSTTEnabled }),
      toggleDualSTT: () => set((s) => ({ dualSTTEnabled: !s.dualSTTEnabled })),
      setSecondarySTTProvider: (secondarySTTProvider) => set({ secondarySTTProvider }),
      setSecondarySTTModel: (secondarySTTModel) => set({ secondarySTTModel }),
      setSecondarySTTLanguage: (secondarySTTLanguage) => set({ secondarySTTLanguage }),
    }),
    {
      name: "voiceforge-settings",
      version: 6,
      migrate: (persistedState: any, version: number) => {
        if (version < 2) {
          const oldHotkey = persistedState.hotkey || "Ctrl+Shift+9";
          persistedState.hotkeys = {
            toggleRecording: oldHotkey,
            cycleMode: "Ctrl+Shift+7",
            reprocess: "Ctrl+Shift+8",
            toggleDualSTT: "Ctrl+Shift+6",
          };
          delete persistedState.hotkey;
        }
        if (version < 3) {
          persistedState.dualSTTEnabled = persistedState.dualSTTEnabled ?? false;
          persistedState.secondarySTTProvider = persistedState.secondarySTTProvider ?? "sarvam";
          persistedState.secondarySTTModel = persistedState.secondarySTTModel ?? "saaras:v3";
          persistedState.secondarySTTLanguage = persistedState.secondarySTTLanguage ?? "en-IN";
        }
        if (version < 4) {
          persistedState.hotkeys = persistedState.hotkeys ?? {};
          persistedState.hotkeys.toggleDualSTT = persistedState.hotkeys.toggleDualSTT ?? "Ctrl+Shift+6";
        }
        if (version < 5) {
          persistedState.audioSettings = persistedState.audioSettings ?? {};
          persistedState.audioSettings.enhanceAudioQuality = persistedState.audioSettings.enhanceAudioQuality ?? true;
          persistedState.advancedSettings = persistedState.advancedSettings ?? {};
          persistedState.advancedSettings.smartPostProcessing = persistedState.advancedSettings.smartPostProcessing ?? true;
        }
        if (version < 6) {
          persistedState.advancedSettings = persistedState.advancedSettings ?? {};
          persistedState.advancedSettings.enableContext = persistedState.advancedSettings.enableContext ?? true;
          persistedState.advancedSettings.contextLevel = persistedState.advancedSettings.contextLevel ?? "app-only";
          persistedState.audioSettings = persistedState.audioSettings ?? {};
          persistedState.audioSettings.silenceRemovalSensitivity = persistedState.audioSettings.silenceRemovalSensitivity ?? 0.5;
        }
        return persistedState;
      },
    }
  )
);
