'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Bot,
  CalendarClock,
  CalendarOff,
  ChevronLeft,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  Sun,
  Target,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { Logo } from '@/components/Logo';
import { useApp } from '@/components/Providers';
import { apiFetch } from '@/lib/api';

interface NavItem {
  href: string;
  label: string;
  icon: React.ElementType;
  roles?: string[];
}

const NAV_ITEMS: NavItem[] = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/dashboard/attendance', label: 'Attendance', icon: CalendarClock },
  { href: '/dashboard/leave', label: 'Leave', icon: CalendarOff },
  { href: '/dashboard/payroll', label: 'Payroll & Payslips', icon: Wallet },
  { href: '/dashboard/employees', label: 'People & Lifecycle', icon: Users, roles: ['MANAGER', 'HR_OFFICER', 'PAYROLL_SPECIALIST', 'ADMIN'] },
  { href: '/dashboard/performance', label: 'Performance', icon: Target },
  { href: '/dashboard/documents', label: 'Documents', icon: FileText },
  { href: '/dashboard/analytics', label: 'Analytics', icon: BarChart3, roles: ['MANAGER', 'HR_OFFICER', 'PAYROLL_SPECIALIST', 'ADMIN'] },
  { href: '/dashboard/ai-assistant', label: 'AI Assistant & Agent', icon: Bot },
  { href: '/dashboard/admin', label: 'Admin & Controls', icon: Settings, roles: ['ADMIN'] },
];

const ROLE_LABELS: Record<string, string> = {
  EMPLOYEE: 'Employee Workspace',
  MANAGER: 'Manager Workspace',
  HR_OFFICER: 'HR Officer Workspace',
  PAYROLL_SPECIALIST: 'Payroll Workspace',
  ADMIN: 'Admin Console',
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, authLoading, darkMode, toggleDarkMode, logout } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((o) => !o);
      }
      if (e.key === 'Escape') {
        setCmdOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const { data: notifsResp } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiFetch<Array<{ id: string; title: string; message: string; isRead: boolean }>>('/api/v1/notifications'),
    enabled: Boolean(user),
  });
  const notifications = notifsResp?.data ?? [];
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  if (authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-navy-900">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-emerald-500 border-t-transparent" />
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((n) => !n.roles || n.roles.includes(user.role));
  const filteredCmd = visibleNav.filter((n) => n.label.toLowerCase().includes(cmdQuery.toLowerCase()));

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className={`flex h-16 items-center border-b border-slate-200 px-4 dark:border-slate-800 ${collapsed ? 'justify-center' : 'justify-between'}`}>
        {!collapsed && <Logo />}
        <button
          onClick={() => setCollapsed((c) => !c)}
          aria-label="Toggle sidebar"
          className="hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-navy-800 lg:inline-flex"
        >
          <ChevronLeft className={`h-4 w-4 transition ${collapsed ? 'rotate-180' : ''}`} />
        </button>
        <button onClick={() => setMobileOpen(false)} aria-label="Close menu" className="rounded-lg p-1.5 text-slate-500 lg:hidden">
          <X className="h-5 w-5" />
        </button>
      </div>

      {!collapsed && (
        <div className="px-4 pt-4">
          <div className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            {ROLE_LABELS[user.role] ?? user.role}
          </div>
        </div>
      )}

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              title={collapsed ? item.label : undefined}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                active
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-navy-800'
              } ${collapsed ? 'justify-center' : ''}`}
            >
              <Icon className="h-4.5 w-4.5 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-3 dark:border-slate-800">
        {!collapsed && (
          <div className="mb-2 flex items-center gap-2.5 rounded-xl bg-slate-100/80 p-2.5 dark:bg-navy-900">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-navy-800 text-xs font-bold text-white dark:bg-emerald-600">
              {user.fullName.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">{user.fullName}</p>
              <p className="truncate text-[11px] text-slate-500">{user.email}</p>
            </div>
          </div>
        )}
        <button
          onClick={async () => {
            await logout();
            router.push('/login');
          }}
          className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 ${collapsed ? 'justify-center' : ''}`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!collapsed && <span>Sign out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-navy-900">
      {/* Desktop Sidebar */}
      <aside className={`hidden shrink-0 border-r border-slate-200 bg-white transition-all dark:border-slate-800 dark:bg-navy-900 lg:block ${collapsed ? 'w-20' : 'w-64'}`}>
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-50 w-64 bg-white shadow-xl dark:bg-navy-900">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur-md dark:border-slate-800 dark:bg-navy-900/90 sm:px-6">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileOpen(true)} aria-label="Open menu" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 lg:hidden">
              <Menu className="h-5 w-5" />
            </button>
            <button
              onClick={() => setCmdOpen(true)}
              className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-500 transition hover:border-emerald-400 dark:border-slate-700 dark:bg-navy-800 dark:text-slate-400 sm:flex"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Quick jump…</span>
              <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] dark:border-slate-600 dark:bg-navy-900">Ctrl K</kbd>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:bg-navy-800 dark:text-slate-300 md:inline">
              {user.organization?.name ?? 'PeopleCore Demo Corp'}
            </span>
            <button
              onClick={toggleDarkMode}
              aria-label="Toggle theme"
              className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-navy-800"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <div className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="relative rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-navy-800"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="card absolute right-0 mt-2 w-80 p-3 shadow-xl">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Notifications</p>
                  {notifications.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-400">No notifications yet.</p>
                  ) : (
                    <div className="max-h-64 space-y-2 overflow-y-auto">
                      {notifications.map((n) => (
                        <div key={n.id} className="rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-navy-900">
                          <p className="font-semibold text-slate-900 dark:text-white">{n.title}</p>
                          <p className="mt-0.5 text-slate-500">{n.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>

      {/* Command Palette */}
      {cmdOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/50 pt-24 p-4" onClick={() => setCmdOpen(false)}>
          <div className="card w-full max-w-lg overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Jump to workspace page…"
                className="w-full bg-transparent text-sm outline-none"
              />
            </div>
            <div className="max-h-72 overflow-y-auto p-2">
              {filteredCmd.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.href}
                    onClick={() => {
                      router.push(item.href);
                      setCmdOpen(false);
                      setCmdQuery('');
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-navy-700"
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
