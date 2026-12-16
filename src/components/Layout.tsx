import React, { useCallback, useState, useEffect, useRef } from 'react';

import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';

import endpoints from '../constants/endpoints';
import { SIDEBAR_FIXED_MIN_WIDTH } from '../constants/layout';
import { ROUTES } from '../constants/routes';
import { CentreNavProvider } from '../contexts/CentreNavContext';
import { ACCESS_SCOPES } from '../rbac/constants';
import { canRead, isSuperAdmin } from '../rbac/permissions';
import api from '../services';
import { logout as logoutAction } from '../store/auth/reducers';
import { persistor, RootState } from '../store/store';
import { facilityScope } from '../utils/facilityScope';

import NotificationsLogModal from './NotificationsLogModal';
import Sidebar from './Sidebar';

interface LayoutProps {
  children: React.ReactNode;
}

const Layout: React.FC<LayoutProps> = ({ children }) => {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const user = useSelector((state: RootState) => state.auth.user);

  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);
  const [isNotificationsLogOpen, setIsNotificationsLogOpen] = useState(false);
  // Over-limit wallet credits waiting for a superadmin — drives the red badge on the bell.
  const superAdmin = isSuperAdmin();
  const [pendingApprovals, setPendingApprovals] = useState(0);
  // Unread items in the signed-in user's own bell inbox — drives the red badge.
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshPendingApprovals = useCallback(() => {
    if (!superAdmin) return;
    api
      .post(endpoints.wallets.creditRequestsCount, {})
      .then(res => setPendingApprovals(Number(res.data?.data?.pending) || 0))
      .catch(() => {
        /* best-effort — a failed count never blocks the top bar */
      });
  }, [superAdmin]);

  const refreshUnread = useCallback(() => {
    api
      .post(endpoints.inbox.unreadCount, {})
      .then(res => setUnreadCount(Number(res.data?.data?.unreadCount) || 0))
      .catch(() => {
        /* best-effort — a failed count never blocks the top bar */
      });
  }, []);

  useEffect(() => {
    refreshUnread();
    refreshPendingApprovals();
    const timer = setInterval(() => {
      refreshUnread();
      refreshPendingApprovals();
    }, 60000);
    return () => clearInterval(timer);
  }, [refreshUnread, refreshPendingApprovals]);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setShowProfileMenu(false);
      }
    };

    if (showProfileMenu) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showProfileMenu]);

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const handleLogout = () => {
    dispatch(logoutAction());
    persistor.purge();
    facilityScope.reset();
    navigate(ROUTES.LOGIN.path);
  };

  // Handle sidebar state on resize
  useEffect(() => {
    const checkDesktop = () => {
      const desktop = window.innerWidth >= SIDEBAR_FIXED_MIN_WIDTH;
      setIsDesktop(desktop);
      // On desktop, sidebar is always visible via CSS, so we can reset mobile state
      if (desktop) {
        setIsSidebarOpen(false);
      }
    };

    // Check on mount
    checkDesktop();

    window.addEventListener('resize', checkDesktop);
    return () => window.removeEventListener('resize', checkDesktop);
  }, []);

  return (
    <CentreNavProvider>
      <div className="flex min-h-screen">
        <Sidebar isOpen={isSidebarOpen || isDesktop} onClose={() => setIsSidebarOpen(false)} />
        <div className="flex h-screen w-full flex-col overflow-hidden nav:ml-64">
          <header
            className="sticky top-0 z-30 flex h-20 shrink-0 items-center justify-between border-b border-[#21295A] px-4 sm:px-6 lg:px-8"
            style={{ backgroundImage: 'linear-gradient(-79.8deg, #5FACFF 0%, #324B9C 108.02%)' }}
          >
            {/* Mobile Menu Button */}
            <button
              aria-label="Open sidebar"
              className="rounded-xl border border-white/20 p-2.5 text-white/80 transition-all duration-200 hover:border-white/40 hover:bg-white/10 hover:text-white nav:hidden"
              onClick={() => setIsSidebarOpen(true)}
            >
              <svg
                className="h-6 w-6"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />
              </svg>
            </button>

            <div className="flex-1"></div>
            {/* The bell: every signed-in user's own notifications. Its panel also holds the
                superadmin wallet approvals and — only with the `notifications` module
                permission the backend enforces on /admin/email-logs — the email log
                (see NotificationsLogModal). */}
            <button
              aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
              className="relative mr-3 rounded-xl border border-white/20 p-2.5 text-white/80 transition-all duration-200 hover:border-white/40 hover:bg-white/10 hover:text-white"
              title={unreadCount > 0 ? `${unreadCount} unread notification(s)` : 'Notifications'}
              onClick={() => {
                refreshUnread();
                refreshPendingApprovals();
                setIsNotificationsLogOpen(true);
              }}
            >
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />
              </svg>
              {unreadCount > 0 && (
                <span className="absolute -right-1.5 -top-1.5 min-w-[18px] rounded-full bg-red-500 px-1.5 py-0.5 text-center text-[10px] font-bold leading-none text-white">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>
            <div ref={profileMenuRef} className="relative">
              <button
                className="flex items-center gap-3 rounded-xl border border-white/20 px-4 py-2.5 transition-all duration-200 hover:border-white/40 hover:bg-white/10"
                onClick={() => setShowProfileMenu(!showProfileMenu)}
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[rgba(255,255,255,0.33)] bg-[rgba(255,255,255,0.13)] text-[18px] font-semibold text-white">
                  {user ? getInitials(`${user.firstName} ${user.lastName}`) : 'U'}
                </div>
                <div className="hidden flex-col items-start sm:flex">
                  <span className="text-sm font-semibold text-white">
                    {user ? `${user.firstName} ${user.lastName}` : 'User'}
                  </span>
                  <span className="text-xs font-medium text-white/60">{user?.userType?.[0] || 'Admin'}</span>
                </div>
                <svg
                  className={`h-4 w-4 text-white/60 transition-transform duration-200 ${
                    showProfileMenu ? 'rotate-180' : ''
                  }`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path d="M19 9l-7 7-7-7" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />
                </svg>
              </button>
              {showProfileMenu && (
                <div className="animate-fadeIn absolute right-0 z-50 mt-3 w-64 rounded-xl border border-gray-200 bg-white py-2 shadow-2xl">
                  <div className="border-b border-gray-200 bg-gradient-to-r from-indigo-50 to-blue-50 px-4 py-3">
                    <p className="text-sm font-bold text-gray-900">
                      {user ? `${user.firstName} ${user.lastName}` : 'User'}
                    </p>
                    <p className="mt-1 text-xs font-medium text-gray-600">{user?.email || 'admin@example.com'}</p>
                    <span className="mt-2 inline-block rounded-full bg-indigo-100 px-2 py-1 text-xs font-semibold text-indigo-700">
                      {user?.userType?.[0] || 'Admin'}
                    </span>
                  </div>
                  <button
                    className="mt-1 flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"
                    onClick={handleLogout}
                  >
                    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                      />
                    </svg>
                    <span>Logout</span>
                  </button>
                </div>
              )}
            </div>
          </header>
          <main className="flex-1 overflow-y-auto overflow-x-hidden bg-gradient-to-br from-gray-50 to-gray-100 p-2 max-[560px]:p-2 sm:p-5 lg:p-6">
            {children}
          </main>
        </div>
      </div>
      <NotificationsLogModal
        initialTab={pendingApprovals > 0 ? 'approvals' : 'inbox'}
        isOpen={isNotificationsLogOpen}
        showApprovals={superAdmin}
        showLogs={canRead(ACCESS_SCOPES.notifications)}
        onApprovalsChanged={() => {
          refreshPendingApprovals();
          refreshUnread();
        }}
        onClose={() => {
          setIsNotificationsLogOpen(false);
          refreshPendingApprovals();
          refreshUnread();
        }}
        onInboxChanged={refreshUnread}
        onOpenLink={link => {
          if (link.path) {
            setIsNotificationsLogOpen(false);
            navigate(link.path);
          }
        }}
      />
    </CentreNavProvider>
  );
};

export default Layout;
