'use client';

import { useQuery } from '@tanstack/react-query';
import { Star, Target } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface PerfData {
  cycles: Array<{ id: string; name: string; status: string; startDate: string; endDate: string }>;
  goals: Array<{ id: string; title: string; description?: string; targetMetric?: string; weightPercent: number; progressPct: number; status: string; employee: { firstName: string; lastName: string } }>;
  reviews: Array<{ id: string; rating: number; summary: string; strengths?: string; improvements?: string; employee: { firstName: string; lastName: string }; reviewer: { firstName: string; lastName: string } }>;
}

export default function PerformancePage() {
  const { data: resp } = useQuery({ queryKey: ['performance'], queryFn: () => apiFetch<PerfData>('/api/v1/performance') });
  const p = resp?.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-800 dark:text-white">Performance Goals &amp; Reviews</h1>
        <p className="text-sm text-slate-500">Review cycles, measurable OKRs, and human-authored feedback. No automated HR decisions.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {(p?.goals ?? []).map((g) => (
          <div key={g.id} className="card p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-600">
                <Target className="h-4 w-4" />
                <span className="text-xs font-bold uppercase">{g.status}</span>
              </div>
              <span className="text-xs font-semibold text-slate-500">Weight: {g.weightPercent}%</span>
            </div>
            <h2 className="mt-2 font-bold text-navy-800 dark:text-white">{g.title}</h2>
            <p className="mt-1 text-xs text-slate-500">{g.description}</p>
            <div className="mt-4">
              <div className="mb-1 flex justify-between text-xs font-semibold">
                <span>Progress</span>
                <span>{g.progressPct}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-navy-900">
                <div className="h-full rounded-full bg-emerald-600" style={{ width: `${g.progressPct}%` }} />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="card p-5">
        <h2 className="mb-4 text-sm font-bold text-navy-800 dark:text-white">Submitted Reviews</h2>
        <div className="space-y-3">
          {(p?.reviews ?? []).length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">No reviews recorded yet.</p>
          ) : (
            (p?.reviews ?? []).map((r) => (
              <div key={r.id} className="rounded-xl bg-slate-50 p-4 dark:bg-navy-900">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-navy-800 dark:text-white">
                    {r.employee.firstName} {r.employee.lastName} · reviewed by {r.reviewer.firstName} {r.reviewer.lastName}
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                    <Star className="h-3 w-3 fill-emerald-600" /> {r.rating}/5
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{r.summary}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
