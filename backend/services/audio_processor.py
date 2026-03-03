"""
Audio preprocessing pipeline for VoiceForge.

Runs *before* audio is sent to any STT provider (Sarvam, OpenAI, Groq, Gemini,
ElevenLabs, etc.) to maximise transcription accuracy, especially for:

  • Muffled speech (common with Nagpur/Marathi-influenced accents)
  • Background noise from fans, AC, traffic
  • Low-volume recordings from laptop mics
  • R/S phonetic softness that causes misrecognition

Pipeline (when enhance_audio=True):
  1. Convert to 16 kHz mono WAV   – standard STT input format
  2. Normalize volume to -16 LUFS – ensures consistent loudness
  3. Light noise reduction         – removes steady-state background hum
  4. High-shelf EQ boost (2–5 kHz) – lifts consonant clarity for muffled speech
  5. Remove silence                – trims dead air to reduce API cost / latency
"""

import os
import tempfile
import uuid
import math

try:
    from pydub import AudioSegment
    from pydub.silence import detect_nonsilent
    PYDUB_AVAILABLE = True
except ImportError:
    PYDUB_AVAILABLE = False

try:
    import numpy as np
    NUMPY_AVAILABLE = True
except ImportError:
    NUMPY_AVAILABLE = False

try:
    import noisereduce as nr
    NOISEREDUCE_AVAILABLE = True
except ImportError:
    NOISEREDUCE_AVAILABLE = False

try:
    import static_ffmpeg
    static_ffmpeg.add_paths()
except ImportError:
    pass

# STT pipeline standard: 16-bit PCM mono WAV at 16 kHz (or 44.1 kHz for some models).
WAV_SAMPLE_RATE = 16000
WAV_CHANNELS = 1
WAV_SAMPLE_WIDTH = 2  # 16-bit PCM
TARGET_LUFS = -16.0


# ── helpers ──────────────────────────────────────────────────────────

def _pydub_to_np(audio: "AudioSegment"):
    """Convert a pydub AudioSegment to a float64 numpy array in [-1, 1]."""
    samples = np.array(audio.get_array_of_samples(), dtype=np.float64)
    if audio.channels == 2:
        samples = samples.reshape((-1, 2)).mean(axis=1)
    peak = max(abs(samples.max()), abs(samples.min()), 1.0)
    return samples / peak, audio.frame_rate


def _np_to_pydub(samples, sample_rate: int, sample_width: int = 2):
    """Convert float64 numpy array back to a pydub AudioSegment."""
    peak = max(abs(samples.max()), abs(samples.min()), 1e-10)
    int_max = 2 ** (8 * sample_width - 1) - 1
    int_samples = (samples / peak * int_max * 0.95).astype(np.int16)
    return AudioSegment(
        data=int_samples.tobytes(),
        sample_width=sample_width,
        frame_rate=sample_rate,
        channels=1,
    )


def _measure_lufs(audio: "AudioSegment") -> float:
    """Approximate integrated loudness (LUFS) using RMS energy.

    True LUFS requires K-weighting + gating (ITU-R BS.1770), but a simple
    RMS-based estimate is good enough for our normalisation target and keeps
    dependencies minimal.
    """
    rms = audio.rms
    if rms == 0:
        return -100.0
    return 20 * math.log10(rms / 32768.0)


def _normalize_lufs(audio: "AudioSegment", target: float = TARGET_LUFS) -> "AudioSegment":
    """Adjust gain so the audio sits near *target* LUFS."""
    current = _measure_lufs(audio)
    if current < -60:
        return audio
    diff = target - current
    diff = max(-20, min(20, diff))
    return audio.apply_gain(diff)


def _reduce_noise(audio: "AudioSegment") -> "AudioSegment":
    """Light noise reduction using the noisereduce library.

    Uses a stationary noise profile (good for fans, AC hum, etc.).
    Falls back to the original audio if noisereduce is unavailable.
    """
    if not NOISEREDUCE_AVAILABLE or not NUMPY_AVAILABLE:
        return audio
    try:
        samples, sr = _pydub_to_np(audio)
        reduced = nr.reduce_noise(
            y=samples,
            sr=sr,
            stationary=True,
            prop_decrease=0.6,
            n_fft=1024,
        )
        return _np_to_pydub(reduced, sr)
    except Exception:
        return audio


def _high_shelf_eq(audio: "AudioSegment", gain_db: float = 3.5, cutoff_hz: int = 3000) -> "AudioSegment":
    """Gentle high-shelf boost to lift consonant frequencies (2–5 kHz).

    This compensates for muffled speech where sibilants (S, Sh, Th) and
    plosives are under-represented, which is typical for recordings with
    Indian regional accents captured on laptop microphones.

    Implementation: pydub's low_pass_filter gives us the low band; we boost
    the complement (high band) and mix back.
    """
    if not PYDUB_AVAILABLE:
        return audio
    try:
        low = audio.low_pass_filter(cutoff_hz)
        high = audio.high_pass_filter(cutoff_hz)
        high = high.apply_gain(gain_db)
        return low.overlay(high)
    except Exception:
        return audio


