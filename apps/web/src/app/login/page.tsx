'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { useApp } from '@/components/Providers';

const schema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

type FormValues = z.infer<typeof schema>;

export default function LoginPage() {
  const router = useRouter();
  const { login, notify } = useApp();
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormValues) => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const user = await login(values.email, values.password);
      notify(`Welcome back, ${user.fullName}`, 'success');
      router.push('/dashboard');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Left branding panel */}
      <div className="hidden flex-col justify-between bg-gradient-to-br from-navy-800 via-navy-900 to-slate-950 p-12 text-white lg:flex">
        <Logo light />
        <div>
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/30">
            <ShieldCheck className="h-3.5 w-3.5" /> Zero-Trust RBAC &amp; Refresh Rotation
          </span>
          <h1 className="mt-5 text-4xl font-bold leading-tight">
            One secure workspace for people, time, and payroll.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-300">
            Sessions use short-lived JWT access tokens, rotating HttpOnly refresh tokens with reuse
            detection, and strict tenant isolation across every API and AI prompt.
          </p>
        </div>
        <p className="text-xs text-slate-400">
          Synthetic educational environment · No real salaries or employee identity documents.
        </p>
      </div>

      {/* Right form panel */}
      <div className="flex flex-col justify-center bg-slate-50 px-6 py-12 dark:bg-navy-900 sm:px-12 lg:px-20">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex items-center justify-between">
            <div className="lg:hidden">
              <Logo />
            </div>
            <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4" /> Home
            </Link>
          </div>

          <h2 className="text-2xl font-bold text-navy-800 dark:text-white">Sign in to PeopleCore</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Enter your synthetic organization credentials to continue.
          </p>

          {errorMsg && (
            <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                Work Email
              </label>
              <input id="email" type="email" autoComplete="email" placeholder="you@peoplecore.demo" className="input-field" {...register('email')} />
              {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>}
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="input-field pr-10"
                  {...register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => !s)}
                  aria-label="Toggle password visibility"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>}
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
              <Lock className="h-4 w-4" /> {submitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          {/* Limited evaluator synthetic demo account helper ONLY — no privileged passwords exposed */}
          <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-navy-800">
            <p className="text-xs font-semibold text-navy-800 dark:text-white">
              Limited Evaluator Demo Account (Employee Role)
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Email: <code className="font-mono text-slate-700 dark:text-slate-200">demo@peoplecore.demo</code>
            </p>
            <button
              type="button"
              onClick={() => {
                setValue('email', 'demo@peoplecore.demo');
                setValue('password', 'DemoEval#2026!');
              }}
              className="btn-secondary mt-3 w-full text-xs"
            >
              Fill Limited Demo Credentials
            </button>
            <p className="mt-2 text-[11px] text-slate-400">
              Privileged HR, Payroll, Manager, and Admin credentials are intentionally not embedded in the client bundle.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
