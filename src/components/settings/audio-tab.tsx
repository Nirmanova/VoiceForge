import { useEffect, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useSettingsStore } from "@/stores/settings-store";
import { MicLevelMeter } from "@/components/mic-level-meter";

export function AudioTab() {
  const { audioSettings, setAudioSettings } = useSettingsStore();
  const [devices, setDevices] = useState<{ deviceId: string; label: string }[]>([]);

  useEffect(() => {
    navigator.mediaDevices
      .enumerateDevices()
      .then((list) => {
        const mics = list
          .filter((d) => d.kind === "audioinput")
          .map((d) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${d.deviceId.slice(0, 8)}` }));
        setDevices(mics);
      })
      .catch(() => setDevices([]));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Audio Settings</h3>
        <p className="text-sm text-muted-foreground">Configure recording and audio processing options.</p>
      </div>
      <div className="space-y-6">
        {devices.length > 0 && (
          <>
            <div className="space-y-2">
              <Label htmlFor="audio-device">Recording device</Label>
              <select
                id="audio-device"
                value={audioSettings.deviceId}
                onChange={(e) => setAudioSettings({ deviceId: e.target.value })}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="default">Default microphone</option>
                {devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label>Mic level</Label>
              <MicLevelMeter deviceId={audioSettings.deviceId} />
              <p className="text-xs text-muted-foreground">Level when the Audio tab is open. Speak to test.</p>
            </div>
            <Separator />
          </>
        )}
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label>Enhance Audio Quality</Label>
            <p className="text-sm text-muted-foreground">
              Normalize volume, reduce noise, and boost clarity before transcription.
              Recommended for muffled speech or noisy environments.
            </p>
          </div>
          <Switch
            checked={audioSettings.enhanceAudioQuality}
            onCheckedChange={(checked) => setAudioSettings({ enhanceAudioQuality: checked })}
          />
        </div>

        <Separator />

        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label>Noise Cancellation</Label>
            <p className="text-sm text-muted-foreground">Reduce background noise during recording</p>
          </div>
          <Switch
            checked={audioSettings.noiseCancellation}
            onCheckedChange={(checked) => setAudioSettings({ noiseCancellation: checked })}
          />
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label>VAD Sensitivity</Label>
            <span className="text-sm text-muted-foreground">{audioSettings.vadSensitivity.toFixed(2)}</span>
          </div>
          <Slider
            value={[audioSettings.vadSensitivity]}
            onValueChange={([val]) => setAudioSettings({ vadSensitivity: val })}
            min={0}
            max={1}
            step={0.05}
          />
          <p className="text-xs text-muted-foreground">Higher values detect speech more aggressively</p>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Auto-stop on Silence</Label>
              <p className="text-sm text-muted-foreground">Automatically stop recording after silence</p>
            </div>
            <Switch
              checked={audioSettings.autoStopOnSilence}
              onCheckedChange={(checked) => setAudioSettings({ autoStopOnSilence: checked })}
            />
          </div>
          {audioSettings.autoStopOnSilence && (
            <div className="flex items-center gap-2 pl-1">
              <Label htmlFor="auto-stop-seconds" className="text-sm whitespace-nowrap">Stop after</Label>
              <Input
                id="auto-stop-seconds"
                type="number"
                min={1}
                max={30}
                value={audioSettings.autoStopSeconds}
                onChange={(e) => setAudioSettings({ autoStopSeconds: Number(e.target.value) })}
                className="w-20"
              />
              <span className="text-sm text-muted-foreground">seconds</span>
            </div>
          )}
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label>Silence Removal Sensitivity</Label>
            <span className="text-sm text-muted-foreground">
              {audioSettings.silenceRemovalSensitivity <= 0.25
                ? "Conservative"
                : audioSettings.silenceRemovalSensitivity >= 0.75
                  ? "Aggressive"
                  : "Balanced"}
            </span>
          </div>
          <Slider
            value={[audioSettings.silenceRemovalSensitivity]}
            onValueChange={([val]) => setAudioSettings({ silenceRemovalSensitivity: val })}
            min={0}
            max={1}
            step={0.05}
          />
          <p className="text-xs text-muted-foreground">
            Conservative keeps more audio (better for soft-spoken or accented speech).
            Aggressive trims more silence (faster, cheaper API calls).
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="max-duration">Max Recording Duration (seconds)</Label>
          <Input
            id="max-duration"
            type="number"
            min={10}
            max={3600}
            value={audioSettings.maxRecordingDuration}
            onChange={(e) => setAudioSettings({ maxRecordingDuration: Number(e.target.value) })}
            className="w-32"
          />
          <p className="text-xs text-muted-foreground">Maximum length of a single recording session</p>
        </div>
      </div>
    </div>
  );
}
