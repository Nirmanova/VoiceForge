from fastapi import APIRouter
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from typing import Optional
from services.llm import groq, openai_llm, gemini_llm, claude

router = APIRouter()


class LLMRequest(BaseModel):
    text: str
    provider: str = "groq"
    model: str = "llama-3.3-70b-versatile"
    system_prompt: str = ""
    api_key: str = ""
    dictionary: list = []
    timeout: int = 30


@router.post("/process")
async def process(req: LLMRequest):
    if req.system_prompt == "":
        return {"processed_text": req.text, "usage": None}

    dict_context = ""
    if req.dictionary:
        words = [
            f"'{d.get('word', '')}'" + (f" (pronounced: {d['pronunciation']})" if d.get('pronunciation') else "")
            for d in req.dictionary
        ]
        dict_context = f"\n\nCustom vocabulary — always use these exact spellings when you encounter these words: {', '.join(words)}"

    system_prompt = req.system_prompt.replace("{{dictionary}}", dict_context)

    try:
        if req.provider == "groq":
            result = await groq.process(req.text, req.model, system_prompt, req.api_key, req.timeout)
        elif req.provider == "openai":
            result = await openai_llm.process(req.text, req.model, system_prompt, req.api_key, req.timeout)
        elif req.provider == "gemini":
            result = await gemini_llm.process(req.text, req.model, system_prompt, req.api_key, req.timeout)
        elif req.provider == "anthropic":
            result = await claude.process(req.text, req.model, system_prompt, req.api_key, req.timeout)
        else:
            return JSONResponse(
                status_code=400,
                content={"error": f"Unknown provider: {req.provider}", "processed_text": req.text, "fallback": True}
            )

        return result
    except Exception as e:
        return JSONResponse(
            status_code=502,
            content={"error": str(e), "processed_text": req.text, "fallback": True}
        )
