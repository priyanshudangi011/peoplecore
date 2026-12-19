'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, CheckCircle2, Send, ShieldAlert, Sparkles, ThumbsDown, ThumbsUp, XCircle } from 'lucide-react';
import { useApp } from '@/components/Providers';
import { SafeMarkdown } from '@/components/SafeMarkdown';
import { apiFetch } from '@/lib/api';

interface ChatMsg {
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: Array<{ document_title: string; category: string; score: number }>;
  refused?: boolean;
  provider?: string;
}

interface AgentRun {
  id: string;
  workflowName: string;
  status: string;
  currentState: string;
  errorMessage?: string | null;
  draftJson?: Record<string, unknown> | null;
  checkpoints: Array<{ id: string; stepIndex: number; stateName: string; stateJson: { detail?: string } }>;
  approvals: Array<{ id: string; toolName: string; status: string }>;
}

export default function AiAssistantPage() {
  const { notify } = useApp();
  const qc = useQueryClient();
  const [language, setLanguage] = useState<'en' | 'hi' | 'hinglish'>('en');
  const [input, setInput] = useState('');
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'assistant',
      content: 'Hello! Ask me about HR leave policies, attendance rules, overnight shifts, onboarding steps, your leave balance, or your latest payslip. Try English, Hindi, or Hinglish.',
    },
  ]);

  // Agent form
  const [agentMsg, setAgentMsg] = useState('Please draft a 1-day Casual Leave request');
  const [agentDate, setAgentDate] = useState('2026-12-30');

  const { data: runsResp } = useQuery({
    queryKey: ['agent-runs'],
    queryFn: () => apiFetch<AgentRun[]>('/api/v1/agent/runs'),
  });

  const chatMutation = useMutation({
    mutationFn: (message: string) =>
      apiFetch<{
        conversationId: string;
        messageId: string;
        reply: string;
        citations: Array<{ document_title: string; category: string; score: number }>;
        refused: boolean;
        provider: string;
      }>('/api/v1/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ conversationId, message, language }),
      }),
    onSuccess: (res) => {
      setConversationId(res.data.conversationId);
      setMessages((prev) => [
        ...prev,
        {
          id: res.data.messageId,
          role: 'assistant',
          content: res.data.reply,
          citations: res.data.citations,
          refused: res.data.refused,
          provider: res.data.provider,
        },
      ]);
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'AI assistant unavailable', 'error'),
  });

  const feedbackMutation = useMutation({
    mutationFn: ({ messageId, rating }: { messageId: string; rating: 'HELPFUL' | 'NOT_HELPFUL' }) =>
      apiFetch('/api/v1/ai/feedback', { method: 'POST', body: JSON.stringify({ messageId, rating }) }),
    onSuccess: () => notify('Feedback saved', 'success'),
  });

  const agentStartMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/agent/leave/start', {
        method: 'POST',
        body: JSON.stringify({
          message: agentMsg,
          leaveTypeCode: 'CL',
          startDate: agentDate,
          endDate: agentDate,
          reason: agentMsg,
        }),
      }),
    onSuccess: () => {
      notify('Agent workflow executed and checkpointed in PostgreSQL', 'success');
      void qc.invalidateQueries({ queryKey: ['agent-runs'] });
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Agent error', 'error'),
  });

  const agentApproveMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVED' | 'REJECTED' }) =>
      apiFetch(`/api/v1/agent/approvals/${id}/decide`, { method: 'POST', body: JSON.stringify({ decision }) }),
    onSuccess: () => {
      notify('Agent approval decision completed!', 'success');
      void qc.invalidateQueries({ queryKey: ['agent-runs'] });
      void qc.invalidateQueries({ queryKey: ['leave-requests'] });
      void qc.invalidateQueries({ queryKey: ['leave-balances'] });
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Decision failed', 'error'),
  });

  const sendMessage = (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || chatMutation.isPending) return;
    setMessages((prev) => [...prev, { role: 'user', content }]);
    setInput('');
    chatMutation.mutate(content);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Chat Panel */}
      <div className="card flex h-[76vh] flex-col overflow-hidden lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <Bot className="h-4 w-4" />
            </span>
            <div>
              <h1 className="text-sm font-bold text-navy-800 dark:text-white">PeopleCore AI HR Assistant</h1>
              <p className="text-[11px] text-slate-500">Authorized RAG · Mock Provider Default (Zero Cost)</p>
            </div>
          </div>
          <select value={language} onChange={(e) => setLanguage(e.target.value as 'en' | 'hi' | 'hinglish')} className="input-field w-32 py-1.5 text-xs">
            <option value="en">English</option>
            <option value="hi">Hindi</option>
            <option value="hinglish">Hinglish</option>
          </select>
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.map((m, idx) => (
            <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-emerald-600 text-white'
                  : m.refused
                  ? 'border border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                  : 'bg-slate-100 text-slate-800 dark:bg-navy-900 dark:text-slate-100'
              }`}>
                {m.refused && (
                  <p className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase text-amber-700 dark:text-amber-300">
                    <ShieldAlert className="h-3.5 w-3.5" /> Security Policy Refusal
                  </p>
                )}
                {m.role === 'assistant' ? (
                  <SafeMarkdown content={m.content} />
                ) : (
                  <p className="whitespace-pre-wrap">{m.content}</p>
                )}
                {m.citations && m.citations.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-slate-200/70 pt-2 dark:border-slate-700">
                    {m.citations.map((c, ci) => (
                      <span key={ci} className="rounded-md bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-700 shadow-sm dark:bg-navy-800 dark:text-emerald-300">
                        Source: {c.document_title}
                      </span>
                    ))}
                  </div>
                )}
                {m.role === 'assistant' && m.id && (
                  <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
                    <button onClick={() => feedbackMutation.mutate({ messageId: m.id!, rating: 'HELPFUL' })} className="hover:text-emerald-600" aria-label="Helpful"><ThumbsUp className="h-3.5 w-3.5" /></button>
                    <button onClick={() => feedbackMutation.mutate({ messageId: m.id!, rating: 'NOT_HELPFUL' })} className="hover:text-rose-600" aria-label="Not helpful"><ThumbsDown className="h-3.5 w-3.5" /></button>
                    {m.provider && <span className="font-mono text-[10px]">provider:{m.provider}</span>}
                  </div>
                )}
              </div>
            </div>
          ))}
          {chatMutation.isPending && (
            <div className="text-xs italic text-slate-400">Retrieving authorized policy context…</div>
          )}
        </div>

        {/* Suggested prompts & input */}
        <div className="border-t border-slate-200 p-4 dark:border-slate-800">
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {['How many casual leave days?', 'Show my leave balance', 'Explain my latest payslip', 'Overnight shift policy'].map((q) => (
              <button key={q} onClick={() => sendMessage(q)} className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-emerald-400 hover:text-emerald-600 dark:border-slate-700 dark:text-slate-300">
                {q}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex gap-2"
          >
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask an authorized HR question…" className="input-field flex-1" />
            <button type="submit" disabled={chatMutation.isPending} className="btn-primary px-4">
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>

      {/* Stateful Leave Workflow Agent */}
      <div className="card flex h-[76vh] flex-col overflow-hidden p-5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-emerald-600" />
          <h2 className="text-sm font-bold text-navy-800 dark:text-white">Leave Workflow Agent</h2>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Bounded state machine with PostgreSQL checkpoints. Always pauses for explicit human approval before submitting.
        </p>

        <div className="mt-4 space-y-2.5">
          <input type="date" value={agentDate} onChange={(e) => setAgentDate(e.target.value)} className="input-field text-xs" />
          <input value={agentMsg} onChange={(e) => setAgentMsg(e.target.value)} className="input-field text-xs" />
          <button onClick={() => agentStartMutation.mutate()} disabled={agentStartMutation.isPending} className="btn-primary w-full text-xs">
            Run Leave Agent Draft
          </button>
        </div>

        <div className="mt-5 flex-1 space-y-3 overflow-y-auto pr-1">
          {(runsResp?.data ?? []).map((run) => {
            const pendingApproval = run.approvals.find((a) => a.status === 'PENDING');
            return (
              <div key={run.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-700 dark:bg-navy-900">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-navy-800 dark:text-white">{run.currentState}</span>
                  <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold dark:bg-navy-700">{run.status}</span>
                </div>
                <div className="mt-2 space-y-1 border-l-2 border-emerald-500 pl-2.5">
                  {run.checkpoints.map((cp) => (
                    <p key={cp.id} className="text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="font-mono font-semibold">{cp.stateName}:</span> {cp.stateJson?.detail}
                    </p>
                  ))}
                </div>
                {run.errorMessage && <p className="mt-2 text-[11px] text-rose-600">{run.errorMessage}</p>}
                {pendingApproval && (
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => agentApproveMutation.mutate({ id: pendingApproval.id, decision: 'APPROVED' })} className="btn-primary flex-1 py-1.5 text-[11px]">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Confirm &amp; Submit
                    </button>
                    <button onClick={() => agentApproveMutation.mutate({ id: pendingApproval.id, decision: 'REJECTED' })} className="btn-secondary py-1.5 text-[11px] text-rose-600">
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
