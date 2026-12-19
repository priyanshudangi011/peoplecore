'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, LogIn, LogOut, Moon } from 'lucide-react';
import { useApp } from '@/components/Providers';
import { apiFetch } from '@/lib/api';

interface AttendanceRecord {
  id: string;
  workDate: string;
  clockInUtc: string | null;
  clockOutUtc: string | null;
  workedMinutes: number;
  overtimeMinutes: number;
  isOvernightShift: boolean;
  status: string;
  employee?: { firstName: string; lastName: string; employeeCode: string };
}

interface Correction {
  id: string;
  workDate: string;
  reason: string;
  status: string;
  employee?: { firstName: string; lastName: string; employeeCode: string };
}

export default function AttendancePage() {
  const { user, notify } = useApp();
  const qc = useQueryClient();
  const [corrDate, setCorrDate] = useState('2026-12-18');
  const [corrReason, setCorrReason] = useState('');

  const { data: attResp } = useQuery({
    queryKey: ['attendance'],
    queryFn: () => apiFetch<AttendanceRecord[]>(`/api/v1/attendance?scope=${user?.role === 'MANAGER' || user?.role === 'HR_OFFICER' ? 'team' : 'me'}`),
  });
  const { data: corrResp } = useQuery({
    queryKey: ['attendance-corrections'],
    queryFn: () => apiFetch<Correction[]>('/api/v1/attendance/corrections'),
  });

  const clockMutation = useMutation({
    mutationFn: (eventType: 'CLOCK_IN' | 'CLOCK_OUT') =>
      apiFetch('/api/v1/attendance/clock', {
        method: 'POST',
        body: JSON.stringify({
          eventType,
          clientEventId: `web-${eventType.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          timezone: user?.organization?.timezone ?? 'Asia/Kolkata',
        }),
      }),
    onSuccess: (_res, eventType) => {
      notify(`${eventType === 'CLOCK_IN' ? 'Clocked in' : 'Clocked out'} successfully`, 'success');
      void qc.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Clock action failed', 'error'),
  });

  const corrMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/attendance/corrections', {
        method: 'POST',
        body: JSON.stringify({ workDate: corrDate, reason: corrReason }),
      }),
    onSuccess: () => {
      notify('Correction request submitted', 'success');
      setCorrReason('');
      void qc.invalidateQueries({ queryKey: ['attendance-corrections'] });
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Failed', 'error'),
  });

  const decideMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVED' | 'REJECTED' }) =>
      apiFetch(`/api/v1/attendance/corrections/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      }),
    onSuccess: () => {
      notify('Correction updated', 'success');
      void qc.invalidateQueries({ queryKey: ['attendance-corrections'] });
    },
  });

  const canApprove = user?.role === 'MANAGER' || user?.role === 'HR_OFFICER';

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-navy-800 dark:text-white">Attendance &amp; Shifts</h1>
          <p className="text-sm text-slate-500">UTC-stored clock events mapped to IANA local dates with overnight shift support.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => clockMutation.mutate('CLOCK_IN')} disabled={clockMutation.isPending} className="btn-primary">
            <LogIn className="h-4 w-4" /> Clock In
          </button>
          <button onClick={() => clockMutation.mutate('CLOCK_OUT')} disabled={clockMutation.isPending} className="btn-secondary">
            <LogOut className="h-4 w-4" /> Clock Out
          </button>
        </div>
      </div>

      {/* History Table */}
      <div className="card overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <Clock className="h-4 w-4 text-emerald-600" />
          <h2 className="text-sm font-bold text-navy-800 dark:text-white">Attendance Records</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-navy-900">
              <tr>
                <th className="px-5 py-3">Date</th>
                <th className="px-5 py-3">Employee</th>
                <th className="px-5 py-3">Worked</th>
                <th className="px-5 py-3">Overtime</th>
                <th className="px-5 py-3">Shift</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(attResp?.data ?? []).map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-navy-800/40">
                  <td className="px-5 py-3 font-mono text-xs">{String(r.workDate).slice(0, 10)}</td>
                  <td className="px-5 py-3 font-medium">
                    {r.employee ? `${r.employee.firstName} ${r.employee.lastName} (${r.employee.employeeCode})` : 'You'}
                  </td>
                  <td className="px-5 py-3">{Math.floor(r.workedMinutes / 60)}h {r.workedMinutes % 60}m</td>
                  <td className="px-5 py-3">{r.overtimeMinutes}m</td>
                  <td className="px-5 py-3">
                    {r.isOvernightShift ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                        <Moon className="h-3 w-3" /> Overnight
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500">Day</span>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${r.status === 'PRESENT' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'}`}>
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Corrections */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="text-sm font-bold text-navy-800 dark:text-white">Request Attendance Correction</h2>
          <div className="mt-4 space-y-3">
            <input type="date" value={corrDate} onChange={(e) => setCorrDate(e.target.value)} className="input-field" />
            <textarea
              rows={3}
              value={corrReason}
              onChange={(e) => setCorrReason(e.target.value)}
              placeholder="Explain missed clock-out or discrepancy (min 5 chars)…"
              className="input-field"
            />
            <button onClick={() => corrMutation.mutate()} disabled={corrReason.length < 5 || corrMutation.isPending} className="btn-primary">
              Submit Correction
            </button>
          </div>
        </div>

        <div className="card p-5">
          <h2 className="mb-3 text-sm font-bold text-navy-800 dark:text-white">Correction Queue</h2>
          <div className="space-y-2.5">
            {(corrResp?.data ?? []).length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">No attendance correction requests.</p>
            ) : (
              (corrResp?.data ?? []).map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 text-xs dark:bg-navy-900">
                  <div>
                    <p className="font-semibold">{String(c.workDate).slice(0, 10)} · {c.status}</p>
                    <p className="text-slate-500">{c.reason}</p>
                  </div>
                  {canApprove && c.status === 'PENDING' && (
                    <div className="flex gap-1.5">
                      <button onClick={() => decideMutation.mutate({ id: c.id, decision: 'APPROVED' })} className="rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white">Approve</button>
                      <button onClick={() => decideMutation.mutate({ id: c.id, decision: 'REJECTED' })} className="rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white">Reject</button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
