import { useSettingsStore } from "@/stores/settings-store";
import { useRecordingStore } from "@/stores/recording-store";
import { STT_PROVIDERS, LLM_PROVIDERS } from "@/lib/constants";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

function SelectDropdown({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  label: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="bg-secondary text-foreground border border-border rounded-md px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer min-w-[90px]"
      title={label}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

interface ProviderBarProps {
  onReprocess: () => void;
}

export function ProviderBar({ onReprocess }: ProviderBarProps) {
  const {
    sttProvider, sttModel, sttLanguage,
    llmProvider, llmModel, selectedModeId, modes,
    dualSTTEnabled, secondarySTTProvider, secondarySTTModel, secondarySTTLanguage,
    setSTTProvider, setSTTModel, setSTTLanguage,
    setLLMProvider, setLLMModel, setSelectedMode,
    setDualSTTEnabled, setSecondarySTTProvider, setSecondarySTTModel, setSecondarySTTLanguage,
  } = useSettingsStore();

  const recordingState = useRecordingStore((s) => s.state);
  const hasTranscript = useRecordingStore((s) => s.rawTranscript.length > 0);

  const currentSTT = STT_PROVIDERS.find((p) => p.id === sttProvider) || STT_PROVIDERS[0];
  const currentLLM = LLM_PROVIDERS.find((p) => p.id === llmProvider) || LLM_PROVIDERS[0];
  const currentSecondarySTT = STT_PROVIDERS.find((p) => p.id === secondarySTTProvider) || STT_PROVIDERS[0];

  const isProcessing = recordingState === "recording" || recordingState === "transcribing" || recordingState === "processing";

  const handleSecondaryProviderChange = (provider: string) => {
    setSecondarySTTProvider(provider);
    const newProvider = STT_PROVIDERS.find((p) => p.id === provider);
    if (newProvider && newProvider.models.length > 0) {
      setSecondarySTTModel(newProvider.models[0].id);
    }
    if (newProvider && newProvider.languages.length > 0) {
      setSecondarySTTLanguage(newProvider.languages[0].code);
    }
  };

  const handleSTTProviderChange = (provider: string) => {
    setSTTProvider(provider);
    const newProvider = STT_PROVIDERS.find((p) => p.id === provider);
    if (newProvider && newProvider.models.length > 0) {
      setSTTModel(newProvider.models[0].id);
    }
    if (newProvider && newProvider.languages.length > 0) {
      setSTTLanguage(newProvider.languages[0].code);
    }
    if (secondarySTTProvider === provider) {
      const alternatives = STT_PROVIDERS.filter((p) => p.id !== provider);
      if (alternatives.length > 0) {
        handleSecondaryProviderChange(alternatives[0].id);
      }
    }
  };

  const handleLLMProviderChange = (provider: string) => {
    setLLMProvider(provider);
    const newProvider = LLM_PROVIDERS.find((p) => p.id === provider);
    if (newProvider && newProvider.models.length > 0) {
      setLLMModel(newProvider.models[0].id);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-muted-foreground font-medium w-8">STT</span>
        <SelectDropdown
          value={sttProvider}
          onChange={handleSTTProviderChange}
          options={STT_PROVIDERS.map((p) => ({ value: p.id, label: p.name }))}
          label="STT Provider"
        />
        <SelectDropdown
          value={sttModel}
          onChange={setSTTModel}
          options={currentSTT.models.map((m) => ({ value: m.id, label: m.name }))}
          label="STT Model"
        />
        <SelectDropdown
          value={sttLanguage}
          onChange={setSTTLanguage}
          options={currentSTT.languages.map((l) => ({ value: l.code, label: l.name }))}
          label="Language"
        />
        {currentSTT.note && (
          <span className="text-[10px] text-muted-foreground/70 italic max-w-[200px] truncate">
            {currentSTT.note}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-muted-foreground font-medium w-8">🔀</span>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <Switch
            checked={dualSTTEnabled}
            onCheckedChange={setDualSTTEnabled}
            className="scale-75"
            disabled={isProcessing}
          />
          <span className="text-xs text-muted-foreground">Dual STT</span>
        </label>

        {dualSTTEnabled && (
          <>
            <SelectDropdown
              value={secondarySTTProvider}
              onChange={handleSecondaryProviderChange}
              options={STT_PROVIDERS
                .filter((p) => p.id !== sttProvider)
                .map((p) => ({ value: p.id, label: p.name }))}
              label="Secondary STT"
            />
            <SelectDropdown
              value={secondarySTTModel}
              onChange={setSecondarySTTModel}
              options={currentSecondarySTT.models.map((m) => ({ value: m.id, label: m.name }))}
              label="Secondary Model"
            />
            <SelectDropdown
              value={secondarySTTLanguage}
              onChange={setSecondarySTTLanguage}
              options={currentSecondarySTT.languages.map((l) => ({ value: l.code, label: l.name }))}
              label="Secondary Language"
            />
          </>
        )}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-muted-foreground font-medium w-8">LLM</span>
        <SelectDropdown
          value={llmProvider}
          onChange={handleLLMProviderChange}
          options={LLM_PROVIDERS.map((p) => ({ value: p.id, label: p.name }))}
          label="LLM Provider"
        />
        <SelectDropdown
          value={llmModel}
          onChange={setLLMModel}
          options={currentLLM.models.map((m) => ({ value: m.id, label: m.name }))}
          label="LLM Model"
        />
        <SelectDropdown
          value={selectedModeId}
          onChange={setSelectedMode}
          options={modes.map((m) => ({ value: m.id, label: `${m.icon} ${m.name}` }))}
          label="Mode"
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={onReprocess}
              disabled={!hasTranscript || isProcessing}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Re-run with current settings</TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
}
