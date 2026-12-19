'use client';

import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, Lock } from 'lucide-react';
import { apiFetch, formatMoney } from '@/lib/api';

interface AnalyticsResp {
  period_label: string;
  metrics: {
    total_employees: number;
    active_employees: number;
    hired_in_period: number;
    terminated_in_period: number;
    attendance_rate_pct: number;
    absenteeism_rate_pct: number;
    attrition_rate_pct: number;
    overtime_hours: number;
    leave_days_taken: number;
    department_distribution: Record<string, number>;
    authorized_payroll_total_net: string | null;
  };
  assumptions: Record<string, string>;
}

export default function AnalyticsPage() {
  const { data: resp, isLoading } = useQuery({
    queryKey: ['workforce-analytics'],
    queryFn: () => apiFetch<AnalyticsResp>('/api/v1/analytics/workforce'),
  });

  if (isLoading) return <div className="h-64 animate-pulse rounded-2xl bg-slate-200 dark:bg-navy-800" />;
  const m = resp?.data?.metrics;
  if (!m) return <div className="card p-6 text-sm text-rose-600">Unable to load workforce analytics.</div>;

  const deptData = Object.entries(m.department_distribution).map(([name, count]) => ({ name, count }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-800 dark:text-white">Workforce Analytics</h1>
        <p className="text-sm text-slate-500">Powered by FastAPI analytics service · {resp?.data?.period_label}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-5"><p className="text-xs text-slate-500">Attendance Rate</p><p className="mt-1 text-3xl font-bold text-emerald-600">{m.attendance_rate_pct}%</p></div>
        <div className="card p-5"><p className="text-xs text-slate-500">Absenteeism Rate</p><p className="mt-1 text-3xl font-bold text-rose-600">{m.absenteeism_rate_pct}%</p></div>
        <div className="card p-5"><p className="text-xs text-slate-500">Overtime Hours</p><p className="mt-1 text-3xl font-bold text-navy-800 dark:text-white">{m.overtime_hours} h</p></div>
        <div className="card p-5"><p className="text-xs text-slate-500">Attrition Rate</p><p className="mt-1 text-3xl font-bold text-navy-800 dark:text-white">{m.attrition_rate_pct}%</p></div>
      </div>

      <div className="card p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-navy-800 dark:text-white">
            <BarChart3 className="h-4 w-4 text-emerald-600" /> Headcount by Department
          </div>
          {m.authorized_payroll_total_net ? (
            <span className="rounded-lg bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">
              Net Payroll: {formatMoney(m.authorized_payroll_total_net)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-500 dark:bg-navy-900">
              <Lock className="h-3 w-3" /> Payroll Cost Masked
            </span>
          )}
        </div>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={deptData}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="count" fill="#059669" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card p-5 text-xs text-slate-600 dark:text-slate-300">
        <p className="font-bold text-navy-800 dark:text-white">Documented Calculation Assumptions</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {Object.entries(resp?.data?.assumptions ?? {}).map(([k, v]) => (
            <li key={k}><strong className="capitalize">{k.replace(/_/g, ' ')}:</strong> {v}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
