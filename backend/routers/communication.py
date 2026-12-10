"""
Communication Center router.

Provides clean /comm/ prefixed endpoints for the parent↔teacher
academic communication system. Uses the existing SupportTicket and
TicketMessage tables repurposed as Conversation + Message.

Route prefix avoids the 422 ambiguity in the legacy /tickets/ routes
where FastAPI matched /tickets/{ticket_id}/messages against
/tickets/{parent_id}/{student_id} before integer validation failed.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import text
from database import get_db, DB_PREFIX
from datetime import datetime
from typing import List
import uuid

from models import (
    SupportTicket, TicketMessage,
    StudentMaster, UsersMaster, SubjectMaster, ParentMaster,
    # TeacherMaster removed: SubjectMaster.teacher_id now FKs to
    # users_masters.user_id, so the teacher-lookup JOIN uses UsersMaster.
)
from auth import get_current_parent_or_demo, verify_student_ownership, verify_conversation_ownership
from schemas import (
    TeacherOptionSchema,
    ConversationSummarySchema,
    ConversationMessageSchema,
    CreateConversationSchema,
    SendConversationMessageSchema,
)

router = APIRouter(prefix="/comm", tags=["Communication"])

# ── Available teachers / departments for a student's class ─────────────────


@router.get("/teachers/{student_id}", response_model=List[TeacherOptionSchema])
def get_available_recipients(
    student_id: int,
    db: Session = Depends(get_db),
    current: ParentMaster = Depends(get_current_parent_or_demo)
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
              AND tm.is_active = TRUE
              AND tm.record_status = 'Active'
              AND (
                    LOWER(TRIM(COALESCE(tm.section_1, ''))) =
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
              AND LOWER(TRIM(COALESCE(tcm.section, ''))) =
                  LOWER(TRIM(COALESCE(:section, '')))
              AND tcm.record_status = 'Active'
        ),

        grouped_assignments AS (
            SELECT
                teacher_id,
                STRING_AGG(DISTINCT subject_name, ', ') AS subjects,
                BOOL_OR(is_class_teacher) AS is_class_teacher
            FROM teacher_assignments
            GROUP BY teacher_id
        )

        SELECT
            tm.teacher_id::text AS teacher_id,
            um.user_id AS recipient_user_id,
            tm.full_name AS name,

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
          ON LOWER(TRIM(COALESCE(tm.email_id, ''))) =
             LOWER(TRIM(COALESCE(um.email_id, '')))
         AND um.is_active = TRUE
         AND um.record_status = 'Active'

        WHERE tm.is_active = TRUE
          AND tm.record_status = 'Active'

        ORDER BY tm.full_name
    """)

    rows = db.execute(
        sql,
        {
            "class_id": student.class_id,
            "section": student.section
        }
    ).mappings().all()

    return [
        TeacherOptionSchema(
            teacher_id=row["teacher_id"],
            recipient_user_id=row["recipient_user_id"],
            name=row["name"],
            role=row["role"]
        )
        for row in rows
    ]



# ── List conversations for a student ──────────────────────────────────────

