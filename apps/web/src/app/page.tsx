'use client';

import Link from 'next/link';
import {
  ArrowRight,
  Bot,
  CalendarClock,
  CheckCircle2,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  Users,
  Wallet,
  BarChart3,
} from 'lucide-react';
import { Logo } from '@/components/Logo';
import { useApp } from '@/components/Providers';

const FEATURES = [
  {
    icon: Users,
    title: 'Employee Lifecycle & Hierarchy',
    desc: 'Directory, reporting trees with cycle prevention, onboarding and offboarding checklists with automatic session revocation.',
  },
  {
    icon: CalendarClock,
    title: 'Attendance & Leave Engine',
    desc: 'UTC-stored clock events, overnight shifts, IANA time zones, half-day leaves, overlap guards, and row-locked balances.',
  },
  {
    icon: Wallet,
    title: 'Deterministic Python Payroll',
    desc: 'Strict Decimal ROUND_HALF_UP arithmetic, immutable snapshots, SHA-256 hashing, idempotency keys, and mock bank exports.',
  },
  {
    icon: BarChart3,
    title: 'Workforce Analytics',
    desc: 'Transparent headcount, attendance, overtime, absenteeism, and attrition metrics with documented calculation formulas.',
  },
  {
    icon: Bot,
    title: 'Contextual AI & Stateful Agent',
    desc: 'Grounded policy RAG in English, Hindi & Hinglish with citations, kill switch, and human-approved leave workflow agents.',
  },
  {
    icon: Lock,
    title: 'Zero-Trust Role Segregation',
    desc: 'Five distinct workspaces. Managers and Administrators never gain unrestricted salary visibility by default.',
  },
];

export default function LandingPage() {
  const { darkMode, toggleDarkMode } = useApp();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-navy-900 dark:text-slate-100">
      {/* Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800 dark:bg-navy-900/85">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Logo />
          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300 md:flex">
            <a href="#features" className="transition hover:text-emerald-600">Features</a>
            <a href="#workspaces" className="transition hover:text-emerald-600">Workspaces</a>
            <a href="#security" className="transition hover:text-emerald-600">Security & AI</a>
          </nav>
          <div className="flex items-center gap-2.5">
            <button
              onClick={toggleDarkMode}
              aria-label="Toggle dark mode"
              className="rounded-xl border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-navy-800"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Link href="/login" className="btn-primary">
              Sign in <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden py-16 sm:py-24">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" /> Orion LMS Assessment · Project 07
            </span>
            <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-navy-800 dark:text-white sm:text-5xl lg:text-[3.35rem] lg:leading-[1.1]">
              Enterprise HRMS built for{' '}
              <span className="text-emerald-600 dark:text-emerald-400">payroll integrity</span>{' '}
              and safe AI.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300 sm:text-lg">
              PeopleCore unifies employee lifecycle, attendance, leave transactions, deterministic
              Python payroll, workforce analytics, and human-approved HR agents inside one
              strictly isolated platform.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/login" className="btn-primary px-6 py-3 text-base">
                Open PeopleCore Workspace <ArrowRight className="h-4 w-4" />
              </Link>
              <a href="#features" className="btn-secondary px-6 py-3 text-base">
                Explore Architecture
              </a>
            </div>
            <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
              Uses 100% synthetic employee, attendance, and educational payroll datasets only.
              No real salaries, bank accounts, or statutory tax filings are processed.
            </p>
          </div>

          {/* Original stylized PeopleCore Dashboard Preview */}
          <div className="card relative overflow-hidden border-navy-200/70 bg-gradient-to-br from-navy-800 to-navy-900 p-5 text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                <span className="text-xs font-semibold tracking-wide text-slate-200">
                  PeopleCore Live Overview · December 2026
                </span>
              </div>
              <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                DECIMAL ENGINE ACTIVE
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                ['Active Workforce', '65', '2 Isolated Orgs'],
                ['Attendance Rate', '94.6%', 'Overnight Aware'],
                ['Leave Engine', 'ACID', 'Row-Locked Balances'],
              ].map(([label, val, sub]) => (
                <div key={label} className="rounded-xl bg-white/5 p-3.5 ring-1 ring-white/10">
                  <p className="text-[11px] font-medium text-slate-300">{label}</p>
                  <p className="mt-1 text-2xl font-bold text-white">{val}</p>
                  <p className="mt-0.5 text-[11px] text-emerald-300">{sub}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 rounded-xl bg-white/5 p-4 ring-1 ring-white/10">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Payroll Capstone Pipeline</span>
                <span className="font-mono text-emerald-300">EDU-RULE-2026-V1</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-semibold">
                {['DRAFT', 'CALCULATED', 'REVIEWED', 'APPROVED', 'FINALIZED'].map((stage, i) => (
                  <span
                    key={stage}
                    className={`rounded-lg px-2.5 py-1 ${
                      i < 4
                        ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/30'
                        : 'bg-emerald-500 text-white'
                    }`}
                  >
                    {stage}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-4 flex items-start gap-3 rounded-xl bg-emerald-500/10 p-3.5 ring-1 ring-emerald-400/20">
              <Bot className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
              <div className="text-xs leading-relaxed text-slate-200">
                <span className="font-semibold text-white">AI HR Agent Checkpoint:</span> Validated
                leave policy &amp; personal balance. Paused at{' '}
                <code className="rounded bg-white/10 px-1 py-0.5 text-emerald-200">
                  AWAITING_HUMAN_APPROVAL
                </code>
                .
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="border-t border-slate-200 bg-white py-20 dark:border-slate-800 dark:bg-navy-900/50">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-bold tracking-tight text-navy-800 dark:text-white">
              Engineered for real operational rigor
            </h2>
            <p className="mt-3 text-slate-600 dark:text-slate-300">
              Every metric, workflow, payroll calculation, and AI citation is powered by typed
              Express, PostgreSQL, Redis/BullMQ, and FastAPI services.
            </p>
          </div>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="card p-6 hover:shadow-md">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-navy-800 dark:text-white">{f.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Five Workspaces */}
      <section id="workspaces" className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold tracking-tight text-navy-800 dark:text-white">
            Five role-segregated workspaces
          </h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              ['Employee', 'Clock in/out, leave balances, personal payslips, AI policy assistant'],
              ['Manager', 'Direct-report approvals, team attendance, reviews (no salary access)'],
              ['HR Officer', 'Directory, onboarding/offboarding, holidays, shifts, performance'],
              ['Payroll Specialist', 'Compensation, Decimal runs, approvals, mock bank export'],
              ['Administrator', 'Audit logs, job queues, prompts, feature flags & AI kill switch'],
            ].map(([role, desc]) => (
              <div key={role} className="card p-5">
                <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  <span className="text-sm font-bold">{role}</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security callout */}
      <section id="security" className="border-t border-slate-200 bg-navy-800 py-14 text-white dark:border-slate-800">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 sm:px-6 lg:flex-row lg:items-center lg:px-8">
          <div>
            <h2 className="text-2xl font-bold">Ready to inspect PeopleCore?</h2>
            <p className="mt-1.5 text-sm text-slate-300">
              Built independently by Priyanshu Dangi · Synthetic data only · Free-tier architecture.
            </p>
          </div>
          <Link href="/login" className="btn-primary px-6 py-3">
            Launch Sign In <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
