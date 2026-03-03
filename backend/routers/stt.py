import asyncio
import json
import os
import uuid
import tempfile
from fastapi import APIRouter, UploadFile, File, Form
from fastapi.responses import JSONResponse
from services.stt import sarvam, elevenlabs, openai_stt, gemini_stt
from services.audio_processor import convert_to_wav, remove_silence, enhance_audio
from services.post_processor import smart_post_process
from services.language_map import map_language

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
    safe_filename = f"{uuid.uuid4().hex}.webm"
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
):
    temp_dir = tempfile.mkdtemp()
    safe_filename = f"{uuid.uuid4().hex}.webm"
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

    response = {
        "primary_transcript": primary_transcript,
        "secondary_transcript": secondary_transcript,
        "primary_provider": primary_provider,
        "secondary_provider": secondary_provider,
        "primary_error": primary_result.get("error"),
        "secondary_error": secondary_result.get("error"),
        "speakers": primary_result.get("speakers", []) or secondary_result.get("speakers", []),
    }

    if audio_stats:
        response["audio_stats"] = audio_stats

    _cleanup_paths(paths_to_clean)
    return response
