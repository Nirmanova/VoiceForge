import { useSettingsStore } from "@/stores/settings-store";
import { Separator } from "@/components/ui/separator";

export function AboutTab() {
  const hotkeys = useSettingsStore((s) => s.hotkeys);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">About VoiceForge</h3>
        <p className="text-sm text-muted-foreground">AI-powered speech-to-text with post-processing.</p>
      </div>

      <div className="flex items-center gap-3 p-4 rounded-lg bg-muted/50 border">
        <div className="w-10 h-10 rounded-lg bg-primary flex items-center justify-center text-xl shrink-0">
          🎙
        </div>
        <div>
          <p className="font-semibold">VoiceForge AI</p>
          <p className="text-xs text-muted-foreground">Version 1.0.0 • AI Speech-to-Text + Post-Processing</p>
        </div>
      </div>

      <Separator />

      <div className="space-y-3">
        <h4 className="font-medium text-sm">Keyboard Shortcuts</h4>
        <div className="space-y-2">
          {[
            { hotkey: hotkeys.toggleRecording, label: "Start/stop recording" },
            { hotkey: hotkeys.cycleMode, label: "Cycle through processing modes" },
            { hotkey: hotkeys.reprocess, label: "Reprocess last transcript with current settings" },
            { hotkey: hotkeys.toggleDualSTT, label: "Toggle dual STT" },
            { hotkey: "Esc", label: "Cancel recording" },
          ].map(({ hotkey, label }) => (
            <div key={label} className="flex items-center gap-3 text-sm">
              <kbd className="px-2 py-0.5 text-xs font-mono rounded bg-muted border border-border whitespace-nowrap shrink-0">
                {hotkey}
              </kbd>
              <span className="text-muted-foreground">{label}</span>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">All hotkeys can be customized in Settings → Hotkeys.</p>
      </div>

      <Separator />

      <div className="space-y-4">
        <h4 className="font-medium text-sm">How to use as a Desktop App</h4>

        <div className="space-y-3">
          <div className="p-3 rounded-lg border">
            <p className="text-sm font-medium mb-1">Option 1 — Install as App (Recommended)</p>
            <ol className="text-xs text-muted-foreground space-y-1 list-decimal list-inside">
              <li>Click "Install App" button in the header (Chrome/Edge only)</li>
              <li>VoiceForge will appear in your Start Menu and Desktop</li>
              <li>It opens in its own window — no browser chrome</li>
              <li>Works on any PC with a modern browser</li>
            </ol>
          </div>

          <div className="p-3 rounded-lg border">
            <p className="text-sm font-medium mb-1">Option 2 — Browser Bookmark</p>
            <ol className="text-xs text-muted-foreground space-y-1 list-decimal list-inside">
              <li>Bookmark this page in your browser</li>
              <li>Access it anytime from your bookmarks</li>
            </ol>
          </div>

          <div className="p-3 rounded-lg border">
            <p className="text-sm font-medium mb-1">Option 3 — Share with others</p>
            <ol className="text-xs text-muted-foreground space-y-1 list-decimal list-inside">
              <li>Deploy this app via Replit's Deploy button</li>
              <li>Share the deployment URL with anyone</li>
              <li>Each person enters their own API keys in Settings</li>
            </ol>
          </div>
        </div>
      </div>

      <Separator />

      <div className="p-3 rounded-lg bg-muted/50 border space-y-1">
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Workflow:</span>{" "}
          Press <kbd className="px-1 py-0.5 text-xs font-mono rounded bg-background border">{hotkeys.toggleRecording}</kbd>{" "}
          → Speak →{" "}
          Press <kbd className="px-1 py-0.5 text-xs font-mono rounded bg-background border">{hotkeys.toggleRecording}</kbd>{" "}
          again → Switch to any app → Press <kbd className="px-1 py-0.5 text-xs font-mono rounded bg-background border">Ctrl+V</kbd>
        </p>
        <p className="text-xs text-muted-foreground">
          Text is automatically copied to clipboard after processing. All hotkeys work when this VoiceForge window is focused.
        </p>
      </div>
    </div>
  );
}
