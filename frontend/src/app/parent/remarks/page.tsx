'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import TopBar from '@/components/TopBar';
import SpeakBtn from '@/components/SpeakBtn';
import { fetchRemarksHistory, fetchNotifications, fetchConversationRecipients } from '@/lib/api';
import { readNotificationIds, saveNotificationIds, NOTIFICATION_READ_EVENT } from '@/lib/notificationReadState';
import { useDashboard } from '@/lib/DashboardContext';
import { useTranslation, useTTS } from '@/lib/multilingual';

type RemarkData = {
  remark_id: number;
  teacher_name: string;
  teacher_user_id?: number | null;
  subject: string;
  comment: string;
  date: string;
  ticket_id?: number | null;
  is_read?: boolean;
};

type TeacherOption = {
  teacher_id: string;
  recipient_user_id: number | null;
  name: string;
  role: string;
};

// Clean test prefixes and database-style underscores for display/translation only.
// Original names and values remain unchanged for filtering and API navigation.
function cleanDisplayText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/TEST_/gi, '')
    .replace(/_/g, ' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

const normalizeTeacherName = (raw: string): string =>
  raw
    .replace(/^(mr\.|mrs\.|ms\.|miss\.|dr\.|prof\.|shri|smt\.)\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const COLORS = [
  { dot: '#22C55E', bg: '#DCFCE7', text: '#166534' },
  { dot: '#3B82F6', bg: '#DBEAFE', text: '#1E3A8A' },
  { dot: '#F97316', bg: '#FFEDD5', text: '#9A3412' },
  { dot: '#A855F7', bg: '#F3E8FF', text: '#6B21A8' },
  { dot: '#EC4899', bg: '#FCE7F3', text: '#9D174D' },
];

const getInitials = (name: string) => {
  const parts = name.replace(/^(Mr\.|Mrs\.|Ms\.|Miss\.|Dr\.)\s*/i, '').trim().split(' ');
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  if (parts.length === 1 && parts[0].length >= 2) return parts[0].substring(0, 2).toUpperCase();
  return 'TR';
};

// ── localStorage helpers ──────────────────────────────────────────────────────

function getReadRemarkIds(studentId: number): Set<number> {
  try {
    const raw = localStorage.getItem(`sgs_read_remarks_${studentId}`);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch { return new Set(); }
}

function saveReadRemarkIds(studentId: number, ids: Set<number>) {
  try {
    localStorage.setItem(`sgs_read_remarks_${studentId}`, JSON.stringify([...ids]));
  } catch { /* ignore */ }
}

// ── Remark Detail Modal ───────────────────────────────────────────────────────

function RemarkModal({
  remark,
  displayText,
  displayTeacher,
  displaySubject,
  labels,
  onClose,
  onTalkToTeacher,
}: {
  remark: RemarkData;
  displayText: string;
  displayTeacher: string;
  displaySubject: string;
  labels: string[];
  onClose: () => void;
  onTalkToTeacher: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-slate-800 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] border border-white/10">
        <div className="flex justify-between items-center px-6 py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3">
            <span className="text-xl">💬</span>
            <div>
              <h3 className="font-bold text-white">{displayTeacher}</h3>
              <p className="text-xs text-slate-400 mt-0.5">{displaySubject} · {remark.date}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white text-xl font-bold leading-none">×</button>
        </div>
        <div className="p-6 overflow-y-auto flex-1">
          <p className="text-sm font-medium text-slate-300 leading-relaxed whitespace-pre-line">{displayText}</p>
        </div>
        <div className="px-6 pb-6 pt-2 shrink-0 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border font-semibold text-sm text-slate-300 hover:bg-white/10 transition-colors"
            style={{ borderColor: 'rgba(255,255,255,0.15)' }}
          >
            {labels[0]}
          </button>
          <button
            onClick={onTalkToTeacher}
            className="flex-1 py-2.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors"
            style={{ color: '#7E22CE', background: '#F3E8FF', border: '1px solid #E9D5FF' }}
          >
            💬 {labels[1]}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function RemarksHistory() {
  const router = useRouter();
  const { studentId, setStudentId, parentId, language, setLanguage } = useDashboard();
  const [remarks,     setRemarks]     = useState<RemarkData[]>([]);
  const [isLoading,   setIsLoading]   = useState(true);
  const [selectedTeacher, setSelectedTeacher] = useState<string>('ALL');
  const [classTeachers,   setClassTeachers]   = useState<TeacherOption[]>([]);

  useEffect(() => {
    setSelectedTeacher('ALL');
    setClassTeachers([]);
    if (!studentId) return;
    let cancelled = false;
    fetchConversationRecipients(studentId)
      .then(list => {
        if (cancelled) return;
        const seen = new Set<string>();
        const unique: TeacherOption[] = [];
        for (const t of (Array.isArray(list) ? list : []) as TeacherOption[]) {
          const norm = normalizeTeacherName(t.name || '');
          const key = t.recipient_user_id != null ? `u:${t.recipient_user_id}` : `n:${norm}`;
          if (!norm || seen.has(key)) continue;
          seen.add(key);
          unique.push(t);
        }
        setClassTeachers(unique);
      })
      .catch(() => {
        if (!cancelled) setClassTeachers([]);
      });
    return () => { cancelled = true; };
  }, [studentId]);
  const [readIds,     setReadIds]     = useState<Set<number>>(new Set());
  const [modalRemark, setModalRemark] = useState<{
    remark: RemarkData;
    displayText: string;
    displayTeacher: string;
    displaySubject: string;
  } | null>(null);

  const { displayed: pageTexts } = useTranslation(
    [
      'Teacher Remarks History',
      'View all remarks and feedback shared by teachers.',
      'Translating…',
      'All Teachers',
      'No remarks found.',
      'Check back later for teacher feedback.',
      'New',
      'View full conversation →',
      '💬 Talk to Teacher',
      'Close',
    ],
    language
  );

  const { speaking, speak, fallbackLang } = useTTS();

  useEffect(() => {
    if (!studentId) return;
    setReadIds(getReadRemarkIds(studentId));
  }, [studentId]);

  useEffect(() => {
    if (!studentId) { setIsLoading(false); return; }
    let cancelled = false;

    const loadHistory = async (showSpinner = true) => {
      if (showSpinner) setIsLoading(true);
      try {
        const [result, notifs] = await Promise.all([
          fetchRemarksHistory(studentId),
          fetchNotifications(studentId).catch(() => []),
        ]);
        if (cancelled) return;

        const baseRemarks: RemarkData[] = Array.isArray(result) ? result : [];
        const existingComments = new Set(
          baseRemarks.map(r => `${(r.comment ?? '').trim().toLowerCase()}|${(r.teacher_name ?? '').trim().toLowerCase()}`),
        );

        const readNotifSet = readNotificationIds(parentId || 0, studentId);
        const matchedTeacherNotifs = (Array.isArray(notifs) ? notifs : []).filter((n: any) => {
          const t = String(n?.type ?? '').toLowerCase();
          return t === 'teacher_notification' || t === 'teacher_message' || t === 'message';
        });

        const teacherNotifRemarks: RemarkData[] = matchedTeacherNotifs
          .map((n: any, idx: number) => {
            const rawId = String(n?.id ?? '');
            const numericPart = parseInt(rawId.replace(/\D+/g, ''), 10);
            const syntheticId = !Number.isNaN(numericPart) && numericPart > 0 ? -numericPart : -(idx + 1000);
            const convId = n?.conv_id ?? n?.ticket_id ?? null;
            const rawSender = String(n?.sender_name || n?.teacher_name || '').trim();
            const titleText = String(n?.subject || n?.title || '');
            const fromMatch = titleText.match(/message from\s+(.+)$/i);
            const resolvedSender =
              rawSender && rawSender.toLowerCase() !== 'faculty' && rawSender.toLowerCase() !== 'teacher'
                ? rawSender
                : (fromMatch && fromMatch[1].trim() ? fromMatch[1].trim() : 'Faculty');
            return {
              remark_id: syntheticId,
              teacher_name: resolvedSender,
              subject: n?.subject || n?.title || 'Faculty Message',
              comment: n?.message || n?.title || '',
              date: n?.date || n?.created_at || new Date().toISOString(),
              ticket_id: convId,
              is_read: true,
            };
          })
          .filter((item: RemarkData) => {
            const key = `${item.comment.trim().toLowerCase()}|${item.teacher_name.trim().toLowerCase()}`;
            return item.comment.trim().length > 0 && !existingComments.has(key);
          });

        const merged = [...teacherNotifRemarks, ...baseRemarks];
        setRemarks(merged);

        const prevReadIds = getReadRemarkIds(studentId);
        const ids = new Set<number>([
          ...prevReadIds,
          ...merged.map(r => r.remark_id),
        ]);
        saveReadRemarkIds(studentId, ids);
        setReadIds(ids);

        const nextNotifIds = new Set<string>(readNotifSet);
        for (const n of matchedTeacherNotifs) {
          if (n?.id !== undefined && n?.id !== null) {
            nextNotifIds.add(String(n.id));
          }
        }
        if (nextNotifIds.size > readNotifSet.size) {
          saveNotificationIds(parentId || 0, studentId, nextNotifIds);
        }
      } catch (err) {
        console.error('[SGS] Remarks: failed to load', err);
      } finally {
        if (!cancelled && showSpinner) setIsLoading(false);
      }
    };
    loadHistory(true);
    const interval = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        loadHistory(false);
      }
    }, 5000);
    const onRead = () => loadHistory(false);
    window.addEventListener(NOTIFICATION_READ_EVENT, onRead);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener(NOTIFICATION_READ_EVENT, onRead);
    };
  }, [studentId, parentId]);

  const filtered = useMemo(() => {
    if (selectedTeacher === 'ALL') return remarks;
    const allFilterTeachers: TeacherOption[] = Array.from(
      new Map<string, TeacherOption>([
        ...classTeachers.map(t => [normalizeTeacherName(t.name), t] as const),
        ...remarks
          .filter(r => r.teacher_name && !['teacher', 'faculty', 'admin'].includes(r.teacher_name.trim().toLowerCase()))
          .map(r => [
            normalizeTeacherName(r.teacher_name),
            {
              teacher_id: r.teacher_user_id ? `u-${r.teacher_user_id}` : `r-${normalizeTeacherName(r.teacher_name)}`,
              recipient_user_id: r.teacher_user_id ?? null,
              name: r.teacher_name.trim(),
              role: 'Teacher',
            },
          ] as const),
      ]).values()
    );
    const chosen = allFilterTeachers.find(t => t.teacher_id === selectedTeacher);
    if (!chosen) return remarks;
    const targetNorm = normalizeTeacherName(chosen.name);
    return remarks.filter(r => {
      if (
        chosen.recipient_user_id != null &&
        r.teacher_user_id != null &&
        Number(chosen.recipient_user_id) === Number(r.teacher_user_id)
      ) {
        return true;
      }
      const subjMatch = String(r.subject || '').match(/message from\s+(.+)$/i);
      const rawRemarkTeacher =
        subjMatch && subjMatch[1].trim()
          ? subjMatch[1].trim()
          : (r.teacher_name || '');
      const remarkNorm = normalizeTeacherName(rawRemarkTeacher);
      if (!targetNorm || !remarkNorm) return false;
      return (
        remarkNorm === targetNorm ||
        remarkNorm.includes(targetNorm) ||
        targetNorm.includes(remarkNorm)
      );
    });
  }, [remarks, selectedTeacher, classTeachers]);

  const commentTexts = useMemo(
    () => filtered.map(r => r.comment),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filtered.map(r => r.remark_id).join(',')],
  );

  const teacherNameTexts = useMemo(
    () => filtered.map(r => cleanDisplayText(r.teacher_name)),
    [filtered.map(r => r.remark_id).join(',')]
  );
  const subjectTexts = useMemo(
    () => filtered.map(r => cleanDisplayText(r.subject)),
    [filtered.map(r => r.remark_id).join(',')]
  );
  const filterTeacherNames = useMemo(
    () => classTeachers.map(t => cleanDisplayText(t.name)),
    [classTeachers]
  );

  const { displayed: translatedComments, translating: translatingComments } = useTranslation(
    commentTexts.map(cleanDisplayText), language
  );
  const { displayed: translatedTeacherNames, translating: translatingTeacherNames } = useTranslation(
    teacherNameTexts, language
  );
  const { displayed: translatedSubjects, translating: translatingSubjects } = useTranslation(
    subjectTexts, language
  );
  const { displayed: translatedFilterTeacherNames } = useTranslation(filterTeacherNames, language);
  const translating = translatingComments || translatingTeacherNames || translatingSubjects;

  const handleTalkToTeacher = (remark: RemarkData) => {
    setModalRemark(null);
    if (remark.ticket_id) {
      router.push(`/parent/communication?conv=${remark.ticket_id}`);
      return;
    }
    const subjMatch = String(remark.subject || '').match(/message from\s+(.+)$/i);
    const resolvedTeacher =
      subjMatch && subjMatch[1].trim()
        ? subjMatch[1].trim()
        : (remark.teacher_name && remark.teacher_name.toLowerCase() !== 'faculty' ? remark.teacher_name : '');
    const s = encodeURIComponent(`Re: Teacher Remark - ${remark.subject}`);
    const tName = encodeURIComponent(resolvedTeacher);
    const uidPart = remark.teacher_user_id ? `&teacher_user_id=${encodeURIComponent(String(remark.teacher_user_id))}` : '';
    router.push(`/parent/communication?new=1&subject=${s}&category=Academic&teacher_name=${tName}${uidPart}`);
  };

  return (
    <div className="min-h-full flex flex-col font-sans text-slate-200">
      <TopBar
        studentId={studentId}
        setStudentId={setStudentId}
        parentId={parentId}
        language={language}
        setLanguage={setLanguage}
        isLoading={isLoading}
      />

      <div className="flex-1 p-4 md:p-8">
        <div className="max-w-4xl mx-auto">

          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
            <div>
              <div className="flex items-center gap-3">
                <span className="text-3xl" style={{ color: '#A855F7' }}>💬</span>
                <h1 className="text-2xl font-black text-white tracking-tight">{pageTexts[0]}</h1>
              </div>
              <p className="text-slate-400 font-medium mt-1 ml-11">
                {pageTexts[1]}
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {translating && (
                <span className="text-[11px] text-purple-500 font-semibold flex items-center gap-1">
                  <span className="w-3 h-3 rounded-full border-2 border-purple-400 border-t-transparent animate-spin inline-block" />
                  Translating…
                </span>
              )}
              <div className="flex items-center gap-2 rounded-xl px-4 py-2" style={{background:'#1e293b',border:'1px solid rgba(255,255,255,0.1)'}}>
                <span className="text-slate-400">🔻</span>
                <select
                  value={selectedTeacher}
                  onChange={e => setSelectedTeacher(e.target.value)}
                  className="border-none outline-none text-sm font-bold text-white min-w-[120px] cursor-pointer appearance-none"
                  style={{background:'#1e293b',color:'#F8FAFC'}}
                >
              <option value="ALL" className="bg-slate-800 text-white">{pageTexts[3]}</option>
              {Array.from(
                new Map<string, TeacherOption>([
                  ...classTeachers.map(t => [normalizeTeacherName(t.name), t] as const),
                  ...remarks
                    .filter(r => r.teacher_name && !['teacher', 'faculty', 'admin'].includes(r.teacher_name.trim().toLowerCase()))
                    .map(r => [
                      normalizeTeacherName(r.teacher_name),
                      {
                        teacher_id: r.teacher_user_id ? `u-${r.teacher_user_id}` : `r-${normalizeTeacherName(r.teacher_name)}`,
                        recipient_user_id: r.teacher_user_id ?? null,
                        name: r.teacher_name.trim(),
                        role: 'Teacher',
                      },
                    ] as const),
                ]).values()
              ).map(t => (
                <option key={t.teacher_id} value={t.teacher_id} className="bg-slate-800 text-white">
                  {translatedFilterTeacherNames[classTeachers.findIndex(ct => ct.teacher_id === t.teacher_id)] ?? cleanDisplayText(t.name)}
                </option>
              ))}
            </select>
              </div>
            </div>
          </div>

          {isLoading ? (
            <div className="flex justify-center h-64 items-center">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-purple-500" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-20 text-center bg-white/5 rounded-3xl border border-white/10 border-dashed">
              <p className="text-4xl mb-3">📭</p>
              <p className="text-white font-bold text-lg">{pageTexts[4]}</p>
              <p className="text-slate-400 text-sm mt-1">{pageTexts[5]}</p>
            </div>
          ) : (
            <div className="relative pb-10">
              <div className="absolute left-[13px] top-5 bottom-0 w-0.5 bg-white/10 z-0 hidden sm:block" />

              <div className={`space-y-6 relative z-10 transition-opacity duration-200 ${translating ? 'opacity-60' : 'opacity-100'}`}>
                {filtered.map((remark, index) => {
                  const colorConfig = COLORS[index % COLORS.length];
                  const initials    = getInitials(remark.teacher_name || 'TR');
                  const isUnread    = !readIds.has(remark.remark_id);
                  const displayText = translatedComments[index] ?? cleanDisplayText(remark.comment);
                  const displayTeacher = translatedTeacherNames[index] ?? cleanDisplayText(remark.teacher_name);
                  const displaySubject = translatedSubjects[index] ?? cleanDisplayText(remark.subject);
                  const ttsKey      = `remark_${remark.remark_id ?? index}`;
                  const isFallback  = !!fallbackLang && speaking === ttsKey;

                  return (
                    <div key={remark.remark_id || index} className="flex gap-4 sm:gap-5 items-start relative">
                      {/* Timeline dot */}
                      <div className="hidden sm:flex shrink-0 w-7 flex-col items-center pt-5">
                        <div
                          className="w-3 h-3 rounded-full relative z-10"
                          style={{ backgroundColor: colorConfig.dot, boxShadow: '0 0 0 4px #F8FAFC' }}
                        />
                      </div>

                      {/* Content card — click to open modal */}
                      <div
                        onClick={() => setModalRemark({
                          remark,
                          displayText,
                          displayTeacher: translatedTeacherNames[index] ?? cleanDisplayText(remark.teacher_name),
                          displaySubject: translatedSubjects[index] ?? cleanDisplayText(remark.subject),
                        })}
                        className={`flex-1 bg-white/5 rounded-2xl border hover:bg-white/10 transition-all p-4 sm:p-5 cursor-pointer ${isUnread ? 'border-purple-500/40' : 'border-white/10'}`}
                      >
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <div className="flex items-center gap-3">
                            <div
                              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center font-black text-sm tracking-wider shrink-0"
                              style={{ backgroundColor: colorConfig.bg, color: colorConfig.text }}
                            >
                              {initials}
                            </div>
                            <div>
                              <h3 className="font-black text-white text-sm sm:text-base leading-tight">
                                {displayTeacher}
                              </h3>
                              <div className="flex flex-wrap items-center gap-2 mt-1">
                                <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-slate-400 bg-white/10 px-2 py-0.5 rounded border border-white/10">
                                  {displaySubject}
                                </span>
                                <span className="text-[10px] sm:text-xs font-bold text-slate-400">
                                  {remark.date}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {isUnread && (
                              <div className="bg-[#F3E8FF] text-[#7E22CE] text-[9px] sm:text-[10px] font-black uppercase tracking-wider px-2 py-1 rounded-md">
                                New
                              </div>
                            )}
                            <SpeakBtn
                              textKey={ttsKey}
                              speaking={speaking}
                              fallback={isFallback}
                              onSpeak={() => speak(displayText, language, ttsKey)}
                            />
                          </div>
                        </div>

                        {/* Remark preview text */}
                        <p className="text-sm font-medium text-slate-300 leading-relaxed sm:ml-14 line-clamp-3">
                          {displayText}
                        </p>

                        {/* Communication links */}
                        <div className="sm:ml-14 mt-3 flex items-center gap-3" onClick={e => e.stopPropagation()}>
                          {remark.ticket_id ? (
                            <a
                              href={`/parent/communication?conv=${remark.ticket_id}`}
                              className="text-[11px] font-bold text-purple-600 hover:underline"
                            >
                              {pageTexts[7]}
                            </a>
                          ) : (
                            <button
                              onClick={() => handleTalkToTeacher(remark)}
                              className="text-[11px] font-bold text-purple-600 hover:underline"
                            >
                              💬 {pageTexts[8]}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

            </div>
          )}
        </div>
      </div>

      {/* Remark detail modal */}
      {modalRemark && (
        <RemarkModal
          remark={modalRemark.remark}
          displayText={modalRemark.displayText}
          displayTeacher={modalRemark.displayTeacher}
          displaySubject={modalRemark.displaySubject}
          labels={pageTexts.slice(9, 10).concat(pageTexts[8])}
          onClose={() => setModalRemark(null)}
          onTalkToTeacher={() => handleTalkToTeacher(modalRemark.remark)}
        />
      )}
    </div>
  );
}
