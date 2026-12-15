import { UserProfile } from '../types';

export type PresenceStatus = 'online' | 'away' | 'offline';

export interface UserPresenceInfo {
  status: PresenceStatus;
  label: string;
  labelAr: string;
  badgeCls: string;
  dotCls: string;
  minutesAgo: number;
}

/**
 * Determines the real-time presence of a user based on their most recent activity signals.
 * Heartbeats are sent by App.tsx every 2.5 minutes while the tab is active.
 * - Online: Activity within the last 5 minutes.
 * - Away: Activity within the last 20 minutes.
 * - Offline: Older than 20 minutes or never active.
 */
export function getUserPresenceStatus(u?: UserProfile | null): UserPresenceInfo {
  if (!u) {
    return {
      status: 'offline',
      label: 'Offline',
      labelAr: 'غير متصل',
      badgeCls: 'bg-[#141419] text-[#A7A7AD] border border-[#232327]',
      dotCls: 'bg-[#6E6E75]',
      minutesAgo: Infinity,
    };
  }

  const chatThreadTimes = Array.isArray(u.chatThreads)
    ? u.chatThreads.map((t) => t?.updatedAt)
    : [];

  const candidates = [u.lastActiveDate, u.lastQuizDate, ...chatThreadTimes]
    .filter(Boolean)
    .map((d) => new Date(d as string).getTime())
    .filter((t) => !isNaN(t));

  if (candidates.length === 0) {
    return {
      status: 'offline',
      label: 'Never Active',
      labelAr: 'لم ينشط بعد',
      badgeCls: 'bg-[#141419] text-[#6E6E75] border border-[#232327]',
      dotCls: 'bg-[#6E6E75]',
      minutesAgo: Infinity,
    };
  }

  const newestTime = Math.max(...candidates);
  const now = Date.now();
  const diffMs = now - newestTime;
  const minutesAgo = Math.max(0, Math.floor(diffMs / 60000));

  // If timestamp is unreasonably far in the future (> 1 minute clock skew), treat as offline
  if (diffMs < -60000) {
    return {
      status: 'offline',
      label: 'Offline',
      labelAr: 'غير متصل',
      badgeCls: 'bg-[#141419] text-[#A7A7AD] border border-[#232327]',
      dotCls: 'bg-[#6E6E75]',
      minutesAgo: 0,
    };
  }

  // Online if active within last 5 minutes (heartbeat every 2.5 min)
  if (diffMs <= 5 * 60 * 1000) {
    return {
      status: 'online',
      label: 'Active Now',
      labelAr: 'نشط الآن',
      badgeCls: 'bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40 shadow-sm shadow-[#C9A227]',
      dotCls: 'bg-[#C9A227] animate-pulse ring-2 ring-[#C9A227]/40',
      minutesAgo,
    };
  }

  // Away if active within last 20 minutes
  if (diffMs <= 20 * 60 * 1000) {
    return {
      status: 'away',
      label: `${minutesAgo}m ago`,
      labelAr: `منذ ${minutesAgo} د`,
      badgeCls: 'bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40',
      dotCls: 'bg-[#C9A227] ring-2 ring-[#C9A227]/40',
      minutesAgo,
    };
  }

  // Offline
  const hoursAgo = Math.floor(diffMs / 3600000);
  const daysAgo = Math.floor(diffMs / 86400000);
  const label = daysAgo > 0 ? `${daysAgo}d ago` : `${hoursAgo}h ago`;
  const labelAr = daysAgo > 0 ? `منذ ${daysAgo} يوم` : `منذ ${hoursAgo} ساعة`;

  return {
    status: 'offline',
    label,
    labelAr,
    badgeCls: 'bg-[#141419] text-[#A7A7AD] border border-[#232327]',
    dotCls: 'bg-[#6E6E75]',
    minutesAgo,
  };
}

export function isUserOnlineNow(u?: UserProfile | null): boolean {
  return getUserPresenceStatus(u).status === 'online';
}
