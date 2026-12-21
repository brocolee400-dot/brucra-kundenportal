import PocketBase, {BaseAuthStore, ClientResponseError} from 'pocketbase';
import type {
  AuthCollection,
  AuthSession,
  CustomerStatus,
  PaymentMethodType,
  PaymentStatus,
  PlanName,
  PortalUser,
  UserRole,
} from '../types/portal';

const DEFAULT_PB_URL = 'https://pb-admin.bructa.de';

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

export function normalizeRole(value: unknown): UserRole {
  if (typeof value === 'string') {
    return value.trim().toLowerCase() === 'admin' ? 'admin' : 'customer';
  }
  if (
    Array.isArray(value) &&
    value.some((item) => typeof item === 'string' && item.trim().toLowerCase() === 'admin')
  ) {
    return 'admin';
  }
  return 'customer';
}

export function normalizePlan(value: unknown): PlanName {
  const raw = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (raw === 'STANDALONE' || raw === 'STARTER') return 'STANDALONE';
  if (raw === 'TEAM' || raw === 'PRO') return 'TEAM';
  return 'COMPLETE';
}

export function normalizeCustomerStatus(
  value: unknown,
  accountStatus?: unknown,
): CustomerStatus {
  if (value === 'Aktiv' || value === 'Testphase' || value === 'Überfällig' || value === 'Gekündigt') {
    return value;
  }
  if (accountStatus === 'paused') return 'Gekündigt';
  return 'Aktiv';
}

export function normalizePaymentMethod(
  value: unknown,
  label?: unknown,
): PaymentMethodType | undefined {
  if (value === 'SEPA' || value === 'Überweisung' || value === 'Kreditkarte') {
    return value;
  }
  const str = typeof value === 'string' ? value.toLowerCase() : typeof label === 'string' ? label.toLowerCase() : '';
  if (str.includes('sepa')) return 'SEPA';
  if (str.includes('kredit')) return 'Kreditkarte';
  if (str.includes('überweisung') || str.includes('ueberweisung')) return 'Überweisung';
  return undefined;
}

export function normalizePaymentStatus(value: unknown): PaymentStatus | undefined {
  if (value === 'Bezahlt' || value === 'Offen' || value === 'Fehlgeschlagen') {
    return value;
  }
  return undefined;
}

export function hasStoredPaymentMethod(user: PortalUser): boolean {
  if (user.payment_method === 'SEPA') {
    return Boolean(user.iban?.trim() && user.kontoinhaber?.trim());
  }
  if (user.payment_method === 'Überweisung' || user.payment_method === 'Kreditkarte') {
    return true;
  }
  return Boolean(user.payment_method_label?.trim() || user.iban?.trim());
}

export function sanitizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function normalizeUser(record: Record<string, unknown>, collection: AuthCollection): PortalUser {
  const role: UserRole =
    collection === '_superusers' ? 'admin' : normalizeRole(record.role ?? record.rolle);
  const email = typeof record.email === 'string' ? record.email : '';
  const fallbackName = email ? email.split('@')[0] : collection === '_superusers' ? 'Superuser' : 'Benutzer';
  const accountStatus = record.account_status === 'paused' ? 'paused' : 'active';
  const str = (key: string) => (typeof record[key] === 'string' ? (record[key] as string) : undefined);

  return {
    id: String(record.id ?? ''),
    collectionId: String(record.collectionId ?? ''),
    collectionName: String(record.collectionName ?? collection),
    email,
    name:
      typeof record.name === 'string' && record.name.trim()
        ? record.name.trim()
        : fallbackName,
    role,
    customer_number: str('customer_number'),
    tenant_slug: str('tenant_slug'),
    pb_url: str('pb_url'),
    docker_container: str('docker_container'),
    company: str('company'),
    phone: str('phone') ?? str('telefon'),
    strasse: str('strasse'),
    plz: str('plz'),
    ort: str('ort'),
    ust_id: str('ust_id'),
    rechnungs_email: str('rechnungs_email'),
    billing_strasse: str('billing_strasse'),
    billing_plz: str('billing_plz'),
    billing_ort: str('billing_ort'),
    billing_same_as_company: record.billing_same_as_company === true,
    plan: normalizePlan(record.plan ?? record.tarif),
    plan_price: typeof record.plan_price === 'number' ? record.plan_price : undefined,
    customer_status: normalizeCustomerStatus(record.customer_status, accountStatus),
    trial_ends_at: str('trial_ends_at') ?? str('testphase_endet_am'),
    contract_start: str('contract_start') ?? str('vertragsstart'),
    next_billing_date: str('next_billing_date') ?? str('naechste_abbuchung'),
    auto_renew:
      typeof record.auto_renew === 'boolean'
        ? record.auto_renew
        : typeof record.automatische_verlaengerung === 'boolean'
          ? (record.automatische_verlaengerung as boolean)
          : true,
    canceled_at: str('canceled_at'),
    payment_method: normalizePaymentMethod(
      record.payment_method ?? record.zahlungsmethode,
      record.payment_method_label,
    ),
    payment_status: normalizePaymentStatus(record.payment_status),
    payment_method_label: str('payment_method_label'),
    iban: str('iban'),
    kontoinhaber: str('kontoinhaber'),
    sepa_mandat_am: str('sepa_mandat_am'),
    sepa_mandat_accepted: record.sepa_mandat_accepted === true,
    account_status: accountStatus,
    last_login_at: str('last_login_at'),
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
    const authModel = (authData.record ?? pb.authStore.record ?? {}) as Record<string, unknown>;
    const user = normalizeUser(authModel, 'users');
    if (user.account_status === 'paused' || authModel.active === false) {
      pb.authStore.clear();
      throw new Error('ACCOUNT_DEACTIVATED');
    }
    const role = normalizeRole(user.role);
    return {
      user,
      collection: 'users',
      token: authData.token,
      role,
    };
  } catch (usersErr) {
    if (usersErr instanceof Error && usersErr.message === 'ACCOUNT_DEACTIVATED') {
      throw new Error('Dieses Konto wurde deaktiviert. Bitte Administrator kontaktieren.');
    }
    const status = usersErr instanceof ClientResponseError ? usersErr.status : 0;
    if (status === 0) {
      throw new Error(
        `Verbindung zu ${new URL(POCKETBASE_URL).host} fehlgeschlagen. Bitte Netzwerk oder Server prüfen.`,
      );
    }

    // In pb-admin.bructa.de there is no `users` collection, only `_superusers`.
    try {
      const superAuth = await pb.collection('_superusers').authWithPassword(normalizedEmail, password);
      const superModel = (superAuth.record ?? pb.authStore.record ?? {}) as Record<string, unknown>;
      const user = normalizeUser(superModel, '_superusers');
      return {
        user,
        collection: '_superusers',
        token: superAuth.token,
        role: 'admin',
      };
    } catch (superErr) {
      const superStatus = superErr instanceof ClientResponseError ? superErr.status : 0;
      if (superStatus === 0) {
        throw new Error(
          `Verbindung zu ${new URL(POCKETBASE_URL).host} fehlgeschlagen. Bitte Netzwerk oder Server prüfen.`,
        );
      }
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
  'bg-[#0B1220]',
  'bg-[#FF6B00]',
  'bg-[#6366F1]',
  'bg-[#0D9488]',
  'bg-[#2563EB]',
  'bg-[#EC4899]',
  'bg-[#16A34A]',
  'bg-[#1E3A8A]',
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
