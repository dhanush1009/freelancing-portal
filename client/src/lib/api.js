import axios from 'axios';

export const API_ORIGIN = (import.meta.env.VITE_API_URL || '')
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api$/i, '');
const TOKEN_STORAGE_KEY = 'nova_session_token';

export function getStoredToken() {
  try {
    return API_ORIGIN ? sessionStorage.getItem(TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (!API_ORIGIN) return;
    if (token) sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    else sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function resolveFileUrl(fileUrl = '', preview = false) {
  const base = API_ORIGIN ? `${API_ORIGIN}${fileUrl}` : fileUrl;
  return preview ? `${base}?preview=1` : base;
}

export const api = axios.create({
  baseURL: API_ORIGIN ? `${API_ORIGIN}/api` : '/api',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function getErrorMessage(err, fallback = 'Something went wrong.') {
  if (
    err?.response?.status === 405 &&
    !API_ORIGIN &&
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('vercel.app')
  ) {
    return 'Backend URL not configured in Vercel build. Set VITE_API_URL=https://<your-render-service>.onrender.com in Vercel Environment Variables (Production) and redeploy with Build Cache cleared.';
  }
  return err?.response?.data?.message || err?.message || fallback;
}

export function formatCurrency(amount, currency = 'USD') {
  if (amount === null || amount === undefined || amount === '') return 'Negotiable';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
      maximumFractionDigits: 0,
    }).format(Number(amount));
  } catch {
    return `$${amount}`;
  }
}

export function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeDeadline(deadline) {
  if (!deadline) return { text: 'No deadline', isOverdue: false, isUrgent: false };
  const diffMs = new Date(deadline).getTime() - Date.now();
  const hours = Math.round(diffMs / (1000 * 60 * 60));
  if (diffMs < 0) {
    const overdueHours = Math.abs(hours);
    return {
      text: overdueHours >= 24 ? `${Math.round(overdueHours / 24)}d overdue` : `${overdueHours}h overdue`,
      isOverdue: true,
      isUrgent: true,
    };
  }
  if (hours < 24) {
    return {
      text: hours <= 1 ? 'Due < 1h' : `${hours}h left`,
      isOverdue: false,
      isUrgent: true,
    };
  }
  const days = Math.round(hours / 24);
  return {
    text: `${days}d left`,
    isOverdue: false,
    isUrgent: false,
  };
}
