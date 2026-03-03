"""
Sarvam AI Speech-to-Text service — saaras:v3

Uses the Sarvam REST API (https://api.sarvam.ai/speech-to-text) with the
latest saaras:v3 model.  The sarvamai SDK is listed as a dependency for future
streaming use; the REST path via httpx is kept here for consistency with every
other provider in the project.

Key changes vs. the previous version:
  • model fixed to saaras:v3
  • language_code defaults to "unknown" (auto-detect)
  • mode is "transcribe" for all smart modes, "verbatim" only for raw mode
  • Personalization prompt stored as PERSONALIZATION_PROMPT — used by the
    post-processor to correct accent-related STT artefacts downstream.
"""

import asyncio
import httpx
import os
import tempfile
import uuid

try:
    from pydub import AudioSegment
    from pydub.silence import detect_silence
    PYDUB_AVAILABLE = True
except ImportError:
    PYDUB_AVAILABLE = False

from services.audio_processor import WAV_CHANNELS, WAV_SAMPLE_RATE, WAV_SAMPLE_WIDTH
from services.http_utils import request_with_retry

# Sarvam REST API limits chunks to ~30 s; we split at 25 s to be safe.
CHUNK_DURATION_MS = 25000
SAFE_LIMIT_MS = 28000

_SARVAM_SEM = asyncio.Semaphore(3)

# ------------------------------------------------------------------
# Personalization context for the user's accent profile.
# The Sarvam REST API does not accept a free-form prompt field, so this
# constant is consumed by the post-processor (services/post_processor.py)
# to guide LLM-based cleanup of accent artefacts after transcription.
# ------------------------------------------------------------------
PERSONALIZATION_PROMPT = (
    "User speaks with a heavy Nagpur Marathi-influenced Indian accent. "
    "Voice is often muffled or unclear due to pronunciation difficulties "
    "with R and S sounds (R may sound softer or like L, S like 'sh' or 'th'). "
    "Common code-mixing between Hindi, Marathi, and English. "
    "Transcribe the intended meaning accurately, correcting for natural "
    "phonetic variations without changing words. "
    "Preserve fillers and disfluencies only when verbatim mode is requested."
)


def _resolve_mode(selected_mode: str) -> str:
    """Return the saaras:v3 `mode` value based on the app's selected mode."""
    if selected_mode == "raw":
        return "verbatim"
    return "transcribe"


def _resolve_language(language: str) -> str:
    """Normalise language to a value accepted by saaras:v3.

    saaras:v3 accepts BCP-47 codes like 'en-IN', 'hi-IN', or 'unknown'.
    If the caller passes a bare ISO-639-1 code (e.g. 'en', 'hi') we
    append '-IN'.  Empty / 'auto' becomes 'unknown' for auto-detection.
    """
    if not language or language in ("auto", "unknown", ""):
        return "unknown"
    if "-" not in language and len(language) <= 3:
        return f"{language}-IN"
    return language


async def _transcribe_single(
    audio_path: str,
    model: str,
    language: str,
    api_key: str,
    mode: str = "transcribe",
    timeout: int = 60,
) -> str:
    mime_type = "audio/wav"
    if audio_path.endswith(".webm"):
        mime_type = "audio/webm"
    elif audio_path.endswith(".mp3"):
        mime_type = "audio/mpeg"

    with open(audio_path, "rb") as f:
        file_bytes = f.read()

    filename = "audio.wav" if mime_type == "audio/wav" else "audio.webm"

    data = {
        "model": model,
        "mode": mode,
        "language_code": _resolve_language(language),
    }

    async with httpx.AsyncClient(timeout=timeout) as client:
        files = {"file": (filename, file_bytes, mime_type)}
        resp = await request_with_retry(
            client, "post",
            "https://api.sarvam.ai/speech-to-text",
            headers={"API-Subscription-Key": api_key},
            files=files,
            data=data,
        )

    if resp.status_code != 200:
        raise Exception(f"Sarvam API error: {resp.status_code} - {resp.text}")

    result = resp.json()
    return result.get("transcript", "")


