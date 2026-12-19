'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, ShieldAlert, ToggleLeft, ToggleRight } from 'lucide-react';
import { useApp } from '@/components/Providers';
import { apiFetch } from '@/lib/api';

interface Flag { id: string; key: string; enabled: boolean; description?: string; }
interface Audit { id: string; action: string; resourceType: string; actorRole?: string; outcome: string; createdAt: string; }
interface Prompt { id: string; key: string; version: string; isActive: boolean; description?: string; }

export default function AdminPage() {
  const { notify } = useApp();
  const qc = useQueryClient();

  const { data: flagsResp } = useQuery({ queryKey: ['admin-flags'], queryFn: () => apiFetch<Flag[]>('/api/v1/admin/feature-flags') });
  const { data: auditsResp } = useQuery({ queryKey: ['admin-audits'], queryFn: () => apiFetch<Audit[]>('/api/v1/admin/audit-logs') });
  const { data: promptsResp } = useQuery({ queryKey: ['admin-prompts'], queryFn: () => apiFetch<Prompt[]>('/api/v1/admin/prompts') });

  const toggleFlag = useMutation({
    mutationFn: ({ key, enabled }: { key: string; enabled: boolean }) =>
      apiFetch(`/api/v1/admin/feature-flags/${key}`, { method: 'PUT', body: JSON.stringify({ enabled }) }),
    onSuccess: (_r, vars) => {
      notify(`${vars.key} set to ${vars.enabled ? 'ENABLED' : 'DISABLED'}`, 'success');
      void qc.invalidateQueries({ queryKey: ['admin-flags'] });
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Update failed', 'error'),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-800 dark:text-white">Administrator Controls &amp; AI Governance</h1>
        <p className="text-sm text-slate-500">System governance, kill switch, prompt versions, and audit logs. No unrestricted salary access.</p>
      </div>

      {/* Feature Flags & AI Kill Switch */}
      <div className="card p-5">
        <div className="mb-4 flex items-center gap-2 text-sm font-bold text-navy-800 dark:text-white">
          <ShieldAlert className="h-4 w-4 text-rose-500" /> Feature Flags &amp; Emergency AI Kill Switch
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {(flagsResp?.data ?? []).map((f) => (
            <div key={f.id} className={`flex items-center justify-between rounded-xl border p-4 ${f.key === 'ai_kill_switch' && f.enabled ? 'border-rose-400 bg-rose-50 dark:bg-rose-950/40' : 'border-slate-200 dark:border-slate-700'}`}>
              <div>
                <p className="font-mono text-xs font-bold">{f.key}</p>
                <p className="mt-0.5 text-xs text-slate-500">{f.description}</p>
              </div>
              <button onClick={() => toggleFlag.mutate({ key: f.key, enabled: !f.enabled })} className="text-emerald-600" aria-label={`Toggle ${f.key}`}>
                {f.enabled ? <ToggleRight className="h-8 w-8 text-emerald-600" /> : <ToggleLeft className="h-8 w-8 text-slate-400" />}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Prompts */}
      <div className="card p-5">
        <h2 className="mb-3 text-sm font-bold text-navy-800 dark:text-white">Versioned AI Prompts</h2>
        <div className="space-y-2">
          {(promptsResp?.data ?? []).map((p) => (
            <div key={p.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-xs dark:bg-navy-900">
              <div>
                <span className="font-mono font-bold">{p.key}</span> <span className="text-slate-500">v{p.version}</span>
                <p className="text-slate-500">{p.description}</p>
              </div>
              <span className={`rounded px-2 py-0.5 font-bold ${p.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
                {p.isActive ? 'ACTIVE' : 'STANDBY'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Audit Logs */}
      <div className="card overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <Activity className="h-4 w-4 text-emerald-600" />
          <h2 className="text-sm font-bold text-navy-800 dark:text-white">Audit Logs</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 uppercase text-slate-500 dark:bg-navy-900">
              <tr>
                <th className="px-5 py-3">Timestamp</th>
                <th className="px-5 py-3">Action</th>
                <th className="px-5 py-3">Resource</th>
                <th className="px-5 py-3">Actor Role</th>
                <th className="px-5 py-3">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(auditsResp?.data ?? []).slice(0, 25).map((a) => (
                <tr key={a.id}>
                  <td className="px-5 py-2.5 font-mono">{new Date(a.createdAt).toLocaleString()}</td>
                  <td className="px-5 py-2.5 font-semibold">{a.action}</td>
                  <td className="px-5 py-2.5">{a.resourceType}</td>
                  <td className="px-5 py-2.5">{a.actorRole ?? 'SYSTEM'}</td>
                  <td className="px-5 py-2.5"><span className="rounded bg-emerald-100 px-2 py-0.5 font-bold text-emerald-700">{a.outcome}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
