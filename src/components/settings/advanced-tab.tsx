import { useRef, useState, useEffect } from "react";
import { Download, Upload, RotateCcw, Eye, Shield } from "lucide-react";
import { electronAPI, isElectron } from "@/lib/electron";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useSettingsStore } from "@/stores/settings-store";
import { toast } from "sonner";
import type { ContextLevel } from "@/types";

export function AdvancedTab() {
  const store = useSettingsStore();
  const { advancedSettings, setAdvancedSettings, autoCopyToClipboard, showCopyNotification } = store;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [consentDialogOpen, setConsentDialogOpen] = useState(false);
  const [pendingContextLevel, setPendingContextLevel] = useState<ContextLevel | null>(null);
  const [updateChannel, setUpdateChannelState] = useState<"stable" | "beta">("stable");

  useEffect(() => {
    if (isElectron() && electronAPI()?.getUpdateChannel) {
      electronAPI()!.getUpdateChannel().then((ch) => setUpdateChannelState(ch));
    }
  }, []);

  const doExport = (includeKeys: boolean) => {
    const state = useSettingsStore.getState();
    const exportData = {
      sttProvider: state.sttProvider,
      sttModel: state.sttModel,
      sttLanguage: state.sttLanguage,
      llmProvider: state.llmProvider,
      llmModel: state.llmModel,
      selectedModeId: state.selectedModeId,
      modes: state.modes,
      dictionary: state.dictionary,
      audioSettings: state.audioSettings,
      advancedSettings: state.advancedSettings,
      hotkeys: state.hotkeys,
      historyLimit: state.historyLimit,
      saveAudioInHistory: state.saveAudioInHistory,
      autoCopyToClipboard: state.autoCopyToClipboard,
      showCopyNotification: state.showCopyNotification,
      dualSTTEnabled: state.dualSTTEnabled,
      secondarySTTProvider: state.secondarySTTProvider,
      secondarySTTModel: state.secondarySTTModel,
      secondarySTTLanguage: state.secondarySTTLanguage,
      apiKeys: includeKeys
        ? state.apiKeys
        : { sarvam: "", elevenlabs: "", openai: "", gemini: "", groq: "", anthropic: "", local_whisper: "", indic_whisper: "" },
    };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "voiceforge-settings.json";
    a.click();
    URL.revokeObjectURL(url);
    setExportDialogOpen(false);
    toast.success(includeKeys ? "Settings exported (with API keys)" : "Settings exported (API keys excluded)");
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target?.result as string);
        if (data.apiKeys) {
          const keys = ["sarvam", "elevenlabs", "openai", "gemini", "groq", "anthropic", "local_whisper", "indic_whisper"] as const;
          keys.forEach((key) => {
            if (data.apiKeys[key]) store.setApiKey(key, data.apiKeys[key] as string);
          });
        }
        if (data.audioSettings) store.setAudioSettings(data.audioSettings);
        if (data.advancedSettings) store.setAdvancedSettings(data.advancedSettings);
        if (data.dictionary) store.importDictionary(data.dictionary);
        if (data.hotkeys) {
          if (data.hotkeys.toggleRecording) store.setHotkey("toggleRecording", data.hotkeys.toggleRecording);
          if (data.hotkeys.cycleMode) store.setHotkey("cycleMode", data.hotkeys.cycleMode);
          if (data.hotkeys.reprocess) store.setHotkey("reprocess", data.hotkeys.reprocess);
          if (data.hotkeys.toggleDualSTT) store.setHotkey("toggleDualSTT", data.hotkeys.toggleDualSTT);
        } else if (data.hotkey) {
          store.setHotkey("toggleRecording", data.hotkey);
        }
        if (data.sttProvider) store.setSTTProvider(data.sttProvider);
        if (data.sttModel) store.setSTTModel(data.sttModel);
        if (data.sttLanguage) store.setSTTLanguage(data.sttLanguage);
        if (data.llmProvider) store.setLLMProvider(data.llmProvider);
        if (data.llmModel) store.setLLMModel(data.llmModel);
        if (data.selectedModeId) store.setSelectedMode(data.selectedModeId);
        if (typeof data.historyLimit === "number") store.setHistoryLimit(data.historyLimit);
        if (typeof data.autoCopyToClipboard === "boolean") store.setAutoCopyToClipboard(data.autoCopyToClipboard);
        if (typeof data.showCopyNotification === "boolean") store.setShowCopyNotification(data.showCopyNotification);
        if (typeof data.dualSTTEnabled === "boolean") store.setDualSTTEnabled(data.dualSTTEnabled);
        if (data.secondarySTTProvider) store.setSecondarySTTProvider(data.secondarySTTProvider);
        if (data.secondarySTTModel) store.setSecondarySTTModel(data.secondarySTTModel);
        if (data.secondarySTTLanguage) store.setSecondarySTTLanguage(data.secondarySTTLanguage);
        toast.success("Settings imported");
      } catch {
        toast.error("Failed to parse settings file");
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleReset = () => {
    localStorage.removeItem("voiceforge-settings");
    window.location.reload();
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Advanced Settings</h3>
        <p className="text-sm text-muted-foreground">Fine-tune application behavior and manage settings data.</p>
      </div>

      <div className="space-y-6">
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="stt-timeout">STT Timeout (seconds)</Label>
            <Input
              id="stt-timeout"
              type="number"
              min={10}
              max={300}
              value={advancedSettings.sttTimeout ?? advancedSettings.requestTimeout}
              onChange={(e) => setAdvancedSettings({ sttTimeout: Number(e.target.value) })}
              className="w-32"
            />
            <p className="text-xs text-muted-foreground">Max time for transcription (STT) API calls</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="llm-timeout">LLM Timeout (seconds)</Label>
            <Input
              id="llm-timeout"
              type="number"
              min={5}
              max={120}
              value={advancedSettings.llmTimeout ?? advancedSettings.requestTimeout}
              onChange={(e) => setAdvancedSettings({ llmTimeout: Number(e.target.value) })}
              className="w-32"
            />
            <p className="text-xs text-muted-foreground">Max time for post-processing (LLM) API calls</p>
          </div>
        </div>

        {isElectron() && electronAPI()?.getUpdateChannel && (
          <>
            <Separator />
            <div className="space-y-2">
              <Label>Updates</Label>
              <p className="text-xs text-muted-foreground">Choose which update channel to use</p>
              <div className="flex gap-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="updateChannel"
                    checked={updateChannel === "stable"}
                    onChange={() => {
                      setUpdateChannelState("stable");
                      electronAPI()?.setUpdateChannel("stable");
                    }}
                    className="rounded-full border-input"
                  />
                  <span className="text-sm">Stable</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="updateChannel"
                    checked={updateChannel === "beta"}
                    onChange={() => {
                      setUpdateChannelState("beta");
                      electronAPI()?.setUpdateChannel("beta");
                    }}
                    className="rounded-full border-input"
                  />
                  <span className="text-sm">Beta</span>
                </label>
              </div>
            </div>
          </>
        )}

        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label>Smart Post-Processing</Label>
            <p className="text-sm text-muted-foreground">
              Auto-fix capitalization, punctuation, and common accent-related
              transcription errors after every STT result. Skipped in Raw mode.
            </p>
          </div>
          <Switch
            checked={advancedSettings.smartPostProcessing}
            onCheckedChange={(checked) => setAdvancedSettings({ smartPostProcessing: checked })}
          />
        </div>

        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label>Enable Diarization</Label>
            <p className="text-sm text-muted-foreground">Identify different speakers in the transcript</p>
          </div>
          <Switch
            checked={advancedSettings.enableDiarization}
            onCheckedChange={(checked) => setAdvancedSettings({ enableDiarization: checked })}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="proxy">Proxy URL</Label>
          <Input
            id="proxy"
            type="text"
            value={advancedSettings.proxyUrl}
            onChange={(e) => setAdvancedSettings({ proxyUrl: e.target.value })}
            placeholder="https://proxy.example.com"
          />
          <p className="text-xs text-muted-foreground">Optional proxy for API requests</p>
        </div>

        <Separator />

        <div className="space-y-4">
          <div className="flex items-center gap-2 mb-1">
            <Eye className="h-4 w-4 text-blue-400" />
            <Label>Contextual Awareness</Label>
          </div>
          <p className="text-xs text-muted-foreground -mt-2">
            When you press the hotkey from an external app, VoiceForge captures
            the window title (and optionally a screenshot) to improve transcription
            accuracy. Data stays in memory only — never saved to disk.
          </p>

          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">Enable Context</p>
              <p className="text-xs text-muted-foreground">
                Detect active app and window title when hotkey is pressed
              </p>
            </div>
            <Switch
              checked={advancedSettings.enableContext}
              onCheckedChange={(checked) => setAdvancedSettings({ enableContext: checked })}
            />
          </div>

          {advancedSettings.enableContext && (
            <div className="space-y-2">
              <Label htmlFor="context-level">Context Level</Label>
              <select
                id="context-level"
                className="w-full max-w-[260px] h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                value={advancedSettings.contextLevel}
                onChange={(e) => {
                  const level = e.target.value as ContextLevel;
                  if (level !== "app-only") {
                    setPendingContextLevel(level);
                    setConsentDialogOpen(true);
                  } else {
                    setAdvancedSettings({ contextLevel: level });
                  }
                }}
              >
                <option value="app-only">App &amp; Title Only</option>
                <option value="screen-ocr">Screen OCR (screenshot + text extraction)</option>
                <option value="vision">Vision LLM (most accurate, uses API)</option>
              </select>
              <p className="text-xs text-muted-foreground">
                {advancedSettings.contextLevel === "app-only" &&
                  "Only captures the application name and window title. Zero overhead, no screenshot."}
                {advancedSettings.contextLevel === "screen-ocr" &&
                  "Captures a screenshot and extracts text via OCR. Requires Tesseract installed."}
                {advancedSettings.contextLevel === "vision" &&
                  "Captures a screenshot and sends it to a vision-capable LLM for understanding. Most powerful."}
              </p>
              {advancedSettings.contextLevel !== "app-only" && (
                <div className="flex items-center gap-2 p-2 bg-blue-500/10 rounded-md border border-blue-500/20">
                  <Shield className="h-4 w-4 text-blue-400 shrink-0" />
                  <p className="text-xs text-blue-300">
                    Screenshots are captured only when the hotkey is pressed, kept in memory for
                    up to 90 seconds, and never written to disk. They are sent to the configured
                    OCR/LLM backend only during that recording session.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        <Separator />

        <div className="space-y-4">
          <Label>Clipboard Behavior</Label>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">Auto-copy result to clipboard</p>
              <p className="text-xs text-muted-foreground">Automatically copies output after processing</p>
            </div>
            <Switch
              checked={autoCopyToClipboard}
              onCheckedChange={store.setAutoCopyToClipboard}
            />
          </div>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">Show paste reminder notification</p>
              <p className="text-xs text-muted-foreground">Shows "Press Ctrl+V to paste" notification</p>
            </div>
            <Switch
              checked={showCopyNotification}
              onCheckedChange={store.setShowCopyNotification}
            />
          </div>
        </div>

        <Separator />

        <div className="space-y-3">
          <Label>Data Management</Label>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setExportDialogOpen(true)}>
              <Download className="h-4 w-4 mr-1" /> Export Settings
            </Button>
            <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
              <Upload className="h-4 w-4 mr-1" /> Import Settings
            </Button>
            <input ref={fileInputRef} type="file" accept=".json" className="hidden" onChange={handleImport} />
            <Button variant="destructive" size="sm" onClick={handleReset}>
              <RotateCcw className="h-4 w-4 mr-1" /> Reset to Defaults
            </Button>
          </div>
        </div>
      </div>

      <Dialog open={exportDialogOpen} onOpenChange={setExportDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Export Settings</DialogTitle>
            <DialogDescription>Choose how to export your settings.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 pt-2">
            <Button className="w-full" onClick={() => doExport(false)}>
              Export without API keys
              <span className="ml-2 text-xs opacity-70">(recommended)</span>
            </Button>
            <Button variant="outline" className="w-full" onClick={() => doExport(true)}>
              Export with API keys
            </Button>
            <p className="text-xs text-yellow-500 text-center">
              ⚠️ Exporting API keys saves them in plain text. Do not share that file.
            </p>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={consentDialogOpen} onOpenChange={setConsentDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Eye className="h-5 w-5 text-blue-400" />
              Allow Screen Capture?
            </DialogTitle>
            <DialogDescription>
              VoiceForge needs your permission to capture a screenshot of your active
              window when you press the hotkey.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 pt-2 text-sm text-muted-foreground">
            <p>This is used to:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Read visible text on your screen (names, terms, context)</li>
              <li>Improve transcription accuracy dramatically</li>
              <li>Help the LLM understand what you're talking about</li>
            </ul>
            <div className="flex items-start gap-2 p-2 bg-green-500/10 rounded-md border border-green-500/20">
              <Shield className="h-4 w-4 text-green-400 shrink-0 mt-0.5" />
              <p className="text-xs text-green-300">
                Screenshots are captured ONLY when you press the hotkey, stored in memory
                for up to 90 seconds, and never saved to disk. You can disable this
                anytime from settings.
              </p>
            </div>
          </div>
          <div className="flex gap-2 pt-2">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => {
                setPendingContextLevel(null);
                setConsentDialogOpen(false);
              }}
            >
              Decline
            </Button>
            <Button
              className="flex-1"
              onClick={() => {
                if (pendingContextLevel) {
                  setAdvancedSettings({ contextLevel: pendingContextLevel });
                }
                setPendingContextLevel(null);
                setConsentDialogOpen(false);
                toast.success("Screen context enabled. Press hotkey in any app to try it.");
              }}
            >
              Allow
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