async def _limited_transcribe(
    audio_path: str,
    model: str,
    language: str,
    api_key: str,
    mode: str = "transcribe",
    timeout: int = 60,
) -> str:
    async with _SARVAM_SEM:
        return await _transcribe_single(audio_path, model, language, api_key, mode, timeout)


def _split_audio_chunks(audio: "AudioSegment") -> list:
    duration_ms = len(audio)

    if duration_ms <= SAFE_LIMIT_MS:
        return [audio]

    silence_points = detect_silence(audio, min_silence_len=300, silence_thresh=-42, seek_step=10)
    split_candidates = [(s + e) // 2 for s, e in silence_points]

    chunks = []
    current_start = 0

    while current_start < duration_ms:
        chunk_end = min(current_start + CHUNK_DURATION_MS, duration_ms)

        if chunk_end >= duration_ms:
            chunks.append(audio[current_start:duration_ms])
            break

        best_split = chunk_end
        for point in split_candidates:
            if current_start + (CHUNK_DURATION_MS * 0.4) <= point <= chunk_end:
                best_split = point

        chunks.append(audio[current_start:best_split])
        current_start = best_split

    return chunks if chunks else [audio]


async def transcribe(
    audio_path: str,
    model: str,
    language: str,
    api_key: str,
    dictionary: list = [],
    timeout: int = 60,
    selected_mode: str = "clean",
):
    """Transcribe audio via Sarvam saaras:v3.

    Parameters
    ----------
    selected_mode : str
        The app-level mode id (e.g. "clean", "email", "raw").
        Used to decide between `transcribe` and `verbatim` on the API side.
    """
    # Always use saaras:v3 regardless of what the frontend sends
    model = "saaras:v3"
    mode = _resolve_mode(selected_mode)

    if not PYDUB_AVAILABLE:
        transcript = await _transcribe_single(audio_path, model, language, api_key, mode, timeout)
        return {
            "transcript": transcript,
            "segments": [],
            "speakers": [],
            "confidence": None,
        }

    try:
        audio = AudioSegment.from_file(audio_path)
        duration_ms = len(audio)
    except Exception:
        transcript = await _transcribe_single(audio_path, model, language, api_key, mode, timeout)
        return {
            "transcript": transcript,
            "segments": [],
            "speakers": [],
            "confidence": None,
        }

    if duration_ms <= SAFE_LIMIT_MS:
        transcript = await _transcribe_single(audio_path, model, language, api_key, mode, timeout)
        return {
            "transcript": transcript,
            "segments": [],
            "speakers": [],
            "confidence": None,
            "chunks_processed": 1,
        }

    # Long audio — split into chunks and transcribe sequentially
    chunks = _split_audio_chunks(audio)
    chunk_files: list[str] = []
    transcripts: list[str] = []
    temp_dir = tempfile.mkdtemp()

    try:
        for chunk in chunks:
            chunk_path = os.path.join(temp_dir, f"chunk_{uuid.uuid4().hex}.wav")
            chunk = (
                chunk.set_frame_rate(WAV_SAMPLE_RATE)
                .set_channels(WAV_CHANNELS)
                .set_sample_width(WAV_SAMPLE_WIDTH)
            )
            chunk.export(chunk_path, format="wav")
            chunk_files.append(chunk_path)

        tasks = [
            _limited_transcribe(cp, model, language, api_key, mode, timeout)
            for cp in chunk_files
        ]
        results = await asyncio.gather(*tasks, return_exceptions=True)
        for r in results:
            if isinstance(r, Exception):
                continue
            if r:
                transcripts.append(r)

        return {
            "transcript": " ".join(transcripts),
            "segments": [],
            "speakers": [],
            "confidence": None,
            "chunks_processed": len(chunks),
        }
    finally:
        for cf in chunk_files:
            try:
                os.remove(cf)
            except OSError:
                pass
        try:
            os.rmdir(temp_dir)
        except OSError:
            pass
