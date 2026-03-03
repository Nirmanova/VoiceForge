import { useState } from "react";
import { Search, Trash2, Copy, ChevronDown, ChevronUp, Trash } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useHistoryStore } from "@/stores/history-store";
import { useSettingsStore } from "@/stores/settings-store";
import { toast } from "sonner";

export function HistoryTab() {
  const { entries, deleteEntry, clearHistory } = useHistoryStore();
  const { historyLimit, setHistoryLimit, saveAudioInHistory, setSaveAudioInHistory } = useSettingsStore();
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const filtered = entries.filter((entry) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      entry.rawTranscript.toLowerCase().includes(q) ||
      entry.processedText.toLowerCase().includes(q) ||
      entry.mode.toLowerCase().includes(q)
    );
  });

  const toggleExpand = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const copyText = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("Copied to clipboard");
  };

  const formatDuration = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  };

  const formatTime = (timestamp: string) => {
    return new Date(timestamp).toLocaleString();
  };

  const estimatedSize = (() => {
    const textSize = entries.reduce((sum, e) => sum + e.rawTranscript.length + e.processedText.length, 0);
    const kb = textSize / 1024;
    return kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb.toFixed(1)} KB`;
  })();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-medium">History</h3>
          <p className="text-sm text-muted-foreground">Past transcription sessions.</p>
        </div>
        {entries.length > 0 && (
          <Button
            variant="destructive"
            size="sm"
            onClick={() => { clearHistory(); toast.success("History cleared"); }}
          >
            <Trash className="h-4 w-4 mr-1" /> Clear All
          </Button>
        )}
      </div>

      <div className="space-y-4 p-4 rounded-lg border bg-muted/30">
        <div className="flex items-center justify-between">
          <div>
            <Label className="text-sm font-medium">Keep recordings in history</Label>
            <p className="text-xs text-muted-foreground mt-0.5">
              Currently: {entries.length} entries (~{estimatedSize})
            </p>
          </div>
          <select
            value={String(historyLimit)}
            onChange={(e) => setHistoryLimit(Number(e.target.value))}
            className="bg-secondary text-foreground border border-border rounded-md px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
          >
            <option value="0">Don't keep history</option>
            <option value="10">Last 10</option>
            <option value="25">Last 25</option>
            <option value="50">Last 50</option>
            <option value="100">Last 100</option>
            <option value="-1">Unlimited</option>
          </select>
        </div>

        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium">Save audio files in history</p>
            <p className="text-xs text-muted-foreground">Stores audio with transcriptions. Uses more storage.</p>
          </div>
          <Switch
            checked={saveAudioInHistory}
            onCheckedChange={setSaveAudioInHistory}
          />
        </div>
      </div>

      {historyLimit === 0 ? (
        <div className="text-center py-8 text-muted-foreground text-sm">
          History is disabled. Change "Keep recordings in history" above to enable it.
        </div>
      ) : (
        <>
          {entries.length > 0 && (
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search transcriptions..."
                className="pl-9"
              />
            </div>
          )}

          <ScrollArea className="h-[300px]">
            {filtered.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground text-sm">
                {entries.length === 0 ? "No transcription history yet." : "No results match your search."}
              </div>
            ) : (
              <div className="space-y-2">
                {filtered.map((entry) => (
                  <div key={entry.id} className="rounded-lg border overflow-hidden">
                    <button
                      type="button"
                      className="w-full flex items-center justify-between p-3 hover:bg-accent/50 transition-colors text-left"
                      onClick={() => toggleExpand(entry.id)}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">
                            {entry.processedText.slice(0, 80) || entry.rawTranscript.slice(0, 80)}
                            {(entry.processedText.length > 80 || entry.rawTranscript.length > 80) && "..."}
                          </p>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-xs text-muted-foreground">{formatTime(entry.timestamp)}</span>
                            <span className="text-xs text-muted-foreground">• {formatDuration(entry.duration)}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 ml-2">
                        <Badge variant="secondary" className="text-xs">{entry.sttProvider}</Badge>
                        <Badge variant="outline" className="text-xs">{entry.llmProvider}</Badge>
                        {expanded[entry.id] ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </div>
                    </button>

                    {expanded[entry.id] && (
                      <div className="px-3 pb-3 space-y-3">
                        <Separator />
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-muted-foreground">Raw Transcript</span>
                            <Button variant="ghost" size="sm" className="h-6 px-2" onClick={() => copyText(entry.rawTranscript)}>
                              <Copy className="h-3 w-3 mr-1" /> Copy
                            </Button>
                          </div>
                          <p className="text-sm bg-muted/50 rounded p-2 whitespace-pre-wrap">{entry.rawTranscript}</p>
                        </div>
                        {entry.processedText && entry.processedText !== entry.rawTranscript && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-medium text-muted-foreground">Processed Text</span>
                              <Button variant="ghost" size="sm" className="h-6 px-2" onClick={() => copyText(entry.processedText)}>
                                <Copy className="h-3 w-3 mr-1" /> Copy
                              </Button>
                            </div>
                            <p className="text-sm bg-muted/50 rounded p-2 whitespace-pre-wrap">{entry.processedText}</p>
                          </div>
                        )}
                        {entry.dualSTT && (
                          <details className="mt-2">
                            <summary className="text-xs text-muted-foreground cursor-pointer hover:text-foreground">
                              🔀 Dual STT transcripts
                            </summary>
                            <div className="mt-1 space-y-2">
                              <div>
                                <span className="text-[10px] font-medium text-blue-400">{entry.dualSTT.primaryProvider}:</span>
                                <p className="text-xs bg-muted/30 rounded p-1.5 whitespace-pre-wrap mt-0.5">{entry.dualSTT.primaryTranscript}</p>
                              </div>
                              <div>
                                <span className="text-[10px] font-medium text-purple-400">{entry.dualSTT.secondaryProvider}:</span>
                                <p className="text-xs bg-muted/30 rounded p-1.5 whitespace-pre-wrap mt-0.5">{entry.dualSTT.secondaryTranscript}</p>
                              </div>
                            </div>
                          </details>
                        )}
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span>Mode: {entry.mode} | STT: {entry.sttProvider}/{entry.sttModel} | LLM: {entry.llmProvider}/{entry.llmModel}</span>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-destructive hover:text-destructive"
                            onClick={() => { deleteEntry(entry.id); toast.success("Entry deleted"); }}
                          >
                            <Trash2 className="h-3 w-3 mr-1" /> Delete
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
        </>
      )}
    </div>
  );
}
