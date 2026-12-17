'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import TopBar from '@/components/TopBar';
import AIInsightPanel from '@/components/AIInsightPanel';
import { fetchDashboardData } from '@/lib/api';
import { useDashboard } from '@/lib/DashboardContext';
import { useTranslation, useTranslatedText } from '@/lib/multilingual';
import { useAIAnalytics } from '@/hooks/useAIAnalytics';

// ── Helpers ───────────────────────────────────────────────────────────────

// Clean test-data prefixes and database-style underscores for display only.
// Original API values remain unchanged for IDs, filters, and backend operations.
function cleanDisplayText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/TEST_/gi, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function timeGreeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : 'Good Evening';
}

function fmtDate(iso: string) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  } catch { return iso; }
}

// ── Sub-components ────────────────────────────────────────────────────────

function StatCard({
  icon, label, value, sub, href, iconBg,
}: {
  icon: string; label: string; value: string | number;
  sub?: string; href?: string; iconBg: string;
}) {
  const card = (
    <div className={`bg-white/5 border border-white/10 rounded-2xl p-4 flex items-center gap-3 transition-all ${href ? 'hover:border-orange-500/40 hover:bg-white/10 cursor-pointer' : ''}`}>
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl shrink-0 ${iconBg}`}>{icon}</div>
      <div className="flex-1 min-w-0">
        <p className="text-[11px] text-slate-300 font-semibold uppercase tracking-wide">{label}</p>
        <p className="text-xl font-black text-white mt-0.5 leading-tight">{value}</p>
        {sub && <p className="text-[11px] text-slate-300 mt-0.5">{sub}</p>}
      </div>
      {href && <span className="text-slate-500 text-base shrink-0">›</span>}
    </div>
  );
  return href ? <Link href={href}>{card}</Link> : card;
}

function SectionCard({ title, children, action }: {
  title: string;
  children: React.ReactNode;
  action?: { label: string; href: string };
}) {
  return (
    <div className="bg-white/5 border border-white/10 rounded-2xl p-5 flex flex-col">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-bold text-white text-sm">{title}</h3>
        {action && (
          <Link href={action.href} className="text-[11px] text-orange-400 font-bold hover:underline shrink-0">
            {action.label}
          </Link>
        )}
      </div>
      {children}
    </div>
  );
}

function EmptyState({ icon, text }: { icon: string; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-8 text-center">
      <span className="text-3xl mb-2">{icon}</span>
      <p className="text-sm text-slate-400">{text}</p>
    </div>
  );
}

function AlertPill({ type, priority, displayPriority }: { type: string; priority?: string; displayPriority?: string }) {
  const p = priority?.toUpperCase() ?? (type === 'warning' ? 'HIGH' : type === 'medium' ? 'MED' : 'LOW');
  const cls =
    p === 'HIGH'   ? 'text-red-600 bg-red-50' :
    p === 'MEDIUM' || p === 'MED' ? 'text-orange-600 bg-orange-50' :
    'text-green-700 bg-green-50';
  return (
    <span className={`text-[10px] font-black px-2 py-0.5 rounded-md shrink-0 ${cls}`}>{displayPriority ?? p}</span>
  );
}

function recIcon(type: string) {
  const map: Record<string, string> = {
    // attendance: '📅',  // removed – attendance module removed
    task: '📋', academic: '📘', praise: '🌟',
  };
  return map[type] ?? '💡';
}

function notifStyle(type: string): { icon: string; bg: string } {
  const map: Record<string, { icon: string; bg: string }> = {
    warning:      { icon: '⚠️', bg: 'bg-red-50' },
    announcement: { icon: '📢', bg: 'bg-blue-50' },
    success:      { icon: '✅', bg: 'bg-green-50' },
    info:         { icon: '💬', bg: 'bg-purple-50' },
    ticket_reply: { icon: '🎫', bg: 'bg-indigo-50' },
  };
  return map[type] ?? { icon: '🔔', bg: 'bg-gray-50' };
}

const BAR_COLORS = [
  'bg-green-500', 'bg-blue-500', 'bg-purple-500',
  'bg-yellow-500', 'bg-red-400', 'bg-teal-500',
];

// ── Main Page ─────────────────────────────────────────────────────────────

export default function ParentDashboard() {
  const { studentId, setStudentId, parentId, parentName, language, setLanguage } = useDashboard();
  const { displayed: dashboardTexts } = useTranslation(
  [
    'AI-Powered Parent Portal',
    'Welcome,',
    "Your child's progress, straight from their teachers — powered by SWAIS AI.",
    'Viewing',
    'Dashboard',
    'Class',
    'Translating content…',
    'Learning Progress',
    'Pending Tasks',
    'Notices',
    'Quiz Avg',
    'Tracking progress',
    'Strong performance',
    'Good progress',
    'Needs improvement',
    'Needs attention',
    'All caught up',
    'Assignments due',
    'Nothing new',
    'New notices posted',
    'No quizzes yet',
    'Average',
    'Action Required',
    'All Assignments →',
    'Nothing urgent right now.',
    'Upcoming Deadlines',
    'No upcoming deadlines.',
    'Today',
    'Performance Summary',
    'View Quizzes →',
    'No quiz data available yet.',
    'Strongest',
    'Needs Work',
    'Avg Score',
    '{dashboardTexts[52]}',
    'Recommendations',
    'Everything looks great! Keep it up.',
    'AI Parent Insight',
    'Generate AI Insight',
    'Recent Activity',
    'View Notices →',
    'No new notifications right now.',
    'Good Morning',
    'Good Afternoon',
    'Good Evening',
    'Good performance',
    'Average',
    'No upcoming deadlines.',
    'Today',
    'Strongest',
    'Needs Work',
    'Avg Score',
    'Subject breakdown unavailable.',
    'Everything looks great! Keep it up.',
    'Generate AI Insight',
    'View Notices →',
    'Failed to load dashboard. Please try again.',
    'HIGH',
    'MED',
    'LOW',
  ],
  language
);
  const greetName = cleanDisplayText(parentName ?? 'Parent') || 'Parent';
  const nameParts = greetName.split(/\s+/).filter(Boolean);
  const hasTitle = /^(mr\.?|mrs\.?|ms\.?|miss|dr\.?|prof\.?|shri|smt\.?)$/i.test(nameParts[0] ?? '');
  const greetingLabel =
    hasTitle && nameParts.length >= 2
      ? `${nameParts[0]} ${nameParts[nameParts.length - 1]}`
      : greetName;
  const { displayed: translatedGreetingName } = useTranslatedText(greetingLabel, language);
  const greetingTextIndex = new Date().getHours() < 12 ? 42 : new Date().getHours() < 17 ? 43 : 44;
  const greetInitials = greetingLabel.split(/\s+/).map((w: string) => w[0]).join('').slice(0, 2).toUpperCase() || 'P';
  const [data,      setData]      = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error,     setError]     = useState<string | null>(null);

  const { status: aiStatus, analysis, errorType, generate } = useAIAnalytics('all', parentId);

  // Translate AI insight — holds null until translated so panel stays in
  // loading state (no English flash). Language switch never regenerates AI.
  const { displayed: translatedInsight, translating: translatingInsight } =
    useTranslatedText(analysis, language);
  const panelStatus = aiStatus === 'success' && translatingInsight ? 'loading' : aiStatus;

  useEffect(() => {
    if (!studentId) { setIsLoading(false); return; }
    const load = async () => {
      setIsLoading(true); setError(null); setData(null);
      try {
        console.log('[SGS] Dashboard: fetching for student_id', studentId);
        setData(await fetchDashboardData(studentId));
      }
      catch { setError('Failed to load dashboard. Please try again.'); }
      finally { setIsLoading(false); }
    };
    load();
  }, [studentId]);

  // ── Extract real data ────────────────────────────────────────────────────
  const studentName    = data?.student?.full_name  ?? '';
  const className      = data?.student?.class_name ?? '';
  const section        = data?.student?.section    ?? '';
  // const attendancePct  = data?.attendance_trend?.percentage ?? '—'; // removed – attendance module removed
  // const attendanceHeat = data?.attendance_heat ?? '';               // removed – attendance module removed
  const pendingCount   = data?.daily_summary?.assignments_pending ?? 0;
  const noticesCount   = data?.daily_summary?.notices_today ?? 0;
  const alerts         = (data?.alerts                ?? []) as any[];
  const deadlines      = (data?.upcoming_deadlines    ?? []) as any[];
  const recs           = (data?.smart_recommendations ?? []) as any[];
  const notifications  = (data?.notifications         ?? []) as any[];
  const subjectPerf    = (data?.subject_performance   ?? []) as any[];
  const strongest      = data?.performance_summary?.strongest_subject ?? null;
  const weakest        = data?.performance_summary?.weakest_subject   ?? null;
  const avgScore       = data?.performance_summary?.avg_score         ?? null;

  // Compute avg quiz % from quiz list if schema field not yet populated
  const quizList   = (data?.quiz ?? []) as any[];
  const computedAvg = quizList.length > 0
    ? Math.round(
        quizList.reduce((acc: number, q: any) => {
          const s = parseFloat(q.score) || 0;
          const t = parseFloat(q.total) || 1;
          return acc + (s / t) * 100;
        }, 0) / quizList.length
      )
    : null;
  const displayAvg = avgScore ?? computedAvg;

  // Stable source arrays — only rebuild when underlying data changes
  const alertMsgTexts  = useMemo(() => alerts.map((a: any)   => cleanDisplayText(a.message)), [alerts]);
  const alertSubjectTexts = useMemo(() => alerts.map((a: any) => cleanDisplayText(a.subject)), [alerts]);
  const deadTitleTexts = useMemo(() => deadlines.map((d: any) => cleanDisplayText(d.title)), [deadlines]);
  const deadlineTypeTexts = useMemo(() => deadlines.map((d: any) => cleanDisplayText(d.type)), [deadlines]);
  const recMsgTexts    = useMemo(() => recs.map((r: any)      => cleanDisplayText(r.message)), [recs]);
  const recActionTexts = useMemo(() => recs.map((r: any)      => cleanDisplayText(r.action_text)), [recs]);
  const notificationTitleTexts = useMemo(() => notifications.map((n: any) => cleanDisplayText(n.title)), [notifications]);
  const subjectNameTexts = useMemo(() => subjectPerf.map((s: any) => cleanDisplayText(s.subject)), [subjectPerf]);

  const { displayed: dispAlertMsgs,    translating: translatingAlerts    } = useTranslation(alertMsgTexts,  language);
  const { displayed: dispAlertSubjects } = useTranslation(alertSubjectTexts, language);
  const { displayed: dispDeadlineTitles, translating: translatingDeadlines } = useTranslation(deadTitleTexts, language);
  const { displayed: dispDeadlineTypes } = useTranslation(deadlineTypeTexts, language);
  const { displayed: dispRecMsgs,      translating: translatingRecs      } = useTranslation(recMsgTexts,    language);
  const { displayed: dispRecActions } = useTranslation(recActionTexts, language);
  const { displayed: dispNotificationTitles } = useTranslation(notificationTitleTexts, language);
  const { displayed: dispSubjectNames } = useTranslation(subjectNameTexts, language);
  const { displayed: dispStudentName } = useTranslatedText(cleanDisplayText(studentName), language);
  const { displayed: dispClassName } = useTranslatedText(cleanDisplayText(className), language);
  const { displayed: dispStrongest } = useTranslatedText(cleanDisplayText(strongest ?? ''), language);
  const { displayed: dispWeakest } = useTranslatedText(cleanDisplayText(weakest ?? ''), language);

  const translating = translatingAlerts || translatingDeadlines || translatingRecs || translatingInsight;

  // Learning Progress: combine assignment completion (60%) + quiz avg (40%)
  const assignmentCompletion = data?.assignment_completion_pct ?? null;
  const combinedLearning =
    assignmentCompletion !== null && displayAvg !== null
      ? Math.round(assignmentCompletion * 0.6 + displayAvg * 0.4)
      : assignmentCompletion !== null
        ? Math.round(assignmentCompletion)
        : displayAvg !== null
          ? Math.round(displayAvg)
          : null;
  const learningValue = combinedLearning !== null ? `${combinedLearning}%` : '—';
  const learningLabel =
    combinedLearning === null   ? dashboardTexts[11] :
    combinedLearning >= 80      ? dashboardTexts[12] :
    combinedLearning >= 60      ? dashboardTexts[13] :
    combinedLearning >= 40      ? dashboardTexts[14] : dashboardTexts[15];
  const actionRequiredCount = data?.action_required_count ?? (alerts.filter((a: any) => a.priority === 'HIGH').length);

  return (
    <div className="min-h-full flex flex-col text-slate-200 font-sans">
      <TopBar
        studentId={studentId} setStudentId={setStudentId}
        parentId={parentId}
        language={language}   setLanguage={setLanguage}
        isLoading={isLoading}
      />

      <div className="flex-1 p-4 md:p-6 overflow-y-auto">
        <div className="max-w-6xl mx-auto space-y-4">

          {isLoading ? (
            <div className="flex justify-center items-center h-64">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-500" />
            </div>
          ) : error ? (
            <div className="bg-red-500/10 text-red-400 p-6 rounded-xl text-center border border-red-500/20">{error === 'Failed to load dashboard. Please try again.' ? dashboardTexts[56] : error}</div>
          ) : (
            <>
              {/* Greeting */}
              <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#2482e0] via-[#13b0d3] to-[#2385e6] p-6 sm:p-7 shadow-lg border border-white/15">
                <div className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-white/10" />
                <div className="pointer-events-none absolute right-6 -bottom-14 h-36 w-36 rounded-full bg-white/10" />
                <div className="pointer-events-none absolute left-1/2 top-3 h-12 w-12 rounded-full bg-white/10" />

                <div className="relative z-10 flex flex-col gap-2.5">
                  <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-white/20 px-3 py-1 text-xs font-semibold text-white backdrop-blur-xs">
                    <span className="h-1.5 w-1.5 rounded-full bg-white" />
                    {dashboardTexts[0]}
                  </span>

                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white leading-tight">
                    {dashboardTexts[greetingTextIndex]} {translatedGreetingName ?? greetingLabel} &#128075;
                  </h1>

                  <p className="text-sm sm:text-base text-white/95 font-medium max-w-2xl leading-relaxed">
                    {dashboardTexts[2]}
                  </p>

                  {studentName && (
                    <p className="text-xs sm:text-sm text-white/90 pt-0.5 truncate">
                      {dashboardTexts[3]} <span className="font-bold text-white"> {dispStudentName ?? cleanDisplayText(studentName)}</span> {dashboardTexts[4]}
                      {className && (
                        <span className="text-white/85">
                          {' '}&#183;  {dashboardTexts[5]} {dispClassName ?? cleanDisplayText(className)}{section ? ` – ${cleanDisplayText(section)}` : ''}
                        </span>
                      )}
                    </p>
                  )}
                </div>
              </div>

              {/* Translating indicator */}
              {translating && (
                <div className="flex items-center gap-2 text-[11px] text-orange-500 font-semibold px-1">
                  <span className="w-3 h-3 rounded-full border-2 border-orange-400 border-t-transparent animate-spin inline-block" />
                  {dashboardTexts[6]}
                </div>
              )}

              {/* ── Row 1: Quick Stats ── */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <StatCard
                  icon="📈" label={dashboardTexts[7]} value={learningValue}
                  sub={learningLabel} iconBg="bg-purple-50"
                />
                <StatCard
                  icon="📋" label={dashboardTexts[8]} value={pendingCount}
                  sub={pendingCount === 0 ? dashboardTexts[16] : dashboardTexts[17]}
                  href="/parent/assignments" iconBg="bg-blue-50"
                />
                <StatCard
                  icon="🔔" label={dashboardTexts[9]} value={noticesCount}
                  sub={noticesCount === 0 ? dashboardTexts[18] : dashboardTexts[19]}
                  href="/parent/notices" iconBg="bg-yellow-50"
                />
                <StatCard
                  icon="📊" label={dashboardTexts[10]}
                  value={displayAvg !== null ? `${displayAvg}%` : '—'}
                  sub={
                    displayAvg === null   ? dashboardTexts[20]   :
                    displayAvg >= 70      ? dashboardTexts[45]  :
                    displayAvg >= 50      ? dashboardTexts[21]           : dashboardTexts[15]
                  }
                  href="/parent/quiz" iconBg="bg-green-50"
                />
              </div>

              {/* ── Row 2: Action Required + Upcoming Deadlines ── */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                <SectionCard
                  title={`${dashboardTexts[22]}${actionRequiredCount > 0 ? ` (${actionRequiredCount})` : ''}`}
                  action={alerts.length > 0 ? { label: dashboardTexts[23], href: '/parent/assignments' } : undefined}
                >
                  {alerts.length === 0 ? (
                    <EmptyState icon="✅" text={dashboardTexts[24]} />
                  ) : (
                    <div className="space-y-2">
                      {alerts.slice(0, 5).map((a: any, i: number) => (
                        <div
                          key={i}
                          className="flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-white/10 border border-transparent hover:border-white/10 transition-all"
                        >
                          <AlertPill type={a.type} priority={a.priority} displayPriority={a.priority?.toUpperCase() === 'HIGH' ? dashboardTexts[57] : a.priority?.toUpperCase() === 'MED' || a.priority?.toUpperCase() === 'MEDIUM' ? dashboardTexts[58] : dashboardTexts[59]} />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-white truncate">
                              {dispAlertMsgs[i] ?? cleanDisplayText(a.message)}
                            </p>
                            {a.subject && (
                              <p className="text-[11px] text-slate-400 truncate">{dispAlertSubjects[i] ?? cleanDisplayText(a.subject)}</p>
                            )}
                          </div>
                          {a.due && (
                            <span className="text-[11px] text-slate-400 shrink-0">{a.due}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </SectionCard>

                <SectionCard title={dashboardTexts[25]}>
                  {deadlines.length === 0 ? (
                    <EmptyState icon="🎉" text={dashboardTexts[26]} />
                  ) : (
                    <div className="space-y-2">
                      {deadlines.slice(0, 4).map((d: any, i: number) => {
                        const dateObj = d.due_date ? new Date(d.due_date) : null;
                        const mon     = dateObj?.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase() ?? '';
                        const day     = dateObj?.getDate() ?? '';
                        const urgent  = d.days_left <= 2;
                        const warn    = d.days_left <= 5;
                        return (
                          <div
                            key={i}
                            className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-white/10 border border-transparent hover:border-white/10 transition-all"
                          >
                            <div className="w-10 h-10 rounded-xl bg-orange-500/10 flex flex-col items-center justify-center shrink-0">
                              <span className="text-[8px] font-black text-orange-400">{mon}</span>
                              <span className="text-sm font-black text-orange-500 leading-none">{day}</span>
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-semibold text-white truncate">
                                {dispDeadlineTitles[i] ?? cleanDisplayText(d.title)}
                              </p>
                              <p className="text-[11px] text-slate-400 truncate">{dispDeadlineTypes[i] ?? cleanDisplayText(d.type)}</p>
                            </div>
                            <span className={`text-[11px] font-bold shrink-0 ${urgent ? 'text-red-500' : warn ? 'text-orange-500' : 'text-slate-400'}`}>
                              {d.days_left === 0 ? dashboardTexts[27] : `${d.days_left}d`}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </SectionCard>
              </div>

              {/* ── Row 3: Performance Summary + Smart Recommendations ── */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                <SectionCard
                  title={dashboardTexts[28]}
                  action={{ label: dashboardTexts[29], href: '/parent/quiz' }}
                >
                  {!strongest ? (
                    <EmptyState icon="📘" text={dashboardTexts[30]} />
                  ) : (
                    <>
                      <div className="flex gap-2 mb-3 flex-wrap">
                        <div className="flex-1 min-w-[80px] bg-green-50 rounded-xl p-2.5 text-center">
                          <p className="text-[10px] text-gray-400 font-semibold">{dashboardTexts[49]}</p>
                          <p className="text-xs font-black text-green-700 mt-0.5 truncate">{dispStrongest ?? cleanDisplayText(strongest)}</p>
                        </div>
                        <div className="flex-1 min-w-[80px] bg-red-50 rounded-xl p-2.5 text-center">
                          <p className="text-[10px] text-gray-400 font-semibold">{dashboardTexts[50]}</p>
                          <p className="text-xs font-black text-red-600 mt-0.5 truncate">{dispWeakest ?? cleanDisplayText(weakest)}</p>
                        </div>
                        {displayAvg !== null && (
                          <div className="flex-1 min-w-[80px] bg-blue-50 rounded-xl p-2.5 text-center">
                            <p className="text-[10px] text-gray-400 font-semibold">{dashboardTexts[51]}</p>
                            <p className="text-xs font-black text-blue-700 mt-0.5">{displayAvg}%</p>
                          </div>
                        )}
                      </div>

                      {subjectPerf.length > 0 ? (
                        <div className="space-y-2">
                          {subjectPerf.slice(0, 5).map((s: any, i: number) => (
                            <div key={i} className="flex items-center gap-2">
                              <span className="text-xs text-slate-400 w-24 shrink-0 truncate">{dispSubjectNames[i] ?? cleanDisplayText(s.subject)}</span>
                              <div className="flex-1 h-2 bg-white/10 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${BAR_COLORS[i % BAR_COLORS.length]}`}
                                  style={{ width: `${Math.min(100, Math.max(0, s.score))}%` }}
                                />
                              </div>
                              <span className="text-xs font-bold text-slate-300 w-9 text-right shrink-0">
                                {Math.round(s.score)}%
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400 text-center py-2">
                          Subject breakdown unavailable.
                        </p>
                      )}
                    </>
                  )}
                </SectionCard>

                <SectionCard title={`💡 ${dashboardTexts[35]}`}>
                  {recs.length === 0 ? (
                    <EmptyState icon="🌟" text={dashboardTexts[53]} />
                  ) : (
                    <div className="space-y-2">
                      {recs.slice(0, 4).map((r: any, i: number) => (
                        <div key={i} className="flex items-start gap-3 p-3 rounded-xl bg-white/5 border border-white/10">
                          <span className="text-lg shrink-0 mt-0.5">{recIcon(r.type)}</span>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-white">
                              {dispRecMsgs[i] ?? cleanDisplayText(r.message)}
                            </p>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              {dispRecActions[i] ?? cleanDisplayText(r.action_text)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </SectionCard>
              </div>

              {/* ── Row 3b: AI Parent Insight ── */}
              <SectionCard title={`✨ ${dashboardTexts[37]}`}>
                <AIInsightPanel
                  status={panelStatus}
                  analysis={translatedInsight}
                  errorType={errorType}
                  onGenerate={generate}
                  buttonLabel={dashboardTexts[54]}
                  insightLabel={dashboardTexts[37]}
                />
              </SectionCard>

              {/* ── Row 4: Recent Activity ── */}
              <SectionCard
                title={`🔔 ${dashboardTexts[39]}`}
                action={{ label: dashboardTexts[55], href: '/parent/notices' }}
              >
                {notifications.length === 0 ? (
                  <EmptyState icon="📭" text={dashboardTexts[41]} />
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                    {notifications.slice(0, 5).map((n: any, i: number) => {
                      const ns = notifStyle(n.type);
                      return (
                        <Link
                          key={i}
                          href={n.link || '#'}
                          className="flex flex-col items-center text-center gap-1.5 p-3 rounded-xl bg-white/5 border border-white/10 hover:border-orange-500/40 hover:bg-orange-500/10 transition-all"
                        >
                          <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-lg shrink-0">
                            {ns.icon}
                          </div>
                          <p className="text-[11px] text-slate-300 font-medium leading-tight line-clamp-2">{dispNotificationTitles[i] ?? cleanDisplayText(n.title)}</p>
                          <span className="text-[10px] text-slate-500">{fmtDate(n.date)}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </SectionCard>

            </>
          )}
        </div>
      </div>
    </div>
  );
}
