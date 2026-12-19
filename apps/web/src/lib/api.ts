export const API_BASE =
  typeof window !== 'undefined'
    ? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'
    : process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: 'EMPLOYEE' | 'MANAGER' | 'HR_OFFICER' | 'PAYROLL_SPECIALIST' | 'ADMIN';
  roleName?: string;
  permissions: string[];
  employeeId?: string | null;
  employeeCode?: string | null;
  organization?: {
    id: string;
    name: string;
    slug: string;
    currency: string;
    timezone: string;
  };
  isDemoAccount?: boolean;
}

const ACCESS_KEY = 'pc_access_token';
const REFRESH_KEY = 'pc_refresh_token';
const USER_KEY = 'pc_user';

export function getStoredAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(ACCESS_KEY);
}

export function saveAuthSession(accessToken: string, refreshToken: string, user: AuthUser) {
  localStorage.setItem(ACCESS_KEY, accessToken);
  localStorage.setItem(REFRESH_KEY, refreshToken);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuthSession() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
}

export function getStoredUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

async function tryRefreshToken(): Promise<boolean> {
  const rt = typeof window !== 'undefined' ? localStorage.getItem(REFRESH_KEY) : null;
  if (!rt) return false;
  try {
    const resp = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ refreshToken: rt }),
    });
    if (!resp.ok) return false;
    const json = await resp.json();
    if (json?.success && json?.data?.accessToken) {
      localStorage.setItem(ACCESS_KEY, json.data.accessToken);
      if (json.data.refreshToken) localStorage.setItem(REFRESH_KEY, json.data.refreshToken);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  retry = true
): Promise<{ data: T; meta?: Record<string, unknown> }> {
  const token = getStoredAccessToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const resp = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (resp.status === 401 && retry && !path.includes('/auth/login') && !path.includes('/auth/refresh')) {
    const refreshed = await tryRefreshToken();
    if (refreshed) return apiFetch<T>(path, options, false);
    clearAuthSession();
  }

  const json = await resp.json().catch(() => ({}));
  if (!resp.ok || json.success === false) {
    throw new ApiError(
      resp.status,
      json?.error?.code ?? 'INTERNAL_ERROR',
      json?.error?.message ?? `Request failed (${resp.status})`
    );
  }
  return { data: json.data as T, meta: json.meta };
}

export function formatMoney(amount: string | number | null | undefined, currency = 'INR'): string {
  if (amount === null || amount === undefined) return '—';
  const num = Number(amount);
  if (Number.isNaN(num)) return String(amount);
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(2)}`;
  }
}
