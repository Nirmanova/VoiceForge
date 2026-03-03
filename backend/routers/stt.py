import asyncio
import json
import os
import sys
import uuid
import tempfile
from fastapi import APIRouter, UploadFile, File, Form, Body
from fastapi.responses import JSONResponse
from services.stt import sarvam, elevenlabs, openai_stt, gemini_stt, groq_stt, local_whisper, indic_whisper
from services.audio_processor import convert_to_wav, remove_silence, enhance_audio
from services.post_processor import smart_post_process
from services.language_map import map_language
from services.stt_merge import (
    STTResult,
    MergeResult,
    merge_transcripts,
    confidence_from_provider_result,
    composite_confidence,
    LLM_MERGE_SYSTEM_PROMPT,
    build_llm_merge_user_message,
)
from services.llm import groq, openai_llm, gemini_llm, claude
import logging

logger = logging.getLogger(__name__)

router = APIRouter()


def _cleanup_paths(paths: list[str]):
    for path in paths:
        try:
            if path and os.path.exists(path):
                os.remove(path)
                parent = os.path.dirname(path)
                if parent and os.path.isdir(parent):
                    try:
                        os.rmdir(parent)
                    except OSError:
                        pass
        except OSError:
            pass


@router.post("/transcribe")
async def transcribe(
    audio: UploadFile = File(...),
    provider: str = Form("openai"),
    model: str = Form("whisper-1"),
    language: str = Form("en"),
    api_key: str = Form(""),
    dictionary: str = Form("[]"),
    timeout: int = Form(60),
    enhance_audio_quality: str = Form("true"),
    smart_post_processing: str = Form("true"),
    selected_mode: str = Form("clean"),
    silence_sensitivity: str = Form("0.5"),
):
    print(f"[VoiceForge STT] transcribe received: provider={provider}, model={model}, language={language}")

    temp_dir = tempfile.mkdtemp()
    ext = os.path.splitext(audio.filename or "audio.webm")[1] or ".webm"
    safe_filename = f"{uuid.uuid4().hex}{ext}"
    audio_path = os.path.join(temp_dir, safe_filename)

    content = await audio.read()
    with open(audio_path, "wb") as f:
        f.write(content)

    try:
        dict_entries = json.loads(dictionary) if dictionary else []
    except json.JSONDecodeError:
        dict_entries = []

    do_enhance = enhance_audio_quality.lower() in ("true", "1", "yes")
    do_post_process = smart_post_processing.lower() in ("true", "1", "yes")

    # Map the 0-1 slider to silence detection parameters:
    #   0.0 (conservative) → thresh=-50 dB, min_silence=1200 ms, keep=600 ms
    #   0.5 (balanced)     → thresh=-42 dB, min_silence= 700 ms, keep=400 ms
    #   1.0 (aggressive)   → thresh=-35 dB, min_silence= 400 ms, keep=200 ms
    try:
        sens = max(0.0, min(1.0, float(silence_sensitivity)))
    except (ValueError, TypeError):
        sens = 0.5
    sil_thresh = int(-50 + sens * 15)        # -50 to -35
    sil_min_len = int(1200 - sens * 800)      # 1200 to 400
    sil_keep = int(600 - sens * 400)          # 600 to 200

    paths_to_clean: list[str] = [audio_path]

    # ── Audio preprocessing pipeline (applies to ALL providers) ──
    if do_enhance:
        enhanced_path = enhance_audio(audio_path)
        if enhanced_path != audio_path:
            paths_to_clean.append(enhanced_path)
        processed_path = enhanced_path
    else:
        wav_path = convert_to_wav(audio_path)
        if wav_path != audio_path:
            paths_to_clean.append(wav_path)
        processed_path = wav_path

    audio_stats = None
    try:
        silence_result, audio_stats = remove_silence(
            processed_path,
            silence_thresh=sil_thresh,
            min_silence_len=sil_min_len,
            keep_silence=sil_keep,
        )
        if silence_result != processed_path:
            paths_to_clean.append(silence_result)
            processed_path = silence_result
    except Exception:
        audio_stats = None

    try:
        if provider == "sarvam":
            result = await sarvam.transcribe(
                processed_path, model, language, api_key,
                dict_entries, timeout, selected_mode=selected_mode,
            )
        elif provider == "elevenlabs":
            print(f"[VoiceForge STT] calling elevenlabs.transcribe with model={model}, language={language}")
            result = await elevenlabs.transcribe(processed_path, model, language, api_key, dict_entries, timeout)
        elif provider == "openai":
            print(f"[VoiceForge STT] calling openai_stt.transcribe with model={model}, language={language}")
            result = await openai_stt.transcribe(processed_path, model, language, api_key, dict_entries, timeout)
        elif provider == "gemini":
            print(f"[VoiceForge STT] calling gemini_stt.transcribe with model={model}, language={language}")
            result = await gemini_stt.transcribe(processed_path, model, language, api_key, dict_entries, timeout)
        elif provider == "groq":
            print(f"[VoiceForge STT] calling groq_stt.transcribe with model={model}, language={language}")
            result = await groq_stt.transcribe(processed_path, model, language, api_key, dict_entries, timeout)
        elif provider == "local_whisper":
            print(f"[VoiceForge STT] calling local_whisper.transcribe with model={model}, language={language}")
            result = await local_whisper.transcribe(processed_path, model, language, api_key or "", dict_entries, timeout)
        elif provider == "indic_whisper":
            print(f"[VoiceForge STT] calling indic_whisper.transcribe with language={language}")
            result = await indic_whisper.transcribe(processed_path, model, language, api_key or "", dict_entries, timeout)
        else:
            return JSONResponse(
                status_code=400,
                content={"error": f"Unknown provider: {provider}", "transcript": ""}
            )

        # ── Smart post-processing (applies to ALL providers) ──
        if do_post_process and result.get("transcript"):
            result["transcript"] = smart_post_process(result["transcript"], selected_mode)

        if audio_stats:
            result["audio_stats"] = audio_stats

        return result
    except Exception as e:
        return JSONResponse(
            status_code=502,
            content={"error": str(e), "transcript": ""}
        )
    finally:
        _cleanup_paths(paths_to_clean)


