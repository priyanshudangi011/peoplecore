'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Users } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface Employee {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  email: string;
  jobTitle: string;
  location?: string | null;
  employmentStatus: string;
  department: { name: string; code: string };
}

export default function EmployeesPage() {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'directory' | 'onboarding' | 'offboarding'>('directory');

  const { data: empResp, isLoading } = useQuery({
    queryKey: ['employees', search],
    queryFn: () => apiFetch<Employee[]>(`/api/v1/employees?limit=50&search=${encodeURIComponent(search)}`),
  });

  const { data: onbResp } = useQuery({
    queryKey: ['onboarding'],
    queryFn: () => apiFetch<Array<{ id: string; title: string; category: string; status: string; employee: { firstName: string; lastName: string; employeeCode: string } }>>('/api/v1/onboarding'),
    enabled: tab === 'onboarding',
  });

  const { data: offResp } = useQuery({
    queryKey: ['offboarding'],
    queryFn: () => apiFetch<Array<{ id: string; title: string; category: string; status: string; employee: { firstName: string; lastName: string; employeeCode: string } }>>('/api/v1/offboarding'),
    enabled: tab === 'offboarding',
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-navy-800 dark:text-white">People &amp; Lifecycle</h1>
          <p className="text-sm text-slate-500">Scoped by role and tenant. Zero salary fields exposed in directory responses.</p>
        </div>
        <div className="flex gap-2">
          {(['directory', 'onboarding', 'offboarding'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={tab === t ? 'btn-primary text-xs capitalize' : 'btn-secondary text-xs capitalize'}>
              {t}
            </button>
          ))}
        </div>
      </div>

      {tab === 'directory' && (
        <div className="card overflow-hidden">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 text-sm font-bold text-navy-800 dark:text-white">
              <Users className="h-4 w-4 text-emerald-600" /> Employee Directory
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, code, title…" className="input-field pl-9 py-2 text-xs" />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-navy-900">
                <tr>
                  <th className="px-5 py-3">Code</th>
                  <th className="px-5 py-3">Employee</th>
                  <th className="px-5 py-3">Title</th>
                  <th className="px-5 py-3">Department</th>
                  <th className="px-5 py-3">Location</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {isLoading ? (
                  <tr><td colSpan={6} className="px-5 py-8 text-center text-slate-400">Loading employees…</td></tr>
                ) : (
                  (empResp?.data ?? []).map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50/70 dark:hover:bg-navy-800/40">
                      <td className="px-5 py-3 font-mono text-xs font-semibold">{e.employeeCode}</td>
                      <td className="px-5 py-3">
                        <p className="font-semibold text-navy-800 dark:text-white">{e.firstName} {e.lastName}</p>
                        <p className="text-xs text-slate-500">{e.email}</p>
                      </td>
                      <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{e.jobTitle}</td>
                      <td className="px-5 py-3"><span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium dark:bg-navy-700">{e.department.name}</span></td>
                      <td className="px-5 py-3 text-xs text-slate-500">{e.location ?? '—'}</td>
                      <td className="px-5 py-3">
                        <span className={`rounded px-2 py-0.5 text-xs font-semibold ${e.employmentStatus === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                          {e.employmentStatus}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'onboarding' && (
        <div className="card p-5">
          <h2 className="mb-4 text-sm font-bold text-navy-800 dark:text-white">Onboarding Checklists</h2>
          <div className="space-y-2.5">
            {(onbResp?.data ?? []).map((i) => (
              <div key={i.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-3.5 text-sm dark:bg-navy-900">
                <div>
                  <p className="font-semibold">{i.title}</p>
                  <p className="text-xs text-slate-500">{i.employee.firstName} {i.employee.lastName} ({i.employee.employeeCode}) · {i.category}</p>
                </div>
                <span className="rounded bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700">{i.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'offboarding' && (
        <div className="card p-5">
          <h2 className="mb-4 text-sm font-bold text-navy-800 dark:text-white">Offboarding Checklists</h2>
          <div className="space-y-2.5">
            {(offResp?.data ?? []).map((i) => (
              <div key={i.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-3.5 text-sm dark:bg-navy-900">
                <div>
                  <p className="font-semibold">{i.title}</p>
                  <p className="text-xs text-slate-500">{i.employee.firstName} {i.employee.lastName} ({i.employee.employeeCode}) · {i.category}</p>
                </div>
                <span className="rounded bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-700">{i.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
