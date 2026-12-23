"""
/auth — how the login portal hands a parent to this dashboard.

  POST /auth/sso-token   login portal -> us. Shared-secret protected. Email/phone in,
                         signed token out. The portal puts the token in the
                         redirect URL.
  GET  /auth/me          dashboard -> us. Bearer token in, parent identity out.
                         The dashboard calls this on load to learn who it is
                         serving instead of trusting localStorage.
"""

import logging
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, model_validator
from sqlalchemy import func
from sqlalchemy.orm import Session

from auth import SSO_SECRET, create_parent_token, get_current_parent
from database import get_db
from models import ParentMaster, ParentStudentMap, StudentMaster

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["Auth"])


class SSOTokenRequest(BaseModel):
    email: Optional[str] = None
    phone: Optional[str] = None
    student_id: Optional[int] = None
    role: Optional[str] = None

    @model_validator(mode="after")
    def _needs_one_identifier(self):
        if not self.email and not self.phone:
            raise ValueError("Either email or phone is required")
        return self


class SSOTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    parent_id: int
    full_name: Optional[str] = None


class MeResponse(BaseModel):
    parent_id: int
    full_name: Optional[str] = None
    email: Optional[str] = None


def _disambiguate_parents(
    db: Session,
    candidates: List[ParentMaster],
    student_id: Optional[int],
    identifier: str,
) -> ParentMaster:
    if len(candidates) == 1:
        return candidates[0]

    candidate_ids = [p.parent_id for p in candidates]

    # 1. If the portal passed student_id, pick the parent mapped to that child
    if student_id is not None:
        mapped_for_student = {
            row[0]
            for row in db.query(ParentStudentMap.parent_id)
            .filter(
                ParentStudentMap.parent_id.in_(candidate_ids),
                ParentStudentMap.student_id == student_id,
            )
            .all()
        }
        matched = [p for p in candidates if p.parent_id in mapped_for_student]
        if len(matched) == 1:
            return matched[0]

    # 2. Prefer parent rows that actually have at least one active mapped child
    active_parent_ids = {
        row[0]
        for row in db.query(ParentStudentMap.parent_id)
        .join(StudentMaster, StudentMaster.student_id == ParentStudentMap.student_id)
        .filter(
            ParentStudentMap.parent_id.in_(candidate_ids),
            StudentMaster.is_active == True,
            StudentMaster.record_status == "Active",
        )
        .all()
    }
    active_candidates = [p for p in candidates if p.parent_id in active_parent_ids]
    if len(active_candidates) == 1:
        return active_candidates[0]

    # 3. Refuse to guess between two active parent accounts sharing an identifier
    logger.warning(
        "[auth/sso-token] ambiguous %s matched parent_ids=%s",
        identifier,
        candidate_ids,
    )
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail=(
            "Multiple parent accounts are registered with this phone/email. "
            "Please log in using your unique registered email or contact school administration."
        ),
    )


@router.post("/sso-token", response_model=SSOTokenResponse)
def sso_token(
    payload: SSOTokenRequest,
    x_sso_secret: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    if not SSO_SECRET or x_sso_secret != SSO_SECRET:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Invalid SSO secret")

    roll = db.query(ParentMaster).order_by(ParentMaster.parent_id)

    if payload.email:
        email = payload.email.strip().lower()
        candidates = roll.filter(func.lower(func.trim(ParentMaster.email)) == email).all()
        identifier = f"email={email}"
    else:
        digits = "".join(ch for ch in (payload.phone or "") if ch.isdigit())[-10:]
        if len(digits) != 10:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Phone must contain ten digits")
        candidates = roll.filter(
            func.right(func.regexp_replace(ParentMaster.phone, r"\D", "", "g"), 10) == digits
        ).all()
        identifier = f"phone=...{digits[-4:]}"

    if not candidates:
        logger.info("[auth/sso-token] no parent for %s", identifier)
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Parent not found")

    parent = _disambiguate_parents(db, candidates, payload.student_id, identifier)
    logger.info("[auth/sso-token] resolved %s -> parent_id=%s", identifier, parent.parent_id)
    return SSOTokenResponse(
        access_token=create_parent_token(parent),
        parent_id=parent.parent_id,
        full_name=parent.full_name,
    )


@router.get("/me", response_model=MeResponse)
def me(parent: ParentMaster = Depends(get_current_parent)):
    return MeResponse(parent_id=parent.parent_id, full_name=parent.full_name, email=parent.email)