@router.post("/transcribe-dual")
async def transcribe_dual(
    audio: UploadFile = File(...),
    primary_provider: str = Form("openai"),
    primary_model: str = Form("whisper-1"),
    primary_language: str = Form("en"),
    primary_api_key: str = Form(""),
    secondary_provider: str = Form("sarvam"),
    secondary_model: str = Form("saaras:v3"),
    secondary_language: str = Form(""),
    secondary_api_key: str = Form(""),
    dictionary: str = Form("[]"),
    timeout: int = Form(60),
    enhance_audio_quality: str = Form("true"),
    smart_post_processing: str = Form("true"),
    selected_mode: str = Form("clean"),
    silence_sensitivity: str = Form("0.5"),
    llm_provider: str = Form(""),
    llm_model: str = Form(""),
    llm_api_key: str = Form(""),
    llm_timeout: int = Form(30),
):
    temp_dir = tempfile.mkdtemp()
    ext = os.path.splitext(audio.filename or "audio.webm")[1] or ".webm"
    safe_filename = f"{uuid.uuid4().hex}{ext}"
    audio_path = os.path.join(temp_dir, safe_filename)

    content = await audio.read()
    with open(audio_path, "wb") as f:
        f.write(content)

    try:
        dict_entries = json.loads(dictionary) if dictionary else []
    except json.JSONDecodeError:
        dict_entries = []

    do_enhance = enhance_audio_quality.lower() in ("true", "1", "yes")
    do_post_process = smart_post_processing.lower() in ("true", "1", "yes")

    try:
        sens = max(0.0, min(1.0, float(silence_sensitivity)))
    except (ValueError, TypeError):
        sens = 0.5
    sil_thresh = int(-50 + sens * 15)
    sil_min_len = int(1200 - sens * 800)
    sil_keep = int(600 - sens * 400)

    paths_to_clean: list[str] = [audio_path]

    # ── Audio preprocessing pipeline (applies to ALL providers) ──
    if do_enhance:
        enhanced_path = enhance_audio(audio_path)
        if enhanced_path != audio_path:
            paths_to_clean.append(enhanced_path)
        processed_path = enhanced_path
    else:
        wav_path = convert_to_wav(audio_path)
        if wav_path != audio_path:
            paths_to_clean.append(wav_path)
        processed_path = wav_path

    audio_stats = None
    try:
        silence_result, audio_stats = remove_silence(
            processed_path,
            silence_thresh=sil_thresh,
            min_silence_len=sil_min_len,
            keep_silence=sil_keep,
        )
        if silence_result != processed_path:
            paths_to_clean.append(silence_result)
            processed_path = silence_result
    except Exception:
        pass

    if not secondary_language:
        secondary_language = map_language(primary_provider, primary_language, secondary_provider)

    providers_map = {
        "sarvam": sarvam,
        "elevenlabs": elevenlabs,
        "openai": openai_stt,
        "gemini": gemini_stt,
        "groq": groq_stt,
        "local_whisper": local_whisper,
        "indic_whisper": indic_whisper,
    }

    async def run_stt(provider_id, model, language, api_key):
        try:
            provider_module = providers_map.get(provider_id)
            if not provider_module:
                return {"error": f"Unknown provider: {provider_id}", "transcript": ""}
            if provider_id == "sarvam":
                result = await provider_module.transcribe(
                    processed_path, model, language, api_key,
                    dict_entries, timeout, selected_mode=selected_mode,
                )
            else:
                result = await provider_module.transcribe(
                    processed_path, model, language, api_key, dict_entries, timeout,
                )
            return result
        except Exception as e:
            return {"error": str(e), "transcript": ""}

    primary_result, secondary_result = await asyncio.gather(
        run_stt(primary_provider, primary_model, primary_language, primary_api_key),
        run_stt(secondary_provider, secondary_model, secondary_language, secondary_api_key),
    )

    primary_transcript = primary_result.get("transcript", "")
    secondary_transcript = secondary_result.get("transcript", "")

    # ── Smart post-processing on each transcript independently ──
    if do_post_process:
        if primary_transcript:
            primary_transcript = smart_post_process(primary_transcript, selected_mode)
        if secondary_transcript:
            secondary_transcript = smart_post_process(secondary_transcript, selected_mode)

    # ── Confidence-score-aware consensus merge ──
    primary_conf = confidence_from_provider_result(primary_provider, primary_result)
    secondary_conf = confidence_from_provider_result(secondary_provider, secondary_result)
    stt_results = [
        STTResult(transcript=primary_transcript, confidence=primary_conf, provider=primary_provider),
        STTResult(transcript=secondary_transcript, confidence=secondary_conf, provider=secondary_provider),
    ]
    merge_result = merge_transcripts(stt_results)

    # If LLM merge path and client provided LLM params, run merge in backend
    if merge_result.path == "llm_merge" and llm_provider and llm_api_key:
        try:
            user_message = build_llm_merge_user_message(
                [r for r in stt_results if r.transcript.strip()]
            )
            if not user_message.strip():
                merge_result = MergeResult(
                    transcript=primary_transcript or secondary_transcript,
                    confidence=merge_result.confidence,
                    path="fast_path",
                    sources_used=merge_result.sources_used,
                )
            else:
                system_prompt = LLM_MERGE_SYSTEM_PROMPT
                if llm_provider == "groq":
                    llm_out = await groq.process(user_message, llm_model or "llama-3.3-70b-versatile", system_prompt, llm_api_key, llm_timeout)
                elif llm_provider == "openai":
                    llm_out = await openai_llm.process(user_message, llm_model or "gpt-4o-mini", system_prompt, llm_api_key, llm_timeout)
                elif llm_provider == "gemini":
                    llm_out = await gemini_llm.process(user_message, llm_model or "gemini-2.0-flash", system_prompt, llm_api_key, llm_timeout)
                elif llm_provider == "anthropic":
                    llm_out = await claude.process(user_message, llm_model or "claude-3-haiku-20240307", system_prompt, llm_api_key, llm_timeout)
                else:
                    llm_out = {"processed_text": primary_transcript or secondary_transcript, "usage": None}
                merged_text = (llm_out.get("processed_text") or "").strip()
                if not merged_text:
                    merged_text = primary_transcript or secondary_transcript
                conf = composite_confidence(
                    [r for r in stt_results if r.transcript.strip()],
                    merged_text,
                )
                merge_result = MergeResult(
                    transcript=merged_text,
                    confidence=conf,
                    path="llm_merge",
                    sources_used=merge_result.sources_used,
                )
        except Exception as e:
            logger.exception("LLM merge failed")
            merge_result = MergeResult(
                transcript=primary_transcript or secondary_transcript,
                confidence=primary_conf if primary_transcript else secondary_conf,
                path="fast_path",
                sources_used=merge_result.sources_used,
            )

    response = {
        "primary_transcript": primary_transcript,
        "secondary_transcript": secondary_transcript,
        "primary_provider": primary_provider,
        "secondary_provider": secondary_provider,
        "primary_error": primary_result.get("error"),
        "secondary_error": secondary_result.get("error"),
        "speakers": primary_result.get("speakers", []) or secondary_result.get("speakers", []),
        "merged_transcript": merge_result.transcript,
        "merge_path": merge_result.path,
        "merge_confidence": merge_result.confidence,
        "sources_used": merge_result.sources_used,
    }

    if audio_stats:
        response["audio_stats"] = audio_stats

    _cleanup_paths(paths_to_clean)
    return response


