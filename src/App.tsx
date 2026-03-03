import { useState, useEffect, Component, type ReactNode } from "react";
import { FloatingWidget } from "@/components/floating-widget";
import { SettingsWindow } from "@/components/settings/settings-window";
import { Toaster } from "sonner";
import { checkHealth } from "@/lib/api-client";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useSettingsStore } from "@/stores/settings-store";
import { isElectron, electronAPI } from "@/lib/electron";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { toast } from "sonner";

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <div style={{ background: "#0a0a0f", color: "#ef4444", minHeight: "100vh", padding: "40px", fontFamily: "monospace" }}>
          <h1 style={{ fontSize: "24px", marginBottom: "16px" }}>React Error</h1>
          <pre style={{ whiteSpace: "pre-wrap", color: "#e4e4e7" }}>{this.state.error.message}</pre>
          <pre style={{ whiteSpace: "pre-wrap", color: "#a1a1aa", marginTop: "8px", fontSize: "12px" }}>{this.state.error.stack}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}

function App() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [backendStatus, setBackendStatus] = useState<"checking" | "online" | "offline">("checking");
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const hotkeys = useSettingsStore((s) => s.hotkeys);

  useEffect(() => {
    const check = async () => {
      try {
        await checkHealth();
        setBackendStatus("online");
      } catch {
        setBackendStatus("offline");
      }
    };
    // In Electron, backend may be started by .bat slightly after window opens; give it a moment before first check
    const initialDelay = isElectron() ? 1500 : 0;
    const initialTimer = setTimeout(check, initialDelay);
    const interval = setInterval(check, 30000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, []);

  // When offline, retry health check every 2s so we recover quickly when backend comes up (e.g. slow start or .bat)
  useEffect(() => {
    if (backendStatus !== "offline") return;
    const retryInterval = setInterval(async () => {
      try {
        await checkHealth();
        setBackendStatus("online");
      } catch {
        // stay offline
      }
    }, 2000);
    return () => clearInterval(retryInterval);
  }, [backendStatus]);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
      });
    }
  }, []);

  useEffect(() => {
    if (!isElectron()) return;
    const api = electronAPI();
    const onOpenSettings = () => setSettingsOpen(true);
    const onOpenHistory = () => setSettingsOpen(true);
    api?.on?.("open-settings", onOpenSettings);
    api?.on?.("open-history", onOpenHistory);
    return () => {
      api?.off?.("open-settings", onOpenSettings);
      api?.off?.("open-history", onOpenHistory);
    };
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const result = await installPrompt.userChoice;
    if (result.outcome === "accepted") {
      setInstallPrompt(null);
      toast.success("VoiceForge installed! Find it in your Start Menu.");
    }
  };

  if (backendStatus === "checking") {
    return (
      <div style={{
        background: "#0a0a0f", color: "#e4e4e7",
        minHeight: "100vh", display: "flex",
        alignItems: "center", justifyContent: "center",
        flexDirection: "column", gap: "16px"
      }}>
        <div className="loading-spinner" />
        <p style={{ fontSize: "14px", color: "#71717a" }}>
          Starting VoiceForge...
        </p>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <TooltipProvider>
        <div className="min-h-screen bg-background text-foreground flex flex-col">
          <header className="border-b border-border px-6 py-3 flex items-center justify-between bg-card">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
                  <span className="text-lg">🎙</span>
                </div>
                <h1 className="text-lg font-bold">VoiceForge</h1>
              </div>
              <span className="text-xs text-muted-foreground">AI Speech-to-Text</span>
            </div>
            <div className="flex items-center gap-3">
              {installPrompt && (
                <Button variant="outline" size="sm" onClick={handleInstall} className="h-7 text-xs">
                  <Download className="h-3.5 w-3.5 mr-1" /> Install App
                </Button>
              )}
              <div className="flex items-center gap-1.5">
                <div
                  className={`w-2 h-2 rounded-full ${
                    backendStatus === "online"
                      ? "bg-green-500"
                      : backendStatus === "offline"
                      ? "bg-red-500"
                      : "bg-yellow-500 animate-pulse"
                  }`}
                />
                <span className="text-xs text-muted-foreground">
                  {backendStatus === "online"
                    ? "Backend Online"
                    : backendStatus === "offline"
                    ? "Backend Offline"
                    : "Checking..."}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground border border-border rounded px-2 py-0.5 bg-secondary" title="Toggle Recording">
                  {hotkeys.toggleRecording}
                </span>
                <span className="text-xs text-muted-foreground border border-border rounded px-2 py-0.5 bg-secondary" title="Reprocess">
                  {hotkeys.reprocess}
                </span>
                <span className="text-xs text-muted-foreground border border-border rounded px-2 py-0.5 bg-secondary" title="Cycle Mode">
                  {hotkeys.cycleMode}
                </span>
                <span className="text-xs text-muted-foreground border border-border rounded px-2 py-0.5 bg-secondary" title="Toggle Dual STT">
                  {hotkeys.toggleDualSTT}
                </span>
              </div>
            </div>
          </header>

          <main className="flex-1 flex items-center justify-center p-6">
            <div className="w-full max-w-2xl">
              <FloatingWidget onOpenSettings={() => setSettingsOpen(true)} />

              <div className="mt-6 text-center space-y-2">
                <p className="text-sm text-muted-foreground">
                  Press <kbd className="px-1.5 py-0.5 bg-secondary text-secondary-foreground rounded text-xs font-mono">{hotkeys.toggleRecording}</kbd> to start/stop recording
                </p>
                <p className="text-xs text-muted-foreground">
                  <kbd className="px-1 py-0.5 bg-secondary text-secondary-foreground rounded text-xs font-mono">{hotkeys.cycleMode}</kbd> cycle mode
                  {" · "}
                  <kbd className="px-1 py-0.5 bg-secondary text-secondary-foreground rounded text-xs font-mono">{hotkeys.reprocess}</kbd> reprocess
                  {" · "}
                  <kbd className="px-1 py-0.5 bg-secondary text-secondary-foreground rounded text-xs font-mono">{hotkeys.toggleDualSTT}</kbd> dual STT
                  {" · "}
                  <kbd className="px-1 py-0.5 bg-secondary text-secondary-foreground rounded text-xs font-mono">Esc</kbd> cancel
                </p>
              </div>
            </div>
          </main>

          <SettingsWindow open={settingsOpen} onOpenChange={setSettingsOpen} />
          <Toaster
            theme="dark"
            position="bottom-right"
            toastOptions={{
              style: {
                background: "#18181b",
                border: "1px solid #3f3f46",
                color: "#e4e4e7",
              },
            }}
          />
        </div>
      </TooltipProvider>
    </ErrorBoundary>
  );
}

export default App;
