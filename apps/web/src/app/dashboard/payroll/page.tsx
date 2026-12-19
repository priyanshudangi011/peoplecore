'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Lock, Play, ShieldCheck, Wallet } from 'lucide-react';
import { useApp } from '@/components/Providers';
import { apiFetch, formatMoney } from '@/lib/api';

interface Payslip {
  id: string;
  payslipNumber: string;
  periodLabel: string;
  grossPay: string;
  deductionsTotal: string;
  netPay: string;
  currency: string;
  issuedAt: string;
  breakdownJson: Record<string, unknown>;
}

interface PayrollPeriod { id: string; name: string; year: number; month: number; isClosed: boolean; }
interface PayrollRun {
  id: string;
  runNumber: number;
  status: string;
  idempotencyKey: string;
  inputSnapshotHash: string;
  totalGross: string;
  totalDeductions: string;
  totalNet: string;
  employeeCount: number;
  currency: string;
  payrollPeriod: PayrollPeriod;
  bankExports: Array<{ id: string; batchReference: string; checksumSha256: string }>;
}

export default function PayrollPage() {
  const { user, notify } = useApp();
  const qc = useQueryClient();
  const isPayroll = user?.role === 'PAYROLL_SPECIALIST';
  const [selectedSlip, setSelectedSlip] = useState<Payslip | null>(null);
  const [idempKey, setIdempKey] = useState('dec-2026-run-v1');

  const { data: slipsResp } = useQuery({
    queryKey: ['my-payslips'],
    queryFn: () => apiFetch<Payslip[]>('/api/v1/payroll/payslips/me'),
  });

  const { data: periodsResp } = useQuery({
    queryKey: ['payroll-periods'],
    queryFn: () => apiFetch<PayrollPeriod[]>('/api/v1/payroll/periods'),
    enabled: isPayroll,
  });

  const { data: runsResp } = useQuery({
    queryKey: ['payroll-runs'],
    queryFn: () => apiFetch<PayrollRun[]>('/api/v1/payroll/runs'),
    enabled: isPayroll,
  });

  const openPeriod = periodsResp?.data?.find((p) => !p.isClosed);

  const runMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ run: PayrollRun; idempotentReplay: boolean }>('/api/v1/payroll/runs/execute', {
        method: 'POST',
        body: JSON.stringify({
          payrollPeriodId: openPeriod?.id,
          ruleVersionCode: 'EDU-RULE-2026-V1',
          idempotencyKey: idempKey,
          notes: 'Triggered from PeopleCore Payroll Console',
        }),
      }),
    onSuccess: (res) => {
      notify(res.data.idempotentReplay ? 'Idempotent replay — unchanged existing run returned!' : 'Payroll run calculated with Decimal precision!', 'success');
      void qc.invalidateQueries({ queryKey: ['payroll-runs'] });
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Payroll execution failed', 'error'),
  });

  const transitionMutation = useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: 'REVIEWED' | 'APPROVED' | 'FINALIZED' }) =>
      apiFetch(`/api/v1/payroll/runs/${id}/transition`, { method: 'POST', body: JSON.stringify({ stage }) }),
    onSuccess: (_r, vars) => {
      notify(`Payroll run moved to ${vars.stage}`, 'success');
      void qc.invalidateQueries({ queryKey: ['payroll-runs'] });
      void qc.invalidateQueries({ queryKey: ['payroll-periods'] });
      void qc.invalidateQueries({ queryKey: ['my-payslips'] });
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Transition failed', 'error'),
  });

  const exportMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ idempotentReplay: boolean }>(`/api/v1/payroll/runs/${id}/mock-export`, {
        method: 'POST',
        body: JSON.stringify({ exportKey: `mock-bank-${id}` }),
      }),
    onSuccess: (res) => {
      notify(res.data.idempotentReplay ? 'Duplicate export prevented — returned existing batch.' : 'Synthetic mock bank file exported!', 'success');
      void qc.invalidateQueries({ queryKey: ['payroll-runs'] });
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Export failed', 'error'),
  });

  const downloadSlipJson = (slip: Payslip) => {
    const blob = new Blob([JSON.stringify(slip, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slip.payslipNumber}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-navy-800 dark:text-white">Payroll &amp; Payslips</h1>
          <p className="text-sm text-slate-500">Educational payroll rules only (EDU-RULE-2026-V1) · Synthetic data — not statutory.</p>
        </div>
        {!isPayroll && (
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:bg-navy-800 dark:text-slate-300">
            <Lock className="h-3.5 w-3.5" /> Personal Payslip Access Only
          </span>
        )}
      </div>

      {/* Payroll Specialist Capstone Controls */}
      {isPayroll && (
        <div className="space-y-6">
          <div className="card border-emerald-200/70 bg-gradient-to-br from-emerald-50/60 to-white p-5 dark:border-emerald-900/50 dark:from-emerald-950/30 dark:to-navy-800">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-navy-800 dark:text-white">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" /> Payroll Capstone Execution Console
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Open period: <strong>{openPeriod?.name ?? 'All periods finalized'}</strong> · Re-running the same idempotency key guarantees identical, duplicate-free results.
                </p>
              </div>
              {openPeriod && (
                <div className="flex flex-wrap items-center gap-2">
                  <input value={idempKey} onChange={(e) => setIdempKey(e.target.value)} className="input-field w-48 font-mono text-xs" placeholder="idempotency-key" />
                  <button onClick={() => runMutation.mutate()} disabled={runMutation.isPending} className="btn-primary">
                    <Play className="h-4 w-4" /> Execute Payroll Run
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h2 className="text-sm font-bold text-navy-800 dark:text-white">Payroll Runs &amp; Governance Pipeline</h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {(runsResp?.data ?? []).map((run) => (
                <div key={run.id} className="flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-navy-800 dark:text-white">{run.payrollPeriod.name} · Run #{run.runNumber}</span>
                      <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${run.status === 'FINALIZED' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                        {run.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {run.employeeCount} employees · Gross {formatMoney(run.totalGross, run.currency)} · Net <strong>{formatMoney(run.totalNet, run.currency)}</strong>
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-slate-400">
                      SHA-256: {run.inputSnapshotHash.slice(0, 24)}… · Key: {run.idempotencyKey}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {run.status === 'CALCULATED' && (
                      <button onClick={() => transitionMutation.mutate({ id: run.id, stage: 'REVIEWED' })} className="btn-secondary text-xs">Mark Reviewed</button>
                    )}
                    {run.status === 'REVIEWED' && (
                      <button onClick={() => transitionMutation.mutate({ id: run.id, stage: 'APPROVED' })} className="btn-secondary text-xs">Approve Run</button>
                    )}
                    {run.status === 'APPROVED' && (
                      <button onClick={() => transitionMutation.mutate({ id: run.id, stage: 'FINALIZED' })} className="btn-primary text-xs">Finalize &amp; Issue Payslips</button>
                    )}
                    {run.status === 'FINALIZED' && (
                      <button onClick={() => exportMutation.mutate(run.id)} className="btn-secondary text-xs">
                        <Download className="h-3.5 w-3.5" /> {run.bankExports.length > 0 ? 'Verify Export Idempotency' : 'Mock Bank Export'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Personal Payslips */}
      <div className="card p-5">
        <div className="mb-4 flex items-center gap-2">
          <Wallet className="h-4 w-4 text-emerald-600" />
          <h2 className="text-sm font-bold text-navy-800 dark:text-white">My Payslips</h2>
        </div>
        {(slipsResp?.data ?? []).length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">No payslips issued yet for your account.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {(slipsResp?.data ?? []).map((slip) => (
              <div key={slip.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-bold text-navy-800 dark:text-white">{slip.periodLabel}</p>
                    <p className="font-mono text-xs text-slate-500">{slip.payslipNumber}</p>
                  </div>
                  <span className="text-lg font-bold text-emerald-600">{formatMoney(slip.netPay, slip.currency)}</span>
                </div>
                <div className="mt-3 flex justify-between text-xs text-slate-500">
                  <span>Gross: {formatMoney(slip.grossPay, slip.currency)}</span>
                  <span>Deductions: {formatMoney(slip.deductionsTotal, slip.currency)}</span>
                </div>
                <div className="mt-4 flex gap-2">
                  <button onClick={() => setSelectedSlip(slip)} className="btn-secondary flex-1 text-xs">View Breakdown</button>
                  <button onClick={() => downloadSlipJson(slip)} className="btn-primary text-xs">
                    <Download className="h-3.5 w-3.5" /> Download
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Payslip Modal */}
      {selectedSlip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={() => setSelectedSlip(null)}>
          <div className="card w-full max-w-md p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-navy-800 dark:text-white">{selectedSlip.periodLabel} Payslip</h3>
            <p className="font-mono text-xs text-slate-500">{selectedSlip.payslipNumber}</p>
            <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-4 text-sm dark:bg-navy-900">
              <div className="flex justify-between"><span>Gross Pay</span><span className="font-semibold">{formatMoney(selectedSlip.grossPay, selectedSlip.currency)}</span></div>
              <div className="flex justify-between"><span>Total Deductions</span><span className="font-semibold text-rose-600">− {formatMoney(selectedSlip.deductionsTotal, selectedSlip.currency)}</span></div>
              <div className="flex justify-between border-t border-slate-200 pt-2 font-bold dark:border-slate-700">
                <span>Net Pay</span><span className="text-emerald-600">{formatMoney(selectedSlip.netPay, selectedSlip.currency)}</span>
              </div>
            </div>
            <p className="mt-3 text-[11px] text-slate-400">Synthetic educational payslip — not statutory tax compliance.</p>
            <button onClick={() => setSelectedSlip(null)} className="btn-secondary mt-4 w-full">Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
