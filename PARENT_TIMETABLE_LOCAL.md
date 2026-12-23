# Parent timetable

Page: `/parent/timetable`.

The page uses the existing parent session and child selector. The read-only
`GET /timetable/{student_id}` endpoint verifies parent ownership before deriving
the class and section from the child record. It accepts optional `academic_year`
and `schedule_type=full|half`; it does not accept a client-selected class.

The SaaS branch reads unprefixed `period_master`, `timetable`, and
`teacher_master` tables. These timetable tables have no `record_status` column.
Queries use the existing `get_db` dependency and its tenant-kit `apply_rls`
transaction, preserving tenant isolation for both ownership and schedule reads.

No new tables, sample records, migrations or writes to school data are included.

The screen shows Monday–Saturday, period timings, subjects, teacher names,
breaks, free periods and loading/error/unpublished states. Child switches cancel
old requests and hide the previous child's schedule.
