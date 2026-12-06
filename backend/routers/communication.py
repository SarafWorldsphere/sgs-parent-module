"""
Communication Center router.

Provides clean /comm/ prefixed endpoints for the parent↔teacher
academic communication system. Uses the existing SupportTicket and
TicketMessage tables repurposed as Conversation + Message.

Route prefix avoids the 422 ambiguity in the legacy /tickets/ routes
where FastAPI matched /tickets/{ticket_id}/messages against
/tickets/{parent_id}/{student_id} before integer validation failed.
"""

from datetime import datetime
import logging
import os
from typing import List, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, text
from sqlalchemy.orm import Session

from auth import (
    get_current_parent_or_demo,
    verify_conversation_ownership,
    verify_student_ownership,
)
from database import DB_PREFIX, get_db
from models import (
    ParentMaster,
    ParentStudentMap,
    StudentMaster,
    SubjectMaster,
    SupportTicket,
    TicketMessage,
    UsersMaster,
)
from schemas import (
    ConversationMessageSchema,
    ConversationSummarySchema,
    CreateConversationSchema,
    SendConversationMessageSchema,
    TeacherOptionSchema,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/comm", tags=["Communication"])

LOCAL_DEV_MODE = os.getenv("LOCAL_DEV_MODE", "true").lower() in ("1", "true", "yes")
DEFAULT_PARENT_LABEL = os.getenv("DEFAULT_PARENT_NAME", "Anushka Gupta").strip() or "Anushka Gupta"


def _resolve_parent_ids_for_student(
    db: Session, current: ParentMaster, student_id: int
) -> List[int]:
    """Return all parent_ids mapped to student_id (plus current.parent_id)."""
    mapped = (
        db.query(ParentStudentMap.parent_id)
        .filter(ParentStudentMap.student_id == student_id)
        .all()
    )
    ids = {row[0] for row in mapped if row[0] is not None}
    if current and getattr(current, "parent_id", None) is not None:
        ids.add(current.parent_id)
    return list(ids) if ids else [current.parent_id]


def _can_access_conversation(
    db: Session, current: ParentMaster, ticket: SupportTicket
) -> bool:
    if ticket.parent_id == current.parent_id:
        return True
    if LOCAL_DEV_MODE and ticket.student_id:
        mapped_parent_ids = _resolve_parent_ids_for_student(
            db, current, ticket.student_id
        )
        return current.parent_id in mapped_parent_ids
    return False


# ── Available teachers / departments for a student's class ─────────────────


@router.get("/teachers/{student_id}", response_model=List[TeacherOptionSchema])
def get_available_recipients(
    student_id: int,
    db: Session = Depends(get_db),
    current: ParentMaster = Depends(get_current_parent_or_demo),
):
    verify_student_ownership(db, current, student_id)

    student = (
        db.query(StudentMaster)
        .filter(StudentMaster.student_id == student_id)
        .first()
    )

    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    sql = text(f"""
        WITH teacher_assignments AS (

            -- Primary assignments from Teacher Master
            SELECT
                tm.teacher_id::text AS teacher_id,
                NULLIF(TRIM(tm.subject_name), '') AS subject_name,
                COALESCE(tm.is_class_teacher, FALSE) AS is_class_teacher
            FROM {DB_PREFIX}teacher_master tm
            WHERE tm.class_id = :class_id
              AND COALESCE(tm.is_active, TRUE) = TRUE
              AND COALESCE(tm.record_status, 'Active') = 'Active'
              AND (
                    COALESCE(TRIM(COALESCE(tm.section_1, '')), '') = ''
                 OR LOWER(TRIM(COALESCE(tm.section_1, ''))) =
                        LOWER(TRIM(COALESCE(:section, '')))
                 OR LOWER(TRIM(COALESCE(tm.section_2, ''))) =
                        LOWER(TRIM(COALESCE(:section, '')))
              )

            UNION ALL

            -- Additional assignments from Teacher Class Map
            SELECT
                tcm.teacher_id::text AS teacher_id,
                NULLIF(TRIM(tcm.subject_name), '') AS subject_name,
                COALESCE(tcm.is_class_teacher, FALSE) AS is_class_teacher
            FROM {DB_PREFIX}teacher_class_map tcm
            WHERE tcm.class_id = :class_id
              AND (
                    COALESCE(TRIM(COALESCE(tcm.section, '')), '') = ''
                 OR LOWER(TRIM(COALESCE(tcm.section, ''))) =
                        LOWER(TRIM(COALESCE(:section, '')))
              )
              AND COALESCE(tcm.record_status, 'Active') = 'Active'
        ),

        grouped_assignments AS (
            SELECT
                teacher_id,
                STRING_AGG(DISTINCT subject_name, ', ' ORDER BY subject_name) AS subjects,
                BOOL_OR(is_class_teacher) AS is_class_teacher
            FROM teacher_assignments
            GROUP BY teacher_id
        )

        SELECT DISTINCT ON (
            COALESCE(um.user_id::text, LOWER(TRIM(tm.full_name))),
            LOWER(TRIM(COALESCE(tm.email_id, '')))
        )
            tm.teacher_id::text AS teacher_id,
            um.user_id AS recipient_user_id,
            TRIM(tm.full_name) AS name,

            CASE
                WHEN COALESCE(ga.subjects, '') <> ''
                     AND ga.is_class_teacher
                    THEN ga.subjects || ' | Class Teacher'
                WHEN COALESCE(ga.subjects, '') <> ''
                    THEN ga.subjects || ' Teacher'
                WHEN ga.is_class_teacher
                    THEN 'Class Teacher'
                ELSE 'Teacher'
            END AS role

        FROM grouped_assignments ga

        JOIN {DB_PREFIX}teacher_master tm
          ON tm.teacher_id::text = ga.teacher_id

        LEFT JOIN {DB_PREFIX}users_masters um
          ON (
                (
                    LOWER(TRIM(COALESCE(tm.email_id, ''))) <> ''
                    AND LOWER(TRIM(COALESCE(tm.email_id, ''))) =
                        LOWER(TRIM(COALESCE(um.email_id, '')))
                )
                OR (
                    LOWER(TRIM(COALESCE(tm.full_name, ''))) <> ''
                    AND LOWER(TRIM(COALESCE(tm.full_name, ''))) =
                        LOWER(TRIM(COALESCE(um.full_name, '')))
                )
             )
         AND COALESCE(um.is_active, TRUE) = TRUE
         AND COALESCE(um.record_status, 'Active') = 'Active'

        WHERE COALESCE(tm.is_active, TRUE) = TRUE
          AND COALESCE(tm.record_status, 'Active') = 'Active'
          AND COALESCE(TRIM(tm.full_name), '') <> ''

        ORDER BY
            COALESCE(um.user_id::text, LOWER(TRIM(tm.full_name))),
            LOWER(TRIM(COALESCE(tm.email_id, ''))),
            um.user_id NULLS LAST,
            name
    """)

    rows = (
        db.execute(
            sql,
            {
                "class_id": student.class_id,
                "section": student.section,
            },
        )
        .mappings()
        .all()
    )

    options = [
        TeacherOptionSchema(
            teacher_id=row["teacher_id"],
            recipient_user_id=row["recipient_user_id"],
            name=row["name"],
            role=row["role"],
        )
        for row in rows
    ]
    options.sort(key=lambda item: item.name.lower())
    return options


# ── List conversations for a student ──────────────────────────────────────


@router.get("/conversations/{student_id}", response_model=List[ConversationSummarySchema])
def list_conversations(
    student_id: int,
    db: Session = Depends(get_db),
    current: ParentMaster = Depends(get_current_parent_or_demo),
):
    verify_student_ownership(db, current, student_id)
    parent_ids = _resolve_parent_ids_for_student(db, current, student_id)

    tickets = (
        db.query(SupportTicket)
        .filter(
            SupportTicket.student_id == student_id,
            or_(
                SupportTicket.parent_id == current.parent_id,
                SupportTicket.parent_id.in_(parent_ids),
            ),
        )
        .order_by(
            SupportTicket.updated_at.desc().nullslast(),
            SupportTicket.ticket_id.desc(),
        )
        .all()
    )

    result = []
    for t in tickets:
        latest = (
            db.query(TicketMessage)
            .filter(TicketMessage.ticket_id == t.ticket_id)
            .order_by(
                TicketMessage.created_at.desc().nullslast(),
                TicketMessage.message_id.desc(),
            )
            .first()
        )
        unread = (
            db.query(TicketMessage)
            .filter(
                TicketMessage.ticket_id == t.ticket_id,
                TicketMessage.sender_type == "TEACHER",
                TicketMessage.is_read == False,
            )
            .count()
        )
        result.append(
            ConversationSummarySchema(
                conv_id=t.ticket_id,
                subject=t.subject or "Untitled",
                category=t.category or "General",
                recipient_name=t.recipient_name or t.category or "School",
                recipient_user_id=getattr(t, "recipient_user_id", None),
                status=t.status or "OPEN",
                created_at=t.created_at.isoformat() if t.created_at else "",
                updated_at=t.updated_at.isoformat()
                if t.updated_at
                else (t.created_at.isoformat() if t.created_at else ""),
                latest_message=latest.message[:80] if latest and latest.message else None,
                latest_message_time=latest.created_at.isoformat()
                if latest and latest.created_at
                else None,
                latest_sender=latest.sender_type if latest else None,
                unread_count=unread,
            )
        )
    return result


# ── Create new conversation ────────────────────────────────────────────────


@router.post("/conversations", response_model=ConversationSummarySchema)
def create_conversation(
    body: CreateConversationSchema,
    db: Session = Depends(get_db),
    current: ParentMaster = Depends(get_current_parent_or_demo),
):
    verify_student_ownership(db, current, body.student_id)

    clean_subject = (body.subject or "").strip()
    clean_message = (body.first_message or "").strip()
    clean_recipient = (body.recipient_name or "").strip()
    if not clean_recipient:
        raise HTTPException(status_code=400, detail="Please select a teacher or recipient.")
    if not clean_subject:
        raise HTTPException(status_code=400, detail="Topic / Subject is required.")
    if not clean_message:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    resolved_recipient_user_id: Optional[int] = body.recipient_user_id
    if resolved_recipient_user_id is None:
        matched_user = (
            db.query(UsersMaster)
            .filter(UsersMaster.full_name.ilike(clean_recipient))
            .first()
        )
        if matched_user:
            resolved_recipient_user_id = matched_user.user_id

    now = datetime.utcnow()
    ref = f"CONV-{str(uuid.uuid4())[:8].upper()}"
    ticket = SupportTicket(
        ticket_number=ref,
        parent_id=current.parent_id,
        student_id=body.student_id,
        subject=clean_subject,
        category=(body.category or "Academic").strip(),
        recipient_name=clean_recipient,
        recipient_user_id=resolved_recipient_user_id,
        priority="MEDIUM",
        status="OPEN",
        created_at=now,
        updated_at=now,
    )
    db.add(ticket)
    db.commit()
    db.refresh(ticket)

    sender_label = (
        getattr(current, "full_name", None)
        or getattr(current, "name", None)
        or DEFAULT_PARENT_LABEL
    )
    first_msg = TicketMessage(
        ticket_id=ticket.ticket_id,
        sender_type="PARENT",
        sender_name=sender_label,
        message=clean_message,
        is_read=False,
        created_at=now,
    )
    db.add(first_msg)
    db.commit()
    db.refresh(first_msg)

    return ConversationSummarySchema(
        conv_id=ticket.ticket_id,
        subject=ticket.subject,
        category=ticket.category,
        recipient_name=ticket.recipient_name or ticket.category,
        recipient_user_id=ticket.recipient_user_id,
        status=ticket.status,
        created_at=ticket.created_at.isoformat() if ticket.created_at else "",
        updated_at=ticket.updated_at.isoformat() if ticket.updated_at else "",
        latest_message=first_msg.message[:80],
        latest_message_time=first_msg.created_at.isoformat()
        if first_msg.created_at
        else "",
        latest_sender="PARENT",
        unread_count=0,
    )


# ── Get messages for a conversation ──────────────────────────────────────


@router.get(
    "/conversations/{conv_id}/messages",
    response_model=List[ConversationMessageSchema],
)
def get_messages(
    conv_id: int,
    db: Session = Depends(get_db),
    current: ParentMaster = Depends(get_current_parent_or_demo),
):
    ticket = db.query(SupportTicket).filter(SupportTicket.ticket_id == conv_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Conversation not found")

    if not _can_access_conversation(db, current, ticket):
        verify_conversation_ownership(db, current, conv_id)

    # Mark teacher messages (including questions sent by faculty) as read
    db.query(TicketMessage).filter(
        TicketMessage.ticket_id == conv_id,
        TicketMessage.sender_type == "TEACHER",
        TicketMessage.is_read == False,
    ).update({"is_read": True}, synchronize_session=False)
    db.commit()

    messages = (
        db.query(TicketMessage)
        .filter(TicketMessage.ticket_id == conv_id)
        .order_by(
            TicketMessage.created_at.asc().nullslast(),
            TicketMessage.message_id.asc(),
        )
        .all()
    )

    return [
        ConversationMessageSchema(
            message_id=m.message_id,
            conv_id=m.ticket_id,
            sender_type=m.sender_type,
            sender_name=m.sender_name,
            message=m.message,
            created_at=m.created_at.isoformat() if m.created_at else "",
            is_read=bool(m.is_read),
        )
        for m in messages
    ]


# ── Send a message ────────────────────────────────────────────────────────


@router.post(
    "/conversations/{conv_id}/messages",
    response_model=ConversationMessageSchema,
)
def send_message(
    conv_id: int,
    body: SendConversationMessageSchema,
    db: Session = Depends(get_db),
    current: ParentMaster = Depends(get_current_parent_or_demo),
):
    ticket = db.query(SupportTicket).filter(SupportTicket.ticket_id == conv_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Conversation not found")

    if not _can_access_conversation(db, current, ticket):
        verify_conversation_ownership(db, current, conv_id)

    clean_text = (body.message or "").strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    sender_type = (body.sender_type or "PARENT").strip().upper()
    if sender_type not in ("PARENT", "TEACHER"):
        sender_type = "PARENT"

    sender_name = (body.sender_name or "").strip()
    if not sender_name:
        sender_name = (
            getattr(current, "full_name", None)
            if sender_type == "PARENT"
            else (ticket.recipient_name or "Teacher")
        ) or DEFAULT_PARENT_LABEL

    now = datetime.utcnow()
    msg = TicketMessage(
        ticket_id=conv_id,
        sender_type=sender_type,
        sender_name=sender_name,
        message=clean_text,
        is_read=False,
        created_at=now,
    )
    db.add(msg)

    ticket.status = "OPEN"
    ticket.updated_at = now
    db.commit()
    db.refresh(msg)

    return ConversationMessageSchema(
        message_id=msg.message_id,
        conv_id=msg.ticket_id,
        sender_type=msg.sender_type,
        sender_name=msg.sender_name,
        message=msg.message,
        created_at=msg.created_at.isoformat() if msg.created_at else "",
        is_read=bool(msg.is_read),
    )


# ── Close / reopen a conversation ─────────────────────────────────────────


@router.patch("/conversations/{conv_id}/status")
def update_status(
    conv_id: int,
    status: str,
    db: Session = Depends(get_db),
    current: ParentMaster = Depends(get_current_parent_or_demo),
):
    ticket = db.query(SupportTicket).filter(SupportTicket.ticket_id == conv_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Conversation not found")

    if not _can_access_conversation(db, current, ticket):
        verify_conversation_ownership(db, current, conv_id)

    if status not in ("OPEN", "CLOSED"):
        raise HTTPException(status_code=400, detail="status must be OPEN or CLOSED")
    ticket.status = status
    ticket.updated_at = datetime.utcnow()
    db.commit()
    return {"conv_id": conv_id, "status": status}