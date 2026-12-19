
'use client';

import { useRouter } from 'next/navigation';
import { useState, useEffect, useMemo, useRef } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend,
} from 'recharts';
import TopBar from '@/components/TopBar';
import { fetchAssessmentHistory } from '@/lib/api';
import { useDashboard } from '@/lib/DashboardContext';
import AIInsightPanel from '@/components/AIInsightPanel';
import { useAIAnalytics } from '@/hooks/useAIAnalytics';
import { useTranslation, useTranslatedText } from '@/lib/multilingual';

// ── Types ─────────────────────────────────────────────────────────────────────

type Assessment = {
  result_id: number;
  assessment_id: number;
  title: string;
  assessment_type: string;
  subject: string;
  chapter_name: string;
  teacher_name: string;
  assessment_date: string;
  date_iso: string;
  marks_obtained: number;
  max_marks: number;
  percentage: number;
  performance_badge: string;
};

// ── Constants ─────────────────────────────────────────────────────────────────

const STATUS_COLORS: Record<
  string,
  { text: string; bg: string; border: string; hex: string }
> = {
  Excellent: {
    text: '#15803D',
    bg: '#F0FDF4',
    border: '#BBF7D0',
    hex: '#22C55E',
  },
  Good: {
    text: '#1D4ED8',
    bg: '#EFF6FF',
    border: '#BFDBFE',
    hex: '#3B82F6',
  },
  Average: {
    text: '#C2410C',
    bg: '#FFF7ED',
    border: '#FED7AA',
    hex: '#F97316',
  },
  'Needs Improvement': {
    text: '#DC2626',
    bg: '#FEF2F2',
    border: '#FECACA',
    hex: '#EF4444',
  },
};

const PIE_COLORS = [
  '#EA580C',
  '#3B82F6',
  '#22C55E',
  '#A855F7',
  '#EAB308',
  '#14B8A6',
  '#EF4444',
  '#F97316',
];

// ── Helpers ───────────────────────────────────────────────────────────────────

const statusColor = (badge: string) =>
  STATUS_COLORS[badge] ?? STATUS_COLORS['Average'];

// ── Sub-components ────────────────────────────────────────────────────────────

const CircularProgress = ({
  pct,
  colorHex,
}: {
  pct: number;
  colorHex: string;
}) => {
  const size = 56;
  const stroke = 5;
  const r = (size - stroke) / 2;
  const circum = r * 2 * Math.PI;
  const offset = circum - (Math.min(pct, 100) / 100) * circum;

  return (
    <div
      className="relative flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg
        className="transform -rotate-90"
        width={size}
        height={size}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="rgba(255,255,255,0.1)"
          strokeWidth={stroke}
          fill="none"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={colorHex}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={circum}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>

      <span
        className="absolute text-xs font-black"
        style={{ color: colorHex }}
      >
        {Math.round(pct)}%
      </span>
    </div>
  );
};

