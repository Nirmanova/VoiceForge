import { useState } from "react";
import { Plus, Pencil, Trash2, RotateCcw, Copy, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useSettingsStore } from "@/stores/settings-store";
import { processWithLLM } from "@/lib/api-client";
import { LLM_PROVIDERS } from "@/lib/constants";
import { toast } from "sonner";
import type { Mode } from "@/types";

const PROMPT_TEST_SAMPLE = "This is a sample transcript with some um filler words and missing punctuation can you clean it up";

export function ModesTab() {
  const { modes, addMode, updateMode, deleteMode, resetMode, llmProvider, llmModel, apiKeys, dictionary, advancedSettings } = useSettingsStore();
  const [editing, setEditing] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formName, setFormName] = useState("");
  const [formIcon, setFormIcon] = useState("📝");
  const [formPrompt, setFormPrompt] = useState("");
  const [testLoading, setTestLoading] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  const startCreate = () => {
    setCreating(true);
    setEditing(null);
    setConfirmDeleteId(null);
    setFormName("");
    setFormIcon("📝");
    setFormPrompt("");
  };

  const startEdit = (mode: Mode) => {
    setEditing(mode.id);
    setCreating(false);
    setConfirmDeleteId(null);
    setFormName(mode.name);
    setFormIcon(mode.icon);
    setFormPrompt(mode.systemPrompt);
  };

  const handleDuplicate = (mode: Mode) => {
    const newMode: Mode = {
      id: `${mode.id}-copy-${Date.now()}`,
      name: `${mode.name} (Copy)`,
      icon: mode.icon,
      systemPrompt: mode.systemPrompt,
      isBuiltIn: false,
    };
    addMode(newMode);
    toast.success("Mode duplicated");
  };

  const handleDelete = (mode: Mode) => {
    if (mode.isBuiltIn && confirmDeleteId !== mode.id) {
      setConfirmDeleteId(mode.id);
      return;
    }
    deleteMode(mode.id);
    setConfirmDeleteId(null);
    toast.success("Mode deleted");
  };

  const handleSave = () => {
    if (!formName.trim()) {
      toast.error("Mode name is required");
      return;
    }
    if (editing) {
      updateMode(editing, { name: formName, icon: formIcon, systemPrompt: formPrompt });
      toast.success("Mode updated");
      setEditing(null);
    } else if (creating) {
      const newMode: Mode = {
        id: `custom-${Date.now()}`,
        name: formName,
        icon: formIcon,
        systemPrompt: formPrompt,
        isBuiltIn: false,
      };
      addMode(newMode);
      toast.success("Mode created");
      setCreating(false);
    }
  };

  const handleCancel = () => {
    setEditing(null);
    setCreating(false);
    setTestResult(null);
  };

  const handleTestPrompt = async () => {
    if (!formPrompt.trim()) {
      toast.error("Enter a system prompt first");
      return;
    }
    const provider = LLM_PROVIDERS.find((p) => p.id === llmProvider);
    const apiKey = provider ? apiKeys[provider.apiKeyName as keyof typeof apiKeys] || "" : "";
    if (!apiKey) {
      toast.error(`Set API key for ${provider?.name || llmProvider} in API Keys tab`);
      return;
    }
    setTestLoading(true);
    setTestResult(null);
    try {
      const llmTimeout = advancedSettings.llmTimeout ?? advancedSettings.requestTimeout ?? 30;
      const result = await processWithLLM(
        PROMPT_TEST_SAMPLE,
        llmProvider,
        llmModel,
        formPrompt,
        apiKey,
        dictionary,
        llmTimeout,
      );
      setTestResult(result.processed_text);
      toast.success("Prompt test complete");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Test failed");
      setTestResult(null);
    } finally {
      setTestLoading(false);
    }
  };

  const showForm = editing !== null || creating;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-medium">Modes</h3>
          <p className="text-sm text-muted-foreground">Manage text processing modes and system prompts.</p>
        </div>
        {!showForm && (
          <Button size="sm" onClick={startCreate}>
            <Plus className="h-4 w-4 mr-1" /> New Mode
          </Button>
        )}
      </div>

      {showForm ? (
        <div className="space-y-4 border rounded-lg p-4">
          <h4 className="font-medium">{editing ? "Edit Mode" : "Create Mode"}</h4>
          <div className="grid grid-cols-[80px_1fr] gap-4">
            <div className="space-y-2">
              <Label>Icon</Label>
              <Input
                value={formIcon}
                onChange={(e) => setFormIcon(e.target.value)}
                className="text-center text-lg"
                maxLength={2}
              />
            </div>
            <div className="space-y-2">
              <Label>Name</Label>
              <Input
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Mode name"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>System Prompt</Label>
            <Textarea
              value={formPrompt}
              onChange={(e) => setFormPrompt(e.target.value)}
              placeholder="Enter system prompt for this mode..."
              rows={6}
            />
            {formPrompt.trim() && (
              <div className="space-y-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleTestPrompt}
                  disabled={testLoading}
                >
                  {testLoading ? "Testing…" : <><Play className="h-3 w-3 mr-1" /> Test prompt</>}
                </Button>
                {testResult !== null && (
                  <div className="rounded border bg-muted/30 p-3 text-sm">
                    <p className="text-xs font-medium text-muted-foreground mb-1">Sample output</p>
                    <p className="whitespace-pre-wrap">{testResult}</p>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="flex gap-2 justify-end">
            <Button variant="outline" size="sm" onClick={handleCancel}>Cancel</Button>
            <Button size="sm" onClick={handleSave}>Save</Button>
          </div>
        </div>
      ) : (
        <ScrollArea className="h-[400px]">
          <div className="space-y-2">
            {modes.map((mode) => (
              <div key={mode.id} className="flex items-center justify-between p-3 rounded-lg border hover:bg-accent/50 transition-colors">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="text-xl flex-shrink-0">{mode.icon}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-sm">{mode.name}</p>
                      {mode.isBuiltIn && (
                        <span className="text-[10px] text-muted-foreground border border-border rounded px-1">built-in</span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate max-w-[280px]">
                      {mode.systemPrompt || "No processing"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleDuplicate(mode)} title="Duplicate">
                    <Copy className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => startEdit(mode)} title="Edit">
                    <Pencil className="h-4 w-4" />
                  </Button>
                  {mode.isBuiltIn && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => { resetMode(mode.id); toast.success("Mode reset to default"); setConfirmDeleteId(null); }}
                      title="Reset to default"
                    >
                      <RotateCcw className="h-4 w-4" />
                    </Button>
                  )}
                  {confirmDeleteId === mode.id ? (
                    <div className="flex items-center gap-1">
                      <Button
                        variant="destructive"
                        size="sm"
                        className="h-7 text-xs px-2"
                        onClick={() => handleDelete(mode)}
                      >
                        Confirm
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs px-2"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive hover:text-destructive"
                      onClick={() => handleDelete(mode)}
                      title="Delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}
