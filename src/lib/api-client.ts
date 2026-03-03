function getApiBase(): string | Promise<string> {
  if (typeof window !== "undefined" && (window as unknown as { electronAPI?: { getBackendPort: () => Promise<number> } }).electronAPI) {
    return (window as unknown as { electronAPI: { getBackendPort: () => Promise<number> } }).electronAPI
      .getBackendPort()
      .then((port) => `http://127.0.0.1:${port}/api`);
  }
  return "/api";
}

async function base(): Promise<string> {
  const b = getApiBase();
  return typeof b === "string" ? b : await b;
}

export interface LLMResult {
  processed_text: string;
  usage?: { prompt_tokens: number; completion_tokens: number };
  fallback?: boolean;
}

export interface STTResult {
  transcript: string;
  segments?: any[];
  speakers?: string[];
  confidence?: number;
  audio_stats?: {
    original_duration: number;
    processed_duration: number;
    saved_percent: number;
    warning?: string;
  };
  chunks_processed?: number;
}

export async function checkHealth(): Promise<{ status: string }> {
  const apiBase = await base();
  const res = await fetch(`${apiBase}/health`);
  if (!res.ok) throw new Error(`Health check failed: ${res.status}`);
  return res.json();
}

export async function transcribe(
  audioBlob: Blob,
  provider: string,
  model: string,
  language: string,
  apiKey: string,
  dictionary: Array<{ word: string; pronunciation?: string; context?: string; category: string }> = [],
  timeout: number = 60,
  enhanceAudioQuality: boolean = true,
  smartPostProcessing: boolean = true,
  selectedMode: string = "clean",
  silenceRemovalSensitivity: number = 0.5,
): Promise<STTResult> {
  const formData = new FormData();
  formData.append("audio", audioBlob, "recording.webm");
  formData.append("provider", provider);
  formData.append("model", model);
  formData.append("language", language);
  formData.append("api_key", apiKey);
  formData.append("dictionary", JSON.stringify(dictionary));
  formData.append("timeout", String(timeout));
  formData.append("enhance_audio_quality", String(enhanceAudioQuality));
  formData.append("smart_post_processing", String(smartPostProcessing));
  formData.append("selected_mode", selectedMode);
  formData.append("silence_sensitivity", String(silenceRemovalSensitivity));

  const apiBase = await base();
  const res = await fetch(`${apiBase}/stt/transcribe`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `STT API error ${res.status}`);
  }

  return res.json();
}

export async function processWithLLM(
  text: string,
  provider: string,
  model: string,
  systemPrompt: string,
  apiKey: string,
  dictionary: Array<{ word: string; pronunciation?: string; context?: string; category: string }> = [],
  timeout: number = 30
): Promise<LLMResult> {
  const apiBase = await base();
  const res = await fetch(`${apiBase}/llm/process`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      provider,
      model,
      system_prompt: systemPrompt,
      api_key: apiKey,
      dictionary,
      timeout,
    }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (body.fallback && body.processed_text) {
      return { processed_text: body.processed_text, usage: undefined, fallback: true };
    }
    throw new Error(body.error || `LLM API error ${res.status}`);
  }

  return res.json();
}

/**
 * Stream LLM response (Groq only). Calls onChunk(delta) for each piece; returns final { processed_text, usage }.
 */
