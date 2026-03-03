"""
Confidence-score-aware consensus engine for VoiceForge dual/multi STT.
Merge pipeline: fast-path (skip LLM when not needed) or LLM merge with Indian-context rules.
"""

import logging
from dataclasses import dataclass
from difflib import SequenceMatcher

logger = logging.getLogger(__name__)

DEFAULT_CONFIDENCE = 0.75
FAST_PATH_SIMILARITY_THRESHOLD = 0.95
SARVAM_HIGH_CONFIDENCE = 0.92
OTHERS_LOW_CONFIDENCE = 0.70
AGREEMENT_BONUS_THRESHOLD = 0.80
AGREEMENT_BONUS = 0.05


@dataclass
class STTResult:
    transcript: str
    confidence: float  # 0.0–1.0
    provider: str


@dataclass
class MergeResult:
    transcript: str
    confidence: float
    path: str  # "fast_path" or "llm_merge"
    sources_used: list[str]


def _word_similarity(a: str, b: str) -> float:
    """Return ratio in [0, 1] using SequenceMatcher on normalized words."""
    na = " ".join(a.lower().split())
    nb = " ".join(b.lower().split())
    if not na and not nb:
        return 1.0
    if not na or not nb:
        return 0.0
    return SequenceMatcher(None, na, nb).ratio()


def _all_highly_similar(results: list[STTResult]) -> bool:
    """True if all non-empty transcripts are >95% word-similar."""
    texts = [r.transcript.strip() for r in results if r.transcript.strip()]
    if len(texts) <= 1:
        return True
    for i in range(1, len(texts)):
        if _word_similarity(texts[0], texts[i]) < FAST_PATH_SIMILARITY_THRESHOLD:
            return False
    return True


def _get_sarvam_result(results: list[STTResult]) -> STTResult | None:
    for r in results:
        if r.provider.lower() == "sarvam" and r.transcript.strip():
            return r
    return None


def _get_fallback_result(results: list[STTResult]) -> STTResult | None:
    """Highest-confidence available result (for when Sarvam unavailable)."""
    valid = [r for r in results if r.transcript.strip()]
    if not valid:
        return None
    return max(valid, key=lambda r: r.confidence)


def confidence_from_provider_result(provider: str, result: dict) -> float:
    """
    Extract confidence from provider response. If not available, use word-level
    alternatives or log-probs if present; otherwise default to 0.75.
    """
    if not result or result.get("error"):
        return 0.0
    # Explicit confidence
    c = result.get("confidence")
    if c is not None:
        try:
            return max(0.0, min(1.0, float(c)))
        except (TypeError, ValueError):
            pass
    # Optional: average segment confidence if present
    segments = result.get("segments") or []
    if segments and any(s.get("confidence") is not None for s in segments):
        vals = [float(s["confidence"]) for s in segments if s.get("confidence") is not None]
        if vals:
            return max(0.0, min(1.0, sum(vals) / len(vals)))
    return DEFAULT_CONFIDENCE


