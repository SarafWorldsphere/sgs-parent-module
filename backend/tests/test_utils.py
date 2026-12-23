from unittest.mock import MagicMock

from saraswati_tenant.context import school_context
from saraswati_tenant.types import School

from models import ParentMaster, StudentMaster
from utils import (
    class_teachers,
    clear_class_teacher_cache,
    disambiguate_parents,
    teachers_for_student,
)


def _school(tenant_id: str = "tenant-a") -> School:
    return School(
        tenant_id=tenant_id,
        slug="sgs",
        status="active",
        isolation="rls",
        config={"schoolName": "Test School"},
    )


def _parent(parent_id: int) -> ParentMaster:
    parent = ParentMaster()
    parent.parent_id = parent_id
    parent.full_name = f"Parent {parent_id}"
    return parent


def test_disambiguate_parents_returns_the_only_candidate():
    parent = _parent(10)
    assert disambiguate_parents(MagicMock(), [parent], None) is parent


def test_disambiguate_parents_returns_none_when_still_ambiguous():
    db = MagicMock()
    db.query.return_value.filter.return_value.all.return_value = []
    db.query.return_value.join.return_value.filter.return_value.all.return_value = []
    assert disambiguate_parents(db, [_parent(10), _parent(11)], None) is None


def test_class_teachers_are_cached_per_school_and_class():
    clear_class_teacher_cache()
    db = MagicMock()
    db.execute.return_value.mappings.return_value.all.return_value = [
        {
            "teacher_id": "7",
            "recipient_user_id": None,
            "name": "Meera Iyer",
            "subjects": "Mathematics",
            "role": "Mathematics Teacher",
            "assigned_via_map": True,
            "sections": ["A"],
        }
    ]

    with school_context(_school()):
        first = class_teachers(db, 6)
        first[0]["name"] = "Changed"
        second = class_teachers(db, 6)

    assert db.execute.call_count == 1
    assert second[0]["name"] == "Meera Iyer"


def test_teachers_for_student_keeps_section_and_map_assignments():
    clear_class_teacher_cache()
    db = MagicMock()
    db.execute.return_value.mappings.return_value.all.return_value = [
        {
            "teacher_id": "1",
            "recipient_user_id": None,
            "name": "Section A Teacher",
            "subjects": "English",
            "role": "English Teacher",
            "assigned_via_map": False,
            "sections": ["A"],
        },
        {
            "teacher_id": "2",
            "recipient_user_id": None,
            "name": "Section B Teacher",
            "subjects": "Science",
            "role": "Science Teacher",
            "assigned_via_map": False,
            "sections": ["B"],
        },
        {
            "teacher_id": "3",
            "recipient_user_id": None,
            "name": "Mapped Teacher",
            "subjects": "Mathematics",
            "role": "Mathematics Teacher",
            "assigned_via_map": True,
            "sections": ["B"],
        },
    ]
    student = StudentMaster()
    student.class_id = 6
    student.section = "A"

    with school_context(_school()):
        names = [row["name"] for row in teachers_for_student(db, student)]

    assert names == ["Section A Teacher", "Mapped Teacher"]
