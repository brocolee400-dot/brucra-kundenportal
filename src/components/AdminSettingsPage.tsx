import {useEffect, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  HardDrive,
  KeyRound,
  Mail,
  Monitor,
  Palette,
  RotateCcw,
  Shield,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import type {AuthSession, ToastMessage} from '../types/portal';
import {formatDateTime, getErrorMessage, pb} from '../lib/pocketbase';
import {CARD_CLASS, Modal} from './ui';

const SETTINGS_STORAGE_KEY = 'bructa_admin_settings_v1';
const BRANDING_STORAGE_PREFIX = 'bructa_tenant_branding_v1_';
const ALLOWED_LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const DEFAULT_PRIMARY_COLOR = '#FF6B00';
const DEFAULT_SECONDARY_COLOR = '#0A1F44';
const DEFAULT_APP_NAME = 'Hausmeister Pro';
const DEFAULT_EMAIL_SIGNATURE =
  'Mit freundlichen Grüßen\nIhr Team von BRUCTA Consulting & Automatisierung';

type TrialPeriod = '7 Tage' | '14 Tage' | '30 Tage';
type TaxRate = '19% DE' | '0%' | '20% AT';
type PortalLanguage = 'Deutsch' | 'Hrvatski' | 'Türkçe' | 'Polski';
type InvoiceTemplate = 'Standard' | 'Mit Logo' | 'Minimal';
type PaymentTerms = '7 Tage' | '14 Tage' | '30 Tage';
type EmployeeRole = 'Mitarbeiter';
type EmployeeStatus = 'active' | 'invited' | 'disabled';

interface TenantSettings {
  adminPbHost: string;
  tenantUrlPattern: string;
  dockerContainerPattern: string;
  defaultTrialPeriod: TrialPeriod;
  taxRate: TaxRate;
}

interface AccountSettings {
  email: string;
  systemOnline: boolean;
  language: PortalLanguage;
  notifyEmail: boolean;
  notifyWhatsapp: boolean;
}

interface CompanySettings {
  name: string;
  logoDataUrl: string;
  logoName: string;
  address: string;
  phone: string;
  email: string;
  ustId: string;
}

interface InvoiceSettings {
  template: InvoiceTemplate;
  showLogo: boolean;
  footer: string;
  paymentTerms: PaymentTerms;
}

interface EmployeeItem {
  id: string;
  name: string;
  email: string;
  role: EmployeeRole;
  active: boolean;
  status: EmployeeStatus;
  invitedAt: string;
  inviteLink?: string;
}

interface BackupHistoryEntry {
  id: string;
  createdAt: string;
  filename: string;
  payload: string;
}

interface ActiveSessionItem {
  id: string;
  device: string;
  browser: string;
  location: string;
  lastActive: string;
  current: boolean;
}

interface TenantBrandingSettings {
  logoDataUrl: string;
  logoName: string;
  primaryColor: string;
  secondaryColor: string;
  appName: string;
  greetingText: string;
  emailSignature: string;
}

interface StoredAdminSettings {
  tenant: TenantSettings;
  account: AccountSettings;
  company: CompanySettings;
  invoice: InvoiceSettings;
  employees: EmployeeItem[];
  lastBackupAt: string;
  backups: BackupHistoryEntry[];
  twoFactorEnabled: boolean;
}

interface CardFeedback {
  tone: 'success' | 'error';
  text: string;
}

const DEFAULT_TENANT: TenantSettings = {
  adminPbHost: 'pb-admin.bructa.de',
  tenantUrlPattern: 'https://pb-{slug}.bructa.de',
  dockerContainerPattern: 'pb-{slug}',
  defaultTrialPeriod: '14 Tage',
  taxRate: '19% DE',
};

const DEFAULT_BRANDING: TenantBrandingSettings = {
  logoDataUrl: '',
  logoName: '',
  primaryColor: DEFAULT_PRIMARY_COLOR,
  secondaryColor: DEFAULT_SECONDARY_COLOR,
  appName: DEFAULT_APP_NAME,
  greetingText: 'Guten Morgen, Administrator',
  emailSignature: DEFAULT_EMAIL_SIGNATURE,
};

function getAdminGreeting(session: AuthSession): string {
  const adminName =
    session.user.name?.trim() || session.user.email?.split('@')[0]?.trim() || 'Administrator';
  return `Guten Morgen, ${adminName}`;
}

function sanitizeStoredGreeting(raw: unknown, fallbackGreeting: string): string {
  if (typeof raw !== 'string') return fallbackGreeting;
  const trimmed = raw.trim();
  if (!trimmed) return fallbackGreeting;
  // Never show customer employee names (e.g. legacy "Stefan") in the Portal Admin Panel
  if (/\bstefan\b/i.test(trimmed)) return fallbackGreeting;
  return trimmed;
}

function getScopeKey(activeApp: string, activeTenantId: string): string {
  const safeApp = activeApp.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'hausmeister-pro';
  const safeTenant = activeTenantId.toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'all';
  return `${safeApp}_${safeTenant}`;
}

function getSettingsStorageKey(activeApp: string, activeTenantId: string): string {
  if (activeApp === 'Hausmeister Pro' && activeTenantId === 'all') {
    return SETTINGS_STORAGE_KEY;
  }
  return `${SETTINGS_STORAGE_KEY}_${getScopeKey(activeApp, activeTenantId)}`;
}

function getTenantStorageKey(
  session: AuthSession,
  activeApp: string,
  activeTenantId: string,
): string {
  if (activeTenantId && activeTenantId !== 'all') {
    const safeTenant = activeTenantId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'default';
    const safeApp = activeApp.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'hausmeister-pro';
    return `${BRANDING_STORAGE_PREFIX}${safeApp}_${safeTenant}`;
  }
  const rawSlug =
    session.user.tenant_slug?.trim().toLowerCase() ||
    session.user.id?.trim().toLowerCase() ||
    'default';
  const safeSlug = rawSlug.replace(/[^a-z0-9_-]/g, '') || 'default';
  const safeApp = activeApp.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'hausmeister-pro';
  return `${BRANDING_STORAGE_PREFIX}${safeApp}_${safeSlug}`;
}

function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().toUpperCase();
  if (/^#[0-9A-F]{6}$/.test(trimmed)) return trimmed;
  return fallback;
}

function normalizeTaxRate(value: unknown): TaxRate {
  if (value === '0%' || value === '0 %') return '0%';
  if (value === '20% AT' || value === '20 % AT') return '20% AT';
  return '19% DE';
}

function normalizeInvoiceTemplate(value: unknown): InvoiceTemplate {
  if (value === 'Mit Logo' || value === 'Modern') return 'Mit Logo';
  if (value === 'Minimal' || value === 'Kompakt') return 'Minimal';
  return 'Standard';
}

function buildDefaultSettings(session: AuthSession): StoredAdminSettings {
  const nowIso = new Date().toISOString();
  return {
    tenant: {...DEFAULT_TENANT},
    account: {
      email: session.user.email || 'admin@bructa.de',
      systemOnline: true,
      language: 'Deutsch',
      notifyEmail: true,
      notifyWhatsapp: false,
    },
    company: {
      name: 'BRUCTA GmbH',
      logoDataUrl: '',
      logoName: '',
      address: '',
      phone: '',
      email: session.user.email || 'info@bructa.de',
      ustId: '',
    },
    invoice: {
      template: 'Standard',
      showLogo: true,
      footer: 'Vielen Dank für Ihren Auftrag.',
      paymentTerms: '14 Tage',
    },
    employees: [],
    lastBackupAt: '',
    backups: [],
    twoFactorEnabled: false,
  };
}

function isSafeLogoDataUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  if (
    value.startsWith('data:image/png;base64,') ||
    value.startsWith('data:image/jpeg;base64,') ||
    value.startsWith('data:image/webp;base64,')
  ) {
    return value;
  }
  return '';
}

function loadSettings(
  session: AuthSession,
  activeApp: string,
  activeTenantId: string,
): StoredAdminSettings {
  const fallback = buildDefaultSettings(session);
  try {
    const raw =
      window.localStorage.getItem(getSettingsStorageKey(activeApp, activeTenantId)) ??
      window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredAdminSettings>;
    return {
      tenant: {
        adminPbHost:
          typeof parsed.tenant?.adminPbHost === 'string' && parsed.tenant.adminPbHost.trim()
            ? parsed.tenant.adminPbHost.trim()
            : fallback.tenant.adminPbHost,
        tenantUrlPattern:
          typeof parsed.tenant?.tenantUrlPattern === 'string' &&
          parsed.tenant.tenantUrlPattern.trim()
            ? parsed.tenant.tenantUrlPattern.trim()
            : fallback.tenant.tenantUrlPattern,
        dockerContainerPattern:
          typeof parsed.tenant?.dockerContainerPattern === 'string' &&
          parsed.tenant.dockerContainerPattern.trim()
            ? parsed.tenant.dockerContainerPattern.trim()
            : fallback.tenant.dockerContainerPattern,
        defaultTrialPeriod:
          parsed.tenant?.defaultTrialPeriod === '7 Tage' ||
          parsed.tenant?.defaultTrialPeriod === '14 Tage' ||
          parsed.tenant?.defaultTrialPeriod === '30 Tage'
            ? parsed.tenant.defaultTrialPeriod
            : fallback.tenant.defaultTrialPeriod,
        taxRate: normalizeTaxRate(parsed.tenant?.taxRate),
      },
      account: {
        email:
          typeof parsed.account?.email === 'string' && parsed.account.email.trim()
            ? parsed.account.email.trim()
            : fallback.account.email,
        systemOnline:
          typeof parsed.account?.systemOnline === 'boolean'
            ? parsed.account.systemOnline
            : fallback.account.systemOnline,
        language:
          parsed.account?.language === 'Deutsch' ||
          parsed.account?.language === 'Hrvatski' ||
          parsed.account?.language === 'Türkçe' ||
          parsed.account?.language === 'Polski'
            ? parsed.account.language
            : fallback.account.language,
        notifyEmail:
          typeof parsed.account?.notifyEmail === 'boolean'
            ? parsed.account.notifyEmail
            : fallback.account.notifyEmail,
        notifyWhatsapp:
          typeof parsed.account?.notifyWhatsapp === 'boolean'
            ? parsed.account.notifyWhatsapp
            : fallback.account.notifyWhatsapp,
      },
      company: {
        name: typeof parsed.company?.name === 'string' ? parsed.company.name : fallback.company.name,
        logoDataUrl: isSafeLogoDataUrl(parsed.company?.logoDataUrl),
        logoName: typeof parsed.company?.logoName === 'string' ? parsed.company.logoName : '',
        address: typeof parsed.company?.address === 'string' ? parsed.company.address : '',
        phone: typeof parsed.company?.phone === 'string' ? parsed.company.phone : '',
        email:
          typeof parsed.company?.email === 'string' ? parsed.company.email : fallback.company.email,
        ustId: typeof parsed.company?.ustId === 'string' ? parsed.company.ustId : '',
      },
      invoice: {
        template: normalizeInvoiceTemplate(parsed.invoice?.template),
        showLogo:
          typeof parsed.invoice?.showLogo === 'boolean'
            ? parsed.invoice.showLogo
            : fallback.invoice.showLogo,
        footer:
          typeof parsed.invoice?.footer === 'string'
            ? parsed.invoice.footer
            : fallback.invoice.footer,
        paymentTerms:
          parsed.invoice?.paymentTerms === '7 Tage' ||
          parsed.invoice?.paymentTerms === '14 Tage' ||
          parsed.invoice?.paymentTerms === '30 Tage'
            ? parsed.invoice.paymentTerms
            : fallback.invoice.paymentTerms,
      },
      employees: Array.isArray(parsed.employees)
        ? parsed.employees
            .filter(
              (item): item is EmployeeItem =>
                Boolean(item) &&
                typeof item.id === 'string' &&
                typeof item.name === 'string' &&
                typeof item.email === 'string' &&
                item.id !== 'emp-owner' &&
                typeof item.active === 'boolean',
            )
            .map((item) => ({
              ...item,
              role: 'Mitarbeiter' as EmployeeRole,
              status:
                item.status === 'active' ||
                item.status === 'invited' ||
                item.status === 'disabled'
                  ? item.status
                  : item.active
                    ? 'active'
                    : 'disabled',
            }))
        : fallback.employees,
      lastBackupAt: typeof parsed.lastBackupAt === 'string' ? parsed.lastBackupAt : '',
      backups: Array.isArray(parsed.backups)
        ? parsed.backups
            .filter(
              (item): item is BackupHistoryEntry =>
                Boolean(item) &&
                typeof item.id === 'string' &&
                typeof item.createdAt === 'string' &&
                typeof item.filename === 'string' &&
                typeof item.payload === 'string',
            )
            .slice(0, 5)
        : [],
      twoFactorEnabled: parsed.twoFactorEnabled === true,
    };
  } catch {
    return fallback;
  }
}

