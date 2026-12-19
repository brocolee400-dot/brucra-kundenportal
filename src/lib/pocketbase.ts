import PocketBase, {BaseAuthStore, ClientResponseError} from 'pocketbase';
import type {AuthCollection, AuthSession, PortalUser, UserRole} from '../types/portal';

const DEFAULT_PB_URL = 'https://pb-portal.bructa.de';

function getPocketBaseUrl(): string {
  const configured = (import.meta.env.VITE_POCKETBASE_URL as string | undefined)?.trim();
  const candidate = configured || DEFAULT_PB_URL;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin + parsed.pathname.replace(/\/+$/, '');
    }
  } catch {
    // Fall back to default URL
  }
  return DEFAULT_PB_URL;
}

export const POCKETBASE_URL = getPocketBaseUrl();

// In-memory auth store so session tokens are never persisted to localStorage or sessionStorage.
export const pb = new PocketBase(POCKETBASE_URL, new BaseAuthStore());
pb.autoCancellation(false);

function normalizeUser(record: Record<string, unknown>, collection: AuthCollection): PortalUser {
  const isSuper = collection === '_superusers';
  const rawRole = record.role;
  const role: UserRole = isSuper || rawRole === 'admin' ? 'admin' : 'customer';
  const email = typeof record.email === 'string' ? record.email : '';
  const fallbackName = email ? email.split('@')[0] : 'Benutzer';

  return {
    id: String(record.id ?? ''),
    collectionId: String(record.collectionId ?? ''),
    collectionName: String(record.collectionName ?? collection),
    email,
    name: typeof record.name === 'string' && record.name.trim() ? record.name.trim() : isSuper ? 'Administrator' : fallbackName,
    role,
    customer_number: typeof record.customer_number === 'string' ? record.customer_number : undefined,
    company: typeof record.company === 'string' ? record.company : undefined,
    phone: typeof record.phone === 'string' ? record.phone : undefined,
    plan:
      record.plan === 'STARTER' || record.plan === 'KOMPLETT' || record.plan === 'PRO'
        ? record.plan
        : 'KOMPLETT',
    plan_price: typeof record.plan_price === 'number' ? record.plan_price : undefined,
    next_billing_date: typeof record.next_billing_date === 'string' ? record.next_billing_date : undefined,
    payment_method_label: typeof record.payment_method_label === 'string' ? record.payment_method_label : undefined,
    account_status: record.account_status === 'paused' ? 'paused' : 'active',
    last_login_at: typeof record.last_login_at === 'string' ? record.last_login_at : undefined,
    created: String(record.created ?? ''),
    updated: String(record.updated ?? ''),
  };
}

export async function authenticateWithPocketBase(
  email: string,
  password: string,
): Promise<AuthSession> {
  const normalizedEmail = email.trim().toLowerCase();

  try {
    const authData = await pb.collection('users').authWithPassword(normalizedEmail, password);
    const user = normalizeUser(authData.record as Record<string, unknown>, 'users');
    return {
      user,
      collection: 'users',
      token: authData.token,
      isAdmin: user.role === 'admin',
    };
  } catch (userError) {
    // Only fall back to _superusers on credential rejection (400/404), not network failure.
    const isNetworkErr =
      userError instanceof ClientResponseError ? userError.status === 0 : false;
    if (isNetworkErr) {
      throw new Error(
        `Verbindung zu ${new URL(POCKETBASE_URL).host} fehlgeschlagen. Bitte Netzwerk oder Server prüfen.`,
      );
    }

    try {
      const superData = await pb
        .collection('_superusers')
        .authWithPassword(normalizedEmail, password);
      const user = normalizeUser(superData.record as Record<string, unknown>, '_superusers');
      return {
        user,
        collection: '_superusers',
        token: superData.token,
        isAdmin: true,
      };
    } catch {
      throw new Error('E-Mail oder Passwort ist ungültig.');
    }
  }
}

