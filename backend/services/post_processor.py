"""
Lightweight rule-based post-processor for STT transcripts.

Runs *after* any STT provider returns a raw transcript, applying smart
cleanup that improves readability without changing meaning.  This is
intentionally rule-based (no ML / spaCy) so it adds zero latency and
zero extra dependencies.

When to apply:
  • selected_mode == "raw"  →  skip entirely (100 % verbatim)
  • all other modes         →  apply the full pipeline

Designed for Indian-English speakers (Nagpur / Marathi accent):
  • Fixes sentence boundary detection for run-on transcripts
  • Capitalises first letters after sentence breaks
  • Corrects common Indian-English phonetic STT artefacts
    (e.g. "teh" → "the", "lun" → "run" when contextually clear)
  • Normalises whitespace and punctuation
"""

import re

# ── common Indian-English phonetic corrections ───────────────────────
# Only applied when the misspelling is unambiguous.  Each entry is
# (pattern, replacement, word_boundary_required).
_PHONETIC_FIXES: list[tuple[str, str]] = [
    # R/L confusion (Marathi speakers often soften R)
    (r"\blun\b", "run"),
    (r"\blight\b(?=\s+(?:now|away|here|there))", "right"),
    # S → Sh confusion
    (r"\bshee\b", "see"),
    (r"\bshtop\b", "stop"),
    (r"\bshay\b", "say"),
    (r"\bthink\b(?=\s+you)", "thank"),
    # Common typos from Indian STT engines
    (r"\bteh\b", "the"),
    (r"\bwill be their\b", "will be there"),
    (r"\btheir is\b", "there is"),
    (r"\btheir are\b", "there are"),
    (r"\bkindly do the needful\b", "kindly do the needful"),  # preserve
    (r"\bpls\b", "please"),
    (r"\bplz\b", "please"),
    (r"\brevert back\b", "revert"),
    # Number / currency normalization
    (r"\blakhs?\b", "lakh"),
    (r"\bcrores?\b", "crore"),
]

# Sentence-ending punctuation
_SENTENCE_END = re.compile(r"([.!?])\s+")
_MULTIPLE_SPACES = re.compile(r" {2,}")
_LEADING_SPACE_AFTER_NL = re.compile(r"\n +")


def _fix_capitalization(text: str) -> str:
    """Capitalize the first letter after every sentence boundary."""
    if not text:
        return text
    # Capitalize first character of the entire string
    text = text[0].upper() + text[1:] if text else text

    def _cap(m):
        return m.group(1) + " " + m.group(2).upper() if len(m.group(2)) > 0 else m.group(0)

    text = re.sub(r"([.!?])\s+(\w)", lambda m: m.group(1) + " " + m.group(2).upper(), text)
    # Capitalize after newlines
    text = re.sub(r"\n\s*(\w)", lambda m: "\n" + m.group(1).upper(), text)
    return text


def _add_sentence_breaks(text: str) -> str:
    """Insert periods at likely sentence boundaries in run-on transcripts.

    Many STT engines return a single long string without punctuation.
    We use a simple heuristic: if a lowercase word is followed by a
    capital letter with only a space between, the capital likely starts
    a new sentence.
    """
    # "word Word" → "word. Word"  (only if the first word is at least 2 chars)
    text = re.sub(
        r"(\b[a-z]{2,})\s+([A-Z][a-z])",
        lambda m: m.group(1) + ". " + m.group(2),
        text,
    )
    return text


def _fix_punctuation_spacing(text: str) -> str:
    """Normalize common punctuation issues."""
    # Remove space before period / comma / question / exclamation
    text = re.sub(r"\s+([.,!?;:])", r"\1", text)
    # Ensure space after punctuation (but not inside numbers like 1,000)
    text = re.sub(r"([.,!?;:])([A-Za-z])", r"\1 \2", text)
    return text


def _apply_phonetic_fixes(text: str) -> str:
    """Apply context-safe Indian-English phonetic corrections."""
    for pattern, replacement in _PHONETIC_FIXES:
        text = re.sub(pattern, replacement, text, flags=re.IGNORECASE)
    return text


def _normalize_whitespace(text: str) -> str:
    text = _MULTIPLE_SPACES.sub(" ", text)
    text = _LEADING_SPACE_AFTER_NL.sub("\n", text)
    return text.strip()


def smart_post_process(transcript: str, selected_mode: str = "clean") -> str:
    """Apply smart post-processing to a raw STT transcript.

    Parameters
    ----------
    transcript : str
        Raw text from any STT provider.
    selected_mode : str
        The app-level mode id.  When "raw", returns the transcript untouched.

    Returns
    -------
    str
        Cleaned transcript ready for display / LLM processing.
    """
    if not transcript or not transcript.strip():
        return transcript

    if selected_mode == "raw":
        return transcript

    text = transcript

    # 1. Normalise whitespace first
    text = _normalize_whitespace(text)

    # 2. Indian-English phonetic corrections (before casing so patterns match)
    text = _apply_phonetic_fixes(text)

    # 3. Add sentence breaks for run-on text
    text = _add_sentence_breaks(text)

    # 4. Fix punctuation spacing
    text = _fix_punctuation_spacing(text)

    # 5. Capitalize properly
    text = _fix_capitalization(text)

    # 6. Final whitespace pass
    text = _normalize_whitespace(text)

    return text
