"""Reusable parent-module lookups. Callers decide how to respond."""

from __future__ import annotations

from typing import List, Optional

from sqlalchemy import text
from sqlalchemy.orm import Session
from saraswati_tenant import current_school

from memory_cache import class_teacher_cache
from models import ParentMaster, ParentStudentMap, StudentMaster


def disambiguate_parents(
    db: Session,
    candidates: List[ParentMaster],
    student_id: Optional[int],
) -> Optional[ParentMaster]:
    """Pick one parent from identifier matches.

    Returns the unique parent when the candidates can be resolved, otherwise
    None. Callers decide how to respond.
    """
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

    # 3. Leave unresolved matches for the caller to handle
    return None


_CLASS_TEACHERS_SQL = text("""
    WITH teacher_assignments AS (

        -- Primary assignments from Teacher Master, one row per filled section
        SELECT
            tm.teacher_id::text AS teacher_id,
            NULLIF(TRIM(tm.subject_name), '') AS subject_name,
            FALSE AS is_class_teacher,
            NULLIF(TRIM(tm.section_1), '') AS section,
            FALSE AS assigned_via_map
        FROM teacher_master tm
        WHERE tm.class_id = :class_id
          AND COALESCE(tm.is_active, TRUE) = TRUE

        UNION ALL

        SELECT
            tm.teacher_id::text AS teacher_id,
            NULLIF(TRIM(tm.subject_name), '') AS subject_name,
            FALSE AS is_class_teacher,
            NULLIF(TRIM(tm.section_2), '') AS section,
            FALSE AS assigned_via_map
        FROM teacher_master tm
        WHERE tm.class_id = :class_id
          AND COALESCE(tm.is_active, TRUE) = TRUE
          AND NULLIF(TRIM(tm.section_2), '') IS NOT NULL

        UNION ALL

        -- Additional assignments from the SaaS class-subject map
        SELECT
            tcm.teacher_id::text AS teacher_id,
            NULLIF(TRIM(tcm.subject_name), '') AS subject_name,
            COALESCE(tcm.is_class_teacher, FALSE) AS is_class_teacher,
            NULL::text AS section,
            TRUE AS assigned_via_map
        FROM teacher_class_subject_map tcm
        WHERE tcm.class_id = :class_id
          AND COALESCE(tcm.is_active, TRUE) = TRUE
    ),

    grouped_assignments AS (
        SELECT
            teacher_id,
            STRING_AGG(DISTINCT subject_name, ', ') AS subjects,
            BOOL_OR(is_class_teacher) AS is_class_teacher,
            BOOL_OR(assigned_via_map) AS assigned_via_map,
            ARRAY_REMOVE(ARRAY_AGG(DISTINCT section), NULL) AS sections
        FROM teacher_assignments
        GROUP BY teacher_id
    )

    SELECT
        tm.teacher_id::text AS teacher_id,
        um.user_id AS recipient_user_id,
        tm.full_name AS name,
        ga.subjects AS subjects,
        ga.assigned_via_map AS assigned_via_map,
        ga.sections AS sections,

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

    JOIN teacher_master tm
      ON tm.teacher_id::text = ga.teacher_id

    LEFT JOIN users_masters um
      ON LOWER(TRIM(COALESCE(tm.email_id, ''))) =
         LOWER(TRIM(COALESCE(um.email_id, '')))
     AND COALESCE(um.is_active, TRUE) = TRUE

    WHERE COALESCE(tm.is_active, TRUE) = TRUE

    ORDER BY tm.full_name
""")


def _class_teacher_cache_key(class_id: int) -> str:
    return f"class-teachers:{current_school().tenant_id}:{class_id}"


def _copy_teachers(rows: list[dict]) -> list[dict]:
    copied = []
    for row in rows:
        item = dict(row)
        sections = item.get("sections") or []
        item["sections"] = list(sections)
        copied.append(item)
    return copied


def class_teachers(db: Session, class_id: int) -> list[dict]:
    """Every teacher assigned to this class.

    Cached per school and class, the same process cache pattern the tenant kit
    uses for school lookup. Callers that need one section filter the result.
    """
    key = _class_teacher_cache_key(class_id)
    cached = class_teacher_cache.get(key)
    if isinstance(cached, list):
        return _copy_teachers(cached)

    rows = [
        dict(row)
        for row in db.execute(_CLASS_TEACHERS_SQL, {"class_id": class_id}).mappings().all()
    ]
    class_teacher_cache.put(key, rows)
    return _copy_teachers(rows)


def teachers_for_student(db: Session, student: StudentMaster) -> list[dict]:
    """Class teachers this student can message.

    teacher_master rows stay limited to the student's section. Map rows stay
    class-wide, matching the previous communication lookup.
    """
    wanted = (student.section or "").strip().lower()
    matched = []
    for teacher in class_teachers(db, student.class_id):
        sections = {
            (section or "").strip().lower()
            for section in (teacher.get("sections") or [])
        }
        if teacher.get("assigned_via_map") or wanted in sections:
            matched.append(teacher)
    return matched


def clear_class_teacher_cache() -> None:
    class_teacher_cache.clear()
