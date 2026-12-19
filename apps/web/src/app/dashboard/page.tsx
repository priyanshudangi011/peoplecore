'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Bot,
  Calendar,
  CheckCircle2,
  Clock,
  Lock,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { useApp } from '@/components/Providers';
import { apiFetch, formatMoney } from '@/lib/api';

interface DashboardData {
  role: string;
  kpis: {
    totalEmployees: number;
    presentToday: number;
    onLeave: number;
    attendanceRatePct: number;
    pendingApprovals: number;
    monthlyPayrollTotal: string | null;
    payrollCurrency: string | null;
    payrollStatus: string;
  };
  departmentDistribution: Array<{ name: string; code: string; count: number }>;
  attendanceTrend: Array<{ date: string; present: number; absent: number }>;
  upcomingHolidays: Array<{ id: string; name: string; date: string; isOptional: boolean }>;
  recentActivities: Array<{ id: string; action: string; resourceType: string; outcome: string; createdAt: string }>;
  myLeaveBalances: Array<{ code: string; name: string; remainingDays: number; pendingDays: number; allocatedDays: number; colorHex: string }>;
}

export default function DashboardOverviewPage() {
  const { user } = useApp();
  const { data: resp, isLoading, error } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => apiFetch<DashboardData>('/api/v1/dashboard'),
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200 dark:bg-navy-800" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-200 dark:bg-navy-800" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !resp?.data) {
    return (
      <div className="card p-6 text-sm text-rose-600">
        Failed to load dashboard metrics from backend. Verify the Express API is running.
      </div>
    );
  }

  const d = resp.data;
  const k = d.kpis;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-800 dark:text-white">
            Welcome, {user?.fullName}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Live synthetic metrics from PostgreSQL · {user?.organization?.name}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/dashboard/attendance" className="btn-secondary">
            <Clock className="h-4 w-4 text-emerald-600" /> Clock In / Out
          </Link>
          <Link href="/dashboard/ai-assistant" className="btn-primary">
            <Bot className="h-4 w-4" /> Ask AI HR Assistant
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <div className="card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Employees</span>
            <Users className="h-4 w-4 text-navy-600 dark:text-slate-300" />
          </div>
          <p className="mt-2 text-3xl font-bold text-navy-800 dark:text-white">{k.totalEmployees}</p>
          <p className="mt-1 text-xs text-emerald-600">Present today: {k.presentToday}</p>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Attendance Rate</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-3xl font-bold text-navy-800 dark:text-white">{k.attendanceRatePct}%</p>
          <p className="mt-1 text-xs text-slate-500">On approved leave: {k.onLeave}</p>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Pending Approvals</span>
            <CheckCircle2 className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-3xl font-bold text-navy-800 dark:text-white">{k.pendingApprovals}</p>
          <p className="mt-1 text-xs text-slate-500">Leave &amp; attendance corrections</p>
        </div>

        <div className="card p-5 xl:col-span-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Monthly Net Payroll</span>
            {k.monthlyPayrollTotal ? <Wallet className="h-4 w-4 text-emerald-600" /> : <Lock className="h-4 w-4 text-slate-400" />}
          </div>
          {k.monthlyPayrollTotal ? (
            <>
              <p className="mt-2 text-3xl font-bold text-navy-800 dark:text-white">
                {formatMoney(k.monthlyPayrollTotal, k.payrollCurrency ?? 'INR')}
              </p>
              <p className="mt-1 text-xs text-emerald-600">Status: {k.payrollStatus} (Synthetic)</p>
            </>
          ) : (
            <>
              <p className="mt-2 text-lg font-semibold text-slate-600 dark:text-slate-300">Restricted to Payroll Role</p>
              <p className="mt-1 text-xs text-slate-400">
                Enforced server-side. Employees view personal payslips only.
              </p>
            </>
          )}
        </div>
      </div>

      {/* Personal Leave Balance Strip (when linked to employee) */}
      {d.myLeaveBalances.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {d.myLeaveBalances.map((b) => (
            <div key={b.code} className="card p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-500">{b.code}</span>
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: b.colorHex }} />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-navy-800 dark:text-white">{b.remainingDays} d</p>
              <p className="text-xs text-slate-500">
                {b.name} · Pending: {b.pendingDays} d
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="text-sm font-bold text-navy-800 dark:text-white">Attendance Trend</h2>
          <p className="mb-4 text-xs text-slate-500">Daily present vs. absent counts</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={d.attendanceTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v) => String(v).slice(5)} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="present" stroke="#059669" fill="#10b981" fillOpacity={0.25} name="Present" />
                <Area type="monotone" dataKey="absent" stroke="#dc2626" fill="#ef4444" fillOpacity={0.18} name="Absent" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h2 className="text-sm font-bold text-navy-800 dark:text-white">Department Distribution</h2>
          <p className="mb-4 text-xs text-slate-500">Active headcount per department</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.departmentDistribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#0b1f3a" radius={[8, 8, 0, 0]} name="Employees" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Holidays & Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <div className="mb-3 flex items-center gap-2">
            <Calendar className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-navy-800 dark:text-white">Upcoming Holidays (2026)</h2>
          </div>
          <div className="space-y-2">
            {d.upcomingHolidays.map((h) => (
              <div key={h.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm dark:bg-navy-900">
                <span className="font-medium text-slate-800 dark:text-slate-100">{h.name}</span>
                <span className="font-mono text-xs text-slate-500">{String(h.date).slice(0, 10)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <h2 className="mb-3 text-sm font-bold text-navy-800 dark:text-white">Recent Audit Activity</h2>
          {d.recentActivities.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">No recent activities recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {d.recentActivities.map((a) => (
                <div key={a.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs dark:bg-navy-900">
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-100">{a.action}</p>
                    <p className="text-slate-500">{a.resourceType}</p>
                  </div>
                  <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {a.outcome}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
