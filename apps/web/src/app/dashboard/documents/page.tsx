'use client';

import { useQuery } from '@tanstack/react-query';
import { FileText, ShieldCheck } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface DocItem {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  scope: string;
  checksumSha256: string;
  createdAt: string;
}

export default function DocumentsPage() {
  const { data: docsResp } = useQuery({ queryKey: ['documents'], queryFn: () => apiFetch<DocItem[]>('/api/v1/documents') });
  const docs = docsResp?.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-800 dark:text-white">Authorized Documents</h1>
        <p className="text-sm text-slate-500">Scoped by ownership and role with SHA-256 integrity checksums.</p>
      </div>
      <div className="card p-5">
        {docs.length === 0 ? (
          <div className="py-12 text-center">
            <ShieldCheck className="mx-auto h-10 w-10 text-emerald-500/70" />
            <p className="mt-3 text-sm font-semibold text-navy-800 dark:text-white">No personal documents uploaded yet</p>
            <p className="mt-1 text-xs text-slate-500">HR policy documents are also indexed inside the AI HR Assistant for grounded citations.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {docs.map((d) => (
              <div key={d.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-4 dark:bg-navy-900">
                <div className="flex items-center gap-3">
                  <FileText className="h-5 w-5 text-emerald-600" />
                  <div>
                    <p className="font-semibold text-navy-800 dark:text-white">{d.title}</p>
                    <p className="font-mono text-xs text-slate-500">{d.fileName} · SHA-256: {d.checksumSha256.slice(0, 14)}…</p>
                  </div>
                </div>
                <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-bold dark:bg-navy-700">{d.scope}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