function loadTenantBranding(
  session: AuthSession,
  activeApp: string,
  activeTenantId: string,
): TenantBrandingSettings {
  const key = getTenantStorageKey(session, activeApp, activeTenantId);
  const adminGreeting = getAdminGreeting(session);
  const defaultApp = activeApp || DEFAULT_APP_NAME;
  const fallback: TenantBrandingSettings = {
    ...DEFAULT_BRANDING,
    appName: defaultApp,
    greetingText: adminGreeting,
  };
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<TenantBrandingSettings>;
    return {
      logoDataUrl: isSafeLogoDataUrl(parsed.logoDataUrl),
      logoName: typeof parsed.logoName === 'string' ? parsed.logoName : '',
      primaryColor: normalizeHexColor(parsed.primaryColor, DEFAULT_PRIMARY_COLOR),
      secondaryColor: normalizeHexColor(parsed.secondaryColor, DEFAULT_SECONDARY_COLOR),
      appName:
        typeof parsed.appName === 'string' && parsed.appName.trim()
          ? parsed.appName.trim()
          : defaultApp,
      greetingText: sanitizeStoredGreeting(parsed.greetingText, adminGreeting),
      emailSignature:
        typeof parsed.emailSignature === 'string'
          ? parsed.emailSignature
          : DEFAULT_EMAIL_SIGNATURE,
    };
  } catch {
    return fallback;
  }
}

function persistSettings(
  activeApp: string,
  activeTenantId: string,
  next: StoredAdminSettings,
) {
  try {
    window.localStorage.setItem(
      getSettingsStorageKey(activeApp, activeTenantId),
      JSON.stringify(next),
    );
  } catch {
    // Ignore storage quota errors
  }
}

