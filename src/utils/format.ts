import { TimestampLike } from '../types';

export function getMillis(ts?: TimestampLike | null): number {
  if (!ts) return Date.now();
  if ('toMillis' in ts && typeof ts.toMillis === 'function') return ts.toMillis();
  if ('toDate' in ts && typeof ts.toDate === 'function') return ts.toDate().getTime();
  if ('seconds' in ts && typeof ts.seconds === 'number') return ts.seconds * 1000;
  return Date.now();
}

export function formatMessageTime(ts?: TimestampLike | null): string {
  const date = new Date(getMillis(ts));
  return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

export function getDateKey(ts?: TimestampLike | null): string {
  const d = new Date(getMillis(ts));
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function formatChatListTime(ts?: TimestampLike | null): string {
  if (!ts) return '';
  const date = new Date(getMillis(ts));
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = `${yesterday.getFullYear()}-${yesterday.getMonth()}-${yesterday.getDate()}`;
  const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

  if (key === todayKey) {
    return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }
  if (key === yesterdayKey) {
    return 'Вчера';
  }
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

export function formatDateDivider(ts?: TimestampLike | null): string {
  const date = new Date(getMillis(ts));
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = `${yesterday.getFullYear()}-${yesterday.getMonth()}-${yesterday.getDate()}`;
  const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

  if (key === todayKey) return 'Сегодня';
  if (key === yesterdayKey) return 'Вчера';

  return date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'I';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}
