'use client';

import { useEffect, useMemo, useState } from 'react';
import TopBar from '@/components/TopBar';
import { api } from '@/lib/api';
import { useDashboard } from '@/lib/DashboardContext';
import { useTranslation } from '@/lib/multilingual';
import styles from './timetable.module.css';

type Period = { period_id: number; period_no: number; period_label: string; start_time: string; end_time: string; is_teaching: boolean };
type Slot = { period_no: number; subject_name: string; teacher_name: string | null };
type Timetable = {
  student: { full_name: string; class_name: string }; section: string;
  academic_year: string | null; academic_years: string[]; schedule_types: string[];
  periods: Period[]; days: { day_of_week: number; day_name: string; slots: Slot[] }[];
  has_slots: boolean; message: string | null;
};
const time = (value: string) => value?.slice(0, 5) || '';

// Clean test prefixes/database separators for display only. Raw API values remain unchanged.
function cleanDisplayText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/TEST_/gi, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
}

export default function TimetablePage() {
  const { studentId, setStudentId, parentId, language, setLanguage } = useDashboard();
  const [result, setResult] = useState<{ studentId: number; data: Timetable } | null>(null);
  const [year, setYear] = useState('');
  const [schedule, setSchedule] = useState('full');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const data = result?.studentId === studentId ? result.data : null;

  const { displayed: labels } = useTranslation([
    'Student Timetable',
    'View the weekly schedule for your selected child.',
    'Academic year',
    'No academic years available',
    'Schedule',
    'Full day',
    'Half day',
    'Refresh',
    'Please sign in to view your child\'s timetable.',
    'Select a child above to view their timetable.',
    'Loading timetable…',
    'Weekly timetable, scroll horizontally for more periods',
    'Day',
    'Teacher not assigned',
    'Free period',
    'No period timings are available for this schedule.',
    'Unable to load the timetable. Please try again.',
    'schedule',
  ], language);

  const studentTexts = useMemo(
    () => data ? [cleanDisplayText(data.student.full_name), cleanDisplayText(data.student.class_name), cleanDisplayText(data.section)] : [],
    [data]
  );
  const periodTexts = useMemo(
    () => data ? data.periods.map(period => cleanDisplayText(period.period_label)) : [],
    [data]
  );
  const dayTexts = useMemo(
    () => data ? data.days.map(day => cleanDisplayText(day.day_name)) : [],
    [data]
  );
  const slotTexts = useMemo(
    () => data ? data.days.flatMap(day => day.slots.flatMap(slot => [
      cleanDisplayText(slot.subject_name),
      cleanDisplayText(slot.teacher_name || ''),
    ])) : [],
    [data]
  );
  const { displayed: translatedStudent } = useTranslation(studentTexts, language);
  const { displayed: translatedPeriods } = useTranslation(periodTexts, language);
  const { displayed: translatedDays } = useTranslation(dayTexts, language);
  const { displayed: translatedSlots } = useTranslation(slotTexts, language);
  const { displayed: translatedMessage } = useTranslation(
    data?.message ? [cleanDisplayText(data.message)] : [],
    language
  );
  const { displayed: translatedError } = useTranslation(
    error ? [cleanDisplayText(error)] : [],
    language
  );

  useEffect(() => {
    if (!parentId || !studentId) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setResult(null);
    api.get<Timetable>(`/timetable/${studentId}`, {
      params: { schedule_type: schedule, ...(year ? { academic_year: year } : {}) },
      signal: controller.signal,
    }).then(response => {
      if (!controller.signal.aborted) setResult({ studentId, data: response.data });
    }).catch(err => {
      if (!controller.signal.aborted) setError(typeof err.response?.data?.detail === 'string'
        ? err.response.data.detail : 'Unable to load the timetable. Please try again.');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [parentId, studentId, year, schedule, revision]);

  return <>
    <TopBar studentId={studentId} setStudentId={(id: number) => { setYear(''); setStudentId(id); }} parentId={parentId}
      language={language} setLanguage={setLanguage} isLoading={loading} />
    <main className={styles.page}>
      <h1>{labels[0]}</h1>
      <p>{labels[1]}</p>
      {data && <h2>{translatedStudent[0] ?? cleanDisplayText(data.student.full_name)} · {translatedStudent[1] ?? cleanDisplayText(data.student.class_name)} {translatedStudent[2] ?? cleanDisplayText(data.section)}</h2>}
      <div className={styles.controls}>
        <label>{labels[2]}<select value={year || data?.academic_year || ''} onChange={e => setYear(e.target.value)}>
          {!data?.academic_years.length && <option value="">{labels[3]}</option>}
          {data?.academic_years.map(value => <option key={value} value={value}>{value}</option>)}
        </select></label>
        <label>{labels[4]}<select value={schedule} onChange={e => setSchedule(e.target.value)}>
          <option value="full">{labels[5]}</option><option value="half">{labels[6]}</option>
        </select></label>
        <button disabled={loading || !studentId || !parentId} onClick={() => setRevision(n => n + 1)}>{labels[7]}</button>
      </div>
      {!parentId ? <p role="status">{labels[8]}</p>
        : !studentId ? <p role="status">{labels[9]}</p>
        : loading ? <p role="status">{labels[10]}</p>
        : error ? <p className={styles.error} role="alert">{translatedError[0] ?? labels[16]}</p>
        : data && <>
          {!data.has_slots && <p role="status">{translatedMessage[0] ?? cleanDisplayText(data.message || '')}</p>}
          {data.periods.length > 0 ? <div className={styles.scroll} tabIndex={0} aria-label={labels[11]}>
            <table><caption>{data.academic_year} · {schedule === 'full' ? labels[5] : labels[6]} {labels[17]}</caption>
              <thead><tr><th scope="col">{labels[12]}</th>{data.periods.map((period, periodIndex) => <th key={period.period_id} scope="col">
                {translatedPeriods[periodIndex] ?? cleanDisplayText(period.period_label)}<small>{time(period.start_time)}–{time(period.end_time)}</small>
              </th>)}</tr></thead>
              <tbody>{data.days.map((day, dayIndex) => <tr key={day.day_of_week}><th scope="row">{translatedDays[dayIndex] ?? cleanDisplayText(day.day_name)}</th>
                {data.periods.map(period => {
                  const slot = day.slots.find(item => item.period_no === period.period_no);
                  const slotIndex = slot ? day.slots.indexOf(slot) : -1;
                  const precedingSlots = data.days.slice(0, dayIndex).reduce((total, item) => total + item.slots.length, 0);
                  const subjectIndex = slotIndex >= 0 ? (precedingSlots + slotIndex) * 2 : -1;
                  return <td key={period.period_id} className={!period.is_teaching ? styles.break : undefined}>
                    {!period.is_teaching ? (translatedPeriods[data.periods.indexOf(period)] ?? cleanDisplayText(period.period_label))
                      : slot ? <><strong>{translatedSlots[subjectIndex] ?? cleanDisplayText(slot.subject_name)}</strong><small>{slot.teacher_name ? (translatedSlots[subjectIndex + 1] ?? cleanDisplayText(slot.teacher_name)) : labels[13]}</small></>
                      : <span className={styles.free}>{labels[14]}</span>}
                  </td>;
                })}</tr>)}</tbody>
            </table>
          </div> : <p>{labels[15]}</p>}
        </>}
    </main>
  </>;
}
