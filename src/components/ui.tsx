import {useEffect, useRef, useState, type ReactNode} from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Crown,
  Download,
  ExternalLink,
  Headphones,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  X,
} from 'lucide-react';
import {
  PLAN_CATALOG,
  type AccountStatus,
  type CustomerStatus,
  type InvoiceStatus,
  type OrderStatus,
  type PaymentStatus,
  type PlanName,
  type ThemeMode,
  type ToastMessage,
} from '../types/portal';
import {
  getAvatarColor,
  getInitials,
  getProtectedFileUrl,
  normalizePlan,
} from '../lib/pocketbase';
import {BrandMark} from './BrandMark';

export function ThemeToggle({
  theme,
  onToggle,
  compact = false,
}: {
  theme: ThemeMode;
  onToggle: (next: ThemeMode) => void;
  compact?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="Darstellung wechseln"
      className="inline-flex items-center p-0.5 rounded-lg bg-[#F1F5F9] dark:bg-[#162033] border border-[#E2E8F0] dark:border-slate-700/70 shrink-0"
    >
      <button
        type="button"
        onClick={() => onToggle('light')}
        aria-pressed={theme === 'light'}
        title="Heller Modus"
        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
          theme === 'light'
            ? 'bg-white text-[#0A1F44] shadow-xs'
            : 'text-[#64748B] dark:text-slate-400 hover:text-[#0A1F44] dark:hover:text-white'
        }`}
      >
        <Sun className="w-3.5 h-3.5" />
        {!compact && <span className="hidden sm:inline">Hell</span>}
      </button>
      <button
        type="button"
        onClick={() => onToggle('dark')}
        aria-pressed={theme === 'dark'}
        title="Dunkler Modus"
        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
          theme === 'dark'
            ? 'bg-[#0B1220] text-white shadow-xs'
            : 'text-[#64748B] dark:text-slate-400 hover:text-[#0A1F44] dark:hover:text-white'
        }`}
      >
        <Moon className="w-3.5 h-3.5" />
        {!compact && <span className="hidden sm:inline">Dunkel</span>}
      </button>
    </div>
  );
}

export function InitialsAvatar({
  name,
  seed,
  colorClass,
  size = 'md',
}: {
  name?: string | null;
  seed?: string | null;
  colorClass?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dims =
    size === 'sm' ? 'w-8 h-8 text-xs' : size === 'lg' ? 'w-10 h-10 text-sm' : 'w-9 h-9 text-xs';
  const bg = colorClass || getAvatarColor(seed || name);
  return (
    <span
      aria-hidden="true"
      className={`${dims} ${bg} rounded-full text-white font-bold inline-flex items-center justify-center shrink-0 select-none tracking-tight`}
    >
      {getInitials(name)}
    </span>
  );
}

export function TariffBadge({plan, price}: {plan?: string; price?: number}) {
  const resolvedPlan: PlanName = normalizePlan(plan);
  const resolvedPrice =
    typeof price === 'number' && price > 0 ? price : PLAN_CATALOG[resolvedPlan].price;

  if (resolvedPlan === 'COMPLETE') {
    return (
      <span className="inline-flex flex-col items-center justify-center rounded-md bg-[#0B1220] dark:bg-[#16233B] border border-[#0B1220] dark:border-slate-600/60 px-3 py-1 min-w-[108px] leading-tight whitespace-nowrap">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wide text-white uppercase">
          <Crown className="w-2.5 h-2.5 text-[#FF8A33] fill-[#FF6B00]" />
          COMPLETE
        </span>
        <span className="text-[10px] font-medium text-slate-200 tabular-nums mt-0.5">
          {resolvedPrice} € / Monat
        </span>
      </span>
    );
  }

  if (resolvedPlan === 'TEAM') {
    return (
      <span className="inline-flex flex-col items-center justify-center rounded-md bg-[#FF6B00] border border-[#FF6B00] px-3 py-1 min-w-[108px] leading-tight whitespace-nowrap">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wide text-white uppercase">
          <Crown className="w-2.5 h-2.5 text-white fill-white" />
          TEAM
        </span>
        <span className="text-[10px] font-medium text-orange-100 tabular-nums mt-0.5">
          {resolvedPrice} € / Monat
        </span>
      </span>
    );
  }

  return (
    <span className="inline-flex flex-col items-center justify-center rounded-md bg-[#E8EEF6] dark:bg-slate-800 border border-[#DCE4F0] dark:border-slate-700 px-3 py-1 min-w-[108px] leading-tight whitespace-nowrap">
      <span className="text-[10px] font-bold tracking-wide text-[#1E3A5F] dark:text-slate-100 uppercase">
        STANDALONE
      </span>
      <span className="text-[10px] font-medium text-[#475569] dark:text-slate-300 tabular-nums mt-0.5">
        {resolvedPrice} € / Monat
      </span>
    </span>
  );
}

export function CustomerStatusLabel({
  customerStatus,
  accountStatus,
}: {
  customerStatus?: CustomerStatus;
  accountStatus?: AccountStatus;
}) {
  const status: CustomerStatus =
    customerStatus || (accountStatus === 'paused' ? 'Gekündigt' : 'Aktiv');

  if (status === 'Testphase') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-[#FFEAD7] dark:bg-[#FF6B00]/15 text-[#C2410C] dark:text-[#FF8A33] px-2.5 py-1 text-xs font-medium whitespace-nowrap">
        <Clock className="w-3.5 h-3.5" />
        Testphase
      </span>
    );
  }
  if (status === 'Überfällig') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-[#FEE2E2] dark:bg-rose-500/15 text-[#B91C1C] dark:text-rose-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5" />
        Überfällig
      </span>
    );
  }
  if (status === 'Gekündigt') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-[#EEF2F6] dark:bg-slate-800 text-[#475569] dark:text-slate-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-[#94A3B8]" aria-hidden="true" />
        Gekündigt
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-[#DCFCE7] dark:bg-emerald-500/15 text-[#15803D] dark:text-emerald-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap">
      <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] dark:bg-emerald-400" aria-hidden="true" />
      Aktiv
    </span>
  );
}

