import { useCallback, useEffect, useRef } from "react";
import { useRecordingStore } from "@/stores/recording-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useHistoryStore } from "@/stores/history-store";
import { ProviderBar } from "@/components/provider-bar";
import { Waveform } from "@/components/waveform";
import { StatusIndicator } from "@/components/status-indicator";
import { PipelineIndicator } from "@/components/pipeline-indicator";
import { transcribe, processWithLLM, processWithLLMStream, transcribeDual, analyzeContext } from "@/lib/api-client";
import { buildDualSTTSystemPrompt, buildDualSTTUserMessage } from "@/lib/dual-stt-prompt";
import { textSimilarity } from "@/lib/text-similarity";
import { buildContextPrefix } from "@/lib/context-prompt";
import { STT_PROVIDERS, LLM_PROVIDERS } from "@/lib/constants";
import { matchesHotkey } from "@/lib/hotkey";
import { audioRefs } from "@/lib/audio-refs";
import { isElectron, electronAPI } from "@/lib/electron";
import { Mic, Square, Settings, Copy, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { useState } from "react";

let _recordingMutex = false;
let _stopProcessingMutex = false;

/**
 * Retrieve captured context (app name, window title, optional OCR text)
 * and return a prompt prefix string.  Returns "" if context is disabled
 * or unavailable.
 */
async function getContextPrefixIfEnabled(): Promise<string> {
  try {
    const s = useSettingsStore.getState();
    if (!s.advancedSettings.enableContext) return "";
    if (!isElectron()) return "";

    const ctx = await electronAPI()?.getLastContext?.();
    if (!ctx?.app) return "";

    let screenText: string | null = null;

    if (
      ctx.screen?.imageBase64 &&
      s.advancedSettings.contextLevel !== "app-only"
    ) {
      try {
        const ocr = await analyzeContext(
          ctx.app.appName,
          ctx.app.windowTitle,
          ctx.app.isBrowser,
          ctx.screen.imageBase64,
        );
        if (ocr.screen_text) screenText = ocr.screen_text;
      } catch {
        /* OCR failure is non-fatal */
      }
    }

    return buildContextPrefix(ctx, screenText);
  } catch {
    return "";
  }
}

interface FloatingWidgetProps {
  onOpenSettings: () => void;
}

export function FloatingWidget({ onOpenSettings }: FloatingWidgetProps) {
  const recStore = useRecordingStore();
  const recordingState = useRecordingStore((s) => s.state);
  const settings = useSettingsStore();
  const addHistory = useHistoryStore((s) => s.addEntry);
  const chunksRef = useRef<Blob[]>([]);
  const totalChunkSizeRef = useRef<number>(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const MAX_MEMORY_SIZE = 50 * 1024 * 1024; // 50MB
  const MAX_UPLOAD_SIZE = 100 * 1024 * 1024; // 100MB
  const recordingStartFocusRef = useRef<number>(0);
  const shouldAutoPasteRef = useRef<boolean>(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isElectron()) {
      electronAPI()?.setRecordingState?.(recordingState === "recording");
    }
  }, [recordingState]);

  useEffect(() => {
    if (isElectron()) {
      const { enableContext, contextLevel } = useSettingsStore.getState().advancedSettings;
      electronAPI()?.updateContextSettings?.({ enabled: enableContext, level: contextLevel });
    }
  }, [settings.advancedSettings.enableContext, settings.advancedSettings.contextLevel]);

  const startRecording = useCallback(async (fromHotkeyExternal?: boolean) => {
    if (_recordingMutex) return;
    _recordingMutex = true;
    if (!fromHotkeyExternal) shouldAutoPasteRef.current = false;
    const audioSettings = useSettingsStore.getState().audioSettings;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: audioSettings.deviceId !== "default"
            ? { exact: audioSettings.deviceId }
            : undefined,
          noiseSuppression: audioSettings.noiseCancellation,
          echoCancellation: true,
        },
      });

      const audioContext = new AudioContext();
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : "audio/webm",
      });

      chunksRef.current = [];
      totalChunkSizeRef.current = 0;

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunksRef.current.push(e.data);
          totalChunkSizeRef.current += e.data.size;
          if (totalChunkSizeRef.current > MAX_MEMORY_SIZE) {
            toast.warning("Recording is very large. Consider stopping soon.", { id: "large-recording", duration: 5000 });
          }
        }
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        recStore.setAudioBlob(blob);
        stream.getTracks().forEach((t) => t.stop());
      };

      mediaRecorder.start(250);
      audioRefs.mediaRecorder = mediaRecorder;
      audioRefs.audioContext = audioContext;
      audioRefs.analyserNode = analyser;
      audioRefs.stream = stream;
      recStore.setStartTime(Date.now());
      recordingStartFocusRef.current = Date.now();
      recStore.setState("recording");
      _recordingMutex = false;

      const maxDuration = audioSettings.maxRecordingDuration;
      timerRef.current = setInterval(() => {
        const start = useRecordingStore.getState().startTime;
        if (start) {
          const elapsed = (Date.now() - start) / 1000;
          recStore.setDuration(elapsed);
          if (elapsed >= maxDuration) {
            stopRecording();
          }
        }
      }, 100);
    } catch (err: any) {
      _recordingMutex = false;
      toast.error("Microphone access denied. Please allow microphone access.");
      recStore.setError(err.message || "Failed to start recording");
    }
  }, []);

  const stopRecording = useCallback(async () => {
    if (_stopProcessingMutex) return;
    _stopProcessingMutex = true;

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    // Wait for MediaRecorder.onstop to fire and produce the blob (race-safe)
    const blobReady = new Promise<Blob | null>((resolve) => {
      if (audioRefs.mediaRecorder) {
        audioRefs.mediaRecorder.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: "audio/webm" });
          recStore.setAudioBlob(blob);
          if (audioRefs.stream) audioRefs.stream.getTracks().forEach((t) => t.stop());
          resolve(blob);
        };
      } else {
        resolve(null);
      }
    });

    if (audioRefs.mediaRecorder && audioRefs.mediaRecorder.state !== "inactive") {
      audioRefs.mediaRecorder.stop();
    }

    if (audioRefs.audioContext) {
      audioRefs.audioContext.close();
    }

    audioRefs.analyserNode = null;
    _recordingMutex = false;

    let audioBlob: Blob | null = null;
    try {
      audioBlob = await Promise.race([
        blobReady,
        new Promise<null>((_, reject) =>
          setTimeout(() => reject(new Error("MediaRecorder timeout")), 5000)
        ),
      ]);
    } catch {
      audioBlob = useRecordingStore.getState().audioBlob;
    }

    if (!audioBlob || audioBlob.size === 0) {
      recStore.setState("idle");
      if (isElectron()) electronAPI()?.hidePill?.();
      _stopProcessingMutex = false;
      return;
    }

    if (audioBlob.size > MAX_UPLOAD_SIZE) {
      recStore.setError(
        `Recording too large (${(audioBlob.size / 1024 / 1024).toFixed(1)}MB). Maximum is 100MB.`
      );
      recStore.setState("error");
      toast.error("Recording too large to process. Please record a shorter clip.");
      _stopProcessingMutex = false;
      return;
    }

    // Always read settings fresh from the store so stale IPC callbacks
    // still pick up the user's current mode, provider, and API keys.
    const s = useSettingsStore.getState();

    try {
      if (isElectron()) electronAPI()?.updatePillState?.({ state: "processing", step: "Transcribing..." });
      // ==================== DUAL STT PATH ====================
      if (s.dualSTTEnabled) {
        if (isElectron()) electronAPI()?.updatePillState?.({ state: "processing", step: "Transcribing..." });
        recStore.setState("transcribing");

        const primarySTT = STT_PROVIDERS.find((p) => p.id === s.sttProvider);
        const primaryApiKeyName = primarySTT?.apiKeyName as keyof typeof s.apiKeys;
        const primaryApiKey = s.apiKeys[primaryApiKeyName] || "";

        const secondarySTT = STT_PROVIDERS.find((p) => p.id === s.secondarySTTProvider);
        const secondaryApiKeyName = secondarySTT?.apiKeyName as keyof typeof s.apiKeys;
        const secondaryApiKey = s.apiKeys[secondaryApiKeyName] || "";

        if (!primaryApiKey) {
          throw new Error(`No API key for ${primarySTT?.name}. Go to Settings > API Keys.`);
        }
        if (!secondaryApiKey) {
          throw new Error(`No API key for ${secondarySTT?.name}. Go to Settings > API Keys.`);
        }

        const sttTimeout = s.advancedSettings.sttTimeout ?? s.advancedSettings.requestTimeout;
        const llmTimeout = s.advancedSettings.llmTimeout ?? s.advancedSettings.requestTimeout;

        const llmProvider = LLM_PROVIDERS.find((p) => p.id === s.llmProvider);
        const llmApiKeyForMerge = llmProvider ? (s.apiKeys[llmProvider.apiKeyName as keyof typeof s.apiKeys] || "") : "";
        const dualResult = await transcribeDual(
          audioBlob,
          s.sttProvider,
          s.sttModel,
          s.sttLanguage,
          primaryApiKey,
          s.secondarySTTProvider,
          s.secondarySTTModel,
          s.secondarySTTLanguage,
          secondaryApiKey,
          s.dictionary,
          sttTimeout,
          s.audioSettings.enhanceAudioQuality,
          s.advancedSettings.smartPostProcessing,
          s.selectedModeId,
          s.audioSettings.silenceRemovalSensitivity,
          s.llmProvider,
          s.llmModel,
          llmApiKeyForMerge,
          llmTimeout,
        );

        if (dualResult.audio_stats) {
          recStore.setAudioStats(dualResult.audio_stats);
        }
        if (dualResult.speakers?.length) {
          recStore.setSpeakers(dualResult.speakers);
        }

        const primaryTranscript = dualResult.primary_transcript || "";
        const secondaryTranscript = dualResult.secondary_transcript || "";

        recStore.setPrimaryTranscript(primaryTranscript);
        recStore.setSecondaryTranscript(secondaryTranscript);

        if (dualResult.primary_error && dualResult.secondary_error) {
          throw new Error(`Both STT providers failed.\n${primarySTT?.name}: ${dualResult.primary_error}\n${secondarySTT?.name}: ${dualResult.secondary_error}`);
        }

        if (dualResult.primary_error || !primaryTranscript) {
          toast.warning(`${primarySTT?.name} failed. Using ${secondarySTT?.name} only.`);
          const fallbackTranscript = secondaryTranscript;
          recStore.setRawTranscript(fallbackTranscript);
          recStore.setLastSTT(s.sttProvider, s.sttModel, s.sttLanguage);

          const selectedMode = s.modes.find((m) => m.id === s.selectedModeId);
          if (!selectedMode || selectedMode.id === "raw" || !selectedMode.systemPrompt) {
            recStore.setProcessedText(fallbackTranscript);
            recStore.setState("done");
            addHistoryEntry(fallbackTranscript, fallbackTranscript);
            await handleAutoCopy(fallbackTranscript);
            toast.success("Transcription complete (single provider)");
            return;
          }

          if (isElectron()) electronAPI()?.updatePillState?.({ state: "processing", step: "Optimising..." });
          recStore.setState("processing");
          const fb1Ctx = await getContextPrefixIfEnabled();
          const llmProvider = LLM_PROVIDERS.find((p) => p.id === s.llmProvider);
          const llmApiKeyName = llmProvider?.apiKeyName as keyof typeof s.apiKeys;
          const llmApiKey = s.apiKeys[llmApiKeyName] || "";
          if (!llmApiKey) throw new Error(`No API key for ${llmProvider?.name}.`);

          const llmResult = await processWithLLM(fallbackTranscript, s.llmProvider, s.llmModel, fb1Ctx + selectedMode.systemPrompt, llmApiKey, s.dictionary, llmTimeout);
          if (llmResult.usage) recStore.setTokenUsage(llmResult.usage);
          recStore.setProcessedText(llmResult.processed_text);
          recStore.setState("done");
          addHistoryEntry(fallbackTranscript, llmResult.processed_text);
          await handleAutoCopy(llmResult.processed_text);
          toast.success("Processing complete (single provider fallback)");
          return;
        }

        if (dualResult.secondary_error || !secondaryTranscript) {
          toast.warning(`${secondarySTT?.name} failed. Using ${primarySTT?.name} only.`);
          const fallbackTranscript = primaryTranscript;
          recStore.setRawTranscript(fallbackTranscript);
          recStore.setLastSTT(s.sttProvider, s.sttModel, s.sttLanguage);

          const selectedMode = s.modes.find((m) => m.id === s.selectedModeId);
          if (!selectedMode || selectedMode.id === "raw" || !selectedMode.systemPrompt) {
            recStore.setProcessedText(fallbackTranscript);
            recStore.setState("done");
            addHistoryEntry(fallbackTranscript, fallbackTranscript);
            await handleAutoCopy(fallbackTranscript);
            toast.success("Transcription complete (single provider)");
            return;
          }

          if (isElectron()) electronAPI()?.updatePillState?.({ state: "processing", step: "Optimising..." });
          recStore.setState("processing");
          const fb2Ctx = await getContextPrefixIfEnabled();
          const llmProvider = LLM_PROVIDERS.find((p) => p.id === s.llmProvider);
          const llmApiKeyName = llmProvider?.apiKeyName as keyof typeof s.apiKeys;
          const llmApiKey = s.apiKeys[llmApiKeyName] || "";
          if (!llmApiKey) throw new Error(`No API key for ${llmProvider?.name}.`);

          const llmResult = await processWithLLM(fallbackTranscript, s.llmProvider, s.llmModel, fb2Ctx + selectedMode.systemPrompt, llmApiKey, s.dictionary, llmTimeout);
          if (llmResult.usage) recStore.setTokenUsage(llmResult.usage);
          recStore.setProcessedText(llmResult.processed_text);
          recStore.setState("done");
          addHistoryEntry(fallbackTranscript, llmResult.processed_text);
          await handleAutoCopy(llmResult.processed_text);
          toast.success("Processing complete (single provider fallback)");
          return;
        }

        // ==================== BOTH SUCCEEDED — MERGE + PROCESS ====================
        recStore.setRawTranscript(primaryTranscript);
        recStore.setLastSTT(s.sttProvider, s.sttModel, s.sttLanguage);

        const selectedMode = s.modes.find((m) => m.id === s.selectedModeId);
        const modePrompt = selectedMode?.systemPrompt || "";

        // Backend consensus merge: use merged_transcript when present (fast_path or backend LLM merge)
        if (dualResult.merged_transcript && dualResult.merge_path) {
          const merged = dualResult.merged_transcript;
          recStore.setRawTranscript(merged);
          if (!selectedMode || selectedMode.id === "raw" || !modePrompt) {
            recStore.setProcessedText(merged);
            recStore.setState("done");
            addHistoryEntry(merged, merged);
            await handleAutoCopy(merged);
            toast.success(dualResult.merge_path === "fast_path" ? "Dual STT complete (fast path)." : "Dual STT complete (LLM merge).");
            return;
          }
          if (isElectron()) electronAPI()?.updatePillState?.({ state: "processing", step: "Optimising..." });
          recStore.setState("processing");
          const mergeCtx = await getContextPrefixIfEnabled();
          const llmProviderForMode = LLM_PROVIDERS.find((p) => p.id === s.llmProvider);
          const llmApiKeyForMode = llmProviderForMode ? (s.apiKeys[llmProviderForMode.apiKeyName as keyof typeof s.apiKeys] || "") : "";
          if (!llmApiKeyForMode) throw new Error(`No API key for ${llmProviderForMode?.name}. Go to Settings > API Keys.`);
          const llmResult = await processWithLLM(merged, s.llmProvider, s.llmModel, mergeCtx + modePrompt, llmApiKeyForMode, s.dictionary, llmTimeout);
          if (llmResult.usage) recStore.setTokenUsage(llmResult.usage);
          recStore.setProcessedText(llmResult.processed_text);
          recStore.setState("done");
          addHistoryEntry(merged, llmResult.processed_text);
          await handleAutoCopy(llmResult.processed_text);
          toast.success("Dual STT processing complete!");
          return;
        }

        // Similarity skip: if transcripts are very similar, skip LLM merge and use primary (with optional mode LLM)
        const similarity = textSimilarity(primaryTranscript, secondaryTranscript);
        if (similarity >= 0.9) {
          if (isElectron()) electronAPI()?.updatePillState?.({ state: "processing", step: "Optimising..." });
          recStore.setState("processing");
          if (!selectedMode || selectedMode.id === "raw" || !modePrompt) {
            recStore.setProcessedText(primaryTranscript);
            recStore.setState("done");
            addHistoryEntry(primaryTranscript, primaryTranscript);
            await handleAutoCopy(primaryTranscript);
            toast.success("Transcripts very similar; using primary.");
            return;
          }
          const llmProvider = LLM_PROVIDERS.find((p) => p.id === s.llmProvider);
          const llmApiKeyName = llmProvider?.apiKeyName as keyof typeof s.apiKeys;
          const llmApiKey = s.apiKeys[llmApiKeyName] || "";
          if (!llmApiKey) {
            throw new Error(`No API key for ${llmProvider?.name}. Go to Settings > API Keys.`);
          }
          const skipCtx = await getContextPrefixIfEnabled();
          const llmResult = await processWithLLM(primaryTranscript, s.llmProvider, s.llmModel, skipCtx + modePrompt, llmApiKey, s.dictionary, llmTimeout);
          if (llmResult.usage) recStore.setTokenUsage(llmResult.usage);
          recStore.setProcessedText(llmResult.processed_text);
          recStore.setState("done");
          addHistoryEntry(primaryTranscript, llmResult.processed_text);
          await handleAutoCopy(llmResult.processed_text);
          toast.success("Transcripts very similar; processed primary with mode.");
          return;
        }

        if (isElectron()) electronAPI()?.updatePillState?.({ state: "processing", step: "Optimising..." });
        recStore.setState("processing");

        const llmProvider = LLM_PROVIDERS.find((p) => p.id === s.llmProvider);
        const llmApiKeyName = llmProvider?.apiKeyName as keyof typeof s.apiKeys;
        const llmApiKey = s.apiKeys[llmApiKeyName] || "";

        if (!llmApiKey) {
          throw new Error(`No API key for ${llmProvider?.name}. Go to Settings > API Keys.`);
        }

        const dualContextPrefix = await getContextPrefixIfEnabled();

        const dualSystemPrompt = dualContextPrefix + buildDualSTTSystemPrompt(
          s.sttProvider,
          s.secondarySTTProvider,
          modePrompt,
          s.dictionary
        );

        const dualUserMessage = buildDualSTTUserMessage(
          primaryTranscript,
          secondaryTranscript
        );

        // Graceful merge on timeout: race with timeout, fallback to primary on timeout
        const mergePromise = processWithLLM(
          dualUserMessage,
          s.llmProvider,
          s.llmModel,
          dualSystemPrompt,
          llmApiKey,
          [],
          llmTimeout
        );
        const timeoutMs = (llmTimeout + 5) * 1000;
        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error("Merge timed out")), timeoutMs);
        });
        let llmResult: Awaited<ReturnType<typeof processWithLLM>> | null = null;
        try {
          llmResult = await Promise.race([mergePromise, timeoutPromise]);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Merge failed";
          if (msg.includes("timed out")) {
            toast.warning("Merge timed out; showing primary transcript.");
            recStore.setProcessedText(primaryTranscript);
            recStore.setState("done");
            addHistoryEntry(primaryTranscript, primaryTranscript);
            await handleAutoCopy(primaryTranscript);
            return;
          }
          throw err;
        }

        if (llmResult!.fallback) {
          toast.warning("LLM merge failed. Showing primary transcript.");
        }
        if (llmResult!.usage) {
          recStore.setTokenUsage(llmResult!.usage);
        }

        recStore.setProcessedText(llmResult!.processed_text);
        recStore.setState("done");
        addHistoryEntry(primaryTranscript, llmResult!.processed_text);
        await handleAutoCopy(llmResult!.processed_text);
        if (!llmResult!.fallback) {
          toast.success("Dual STT processing complete!");
        }
        return;
      }
      // ==================== END DUAL STT PATH ====================

      if (isElectron()) electronAPI()?.updatePillState?.({ state: "processing", step: "Transcribing..." });
      recStore.setState("transcribing");

      const sttProvider = STT_PROVIDERS.find((p) => p.id === s.sttProvider);
      const apiKeyName = sttProvider?.apiKeyName as keyof typeof s.apiKeys;
      const sttApiKey = s.apiKeys[apiKeyName] || "";

      if (!sttApiKey) {
        throw new Error(`No API key set for ${sttProvider?.name || s.sttProvider}. Go to Settings > API Keys.`);
      }

      const sttTimeout = s.advancedSettings.sttTimeout ?? s.advancedSettings.requestTimeout;
      const llmTimeout = s.advancedSettings.llmTimeout ?? s.advancedSettings.requestTimeout;

      const sttResult = await transcribe(
        audioBlob,
        s.sttProvider,
        s.sttModel,
        s.sttLanguage,
        sttApiKey,
        s.dictionary,
        sttTimeout,
        s.audioSettings.enhanceAudioQuality,
        s.advancedSettings.smartPostProcessing,
        s.selectedModeId,
        s.audioSettings.silenceRemovalSensitivity,
      );

      if (sttResult.audio_stats) {
        recStore.setAudioStats(sttResult.audio_stats);
      }

      if (sttResult.chunks_processed && sttResult.chunks_processed > 1) {
        recStore.setChunks(sttResult.chunks_processed, sttResult.chunks_processed);
      }

      const rawTranscript = sttResult.transcript;
      recStore.setRawTranscript(rawTranscript);
      recStore.setLastSTT(s.sttProvider, s.sttModel, s.sttLanguage);

      if (sttResult.speakers) {
        recStore.setSpeakers(sttResult.speakers);
      }

      const selectedMode = s.modes.find((m) => m.id === s.selectedModeId);

      if (!selectedMode || selectedMode.id === "raw" || !selectedMode.systemPrompt) {
        recStore.setProcessedText(rawTranscript);
        recStore.setState("done");
        addHistoryEntry(rawTranscript, rawTranscript);
        await handleAutoCopy(rawTranscript);
        toast.success("Transcription complete!");
        return;
      }

      if (isElectron()) electronAPI()?.updatePillState?.({ state: "processing", step: "Optimising..." });
      recStore.setState("processing");

      const contextPrefix = await getContextPrefixIfEnabled();

      const llmProvider = LLM_PROVIDERS.find((p) => p.id === s.llmProvider);
      const llmApiKeyName = llmProvider?.apiKeyName as keyof typeof s.apiKeys;
      const llmApiKey = s.apiKeys[llmApiKeyName] || "";

      if (!llmApiKey) {
        throw new Error(`No API key set for ${llmProvider?.name || s.llmProvider}. Go to Settings > API Keys.`);
      }

      let llmResult: Awaited<ReturnType<typeof processWithLLM>>;
      if (s.llmProvider === "groq") {
        let accumulated = "";
        llmResult = await processWithLLMStream(
          rawTranscript,
          s.llmProvider,
          s.llmModel,
          contextPrefix + selectedMode.systemPrompt,
          llmApiKey,
          s.dictionary,
          llmTimeout,
          (delta) => {
            accumulated += delta;
            recStore.setProcessedText(accumulated);
          }
        );
      } else {
        llmResult = await processWithLLM(
          rawTranscript,
          s.llmProvider,
          s.llmModel,
          contextPrefix + selectedMode.systemPrompt,
          llmApiKey,
          s.dictionary,
          llmTimeout
        );
      }

      if (llmResult.fallback) {
        toast.warning("Post-processing failed. Showing raw transcript instead.");
      }

      if (llmResult.usage) {
        recStore.setTokenUsage(llmResult.usage);
      }

      const processedText = llmResult.processed_text;
      recStore.setProcessedText(processedText);
      recStore.setState("done");
      addHistoryEntry(rawTranscript, processedText);
      await handleAutoCopy(processedText);
      if (!llmResult.fallback) {
        toast.success("Processing complete!");
      }
    } catch (err: any) {
      recStore.setError(err.message || "Processing failed");
      toast.error(err.message || "Processing failed");
      if (isElectron()) electronAPI()?.updatePillState?.({ state: "error", message: err.message || "Processing failed" });
    } finally {
      _stopProcessingMutex = false;
      _recordingMutex = false;
      if (isElectron()) {
        setTimeout(() => {
          electronAPI()?.hidePill?.();
        }, 1800);
      }
    }
  }, []);

  const handleAutoCopy = async (text: string) => {
    const { autoCopyToClipboard, showCopyNotification } = useSettingsStore.getState();
    console.log("[VoiceForge] handleAutoCopy called", { autoCopyToClipboard, hasText: !!text, length: text?.length, shouldAutoPaste: shouldAutoPasteRef.current });
    if (!text || text.trim() === "") {
      console.warn("[VoiceForge] handleAutoCopy skipped: no text");
      return;
    }
    if (!autoCopyToClipboard) {
      console.log("[VoiceForge] handleAutoCopy skipped: autoCopyToClipboard off");
      return;
    }

    if (isElectron()) {
      const api = electronAPI();
      const autoPasteMode = (await api?.getSetting?.("desktop:autoPaste")) as string | undefined;
      const wantCursorPaste = autoPasteMode !== "clipboard"; // "cursor" or undefined = try paste
      console.log("[VoiceForge] handleAutoCopy Electron path, shouldAutoPasteRef.current =", shouldAutoPasteRef.current, "autoPasteMode =", autoPasteMode);

      // Try renderer clipboard — this WILL fail if the window is not focused (external hotkey path).
      // That's OK: paste:execute in the main process writes to clipboard as its first step.
      try {
        await navigator.clipboard.writeText(text);
        console.log("[VoiceForge] handleAutoCopy clipboard written (renderer)");
      } catch (clipErr) {
        console.warn("[VoiceForge] handleAutoCopy renderer clipboard failed (window not focused, main process will handle it)", clipErr);
      }

      try {
        await api?.updatePillState?.({ state: "done", text: text.slice(0, 40) + (text.length > 40 ? "..." : "") });
      } catch {}

      if (wantCursorPaste && shouldAutoPasteRef.current && api?.pasteAtCursor) {
        console.log("[VoiceForge] handleAutoCopy calling pasteAtCursor (hotkey-from-external path)");
        try {
          const result = await api.pasteAtCursor(text);
          console.log("[VoiceForge] handleAutoCopy pasteAtCursor result", result);
          if (result?.success && showCopyNotification) {
            toast.success("Pasted at cursor.", { duration: 2000 });
          } else if (showCopyNotification) {
            toast.success("Copied to clipboard — press Ctrl+V to paste.", { duration: 3000 });
          }
        } catch (pasteErr) {
          console.error("[VoiceForge] handleAutoCopy pasteAtCursor threw", pasteErr);
          if (showCopyNotification) {
            toast.success("Copied to clipboard — press Ctrl+V to paste.", { duration: 3000 });
          }
        }
      } else {
        console.log("[VoiceForge] handleAutoCopy clipboard-only (autoPaste=clipboard, or in-app, or paste skipped)");
        if (showCopyNotification) {
          toast.success("Copied to clipboard — press Ctrl+V to paste.", { duration: 3000 });
        }
      }
      return;
    }

    try {
      await navigator.clipboard.writeText(text);
      if (showCopyNotification) {
        toast.success("Copied! Switch to your app and press Ctrl+V to paste.", { duration: 3000 });
      }
    } catch (err) {
      console.error("[VoiceForge] handleAutoCopy error", err);
      toast.error("Failed to copy to clipboard.");
    }
  };

  const addHistoryEntry = (raw: string, processed: string) => {
    const { saveAudioInHistory } = useSettingsStore.getState();
    const state = useRecordingStore.getState();
    const settingsState = useSettingsStore.getState();

    const entry: any = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      duration: state.duration,
      sttProvider: settingsState.sttProvider,
      sttModel: settingsState.sttModel,
      llmProvider: settingsState.llmProvider,
      llmModel: settingsState.llmModel,
      mode: settingsState.selectedModeId,
      rawTranscript: raw,
      processedText: processed,
      speakers: state.speakers,
    };

    if (state.tokenUsage) {
      entry.tokenUsage = state.tokenUsage;
    }

    if (settingsState.dualSTTEnabled && state.primaryTranscript && state.secondaryTranscript) {
      entry.dualSTT = {
        primaryProvider: settingsState.sttProvider,
        secondaryProvider: settingsState.secondarySTTProvider,
        primaryTranscript: state.primaryTranscript,
        secondaryTranscript: state.secondaryTranscript,
      };
    }

    if (saveAudioInHistory && state.audioBlob && isElectron()) {
      try {
        const buf = await state.audioBlob.arrayBuffer();
        const filename = `recording_${Date.now()}.webm`;
        const filePath = await electronAPI()?.saveAudioFile(buf, filename);
        if (filePath) (entry as any).audio_file_path = filePath;
      } catch { /* non-fatal */ }
    }

    addHistory(entry);
  };

  const handleReprocess = useCallback(async () => {
    const storeState = useRecordingStore.getState();
    const { rawTranscript, audioBlob, lastSTTProvider, lastSTTModel, lastSTTLanguage } = storeState;

    if (!rawTranscript && !audioBlob) {
      toast.error("No previous recording to reprocess");
      return;
    }

    const s = useSettingsStore.getState();

    const sttChanged =
      audioBlob &&
      (s.sttProvider !== lastSTTProvider ||
        s.sttModel !== lastSTTModel ||
        s.sttLanguage !== lastSTTLanguage);

    const sttTimeout = s.advancedSettings.sttTimeout ?? s.advancedSettings.requestTimeout;
    const llmTimeout = s.advancedSettings.llmTimeout ?? s.advancedSettings.requestTimeout;
    let currentRawTranscript = rawTranscript;

    if (sttChanged) {
      recStore.setState("transcribing");
      try {
        const sttProvider = STT_PROVIDERS.find((p) => p.id === s.sttProvider);
        const apiKeyName = sttProvider?.apiKeyName as keyof typeof s.apiKeys;
        const sttApiKey = s.apiKeys[apiKeyName] || "";

        if (!sttApiKey) {
          throw new Error(`No API key for ${sttProvider?.name || s.sttProvider}`);
        }

        const sttResult = await transcribe(
          audioBlob!,
          s.sttProvider,
          s.sttModel,
          s.sttLanguage,
          sttApiKey,
          s.dictionary,
          sttTimeout,
          s.audioSettings.enhanceAudioQuality,
          s.advancedSettings.smartPostProcessing,
          s.selectedModeId,
          s.audioSettings.silenceRemovalSensitivity,
        );

        if (sttResult.audio_stats) {
          recStore.setAudioStats(sttResult.audio_stats);
        }

        currentRawTranscript = sttResult.transcript;
        recStore.setRawTranscript(currentRawTranscript);
        recStore.setLastSTT(s.sttProvider, s.sttModel, s.sttLanguage);
      } catch (err: any) {
        recStore.setError(err.message || "Re-transcription failed");
        toast.error(err.message || "Re-transcription failed");
        return;
      }
    }

    const selectedMode = s.modes.find((m) => m.id === s.selectedModeId);

    if (!selectedMode || selectedMode.id === "raw" || !selectedMode.systemPrompt) {
      recStore.setProcessedText(currentRawTranscript);
      recStore.setState("done");
      await handleAutoCopy(currentRawTranscript);
      toast.success("Reprocessed (raw mode)");
      return;
    }

    if (isElectron()) electronAPI()?.updatePillState?.({ state: "processing", step: "Optimising..." });
    recStore.setState("processing");

    try {
      const reprocessCtx = await getContextPrefixIfEnabled();
      const llmProvider = LLM_PROVIDERS.find((p) => p.id === s.llmProvider);
      const llmApiKeyName = llmProvider?.apiKeyName as keyof typeof s.apiKeys;
      const llmApiKey = s.apiKeys[llmApiKeyName] || "";

      const result = await processWithLLM(
        currentRawTranscript,
        s.llmProvider,
        s.llmModel,
        reprocessCtx + selectedMode.systemPrompt,
        llmApiKey,
        s.dictionary,
        llmTimeout
      );

      if (result.fallback) {
        toast.warning("Post-processing failed. Showing raw transcript instead.");
      }

      if (result.usage) {
        recStore.setTokenUsage(result.usage);
      }

      recStore.setProcessedText(result.processed_text);
      recStore.setState("done");
      await handleAutoCopy(result.processed_text);
      if (!result.fallback) {
        toast.success("Reprocessed successfully!");
      }
    } catch (err: any) {
      recStore.setError(err.message || "Reprocessing failed");
      toast.error(err.message || "Reprocessing failed");
    }
  }, []);

  const toggleRecording = useCallback(() => {
    const currentState = useRecordingStore.getState().state;
    if (currentState === "recording") {
      stopRecording();
    } else if (currentState === "idle" || currentState === "done" || currentState === "error" || currentState === "cancelled") {
      recStore.reset();
      startRecording();
    }
  }, [startRecording, stopRecording]);

  const cycleMode = useCallback(() => {
    const { modes, selectedModeId, setSelectedMode } = useSettingsStore.getState();
    const currentIndex = modes.findIndex((m) => m.id === selectedModeId);
    const nextIndex = (currentIndex + 1) % modes.length;
    const nextMode = modes[nextIndex];
    setSelectedMode(nextMode.id);
    toast.info(`Mode: ${nextMode.icon} ${nextMode.name}`, { duration: 1500 });
  }, []);

  useEffect(() => {
    if (!isElectron()) return;
    const api = electronAPI();
    const onStart = (wasFocused?: boolean) => {
      const state = useRecordingStore.getState().state;
      if (state === "recording") return;
      shouldAutoPasteRef.current = wasFocused === false;
      recordingStartFocusRef.current = Date.now();
      recStore.reset();
      startRecording(wasFocused === false);
    };
    const onStop = () => {
      if (useRecordingStore.getState().state === "recording") stopRecording();
    };
    const onCancel = () => {
      if (useRecordingStore.getState().state === "recording") {
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        if (audioRefs.mediaRecorder && audioRefs.mediaRecorder.state !== "inactive") {
          audioRefs.mediaRecorder.stop();
        }
        recStore.setState("cancelled");
      }
    };
    const onCycle = () => {
      cycleMode();
      const { modes, selectedModeId } = useSettingsStore.getState();
      const m = modes.find((x) => x.id === selectedModeId);
      if (m) electronAPI()?.updatePillState?.({ state: "info", text: `Mode: ${m.name}` });
    };
    const onReprocess = () => {
      console.log("[VoiceForge] Renderer received 'reprocess' IPC event");
      const state = useRecordingStore.getState().state;
      const hasTranscript = useRecordingStore.getState().rawTranscript.length > 0;
      if (hasTranscript && state !== "recording" && state !== "transcribing" && state !== "processing") {
        console.log("[VoiceForge] Renderer calling handleReprocess()");
        handleReprocess();
      } else {
        console.log("[VoiceForge] Reprocess skipped: hasTranscript=", hasTranscript, "state=", state);
      }
    };
    const onDualSTTToggle = () => {
      useSettingsStore.getState().toggleDualSTT();
      const enabled = useSettingsStore.getState().dualSTTEnabled;
      electronAPI()?.updatePillState?.({ state: "info", text: enabled ? "Dual STT: ON" : "Dual STT: OFF" });
    };
    api?.on?.("recording:start", onStart);
    api?.on?.("recording:stop", onStop);
    api?.on?.("recording:cancel", onCancel);
    api?.on?.("mode:cycle", onCycle);
    api?.on?.("reprocess", onReprocess);
    api?.on?.("dualSTT:toggle", onDualSTTToggle);
    return () => {
      api?.off?.("recording:start", onStart);
      api?.off?.("recording:stop", onStop);
      api?.off?.("recording:cancel", onCancel);
      api?.off?.("mode:cycle", onCycle);
      api?.off?.("reprocess", onReprocess);
      api?.off?.("dualSTT:toggle", onDualSTTToggle);
    };
  }, [startRecording, stopRecording, cycleMode, handleReprocess]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (isElectron()) return;
      const hotkeys = useSettingsStore.getState().hotkeys;

      if (matchesHotkey(e, hotkeys.toggleRecording)) {
        e.preventDefault();
        toggleRecording();
        return;
      }

      if (matchesHotkey(e, hotkeys.cycleMode)) {
        e.preventDefault();
        const currentState = useRecordingStore.getState().state;
        if (currentState === "recording" || currentState === "transcribing" || currentState === "processing") {
          return;
        }
        cycleMode();
        return;
      }

      if (matchesHotkey(e, hotkeys.reprocess)) {
        e.preventDefault();
        const currentState = useRecordingStore.getState().state;
        const hasTranscript = useRecordingStore.getState().rawTranscript.length > 0;
        if (hasTranscript && currentState !== "recording" && currentState !== "transcribing" && currentState !== "processing") {
          handleReprocess();
        }
        return;
      }

      if (e.code === "Escape") {
        const state = useRecordingStore.getState().state;
        if (state === "recording") {
          if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
          }
          if (audioRefs.mediaRecorder && audioRefs.mediaRecorder.state !== "inactive") {
            audioRefs.mediaRecorder.stop();
          }
          if (audioRefs.stream) {
            audioRefs.stream.getTracks().forEach((t) => t.stop());
          }
          if (audioRefs.audioContext) {
            audioRefs.audioContext.close();
          }
          audioRefs.analyserNode = null;
          recStore.setState("cancelled");
          setTimeout(() => recStore.setState("idle"), 1500);
        }
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [toggleRecording, cycleMode, handleReprocess]);

  const handleCopy = () => {
    const text = recStore.processedText || recStore.rawTranscript;
    if (text) {
      navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast.success("Copied to clipboard!");
    }
  };

  const borderClass =
    recStore.state === "recording"
      ? "recording-glow border-recording"
      : recStore.state === "transcribing" || recStore.state === "processing"
      ? "border-processing"
      : recStore.state === "done"
      ? "border-success"
      : "border-border";

  const hotkeys = settings.hotkeys;

  return (
    <div className={`glassmorphism rounded-xl border-2 ${borderClass} transition-all duration-300 w-full max-w-2xl mx-auto`}>
      {(recStore.state === "transcribing" || recStore.state === "processing") && (
        <div className="processing-shimmer absolute inset-0 rounded-xl pointer-events-none" />
      )}

      <div className="p-4 space-y-3 relative">
        <div className="flex items-start justify-between gap-3">
          <ProviderBar onReprocess={handleReprocess} />
          <div className="flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={onOpenSettings}
                >
                  <Settings className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Open Settings</TooltipContent>
            </Tooltip>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                onClick={toggleRecording}
                variant={recStore.state === "recording" ? "destructive" : "default"}
                size="sm"
                className="h-9 px-4"
                disabled={recStore.state === "transcribing" || recStore.state === "processing"}
              >
                {recStore.state === "recording" ? (
                  <>
                    <Square className="h-3.5 w-3.5 mr-1" />
                    Stop
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5 mr-1" />
                    Record
                  </>
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {recStore.state === "recording" ? `Stop recording (${hotkeys.toggleRecording})` : `Start recording (${hotkeys.toggleRecording})`}
            </TooltipContent>
          </Tooltip>

          <div className="flex-1">
            <Waveform />
          </div>

          <StatusIndicator />
        </div>

        <PipelineIndicator />

        {(recStore.processedText || recStore.rawTranscript) && recStore.state !== "recording" && (
          <div className="mt-2 p-3 bg-secondary/50 rounded-lg">
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground font-medium">
                  {recStore.processedText ? "Processed Output" : "Raw Transcript"}
                </span>
                {recStore.tokenUsage && (
                  <span className="text-[10px] text-muted-foreground/60">
                    • {recStore.tokenUsage.prompt_tokens} in → {recStore.tokenUsage.completion_tokens} out tokens
                  </span>
                )}
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2"
                onClick={handleCopy}
              >
                {copied ? (
                  <Check className="h-3 w-3 mr-1 text-success" />
                ) : (
                  <Copy className="h-3 w-3 mr-1" />
                )}
                <span className="text-xs">{copied ? "Copied" : "Copy"}</span>
              </Button>
            </div>
            <p className="text-sm whitespace-pre-wrap max-h-40 overflow-y-auto">
              {recStore.processedText || recStore.rawTranscript}
            </p>
            {recStore.rawTranscript && recStore.processedText && recStore.rawTranscript !== recStore.processedText && (
              <details className="mt-2">
                <summary className="text-xs text-muted-foreground cursor-pointer hover:text-foreground">
                  Show raw transcript
                </summary>
                <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap">
                  {recStore.rawTranscript}
                </p>
              </details>
            )}
            {recStore.primaryTranscript && recStore.secondaryTranscript && (
              <details className="mt-2">
                <summary className="text-xs text-muted-foreground cursor-pointer hover:text-foreground">
                  🔀 Show both STT transcripts
                </summary>
                <div className="mt-1 space-y-2">
                  <div>
                    <span className="text-[10px] font-medium text-blue-400">
                      {STT_PROVIDERS.find(p => p.id === settings.sttProvider)?.name}:
                    </span>
                    <p className="text-xs text-muted-foreground whitespace-pre-wrap mt-0.5 bg-muted/30 rounded p-1.5">
                      {recStore.primaryTranscript}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] font-medium text-purple-400">
                      {STT_PROVIDERS.find(p => p.id === settings.secondarySTTProvider)?.name}:
                    </span>
                    <p className="text-xs text-muted-foreground whitespace-pre-wrap mt-0.5 bg-muted/30 rounded p-1.5">
                      {recStore.secondaryTranscript}
                    </p>
                  </div>
                </div>
              </details>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
