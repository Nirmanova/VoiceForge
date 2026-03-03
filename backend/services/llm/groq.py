import httpx
from services.http_utils import request_with_retry


async def process(text: str, model: str, system_prompt: str, api_key: str, timeout: int = 30):
    async with httpx.AsyncClient(timeout=timeout) as client:
        resp = await request_with_retry(client, "post",
            "https://api.groq.com/openai/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": text},
                ],
                "temperature": 0.3,
                "max_tokens": 4096,
            },
        )

    if resp.status_code != 200:
        raise Exception(f"Groq API error: {resp.status_code} - {resp.text}")

    result = resp.json()
    processed = result["choices"][0]["message"]["content"]
    usage = result.get("usage", {})

    return {
        "processed_text": processed,
        "usage": {
            "prompt_tokens": usage.get("prompt_tokens", 0),
            "completion_tokens": usage.get("completion_tokens", 0),
        },
    }
