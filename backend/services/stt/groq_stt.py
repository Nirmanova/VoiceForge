import httpx
from services.http_utils import request_with_retry


async def transcribe(
    audio_path: str,
    model: str,
    language: str,
    api_key: str,
    dictionary: list | None = None,
    timeout: int = 60,
):
    if dictionary is None:
        dictionary = []
    mime_type = "audio/wav" if audio_path.lower().endswith(".wav") else "audio/webm"
    with open(audio_path, "rb") as f:
        file_bytes = f.read()

    prompt_parts = []
    if language in ("en", "en-IN"):
        prompt_parts.append("Indian English accent.")
    if dictionary:
        words = [d.get("word", "") for d in dictionary if d.get("word")]
        if words:
            prompt_parts.append("Vocabulary: " + ", ".join(words))
    prompt = " ".join(prompt_parts).strip()
    api_language = "en" if language == "en-IN" else language
    if api_language in ("auto", ""):
        api_language = None

    async with httpx.AsyncClient(timeout=timeout) as client:
        files = {"file": ("audio.wav", file_bytes, mime_type)}
        data = {"model": model, "response_format": "verbose_json"}
        if api_language:
            data["language"] = api_language
        if prompt:
            data["prompt"] = prompt
        resp = await request_with_retry(
            client,
            "post",
            "https://api.groq.com/openai/v1/audio/transcriptions",
            headers={"Authorization": f"Bearer {api_key}"},
            files=files,
            data=data,
        )

    if resp.status_code != 200:
        raise Exception(f"Groq STT error: {resp.status_code} - {resp.text}")

    result = resp.json()
    segments = [
        {"start": s.get("start", 0), "end": s.get("end", 0), "text": s.get("text", "")}
        for s in result.get("segments", [])
    ]
    return {
        "transcript": result.get("text", ""),
        "segments": segments,
        "speakers": [],
        "confidence": None,
    }
