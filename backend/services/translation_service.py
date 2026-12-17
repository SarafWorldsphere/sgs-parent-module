
import os
import logging
import threading
import httpx

from collections import OrderedDict
from fastapi import HTTPException
from schemas import TranslateResponse
from concurrent.futures import ThreadPoolExecutor

logger = logging.getLogger(__name__)

SUPPORTED_LANGUAGES = {
    "te": "Telugu",
    "hi": "Hindi",
}

AI_TRANSLATE_URL = os.getenv("AI_TRANSLATE_URL", "").strip()
AI_TIMEOUT = 30.0

_translation_cache = OrderedDict()
CACHE_LIMIT = 2000
_cache_lock = threading.Lock()


def translate_text(text: str, target_lang: str) -> TranslateResponse:

    if not text or not text.strip():
        return TranslateResponse(
            translated_text=text,
            original_text=text
        )

    target_language = SUPPORTED_LANGUAGES.get(target_lang)

    if not target_language:
        raise HTTPException(
            status_code=400,
            detail="Unsupported language. Use te or hi."
        )

    if not AI_TRANSLATE_URL:
        logger.error("AI_TRANSLATE_URL is not configured.")
        raise HTTPException(
            status_code=503,
            detail="Translation service is not configured."
        )

    cache_key = (target_lang, text.strip())

    with _cache_lock:
        cached = _translation_cache.get(cache_key)

        if cached is not None:
            _translation_cache.move_to_end(cache_key)
            return TranslateResponse(
                translated_text=cached,
                original_text=text
            )

    try:
        response = httpx.post(
            AI_TRANSLATE_URL,
            json={
                "text": text,
                "targetLanguage": target_language
            },
            headers={
                "Content-Type": "application/json"
            },
            timeout=AI_TIMEOUT
        )

        response.raise_for_status()

        result = response.json()
        translated = result.get("translation")

        if not isinstance(translated, str) or not translated.strip():
            raise ValueError("AI service returned an empty translation.")

        translated = translated.strip()

        with _cache_lock:
            _translation_cache[cache_key] = translated
            _translation_cache.move_to_end(cache_key)

            while len(_translation_cache) > CACHE_LIMIT:
                _translation_cache.popitem(last=False)

        return TranslateResponse(
            translated_text=translated,
            original_text=text
        )

    except httpx.TimeoutException as exc:
        logger.error("AI translation request timed out.")
        raise HTTPException(
            status_code=503,
            detail="Translation service timed out. Please try again."
        ) from exc

    except httpx.HTTPStatusError as exc:
        logger.error(
            "AI translation service returned HTTP %s.",
            exc.response.status_code
        )
        raise HTTPException(
            status_code=503,
            detail="Translation service temporarily unavailable."
        ) from exc

    except (httpx.RequestError, ValueError, TypeError) as exc:
        logger.exception("AI translation request failed.")
        raise HTTPException(
            status_code=503,
            detail="Translation service temporarily unavailable."
        ) from exc

    except Exception as exc:
        logger.exception("Unexpected translation error.")
        raise HTTPException(
            status_code=503,
            detail="Translation service temporarily unavailable."
        ) from exc
def translate_batch(texts: list[str], target_lang: str) -> list[str]:

    if target_lang not in SUPPORTED_LANGUAGES:
        raise HTTPException(
            status_code=400,
            detail="Unsupported language. Use te or hi."
        )

    if not texts:
        return []

    max_workers = min(5, len(texts))

    try:
        with ThreadPoolExecutor(max_workers=max_workers) as executor:
            results = list(
                executor.map(
                    lambda text: translate_text(text, target_lang).translated_text,
                    texts
                )
            )

        return results

    except HTTPException:
        raise

    except Exception as exc:
        logger.exception("Batch translation failed.")
        raise HTTPException(
            status_code=503,
            detail="Batch translation service temporarily unavailable."
        ) from exc