def merge_transcripts(results: list[STTResult]) -> MergeResult:
    """
    Apply fast-path rules; if no fast-path applies, return MergeResult with
    path="llm_merge" and transcript="" (caller must run LLM merge).
    """
    # Filter to successful results with non-empty transcript
    valid = [r for r in results if r.transcript.strip()]
    if not valid:
        sarvam_r = _get_sarvam_result(results)
        fallback = _get_fallback_result(results)
        best = sarvam_r or fallback
        if best:
            logger.warning("Sarvam unavailable — Indian context accuracy reduced")
            return MergeResult(
                transcript=best.transcript,
                confidence=best.confidence,
                path="fast_path",
                sources_used=[best.provider],
            )
        return MergeResult(transcript="", confidence=0.0, path="llm_merge", sources_used=[])

    # a) Only one provider returned a result → return it directly
    if len(valid) == 1:
        r = valid[0]
        logger.info(f"[merge] fast_path: single provider ({r.provider})")
        return MergeResult(
            transcript=r.transcript,
            confidence=r.confidence,
            path="fast_path",
            sources_used=[r.provider],
        )

    # Sarvam fallback: if Sarvam failed but we have others, use highest-confidence
    sarvam_result = _get_sarvam_result(valid)
    if not sarvam_result:
        logger.warning("Sarvam unavailable — Indian context accuracy reduced")
        fallback = _get_fallback_result(valid)
        if fallback:
            return MergeResult(
                transcript=fallback.transcript,
                confidence=fallback.confidence,
                path="fast_path",
                sources_used=[fallback.provider],
            )

    # b) All transcripts identical or >95% word-similar → return Sarvam's version
    if _all_highly_similar(valid):
        sarvam_r = _get_sarvam_result(valid)
        chosen = sarvam_r or valid[0]
        logger.info(f"[merge] fast_path: all >95% similar, using {chosen.provider}")
        return MergeResult(
            transcript=chosen.transcript,
            confidence=chosen.confidence,
            path="fast_path",
            sources_used=[r.provider for r in valid],
        )

    # c) Sarvam confidence > 0.92 AND all others < 0.70 → return Sarvam
    if sarvam_result and sarvam_result.confidence > SARVAM_HIGH_CONFIDENCE:
        others = [r for r in valid if r.provider.lower() != "sarvam"]
        if all(r.confidence < OTHERS_LOW_CONFIDENCE for r in others):
            logger.info("[merge] fast_path: Sarvam high confidence, others low")
            return MergeResult(
                transcript=sarvam_result.transcript,
                confidence=sarvam_result.confidence,
                path="fast_path",
                sources_used=[r.provider for r in valid],
            )

    # d) Otherwise → LLM merge (caller will run it)
    logger.info("[merge] llm_merge: proceeding to LLM merge")
    return MergeResult(
        transcript="",
        confidence=0.0,
        path="llm_merge",
        sources_used=[r.provider for r in valid],
    )


def composite_confidence(results: list[STTResult], merged_text: str) -> float:
    """
    base = weighted average of all input confidence scores
    bonus = +0.05 if providers agreed on >80% of words (SequenceMatcher)
    final_confidence = min(1.0, base + bonus)
    """
    if not results:
        return 0.0
    base = sum(r.confidence for r in results) / len(results)
    bonus = 0.0
    if len(results) >= 2 and merged_text.strip():
        # Agreement: compare each to merged (or pairwise); use min pairwise ratio as proxy for agreement
        texts = [r.transcript.strip() for r in results if r.transcript.strip()]
        if texts:
            ratios = [_word_similarity(merged_text, t) for t in texts]
            if ratios and min(ratios) >= AGREEMENT_BONUS_THRESHOLD:
                bonus = AGREEMENT_BONUS
    return min(1.0, base + bonus)


# ── LLM merge prompt (exact as specified) ──

LLM_MERGE_SYSTEM_PROMPT = """You are a transcript merge engine for Indian professional audio. 
You receive multiple STT transcripts of the same audio, each with 
a confidence score (0.0 = very uncertain, 1.0 = very confident).

Merge rules — apply in this priority order:

RULE 1 — Indian Context (highest priority):
Sarvam AI is optimized for Indian accents. For Indian proper nouns 
(names, cities like Koramangala, Bandra, Connaught Place), Hinglish 
words, and Indian domain terms (Lakh, Crore, Aadhaar, GST, ITR, 
prepone, revert back, do the needful, out of station), ALWAYS prefer 
Sarvam's version regardless of confidence score.

RULE 2 — Confidence-Weighted:
For general English words, prefer the transcript from the provider 
with the higher confidence score for that segment.

RULE 3 — Contextual Override:
If a lower-confidence transcript is contextually more coherent given 
surrounding words, prefer it. Example: financial context → prefer 
"one lakh" over "one lock" even if "one lock" has higher confidence.

RULE 4 — Fluency:
Output must be grammatically fluent. Never awkwardly stitch fragments.

Output ONLY the final merged transcript string.
No JSON, no explanation, no preamble.
"""


def build_llm_merge_user_message(results: list[STTResult]) -> str:
    """Sort so Sarvam appears first if present; format with confidence inline."""
    # Sort: Sarvam first, then by confidence descending
    def order(r: STTResult) -> tuple:
        return (0 if r.provider.lower() == "sarvam" else 1, -r.confidence)

    sorted_results = sorted(results, key=order)
    lines = []
    for r in sorted_results:
        if not r.transcript.strip():
            continue
        lines.append(f"{r.provider} (confidence: {r.confidence:.2f}): {r.transcript.strip()}")
    return "\n\n".join(lines) if lines else ""