# ── public API ───────────────────────────────────────────────────────

def convert_to_wav(audio_path: str) -> str:
    """Convert any supported format (webm, ogg, mp3, etc.) to 16-bit PCM mono WAV at 16 kHz."""
    if not PYDUB_AVAILABLE:
        return audio_path
    try:
        audio = AudioSegment.from_file(audio_path)
        temp_dir = tempfile.mkdtemp()
        out_path = os.path.join(temp_dir, f"{uuid.uuid4().hex}.wav")
        audio = (
            audio.set_frame_rate(WAV_SAMPLE_RATE)
            .set_channels(WAV_CHANNELS)
            .set_sample_width(WAV_SAMPLE_WIDTH)
        )
        audio.export(out_path, format="wav")
        return out_path
    except Exception:
        return audio_path


def enhance_audio(audio_path: str) -> str:
    """Full enhancement pipeline: normalize → denoise → EQ boost → 16 kHz mono WAV.

    Returns the path to the enhanced WAV file (or the original path on failure).
    """
    if not PYDUB_AVAILABLE:
        return audio_path
    try:
        audio = AudioSegment.from_file(audio_path)

        # 1. Convert to 16-bit PCM 16 kHz mono so all subsequent processing is consistent.
        audio = (
            audio.set_frame_rate(WAV_SAMPLE_RATE)
            .set_channels(WAV_CHANNELS)
            .set_sample_width(WAV_SAMPLE_WIDTH)
        )

        # 2. Normalize volume to -16 LUFS so quiet recordings are amplified
        #    and loud ones are tamed before noise reduction.
        audio = _normalize_lufs(audio, TARGET_LUFS)

        # 3. Light noise reduction — removes steady-state hum/hiss.
        audio = _reduce_noise(audio)

        # 4. Gentle high-shelf EQ boost (3 kHz+, +3.5 dB) to recover
        #    consonant clarity lost to muffled speech or laptop mics.
        audio = _high_shelf_eq(audio, gain_db=3.5, cutoff_hz=3000)

        temp_dir = tempfile.mkdtemp()
        out_path = os.path.join(temp_dir, f"enhanced_{uuid.uuid4().hex}.wav")
        audio.export(out_path, format="wav")  # already 16-bit from set_sample_width above
        return out_path
    except Exception as e:
        print(f"[VoiceForge] audio enhancement failed, using original: {e}")
        return audio_path


def remove_silence(
    audio_path: str,
    silence_thresh: int = -42,
    min_silence_len: int = 700,
    keep_silence: int = 400,
):
    """Trim long silence stretches from audio to reduce STT cost/latency."""
    if not PYDUB_AVAILABLE:
        return audio_path, None

    try:
        audio = AudioSegment.from_file(audio_path)
        original_duration = len(audio) / 1000.0

        nonsilent_ranges = detect_nonsilent(
            audio,
            min_silence_len=min_silence_len,
            silence_thresh=silence_thresh,
            seek_step=10,
        )

        if not nonsilent_ranges:
            return audio_path, {
                "original_duration": round(original_duration, 1),
                "processed_duration": round(original_duration, 1),
                "saved_percent": 0,
                "warning": "No speech detected — sending original audio",
            }

        chunks = []
        for start, end in nonsilent_ranges:
            padded_start = max(0, start - keep_silence)
            padded_end = min(len(audio), end + keep_silence)
            chunks.append(audio[padded_start:padded_end])

        if not chunks:
            return audio_path, None

        silence_bridge = AudioSegment.silent(duration=keep_silence)
        processed = chunks[0]
        for chunk in chunks[1:]:
            processed = processed + silence_bridge + chunk

        processed_duration = len(processed) / 1000.0
        saved_percent = (
            round((1 - processed_duration / original_duration) * 100)
            if original_duration > 0
            else 0
        )

        if saved_percent < 5:
            return audio_path, {
                "original_duration": round(original_duration, 1),
                "processed_duration": round(processed_duration, 1),
                "saved_percent": saved_percent,
            }

        # 16-bit PCM mono 16 kHz for STT
        processed = (
            processed.set_frame_rate(WAV_SAMPLE_RATE)
            .set_channels(WAV_CHANNELS)
            .set_sample_width(WAV_SAMPLE_WIDTH)
        )
        temp_dir = tempfile.mkdtemp()
        out_path = os.path.join(temp_dir, f"{uuid.uuid4().hex}.wav")
        processed.export(out_path, format="wav")

        stats = {
            "original_duration": round(original_duration, 1),
            "processed_duration": round(processed_duration, 1),
            "saved_percent": saved_percent,
        }
        return out_path, stats

    except Exception:
        return audio_path, None