# ── In-app download/install for Local Whisper and IndicWhisper (no terminal commands) ──

async def _run_pip_install(packages: list[str], timeout: int = 300) -> tuple[bool, str]:
    """Run pip install with current Python. Returns (success, message)."""
    try:
        proc = await asyncio.create_subprocess_exec(
            sys.executable, "-m", "pip", "install", "--quiet", *packages,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=timeout)
        if proc.returncode != 0:
            err = (stderr or stdout or b"").decode("utf-8", errors="replace").strip()
            return False, err or f"pip exited with code {proc.returncode}"
        return True, "Packages installed."
    except asyncio.TimeoutError:
        return False, "Installation timed out."
    except FileNotFoundError:
        return False, "pip not found. Run the app with Python (e.g. from source) to use in-app install."
    except Exception as e:
        return False, str(e)


async def _download_local_whisper_model(model: str, timeout: int = 600) -> tuple[bool, str]:
    """Trigger model download by loading WhisperModel in a subprocess."""
    try:
        proc = await asyncio.create_subprocess_exec(
            sys.executable, "-c",
            f"from faster_whisper import WhisperModel; WhisperModel({repr(model)}, download_root=None)",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        _, stderr = await asyncio.wait_for(proc.communicate(), timeout=timeout)
        if proc.returncode != 0:
            err = (stderr or b"").decode("utf-8", errors="replace").strip()
            return False, err or f"Model download failed (code {proc.returncode})"
        return True, f"Model '{model}' downloaded."
    except asyncio.TimeoutError:
        return False, "Model download timed out."
    except Exception as e:
        return False, str(e)


async def _download_indic_whisper_model(timeout: int = 600) -> tuple[bool, str]:
    """Trigger IndicWhisper model download by loading pipeline in a subprocess."""
    try:
        proc = await asyncio.create_subprocess_exec(
            sys.executable, "-c",
            (
                "from transformers import pipeline; "
                'pipeline("automatic-speech-recognition", model="parthiv11/indic_whisper_nodcil", chunk_length_s=30)'
            ),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        _, stderr = await asyncio.wait_for(proc.communicate(), timeout=timeout)
        if proc.returncode != 0:
            err = (stderr or b"").decode("utf-8", errors="replace").strip()
            return False, err or "Model download failed."
        return True, "IndicWhisper model downloaded."
    except asyncio.TimeoutError:
        return False, "Model download timed out."
    except Exception as e:
        return False, str(e)


@router.post("/install-local-whisper")
async def install_local_whisper(body: dict | None = Body(None)):
    """Install faster-whisper and download the chosen model. No terminal commands needed. Restart app after install."""
    model = (body or {}).get("model", "tiny")
    # Step 1: pip install
    ok, msg = await _run_pip_install(["faster-whisper"])
    if not ok:
        return JSONResponse(status_code=502, content={"success": False, "message": msg, "restart_required": False})
    # Step 2: download model
    ok2, msg2 = await _download_local_whisper_model(model)
    if not ok2:
        return JSONResponse(
            status_code=502,
            content={
                "success": False,
                "message": f"Packages installed but model download failed: {msg2}",
                "restart_required": True,
            },
        )
    return {
        "success": True,
        "message": f"Local Whisper and model '{model}' are ready. Restart VoiceForge to use them.",
        "restart_required": True,
    }


@router.post("/install-indic-whisper")
async def install_indic_whisper():
    """Install transformers + torch and download IndicWhisper model. No terminal commands needed. Restart app after install."""
    ok, msg = await _run_pip_install(["transformers", "torch", "sentencepiece"], timeout=400)
    if not ok:
        return JSONResponse(status_code=502, content={"success": False, "message": msg, "restart_required": False})
    ok2, msg2 = await _download_indic_whisper_model()
    if not ok2:
        return JSONResponse(
            status_code=502,
            content={
                "success": False,
                "message": f"Packages installed but model download failed: {msg2}",
                "restart_required": True,
            },
        )
    return {
        "success": True,
        "message": "IndicWhisper is ready. Restart VoiceForge to use it.",
        "restart_required": True,
    }