export function PaymentStatusLabel({status}: {status?: PaymentStatus}) {
  if (status === 'Fehlgeschlagen') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-[#FEE2E2] dark:bg-rose-500/15 text-[#B91C1C] dark:text-rose-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5" />
        Fehlgeschlagen
      </span>
    );
  }
  if (status === 'Offen') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-[#FEF3C7] dark:bg-amber-500/15 text-[#B45309] dark:text-amber-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap">
        <Clock className="w-3.5 h-3.5" />
        Offen
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-[#DCFCE7] dark:bg-emerald-500/15 text-[#15803D] dark:text-emerald-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap">
      <Check className="w-3.5 h-3.5" />
      Bezahlt
    </span>
  );
}

export function AccountStatusLabel({status}: {status?: AccountStatus}) {
  if (status === 'paused') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-[#EEF2F6] dark:bg-slate-800 text-[#475569] dark:text-slate-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-[#94A3B8]" aria-hidden="true" />
        Inaktiv
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-[#DCFCE7] dark:bg-emerald-500/15 text-[#15803D] dark:text-emerald-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap">
      <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] dark:bg-emerald-400" aria-hidden="true" />
      Aktiv
    </span>
  );
}

export function InvoiceStatusLabel({
  status,
  openCount,
}: {
  status: InvoiceStatus;
  openCount?: number;
}) {
  switch (status) {
    case 'paid':
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-[#DCFCE7] dark:bg-emerald-500/15 text-[#15803D] dark:text-emerald-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap">
          <Check className="w-3.5 h-3.5" />
          Bezahlt
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-[#FEE2E2] dark:bg-rose-500/15 text-[#B91C1C] dark:text-rose-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap">
          <AlertCircle className="w-3.5 h-3.5" />
          Fehlgeschlagen
        </span>
      );
    case 'overdue':
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-[#FEE2E2] dark:bg-rose-500/15 text-[#B91C1C] dark:text-rose-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap">
          <AlertCircle className="w-3.5 h-3.5" />
          Überfällig
        </span>
      );
    case 'open':
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-[#FEF3C7] dark:bg-amber-500/15 text-[#B45309] dark:text-amber-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap">
          <Clock className="w-3.5 h-3.5" />
          {openCount && openCount > 1 ? `${openCount} Offen` : 'Offen'}
        </span>
      );
  }
}

export function OrderStatusLabel({status}: {status: OrderStatus}) {
  switch (status) {
    case 'completed':
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-[#DCFCE7] dark:bg-emerald-500/15 text-[#15803D] dark:text-emerald-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap">
          <Check className="w-3.5 h-3.5" />
          Abgeschlossen
        </span>
      );
    case 'in_progress':
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-[#FEF3C7] dark:bg-amber-500/15 text-[#B45309] dark:text-amber-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap">
          <Clock className="w-3.5 h-3.5" />
          In Bearbeitung
        </span>
      );
    case 'overdue':
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-[#FEE2E2] dark:bg-rose-500/15 text-[#B91C1C] dark:text-rose-300 px-2.5 py-1 text-xs font-medium whitespace-nowrap">
          <AlertCircle className="w-3.5 h-3.5" />
          Überfällig
        </span>
      );
    case 'planned':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md bg-[#DBEAFE] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] px-2.5 py-1 text-xs font-medium whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB] dark:bg-[#60A5FA]" aria-hidden="true" />
          Geplant
        </span>
      );
  }
}

export type KpiTone = 'navy' | 'blue' | 'blueSoft' | 'orange' | 'orangeSoft' | 'emerald' | 'danger';

const KPI_ICON_TONES: Record<KpiTone, string> = {
  navy: 'bg-[#0B1220] dark:bg-[#1E293B] text-white',
  blue: 'bg-[#2563EB] text-white',
  blueSoft: 'bg-[#FFEAD7] dark:bg-[#FF6B00]/15 text-[#FF6B00] dark:text-[#FF8A33]',
  orange: 'bg-[#FF6B00] text-white',
  orangeSoft: 'bg-[#FFEAD7] dark:bg-[#FF6B00]/15 text-[#EA580C] dark:text-[#FF8A33]',
  emerald: 'bg-[#DCFCE7] dark:bg-emerald-500/15 text-[#15803D] dark:text-emerald-300',
  danger: 'bg-[#FEE2E2] dark:bg-rose-500/15 text-[#DC2626] dark:text-rose-300',
};

interface KpiCardProps {
  label: string;
  value: string | number;
  icon: ReactNode;
  tone: KpiTone;
  delta?: string;
  deltaTone?: 'positive' | 'warning' | 'danger' | 'neutral';
  subtext?: ReactNode;
}

export function KpiCard({
  label,
  value,
  icon,
  tone,
  delta,
  deltaTone = 'neutral',
  subtext,
}: KpiCardProps) {
  const deltaClass =
    deltaTone === 'positive'
      ? 'text-[#16A34A] dark:text-emerald-400'
      : deltaTone === 'warning'
        ? 'text-[#EA580C] dark:text-[#FF8A33]'
        : deltaTone === 'danger'
          ? 'text-[#DC2626] dark:text-rose-400'
          : 'text-[#64748B] dark:text-slate-400';

  return (
    <div className="rounded-xl bg-white dark:bg-[#0B1220] border border-[#E5E9F0] dark:border-slate-800/90 p-5 shadow-[0_1px_2px_rgba(10,31,68,0.04)] flex items-start gap-4 min-w-0">
      <div
        className={`w-12 h-12 rounded-[14px] flex items-center justify-center shrink-0 ${KPI_ICON_TONES[tone]}`}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-[#64748B] dark:text-slate-400 truncate">{label}</p>
        <div className="mt-1 flex items-baseline gap-2 flex-wrap">
          <p className="text-[24px] leading-tight font-semibold text-[#0A1F44] dark:text-white tabular-nums tracking-tight truncate">
            {value}
          </p>
          {delta && (
            <span className={`text-xs font-semibold tabular-nums whitespace-nowrap ${deltaClass}`}>
              {delta}
            </span>
          )}
        </div>
        {subtext && (
          <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400 truncate">{subtext}</p>
        )}
      </div>
    </div>
  );
}

export function ProgressBar({value, className = 'w-28'}: {value: number; className?: string}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? Math.round(value) : 0));
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <div className="h-2 flex-1 rounded-full bg-[#E8EEF5] dark:bg-slate-800 overflow-hidden">
        <div
          className={`h-full rounded-full transition-transform duration-200 origin-left ${
            clamped === 100
              ? 'bg-[#16A34A] dark:bg-emerald-400'
              : 'bg-gradient-to-r from-[#FF6B00] to-[#FF8A33]'
          }`}
          style={{transform: `scaleX(${clamped / 100})`}}
        />
      </div>
      <span className="text-xs font-medium text-[#334155] dark:text-slate-300 tabular-nums w-9 text-right shrink-0">
        {clamped}%
      </span>
    </div>
  );
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-lg',
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040B16]/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-[#0B1220] border border-[#E5E9F0] dark:border-slate-700/70 shadow-2xl`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#E5E9F0] dark:border-slate-800 shrink-0">
          <div className="min-w-0">
            <h2
              id="modal-title"
              className="text-lg font-semibold text-[#0A1F44] dark:text-white tracking-tight truncate"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Dialog schließen"
            className="p-2 rounded-lg text-[#64748B] dark:text-slate-400 hover:text-[#0A1F44] dark:hover:text-white hover:bg-[#F1F5F9] dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({title, description, action}: EmptyStateProps) {
  return (
    <div className="py-12 px-6 text-center">
      <p className="text-sm font-semibold text-[#0A1F44] dark:text-slate-100">{title}</p>
      <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1.5 max-w-sm mx-auto leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function SkeletonRows({rows = 4}: {rows?: number}) {
  return (
    <div className="divide-y divide-[#EDF0F5] dark:divide-slate-800/70">
      {Array.from({length: rows}).map((_, idx) => (
        <div key={idx} className="py-4 px-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-xs">
            <div className="w-9 h-9 rounded-full bg-[#E8EEF5] dark:bg-slate-800 animate-pulse shrink-0" />
            <div className="space-y-2 flex-1">
              <div className="h-3.5 w-3/4 rounded bg-[#E8EEF5] dark:bg-slate-800 animate-pulse" />
              <div className="h-2.5 w-1/2 rounded bg-[#F1F5F9] dark:bg-slate-800/60 animate-pulse" />
            </div>
          </div>
          <div className="h-3 w-24 rounded bg-[#E8EEF5] dark:bg-slate-800 animate-pulse hidden sm:block" />
          <div className="h-6 w-20 rounded-md bg-[#E8EEF5] dark:bg-slate-800 animate-pulse" />
        </div>
      ))}
    </div>
  );
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2.5rem)]"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const toneClasses =
          toast.tone === 'error'
            ? 'bg-[#FEF2F2] dark:bg-[#2A1219] border-[#FECACA] dark:border-rose-500/40 text-[#991B1B] dark:text-rose-100'
            : toast.tone === 'success'
              ? 'bg-[#ECFDF5] dark:bg-[#082B2B] border-[#A7F3D0] dark:border-emerald-500/40 text-[#065F46] dark:text-emerald-50'
              : 'bg-white dark:bg-[#0B1220] border-[#DCE2EC] dark:border-slate-700 text-[#0F172A] dark:text-slate-100';
        return (
          <div
            key={toast.id}
            className={`flex items-start gap-3 px-4 py-3 rounded-xl border text-sm shadow-lg ${toneClasses}`}
          >
            {toast.tone === 'error' ? (
              <AlertCircle className="w-4 h-4 text-[#DC2626] dark:text-rose-400 shrink-0 mt-0.5" />
            ) : (
              <Check className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-snug font-medium">{toast.text}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Meldung schließen"
              className="opacity-60 hover:opacity-100 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

interface ProtectedDownloadButtonProps {
  record: {id: string; collectionId: string; collectionName: string};
  filename: string;
  label?: string;
  variant?: 'secondary' | 'primary';
  onError?: (msg: string) => void;
}

export function ProtectedDownloadButton({
  record,
  filename,
  label = 'Download',
  variant = 'secondary',
  onError,
}: ProtectedDownloadButtonProps) {
  const [busy, setBusy] = useState(false);

  async function handleDownload() {
    if (busy || !filename) return;
    setBusy(true);
    try {
      const url = await getProtectedFileUrl(record, filename, true);
      if (!url) {
        onError?.('Datei-Link konnte nicht erstellt werden.');
        return;
      }
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } finally {
      setBusy(false);
    }
  }

  const classes =
    variant === 'primary'
      ? 'bg-[#FF6B00] hover:bg-[#E56000] text-white border border-transparent'
      : 'bg-white dark:bg-slate-800/80 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 text-[#1E293B] dark:text-slate-100 border border-[#DCE2EC] dark:border-slate-700';

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={busy || !filename}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${classes}`}
    >
      <Download className="w-3.5 h-3.5" />
      <span>{busy ? 'Lädt...' : label}</span>
    </button>
  );
}

export interface NavSubItem {
  id: string;
  label: string;
  icon?: ReactNode;
}

export interface NavItem {
  id: string;
  label: string;
  icon: ReactNode;
  count?: number;
  children?: NavSubItem[];
  href?: string;
  action?: 'logout';
}

interface WorkspaceShellProps {
  brandSubtitle: string;
  areaLabel: string;
  sectionLabel: string;
  navItems: NavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  accountTitle: string;
  accountRole: string;
  accountSeed?: string;
  theme: ThemeMode;
  onThemeChange: (next: ThemeMode) => void;
  onLogout: () => void;
  onOpenSupport?: () => void;
  unreadNotifications?: number;
  onOpenNotifications?: () => void;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  headerAction?: ReactNode;
  headerSwitchers?: ReactNode;
  contextBar?: ReactNode;
  children: ReactNode;
}

export function WorkspaceShell({
  brandSubtitle,
  areaLabel,
  sectionLabel,
  navItems,
  activeId,
  onSelect,
  accountTitle,
  accountRole,
  accountSeed,
  theme,
  onThemeChange,
  onLogout,
  onOpenSupport,
  unreadNotifications = 0,
  onOpenNotifications,
  searchPlaceholder = 'Suchen...',
  searchValue = '',
  onSearchChange,
  headerAction,
  headerSwitchers,
  contextBar,
  children,
}: WorkspaceShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const searchRef = useRef<HTMLInputElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const nextExpanded: Record<string, boolean> = {};
    for (const item of navItems) {
      if (item.children?.some((child) => child.id === activeId)) {
        nextExpanded[item.id] = true;
      }
    }
    if (Object.keys(nextExpanded).length > 0) {
      setExpandedGroups((prev) => ({...prev, ...nextExpanded}));
    }
  }, [activeId, navItems]);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setProfileMenuOpen(false);
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  useEffect(() => {
    if (!profileMenuOpen) return;
    function handleClick(e: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    }
    window.addEventListener('mousedown', handleClick);
    return () => window.removeEventListener('mousedown', handleClick);
  }, [profileMenuOpen]);

  const sidebarContent = (
    <div className="relative flex flex-col h-full bg-[#0B1220] overflow-hidden">
      <div className="relative z-10 px-5 pt-5 pb-3 flex items-start justify-between gap-2 shrink-0">
        <BrandMark subtitle={brandSubtitle} tone="onDark" size="md" />
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Menü schließen"
          className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav
        className="relative z-10 flex-1 px-3 py-3 space-y-1 overflow-y-auto"
        aria-label="Hauptnavigation"
      >
        {navItems.map((item) => {
          if (item.href) {
            return (
              <a
                key={item.id}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMobileOpen(false)}
                className="relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg border border-transparent text-[13.5px] font-medium text-[#CBD5E1] hover:text-white hover:bg-[#FF6B00]/10 transition-colors whitespace-nowrap"
              >
                <span className="shrink-0 text-[#8FA3BF]">{item.icon}</span>
                <span className="truncate">{item.label}</span>
                <ExternalLink className="w-3.5 h-3.5 ml-auto text-[#64748B] shrink-0" />
              </a>
            );
          }

          if (item.action === 'logout') {
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onLogout();
                }}
                className="relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg border border-transparent text-[13.5px] font-medium text-[#CBD5E1] hover:text-white hover:bg-[#FF6B00]/10 transition-colors whitespace-nowrap"
              >
                <span className="shrink-0 text-[#8FA3BF]">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          }

          if (item.children && item.children.length > 0) {
            const hasActiveChild = item.children.some((c) => c.id === activeId);
            const isOpen = Boolean(expandedGroups[item.id]) || hasActiveChild;
            return (
              <div key={item.id} className="space-y-1">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedGroups((prev) => ({...prev, [item.id]: !isOpen}))
                  }
                  aria-expanded={isOpen}
                  className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg border text-[13.5px] font-medium transition-colors whitespace-nowrap ${
                    hasActiveChild
                      ? 'bg-[#FF6B00]/15 text-[#FF8A33] border-[#FF6B00]/35'
                      : 'border-transparent text-[#CBD5E1] hover:text-white hover:bg-[#FF6B00]/10'
                  }`}
                >
                  <span className={`shrink-0 ${hasActiveChild ? 'text-[#FF6B00]' : 'text-[#8FA3BF]'}`}>
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 ml-auto text-[#8FA3BF] transition-transform shrink-0 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="pl-7 space-y-1">
                    {item.children.map((sub) => {
                      const subActive = sub.id === activeId;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => {
                            onSelect(sub.id);
                            setMobileOpen(false);
                          }}
                          aria-current={subActive ? 'page' : undefined}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                            subActive
                              ? 'bg-[#FF6B00] text-white shadow-xs'
                              : 'text-[#94A3B8] hover:text-white hover:bg-[#FF6B00]/10'
                          }`}
                        >
                          {sub.icon && <span className="shrink-0">{sub.icon}</span>}
                          <span className="truncate">{sub.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          const active = item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                setMobileOpen(false);
              }}
              aria-current={active ? 'page' : undefined}
              className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg border text-[13.5px] font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#FF6B00]/15 text-[#FF8A33] border-[#FF6B00]/35 shadow-xs'
                  : 'border-transparent text-[#CBD5E1] hover:text-white hover:bg-[#FF6B00]/10'
              }`}
            >
              <span className={`shrink-0 ${active ? 'text-[#FF6B00]' : 'text-[#8FA3BF]'}`}>
                {item.icon}
              </span>
              <span className="truncate">{item.label}</span>
              {typeof item.count === 'number' && item.count > 0 && (
                <span
                  className={`ml-auto text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-full leading-none shrink-0 ${
                    active ? 'bg-[#FF6B00] text-white' : 'bg-[#FF6B00] text-white'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="relative z-10 px-3 pb-4 pt-2 space-y-2.5 shrink-0">
        {onOpenSupport && (
          <button
            type="button"
            onClick={() => {
              onOpenSupport();
              setMobileOpen(false);
            }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl bg-[#111A2E] hover:bg-[#16233B] border border-white/8 text-left transition-colors"
          >
            <Headphones className="w-4 h-4 text-[#FF6B00] shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">Hilfe & Support</p>
              <p className="text-[11px] text-[#94A3B8] truncate">Antwort innerhalb von 24h</p>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
          </button>
        )}

        <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-[#111A2E] border border-white/8">
          <InitialsAvatar
            name={accountTitle}
            seed={accountSeed}
            colorClass="bg-[#FF6B00]"
            size="sm"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">{accountTitle}</p>
            <p className="text-[11px] text-[#94A3B8] truncate">{accountRole}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Abmelden"
            aria-label="Abmelden"
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>

        <p className="px-2 pt-1 text-[10.5px] text-[#64748B]">© 2026 BRUCTA.DE</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[244px] fixed inset-y-0 left-0 border-r border-slate-800/80 z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden bg-[#040B16]/70 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <aside className="w-[252px] h-full border-r border-slate-800/80">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 lg:pl-[244px] min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-white/95 dark:bg-[#0B1220]/95 backdrop-blur-md border-b border-[#E5E9F0] dark:border-slate-800 px-4 sm:px-6 lg:px-7 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Menü öffnen"
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#475569] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0 shrink-0">
              <span className="text-[#64748B] dark:text-slate-400 whitespace-nowrap shrink-0">
                {areaLabel}
              </span>
              <span className="text-[#CBD5E1] dark:text-slate-600 shrink-0" aria-hidden="true">
                /
              </span>
              <span className="text-[#0A1F44] dark:text-white font-semibold truncate">
                {sectionLabel}
              </span>
            </nav>
            {headerSwitchers && (
              <div className="hidden xl:flex items-center gap-2 pl-2 border-l border-[#E5E9F0] dark:border-slate-800 shrink-0">
                {headerSwitchers}
              </div>
            )}
          </div>

          {onSearchChange && (
            <div className="hidden md:flex items-center relative flex-1 max-w-sm mx-2">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 pointer-events-none" />
              <input
                ref={searchRef}
                type="search"
                value={searchValue}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="w-full rounded-lg bg-[#F4F6F9] dark:bg-[#111827] border border-[#E5E9F0] dark:border-slate-700/80 pl-9 pr-12 py-2 text-xs text-[#0F172A] dark:text-slate-100 placeholder:text-[#94A3B8] focus:bg-white dark:focus:bg-[#162033] focus:border-[#FF6B00] focus:outline-none transition-colors"
              />
              <kbd className="pointer-events-none absolute right-2.5 text-[10px] font-semibold text-[#64748B] dark:text-slate-400 bg-white dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded px-1.5 py-0.5">
                ⌘K
              </kbd>
            </div>
          )}

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <ThemeToggle theme={theme} onToggle={onThemeChange} />

            {onOpenNotifications && (
              <button
                type="button"
                onClick={onOpenNotifications}
                aria-label="Nachrichten öffnen"
                title="Nachrichten"
                className="relative p-2 rounded-lg text-[#475569] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 transition-colors shrink-0"
              >
                <Bell className="w-[18px] h-[18px]" />
                {unreadNotifications > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#FF6B00] ring-2 ring-white dark:ring-[#0B1220]"
                  />
                )}
              </button>
            )}

            {headerAction && <div className="shrink-0">{headerAction}</div>}

            <div className="relative hidden sm:block" ref={profileMenuRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-1.5 pl-1 pr-1.5 py-1 rounded-full hover:bg-[#F1F5F9] dark:hover:bg-slate-800 transition-colors"
              >
                <InitialsAvatar
                  name={accountTitle}
                  seed={accountSeed}
                  colorClass="bg-[#475569] dark:bg-[#1E3A5F]"
                  size="sm"
                />
                <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-slate-400" />
              </button>
              {profileMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-52 rounded-xl bg-white dark:bg-[#0B1220] border border-[#E5E9F0] dark:border-slate-700 shadow-lg py-1.5 z-40"
                >
                  <div className="px-3.5 py-2 border-b border-[#EDF0F5] dark:border-slate-800">
                    <p className="text-xs font-semibold text-[#0A1F44] dark:text-white truncate">
                      {accountTitle}
                    </p>
                    <p className="text-[11px] text-[#64748B] dark:text-slate-400 truncate">
                      {accountRole}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#DC2626] dark:text-rose-400 hover:bg-[#FEF2F2] dark:hover:bg-rose-500/10 text-left"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Abmelden
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {(contextBar || headerSwitchers) && (
          <div className="bg-white/90 dark:bg-[#0B1220]/90 border-b border-[#E5E9F0] dark:border-slate-800 px-4 sm:px-6 lg:px-7 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
            {headerSwitchers && (
              <div className="flex xl:hidden flex-wrap items-center gap-2 w-full sm:w-auto">
                {headerSwitchers}
              </div>
            )}
            {contextBar && <div className="flex flex-wrap items-center gap-2">{contextBar}</div>}
          </div>
        )}

        <main className="flex-1 px-4 sm:px-6 lg:px-7 py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}

export const CARD_CLASS =
  'rounded-xl bg-white dark:bg-[#0B1220] border border-[#E5E9F0] dark:border-slate-800/90 shadow-[0_1px_2px_rgba(10,31,68,0.04)]';

export const INPUT_CLASS =
  'w-full rounded-lg bg-white dark:bg-[#111827] border border-[#DCE2EC] dark:border-slate-700/80 px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-white placeholder:text-[#94A3B8] focus:border-[#FF6B00] focus:outline-none transition-colors';

export const SELECT_CLASS =
  'w-full rounded-lg bg-white dark:bg-[#111827] border border-[#DCE2EC] dark:border-slate-700/80 px-3 py-2.5 text-sm text-[#0F172A] dark:text-white focus:border-[#FF6B00] focus:outline-none transition-colors';

export const LABEL_CLASS =
  'block text-xs font-semibold text-[#334155] dark:text-slate-300 mb-1.5';

export const PRIMARY_BTN_CLASS =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FF6B00] hover:bg-[#E56000] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 shadow-xs';

export const NAVY_BTN_CLASS =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1220] hover:bg-[#16233B] dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50';

export const SECONDARY_BTN_CLASS =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-white dark:bg-[#162033] hover:bg-[#F1F5F9] dark:hover:bg-slate-800 border border-[#DCE2EC] dark:border-slate-700 text-[#0F172A] dark:text-slate-100 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50';

export const ICON_BTN_CLASS =
  'w-8 h-8 rounded-lg inline-flex items-center justify-center bg-[#F1F5F9] dark:bg-slate-800/80 hover:bg-[#E2E8F0] dark:hover:bg-slate-700 text-[#1E293B] dark:text-slate-200 transition-colors shrink-0';
