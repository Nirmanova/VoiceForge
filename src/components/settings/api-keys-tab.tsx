import { useState } from "react";
import { Eye, EyeOff, CheckCircle, XCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSettingsStore } from "@/stores/settings-store";
import { testApiKey } from "@/lib/api-client";
import { toast } from "sonner";

type ApiKeyName = "sarvam" | "elevenlabs" | "openai" | "gemini" | "groq" | "anthropic";

const PROVIDERS: { key: ApiKeyName; name: string; type: "stt" | "llm" }[] = [
  { key: "sarvam", name: "Sarvam", type: "stt" },
  { key: "elevenlabs", name: "ElevenLabs", type: "stt" },
  { key: "openai", name: "OpenAI", type: "stt" },
  { key: "gemini", name: "Gemini", type: "stt" },
  { key: "groq", name: "Groq", type: "llm" },
  { key: "anthropic", name: "Anthropic", type: "llm" },
];

export function ApiKeysTab() {
  const { apiKeys, setApiKey } = useSettingsStore();
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const [testing, setTesting] = useState<Record<string, boolean>>({});
  const [status, setStatus] = useState<Record<string, "valid" | "invalid" | null>>({});

  const toggleVisibility = (key: string) => {
    setVisible((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleTest = async (provider: ApiKeyName, type: "stt" | "llm") => {
    const key = apiKeys[provider];
    if (!key) {
      toast.error("Please enter an API key first");
      return;
    }
    setTesting((prev) => ({ ...prev, [provider]: true }));
    setStatus((prev) => ({ ...prev, [provider]: null as "valid" | "invalid" | null }));
    try {
      const result = await testApiKey(provider, key, type);
      setStatus((prev) => ({ ...prev, [provider]: (result.success ? "valid" : "invalid") as "valid" | "invalid" }));
      if (result.success) {
        toast.success(`${provider} key is valid`);
      } else {
        toast.error(result.message || "Invalid API key");
      }
    } catch {
      setStatus((prev) => ({ ...prev, [provider]: "invalid" as const }));
      toast.error("Failed to test API key");
    } finally {
      setTesting((prev) => ({ ...prev, [provider]: false }));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">API Keys</h3>
        <p className="text-sm text-muted-foreground">Configure API keys for speech-to-text and language model providers.</p>
      </div>
      <div className="space-y-4">
        {PROVIDERS.map(({ key, name, type }) => (
          <div key={key} className="space-y-2">
            <Label htmlFor={key}>{name}</Label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Input
                  id={key}
                  type={visible[key] ? "text" : "password"}
                  value={apiKeys[key]}
                  onChange={(e) => setApiKey(key, e.target.value)}
                  placeholder={`Enter ${name} API key`}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => toggleVisibility(key)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {visible[key] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleTest(key, type)}
                disabled={testing[key] || !apiKeys[key]}
              >
                {testing[key] ? <Loader2 className="h-4 w-4 animate-spin" /> : "Test"}
              </Button>
              {status[key] === "valid" && <CheckCircle className="h-5 w-5 text-green-500" />}
              {status[key] === "invalid" && <XCircle className="h-5 w-5 text-red-500" />}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
