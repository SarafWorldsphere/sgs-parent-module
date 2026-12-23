'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { XMarkIcon, ArrowRightOnRectangleIcon } from '@heroicons/react/24/outline';
import { useSchool } from '@saraswati/tenant-kit';
import { clearAICache } from '@/lib/aiService';
import { schoolLogo } from '@saraswati/tenant-kit';
import { parentMenu } from '@/lib/parentNav';
import { fetchConversations, fetchNotifications } from '@/lib/api';
import { readNotificationIds, NOTIFICATION_READ_EVENT } from '@/lib/notificationReadState';
import { useDashboard } from '@/lib/DashboardContext';
import { useTranslations } from 'next-intl';

// ── Logout Confirmation Dialog ────────────────────────────────────────────────

function LogoutDialog({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  const t = useTranslations('logout');
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onCancel} />
      <div className="relative bg-slate-800 rounded-2xl shadow-2xl w-full max-w-sm z-[210] overflow-hidden border border-white/10">
        <div className="p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-11 h-11 rounded-full bg-red-500/20 flex items-center justify-center text-xl shrink-0">👋</div>
            <div>
              <h3 className="font-black text-white text-lg leading-tight">{t('logoutDialogTitle')}</h3>
              <p className="text-sm text-slate-400 mt-0.5">{t('logoutDialogConfirm')}</p>
            </div>
          </div>
          <div className="flex gap-3 mt-6">
            <button
              onClick={onCancel}
              className="flex-1 py-2.5 rounded-xl border font-semibold text-sm text-slate-300 hover:bg-white/10 transition-colors"
              style={{ borderColor: 'rgba(255,255,255,0.15)' }}
            >
              {t('logoutDialogCancel')}
            </button>
            <button
              onClick={onConfirm}
              className="flex-1 py-2.5 rounded-xl font-bold text-sm text-white bg-red-500 hover:bg-red-600 transition-colors"
            >
              {t('logoutDialogConfirmButton')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Toast ─────────────────────────────────────────────────────────────────────

function Toast({ message }: { message: string }) {
  return (
    <div className="fixed top-4 right-4 z-[300] bg-green-600 text-white text-sm font-semibold px-4 py-2.5 rounded-xl shadow-lg">
      {message}
    </div>
  );
}

const MENU_LABELS: Record<string, string> = {
  '/parent/dashboard': 'sidebarDashboardLink',
  '/parent/timetable': 'sidebarTimetableLink',
  '/parent/assessments': 'sidebarAssessmentsLink',
  '/parent/assignments': 'sidebarAssignmentsLink',
  '/parent/remarks': 'sidebarRemarksLink',
  '/parent/notices': 'sidebarNoticesLink',
  '/parent/communication': 'sidebarCommunicationLink',
};

// ── Sidebar ───────────────────────────────────────────────────────────────────

export default function Sidebar() {
  const school = useSchool();
  const pathname = usePathname();
  const {
  studentId: ctxStudentId,
  parentId: ctxParentId,
} = useDashboard();
  const tNav = useTranslations('nav');
  const tLogout = useTranslations('logout');
  const [isOpen, setIsOpen] = useState(false);
  const [showLogoutDlg, setShowLogoutDlg] = useState(false);
  const [showToast, setShowToast] = useState(false);
  const [unreadCommCount, setUnreadCommCount] = useState(0);
  const [hasUnreadRemarks, setHasUnreadRemarks] = useState(false);


  const effectiveStudentId =
    ctxStudentId ||
    (typeof window !== 'undefined' ? Number(localStorage.getItem('sgs_student_id') || 0) : 0);
  const effectiveParentId =
    ctxParentId ||
    (typeof window !== 'undefined' ? Number(localStorage.getItem('sgs_parent_id') || 0) : 0);

  // Listen for toggle events dispatched by TopBar's hamburger button
  useEffect(() => {
    const handleToggle = () => setIsOpen(prev => !prev);
    window.addEventListener('sgsSidebarToggle', handleToggle);
    return () => window.removeEventListener('sgsSidebarToggle', handleToggle);
  }, []);

  // Auto-close sidebar when route changes (mobile navigation)
  useEffect(() => {
    setIsOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!effectiveStudentId) return;
    let cancelled = false;

    const refreshBadges = async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try {
        if (effectiveParentId) {
          const convs = await fetchConversations(effectiveStudentId, effectiveParentId);
          if (!cancelled && Array.isArray(convs)) {
            const totalUnread = convs.reduce(
              (sum: number, c: any) => sum + (Number(c?.unread_count) || 0),
              0,
            );
            setUnreadCommCount(pathname.startsWith('/parent/communication') ? 0 : totalUnread);
          }
        }

        const notifs = await fetchNotifications(effectiveStudentId);
        if (!cancelled && Array.isArray(notifs)) {
          const readSet = readNotificationIds(effectiveParentId || 0, effectiveStudentId);
          const unreadTeacherNotif = notifs.some((n: any) => {
            const t = String(n?.type ?? '').toLowerCase();
            const isTeacherMsg = t === 'teacher_notification' || t === 'teacher_message' || t === 'message';
            return isTeacherMsg && !n?.is_read && !readSet.has(String(n?.id ?? ''));
          });
          setHasUnreadRemarks(pathname.startsWith('/parent/remarks') ? false : unreadTeacherNotif);
        }
      } catch {
        // Ignore transient badge poll errors
      }
    };

    refreshBadges();
    const timer = window.setInterval(refreshBadges, 5000);
    window.addEventListener(NOTIFICATION_READ_EVENT, refreshBadges);
    window.addEventListener('sgsNoticeRead', refreshBadges);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener(NOTIFICATION_READ_EVENT, refreshBadges);
      window.removeEventListener('sgsNoticeRead', refreshBadges);
    };
  }, [effectiveStudentId, effectiveParentId, pathname]);

  const handleLogoutConfirm = () => {
    clearAICache();
    setShowLogoutDlg(false);
    setShowToast(true);
    setTimeout(() => {
      window.location.replace("/");
    }, 1000);
  };

  const menuItems = parentMenu.map((item) => ({
    ...item,
    name: tNav(MENU_LABELS[item.path] ?? 'sidebarDashboardLink'),
  }));

  return (
    <>
      {/* Mobile overlay — sits behind sidebar, above page content */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 md:hidden"
          onClick={() => setIsOpen(false)}
        />
      )}

      <aside
        className={`
          w-full sm:w-64 backdrop-blur-md text-white flex flex-col h-screen bg-[var(--school-primary)]
          fixed left-0 top-0 overflow-y-auto z-40 border-r border-white/5
          transition-transform duration-300 ease-in-out
          ${isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
        `}
      >
        <div className="p-6 flex items-center gap-3 border-b border-white/10">
          <img src={schoolLogo(school.tenantId)} alt="" className="h-10 w-auto" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold leading-tight truncate">{school.shortName}</p>
            <p className="text-xs text-white/70">{tNav('sidebarParentDashboard')}</p>
          </div>
          {/* Close button — mobile only */}
          <button
            onClick={() => setIsOpen(false)}
            className="md:hidden text-gray-400 hover:text-white transition-colors shrink-0"
            aria-label={tNav('sidebarCloseMenu')}
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 py-6">
          <ul className="space-y-2 px-4">
            {menuItems.map((item) => {
              const isActive = pathname.startsWith(item.path);
              return (
                <li key={item.path}>
                  <Link
                    href={item.path}
                    className={`flex items-center gap-2 px-2.5 py-2.5 rounded-lg text-[13px] transition-colors ${
                      isActive
                        ? 'bg-[var(--school-accent)] text-white'
                        : 'text-white/80 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span>{item.icon}</span>
                    <span className="font-medium flex-1 truncate">{item.name}</span>
                    {item.path === '/parent/communication' && unreadCommCount > 0 && (
                      <span className="ml-auto inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold">
                        {unreadCommCount > 9 ? '9+' : unreadCommCount}
                      </span>
                    )}
                    {item.path === '/parent/remarks' && hasUnreadRemarks && (
                      <span
                        className="ml-auto w-2.5 h-2.5 rounded-full bg-orange-400 ring-2 ring-orange-400/30 shrink-0"
                        aria-label={tNav('sidebarUnreadRemarksBadge')}
                      />
                    )}
                  </Link>
                </li>
              );
            })}

            {/* Logout — separated from nav items by a divider */}
            <li className="pt-2 mt-2 border-t border-white/10">
              <button
                onClick={() => setShowLogoutDlg(true)}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors text-red-400 hover:bg-red-500/10 hover:text-red-300"
              >
                <ArrowRightOnRectangleIcon className="w-5 h-5 shrink-0" />
                <span className="font-medium">{tNav('sidebarLogoutButton')}</span>
              </button>
            </li>
          </ul>
        </nav>

        <div className="p-4 mt-auto">
          <div className="bg-white/5 border border-white/10 rounded-xl p-4 text-center text-slate-300 shadow-sm">
            <div className="flex justify-center mb-2">
              <span className="text-4xl">👨‍👩‍👦</span>
            </div>
            <p className="text-sm font-medium leading-tight">
              {tNav('sidebarTagline')}
            </p>
          </div>
        </div>
      </aside>

      {showLogoutDlg && (
        <LogoutDialog
          onConfirm={handleLogoutConfirm}
          onCancel={() => setShowLogoutDlg(false)}
        />
      )}

      {showToast && <Toast message={tLogout('logoutSuccessToast')} />}
    </>
  );
}