export async function getProtectedFileUrl(
  record: {id: string; collectionId: string; collectionName: string},
  filename: string,
  download = false,
): Promise<string | null> {
  if (!filename) return null;
  try {
    const token = await pb.files.getToken();
    const url = pb.files.getURL(record, filename, {token, download});
    return safeExternalUrl(url, true);
  } catch {
    return null;
  }
}

export function safeExternalUrl(raw?: string | null, allowHttpForPb = false): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    if (allowHttpForPb && parsed.protocol === 'http:') {
      const pbOrigin = new URL(POCKETBASE_URL).origin;
      if (parsed.origin === pbOrigin) {
        return parsed.toString();
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function getErrorMessage(error: unknown, fallback = 'Ein Fehler ist aufgetreten.'): string {
  if (error instanceof ClientResponseError) {
    if (error.status === 0) {
      return `Keine Verbindung zu ${new URL(POCKETBASE_URL).host}.`;
    }
    if (error.status === 403) {
      return 'Keine Berechtigung für diese Aktion.';
    }
    if (error.status === 404) {
      return 'Der angeforderte Eintrag oder die Collection wurde in PocketBase nicht gefunden.';
    }
    const fieldErrors = error.response?.data as Record<string, {message?: string}> | undefined;
    if (fieldErrors && typeof fieldErrors === 'object') {
      const firstKey = Object.keys(fieldErrors)[0];
      if (firstKey && fieldErrors[firstKey]?.message) {
        return `${firstKey}: ${fieldErrors[firstKey].message}`;
      }
    }
    if (error.message) return error.message;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

const eurFormatter = new Intl.NumberFormat('de-DE', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatCurrency(amount: number | undefined | null): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  return eurFormatter.format(safe);
}

export function formatDate(value?: string | null): string {
  if (!value) return '–';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '–';
  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function formatDateTime(value?: string | null): string {
  if (!value) return '–';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '–';
  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatRelativeDue(dueAt?: string | null): string {
  if (!dueAt) return 'Kein Fälligkeitsdatum';
  const due = new Date(dueAt);
  if (Number.isNaN(due.getTime())) return 'Kein Fälligkeitsdatum';
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startDue = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime();
  const diffDays = Math.round((startDue - startToday) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return `${Math.abs(diffDays)} Tage überfällig`;
  if (diffDays === 0) return 'Heute fällig';
  if (diffDays === 1) return 'Morgen fällig';
  return `Fällig in ${diffDays} Tagen`;
}

export function toInputDate(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

const eurWholeFormatter = new Intl.NumberFormat('de-DE', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatCurrencyCompact(amount: number | undefined | null): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  return Number.isInteger(safe) ? eurWholeFormatter.format(safe) : eurFormatter.format(safe);
}

export function formatSmartActivity(value?: string | null): string {
  if (!value) return '–';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '–';
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startToday - startDate) / (1000 * 60 * 60 * 24));
  const timeStr = new Intl.DateTimeFormat('de-DE', {hour: '2-digit', minute: '2-digit'}).format(
    date,
  );
  if (diffDays === 0) return `Heute, ${timeStr}`;
  if (diffDays === 1) return `Gestern, ${timeStr}`;
  return `${formatDate(value)}, ${timeStr}`;
}

export function formatCustomerCode(customerNumber?: string | null, fallbackId?: string): string {
  const raw = (customerNumber || '').trim();
  if (raw) {
    return /^kd-/i.test(raw) ? raw.toUpperCase() : `KD-${raw}`;
  }
  if (fallbackId) {
    return `KD-${fallbackId.slice(-5).toUpperCase()}`;
  }
  return '–';
}

export function getInitials(name?: string | null): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'BR';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const AVATAR_PALETTE = [
  'bg-[#0F2952]',
  'bg-[#FF6B00]',
  'bg-[#6366F1]',
  'bg-[#0D9488]',
  'bg-[#1D4ED8]',
  'bg-[#EC4899]',
  'bg-[#16A34A]',
  'bg-[#7C2D12]',
];

export function getAvatarColor(seed?: string | null): string {
  const str = seed || 'bructa';
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const lines = [headers.map(escapeCsvCell).join(';'), ...rows.map((r) => r.map(escapeCsvCell).join(';'))];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {type: 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
