import httpx
from services.http_utils import request_with_retry


async def transcribe(audio_path: str, model: str, language: str, api_key: str, dictionary: list = [], timeout: int = 60):
    # OpenAI only accepts ISO-639-1 (e.g. "en"). Use "en" for "en-IN" and hint via prompt.
    api_language = "en" if language == "en-IN" else language

    prompt_parts = []
    if language == "en-IN":
        prompt_parts.append("Indian English accent. Transcribe intended meaning; R may sound like L, S like sh.")
    if dictionary:
        words = [d.get("word", "") for d in dictionary if d.get("word")]
        if words:
            prompt_parts.append("Vocabulary: " + ", ".join(words))
    prompt = " ".join(prompt_parts).strip() if prompt_parts else ""

    with open(audio_path, "rb") as f:
        file_bytes = f.read()

    async with httpx.AsyncClient(timeout=timeout) as client:
        files = {"file": ("audio.webm", file_bytes, "audio/webm")}
        data = {
            "model": model,
            "response_format": "verbose_json",
        }
        if api_language and api_language != "auto":
            data["language"] = api_language
        if prompt:
            data["prompt"] = prompt

        resp = await request_with_retry(client, "post",
            "https://api.openai.com/v1/audio/transcriptions",
            headers={"Authorization": f"Bearer {api_key}"},
            files=files,
            data=data,
        )

    if resp.status_code != 200:
        raise Exception(f"OpenAI STT error: {resp.status_code} - {resp.text}")

    result = resp.json()
    segments = []
    if "segments" in result:
        segments = [
            {"start": s.get("start", 0), "end": s.get("end", 0), "text": s.get("text", "")}
            for s in result["segments"]
        ]

    return {
        "transcript": result.get("text", ""),
        "segments": segments,
        "speakers": [],
        "confidence": None,
    }
