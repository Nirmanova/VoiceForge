"""
Local Whisper STT via faster-whisper (CTranslate2).

Expects 16-bit PCM mono WAV at 16 kHz (as produced by the audio_processor pipeline).
No API key required. Optional dependency: pip install faster-whisper
"""

import asyncio

LOCAL_WHISPER_AVAILABLE = False
WhisperModel = None

try:
    from faster_whisper import WhisperModel as _WhisperModel
    WhisperModel = _WhisperModel
    LOCAL_WHISPER_AVAILABLE = True
except ImportError:
    pass


def _transcribe_sync(audio_path: str, model: str, language: str | None) -> tuple[str, list]:
    """Synchronous transcription; run in executor. Returns (text, segments)."""
    if not LOCAL_WHISPER_AVAILABLE or WhisperModel is None:
        raise RuntimeError("faster-whisper is not installed. Install with: pip install faster-whisper")
    w = WhisperModel(model, device="auto", compute_type="auto")
    # language=None means auto-detect; otherwise use ISO-639-1 (e.g. "en", "hi")
    lang = None if not language or language in ("auto", "") else language
    if lang and lang == "en-IN":
        lang = "en"
    segments_generator, info = w.transcribe(audio_path, language=lang, beam_size=1)
    segments_list = []
    full_text_parts = []
    for s in segments_generator:
        segments_list.append({"start": s.start, "end": s.end, "text": (s.text or "").strip()})
        if s.text:
            full_text_parts.append(s.text.strip())
    return " ".join(full_text_parts), segments_list


async def transcribe(
    audio_path: str,
    model: str,
    language: str,
    api_key: str,
    dictionary: list | None = None,
    timeout: int = 60,
):
    """Transcribe using local faster-whisper. Ignores api_key. Expects 16 kHz mono WAV."""
    if not LOCAL_WHISPER_AVAILABLE:
        return {
            "transcript": "",
            "segments": [],
            "speakers": [],
            "confidence": None,
            "error": "faster-whisper not installed. Install with: pip install faster-whisper",
        }
    lang = None if not language or language in ("auto", "") else language
    if lang == "en-IN":
        lang = "en"
    loop = asyncio.get_event_loop()
    try:
        text, segments = await asyncio.wait_for(
            loop.run_in_executor(None, _transcribe_sync, audio_path, model, lang),
            timeout=timeout,
        )
    except asyncio.TimeoutError:
        return {
            "transcript": "",
            "segments": [],
            "speakers": [],
            "confidence": None,
            "error": "Local Whisper transcription timed out",
        }
    except Exception as e:
        return {
            "transcript": "",
            "segments": [],
            "speakers": [],
            "confidence": None,
            "error": str(e),
        }
    return {
        "transcript": text,
        "segments": segments,
        "speakers": [],
        "confidence": None,
    }
