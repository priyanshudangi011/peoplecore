export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 shadow-sm">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="9" cy="8.5" r="3" stroke="white" strokeWidth="2.1" />
          <path d="M3.5 18.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5" stroke="white" strokeWidth="2.1" strokeLinecap="round" />
          <circle cx="17" cy="9.5" r="2.2" stroke="#a7f3d0" strokeWidth="1.8" />
          <path d="M16 14.2c2.2.4 4.5 1.9 4.5 4.3" stroke="#a7f3d0" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </span>
      <span className={`text-lg font-bold tracking-tight ${light ? 'text-white' : 'text-navy-800 dark:text-white'}`}>
        People<span className="text-emerald-600 dark:text-emerald-400">Core</span>
      </span>
    </span>
  );
}