const StatCard = ({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) => (
  <div className="bg-white/5 rounded-2xl border border-white/10 p-5">
    <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
      {label}
    </p>
    <p className="text-3xl font-black text-white">{value}</p>
    <p className="text-xs font-semibold text-slate-400 mt-1">
      {sub}
    </p>
  </div>
);

// ── Skeleton placeholders ─────────────────────────────────────────────────────

const SkeletonCard = () => (
  <div className="bg-white/5 rounded-2xl border border-white/10 p-5 animate-pulse">
    <div className="h-3 bg-white/10 rounded w-2/3 mb-3" />
    <div className="h-8 bg-white/10 rounded w-1/2 mb-2" />
    <div className="h-3 bg-white/10 rounded w-1/3" />
  </div>
);

const SkeletonAssessmentCard = () => (
  <div className="bg-white/5 rounded-2xl border border-white/10 p-5 animate-pulse flex gap-4 items-start">
    <div className="w-14 h-14 rounded-full bg-white/10 shrink-0" />
    <div className="flex-1 space-y-2">
      <div className="h-3 bg-white/10 rounded w-1/4" />
      <div className="h-4 bg-white/10 rounded w-3/4" />
      <div className="h-3 bg-white/10 rounded w-1/2" />
      <div className="h-6 bg-white/10 rounded w-1/3" />
    </div>
  </div>
);

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function AssessmentsPage() {
  const router = useRouter();

  const {
    studentId,
    setStudentId,
    parentId,
    language,
    setLanguage,
  } = useDashboard();

  const { displayed: assessmentTexts } = useTranslation(
    [
      'Assessments',
      "View your child's assessment history and academic performance.",
      'All Subjects',
      'All Time',
      'Current Academic Year',
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
      'Quarter 1',
      'Quarter 2',
      'Quarter 3',
      'Quarter 4',
      'Custom Date Range',
      'result',
      'results',
      'From',
      'To',
      'Total Assessments',
      'Completed',
      'Average Percentage',
      'Overall performance',
      'Highest Score',
      'Top result',
      'Lowest Score',
      'Needs focus',
      'Performance Trend',
      'Percentage over time',
      'Subject-wise Performance',
      'Average percentage by subject',
      'Avg %',
      'No data for selected filters',
      'No assessments found.',
      'Try adjusting your subject or exam type filters.',
      'View Details',
      'Talk to Teacher',
      'out of',
      'marks',
      'Assessment Information',
      'Subject',
      'Chapter',
      'Teacher',
      'Assessment Type',
      'Date',
      'Max Marks',
      'AI Performance Summary',
      'Generate AI Summary',
      'AI Insight',
    ],
    language
  );

  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [subjectFilter, setSubjectFilter] = useState('All Subjects');
  const [examFilter, setExamFilter] = useState('All Exams');
  const [assessmentTypeFilter, setAssessmentTypeFilter] =
    useState('All Types');

  // Exam names such as PT1 English and PT2 English come from the title field.
  const exams = useMemo(
    () => [
      'All Exams',
      ...Array.from(
        new Set(
          assessments
            .map(a => a.title?.trim())
            .filter((title): title is string => Boolean(title))
        )
      ).sort((a, b) => a.localeCompare(b)),
    ],
    [assessments]
  );

  // Assessment categories such as Quiz, Test, Exam, and Assignment.
  const assessmentTypes = useMemo(
    () => [
      'All Types',
      ...Array.from(
        new Set(
          assessments
            .map(a => a.assessment_type?.trim())
            .filter((type): type is string => Boolean(type))
        )
      ).sort((a, b) => a.localeCompare(b)),
    ],
    [assessments]
  );

  const filtered = useMemo(() => {
    return assessments.filter(a => {
      if (
        subjectFilter !== 'All Subjects' &&
        a.subject !== subjectFilter
      ) return false;

      if (
        examFilter !== 'All Exams' &&
        a.title !== examFilter
      ) return false;

      if (
        assessmentTypeFilter !== 'All Types' &&
        a.assessment_type !== assessmentTypeFilter
      ) return false;

      return true;
    });
  }, [assessments, subjectFilter, examFilter, assessmentTypeFilter]);

  const [modalData, setModalData] = useState<Assessment | null>(null);

  const {
    status: aiStatus,
    analysis: aiAnalysis,
    errorType: aiErrorType,
    generate: generateAI,
    reset: resetAI,
  } = useAIAnalytics(
    'single',
    parentId,
    modalData?.subject ?? ''
  );

  // Reset AI state whenever a different assessment modal is opened
  const prevSubjectRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    const subject = modalData?.subject;

    if (subject !== prevSubjectRef.current) {
      prevSubjectRef.current = subject;
      resetAI();
    }
  }, [modalData?.subject, resetAI]);

  // ── Fetch assessments ─────────────────────────────────────────────────────

  useEffect(() => {
    if (!studentId) {
      setIsLoading(false);
      return;
    }

    const load = async () => {
      setIsLoading(true);
      setModalData(null);

      setSubjectFilter('All Subjects');
      setExamFilter('All Exams');
      setAssessmentTypeFilter('All Types');

      try {
        console.log(
          '[SGS] Assessments: fetching for student_id',
          studentId
        );

        const data = await fetchAssessmentHistory(studentId);

        setAssessments(data ?? []);
      } catch (e) {
        console.error(
          '[SGS] Assessments: failed to load',
          e
        );

        setAssessments([]);
      } finally {
        setIsLoading(false);
      }
    };

    load();
  }, [studentId]);

  // ── Derived subjects list ─────────────────────────────────────────────────

  const subjects = useMemo(
    () => [
      'All Subjects',
      ...Array.from(
        new Set(
          assessments
            .map(a => a.subject?.trim())
            .filter((subject): subject is string => Boolean(subject))
        )
      ),
    ],
    [assessments]
  );

  const { displayed: translatedSubjects } = useTranslation(
    subjects,
    language
  );

  // ── Translation: exam names and assessment types ───────────────────────────

  const { displayed: translatedExams } = useTranslation(
    exams,
    language
  );

  const { displayed: translatedAssessmentTypes } = useTranslation(
    assessmentTypes,
    language
  );

  // ── Translation: card list ────────────────────────────────────────────────

  const cardTitleTexts = useMemo(
    () => filtered.map(a => a.title),
    [filtered]
  );

  const cardChapterTexts = useMemo(
    () => filtered.map(a => a.chapter_name),
    [filtered]
  );

  const cardTeacherTexts = useMemo(
    () => filtered.map(a => a.teacher_name),
    [filtered]
  );

  const cardSubjectTexts = useMemo(
    () => filtered.map(a => a.subject),
    [filtered]
  );

  const cardTypeTexts = useMemo(
    () => filtered.map(a => a.assessment_type),
    [filtered]
  );

  const cardBadgeTexts = useMemo(
    () => filtered.map(a => a.performance_badge),
    [filtered]
  );

  const { displayed: dispTitles } = useTranslation(
    cardTitleTexts,
    language
  );

  const { displayed: dispChapters } = useTranslation(
    cardChapterTexts,
    language
  );

  const { displayed: dispTeachers } = useTranslation(
    cardTeacherTexts,
    language
  );

  const { displayed: dispSubjects } = useTranslation(
    cardSubjectTexts,
    language
  );

  const { displayed: dispTypes } = useTranslation(
    cardTypeTexts,
    language
  );

  const { displayed: dispBadges } = useTranslation(
    cardBadgeTexts,
    language
  );

  // ── Translation: open modal ──────────────────────────────────────────────

  const modalTextArr = useMemo(
    () =>
      modalData
        ? [
            modalData.title,
            modalData.chapter_name,
            modalData.teacher_name,
            modalData.subject,
            modalData.assessment_type,
            modalData.performance_badge,
          ]
        : [],
    [modalData]
  );

  const { displayed: dM } = useTranslation(
    modalTextArr,
    language
  );

  // ── Translation: AI performance summary ──────────────────────────────────

  const {
    displayed: translatedAISummary,
    translating: translatingAISummary,
  } = useTranslatedText(aiAnalysis, language);

  const aiPanelStatus =
    aiStatus === 'success' && translatingAISummary
      ? 'loading'
      : aiStatus;

  // ── Summary cards ─────────────────────────────────────────────────────────

  const stats = useMemo(() => {
    if (!filtered.length) {
      return {
        total: 0,
        avg: 0,
        highest: 0,
        lowest: 0,
      };
    }

    const pcts = filtered.map(a => a.percentage);

    return {
      total: filtered.length,
      avg: pcts.reduce((s, v) => s + v, 0) / pcts.length,
      highest: Math.max(...pcts),
      lowest: Math.min(...pcts),
    };
  }, [filtered]);

  // ── Chart data ────────────────────────────────────────────────────────────

  const trendData = useMemo(
    () =>
      [...filtered]
        .sort((a, b) => a.date_iso.localeCompare(b.date_iso))
        .map(a => ({
          label: a.assessment_date,
          percentage: a.percentage,
        })),
    [filtered]
  );

  const subjectData = useMemo(() => {
    const map: Record<string, number[]> = {};

    for (const a of filtered) {
      (map[a.subject] = map[a.subject] ?? []).push(a.percentage);
    }

    return Object.entries(map).map(([subject, vals]) => ({
      subject,
      avg_percentage: Math.round(
        vals.reduce((s, v) => s + v, 0) / vals.length
      ),
    }));
  }, [filtered]);

  const chartSubjectTexts = useMemo(
    () => subjectData.map(item => item.subject),
    [subjectData]
  );

  const { displayed: translatedChartSubjects } = useTranslation(
    chartSubjectTexts,
    language
  );

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-full flex flex-col font-sans">
      <TopBar
        studentId={studentId}
        setStudentId={setStudentId}
        parentId={parentId}
        language={language}
        setLanguage={setLanguage}
        isLoading={isLoading}
      />

      <div className="flex-1 p-4 md:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-6">

          {/* ── HEADER ─────────────────────────────────────────────────── */}

          <div>
            <h1 className="text-3xl font-black text-white leading-tight">
              {assessmentTexts[0]}
            </h1>

            <p className="text-sm font-medium text-slate-400 mt-1">
              {assessmentTexts[1]}
            </p>
          </div>

          {/* ── FILTER BAR ─────────────────────────────────────────────── */}

          <div className="bg-white/5 rounded-xl border border-white/10 p-3 space-y-3">
            <div className="flex flex-wrap items-center gap-3">

              {/* Subject filter */}

              <select
                value={subjectFilter}
                onChange={e => setSubjectFilter(e.target.value)}
                className="bg-slate-800 border border-white/10 text-white text-sm font-semibold rounded-lg px-3 py-2 outline-none min-w-[120px] flex-1 sm:flex-none"
              >
                {subjects.map((s, index) => (
                  <option key={s} value={s}>
                    {translatedSubjects[index] ?? s}
                  </option>
                ))}
              </select>

              {/* Exam filter: PT1 English, PT2 English, etc. */}
              <select
                value={examFilter}
                onChange={e => setExamFilter(e.target.value)}
                className="bg-slate-800 border border-white/10 text-white text-sm font-semibold rounded-lg px-3 py-2 outline-none min-w-[140px] flex-1 sm:flex-none"
              >
                {exams.map((exam, index) => (
                  <option key={exam} value={exam}>
                    {translatedExams[index] ?? exam}
                  </option>
                ))}
              </select>

              {/* Assessment Type filter: Quiz, Test, Exam, Assignment, etc. */}
              <select
                value={assessmentTypeFilter}
                onChange={e => setAssessmentTypeFilter(e.target.value)}
                className="bg-slate-800 border border-white/10 text-white text-sm font-semibold rounded-lg px-3 py-2 outline-none min-w-[140px] flex-1 sm:flex-none"
              >
                {assessmentTypes.map((type, index) => (
                  <option key={type} value={type}>
                    {translatedAssessmentTypes[index] ?? type}
                  </option>
                ))}
              </select>

              {/* Result count */}

              {filtered.length > 0 && (
                <span className="text-xs font-semibold text-slate-400 ml-auto">
                  {filtered.length}{' '}
                  {filtered.length !== 1
                    ? assessmentTexts[23]
                    : assessmentTexts[22]}
                </span>
              )}
            </div>
          </div>

          {/* ── LOADING ────────────────────────────────────────────────── */}

          {isLoading ? (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map(i => (
                  <SkeletonCard key={i} />
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[0, 1, 2].map(i => (
                  <SkeletonAssessmentCard key={i} />
                ))}
              </div>
            </>
          ) : (
            <>
              {/* ── SUMMARY CARDS ──────────────────────────────────────── */}

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <StatCard
                  label={assessmentTexts[26]}
                  value={stats.total.toString()}
                  sub={assessmentTexts[27]}
                />

                <StatCard
                  label={assessmentTexts[28]}
                  value={`${stats.avg.toFixed(1)}%`}
                  sub={assessmentTexts[29]}
                />

                <StatCard
                  label={assessmentTexts[30]}
                  value={`${stats.highest}%`}
                  sub={assessmentTexts[31]}
                />

                <StatCard
                  label={assessmentTexts[32]}
                  value={`${stats.lowest}%`}
                  sub={assessmentTexts[33]}
                />
              </div>

              {/* ── CHARTS ──────────────────────────────────────────────── */}

              {filtered.length > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

                  {/* Chart 1 — Performance Trend */}

                  <div className="bg-white/5 rounded-2xl border border-white/10 p-5">
                    <p className="text-xs font-black uppercase tracking-wider text-slate-400 mb-1">
                      {assessmentTexts[34]}
                    </p>

                    <p className="text-sm font-bold text-slate-300 mb-4">
                      {assessmentTexts[35]}
                    </p>

                    <div style={{ height: 240 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart
                          data={trendData}
                          margin={{
                            top: 5,
                            right: 10,
                            left: -20,
                            bottom: 40,
                          }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="rgba(255,255,255,0.08)"
                          />

                          <XAxis
                            dataKey="label"
                            tick={{
                              fontSize: 10,
                              fill: '#94A3B8',
                              fontWeight: 600,
                            }}
                            angle={-40}
                            textAnchor="end"
                            interval="preserveStartEnd"
                          />

                          <YAxis
                            domain={[0, 100]}
                            tick={{
                              fontSize: 10,
                              fill: '#94A3B8',
                              fontWeight: 600,
                            }}
                            tickFormatter={(v: number) => `${v}%`}
                          />

                          <Tooltip
                            formatter={(v: unknown) => [
                              `${v ?? 0}%`,
                              'Percentage',
                            ]}
                            contentStyle={{
                              borderRadius: 12,
                              border: '1px solid rgba(255,255,255,0.1)',
                              background: '#1e293b',
                              color: '#f1f5f9',
                              fontSize: 12,
                              fontWeight: 600,
                            }}
                          />

                          <Line
                            type="monotone"
                            dataKey="percentage"
                            stroke="#EA580C"
                            strokeWidth={2.5}
                            dot={{
                              r: 4,
                              fill: '#EA580C',
                              strokeWidth: 0,
                            }}
                            activeDot={{ r: 6 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Chart 2 — Subject-wise Performance */}

                  <div className="bg-white/5 rounded-2xl border border-white/10 p-5">
                    <p className="text-xs font-black uppercase tracking-wider text-slate-400 mb-1">
                      {assessmentTexts[36]}
                    </p>

                    <p className="text-sm font-bold text-slate-300 mb-4">
                      {assessmentTexts[37]}
                    </p>

                    {subjectData.length > 0 ? (
                      <div style={{ height: 240 }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart margin={{ top: 10, right: 25, bottom: 10, left: 25 }}>
                            <Pie
                              data={subjectData.map((item, index) => ({
                                ...item,
                                subject:
                                  translatedChartSubjects[index] ??
                                  item.subject,
                              }))}
                              dataKey="avg_percentage"
                              nameKey="subject"
                              cx="50%"
                              cy="50%"
                              outerRadius={65}
                              // eslint-disable-next-line @typescript-eslint/no-explicit-any
                              label={((p: any) =>
                                `${p.name ?? ''} ${p.value ?? 0}%`) as any}
                              labelLine={{
                                stroke: '#D1D5DB',
                              }}
                            >
                              {subjectData.map((_, i) => (
                                <Cell
                                  key={i}
                                  fill={
                                    PIE_COLORS[i % PIE_COLORS.length]
                                  }
                                />
                              ))}
                            </Pie>

                            <Tooltip
                              formatter={(v: unknown) => [
                                `${v ?? 0}%`,
                                'Avg %',
                              ]}
                              contentStyle={{
                                borderRadius: 12,
                                border: '1px solid rgba(255,255,255,0.1)',
                                background: '#1e293b',
                                color: '#f1f5f9',
                                fontSize: 12,
                                fontWeight: 600,
                              }}
                            />

                            <Legend
                              iconType="circle"
                              iconSize={8}
                              wrapperStyle={{
                                fontSize: 11,
                                fontWeight: 600,
                                color: '#94A3B8',
                              }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <div className="h-60 flex items-center justify-center text-slate-400 text-sm font-semibold">
                        No data for selected filters
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ── ASSESSMENT CARDS ────────────────────────────────────── */}

              {filtered.length === 0 ? (
                <div className="py-20 text-center bg-white/5 rounded-2xl border border-white/10 border-dashed">
                  <p className="text-4xl mb-3">📋</p>

                  <p className="text-white font-bold">
                    {assessmentTexts[40]}
                  </p>

                  <p className="text-slate-400 text-sm mt-1">
                    {assessmentTexts[41]}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filtered.map((a, idx) => {
                    const c = statusColor(a.performance_badge);

                    return (
                      <div
                        key={a.result_id}
                        className="bg-white/5 rounded-2xl border border-white/10 p-5 hover:bg-white/10 transition-all flex items-start gap-4"
                      >
                        <CircularProgress
                          pct={a.percentage}
                          colorHex={c.hex}
                        />

                        <div className="flex-1 min-w-0">

                          {/* Subject + type */}

                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <p
                              className="text-xs font-black uppercase tracking-wider"
                              style={{ color: c.hex }}
                            >
                              {dispSubjects[idx] ?? a.subject}
                            </p>

                            <span className="text-[10px] font-bold text-slate-400 bg-white/10 px-2 py-0.5 rounded-md">
                              {dispTypes[idx] ?? a.assessment_type}
                            </span>
                          </div>

                          {/* Title */}

                          <h3 className="text-base font-black text-white leading-snug line-clamp-2 mb-1">
                            {dispTitles[idx] ?? a.title}
                          </h3>

                          {/* Chapter */}

                          <p className="text-xs text-slate-400 font-semibold truncate mb-2">
                            📖 {dispChapters[idx] ?? a.chapter_name}
                          </p>

                          {/* Teacher + Date */}

                          <div className="flex flex-wrap items-center gap-2 mb-3">
                            <p className="text-xs font-bold text-slate-400">
                              👤 {dispTeachers[idx] ?? a.teacher_name}
                            </p>

                            <span className="text-slate-600">·</span>

                            <p className="text-xs font-bold text-slate-400">
                              {a.assessment_date}
                            </p>
                          </div>

                          {/* Marks row */}

                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="text-[10px] font-black px-2 py-1 rounded-lg"
                              style={{
                                background: c.bg,
                                color: c.text,
                                border: `1px solid ${c.border}`,
                              }}
                            >
                              {dispBadges[idx] ?? a.performance_badge}
                            </span>

                            <span className="text-xs font-bold text-slate-400 bg-white/10 px-2 py-0.5 rounded-md shrink-0">
                              {a.marks_obtained} / {a.max_marks}
                            </span>
                          </div>

                          {/* View Details */}

                          <button
                            onClick={() => setModalData(a)}
                            className="mt-3 w-full text-xs font-bold py-2 rounded-xl border border-white/10 text-slate-300 hover:bg-orange-500/10 hover:border-orange-500/40 hover:text-orange-400 transition-colors"
                          >
                            {assessmentTexts[42]}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* ── DETAIL MODAL ─────────────────────────────────────────────────── */}

      {modalData &&
        (() => {
          const c = statusColor(modalData.performance_badge);

          return (
            <div
              className="fixed inset-0 z-[100] flex items-center justify-center p-4"
              onClick={() => setModalData(null)}
            >
              <div className="absolute inset-0 bg-black/50 backdrop-blur-sm z-[100]" />

              <div
                className="relative bg-slate-800 rounded-3xl shadow-2xl flex flex-col w-full max-w-lg overflow-hidden z-[110] border border-white/10"
                onClick={e => e.stopPropagation()}
              >

                {/* Modal header controls */}

                <div className="shrink-0 p-6 pb-0 flex justify-between items-start">
                  <div className="w-10 h-10 rounded-full flex items-center justify-center text-xl bg-white/10">
                    📝
                  </div>

                  {modalData.teacher_name &&
                    modalData.teacher_name !== '—' &&
                    modalData.teacher_name !== '–' && (
                      <button
                        onClick={() => {
                          const subj = encodeURIComponent(
                            `Re: ${modalData.title} (${modalData.subject})`
                          );

                          const tName = encodeURIComponent(
                            modalData.teacher_name.trim()
                          );

                          setModalData(null);

                          router.push(
                            `/parent/communication?new=1&subject=${subj}&category=Academic&teacher_name=${tName}`
                          );
                        }}
                        className="px-4 py-2.5 rounded-xl font-semibold text-sm border border-blue-400/30 bg-blue-500/15 text-blue-300 hover:bg-blue-500/25 transition-colors flex items-center gap-1.5"
                      >
                        💬 {assessmentTexts[43]}
                      </button>
                    )}

                  <button
                    onClick={() => setModalData(null)}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:bg-white/10 hover:text-white transition-colors text-xl font-bold"
                  >
                    ×
                  </button>
                </div>

                {/* Title block */}

                <div className="px-6 py-4 border-b border-white/10">
                  <h2 className="text-2xl font-black text-white leading-tight">
                    {dM[0] ?? modalData.title}
                  </h2>

                  <p className="text-sm font-bold text-slate-400 mt-1">
                    {dM[4] ?? modalData.assessment_type} ·{' '}
                    {modalData.assessment_date}
                  </p>
                </div>

                {/* Scrollable body */}

                <div className="p-6 space-y-5 overflow-y-auto max-h-[65vh]">

                  {/* Result block */}

                  <div
                    className="flex items-center gap-5 p-4 rounded-2xl"
                    style={{
                      background: c.bg,
                      border: `1px solid ${c.border}`,
                    }}
                  >
                    <CircularProgress
                      pct={modalData.percentage}
                      colorHex={c.hex}
                    />

                    <div>
                      <p
                        className="text-xs font-black uppercase tracking-wider"
                        style={{ color: c.hex }}
                      >
                        {dM[5] ?? modalData.performance_badge}
                      </p>

                      <p
                        className="text-sm font-bold mt-1"
                        style={{ color: c.text }}
                      >
                        {modalData.marks_obtained}{' '}
                        {assessmentTexts[44]}{' '}
                        {modalData.max_marks}{' '}
                        {assessmentTexts[45]}
                      </p>
                    </div>
                  </div>

                  {/* Assessment details grid */}

                  <div>
                    <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-3">
                      {assessmentTexts[46]}
                    </p>

                    <div className="grid grid-cols-2 gap-3">
                      {[
                        {
                          label: assessmentTexts[47],
                          value: dM[3] ?? modalData.subject,
                        },
                        {
                          label: assessmentTexts[48],
                          value: dM[1] ?? modalData.chapter_name,
                        },
                        {
                          label: assessmentTexts[49],
                          value: dM[2] ?? modalData.teacher_name,
                        },
                        {
                          label: assessmentTexts[50],
                          value: dM[4] ?? modalData.assessment_type,
                        },
                        {
                          label: assessmentTexts[51],
                          value: modalData.assessment_date,
                        },
                        {
                          label: assessmentTexts[52],
                          value: String(modalData.max_marks),
                        },
                      ].map(({ label, value }) => (
                        <div
                          key={label}
                          className="p-3 bg-white/5 rounded-xl border border-white/10"
                        >
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                            {label}
                          </p>

                          <p className="text-sm font-bold text-white leading-snug">
                            {value}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* AI Performance Summary — existing disabled section */}

                  {false && (
                    <div className="rounded-2xl border border-white/10 p-4 bg-white/5">
                      <div className="flex items-center gap-2 mb-3">
                        <span className="text-lg">✨</span>
                        <p className="text-sm font-black text-white">
                          AI Performance Summary
                        </p>
                      </div>

                      <AIInsightPanel
                        status={aiPanelStatus}
                        analysis={translatedAISummary}
                        errorType={aiErrorType}
                        onGenerate={generateAI}
                        buttonLabel="Generate AI Summary"
                        insightLabel={`AI Insight — ${dM[3] ?? modalData?.subject ?? ''}`}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
}
