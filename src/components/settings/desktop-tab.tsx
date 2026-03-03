import { useState, useEffect } from "react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { isElectron, electronAPI } from "@/lib/electron";
import { toast } from "sonner";

const AUTO_PASTE_OPTIONS = [
  { value: "cursor", label: "Auto-paste at cursor" },
  { value: "clipboard", label: "Copy to clipboard only" },
] as const;

const PILL_POSITION_OPTIONS = [
  { value: "bottom-right", label: "Bottom-right" },
  { value: "bottom-left", label: "Bottom-left" },
  { value: "top-right", label: "Top-right" },
  { value: "top-left", label: "Top-left" },
  { value: "remember", label: "Remember last position" },
] as const;

export function DesktopTab() {
  const [startup, setStartup] = useState(false);
  const [autoPaste, setAutoPaste] = useState<string>("cursor");
  const [vadEnabled, setVadEnabled] = useState(false);
  const [pillPosition, setPillPosition] = useState<string>("remember");
  const [notificationOnComplete, setNotificationOnComplete] = useState(true);
  const [version, setVersion] = useState<string>("");
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const [updateStatus, setUpdateStatus] = useState<string>("");
  const [micDevices, setMicDevices] = useState<{ deviceId: string; label: string }[]>([]);
  const [vadDeviceId, setVadDeviceId] = useState<string>("");

  const api = electronAPI();

  useEffect(() => {
    if (!isElectron() || !api) return;
    api.getStartupEnabled().then(setStartup);
    api.getSetting?.("desktop:autoPaste").then((v) => setAutoPaste((v as string) ?? "cursor"));
    api.getSetting?.("desktop:vadEnabled").then((v) => setVadEnabled(Boolean(v)));
    api.getSetting?.("desktop:pillPosition").then((v) => setPillPosition((v as string) ?? "remember"));
    api.getSetting?.("desktop:notificationOnComplete").then((v) =>
      setNotificationOnComplete(v !== false)
    );
    api.getVersion().then(setVersion);
  }, [api]);

  useEffect(() => {
    if (!vadEnabled || !navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices.enumerateDevices().then((devices) => {
      const mics = devices
        .filter((d) => d.kind === "audioinput")
        .map((d) => ({ deviceId: d.deviceId, label: d.label || d.deviceId.slice(0, 20) }));
      setMicDevices(mics);
      if (mics.length && !vadDeviceId) setVadDeviceId(mics[0].deviceId);
    });
  }, [vadEnabled, vadDeviceId]);

  if (!isElectron()) {
    return (
      <div className="space-y-6">
        <div>
          <h3 className="text-lg font-medium">Desktop</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Desktop features are available in the VoiceForge desktop app. Install the Windows app to
            use launch at startup, auto-paste at cursor, the floating pill, and more.
          </p>
        </div>
      </div>
    );
  }

  const handleStartupChange = async (checked: boolean) => {
    setStartup(checked);
    await api?.setStartupEnabled(checked);
    toast.success(checked ? "VoiceForge will start with Windows" : "Startup disabled");
  };

  const handleAutoPasteChange = (value: string) => {
    setAutoPaste(value);
    api?.setSetting?.("desktop:autoPaste", value);
  };

  const handleVadChange = async (checked: boolean) => {
    setVadEnabled(checked);
    await api?.setSetting?.("desktop:vadEnabled", checked);
    if (checked) {
      await api?.startVAD?.(vadDeviceId || undefined);
      toast.info("Auto-record on speech enabled (Beta)");
    } else {
      api?.stopVAD?.();
    }
  };

  const handleVadDeviceChange = (deviceId: string) => {
    setVadDeviceId(deviceId);
    api?.setSetting?.("desktop:vadDeviceId", deviceId);
    if (vadEnabled) api?.startVAD?.(deviceId);
  };

  const handlePillPositionChange = (value: string) => {
    setPillPosition(value);
    api?.setSetting?.("desktop:pillPosition", value);
  };

  const handleNotificationChange = (checked: boolean) => {
    setNotificationOnComplete(checked);
    api?.setSetting?.("desktop:notificationOnComplete", checked);
  };

  const handleCheckUpdates = async () => {
    setUpdateStatus("Checking...");
    setLastChecked(new Date().toLocaleString());
    try {
      await api?.checkForUpdates?.();
      setUpdateStatus("Check completed");
    } catch {
      setUpdateStatus("Check failed");
    }
  };

  const handleOpenLogs = () => api?.openLogsFolder?.();
  const handleOpenData = () => api?.openUserDataFolder?.();

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Desktop</h3>
        <p className="text-sm text-muted-foreground">
          Settings for the VoiceForge desktop app (Windows).
        </p>
      </div>

      <div className="flex items-center justify-between">
        <div className="space-y-0.5">
          <Label>Launch at startup</Label>
          <p className="text-sm text-muted-foreground">Open VoiceForge when you sign in to Windows</p>
        </div>
        <Switch checked={startup} onCheckedChange={handleStartupChange} />
      </div>

      <Separator />

      <div className="space-y-2">
        <Label>Auto-paste mode</Label>
        <select
          value={autoPaste}
          onChange={(e) => handleAutoPasteChange(e.target.value)}
          className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          {AUTO_PASTE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <Separator />

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label>Auto-record on speech (VAD)</Label>
            <p className="text-sm text-muted-foreground">Beta — App will listen and auto-start recording when you speak</p>
          </div>
          <Switch checked={vadEnabled} onCheckedChange={handleVadChange} />
        </div>
        {vadEnabled && (
          <div className="space-y-2 pl-1">
            <Label className="text-sm">Microphone</Label>
            <select
              value={vadDeviceId}
              onChange={(e) => handleVadDeviceChange(e.target.value)}
              className="flex h-9 w-full max-w-xs rounded-md border border-input bg-transparent px-3 py-1 text-sm"
            >
              {micDevices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <Separator />

      <div className="space-y-2">
        <Label>Pill position</Label>
        <select
          value={pillPosition}
          onChange={(e) => handlePillPositionChange(e.target.value)}
          className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
        >
          {PILL_POSITION_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center justify-between">
        <div className="space-y-0.5">
          <Label>Notification on completion</Label>
          <p className="text-sm text-muted-foreground">Show a notification when transcription is done</p>
        </div>
        <Switch checked={notificationOnComplete} onCheckedChange={handleNotificationChange} />
      </div>

      <Separator />

      <div className="space-y-2">
        <Label>Updates</Label>
        <p className="text-sm text-muted-foreground">
          Current version: {version || "—"} {lastChecked && `· Last checked: ${lastChecked}`}
        </p>
        <p className="text-sm text-muted-foreground">{updateStatus}</p>
        <Button variant="outline" size="sm" onClick={handleCheckUpdates}>
          Check for updates
        </Button>
      </div>

      <Separator />

      <div className="space-y-2">
        <Label>Folders</Label>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={handleOpenLogs}>
            Open logs folder
          </Button>
          <Button variant="outline" size="sm" onClick={handleOpenData}>
            Open data folder
          </Button>
        </div>
      </div>
    </div>
  );
}
