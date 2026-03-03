import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useSettingsStore } from "@/stores/settings-store";

export function AudioTab() {
  const { audioSettings, setAudioSettings } = useSettingsStore();

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Audio Settings</h3>
        <p className="text-sm text-muted-foreground">Configure recording and audio processing options.</p>
      </div>
      <div className="space-y-6">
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
