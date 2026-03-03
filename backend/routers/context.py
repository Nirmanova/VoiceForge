"""
Context analysis endpoint — accepts app context + optional screenshot,
returns extracted screen text (OCR) for prompt enrichment.
"""

import asyncio
import logging

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from services.context_analyzer import extract_text_from_image, is_ocr_available

logger = logging.getLogger("voiceforge.context")
router = APIRouter()


class ContextRequest(BaseModel):
    app_name: str | None = None
    window_title: str | None = None
    is_browser: bool = False
    image_base64: str | None = None


@router.post("/analyze")
async def analyze_context(req: ContextRequest):
    screen_text = ""

    if req.image_base64:
        if not is_ocr_available():
            return JSONResponse(content={
                "screen_text": "",
                "ocr_available": False,
                "message": "pytesseract not installed — install with: pip install pytesseract Pillow",
            })

        # Run CPU-bound OCR in a thread so the event loop doesn't block (avoids STT timeouts).
        try:
            screen_text = await asyncio.to_thread(extract_text_from_image, req.image_base64)
        except Exception as e:
            logger.warning("Context OCR failed: %s", e)
            screen_text = ""

    return {
        "screen_text": screen_text,
        "ocr_available": is_ocr_available(),
    }
