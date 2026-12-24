import axios from 'axios';

export const LOGIN_URL = (import.meta.env.VITE_GLYTEONE_LOGIN_URL || '').replace(/\/$/, '');
export const BOOKS_APP_URL = (import.meta.env.VITE_BOOKS_APP_URL || '').replace(/\/$/, '');
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
export const UPGRADES_URL =
  (import.meta.env.VITE_UPGRADES_URL || '').replace(/\/$/, '') ||
  (typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ? 'http://localhost:4321/upgrades'
    : 'https://glyte.one/upgrades');

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('ca_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err?.response?.status === 401 && !err?.config?.url?.includes('/auth/sso/exchange')) {
      localStorage.removeItem('ca_token');
      localStorage.removeItem('ca_refresh_token');
      redirectToLogin();
    }
    return Promise.reject(err);
  },
);

export function redirectToLogin(): boolean {
  if (LOGIN_URL) {
    const url = new URL(LOGIN_URL);
    url.searchParams.set('app', 'ca');
    window.location.assign(url.toString());
    return true;
  }
  return false;
}

export function openInBooksUrl(companyId?: number): string {
  const base = BOOKS_APP_URL || LOGIN_URL || '/';
  if (!BOOKS_APP_URL) return base;
  const target = new URL(BOOKS_APP_URL);
  if (companyId) {
    target.searchParams.set('company_id', String(companyId));
  }
  return target.toString();
}

export async function openBooksWithSession(companyId?: number): Promise<void> {
  if (!BOOKS_APP_URL) {
    redirectToLogin();
    return;
  }
  const res = await api.post<{ code: string }>('/auth/handoff/issue', {
    company_id: companyId ?? null,
  });
  const target = new URL('/auth/sso', BOOKS_APP_URL);
  target.searchParams.set('handoff', res.data.code);
  target.searchParams.set('next', '/');
  window.open(target.toString(), '_blank', 'noopener,noreferrer');
}
