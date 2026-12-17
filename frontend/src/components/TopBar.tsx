'use client';
import { useState, useEffect, useRef } from 'react';
import ChildSelector from './ChildSelector';
import LanguageSelector from './LanguageSelector';
import { fetchNotifications, PARENT_NAME_KEY, SESSION_EVENT } from '@/lib/api';
import Link from 'next/link';
import ParentUpdatesPopup, { ParentUpdate } from './ParentUpdatesPopup';
import { useTranslation } from '@/lib/multilingual';
import { NOTIFICATION_READ_EVENT, readNotificationIds, saveNotificationIds } from '@/lib/notificationReadState';
import { useRouter } from 'next/navigation';
import { BellIcon, Bars3Icon, UserCircleIcon } from '@heroicons/react/24/outline';

// ── Who is logged in ──────────────────────────────────────────────────────────
// useDashboardState resolves the parent from the session token and publishes
// the name; this hook just listens so TopBar needs no new props from pages.

function useParentName(): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    setName(localStorage.getItem(PARENT_NAME_KEY));
    const onSession = (e: Event) => setName((e as CustomEvent).detail?.parentName ?? null);
    window.addEventListener(SESSION_EVENT, onSession);
    return () => window.removeEventListener(SESSION_EVENT, onSession);
  }, []);
  return name;
}

// Display-only cleanup for test data; IDs and original API values are preserved.
function cleanDisplayText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/TEST_/gi, '').replace(/_/g, ' ').replace(/\\s+/g, ' ').trim();
}

function initialsOf(name: string | null): string {
  if (!name) return 'P';
  const parts = name.replace(/^TEST_/i, '').trim().split(/\s+/);
  return (parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '') || 'P';
}

// ── localStorage helpers for client-side read tracking ───────────────────────

function notifIcon(type: string) {
  const map: Record<string, string> = {
    ticket_reply:  '💬',
    announcement:  '📢',
    warning:       '⚠️',
    success:       '✅',
    info:          '💡',
  };
  return map[type] ?? '🔔';
}

// ── TopBar ────────────────────────────────────────────────────────────────────

