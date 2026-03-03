"""
Context analyzer — extracts visible text from a screenshot (OCR)
and builds an enhanced context string for LLM prompts.

OCR is optional: if pytesseract (+ Tesseract binary) is not installed,
the endpoint still works — it just returns the app context without screen text.
"""

import base64
import io
import logging

logger = logging.getLogger("voiceforge.context")

_ocr_available = False
try:
    from PIL import Image
    import pytesseract
    _ocr_available = True
except ImportError:
    logger.info("pytesseract/Pillow not installed — OCR features disabled. "
                "Install with: pip install pytesseract Pillow  (and Tesseract binary)")


def is_ocr_available() -> bool:
    return _ocr_available


def extract_text_from_image(image_base64: str) -> str:
    """Run OCR on a base64-encoded JPEG and return the recognised text."""
    if not _ocr_available:
        return ""
    try:
        img_bytes = base64.b64decode(image_base64)
        img = Image.open(io.BytesIO(img_bytes))

        # Convert to RGB if needed (JPEG should already be RGB)
        if img.mode != "RGB":
            img = img.convert("RGB")

        text: str = pytesseract.image_to_string(img, lang="eng")
        return text.strip()
    except Exception as e:
        logger.warning("OCR extraction failed: %s", e)
        return ""


def build_context_summary(
    app_name: str | None = None,
    window_title: str | None = None,
    is_browser: bool = False,
    screen_text: str | None = None,
) -> str:
    """Build a plain-text context summary for LLM prompt injection."""
    parts: list[str] = []

    if app_name:
        parts.append(f"Active app: {app_name}")
    if window_title:
        parts.append(f"Window: {window_title}")
    if is_browser:
        parts.append("(web browser)")
    if screen_text and screen_text.strip():
        trimmed = screen_text[:2000] + ("…" if len(screen_text) > 2000 else "")
        parts.append(f"Visible text: {trimmed}")

    return " | ".join(parts)
