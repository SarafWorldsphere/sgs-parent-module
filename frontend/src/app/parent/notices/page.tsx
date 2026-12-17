'use client';

import { useState, useEffect, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import SpeakBtn from '@/components/SpeakBtn';
import { fetchNoticesHistory } from '@/lib/api';
import { useDashboard } from '@/lib/DashboardContext';
import { useTranslation, useTTS } from '@/lib/multilingual';

type NoticeData = {
  notice_id: number;
  notice_title: string;
  notice_text: string;
  notice_date: string;
  applicable_class: string;
  posted_by_name: string;
  posted_by_user_id?: number | null;
  is_read?: boolean;
};

// Clean test prefixes and database-style underscores for display only.
// Original notice data and IDs remain unchanged for application logic.
function cleanDisplayText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/TEST_/gi, '')
    .replace(/_/g, ' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

// ── localStorage helpers ──────────────────────────────────────────────────────

function getReadNoticeIds(studentId: number): Set<number> {
  try {
    const raw = localStorage.getItem(`sgs_read_notices_${studentId}`);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch { return new Set(); }
}

function saveReadNoticeIds(studentId: number, ids: Set<number>) {
  try {
    localStorage.setItem(`sgs_read_notices_${studentId}`, JSON.stringify([...ids]));
  } catch { /* ignore */ }
}

// ── Notice Detail Modal ───────────────────────────────────────────────────────

function NoticeModal({
  notice,
  displayTitle,
  displayText,
  displayPostedBy,
  displayClass,
  labels,
  onClose,
}: {
  notice: NoticeData;
  displayTitle: string;
  displayText: string;
  displayPostedBy: string;
  displayClass: string;
  labels: string[];
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-slate-900 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] border border-white/10 ring-1 ring-white/5">
        {/* Top Accent Strip */}
        <div className="h-1 w-full bg-gradient-to-r from-orange-500 via-amber-400 to-orange-500/30 shrink-0" />

        {/* Header */}
        <div className="flex justify-between items-start px-6 pt-5 pb-4 border-b border-white/10 shrink-0">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500/20 to-amber-500/10 border border-orange-500/25 flex items-center justify-center shrink-0 text-lg mt-0.5">
              📢
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-white text-lg leading-snug tracking-tight break-words">
                {displayTitle}
              </h3>
              <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-slate-400">
                <span>{labels[0]} <span className="text-slate-300 font-medium">{displayPostedBy}</span></span>
                <span className="text-slate-600">&bull;</span>
                <span>{notice.notice_date}</span>
                {notice.applicable_class && (
                  <>
                    <span className="text-slate-600">&bull;</span>
                    <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[11px] font-medium text-slate-300">
                      {displayClass}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close notice"
            className="text-slate-400 hover:text-white hover:bg-white/10 rounded-lg w-8 h-8 flex items-center justify-center text-lg leading-none transition-colors shrink-0 ml-3 cursor-pointer"
          >
            &times;
          </button>
        </div>

        {/* Notice Body */}
        <div className="px-6 py-6 overflow-y-auto flex-1">
          <p className="text-[15px] text-slate-200 leading-7 whitespace-pre-line">
            {displayText}
          </p>
        </div>

        {/* Footer with School Administrator Note */}
        <div className="px-6 py-4 bg-slate-950/60 border-t border-white/10 shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 text-sm text-slate-300">
            <svg
              className="w-5 h-5 text-orange-400/90 shrink-0 mt-0.5 sm:mt-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
            <span className="leading-relaxed">
              {labels[1]}{' '}
              <span className="text-white font-semibold tracking-wide">{labels[3]}</span>.
            </span>
          </div>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white font-semibold text-xs transition-all shrink-0 self-end sm:self-auto cursor-pointer"
          >
            {labels[2]}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function NoticesHistory() {
  const { studentId, setStudentId, parentId, language, setLanguage } = useDashboard();
  const [notices,     setNotices]     = useState<NoticeData[]>([]);
  const [isLoading,   setIsLoading]   = useState(true);
  const [readIds,     setReadIds]     = useState<Set<number>>(new Set());
  const [modalNotice, setModalNotice] = useState<{
    notice: NoticeData;
    displayTitle: string;
    displayText: string;
    displayPostedBy: string;
    displayClass: string;
  } | null>(null);

  const { displayed: pageTexts } = useTranslation(
    [
      'Notices History',
      'All important notices and announcements.',
      'Translating…',
      'No notices found.',
      'There are no announcements for this class right now.',
      'New',
      'Posted by:',
      'Showing latest notices on top',
      'For further details or queries, please contact the',
      'Close',
      'SCHOOL ADMINISTRATOR',
    ],
    language
  );

  const { speaking, speak, fallbackLang } = useTTS();

  useEffect(() => {
    if (!studentId) return;
    setReadIds(getReadNoticeIds(studentId));
  }, [studentId]);

  useEffect(() => {
    if (!studentId) { setIsLoading(false); return; }
    const loadData = async () => {
      setIsLoading(true);
      try {
        const result = await fetchNoticesHistory(studentId);
        setNotices(result || []);
        // Do NOT auto-mark all as read here — that was the bug.
        // Read state is loaded from localStorage in the effect above.
      } catch (err) {
        console.error('[SGS] Notices: failed to load', err);
      } finally {
        setIsLoading(false);
      }
    };
    loadData();
  }, [studentId]);

  const filtered = notices;

  const idKey = useMemo(() => filtered.map(n => n.notice_id).join(','), [filtered]);
  const titleTexts = useMemo(() => filtered.map(n => n.notice_title), [idKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const bodyTexts  = useMemo(() => filtered.map(n => n.notice_text),  [idKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const postedByTexts = useMemo(() => filtered.map(n => cleanDisplayText(n.posted_by_name)), [idKey]);
  const applicableClassTexts = useMemo(() => filtered.map(n => cleanDisplayText(n.applicable_class)), [idKey]);

  const { displayed: displayedTitles, translating: translatingTitles } = useTranslation(titleTexts.map(cleanDisplayText), language);
  const { displayed: displayedTexts, translating: translatingBody } = useTranslation(bodyTexts.map(cleanDisplayText), language);
  const { displayed: displayedPostedBy } = useTranslation(postedByTexts, language);
  const { displayed: displayedClasses } = useTranslation(applicableClassTexts, language);

  const translating = translatingTitles || translatingBody;

  // Auto-open a specific notice when navigated from the bell (?open=<notice_id>).
  // Reads window.location.search directly to avoid useSearchParams + Suspense requirement.
  // Runs once notices are loaded. Uses the same read logic as card clicks.
  useEffect(() => {
    if (typeof window === 'undefined' || notices.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const openId = params.get('open');
    if (!openId) return;
    const targetId = parseInt(openId);
    if (isNaN(targetId)) return;
    const idx = notices.findIndex(n => n.notice_id === targetId);
    if (idx === -1) return;
    const notice = notices[idx];
    const displayTitle = displayedTitles[idx] ?? notice.notice_title;
    const displayText  = displayedTexts[idx]  ?? notice.notice_text;
    setModalNotice({
      notice,
      displayTitle: cleanDisplayText(displayTitle),
      displayText: cleanDisplayText(displayText),
      displayPostedBy: displayedPostedBy[idx] ?? cleanDisplayText(notice.posted_by_name),
      displayClass: displayedClasses[idx] ?? cleanDisplayText(notice.applicable_class),
    });
    // Inline mark-as-read (same logic as markNoticeRead) so the bell updates too
    setReadIds(prev => {
      if (prev.has(targetId)) return prev;
      const next = new Set(prev);
      next.add(targetId);
      saveReadNoticeIds(studentId, next);
      window.dispatchEvent(new CustomEvent('sgsNoticeRead', { detail: { noticeId: targetId, sid: studentId } }));
      return next;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notices, displayedTitles, displayedTexts, displayedPostedBy, displayedClasses]);

  // Mark a single notice as read — updates local state, persists to localStorage,
  // and fires a custom event so TopBar bell updates immediately in the same tab.
  const markNoticeRead = (noticeId: number) => {
    if (readIds.has(noticeId)) return; // already read, skip
    const next = new Set(readIds);
    next.add(noticeId);
    setReadIds(next);
    saveReadNoticeIds(studentId, next);
    window.dispatchEvent(new CustomEvent('sgsNoticeRead', { detail: { noticeId, sid: studentId } }));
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
        <div className="max-w-5xl mx-auto">

          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
            <div>
              <div className="flex items-center gap-3">
                <span className="text-3xl" style={{ color: '#F97316' }}>📢</span>
                <h1 className="text-2xl font-black text-white tracking-tight">{pageTexts[0]}</h1>
              </div>
              <p className="text-slate-400 font-medium mt-1 ml-11">{pageTexts[1]}</p>
            </div>

            {translating && (
              <span className="text-[11px] text-orange-500 font-semibold flex items-center gap-1">
                <span className="w-3 h-3 rounded-full border-2 border-orange-400 border-t-transparent animate-spin inline-block" />
                Translating…
              </span>
            )}
          </div>

          {isLoading ? (
            <div className="flex justify-center h-64 items-center">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-orange-500" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-20 text-center bg-white/5 rounded-3xl border border-white/10 border-dashed">
              <p className="text-4xl mb-3">📭</p>
              <p className="text-white font-bold text-lg">{pageTexts[3]}</p>
              <p className="text-slate-400 text-sm mt-1">{pageTexts[4]}</p>
            </div>
          ) : (
            <div className={`space-y-4 md:space-y-6 pb-10 transition-opacity duration-200 ${translating ? 'opacity-60' : 'opacity-100'}`}>
              {filtered.map((notice, index) => {
                const isUnread     = !readIds.has(notice.notice_id);
                const displayTitle = displayedTitles[index] ?? cleanDisplayText(notice.notice_title);
                const displayText = displayedTexts[index] ?? cleanDisplayText(notice.notice_text);
                const displayPostedBy = displayedPostedBy[index] ?? cleanDisplayText(notice.posted_by_name);
                const displayClass = displayedClasses[index] ?? cleanDisplayText(notice.applicable_class);
                const ttsKey       = `notice_${notice.notice_id ?? index}`;
                const isFallback   = !!fallbackLang && speaking === ttsKey;

                return (
                  <div
                    key={notice.notice_id || index}
                    onClick={() => {
                      markNoticeRead(notice.notice_id);
                      setModalNotice({ notice, displayTitle, displayText, displayPostedBy, displayClass });
                    }}
                    className={`bg-white/5 rounded-2xl border hover:bg-white/10 transition-all p-5 md:p-6 flex flex-col md:flex-row gap-5 items-start group cursor-pointer ${isUnread ? 'border-orange-500/40' : 'border-white/10'}`}
                  >
                    {/* Left Icon */}
                    <div className="shrink-0 w-16 h-16 rounded-full bg-orange-50 border-[6px] border-[#FFF7ED] flex items-center justify-center text-orange-500 text-2xl hidden md:flex">
                      📢
                    </div>

                    {/* Main Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="shrink-0 w-10 h-10 rounded-full bg-orange-50 flex items-center justify-center text-orange-500 text-lg md:hidden">
                            📢
                          </div>
                          <h3 className="font-black text-white text-lg leading-tight break-words whitespace-normal">{displayTitle}</h3>
                        </div>
                        {/* Right Badges — inline on mobile (no absolute), static on desktop */}
                        <div className="flex flex-col items-end gap-2 shrink-0" onClick={e => e.stopPropagation()}>
                          {isUnread && (
                            <div className="bg-[#EA580C] text-white text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full shadow-sm">
                              New
                            </div>
                          )}
                          <SpeakBtn
                            textKey={ttsKey}
                            speaking={speaking}
                            fallback={isFallback}
                            onSpeak={() => speak(`${displayTitle}. ${displayText}`, language, ttsKey)}
                          />
                          <div className="flex items-center gap-2 bg-[#FFF7ED] text-[#EA580C] border border-[#FED7AA] px-3 py-1.5 rounded-lg">
                            <span className="text-sm">🗓️</span>
                            <span className="text-xs font-black tracking-wide">{notice.notice_date}</span>
                          </div>
                        </div>
                      </div>

                      <p className="text-sm font-medium text-slate-300 leading-relaxed whitespace-pre-line mt-1 line-clamp-3">
                        {displayText}
                      </p>

                      <p className="text-xs font-bold text-slate-400 mt-4">
                        {pageTexts[6]} <span className="text-slate-300">{displayPostedBy}</span>
                      </p>
                    </div>
                  </div>
                );
              })}

              <div className="flex items-center justify-center gap-1.5 mt-8 text-xs font-bold text-slate-500">
                <span>ⓘ</span> {pageTexts[7]}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Notice detail modal */}
      {modalNotice && (
        <NoticeModal
          notice={modalNotice.notice}
          displayTitle={modalNotice.displayTitle}
          displayText={modalNotice.displayText}
          displayPostedBy={modalNotice.displayPostedBy}
          displayClass={modalNotice.displayClass}
          labels={[pageTexts[6], pageTexts[8], pageTexts[9], pageTexts[10]]}
          onClose={() => setModalNotice(null)}
        />
      )}
    </div>
  );
}