export default function TopBar({
  studentId, setStudentId, parentId = 0, language, setLanguage, isLoading = false,
}: any) {
  const router = useRouter();
  const parentName = useParentName();
  const { displayed: translatedParentName } = useTranslation(
    [cleanDisplayText(parentName || 'Parent')],
    language
  );
  const displayName = translatedParentName[0] ?? cleanDisplayText(parentName || 'Parent');
  const { displayed: topBarTexts } = useTranslation(
  [
    'Open menu',
    'Notifications',
    'new',
    'Mark all as read',
    "You're all caught up!",
    'No new notifications.',
    'Just now',
    'View Notices',
    'Welcome,',
    'Parent Account',
    'Dashboard',
    'Unable to load notifications.',
    'Profile menu',
  ],
  language
);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfile,       setShowProfile]       = useState(false);
  const [notifications,     setNotifications]     = useState<any[]>([]);
  const [readIds,           setReadIds]            = useState<Set<string>>(new Set());

  const bellRef    = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const [notificationError, setNotificationError] = useState('');
  const [notificationScope, setNotificationScope] = useState('');
  const [selectedUpdate, setSelectedUpdate] = useState<{ scope: string; item: ParentUpdate } | null>(null);
  useEffect(() => {
    let cancelled = false;
    setNotifications([]);
    setNotificationError('');
    setNotificationScope('');
    if (!parentId || !studentId) return;
    const load = async () => {
      try {
        const data = await fetchNotifications(studentId);
        if (!cancelled) { setNotifications(data ?? []); setNotificationScope(`${parentId}:${studentId}`); setNotificationError(''); }
      } catch {
        if (!cancelled) setNotificationError('Unable to load notifications.');
      }
    };
    load();
    const timer = window.setInterval(load, 60000);
    window.addEventListener('focus', load);
    return () => { cancelled = true; window.clearInterval(timer); window.removeEventListener('focus', load); };
  }, [parentId, studentId]);

  useEffect(() => {
    const sync = () => setReadIds(readNotificationIds(parentId, studentId));
    window.addEventListener(NOTIFICATION_READ_EVENT, sync);
    return () => window.removeEventListener(NOTIFICATION_READ_EVENT, sync);
  }, [parentId, studentId]);

  // Restore read state from localStorage on mount / studentId change.
  // Also merge in notice read states from the shared sgs_read_notices_ key
  // so that notices marked read on the Notices page are reflected in the bell.
  useEffect(() => {
    if (!studentId) return;
    const ids = readNotificationIds(parentId, studentId);
    try {
      const raw = localStorage.getItem(`sgs_read_notices_${studentId}`);
      if (raw) {
        const noticeIds: number[] = JSON.parse(raw);
        for (const nid of noticeIds) ids.add(`not_${nid}`);
      }
    } catch { /* ignore */ }
    setReadIds(ids);
  }, [parentId, studentId]);

  // Real-time sync: when the Notices page marks a notice read (same tab),
  // it fires 'sgsNoticeRead'. We update readIds so the bell count drops immediately.
  useEffect(() => {
    const handler = (e: Event) => {
      const { noticeId, sid } = (e as CustomEvent).detail ?? {};
      if (sid !== studentId) return;
      setReadIds(prev => {
        const next = new Set(prev);
        next.add(`not_${noticeId}`);
        return next;
      });
    };
    window.addEventListener('sgsNoticeRead', handler);
    return () => window.removeEventListener('sgsNoticeRead', handler);
  }, [studentId]);

  // Close dropdowns on outside click
  useEffect(() => {
    if (!showNotifications && !showProfile) return;
    const handler = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) setShowNotifications(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setShowProfile(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showNotifications, showProfile]);

  const unreadNotifications = notificationScope === `${parentId}:${studentId}` ? notifications.filter((n: any) => !n.is_read && !readIds.has(n.id)) : [];
  const latestUpdateItems = unreadNotifications.filter((n: any) => {
    const t = String(n?.type ?? '').toLowerCase();
    const id = String(n?.id ?? '').toLowerCase();
    return t !== 'teacher_notification' && t !== 'message' && t !== 'teacher_message' && !id.startsWith('msg_');
  });
  const unreadCount = unreadNotifications.length;

  const notificationTexts = unreadNotifications.flatMap((n: any) => [
    cleanDisplayText(n.title ?? ''),
    cleanDisplayText(n.message ?? ''),
  ]);

const { displayed: translatedNotificationTexts } = useTranslation(
  notificationTexts,
  language
);

  const markOneRead = (id: string) => {
    const next = new Set([...readNotificationIds(parentId, studentId), ...readIds]);
    next.add(id);
    setReadIds(next);
    if (studentId) {
      saveNotificationIds(parentId, studentId, next);
      // Sync notice reads to the shared sgs_read_notices_ key used by Notices page
      if (id.startsWith('not_')) {
        const noticeId = parseInt(id.slice(4));
        if (!isNaN(noticeId)) {
          try {
            const raw = localStorage.getItem(`sgs_read_notices_${studentId}`);
            const existing: Set<number> = raw ? new Set(JSON.parse(raw)) : new Set();
            existing.add(noticeId);
            localStorage.setItem(`sgs_read_notices_${studentId}`, JSON.stringify([...existing]));
          } catch { /* ignore */ }
        }
      }
    }
  };

  const markAllRead = () => {
    const next = new Set([...readNotificationIds(parentId, studentId), ...notifications.map((n: any) => n.id as string)]);
    setReadIds(next);
    if (studentId) {
      saveNotificationIds(parentId, studentId, next);
      // Sync all notice IDs to the shared sgs_read_notices_ key
      const noticeIds: number[] = [];
      for (const id of next) {
        if (id.startsWith('not_')) {
          const num = parseInt(id.slice(4));
          if (!isNaN(num)) noticeIds.push(num);
        }
      }
      if (noticeIds.length > 0) {
        try {
          const raw = localStorage.getItem(`sgs_read_notices_${studentId}`);
          const existing: Set<number> = raw ? new Set(JSON.parse(raw)) : new Set();
          for (const nid of noticeIds) existing.add(nid);
          localStorage.setItem(`sgs_read_notices_${studentId}`, JSON.stringify([...existing]));
        } catch { /* ignore */ }
      }
    }
  };

  return (
    <>
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-slate-900/80 backdrop-blur-md p-4 border-b border-white/10 sticky top-0 z-20">
        <div className="flex items-center gap-3 w-full md:w-auto">
          <button
            onClick={() => window.dispatchEvent(new Event('sgsSidebarToggle'))}
            className="md:hidden text-slate-400 hover:text-white transition-colors shrink-0"
            aria-label={topBarTexts[0]}
          >
            <Bars3Icon className="w-6 h-6" />
          </button>
          <ChildSelector
            currentStudentId={studentId}
            onSelect={setStudentId}
            parentId={parentId}
            disabled={isLoading}
          />
          <LanguageSelector
            currentLang={language}
            onSelect={setLanguage}
            disabled={isLoading}
          />
        </div>

        <div className="flex items-center gap-6 w-full md:w-auto justify-end relative">

          {/* ── Notification Bell ── */}
          <div ref={bellRef}>
            <button
              onClick={() => { setShowNotifications(p => !p); setShowProfile(false); }}
              className="relative text-slate-400 hover:text-white transition-colors"
              aria-label={topBarTexts[1]}
            >
              <BellIcon className="w-6 h-6" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] w-4 h-4 flex items-center justify-center rounded-full font-bold shadow-sm">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="absolute top-10 right-0 w-80 max-w-[calc(100vw-1rem)] bg-slate-800 border border-white/10 rounded-2xl shadow-xl z-50 overflow-hidden">
                <div className="p-4 bg-white/5 border-b border-white/10 flex justify-between items-center">
                  <h3 className="font-bold text-white text-sm">
                    {topBarTexts[1]} {unreadCount > 0 && <span className="text-orange-500">({unreadCount} {topBarTexts[2]})</span>}
                  </h3>
                  {unreadCount > 0 && (
                    <button
                      onClick={markAllRead}
                      className="text-xs text-orange-600 font-semibold hover:underline"
                    >
                      {topBarTexts[3]}
                    </button>
                  )}
                </div>

                <div className="max-h-80 overflow-y-auto">
                  {notificationError ? <p role="alert" className="p-4 text-sm text-red-300">{topBarTexts[11]}</p> : unreadNotifications.length === 0 ? (
                    <div className="p-6 text-center">
                      <p className="text-2xl mb-2">✅</p>
                      <p className="text-sm text-slate-400 font-medium">{topBarTexts[4]}</p>
                      <p className="text-xs text-slate-500 mt-1">{topBarTexts[5]}</p>
                    </div>
                  ) : (
                    unreadNotifications.map((n: any, index: number) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          if (n.type === 'teacher_notification') setSelectedUpdate({ scope: `${parentId}:${studentId}`, item: n });
                          else router.push(n.link || '/parent/notices');
                          markOneRead(n.id); setShowNotifications(false);
                        }}
                        className="w-full text-left p-4 border-b border-white/5 hover:bg-orange-500/10 transition-colors flex gap-3 items-start cursor-pointer block bg-orange-500/5"
                      >
                        <span className="text-xl shrink-0">{notifIcon(n.type)}</span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm text-white font-semibold line-clamp-2 break-words flex-1">{translatedNotificationTexts[index * 2] ?? cleanDisplayText(n.title)}</p>
                            <span className="shrink-0 w-2 h-2 rounded-full bg-orange-500" />
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">{translatedNotificationTexts[index * 2 + 1] ?? cleanDisplayText(n.message)}</p>
                          <p className="text-[10px] text-slate-500 mt-1 uppercase font-semibold tracking-wider">
                            {n.date ? new Date(n.date).toLocaleDateString(language === 'te' ? 'te-IN' : language === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' }) : topBarTexts[6]}
                          </p>
                        </div>
                      </button>
                    ))
                  )}
                </div>

                <div className="p-3 bg-white/5 border-t border-white/10 text-center">
                  <Link
                    href="/parent/notices"
                    onClick={() => setShowNotifications(false)}
                    className="text-xs font-bold text-slate-400 hover:text-orange-400 uppercase tracking-wider"
                  >
                    {topBarTexts[7]} →
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* ── Profile ── */}
          <div ref={profileRef} className="relative flex items-center gap-3 border-l pl-6 border-white/10">
            <button
              onClick={() => { setShowProfile(p => !p); setShowNotifications(false); }}
              className="flex items-center gap-3 focus:outline-none"
              aria-label={topBarTexts[12]}
            >
              <div className="w-10 h-10 rounded-full bg-orange-200 flex items-center justify-center text-orange-700 font-black text-sm shadow-sm shrink-0">
                {initialsOf(parentName)}
              </div>
              <div className="text-sm hidden sm:block text-left">
                <p className="text-slate-400 text-xs">{topBarTexts[8]}</p>
                <p className="font-bold text-white">{displayName}</p>
              </div>
            </button>

            {showProfile && (
              <div className="absolute top-12 right-0 w-52 max-w-[calc(100vw-1rem)] bg-slate-800 border border-white/10 rounded-2xl shadow-xl z-50 overflow-hidden">
                <div className="p-4 border-b border-white/10 bg-white/5">
                  <p className="font-bold text-white text-sm">{displayName}</p>
                  <p className="text-xs text-slate-400 mt-0.5">{topBarTexts[9]}</p>
                </div>
                <div className="py-1">
                  <Link
                    href="/parent/dashboard"
                    onClick={() => setShowProfile(false)}
                    className="flex items-center gap-3 px-4 py-2.5 text-sm text-slate-300 hover:bg-white/10 transition-colors"
                  >
                    <UserCircleIcon className="w-4 h-4 text-slate-400" />
                    {topBarTexts[10]}
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>
      <ParentUpdatesPopup
        key={`${parentId}:${studentId}`}
        language={language}
        updates={latestUpdateItems}
        selected={selectedUpdate?.scope === `${parentId}:${studentId}` ? selectedUpdate.item : null}
        onOpen={item => { setSelectedUpdate({ scope: `${parentId}:${studentId}`, item }); markOneRead(item.id); }}
        onClose={() => setSelectedUpdate(null)}
        onDismiss={markAllRead}
      />

    </>
  );
}
