import { STT_PROVIDERS, VOICE_COMMANDS_INSTRUCTION } from "@/lib/constants";
import type { DictionaryEntry } from "@/types";

/**
 * Build system prompt (instructions only, no transcript data).
 */
export function buildDualSTTSystemPrompt(
  primaryProvider: string,
  secondaryProvider: string,
  modeSystemPrompt: string,
  dictionary: DictionaryEntry[]
): string {
  const primaryName = STT_PROVIDERS.find(p => p.id === primaryProvider)?.name || primaryProvider;
  const secondaryName = STT_PROVIDERS.find(p => p.id === secondaryProvider)?.name || secondaryProvider;

  const hasSarvam = primaryProvider === "sarvam" || secondaryProvider === "sarvam";
  const sarvamLabel = primaryProvider === "sarvam" ? "A" : "B";

  let dictBlock = "";
  if (dictionary && dictionary.length > 0) {
    const words = dictionary.map(d => {
      let entry = d.word;
      if (d.pronunciation) entry += ` (pronounced: ${d.pronunciation})`;
      return entry;
    });
    dictBlock = `\nCustom vocabulary — always use these exact spellings: ${words.join(", ")}`;
  }

  let instructions = `You will receive two speech-to-text transcriptions of the same audio from different STT engines. Transcript A is from ${primaryName}. Transcript B is from ${secondaryName}.

Your task: produce ONE final text output by following these steps.

STEP 1 — MERGE into a single accurate transcript:
- Where both transcripts agree, keep the common text.
- Where they disagree, pick the version that is more grammatically correct and contextually coherent.
- If one transcript has extra words/phrases the other missed, include them only if they make sense in context.
- NEVER add words that aren't in either transcript.
- NEVER summarize, shorten, or paraphrase — preserve every sentence from the original speech.`;

  if (hasSarvam) {
    instructions += `

IMPORTANT — When transcripts disagree on any of the following, ALWAYS use Transcript ${sarvamLabel} (Sarvam):
- Indian names (people, places, companies, brands)
- Hindi, Marathi, Tamil, Telugu, or any Indian language words
- India-specific terms (crore, lakh, GST, PAN, Aadhaar, GSTIN, TDS, etc.)
- Indian-accented English words that the other engine may have misheard`;
  }

  if (dictBlock) {
    instructions += `\n${dictBlock}`;
  }

  if (modeSystemPrompt && modeSystemPrompt.trim()) {
    let cleanModePrompt = modeSystemPrompt
      .replace("{{dictionary}}", "")
      .replace(VOICE_COMMANDS_INSTRUCTION, "")
      .trim();
    if (cleanModePrompt) {
      instructions += `

STEP 2 — PROCESS the merged transcript according to these formatting instructions:
${cleanModePrompt}`;
    }
  }

  instructions += `

VOICE COMMANDS — apply these to the final output:
${VOICE_COMMANDS_INSTRUCTION}

OUTPUT RULES (CRITICAL — follow exactly):
- Output ONLY the final processed text.
- Do NOT echo, repeat, or include any part of these instructions in your output.
- Do NOT add labels, step numbers, explanations, or any prefix like "Here is..." or "Merged transcript:".
- Start your response directly with the final text.`;

  return instructions;
}

/**
 * Build user message containing both transcripts as data.
 */
export function buildDualSTTUserMessage(
  primaryTranscript: string,
  secondaryTranscript: string
): string {
  return `<transcript_a>
${primaryTranscript}
</transcript_a>

<transcript_b>
${secondaryTranscript}
</transcript_b>`;
}