export async function processWithLLMStream(
  text: string,
  provider: string,
  model: string,
  systemPrompt: string,
  apiKey: string,
  dictionary: Array<{ word: string; pronunciation?: string; context?: string; category: string }>,
  timeout: number,
  onChunk: (delta: string) => void
): Promise<LLMResult> {
  if (provider !== "groq") {
    return processWithLLM(text, provider, model, systemPrompt, apiKey, dictionary, timeout);
  }
  const apiBase = await base();
  const res = await fetch(`${apiBase}/llm/process-stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      provider,
      model,
      system_prompt: systemPrompt,
      api_key: apiKey,
      dictionary,
      timeout,
    }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `LLM stream error ${res.status}`);
  }
  const reader = res.body?.getReader();
  if (!reader) throw new Error("No response body");
  const decoder = new TextDecoder();
  let buffer = "";
  let processedText = "";
  let usage: { prompt_tokens: number; completion_tokens: number } | undefined;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const data = JSON.parse(line);
        if (data.error) throw new Error(data.error);
        if (data.delta) {
          processedText += data.delta;
          onChunk(data.delta);
        }
        if (data.done && data.usage) {
          usage = {
            prompt_tokens: data.usage.prompt_tokens ?? 0,
            completion_tokens: data.usage.completion_tokens ?? 0,
          };
        }
      } catch (e) {
        if (e instanceof SyntaxError) continue;
        throw e;
      }
    }
  }
  if (buffer.trim()) {
    try {
      const data = JSON.parse(buffer);
      if (data.usage) usage = { prompt_tokens: data.usage.prompt_tokens ?? 0, completion_tokens: data.usage.completion_tokens ?? 0 };
    } catch {
      /* ignore */
    }
  }
  return { processed_text: processedText, usage };
}

export interface DualSTTResult {
  primary_transcript: string;
  secondary_transcript: string;
  primary_provider: string;
  secondary_provider: string;
  primary_error?: string;
  secondary_error?: string;
  speakers?: string[];
  /** Consensus-merged transcript (when backend merge ran). */
  merged_transcript?: string;
  /** "fast_path" | "llm_merge" */
  merge_path?: string;
  merge_confidence?: number;
  sources_used?: string[];
  audio_stats?: {
    original_duration: number;
    processed_duration: number;
    saved_percent: number;
    warning?: string;
  };
}

export async function transcribeDual(
  audioBlob: Blob,
  primaryProvider: string,
  primaryModel: string,
  primaryLanguage: string,
  primaryApiKey: string,
  secondaryProvider: string,
  secondaryModel: string,
  secondaryLanguage: string,
  secondaryApiKey: string,
  dictionary: Array<{ word: string; pronunciation?: string; context?: string; category: string }> = [],
  timeout: number = 60,
  enhanceAudioQuality: boolean = true,
  smartPostProcessing: boolean = true,
  selectedMode: string = "clean",
  silenceRemovalSensitivity: number = 0.5,
  llmProvider?: string,
  llmModel?: string,
  llmApiKey?: string,
  llmTimeout: number = 30,
): Promise<DualSTTResult> {
  const formData = new FormData();
  formData.append("audio", audioBlob, "recording.webm");
  formData.append("primary_provider", primaryProvider);
  formData.append("primary_model", primaryModel);
  formData.append("primary_language", primaryLanguage);
  formData.append("primary_api_key", primaryApiKey);
  formData.append("secondary_provider", secondaryProvider);
  formData.append("secondary_model", secondaryModel);
  formData.append("secondary_language", secondaryLanguage);
  formData.append("secondary_api_key", secondaryApiKey);
  formData.append("dictionary", JSON.stringify(dictionary));
  formData.append("timeout", String(timeout));
  formData.append("enhance_audio_quality", String(enhanceAudioQuality));
  formData.append("smart_post_processing", String(smartPostProcessing));
  formData.append("selected_mode", selectedMode);
  formData.append("silence_sensitivity", String(silenceRemovalSensitivity));
  if (llmProvider) formData.append("llm_provider", llmProvider);
  if (llmModel) formData.append("llm_model", llmModel);
  if (llmApiKey) formData.append("llm_api_key", llmApiKey);
  formData.append("llm_timeout", String(llmTimeout));

  const apiBase = await base();
  const res = await fetch(`${apiBase}/stt/transcribe-dual`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Dual STT API error ${res.status}`);
  }

  return res.json();
}

export async function analyzeContext(
  appName: string | null,
  windowTitle: string | null,
  isBrowser: boolean,
  imageBase64: string | null,
): Promise<{ screen_text: string; ocr_available: boolean; message?: string }> {
  const apiBase = await base();
  const res = await fetch(`${apiBase}/context/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      app_name: appName,
      window_title: windowTitle,
      is_browser: isBrowser,
      image_base64: imageBase64,
    }),
  });
  if (!res.ok) {
    return { screen_text: "", ocr_available: false };
  }
  return res.json();
}

export async function testApiKey(
  provider: string,
  apiKey: string,
  type: "stt" | "llm"
): Promise<{ success: boolean; message: string }> {
  const apiBase = await base();
  let res: Response;
  try {
    res = await fetch(`${apiBase}/test-key`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, api_key: apiKey, type }),
    });
  } catch (err) {
    throw new Error(
      "Could not reach the backend. Make sure the app is fully started and try again, or restart VoiceForge."
    );
  }
  const body = await res.json().catch(() => ({})) as { message?: string; error?: string };
  if (!res.ok) {
    throw new Error(body.message || body.error || `API error ${res.status}`);
  }
  return body as { success: boolean; message: string };
}

export interface InstallLocalResult {
  success: boolean;
  message: string;
  restart_required?: boolean;
}

/** Install Local Whisper (faster-whisper) and download the given model. No terminal commands. Restart app after. */
export async function installLocalWhisper(model: string = "tiny"): Promise<InstallLocalResult> {
  const apiBase = await base();
  const res = await fetch(`${apiBase}/stt/install-local-whisper`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Install failed: ${res.status}`);
  }
  return data;
}

/** Install IndicWhisper (transformers + model). No terminal commands. Restart app after. */
export async function installIndicWhisper(): Promise<InstallLocalResult> {
  const apiBase = await base();
  const res = await fetch(`${apiBase}/stt/install-indic-whisper`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Install failed: ${res.status}`);
  }
  return data;
}