@router.get("/conversations/{student_id}", response_model=List[ConversationSummarySchema])
def list_conversations(student_id: int, db: Session = Depends(get_db), current: ParentMaster = Depends(get_current_parent_or_demo)):
    verify_student_ownership(db, current, student_id)
    tickets = (
        db.query(SupportTicket)
        .filter(
            SupportTicket.student_id == student_id,
            SupportTicket.parent_id == current.parent_id,
        )
        .order_by(SupportTicket.updated_at.desc())
        .all()
    )

    result = []
    for t in tickets:
        # Latest message
        latest = (
            db.query(TicketMessage)
            .filter(TicketMessage.ticket_id == t.ticket_id)
            .order_by(TicketMessage.created_at.desc())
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
        result.append(ConversationSummarySchema(
            conv_id=t.ticket_id,
            subject=t.subject or "Untitled",
            category=t.category or "General",
            recipient_name=t.recipient_name or t.category or "School",
            status=t.status or "OPEN",
            created_at=t.created_at.isoformat() if t.created_at else "",
            updated_at=t.updated_at.isoformat() if t.updated_at else "",
            latest_message=latest.message[:80] if latest else None,
            latest_message_time=latest.created_at.isoformat() if latest and latest.created_at else None,
            latest_sender=latest.sender_type if latest else None,
            unread_count=unread,
        ))
    return result


# ── Create new conversation ────────────────────────────────────────────────

@router.post("/conversations", response_model=ConversationSummarySchema)
def create_conversation(body: CreateConversationSchema, db: Session = Depends(get_db), current: ParentMaster = Depends(get_current_parent_or_demo)):
    verify_student_ownership(db, current, body.student_id)
    resolved_user_id = body.recipient_user_id
    if resolved_user_id is None and body.recipient_name:
        matched_user = (
            db.query(UsersMaster)
            .filter(UsersMaster.full_name.ilike(body.recipient_name.strip()))
            .first()
        )
        if matched_user:
            resolved_user_id = matched_user.user_id
        else:
            tm_row = db.execute(
                text(f"""
                    SELECT u.user_id
                    FROM {DB_PREFIX}teacher_master t
                    JOIN {DB_PREFIX}users_masters u
                      ON LOWER(TRIM(COALESCE(t.email_id, ''))) = LOWER(TRIM(COALESCE(u.email_id, '')))
                    WHERE LOWER(TRIM(COALESCE(t.full_name, ''))) = LOWER(TRIM(:tname))
                      AND u.is_active = TRUE
                    LIMIT 1
                """),
                {"tname": body.recipient_name.strip()},
            ).first()
            if tm_row:
                resolved_user_id = tm_row[0]

    ref = f"CONV-{str(uuid.uuid4())[:8].upper()}"
    ticket = SupportTicket(
        ticket_number=ref,
        parent_id=current.parent_id,
        student_id=body.student_id,
        subject=body.subject,
        category=body.category,
        recipient_name=body.recipient_name,
        recipient_user_id=resolved_user_id,
        priority="MEDIUM",
        status="OPEN",
    )
    db.add(ticket)
    db.commit()
    db.refresh(ticket)

    # First message from parent
    first_msg = TicketMessage(
        ticket_id=ticket.ticket_id,
        sender_type="PARENT",
        sender_name=current.full_name or "Parent",
        message=body.first_message,
        is_read=False,
    )
    db.add(first_msg)
    db.commit()
    db.refresh(first_msg)

    return ConversationSummarySchema(
        conv_id=ticket.ticket_id,
        subject=ticket.subject,
        category=ticket.category,
        recipient_name=ticket.recipient_name or ticket.category,
        status=ticket.status,
        created_at=ticket.created_at.isoformat() if ticket.created_at else "",
        updated_at=ticket.updated_at.isoformat() if ticket.updated_at else "",
        latest_message=first_msg.message[:80],
        latest_message_time=first_msg.created_at.isoformat() if first_msg.created_at else "",
        latest_sender="PARENT",
        unread_count=0,
    )


# ── Get messages for a conversation ──────────────────────────────────────

@router.get("/conversations/{conv_id}/messages", response_model=List[ConversationMessageSchema])
def get_messages(conv_id: int, db: Session = Depends(get_db), current: ParentMaster = Depends(get_current_parent_or_demo)):
    verify_conversation_ownership(db, current, conv_id)
    ticket = db.query(SupportTicket).filter(SupportTicket.ticket_id == conv_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Conversation not found")

    # Mark teacher messages as read
    db.query(TicketMessage).filter(
        TicketMessage.ticket_id == conv_id,
        TicketMessage.sender_type == "TEACHER",
        TicketMessage.is_read == False,
    ).update({"is_read": True})
    db.commit()

    messages = (
        db.query(TicketMessage)
        .filter(TicketMessage.ticket_id == conv_id)
        .order_by(TicketMessage.created_at.asc())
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
            is_read=m.is_read,
        )
        for m in messages
    ]


# ── Send a message ────────────────────────────────────────────────────────

@router.post("/conversations/{conv_id}/messages", response_model=ConversationMessageSchema)
def send_message(conv_id: int, body: SendConversationMessageSchema, db: Session = Depends(get_db), current: ParentMaster = Depends(get_current_parent_or_demo)):
    verify_conversation_ownership(db, current, conv_id)
    ticket = db.query(SupportTicket).filter(SupportTicket.ticket_id == conv_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Conversation not found")

    msg = TicketMessage(
        ticket_id=conv_id,
        sender_type=body.sender_type,
        sender_name=body.sender_name,
        message=body.message,
        is_read=False,
    )
    db.add(msg)

    # Keep conversation open and bump updated_at
    ticket.status = "OPEN"
    ticket.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(msg)

    return ConversationMessageSchema(
        message_id=msg.message_id,
        conv_id=msg.ticket_id,
        sender_type=msg.sender_type,
        sender_name=msg.sender_name,
        message=msg.message,
        created_at=msg.created_at.isoformat() if msg.created_at else "",
        is_read=msg.is_read,
    )


# ── Close / reopen a conversation ─────────────────────────────────────────

@router.patch("/conversations/{conv_id}/status")
def update_status(conv_id: int, status: str, db: Session = Depends(get_db), current: ParentMaster = Depends(get_current_parent_or_demo)):
    verify_conversation_ownership(db, current, conv_id)
    ticket = db.query(SupportTicket).filter(SupportTicket.ticket_id == conv_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if status not in ("OPEN", "CLOSED"):
        raise HTTPException(status_code=400, detail="status must be OPEN or CLOSED")
    ticket.status = status
    ticket.updated_at = datetime.utcnow()
    db.commit()
    return {"conv_id": conv_id, "status": status}
