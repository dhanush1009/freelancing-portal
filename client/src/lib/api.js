import axios from 'axios';

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function getErrorMessage(err, fallback = 'Something went wrong.') {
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
