'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarOff, CheckCircle2, XCircle } from 'lucide-react';
import { useApp } from '@/components/Providers';
import { apiFetch } from '@/lib/api';

interface LeaveType { id: string; code: string; name: string; isPaid: boolean; colorHex: string; }
interface LeaveBalance { id: string; remainingDays: string; pendingDays: string; usedDays: string; allocatedDays: string; leaveType: LeaveType; }
interface LeaveReq {
  id: string;
  startDate: string;
  endDate: string;
  totalDays: string;
  isHalfDay: boolean;
  reason: string;
  status: string;
  source: string;
  leaveType: LeaveType;
  employee?: { firstName: string; lastName: string; employeeCode: string };
}

export default function LeavePage() {
  const { user, notify } = useApp();
  const qc = useQueryClient();
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState('2026-12-30');
  const [endDate, setEndDate] = useState('2026-12-30');
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [reason, setReason] = useState('');

  const { data: typesResp } = useQuery({ queryKey: ['leave-types'], queryFn: () => apiFetch<LeaveType[]>('/api/v1/leave/types') });
  const { data: balResp } = useQuery({ queryKey: ['leave-balances'], queryFn: () => apiFetch<LeaveBalance[]>('/api/v1/leave/balances') });
  const canApprove = user?.role === 'MANAGER' || user?.role === 'HR_OFFICER';
  const { data: reqResp } = useQuery({
    queryKey: ['leave-requests'],
    queryFn: () => apiFetch<LeaveReq[]>(`/api/v1/leave/requests?scope=${canApprove ? 'all' : 'me'}`),
  });

  const applyMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/leave/requests', {
        method: 'POST',
        body: JSON.stringify({
          leaveTypeId: leaveTypeId || typesResp?.data?.[0]?.id,
          startDate,
          endDate: isHalfDay ? startDate : endDate,
          isHalfDay,
          halfDaySession: isHalfDay ? 'FIRST_HALF' : null,
          reason,
          idempotencyKey: `ui-leave-${Date.now()}`,
        }),
      }),
    onSuccess: () => {
      notify('Leave request submitted with balance reservation', 'success');
      setReason('');
      void qc.invalidateQueries({ queryKey: ['leave-requests'] });
      void qc.invalidateQueries({ queryKey: ['leave-balances'] });
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Unable to apply leave', 'error'),
  });

  const decideMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVED' | 'REJECTED' }) =>
      apiFetch(`/api/v1/leave/requests/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      }),
    onSuccess: () => {
      notify('Leave decision recorded transactionally', 'success');
      void qc.invalidateQueries({ queryKey: ['leave-requests'] });
      void qc.invalidateQueries({ queryKey: ['leave-balances'] });
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Decision failed', 'error'),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-800 dark:text-white">Leave Management</h1>
        <p className="text-sm text-slate-500">Row-locked transactional balances prevent negative balances and duplicate deductions.</p>
      </div>

      {/* Balances */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(balResp?.data ?? []).map((b) => (
          <div key={b.id} className="card p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-500">{b.leaveType.code}</span>
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: b.leaveType.colorHex }} />
            </div>
            <p className="mt-2 text-3xl font-bold text-navy-800 dark:text-white">{Number(b.remainingDays)} d</p>
            <p className="mt-1 text-xs text-slate-500">
              {b.leaveType.name} · Used {Number(b.usedDays)} · Pending {Number(b.pendingDays)}
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Apply Form */}
        <div className="card p-5">
          <div className="mb-4 flex items-center gap-2">
            <CalendarOff className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-navy-800 dark:text-white">Apply for Leave</h2>
          </div>
          <div className="space-y-3">
            <select value={leaveTypeId || typesResp?.data?.[0]?.id || ''} onChange={(e) => setLeaveTypeId(e.target.value)} className="input-field">
              {(typesResp?.data ?? []).map((t) => (
                <option key={t.id} value={t.id}>{t.code} — {t.name} {t.isPaid ? '(Paid)' : '(Unpaid)'}</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input-field" />
              <input type="date" value={isHalfDay ? startDate : endDate} disabled={isHalfDay} onChange={(e) => setEndDate(e.target.value)} className="input-field" />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input type="checkbox" checked={isHalfDay} onChange={(e) => setIsHalfDay(e.target.checked)} className="rounded border-slate-300 text-emerald-600" />
              Half-day leave (0.5 day)
            </label>
            <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for leave…" className="input-field" />
            <button onClick={() => applyMutation.mutate()} disabled={reason.length < 3 || applyMutation.isPending} className="btn-primary w-full">
              {applyMutation.isPending ? 'Submitting…' : 'Submit Leave Request'}
            </button>
          </div>
        </div>

        {/* Requests List */}
        <div className="card p-5 lg:col-span-2">
          <h2 className="mb-4 text-sm font-bold text-navy-800 dark:text-white">Leave Requests &amp; Approvals</h2>
          <div className="space-y-3">
            {(reqResp?.data ?? []).map((r) => (
              <div key={r.id} className="flex flex-col justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-navy-900 sm:flex-row sm:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-navy-800 dark:text-white">
                      {r.employee ? `${r.employee.firstName} ${r.employee.lastName}` : 'You'}
                    </span>
                    <span className="rounded bg-slate-200 px-2 py-0.5 text-[11px] font-bold dark:bg-navy-700">{r.leaveType.code}</span>
                    <span className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                      r.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-700' : r.status === 'REJECTED' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'
                    }`}>{r.status}</span>
                    {r.source === 'AGENT' && <span className="rounded bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">AI AGENT</span>}
                  </div>
                  <p className="mt-1 font-mono text-xs text-slate-500">
                    {String(r.startDate).slice(0, 10)} → {String(r.endDate).slice(0, 10)} ({r.totalDays} day{Number(r.totalDays) === 1 ? '' : 's'})
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{r.reason}</p>
                </div>
                {canApprove && r.status === 'PENDING' && (
                  <div className="flex gap-2">
                    <button onClick={() => decideMutation.mutate({ id: r.id, decision: 'APPROVED' })} className="btn-primary px-3 py-1.5 text-xs">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button onClick={() => decideMutation.mutate({ id: r.id, decision: 'REJECTED' })} className="btn-secondary px-3 py-1.5 text-xs text-rose-600">
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