function persistTenantBranding(
  session: AuthSession,
  activeApp: string,
  activeTenantId: string,
  next: TenantBrandingSettings,
) {
  const key = getTenantStorageKey(session, activeApp, activeTenantId);
  try {
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function isValidLogoFile(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  if (file.type === 'image/svg+xml' || lowerName.endsWith('.svg') || lowerName.endsWith('.svgz')) {
    return 'SVG-Dateien sind aus Sicherheitsgründen blockiert. Nur PNG, JPG oder WebP erlaubt.';
  }
  if (!ALLOWED_LOGO_TYPES.includes(file.type)) {
    return 'Nur PNG, JPG oder WebP erlaubt.';
  }
  if (file.size > MAX_LOGO_BYTES) {
    return 'Datei darf maximal 2 MB groß sein.';
  }
  return null;
}

function buildDeviceLabel(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'Apple Mobilgerät';
  if (/Android/i.test(ua)) return 'Android-Gerät';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'macOS Desktop';
  if (/Windows/i.test(ua)) return 'Windows PC';
  if (/Linux/i.test(ua)) return 'Linux Workstation';
  return 'Desktop-Gerät';
}

function buildBrowserLabel(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (ua.includes('Edg/')) return 'Microsoft Edge';
  if (ua.includes('Chrome/')) return 'Google Chrome';
  if (ua.includes('Firefox/')) return 'Mozilla Firefox';
  if (ua.includes('Safari/') && !ua.includes('Chrome/')) return 'Safari';
  return 'Webbrowser';
}

function generateTotpSecret(length = 16): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

function generateInviteToken(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function downloadJsonFile(filename: string, content: string) {
  const blob = new Blob([content], {type: 'application/json;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const ORANGE_BTN =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FF6B00] hover:bg-[#E56000] border border-[#0A1F44]/20 text-white text-xs font-semibold px-3 py-1.5 transition-colors disabled:opacity-50 whitespace-nowrap';
const OUTLINE_NAVY_BTN =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FFFFFF] dark:bg-slate-900 hover:bg-[#F8F9FA] dark:hover:bg-slate-800 border border-[#0A1F44] dark:border-slate-600 text-[#0A1F44] dark:text-white text-xs font-semibold px-3 py-1.5 transition-colors disabled:opacity-50 whitespace-nowrap';
const FIELD_INPUT =
  'w-full sm:w-56 rounded-lg border border-[#D1D5DB] dark:border-slate-700 bg-[#FFFFFF] dark:bg-[#111827] px-2.5 py-1.5 text-xs text-[#1F2937] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0A1F44]/20 focus:border-[#0A1F44]';
const CARD_INPUT =
  'w-full rounded-lg border border-[#D1D5DB] dark:border-slate-700 bg-[#FFFFFF] dark:bg-[#111827] px-3 py-2 text-xs text-[#1F2937] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0A1F44]/20 focus:border-[#0A1F44]';
const MODAL_LABEL = 'block text-xs font-semibold text-[#1F2937] dark:text-slate-200 mb-1.5';

function InlineFeedback({feedback}: {feedback: CardFeedback | null}) {
  if (!feedback) return null;
  if (feedback.tone === 'success') {
    return (
      <div
        role="status"
        className="flex items-center gap-1.5 text-xs font-semibold text-[#1A7A4C] dark:text-emerald-400"
      >
        <Check className="w-3.5 h-3.5 shrink-0" />
        <span>{feedback.text}</span>
      </div>
    );
  }
  return (
    <div
      role="alert"
      className="flex items-center gap-1.5 text-xs font-semibold text-[#DC2626] dark:text-rose-400"
    >
      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
      <span>{feedback.text}</span>
    </div>
  );
}

function StatusToggle({
  checked,
  disabled = false,
  onLabel,
  offLabel,
  activeColor = 'green',
  offColor = 'gray',
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  disabled?: boolean;
  onLabel: string;
  offLabel: string;
  activeColor?: 'green' | 'navy';
  offColor?: 'gray' | 'navy';
  onChange: (next: boolean) => void;
  ariaLabel: string;
}) {
  const activeBg =
    activeColor === 'green' ? 'bg-[#1A7A4C]' : 'bg-[#0A1F44] dark:bg-slate-600';
  const inactiveBg =
    offColor === 'navy' ? 'bg-[#0A1F44]' : 'bg-[#CBD5E1] dark:bg-slate-700';
  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-[#0A1F44]/30 disabled:opacity-60 disabled:cursor-not-allowed ${
          checked ? activeBg : inactiveBg
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-[#FFFFFF] shadow transition-transform mt-0.5 ${
            checked ? 'translate-x-4 ml-0.5' : 'translate-x-0.5'
          }`}
        />
      </button>
      <span
        className={`text-xs font-semibold whitespace-nowrap ${
          checked
            ? 'text-[#1A7A4C] dark:text-emerald-400'
            : offColor === 'navy'
              ? 'text-[#0A1F44] dark:text-slate-200'
              : 'text-[#6B7280] dark:text-slate-400'
        }`}
      >
        {checked ? onLabel : offLabel}
      </span>
    </div>
  );
}

interface AdminSettingsPageProps {
  session: AuthSession;
  activeApp?: string;
  activeTenantId?: string;
  activeTenantLabel?: string;
  stats: {
    customers: number;
    orders: number;
    invoices: number;
    documents: number;
  };
  onLogout: () => void;
  onNotify: (text: string, tone?: ToastMessage['tone']) => void;
}

export function AdminSettingsPage({
  session,
  activeApp = 'Hausmeister Pro',
  activeTenantId = 'all',
  activeTenantLabel = 'Alle',
  stats,
  onLogout,
  onNotify,
}: AdminSettingsPageProps) {
  const adminGreeting = getAdminGreeting(session);
  const [settings, setSettings] = useState<StoredAdminSettings>(() =>
    loadSettings(session, activeApp, activeTenantId),
  );
  const [branding, setBranding] = useState<TenantBrandingSettings>(() =>
    loadTenantBranding(session, activeApp, activeTenantId),
  );

  // Edit modes (all cards follow Bearbeiten -> Speichern / Abbrechen)
  const [editingTenant, setEditingTenant] = useState(false);
  const [editingAccount, setEditingAccount] = useState(false);
  const [editingCompany, setEditingCompany] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState(false);
  const [editingSecurity, setEditingSecurity] = useState(false);
  const [editingBranding, setEditingBranding] = useState(false);

  // Drafts
  const [tenantDraft, setTenantDraft] = useState<TenantSettings>(() => settings.tenant);
  const [accountDraft, setAccountDraft] = useState<AccountSettings>(() => settings.account);
  const [companyDraft, setCompanyDraft] = useState<CompanySettings>(() => settings.company);
  const [invoiceDraft, setInvoiceDraft] = useState<InvoiceSettings>(() => settings.invoice);
  const [twoFactorDraft, setTwoFactorDraft] = useState<boolean>(() => settings.twoFactorEnabled);
  const [brandingDraft, setBrandingDraft] = useState<TenantBrandingSettings>(() => branding);

  // Per-card feedback
  const [tenantFeedback, setTenantFeedback] = useState<CardFeedback | null>(null);
  const [accountFeedback, setAccountFeedback] = useState<CardFeedback | null>(null);
  const [companyFeedback, setCompanyFeedback] = useState<CardFeedback | null>(null);
  const [invoiceFeedback, setInvoiceFeedback] = useState<CardFeedback | null>(null);
  const [employeeFeedback, setEmployeeFeedback] = useState<CardFeedback | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<CardFeedback | null>(null);
  const [securityFeedback, setSecurityFeedback] = useState<CardFeedback | null>(null);
  const [brandingFeedback, setBrandingFeedback] = useState<CardFeedback | null>(null);

  // Password modal
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwFeedback, setPwFeedback] = useState<CardFeedback | null>(null);

  // Logo upload refs
  const logoInputRef = useRef<HTMLInputElement>(null);
  const brandingLogoInputRef = useRef<HTMLInputElement>(null);

  // Invoice preview modal
  const [invoicePreviewOpen, setInvoicePreviewOpen] = useState(false);

  // Employee modals
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<EmployeeRole>('Mitarbeiter');
  const [inviteFeedback, setInviteFeedback] = useState<CardFeedback | null>(null);
  const [lastInviteLink, setLastInviteLink] = useState<{email: string; link: string} | null>(null);

  const [editingEmployee, setEditingEmployee] = useState<EmployeeItem | null>(null);
  const [editEmpRole, setEditEmpRole] = useState<EmployeeRole>('Mitarbeiter');

  const [confirmToggleEmp, setConfirmToggleEmp] = useState<EmployeeItem | null>(null);

  // 2FA QR setup state
  const [twoFaQrOpen, setTwoFaQrOpen] = useState(false);
  const [twoFaSecret, setTwoFaSecret] = useState('');
  const [twoFaQrDataUrl, setTwoFaQrDataUrl] = useState('');
  const [twoFaCode, setTwoFaCode] = useState('');
  const [twoFaFeedback, setTwoFaFeedback] = useState<CardFeedback | null>(null);

  // Security sessions & logout confirm
  const [sessionsVisible, setSessionsVisible] = useState(false);
  const [sessions, setSessions] = useState<ActiveSessionItem[]>(() => [
    {
      id: 'sess-current',
      device: `${buildDeviceLabel()} · Aktuelle Sitzung`,
      browser: buildBrowserLabel(),
      location: 'portal.bructa.de',
      lastActive: new Date().toISOString(),
      current: true,
    },
  ]);
  const [logoutAllOpen, setLogoutAllOpen] = useState(false);

  // Branding preview & reset confirm
  const [brandingPreviewOpen, setBrandingPreviewOpen] = useState(false);
  const [brandingResetOpen, setBrandingResetOpen] = useState(false);
  const [brandingBusy, setBrandingBusy] = useState(false);
  const [brandingPbSynced, setBrandingPbSynced] = useState(false);

  // Keep synced with storage on updates
  useEffect(() => {
    persistSettings(activeApp, activeTenantId, settings);
  }, [activeApp, activeTenantId, settings]);

  // Best-effort load tenant branding from PocketBase `einstellungen` if present
  useEffect(() => {
    let active = true;
    async function fetchTenantBrandingFromPb() {
      try {
        const list = await pb.collection('einstellungen').getList(1, 1);
        const rec = list.items[0] as Record<string, unknown> | undefined;
        if (!rec || !active) return;
        setBranding((prev) => {
          const next: TenantBrandingSettings = {
            logoDataUrl: prev.logoDataUrl,
            logoName:
              typeof rec.brand_logo_name === 'string' && rec.brand_logo_name
                ? rec.brand_logo_name
                : prev.logoName,
            primaryColor: normalizeHexColor(rec.brand_primary, prev.primaryColor),
            secondaryColor: normalizeHexColor(rec.brand_secondary, prev.secondaryColor),
            appName:
              typeof rec.app_name === 'string' && rec.app_name.trim()
                ? rec.app_name.trim()
                : prev.appName,
            greetingText: sanitizeStoredGreeting(rec.greeting_text, prev.greetingText),
            emailSignature:
              typeof rec.email_signature === 'string' ? rec.email_signature : prev.emailSignature,
          };
          persistTenantBranding(session, activeApp, activeTenantId, next);
          return next;
        });
        setBrandingPbSynced(true);
      } catch {
        // Expected on pb-admin.bructa.de where no tenant `einstellungen` collection exists
      }
    }
    void fetchTenantBrandingFromPb();
    return () => {
      active = false;
    };
  }, [session, activeApp, activeTenantId]);

  function commitSettings(next: StoredAdminSettings) {
    setSettings(next);
    persistSettings(activeApp, activeTenantId, next);
  }

  function showTimedFeedback(
    setter: (val: CardFeedback | null) => void,
    feedback: CardFeedback,
    autoClearMs = 4500,
  ) {
    setter(feedback);
    if (feedback.tone === 'success' && autoClearMs > 0) {
      window.setTimeout(() => {
        setter(null);
      }, autoClearMs);
    }
  }

  // ==================== 1. TENANT-ARCHITEKTUR ====================
  function handleSaveTenant(e?: FormEvent) {
    e?.preventDefault();
    const adminHost = tenantDraft.adminPbHost.trim();
    const urlPattern = tenantDraft.tenantUrlPattern.trim();
    const dockerPattern = tenantDraft.dockerContainerPattern.trim();

    if (!adminHost || !dockerPattern || !urlPattern) {
      showTimedFeedback(setTenantFeedback, {
        tone: 'error',
        text: 'Fehler - bitte prüfen: Alle Pflichtfelder ausfüllen.',
      });
      return;
    }
    if (!urlPattern.includes('{slug}')) {
      showTimedFeedback(setTenantFeedback, {
        tone: 'error',
        text: 'URL-Muster muss {slug} enthalten',
      });
      return;
    }
    if (!/^https?:\/\//i.test(urlPattern)) {
      showTimedFeedback(setTenantFeedback, {
        tone: 'error',
        text: 'Fehler - bitte prüfen: URL-Muster muss mit https:// oder http:// beginnen.',
      });
      return;
    }

    const updated: TenantSettings = {
      ...tenantDraft,
      adminPbHost: adminHost,
      tenantUrlPattern: urlPattern,
      dockerContainerPattern: dockerPattern,
    };
    commitSettings({...settings, tenant: updated});
    setTenantDraft(updated);
    setEditingTenant(false);
    showTimedFeedback(setTenantFeedback, {tone: 'success', text: 'Gespeichert'});
    onNotify('Tenant-Architektur gespeichert.', 'success');
  }

  // ==================== 2. ADMINISTRATOR-KONTO ====================
  function handleSaveAccount(e?: FormEvent) {
    e?.preventDefault();
    const nextEmail = accountDraft.email.trim().toLowerCase();
    if (!isValidEmail(nextEmail)) {
      showTimedFeedback(setAccountFeedback, {
        tone: 'error',
        text: 'Fehler - bitte prüfen: Gültige E-Mail-Adresse eingeben.',
      });
      return;
    }

    const updated: AccountSettings = {...accountDraft, email: nextEmail};
    commitSettings({...settings, account: updated});
    setAccountDraft(updated);
    setEditingAccount(false);
    showTimedFeedback(setAccountFeedback, {tone: 'success', text: 'Gespeichert'});
    onNotify('Administrator-Konto gespeichert.', 'success');
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwFeedback(null);
    if (!oldPassword || !newPassword || !repeatPassword) {
      setPwFeedback({tone: 'error', text: 'Fehler - bitte prüfen: Alle Felder ausfüllen.'});
      return;
    }
    if (newPassword.length < 8) {
      setPwFeedback({
        tone: 'error',
        text: 'Fehler - bitte prüfen: Mindestens 8 Zeichen erforderlich.',
      });
      return;
    }
    if (newPassword !== repeatPassword) {
      setPwFeedback({
        tone: 'error',
        text: 'Fehler - bitte prüfen: Passwörter stimmen nicht überein.',
      });
      return;
    }

    setPwBusy(true);
    try {
      await pb.collection(session.collection).update(session.user.id, {
        oldPassword,
        password: newPassword,
        passwordConfirm: repeatPassword,
      });
      setPwFeedback({tone: 'success', text: 'Gespeichert'});
      setOldPassword('');
      setNewPassword('');
      setRepeatPassword('');
      showTimedFeedback(setAccountFeedback, {tone: 'success', text: 'Gespeichert'});
      onNotify('Passwort erfolgreich geändert.', 'success');
      window.setTimeout(() => {
        setPwModalOpen(false);
        setPwFeedback(null);
      }, 900);
    } catch (err) {
      setPwFeedback({
        tone: 'error',
        text: `Fehler - bitte prüfen: ${getErrorMessage(err, 'Passwort konnte nicht aktualisiert werden.')}`,
      });
    } finally {
      setPwBusy(false);
    }
  }

  // ==================== 3. FIRMA ====================
  function handleLogoFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const errorMsg = isValidLogoFile(file);
    if (errorMsg) {
      showTimedFeedback(setCompanyFeedback, {
        tone: 'error',
        text: `Fehler - bitte prüfen: ${errorMsg}`,
      });
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = isSafeLogoDataUrl(reader.result);
      if (!result) {
        showTimedFeedback(setCompanyFeedback, {
          tone: 'error',
          text: 'Fehler - bitte prüfen: Ungültiges Bildformat.',
        });
        return;
      }
      setCompanyDraft((prev) => ({...prev, logoDataUrl: result, logoName: file.name}));
      setCompanyFeedback(null);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function handleSaveCompany(e?: FormEvent) {
    e?.preventDefault();
    const companyName = companyDraft.name.trim();
    const companyEmail = companyDraft.email.trim();
    if (!companyName) {
      showTimedFeedback(setCompanyFeedback, {
        tone: 'error',
        text: 'Fehler - bitte prüfen: Firmenname ist erforderlich.',
      });
      return;
    }
    if (companyEmail && !isValidEmail(companyEmail)) {
      showTimedFeedback(setCompanyFeedback, {
        tone: 'error',
        text: 'Fehler - bitte prüfen: Gültige Firmen-E-Mail eingeben.',
      });
      return;
    }

    const updated: CompanySettings = {
      ...companyDraft,
      name: companyName,
      address: companyDraft.address.trim(),
      phone: companyDraft.phone.trim(),
      email: companyEmail,
      ustId: companyDraft.ustId.trim(),
    };
    commitSettings({...settings, company: updated});
    setCompanyDraft(updated);
    setEditingCompany(false);
    showTimedFeedback(setCompanyFeedback, {tone: 'success', text: 'Gespeichert'});
    onNotify('Firmendaten gespeichert.', 'success');
  }

  // ==================== 4. RECHNUNG ====================
  function handleSaveInvoice(e?: FormEvent) {
    e?.preventDefault();
    const updated: InvoiceSettings = {
      ...invoiceDraft,
      footer: invoiceDraft.footer.trim(),
    };
    commitSettings({...settings, invoice: updated});
    setInvoiceDraft(updated);
    setEditingInvoice(false);
    showTimedFeedback(setInvoiceFeedback, {tone: 'success', text: 'Gespeichert'});
    onNotify('Rechnungseinstellungen gespeichert.', 'success');
  }

  // ==================== 5. MITARBEITER ====================
  function handleInviteEmployee(e: FormEvent) {
    e.preventDefault();
    setInviteFeedback(null);
    const name = inviteName.trim();
    const email = inviteEmail.trim().toLowerCase();
    if (!name || !isValidEmail(email)) {
      setInviteFeedback({
        tone: 'error',
        text: 'Fehler - bitte prüfen: Name und gültige E-Mail eingeben.',
      });
      return;
    }
    if (settings.employees.some((emp) => emp.email.toLowerCase() === email)) {
      setInviteFeedback({
        tone: 'error',
        text: 'Fehler - bitte prüfen: E-Mail ist bereits vorhanden.',
      });
      return;
    }

    const token = generateInviteToken();
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://portal.bructa.de';
    const inviteLink = `${origin}/?invite=${token}&email=${encodeURIComponent(email)}`;

    const nextEmployee: EmployeeItem = {
      id: `emp-${Date.now()}`,
      name: name.slice(0, 120),
      email,
      role: inviteRole,
      active: true,
      status: 'invited',
      invitedAt: new Date().toISOString(),
      inviteLink,
    };
    const nextEmployees = [...settings.employees, nextEmployee];
    commitSettings({...settings, employees: nextEmployees});
    setLastInviteLink({email, link: inviteLink});
    setInviteName('');
    setInviteEmail('');
    setInviteRole('Mitarbeiter');
    setInviteOpen(false);
    showTimedFeedback(setEmployeeFeedback, {
      tone: 'success',
      text: `Einladung gesendet an ${email}`,
    });
    onNotify(`Einladung gesendet an ${email}.`, 'success');
  }

  function handleSaveEmployeeRole(e: FormEvent) {
    e.preventDefault();
    if (!editingEmployee) return;
    const nextEmployees = settings.employees.map((emp) =>
      emp.id === editingEmployee.id ? {...emp, role: editEmpRole} : emp,
    );
    commitSettings({...settings, employees: nextEmployees});
    setEditingEmployee(null);
    showTimedFeedback(setEmployeeFeedback, {tone: 'success', text: 'Gespeichert'});
    onNotify('Mitarbeiter-Rolle aktualisiert.', 'success');
  }

  function handleConfirmEmployeeToggle() {
    if (!confirmToggleEmp) return;
    const nextActive = !confirmToggleEmp.active;
    const nextEmployees = settings.employees.map((emp) =>
      emp.id === confirmToggleEmp.id
        ? {
            ...emp,
            active: nextActive,
            status: (nextActive ? 'active' : 'disabled') as EmployeeStatus,
          }
        : emp,
    );
    commitSettings({...settings, employees: nextEmployees});
    setConfirmToggleEmp(null);
    showTimedFeedback(setEmployeeFeedback, {tone: 'success', text: 'Gespeichert'});
    onNotify(
      nextActive ? 'Mitarbeiter wurde aktiviert.' : 'Mitarbeiter wurde deaktiviert.',
      'success',
    );
  }

  // ==================== 6. BACKUP ====================
  function buildBackupJson(timestampIso: string): string {
    // Strictly NO passwords, NO session tokens, NO base64 blobs
    const snapshot = {
      exportedAt: timestampIso,
      portal: 'portal.bructa.de',
      stats,
      settings: {
        tenant: settings.tenant,
        account: {
          email: settings.account.email,
          systemOnline: settings.account.systemOnline,
          language: settings.account.language,
          notifyEmail: settings.account.notifyEmail,
          notifyWhatsapp: settings.account.notifyWhatsapp,
        },
        company: {
          name: settings.company.name,
          address: settings.company.address,
          phone: settings.company.phone,
          email: settings.company.email,
          ustId: settings.company.ustId,
          logoName: settings.company.logoName,
        },
        invoice: settings.invoice,
        employees: settings.employees.map(({inviteLink: _omit, ...rest}) => rest),
        twoFactorEnabled: settings.twoFactorEnabled,
      },
      branding: {
        appName: branding.appName,
        primaryColor: branding.primaryColor,
        secondaryColor: branding.secondaryColor,
        greetingText: branding.greetingText,
        emailSignature: branding.emailSignature,
        logoName: branding.logoName,
      },
    };
    return JSON.stringify(snapshot, null, 2);
  }

  function handleCreateBackup() {
    const nowIso = new Date().toISOString();
    const filename = `bructa-backup-${nowIso.slice(0, 10)}-${nowIso.slice(11, 19).replace(/:/g, '-')}.json`;
    const payload = buildBackupJson(nowIso);
    const entry: BackupHistoryEntry = {
      id: `bkp-${Date.now()}`,
      createdAt: nowIso,
      filename,
      payload,
    };
    const nextBackups = [entry, ...settings.backups].slice(0, 5);
    commitSettings({...settings, lastBackupAt: nowIso, backups: nextBackups});
    const label = formatDateTime(nowIso);
    showTimedFeedback(setBackupFeedback, {
      tone: 'success',
      text: `Backup erstellt am ${label}`,
    });
    onNotify(`Backup erstellt am ${label}`, 'success');
  }

  function handleDownloadLatestBackup() {
    const latest = settings.backups[0];
    if (latest) {
      downloadJsonFile(latest.filename, latest.payload);
      return;
    }
    const ts = settings.lastBackupAt || new Date().toISOString();
    downloadJsonFile(`bructa-backup-${ts.slice(0, 10)}.json`, buildBackupJson(ts));
  }

  // ==================== 7. SICHERHEIT ====================
  async function openTwoFaSetup() {
    const secret = generateTotpSecret(16);
    const issuer = encodeURIComponent(branding.appName || 'BRUCTA Portal');
    const accountLabel = encodeURIComponent(settings.account.email || session.user.email || 'admin');
    const otpauthUri = `otpauth://totp/${issuer}:${accountLabel}?secret=${secret}&issuer=${issuer}`;
    setTwoFaSecret(secret);
    setTwoFaCode('');
    setTwoFaFeedback(null);
    try {
      const dataUrl = await QRCode.toDataURL(otpauthUri, {
        width: 180,
        margin: 1,
        color: {dark: '#0A1F44', light: '#FFFFFF'},
      });
      setTwoFaQrDataUrl(dataUrl);
    } catch {
      setTwoFaQrDataUrl('');
    }
    setTwoFaQrOpen(true);
  }

  function handleTwoFaToggleChange(next: boolean) {
    if (next && !settings.twoFactorEnabled) {
      void openTwoFaSetup();
      return;
    }
    setTwoFactorDraft(next);
  }

  function handleConfirmTwoFaCode(e: FormEvent) {
    e.preventDefault();
    const cleaned = twoFaCode.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleaned)) {
      setTwoFaFeedback({
        tone: 'error',
        text: 'Fehler - bitte prüfen: 6-stelligen Bestätigungscode eingeben.',
      });
      return;
    }
    setTwoFactorDraft(true);
    commitSettings({...settings, twoFactorEnabled: true});
    setTwoFaQrOpen(false);
    setEditingSecurity(false);
    setTwoFaCode('');
    showTimedFeedback(setSecurityFeedback, {tone: 'success', text: 'Gespeichert'});
    onNotify('2FA wurde aktiviert.', 'success');
  }

  function handleSaveSecurity() {
    commitSettings({...settings, twoFactorEnabled: twoFactorDraft});
    setEditingSecurity(false);
    showTimedFeedback(setSecurityFeedback, {tone: 'success', text: 'Gespeichert'});
    onNotify('Sicherheitseinstellungen gespeichert.', 'success');
  }

  function handleSignOutSession(id: string) {
    const target = sessions.find((s) => s.id === id);
    if (!target) return;
    if (target.current) {
      setLogoutAllOpen(true);
      return;
    }
    setSessions((prev) => prev.filter((s) => s.id !== id));
    showTimedFeedback(setSecurityFeedback, {tone: 'success', text: 'Gespeichert'});
  }

  // ==================== 8. CUSTOMIZE (BRANDING PRO BETRIEB) ====================
  function handleBrandingLogoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const errorMsg = isValidLogoFile(file);
    if (errorMsg) {
      showTimedFeedback(setBrandingFeedback, {
        tone: 'error',
        text: `Fehler - bitte prüfen: ${errorMsg}`,
      });
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = isSafeLogoDataUrl(reader.result);
      if (!result) {
        showTimedFeedback(setBrandingFeedback, {
          tone: 'error',
          text: 'Fehler - bitte prüfen: Ungültiges Bildformat.',
        });
        return;
      }
      setBrandingDraft((prev) => ({...prev, logoDataUrl: result, logoName: file.name}));
      setBrandingFeedback(null);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function persistBrandingToPbBestEffort(next: TenantBrandingSettings): Promise<boolean> {
    try {
      const list = await pb.collection('einstellungen').getList(1, 1);
      const payload = {
        brand_primary: next.primaryColor,
        brand_secondary: next.secondaryColor,
        brand_logo_name: next.logoName,
        app_name: next.appName,
        greeting_text: next.greetingText,
        email_signature: next.emailSignature,
      };
      if (list.items[0]) {
        await pb.collection('einstellungen').update(list.items[0].id, payload);
      } else {
        await pb.collection('einstellungen').create(payload);
      }
      setBrandingPbSynced(true);
      return true;
    } catch {
      return false;
    }
  }

  async function handleSaveBranding(e?: FormEvent) {
    e?.preventDefault();
    const primary = brandingDraft.primaryColor.trim().toUpperCase();
    const secondary = brandingDraft.secondaryColor.trim().toUpperCase();
    const appName = brandingDraft.appName.trim();

    if (!/^#[0-9A-F]{6}$/.test(primary) || !/^#[0-9A-F]{6}$/.test(secondary)) {
      showTimedFeedback(setBrandingFeedback, {
        tone: 'error',
        text: 'Fehler - bitte prüfen: Gültigen Hex-Farbwert (#RRGGBB) eingeben.',
      });
      return;
    }
    if (!appName) {
      showTimedFeedback(setBrandingFeedback, {
        tone: 'error',
        text: 'Fehler - bitte prüfen: App-Name ist erforderlich.',
      });
      return;
    }

    const updated: TenantBrandingSettings = {
      ...brandingDraft,
      primaryColor: primary,
      secondaryColor: secondary,
      appName,
      greetingText: brandingDraft.greetingText.trim(),
      emailSignature: brandingDraft.emailSignature.trim(),
    };

    setBrandingBusy(true);
    try {
      setBranding(updated);
      setBrandingDraft(updated);
      persistTenantBranding(session, activeApp, activeTenantId, updated);
      await persistBrandingToPbBestEffort(updated);
      setEditingBranding(false);
      showTimedFeedback(setBrandingFeedback, {tone: 'success', text: 'Gespeichert'});
      onNotify(`Branding für ${activeApp} · ${activeTenantLabel} gespeichert.`, 'success');
    } finally {
      setBrandingBusy(false);
    }
  }

  async function handleResetAllBranding() {
    const defaults: TenantBrandingSettings = {
      ...DEFAULT_BRANDING,
      appName: activeApp || DEFAULT_APP_NAME,
      greetingText: adminGreeting,
    };
    setBranding(defaults);
    setBrandingDraft(defaults);
    persistTenantBranding(session, activeApp, activeTenantId, defaults);
    await persistBrandingToPbBestEffort(defaults);
    setBrandingResetOpen(false);
    setEditingBranding(false);
    showTimedFeedback(setBrandingFeedback, {tone: 'success', text: 'Gespeichert'});
    onNotify('Branding auf BRUCTA-Standard zurückgesetzt.', 'success');
  }

  const activeBrandingPreview = editingBranding ? brandingDraft : branding;
  const activeInvoiceLogo =
    invoiceDraft.showLogo || invoiceDraft.template === 'Mit Logo'
      ? settings.company.logoDataUrl || branding.logoDataUrl
      : '';
  const taxRateLabel = settings.tenant.taxRate;

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
          Einstellungen
        </h1>
        <p className="text-sm text-[#6B7280] dark:text-slate-400 mt-1">
          Mandanten-Infrastruktur, Docker/PocketBase-Vorlage und Portal-Konfiguration für{' '}
          <span className="font-semibold text-[#0A1F44] dark:text-white">{activeApp}</span> ·{' '}
          <span className="font-semibold text-[#0A1F44] dark:text-white">{activeTenantLabel}</span>.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* ==================== 1. TENANT-ARCHITEKTUR ==================== */}
        <section className={`${CARD_CLASS} bg-[#FFFFFF] p-6 space-y-4`}>
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
              Tenant-Architektur (Isolierte PocketBase)
            </h2>
            {!editingTenant ? (
              <button
                type="button"
                onClick={() => {
                  setTenantDraft({...settings.tenant});
                  setTenantFeedback(null);
                  setEditingTenant(true);
                }}
                className={ORANGE_BTN}
              >
                Bearbeiten
              </button>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setTenantDraft({...settings.tenant});
                    setEditingTenant(false);
                    setTenantFeedback(null);
                  }}
                  className={OUTLINE_NAVY_BTN}
                >
                  Abbrechen
                </button>
                <button type="button" onClick={handleSaveTenant} className={ORANGE_BTN}>
                  Speichern
                </button>
              </div>
            )}
          </div>
          <p className="text-xs text-[#6B7280] dark:text-slate-400 leading-relaxed">
            Jede Firma betreibt ihren eigenen Docker-Container und eine eigene PocketBase-Datenbank
            (keine geteilte Multi-Tenant-Tabelle, kein <code className="font-mono">firma_id</code>).
          </p>

          <form onSubmit={handleSaveTenant}>
            <dl className="space-y-3 text-xs pt-3 border-t border-[#EDF0F5] dark:border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <dt className="text-[#6B7280] dark:text-slate-400">Administrator PocketBase</dt>
                <dd className="sm:text-right">
                  {editingTenant ? (
                    <input
                      type="text"
                      aria-label="Administrator PocketBase"
                      value={tenantDraft.adminPbHost}
                      onChange={(e) =>
                        setTenantDraft((p) => ({...p, adminPbHost: e.target.value}))
                      }
                      className={`${FIELD_INPUT} font-mono`}
                    />
                  ) : (
                    <span className="font-mono text-[#0A1F44] dark:text-white">
                      {settings.tenant.adminPbHost}
                    </span>
                  )}
                </dd>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <dt className="text-[#6B7280] dark:text-slate-400">Tenant URL-Muster</dt>
                <dd className="sm:text-right">
                  {editingTenant ? (
                    <input
                      type="text"
                      aria-label="Tenant URL-Muster"
                      value={tenantDraft.tenantUrlPattern}
                      onChange={(e) =>
                        setTenantDraft((p) => ({...p, tenantUrlPattern: e.target.value}))
                      }
                      className={`${FIELD_INPUT} font-mono`}
                    />
                  ) : (
                    <span className="font-mono text-[#0A1F44] dark:text-white">
                      {settings.tenant.tenantUrlPattern}
                    </span>
                  )}
                </dd>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <dt className="text-[#6B7280] dark:text-slate-400">Docker Container-Muster</dt>
                <dd className="sm:text-right">
                  {editingTenant ? (
                    <input
                      type="text"
                      aria-label="Docker Container-Muster"
                      value={tenantDraft.dockerContainerPattern}
                      onChange={(e) =>
                        setTenantDraft((p) => ({...p, dockerContainerPattern: e.target.value}))
                      }
                      className={`${FIELD_INPUT} font-mono`}
                    />
                  ) : (
                    <span className="font-mono text-[#0A1F44] dark:text-white">
                      {settings.tenant.dockerContainerPattern}
                    </span>
                  )}
                </dd>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <dt className="text-[#6B7280] dark:text-slate-400">Standard-Testphase</dt>
                <dd className="sm:text-right">
                  {editingTenant ? (
                    <select
                      aria-label="Standard-Testphase"
                      value={tenantDraft.defaultTrialPeriod}
                      onChange={(e) =>
                        setTenantDraft((p) => ({
                          ...p,
                          defaultTrialPeriod: e.target.value as TrialPeriod,
                        }))
                      }
                      className={FIELD_INPUT}
                    >
                      <option value="7 Tage">7 Tage</option>
                      <option value="14 Tage">14 Tage</option>
                      <option value="30 Tage">30 Tage</option>
                    </select>
                  ) : (
                    <span className="font-semibold text-[#0A1F44] dark:text-white">
                      {settings.tenant.defaultTrialPeriod}
                    </span>
                  )}
                </dd>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <dt className="text-[#6B7280] dark:text-slate-400">USt./MwSt.-Satz</dt>
                <dd className="sm:text-right">
                  {editingTenant ? (
                    <select
                      aria-label="USt./MwSt.-Satz"
                      value={tenantDraft.taxRate}
                      onChange={(e) =>
                        setTenantDraft((p) => ({...p, taxRate: e.target.value as TaxRate}))
                      }
                      className={FIELD_INPUT}
                    >
                      <option value="19% DE">19% DE</option>
                      <option value="0%">0%</option>
                      <option value="20% AT">20% AT</option>
                    </select>
                  ) : (
                    <span className="font-semibold text-[#0A1F44] dark:text-white">
                      {settings.tenant.taxRate}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </form>

          <InlineFeedback feedback={tenantFeedback} />
        </section>

        {/* ==================== 2. ADMINISTRATOR-KONTO ==================== */}
        <section className={`${CARD_CLASS} bg-[#FFFFFF] p-6 space-y-4`}>
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
              Administrator-Konto & Status
            </h2>
            {!editingAccount ? (
              <button
                type="button"
                onClick={() => {
                  setAccountDraft({...settings.account});
                  setAccountFeedback(null);
                  setEditingAccount(true);
                }}
                className={ORANGE_BTN}
              >
                Bearbeiten
              </button>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setAccountDraft({...settings.account});
                    setEditingAccount(false);
                    setAccountFeedback(null);
                  }}
                  className={OUTLINE_NAVY_BTN}
                >
                  Abbrechen
                </button>
                <button type="button" onClick={handleSaveAccount} className={ORANGE_BTN}>
                  Speichern
                </button>
              </div>
            )}
          </div>

          <form onSubmit={handleSaveAccount}>
            <dl className="space-y-3 text-xs pt-3 border-t border-[#EDF0F5] dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#6B7280] dark:text-slate-400">Angemeldet als</dt>
                <dd className="font-semibold text-[#0A1F44] dark:text-white">
                  {session.user.name}
                </dd>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <dt className="text-[#6B7280] dark:text-slate-400">E-Mail</dt>
                <dd className="sm:text-right">
                  {editingAccount ? (
                    <input
                      type="email"
                      aria-label="Administrator E-Mail"
                      value={accountDraft.email}
                      onChange={(e) => setAccountDraft((p) => ({...p, email: e.target.value}))}
                      className={`${FIELD_INPUT} font-mono`}
                    />
                  ) : (
                    <span className="font-mono text-[#0A1F44] dark:text-white">
                      {settings.account.email}
                    </span>
                  )}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#6B7280] dark:text-slate-400">Passwort</dt>
                <dd>
                  <button
                    type="button"
                    onClick={() => {
                      setOldPassword('');
                      setNewPassword('');
                      setRepeatPassword('');
                      setPwFeedback(null);
                      setPwModalOpen(true);
                    }}
                    className={OUTLINE_NAVY_BTN}
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Passwort ändern</span>
                  </button>
                </dd>
              </div>

              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#6B7280] dark:text-slate-400">Rolle</dt>
                <dd className="font-semibold text-[#6B7280] dark:text-slate-400">Admin</dd>
              </div>

              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#6B7280] dark:text-slate-400">System / Status</dt>
                <dd className="flex items-center gap-2.5">
                  <StatusToggle
                    ariaLabel="System Status Online oder Wartung"
                    checked={
                      editingAccount ? accountDraft.systemOnline : settings.account.systemOnline
                    }
                    disabled={!editingAccount}
                    onLabel="Online"
                    offLabel="Wartung"
                    activeColor="green"
                    offColor="navy"
                    onChange={(next) => setAccountDraft((p) => ({...p, systemOnline: next}))}
                  />
                  <a
                    href="https://status.bructa.de"
                    target="_blank"
                    rel="noopener noreferrer"
                    title="status.bructa.de"
                    className="inline-flex items-center gap-0.5 text-[#0A1F44] dark:text-slate-300 hover:underline"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </dd>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <dt className="text-[#6B7280] dark:text-slate-400">Sprache</dt>
                <dd className="sm:text-right">
                  {editingAccount ? (
                    <select
                      aria-label="Sprache"
                      value={accountDraft.language}
                      onChange={(e) =>
                        setAccountDraft((p) => ({
                          ...p,
                          language: e.target.value as PortalLanguage,
                        }))
                      }
                      className={FIELD_INPUT}
                    >
                      <option value="Deutsch">Deutsch</option>
                      <option value="Hrvatski">Hrvatski</option>
                      <option value="Türkçe">Türkçe</option>
                      <option value="Polski">Polski</option>
                    </select>
                  ) : (
                    <span className="font-semibold text-[#1F2937] dark:text-white">
                      {settings.account.language}
                    </span>
                  )}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#EDF0F5] dark:border-slate-800/80">
                <dt className="text-[#6B7280] dark:text-slate-400">E-Mail-Benachrichtigungen</dt>
                <dd>
                  <StatusToggle
                    ariaLabel="E-Mail-Benachrichtigungen"
                    checked={
                      editingAccount ? accountDraft.notifyEmail : settings.account.notifyEmail
                    }
                    disabled={!editingAccount}
                    onLabel="An"
                    offLabel="Aus"
                    activeColor="green"
                    onChange={(next) => setAccountDraft((p) => ({...p, notifyEmail: next}))}
                  />
                </dd>
              </div>

              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#6B7280] dark:text-slate-400">WhatsApp-Benachrichtigungen</dt>
                <dd>
                  <StatusToggle
                    ariaLabel="WhatsApp-Benachrichtigungen"
                    checked={
                      editingAccount
                        ? accountDraft.notifyWhatsapp
                        : settings.account.notifyWhatsapp
                    }
                    disabled={!editingAccount}
                    onLabel="An"
                    offLabel="Aus"
                    activeColor="green"
                    onChange={(next) => setAccountDraft((p) => ({...p, notifyWhatsapp: next}))}
                  />
                </dd>
              </div>
            </dl>
          </form>

          <InlineFeedback feedback={accountFeedback} />
        </section>

        {/* ==================== 3. FIRMA ==================== */}
        <section className={`${CARD_CLASS} bg-[#FFFFFF] p-6 space-y-4`}>
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">Firma</h2>
            {!editingCompany ? (
              <button
                type="button"
                onClick={() => {
                  setCompanyDraft({...settings.company});
                  setCompanyFeedback(null);
                  setEditingCompany(true);
                }}
                className={ORANGE_BTN}
              >
                Bearbeiten
              </button>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setCompanyDraft({...settings.company});
                    setEditingCompany(false);
                    setCompanyFeedback(null);
                  }}
                  className={OUTLINE_NAVY_BTN}
                >
                  Abbrechen
                </button>
                <button type="button" onClick={handleSaveCompany} className={ORANGE_BTN}>
                  Speichern
                </button>
              </div>
            )}
          </div>

          <form onSubmit={handleSaveCompany}>
            <dl className="space-y-3 text-xs pt-3 border-t border-[#EDF0F5] dark:border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <dt className="text-[#6B7280] dark:text-slate-400">Firmenname</dt>
                <dd className="sm:text-right">
                  {editingCompany ? (
                    <input
                      type="text"
                      aria-label="Firmenname"
                      value={companyDraft.name}
                      onChange={(e) => setCompanyDraft((p) => ({...p, name: e.target.value}))}
                      className={FIELD_INPUT}
                    />
                  ) : (
                    <span className="font-semibold text-[#1F2937] dark:text-white">
                      {settings.company.name || '–'}
                    </span>
                  )}
                </dd>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <dt className="text-[#6B7280] dark:text-slate-400">Logo</dt>
                <dd className="flex flex-wrap items-center gap-2 sm:justify-end">
                  {(editingCompany ? companyDraft.logoDataUrl : settings.company.logoDataUrl) && (
                    <img
                      src={editingCompany ? companyDraft.logoDataUrl : settings.company.logoDataUrl}
                      alt="Firmenlogo"
                      className="h-8 w-auto max-w-[96px] rounded border border-[#E5E9F0] dark:border-slate-700 object-contain bg-white p-0.5"
                    />
                  )}
                  {editingCompany ? (
                    <>
                      <input
                        ref={logoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleLogoFileChange}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => logoInputRef.current?.click()}
                        className={OUTLINE_NAVY_BTN}
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Logo hochladen</span>
                      </button>
                      {companyDraft.logoDataUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setCompanyDraft((p) => ({...p, logoDataUrl: '', logoName: ''}))
                          }
                          className={OUTLINE_NAVY_BTN}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Logo entfernen</span>
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="text-[#1F2937] dark:text-white">
                      {settings.company.logoName || 'Kein Logo hinterlegt'}
                    </span>
                  )}
                </dd>
              </div>

              {editingCompany && (
                <p className="text-[11px] text-[#6B7280] dark:text-slate-400 sm:text-right">
                  Nur PNG, JPG oder WebP · max. 2 MB · SVG blockiert
                </p>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <dt className="text-[#6B7280] dark:text-slate-400">Adresse</dt>
                <dd className="sm:text-right">
                  {editingCompany ? (
                    <input
                      type="text"
                      aria-label="Adresse"
                      value={companyDraft.address}
                      onChange={(e) => setCompanyDraft((p) => ({...p, address: e.target.value}))}
                      placeholder="Straße, PLZ Ort"
                      className={FIELD_INPUT}
                    />
                  ) : (
                    <span className="text-[#1F2937] dark:text-white">
                      {settings.company.address || '–'}
                    </span>
                  )}
                </dd>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <dt className="text-[#6B7280] dark:text-slate-400">Telefon</dt>
                <dd className="sm:text-right">
                  {editingCompany ? (
                    <input
                      type="tel"
                      aria-label="Telefon"
                      value={companyDraft.phone}
                      onChange={(e) => setCompanyDraft((p) => ({...p, phone: e.target.value}))}
                      placeholder="+49 ..."
                      className={`${FIELD_INPUT} font-mono`}
                    />
                  ) : (
                    <span className="font-mono text-[#1F2937] dark:text-white">
                      {settings.company.phone || '–'}
                    </span>
                  )}
                </dd>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <dt className="text-[#6B7280] dark:text-slate-400">E-Mail</dt>
                <dd className="sm:text-right">
                  {editingCompany ? (
                    <input
                      type="email"
                      aria-label="Firmen E-Mail"
                      value={companyDraft.email}
                      onChange={(e) => setCompanyDraft((p) => ({...p, email: e.target.value}))}
                      className={`${FIELD_INPUT} font-mono`}
                    />
                  ) : (
                    <span className="font-mono text-[#1F2937] dark:text-white">
                      {settings.company.email || '–'}
                    </span>
                  )}
                </dd>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <dt className="text-[#6B7280] dark:text-slate-400">USt-Id</dt>
                <dd className="sm:text-right">
                  {editingCompany ? (
                    <input
                      type="text"
                      aria-label="USt-Id"
                      value={companyDraft.ustId}
                      onChange={(e) => setCompanyDraft((p) => ({...p, ustId: e.target.value}))}
                      placeholder="DE123456789"
                      className={`${FIELD_INPUT} font-mono`}
                    />
                  ) : (
                    <span className="font-mono text-[#1F2937] dark:text-white">
                      {settings.company.ustId || '–'}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </form>

          <InlineFeedback feedback={companyFeedback} />
        </section>

        {/* ==================== 4. RECHNUNG ==================== */}
        <section className={`${CARD_CLASS} bg-[#FFFFFF] p-6 space-y-4`}>
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">Rechnung</h2>
            {!editingInvoice ? (
              <button
                type="button"
                onClick={() => {
                  setInvoiceDraft({...settings.invoice});
                  setInvoiceFeedback(null);
                  setEditingInvoice(true);
                }}
                className={ORANGE_BTN}
              >
                Bearbeiten
              </button>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setInvoiceDraft({...settings.invoice});
                    setEditingInvoice(false);
                    setInvoiceFeedback(null);
                  }}
                  className={OUTLINE_NAVY_BTN}
                >
                  Abbrechen
                </button>
                <button type="button" onClick={handleSaveInvoice} className={ORANGE_BTN}>
                  Speichern
                </button>
              </div>
            )}
          </div>

          <form onSubmit={handleSaveInvoice}>
            <dl className="space-y-3 text-xs pt-3 border-t border-[#EDF0F5] dark:border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <dt className="text-[#6B7280] dark:text-slate-400">Rechnungsvorlage</dt>
                <dd className="sm:text-right">
                  {editingInvoice ? (
                    <select
                      aria-label="Rechnungsvorlage"
                      value={invoiceDraft.template}
                      onChange={(e) =>
                        setInvoiceDraft((p) => ({
                          ...p,
                          template: e.target.value as InvoiceTemplate,
                        }))
                      }
                      className={FIELD_INPUT}
                    >
                      <option value="Standard">Standard</option>
                      <option value="Mit Logo">Mit Logo</option>
                      <option value="Minimal">Minimal</option>
                    </select>
                  ) : (
                    <span className="font-semibold text-[#1F2937] dark:text-white">
                      {settings.invoice.template}
                    </span>
                  )}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#6B7280] dark:text-slate-400">Logo auf Rechnung</dt>
                <dd>
                  <StatusToggle
                    ariaLabel="Logo auf Rechnung"
                    checked={editingInvoice ? invoiceDraft.showLogo : settings.invoice.showLogo}
                    disabled={!editingInvoice}
                    onLabel="An"
                    offLabel="Aus"
                    activeColor="green"
                    onChange={(next) => setInvoiceDraft((p) => ({...p, showLogo: next}))}
                  />
                </dd>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <dt className="text-[#6B7280] dark:text-slate-400">Fusszeile</dt>
                <dd className="sm:text-right">
                  {editingInvoice ? (
                    <input
                      type="text"
                      aria-label="Fusszeile"
                      value={invoiceDraft.footer}
                      onChange={(e) => setInvoiceDraft((p) => ({...p, footer: e.target.value}))}
                      className={FIELD_INPUT}
                    />
                  ) : (
                    <span className="text-[#1F2937] dark:text-white max-w-[230px] inline-block truncate align-bottom">
                      {settings.invoice.footer || '–'}
                    </span>
                  )}
                </dd>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <dt className="text-[#6B7280] dark:text-slate-400">Zahlungsziel</dt>
                <dd className="sm:text-right">
                  {editingInvoice ? (
                    <select
                      aria-label="Zahlungsziel"
                      value={invoiceDraft.paymentTerms}
                      onChange={(e) =>
                        setInvoiceDraft((p) => ({
                          ...p,
                          paymentTerms: e.target.value as PaymentTerms,
                        }))
                      }
                      className={FIELD_INPUT}
                    >
                      <option value="7 Tage">7 Tage</option>
                      <option value="14 Tage">14 Tage</option>
                      <option value="30 Tage">30 Tage</option>
                    </select>
                  ) : (
                    <span className="font-semibold text-[#1F2937] dark:text-white">
                      {settings.invoice.paymentTerms}
                    </span>
                  )}
                </dd>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setInvoicePreviewOpen(true)}
                  className={OUTLINE_NAVY_BTN}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Vorschau anzeigen</span>
                </button>
              </div>
            </dl>
          </form>

          <InlineFeedback feedback={invoiceFeedback} />
        </section>

        {/* ==================== 5. MITARBEITER ==================== */}
        <section className={`md:col-span-2 ${CARD_CLASS} bg-[#FFFFFF] p-6 space-y-4`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#0A1F44] dark:text-white" />
              <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
                Mitarbeiter
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setInviteName('');
                setInviteEmail('');
                setInviteRole('Mitarbeiter');
                setInviteFeedback(null);
                setInviteOpen(true);
              }}
              className={ORANGE_BTN}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Neuer Mitarbeiter einladen</span>
            </button>
          </div>

          {lastInviteLink && (
            <div className="rounded-lg border border-[#E5E9F0] dark:border-slate-700 bg-[#F8F9FA] dark:bg-[#111827] px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-[#1A7A4C] dark:text-emerald-400">
                  Einladung gesendet an {lastInviteLink.email}
                </p>
                <p className="font-mono text-[11px] text-[#6B7280] dark:text-slate-400 truncate">
                  {lastInviteLink.link}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(lastInviteLink.link).catch(() => {});
                    onNotify('Einladungslink kopiert.', 'success');
                  }}
                  className={OUTLINE_NAVY_BTN}
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Link kopieren</span>
                </button>
                <a
                  href={`mailto:${encodeURIComponent(lastInviteLink.email)}?subject=${encodeURIComponent('Einladung zum Portal')}&body=${encodeURIComponent(`Hallo,\n\nhier ist Ihr Einladungslink:\n${lastInviteLink.link}\n`)}`}
                  className={OUTLINE_NAVY_BTN}
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Per Mail</span>
                </a>
              </div>
            </div>
          )}

          <div className="overflow-x-auto border-t border-[#EDF0F5] dark:border-slate-800 pt-2">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="text-[#6B7280] dark:text-slate-400 border-b border-[#EDF0F5] dark:border-slate-800">
                  <th className="py-2 pr-4 font-medium">Name</th>
                  <th className="py-2 pr-4 font-medium">E-Mail</th>
                  <th className="py-2 pr-4 font-medium">Rolle</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 text-right font-medium">Aktion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF0F5] dark:divide-slate-800/80">
                {settings.employees.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-5 text-center text-[#6B7280] dark:text-slate-400"
                    >
                      Noch keine Mitarbeiter eingeladen. Mitarbeiter haben nur Zugriff auf ihre
                      eigenen Aufgaben (kein Admin, kein Kunde-Chef, kein Portal).
                    </td>
                  </tr>
                ) : (
                  settings.employees.map((emp) => {
                  const statusLabel = !emp.active
                    ? 'Deaktiviert'
                    : emp.status === 'invited'
                      ? 'Einladung gesendet'
                      : 'Aktiv';
                  return (
                    <tr key={emp.id}>
                      <td className="py-2.5 pr-4 font-semibold text-[#1F2937] dark:text-white whitespace-nowrap">
                        {emp.name}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-[#6B7280] dark:text-slate-300 whitespace-nowrap">
                        {emp.email}
                      </td>
                      <td className="py-2.5 pr-4 text-[#1F2937] dark:text-slate-200 whitespace-nowrap">
                        {emp.role}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            !emp.active
                              ? 'text-[#6B7280] dark:text-slate-400'
                              : emp.status === 'invited'
                                ? 'text-[#0A1F44] dark:text-slate-200'
                                : 'text-[#1A7A4C] dark:text-emerald-400'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEmployee(emp);
                              setEditEmpRole(emp.role);
                            }}
                            className={ORANGE_BTN}
                          >
                            Bearbeiten
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmToggleEmp(emp)}
                            className={OUTLINE_NAVY_BTN}
                          >
                            {emp.active ? 'Deaktivieren' : 'Aktivieren'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
                )}
              </tbody>
            </table>
          </div>

          <p className="text-[11px] text-[#6B7280] dark:text-slate-400">
            Deaktivierte Mitarbeiter können sich nicht mehr einloggen; alle zugeordneten Daten
            bleiben erhalten.
          </p>

          <InlineFeedback feedback={employeeFeedback} />
        </section>

        {/* ==================== 6. BACKUP ==================== */}
        <section className={`${CARD_CLASS} bg-[#FFFFFF] p-6 space-y-4`}>
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-[#0A1F44] dark:text-white" />
            <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">Backup</h2>
          </div>

          <dl className="space-y-3 text-xs pt-3 border-t border-[#EDF0F5] dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#6B7280] dark:text-slate-400">Letztes Backup</dt>
              <dd className="font-semibold text-[#1F2937] dark:text-white tabular-nums">
                {settings.lastBackupAt ? formatDateTime(settings.lastBackupAt) : 'Noch kein Backup'}
              </dd>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button type="button" onClick={handleCreateBackup} className={ORANGE_BTN}>
                Jetzt Backup erstellen
              </button>
              <button
                type="button"
                onClick={handleDownloadLatestBackup}
                className={OUTLINE_NAVY_BTN}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Backup herunterladen</span>
              </button>
            </div>
          </dl>

          <InlineFeedback feedback={backupFeedback} />

          <div className="pt-3 border-t border-[#EDF0F5] dark:border-slate-800 space-y-2">
            <p className="text-xs font-semibold text-[#0A1F44] dark:text-white">
              Letzte 5 Backups
            </p>
            {settings.backups.length === 0 ? (
              <p className="text-xs text-[#6B7280] dark:text-slate-400">
                Noch keine gespeicherten Backups vorhanden.
              </p>
            ) : (
              <ul className="space-y-2">
                {settings.backups.slice(0, 5).map((bkp) => (
                  <li
                    key={bkp.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[#F8F9FA] dark:bg-[#111827] border border-[#E5E9F0] dark:border-slate-800 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#1F2937] dark:text-white tabular-nums">
                        {formatDateTime(bkp.createdAt)}
                      </p>
                      <p className="text-[11px] font-mono text-[#6B7280] dark:text-slate-400 truncate">
                        {bkp.filename}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadJsonFile(bkp.filename, bkp.payload)}
                      className={OUTLINE_NAVY_BTN}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Herunterladen</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-[11px] text-[#6B7280] dark:text-slate-400">
              JSON-Export ohne Passwörter und ohne Sitzungstoken.
            </p>
          </div>
        </section>

        {/* ==================== 7. SICHERHEIT ==================== */}
        <section className={`${CARD_CLASS} bg-[#FFFFFF] p-6 space-y-4`}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#0A1F44] dark:text-white" />
              <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">Sicherheit</h2>
            </div>
            {!editingSecurity ? (
              <button
                type="button"
                onClick={() => {
                  setTwoFactorDraft(settings.twoFactorEnabled);
                  setSecurityFeedback(null);
                  setEditingSecurity(true);
                }}
                className={ORANGE_BTN}
              >
                Bearbeiten
              </button>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setTwoFactorDraft(settings.twoFactorEnabled);
                    setEditingSecurity(false);
                    setSecurityFeedback(null);
                  }}
                  className={OUTLINE_NAVY_BTN}
                >
                  Abbrechen
                </button>
                <button type="button" onClick={handleSaveSecurity} className={ORANGE_BTN}>
                  Speichern
                </button>
              </div>
            )}
          </div>

          <dl className="space-y-3 text-xs pt-3 border-t border-[#EDF0F5] dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#6B7280] dark:text-slate-400">2FA (Zwei-Faktor)</dt>
              <dd>
                <StatusToggle
                  ariaLabel="Zwei-Faktor-Authentifizierung"
                  checked={editingSecurity ? twoFactorDraft : settings.twoFactorEnabled}
                  disabled={!editingSecurity}
                  onLabel="An"
                  offLabel="Aus"
                  activeColor="green"
                  onChange={handleTwoFaToggleChange}
                />
              </dd>
            </div>

            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#6B7280] dark:text-slate-400">Passwort-Regel</dt>
              <dd className="font-semibold text-[#1F2937] dark:text-white">min. 8 Zeichen</dd>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setSessionsVisible((prev) => !prev)}
                className={OUTLINE_NAVY_BTN}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>Sitzungen anzeigen</span>
              </button>
              <button
                type="button"
                onClick={() => setLogoutAllOpen(true)}
                className={OUTLINE_NAVY_BTN}
              >
                Von allen Geräten abmelden
              </button>
            </div>
          </dl>

          {sessionsVisible && (
            <div className="pt-3 border-t border-[#EDF0F5] dark:border-slate-800 space-y-2">
              <p className="text-xs font-semibold text-[#0A1F44] dark:text-white">
                Aktive Sitzungen
              </p>
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg bg-[#F8F9FA] dark:bg-[#111827] border border-[#E5E9F0] dark:border-slate-800 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-semibold text-[#1F2937] dark:text-white truncate">
                      {s.device}
                    </p>
                    <p className="text-[11px] text-[#6B7280] dark:text-slate-400 truncate">
                      Browser: {s.browser} · Letzte Aktivität: {formatDateTime(s.lastActive)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSignOutSession(s.id)}
                    className={OUTLINE_NAVY_BTN}
                  >
                    Abmelden
                  </button>
                </div>
              ))}
            </div>
          )}

          <InlineFeedback feedback={securityFeedback} />
        </section>

        {/* ==================== 8. CUSTOMIZE - BRANDING PRO BETRIEB ==================== */}
        <section className={`md:col-span-2 ${CARD_CLASS} bg-[#FFFFFF] p-6 space-y-4`}>
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-[#0A1F44] dark:text-white" />
                <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
                  Customize – Branding pro Betrieb
                </h2>
              </div>
              <p className="text-xs text-[#6B7280] dark:text-slate-400">
                Ändert nur die Ansicht für diesen Betrieb/Tenant. Andere Betriebe bleiben auf
                BRUCTA-Standard.{' '}
                {brandingPbSynced
                  ? 'In PocketBase synchronisiert.'
                  : 'Lokal pro Tenant gespeichert (PocketBase-Sync bereit).'}
              </p>
            </div>
            {!editingBranding ? (
              <button
                type="button"
                onClick={() => {
                  setBrandingDraft({...branding});
                  setBrandingFeedback(null);
                  setEditingBranding(true);
                }}
                className={ORANGE_BTN}
              >
                Bearbeiten
              </button>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setBrandingDraft({...branding});
                    setEditingBranding(false);
                    setBrandingFeedback(null);
                  }}
                  className={OUTLINE_NAVY_BTN}
                >
                  Abbrechen
                </button>
                <button
                  type="button"
                  disabled={brandingBusy}
                  onClick={() => void handleSaveBranding()}
                  className={ORANGE_BTN}
                >
                  {brandingBusy ? 'Speichert...' : 'Speichern'}
                </button>
              </div>
            )}
          </div>

          <form onSubmit={handleSaveBranding}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-3 border-t border-[#EDF0F5] dark:border-slate-800 text-xs">
              {/* Left column: Logo, App-Name, Begrüssungstext, E-Mail-Signatur */}
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <label className="block text-[#6B7280] dark:text-slate-400">
                    Logo (Header, Rechnungen, App-Startbildschirm)
                  </label>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {activeBrandingPreview.logoDataUrl ? (
                      <img
                        src={activeBrandingPreview.logoDataUrl}
                        alt="Tenant Logo Vorschau"
                        className="h-10 w-auto max-w-[120px] rounded border border-[#E5E9F0] dark:border-slate-700 object-contain bg-white p-1"
                      />
                    ) : (
                      <span className="text-[#6B7280] dark:text-slate-400">
                        Kein eigenes Logo hinterlegt
                      </span>
                    )}
                    {editingBranding && (
                      <>
                        <input
                          ref={brandingLogoInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleBrandingLogoChange}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => brandingLogoInputRef.current?.click()}
                          className={OUTLINE_NAVY_BTN}
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Logo hochladen</span>
                        </button>
                        {brandingDraft.logoDataUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setBrandingDraft((p) => ({...p, logoDataUrl: '', logoName: ''}))
                            }
                            className={OUTLINE_NAVY_BTN}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Logo entfernen</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                  {editingBranding && (
                    <p className="text-[11px] text-[#6B7280] dark:text-slate-400">
                      Nur PNG, JPG oder WebP · max. 2 MB · SVG blockiert
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="brand-app-name"
                    className="block text-[#6B7280] dark:text-slate-400"
                  >
                    App-Name (Titel & E-Mails)
                  </label>
                  {editingBranding ? (
                    <input
                      id="brand-app-name"
                      type="text"
                      value={brandingDraft.appName}
                      onChange={(e) =>
                        setBrandingDraft((p) => ({...p, appName: e.target.value}))
                      }
                      className={CARD_INPUT}
                      placeholder="Hausmeister Pro"
                    />
                  ) : (
                    <p className="font-semibold text-[#1F2937] dark:text-white">
                      {branding.appName}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="brand-greeting"
                    className="block text-[#6B7280] dark:text-slate-400"
                  >
                    Begrüssungstext
                  </label>
                  {editingBranding ? (
                    <input
                      id="brand-greeting"
                      type="text"
                      value={brandingDraft.greetingText}
                      onChange={(e) =>
                        setBrandingDraft((p) => ({...p, greetingText: e.target.value}))
                      }
                      className={CARD_INPUT}
                      placeholder={adminGreeting}
                    />
                  ) : (
                    <p className="font-semibold text-[#1F2937] dark:text-white">
                      {branding.greetingText || '–'}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="brand-signature"
                    className="block text-[#6B7280] dark:text-slate-400"
                  >
                    E-Mail-Signatur (automatische E-Mails & Erinnerungen)
                  </label>
                  {editingBranding ? (
                    <textarea
                      id="brand-signature"
                      rows={3}
                      value={brandingDraft.emailSignature}
                      onChange={(e) =>
                        setBrandingDraft((p) => ({...p, emailSignature: e.target.value}))
                      }
                      className={CARD_INPUT}
                    />
                  ) : (
                    <p className="text-[#1F2937] dark:text-white whitespace-pre-line rounded-lg bg-[#F8F9FA] dark:bg-[#111827] border border-[#E5E9F0] dark:border-slate-800 px-3 py-2">
                      {branding.emailSignature || '–'}
                    </p>
                  )}
                </div>
              </div>

              {/* Right column: Colors & live mini-previews */}
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="brand-primary-hex"
                    className="block text-[#6B7280] dark:text-slate-400"
                  >
                    Primärfarbe (Standard {DEFAULT_PRIMARY_COLOR})
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="color"
                      aria-label="Primärfarbe Farbwähler"
                      disabled={!editingBranding}
                      value={normalizeHexColor(
                        activeBrandingPreview.primaryColor,
                        DEFAULT_PRIMARY_COLOR,
                      )}
                      onChange={(e) =>
                        setBrandingDraft((p) => ({
                          ...p,
                          primaryColor: e.target.value.toUpperCase(),
                        }))
                      }
                      className="h-8 w-10 rounded border border-[#D1D5DB] bg-white p-0.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                    <input
                      id="brand-primary-hex"
                      type="text"
                      disabled={!editingBranding}
                      value={activeBrandingPreview.primaryColor}
                      onChange={(e) =>
                        setBrandingDraft((p) => ({...p, primaryColor: e.target.value}))
                      }
                      className="w-28 rounded-lg border border-[#D1D5DB] dark:border-slate-700 bg-[#FFFFFF] dark:bg-[#111827] px-2.5 py-1.5 text-xs font-mono text-[#1F2937] dark:text-white disabled:opacity-70"
                    />
                    <span
                      className="inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
                      style={{
                        backgroundColor: normalizeHexColor(
                          activeBrandingPreview.primaryColor,
                          DEFAULT_PRIMARY_COLOR,
                        ),
                      }}
                    >
                      Button-Vorschau
                    </span>
                  </div>
                  {editingBranding && (
                    <button
                      type="button"
                      onClick={() =>
                        setBrandingDraft((p) => ({...p, primaryColor: DEFAULT_PRIMARY_COLOR}))
                      }
                      className="text-[11px] font-semibold text-[#0A1F44] dark:text-slate-300 hover:underline"
                    >
                      Zurücksetzen auf Standard {DEFAULT_PRIMARY_COLOR}
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="brand-secondary-hex"
                    className="block text-[#6B7280] dark:text-slate-400"
                  >
                    Sekundärfarbe / Header-Farbe (Standard {DEFAULT_SECONDARY_COLOR})
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="color"
                      aria-label="Sekundärfarbe Farbwähler"
                      disabled={!editingBranding}
                      value={normalizeHexColor(
                        activeBrandingPreview.secondaryColor,
                        DEFAULT_SECONDARY_COLOR,
                      )}
                      onChange={(e) =>
                        setBrandingDraft((p) => ({
                          ...p,
                          secondaryColor: e.target.value.toUpperCase(),
                        }))
                      }
                      className="h-8 w-10 rounded border border-[#D1D5DB] bg-white p-0.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                    <input
                      id="brand-secondary-hex"
                      type="text"
                      disabled={!editingBranding}
                      value={activeBrandingPreview.secondaryColor}
                      onChange={(e) =>
                        setBrandingDraft((p) => ({...p, secondaryColor: e.target.value}))
                      }
                      className="w-28 rounded-lg border border-[#D1D5DB] dark:border-slate-700 bg-[#FFFFFF] dark:bg-[#111827] px-2.5 py-1.5 text-xs font-mono text-[#1F2937] dark:text-white disabled:opacity-70"
                    />
                  </div>
                </div>

                {/* Live Mini Header & Greeting Preview */}
                <div className="rounded-lg border border-[#E5E9F0] dark:border-slate-700 overflow-hidden">
                  <div
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-white"
                    style={{
                      backgroundColor: normalizeHexColor(
                        activeBrandingPreview.secondaryColor,
                        DEFAULT_SECONDARY_COLOR,
                      ),
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {activeBrandingPreview.logoDataUrl && (
                        <img
                          src={activeBrandingPreview.logoDataUrl}
                          alt=""
                          className="h-5 w-auto max-w-[60px] rounded bg-white p-0.5 object-contain"
                        />
                      )}
                      <span className="text-xs font-semibold truncate">
                        {activeBrandingPreview.appName || DEFAULT_APP_NAME}
                      </span>
                    </div>
                    <span className="text-[10px] opacity-80">Header-Vorschau</span>
                  </div>
                  <div className="px-3.5 py-3 bg-[#F8F9FA] dark:bg-[#111827] flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1F2937] dark:text-white truncate">
                      {activeBrandingPreview.greetingText || adminGreeting}
                    </span>
                    <span
                      className="rounded px-2 py-1 text-[11px] font-semibold text-white shrink-0"
                      style={{
                        backgroundColor: normalizeHexColor(
                          activeBrandingPreview.primaryColor,
                          DEFAULT_PRIMARY_COLOR,
                        ),
                      }}
                    >
                      Aktion
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-4 mt-4 border-t border-[#EDF0F5] dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBrandingPreviewOpen(true)}
                  className={OUTLINE_NAVY_BTN}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Vorschau</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBrandingResetOpen(true)}
                  className={OUTLINE_NAVY_BTN}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Auf Standard zurücksetzen</span>
                </button>
              </div>
              {editingBranding && (
                <button type="submit" disabled={brandingBusy} className={ORANGE_BTN}>
                  {brandingBusy ? 'Speichert...' : 'Speichern'}
                </button>
              )}
            </div>
          </form>

          <InlineFeedback feedback={brandingFeedback} />
        </section>
      </div>

      {/* ==================== MODAL: PASSWORT ÄNDERN ==================== */}
      <Modal
        open={pwModalOpen}
        onClose={() => setPwModalOpen(false)}
        title="Passwort ändern"
        subtitle="Aktualisieren Sie Ihr Administrator-Passwort (mindestens 8 Zeichen)."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleChangePassword} className="space-y-4">
          <div>
            <label htmlFor="set-old-pw" className={MODAL_LABEL}>
              Altes Passwort
            </label>
            <input
              id="set-old-pw"
              type="password"
              autoComplete="current-password"
              required
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              className={CARD_INPUT}
            />
          </div>
          <div>
            <label htmlFor="set-new-pw" className={MODAL_LABEL}>
              Neues Passwort
            </label>
            <input
              id="set-new-pw"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className={CARD_INPUT}
            />
          </div>
          <div>
            <label htmlFor="set-rep-pw" className={MODAL_LABEL}>
              Neues Passwort wiederholen
            </label>
            <input
              id="set-rep-pw"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={repeatPassword}
              onChange={(e) => setRepeatPassword(e.target.value)}
              className={CARD_INPUT}
            />
          </div>

          <p className="text-[11px] text-[#6B7280] dark:text-slate-400">
            Regel: Mindestens 8 Zeichen. Passwörter werden niemals lokal gespeichert.
          </p>

          <InlineFeedback feedback={pwFeedback} />

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPwModalOpen(false)}
              className={OUTLINE_NAVY_BTN}
            >
              Abbrechen
            </button>
            <button type="submit" disabled={pwBusy} className={ORANGE_BTN}>
              {pwBusy ? 'Speichert...' : 'Speichern'}
            </button>
          </div>
        </form>
      </Modal>

      {/* ==================== MODAL: RECHNUNGSVORSCHAU ==================== */}
      <Modal
        open={invoicePreviewOpen}
        onClose={() => setInvoicePreviewOpen(false)}
        title="Rechnungsvorschau"
        subtitle={`Vorlage: ${editingInvoice ? invoiceDraft.template : settings.invoice.template} · Zahlungsziel: ${editingInvoice ? invoiceDraft.paymentTerms : settings.invoice.paymentTerms}`}
        maxWidthClass="max-w-lg"
      >
        <div className="rounded-lg border border-[#E5E9F0] dark:border-slate-700 bg-white dark:bg-[#111827] p-5 space-y-4 text-xs text-[#1F2937] dark:text-slate-100">
          <div className="flex items-start justify-between gap-4 border-b border-[#EDF0F5] dark:border-slate-800 pb-4">
            <div className="space-y-1">
              {activeInvoiceLogo && (
                <img
                  src={activeInvoiceLogo}
                  alt="Rechnungslogo"
                  className="h-9 w-auto max-w-[120px] object-contain mb-2"
                />
              )}
              <p className="text-sm font-semibold text-[#0A1F44] dark:text-white">
                {settings.company.name || 'BRUCTA GmbH'}
              </p>
              <p className="text-[#6B7280] dark:text-slate-400">
                {settings.company.address || 'Musterstraße 12, 10115 Berlin'}
              </p>
              {settings.company.ustId && (
                <p className="text-[#6B7280] dark:text-slate-400 font-mono">
                  USt-Id: {settings.company.ustId}
                </p>
              )}
            </div>
            <div className="text-right space-y-0.5">
              <div className="inline-flex items-center gap-1 text-[#0A1F44] dark:text-white font-semibold text-sm">
                <FileText className="w-4 h-4" />
                <span>RECHNUNG</span>
              </div>
              <p className="font-mono text-[#6B7280] dark:text-slate-400">RE-2026-0042</p>
              <p className="text-[#6B7280] dark:text-slate-400">
                Zahlungsziel: {editingInvoice ? invoiceDraft.paymentTerms : settings.invoice.paymentTerms}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <span>Beispielposition: Monatspauschale Wartung</span>
              <span className="font-mono">100,00 €</span>
            </div>
            <div className="flex justify-between text-[#6B7280] dark:text-slate-400">
              <span>MwSt. ({taxRateLabel})</span>
              <span className="font-mono">
                {taxRateLabel === '0%' ? '0,00 €' : taxRateLabel === '20% AT' ? '20,00 €' : '19,00 €'}
              </span>
            </div>
            <div className="flex justify-between font-semibold text-[#0A1F44] dark:text-white border-t border-[#EDF0F5] dark:border-slate-800 pt-2">
              <span>Gesamtbetrag</span>
              <span className="font-mono">
                {taxRateLabel === '0%'
                  ? '100,00 €'
                  : taxRateLabel === '20% AT'
                    ? '120,00 €'
                    : '119,00 €'}
              </span>
            </div>
          </div>

          <div className="pt-3 border-t border-[#EDF0F5] dark:border-slate-800 text-[11px] text-[#6B7280] dark:text-slate-400">
            {(editingInvoice ? invoiceDraft.footer : settings.invoice.footer) ||
              'Vielen Dank für Ihren Auftrag.'}
          </div>
        </div>
        <div className="flex justify-end pt-3">
          <button
            type="button"
            onClick={() => setInvoicePreviewOpen(false)}
            className={OUTLINE_NAVY_BTN}
          >
            Schließen
          </button>
        </div>
      </Modal>

      {/* ==================== MODAL: MITARBEITER EINLADEN ==================== */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Neuer Mitarbeiter einladen"
        subtitle="Sendet eine Einladung mit persönlichem Zugangslink."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleInviteEmployee} className="space-y-4">
          <div>
            <label htmlFor="emp-name" className={MODAL_LABEL}>
              Name
            </label>
            <input
              id="emp-name"
              type="text"
              required
              maxLength={120}
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="Vor- und Nachname"
              className={CARD_INPUT}
            />
          </div>
          <div>
            <label htmlFor="emp-email" className={MODAL_LABEL}>
              E-Mail
            </label>
            <input
              id="emp-email"
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="name@bructa.de"
              className={CARD_INPUT}
            />
          </div>
          <div>
            <label htmlFor="emp-role" className={MODAL_LABEL}>
              Rolle
            </label>
            <select
              id="emp-role"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as EmployeeRole)}
              className={CARD_INPUT}
            >
              <option value="Mitarbeiter">Mitarbeiter</option>
            </select>
            <p className="text-[11px] text-[#6B7280] dark:text-slate-400 mt-1">
              Mitarbeiter bei einem Kunden – kein Admin, kein Kunde-Chef, kein Portal-Zugriff.
            </p>
          </div>

          <InlineFeedback feedback={inviteFeedback} />

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              className={OUTLINE_NAVY_BTN}
            >
              Abbrechen
            </button>
            <button type="submit" className={ORANGE_BTN}>
              Einladung senden
            </button>
          </div>
        </form>
      </Modal>

      {/* ==================== MODAL: MITARBEITER BEARBEITEN ==================== */}
      <Modal
        open={Boolean(editingEmployee)}
        onClose={() => setEditingEmployee(null)}
        title="Mitarbeiter bearbeiten"
        subtitle={editingEmployee ? `${editingEmployee.name} (${editingEmployee.email})` : ''}
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleSaveEmployeeRole} className="space-y-4">
          <div>
            <label htmlFor="edit-emp-role" className={MODAL_LABEL}>
              Rolle
            </label>
            <select
              id="edit-emp-role"
              value={editEmpRole}
              onChange={(e) => setEditEmpRole(e.target.value as EmployeeRole)}
              className={CARD_INPUT}
            >
              <option value="Mitarbeiter">Mitarbeiter</option>
            </select>
            <p className="text-[11px] text-[#6B7280] dark:text-slate-400 mt-1">
              Mitarbeiter sehen nur ihre eigenen Aufgaben, Timer und Fotos.
            </p>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingEmployee(null)}
              className={OUTLINE_NAVY_BTN}
            >
              Abbrechen
            </button>
            <button type="submit" className={ORANGE_BTN}>
              Speichern
            </button>
          </div>
        </form>
      </Modal>

      {/* ==================== MODAL: MITARBEITER DEAKTIVIEREN / AKTIVIEREN ==================== */}
      <Modal
        open={Boolean(confirmToggleEmp)}
        onClose={() => setConfirmToggleEmp(null)}
        title={confirmToggleEmp?.active ? 'Wirklich deaktivieren?' : 'Wirklich aktivieren?'}
        subtitle={
          confirmToggleEmp?.active
            ? `${confirmToggleEmp.name} kann sich nicht mehr einloggen. Daten bleiben erhalten.`
            : `${confirmToggleEmp?.name ?? ''} erhält wieder Zugriff.`
        }
        maxWidthClass="max-w-sm"
      >
        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setConfirmToggleEmp(null)}
            className={OUTLINE_NAVY_BTN}
          >
            Nein
          </button>
          <button type="button" onClick={handleConfirmEmployeeToggle} className={ORANGE_BTN}>
            Ja
          </button>
        </div>
      </Modal>

      {/* ==================== MODAL: 2FA EINRICHTUNG (QR-CODE) ==================== */}
      <Modal
        open={twoFaQrOpen}
        onClose={() => setTwoFaQrOpen(false)}
        title="2FA aktivieren"
        subtitle="Scannen Sie den QR-Code mit Ihrer Authenticator-App und geben Sie den 6-stelligen Code ein."
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleConfirmTwoFaCode} className="space-y-4">
          <div className="flex flex-col items-center gap-2 py-2">
            {twoFaQrDataUrl ? (
              <img
                src={twoFaQrDataUrl}
                alt="2FA QR-Code"
                className="w-44 h-44 rounded-lg border border-[#E5E9F0] p-2 bg-white"
              />
            ) : (
              <div className="w-44 h-44 rounded-lg border border-[#E5E9F0] flex items-center justify-center text-xs text-[#6B7280] bg-[#F8F9FA]">
                QR-Code wird erstellt...
              </div>
            )}
            <p className="text-[11px] text-[#6B7280] dark:text-slate-400 font-mono select-all">
              Schlüssel: {twoFaSecret}
            </p>
          </div>
          <div>
            <label htmlFor="twofa-code" className={MODAL_LABEL}>
              6-stelliger Bestätigungscode
            </label>
            <input
              id="twofa-code"
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              value={twoFaCode}
              onChange={(e) => setTwoFaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="123456"
              className={`${CARD_INPUT} font-mono tracking-widest text-center text-sm`}
            />
          </div>
          <InlineFeedback feedback={twoFaFeedback} />
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTwoFaQrOpen(false)}
              className={OUTLINE_NAVY_BTN}
            >
              Abbrechen
            </button>
            <button type="submit" className={ORANGE_BTN}>
              Bestätigen
            </button>
          </div>
        </form>
      </Modal>

      {/* ==================== MODAL: ALLE GERÄTE ABMELDEN ==================== */}
      <Modal
        open={logoutAllOpen}
        onClose={() => setLogoutAllOpen(false)}
        title="Wirklich abmelden?"
        subtitle="Sie werden von allen aktiven Geräten abgemeldet."
        maxWidthClass="max-w-sm"
      >
        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setLogoutAllOpen(false)}
            className={OUTLINE_NAVY_BTN}
          >
            Nein
          </button>
          <button
            type="button"
            onClick={() => {
              setLogoutAllOpen(false);
              setSessions([]);
              onLogout();
            }}
            className="inline-flex items-center justify-center rounded-lg bg-[#0A1F44] hover:bg-[#132C5E] text-white text-xs font-semibold px-4 py-1.5 transition-colors"
          >
            Ja
          </button>
        </div>
      </Modal>

      {/* ==================== MODAL: CUSTOMIZE VORSCHAU ==================== */}
      <Modal
        open={brandingPreviewOpen}
        onClose={() => setBrandingPreviewOpen(false)}
        title="Live-Vorschau (ohne Speichern)"
        subtitle="So sieht das Portal für diesen Betrieb mit dem neuen Branding aus."
        maxWidthClass="max-w-2xl"
      >
        <div className="rounded-lg border border-[#E5E9F0] dark:border-slate-700 overflow-hidden bg-[#F8F9FA]">
          <div
            className="px-5 py-3.5 flex items-center justify-between text-white"
            style={{
              backgroundColor: normalizeHexColor(
                activeBrandingPreview.secondaryColor,
                DEFAULT_SECONDARY_COLOR,
              ),
            }}
          >
            <div className="flex items-center gap-2.5">
              {activeBrandingPreview.logoDataUrl && (
                <img
                  src={activeBrandingPreview.logoDataUrl}
                  alt=""
                  className="h-7 w-auto max-w-[90px] rounded bg-white p-0.5 object-contain"
                />
              )}
              <span className="text-sm font-semibold">
                {activeBrandingPreview.appName || DEFAULT_APP_NAME}
              </span>
            </div>
            <span
              className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
              style={{
                backgroundColor: normalizeHexColor(
                  activeBrandingPreview.primaryColor,
                  DEFAULT_PRIMARY_COLOR,
                ),
              }}
            >
              + Neuer Auftrag
            </span>
          </div>
          <div className="p-5 space-y-4">
            <div>
              <h3 className="text-lg font-semibold text-[#0A1F44]">
                {activeBrandingPreview.greetingText || adminGreeting}
              </h3>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Startbildschirm-Vorschau für {activeBrandingPreview.appName || DEFAULT_APP_NAME}
              </p>
            </div>
            <div className="rounded-lg bg-white border border-[#E5E9F0] p-4 space-y-2 text-xs">
              <p className="font-semibold text-[#0A1F44]">Beispiel E-Mail-Signatur</p>
              <p className="text-[#1F2937] whitespace-pre-line">
                {activeBrandingPreview.emailSignature || DEFAULT_EMAIL_SIGNATURE}
              </p>
            </div>
          </div>
        </div>
        <div className="flex justify-end pt-3">
          <button
            type="button"
            onClick={() => setBrandingPreviewOpen(false)}
            className={OUTLINE_NAVY_BTN}
          >
            Schließen
          </button>
        </div>
      </Modal>

      {/* ==================== MODAL: CUSTOMIZE RESET BESTÄTIGUNG ==================== */}
      <Modal
        open={brandingResetOpen}
        onClose={() => setBrandingResetOpen(false)}
        title="Wirklich zurücksetzen?"
        subtitle="Logo, Farben, App-Name, Begrüssungstext und Signatur werden auf BRUCTA-Standard zurückgesetzt."
        maxWidthClass="max-w-sm"
      >
        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setBrandingResetOpen(false)}
            className={OUTLINE_NAVY_BTN}
          >
            Nein
          </button>
          <button
            type="button"
            onClick={() => void handleResetAllBranding()}
            className={ORANGE_BTN}
          >
            Ja
          </button>
        </div>
      </Modal>
    </div>
  );
}
