import base64
import httpx
from services.http_utils import request_with_retry


async def transcribe(audio_path: str, model: str, language: str, api_key: str, dictionary: list = [], timeout: int = 60):
    with open(audio_path, "rb") as f:
        audio_data = base64.b64encode(f.read()).decode("utf-8")

    mime_type = "audio/webm"
    if audio_path.endswith(".wav"):
        mime_type = "audio/wav"
    elif audio_path.endswith(".mp3"):
        mime_type = "audio/mp3"

    prompt = "Transcribe this audio verbatim."
    if dictionary:
        words = [d.get("word", "") for d in dictionary if d.get("word")]
        prompt += f" Use these exact spellings: {', '.join(words)}."

    payload = {
        "contents": [
            {
                "parts": [
                    {"inlineData": {"mimeType": mime_type, "data": audio_data}},
                    {"text": prompt},
                ]
            }
        ]
    }

    async with httpx.AsyncClient(timeout=timeout) as client:
        resp = await request_with_retry(client, "post",
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}",
            json=payload,
        )

    if resp.status_code != 200:
        raise Exception(f"Gemini STT error: {resp.status_code} - {resp.text}")

    result = resp.json()
    text = ""
    try:
        text = result["candidates"][0]["content"]["parts"][0]["text"]
    except (KeyError, IndexError):
        text = ""

    return {
        "transcript": text,
        "segments": [],
        "speakers": [],
        "confidence": None,
    }
