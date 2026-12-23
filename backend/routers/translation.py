import logging

from fastapi import APIRouter, HTTPException
from schemas import (
    TranslateRequest,
    TranslateResponse,
    BatchTranslateRequest,
    BatchTranslateResponse,
)
from services.translation_service import translate_text, translate_batch

logger = logging.getLogger(__name__)

router = APIRouter()


@router.post("/translate", response_model=TranslateResponse)
def translate(request: TranslateRequest):
    try:
        return translate_text(
            request.text,
            request.target_lang
        )

    except HTTPException:
        raise

    except Exception as exc:
        logger.exception("Translation route failed")
        raise HTTPException(
            status_code=500,
            detail="Unexpected translation server error."
        ) from exc
@router.post("/translate/batch", response_model=BatchTranslateResponse)
def translate_batch_route(request: BatchTranslateRequest):
    try:
        translations = translate_batch(
            request.texts,
            request.target_lang
        )

        return BatchTranslateResponse(
            translations=translations
        )

    except HTTPException:
        raise

    except Exception as exc:
        logger.exception("Batch translation route failed")
        raise HTTPException(
            status_code=503,
            detail="Batch translation service temporarily unavailable."
        ) from exc