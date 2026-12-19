import {useEffect, useRef, useState, type FormEvent} from 'react';
import {AlertCircle, ArrowLeft, ArrowRight, Lock} from 'lucide-react';
import type {AuthSession, ThemeMode} from '../types/portal';
import {AuthSplitFrame} from './AuthScreen';
import {INPUT_CLASS, LABEL_CLASS, SECONDARY_BTN_CLASS} from './ui';

interface PinStatus {
  configured: boolean;
  source: 'env' | 'claimed' | 'unset';
  lockedUntil: number | null;
  remainingAttempts: number;
}

interface AdminPinGateProps {
  session: AuthSession;
  theme: ThemeMode;
  onThemeChange: (next: ThemeMode) => void;
  onVerified: (gateToken: string) => void;
  onCancel: () => void;
}

export function AdminPinGate({
  session,
  theme,
  onThemeChange,
  onVerified,
  onCancel,
}: AdminPinGateProps) {
  const [status, setStatus] = useState<PinStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const pinInputRef = useRef<HTMLInputElement>(null);

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${session.token}`,
    'X-PB-Auth-Collection': session.collection,
  };

  useEffect(() => {
    let active = true;
    async function loadStatus() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/admin/pin/status', {headers: authHeaders});
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'PIN-Status konnte nicht geladen werden.');
        }
        if (active) setStatus(data as PinStatus);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Server nicht erreichbar.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadStatus();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.token, session.collection]);

  useEffect(() => {
    if (!status?.lockedUntil) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [status?.lockedUntil]);

  useEffect(() => {
    if (!loading) pinInputRef.current?.focus();
  }, [loading]);

  const lockRemainingSec =
    status?.lockedUntil && status.lockedUntil > now
      ? Math.ceil((status.lockedUntil - now) / 1000)
      : 0;
  const isLocked = lockRemainingSec > 0;

  function formatCountdown(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function sanitizeDigits(value: string): string {
    return value.replace(/\D/g, '').slice(0, 6);
  }

  async function handleVerify(e: FormEvent) {
    e.preventDefault();
    if (isLocked || busy) return;
    setError(null);
    if (pin.length !== 6) {
      setError('Bitte den vollständigen 6-stelligen PIN eingeben.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/admin/pin/verify', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({pin}),
      });
      const data = await res.json();
      if (!res.ok) {
        if (typeof data?.lockedUntil === 'number' || typeof data?.remainingAttempts === 'number') {
          setStatus((prev) =>
            prev
              ? {
                  ...prev,
                  lockedUntil: data.lockedUntil ?? null,
                  remainingAttempts:
                    typeof data.remainingAttempts === 'number'
                      ? data.remainingAttempts
                      : prev.remainingAttempts,
                }
              : prev,
          );
        }
        setPin('');
        setError(data?.error || 'PIN ungültig.');
        return;
      }
      onVerified(String(data.token));
    } catch {
      setError('Verbindung zum Server fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSetup(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (pin.length !== 6) {
      setError('Bitte einen 6-stelligen numerischen PIN wählen.');
      return;
    }
    if (pin !== confirmPin) {
      setError('Die beiden PINs stimmen nicht überein.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/admin/pin/setup', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({pin, confirmPin}),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'PIN konnte nicht eingerichtet werden.');
        return;
      }
      onVerified(String(data.token));
    } catch {
      setError('Verbindung zum Server fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthSplitFrame theme={theme} onThemeChange={onThemeChange}>
      <div className="inline-flex items-center justify-center w-12 h-12 rounded-[14px] bg-[#0C254A] dark:bg-[#163664] text-amber-400 mb-5">
        <Lock className="w-5 h-5" />
      </div>

      {loading ? (
        <div className="space-y-3">
          <div className="h-7 w-44 rounded bg-[#E8EEF5] dark:bg-slate-800 animate-pulse" />
          <div className="h-4 w-64 rounded bg-[#F1F5F9] dark:bg-slate-800/60 animate-pulse" />
          <div className="h-12 w-full rounded-lg bg-[#E8EEF5] dark:bg-slate-800/60 animate-pulse mt-6" />
        </div>
      ) : status && !status.configured ? (
        <>
          <h2 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
            Admin-PIN festlegen
          </h2>
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1.5 leading-relaxed">
            Angemeldet als{' '}
            <span className="font-medium text-[#0A1F44] dark:text-slate-200">
              {session.user.email}
            </span>
            . Es ist noch kein Server-PIN hinterlegt. Lege jetzt einmalig deinen 6-stelligen PIN
            fest.
          </p>

          <form onSubmit={handleSetup} className="mt-7 space-y-4">
            <div>
              <label htmlFor="setup-pin" className={LABEL_CLASS}>
                Neuer 6-stelliger PIN
              </label>
              <input
                ref={pinInputRef}
                id="setup-pin"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(sanitizeDigits(e.target.value))}
                placeholder="••••••"
                className={`${INPUT_CLASS} font-mono text-center text-xl tracking-[0.55em] tabular-nums`}
              />
            </div>

            <div>
              <label htmlFor="setup-pin-confirm" className={LABEL_CLASS}>
                PIN bestätigen
              </label>
              <input
                id="setup-pin-confirm"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={confirmPin}
                onChange={(e) => setConfirmPin(sanitizeDigits(e.target.value))}
                placeholder="••••••"
                className={`${INPUT_CLASS} font-mono text-center text-xl tracking-[0.55em] tabular-nums`}
              />
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg bg-[#FEF2F2] dark:bg-[#2A1219] border border-[#FECACA] dark:border-rose-500/35 px-3.5 py-2.5 text-xs text-[#991B1B] dark:text-rose-200"
              >
                <AlertCircle className="w-4 h-4 text-[#DC2626] dark:text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-slate-950 font-semibold text-sm py-2.5 px-4 transition-colors disabled:opacity-50 shadow-xs"
            >
              <span>{busy ? 'Wird gespeichert...' : 'PIN speichern & Admin öffnen'}</span>
              {!busy && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <p className="mt-4 text-xs text-[#64748B] dark:text-slate-500 leading-relaxed">
            Für den dauerhaften Betrieb nach einem Neustart hinterlege zusätzlich die Variable
            ADMIN_PIN in den Server-Secrets.
          </p>
        </>
      ) : (
        <>
          <h2 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
            Admin-PIN
          </h2>
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1.5 leading-relaxed">
            Geschützter Bereich für{' '}
            <span className="font-medium text-[#0A1F44] dark:text-slate-200">
              {session.user.email}
            </span>
            . Bitte deinen 6-stelligen PIN eingeben.
          </p>

          <form onSubmit={handleVerify} className="mt-7 space-y-4">
            <div>
              <label htmlFor="admin-pin" className={LABEL_CLASS}>
                6-stelliger PIN
              </label>
              <input
                ref={pinInputRef}
                id="admin-pin"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                disabled={isLocked || busy}
                value={pin}
                onChange={(e) => setPin(sanitizeDigits(e.target.value))}
                placeholder="••••••"
                className={`${INPUT_CLASS} font-mono text-center text-2xl tracking-[0.55em] tabular-nums py-3 disabled:opacity-50`}
              />
            </div>

            {isLocked && (
              <div
                role="alert"
                className="rounded-lg bg-[#FEF2F2] dark:bg-[#2A1219] border border-[#FECACA] dark:border-rose-500/35 px-3.5 py-2.5 text-xs text-[#991B1B] dark:text-rose-200 font-mono tabular-nums"
              >
                Zugang gesperrt. Nächster Versuch in {formatCountdown(lockRemainingSec)}.
              </div>
            )}

            {error && !isLocked && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg bg-[#FEF2F2] dark:bg-[#2A1219] border border-[#FECACA] dark:border-rose-500/35 px-3.5 py-2.5 text-xs text-[#991B1B] dark:text-rose-200"
              >
                <AlertCircle className="w-4 h-4 text-[#DC2626] dark:text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy || isLocked || !status}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-slate-950 font-semibold text-sm py-2.5 px-4 transition-colors disabled:opacity-50 shadow-xs"
            >
              <span>{busy ? 'Wird geprüft...' : 'Admin öffnen'}</span>
              {!busy && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <p className="mt-4 text-xs text-[#64748B] dark:text-slate-500">
            Nach 3 Fehlversuchen wird der Zugang für 15 Minuten gesperrt.
          </p>
        </>
      )}

      <button type="button" onClick={onCancel} className={`${SECONDARY_BTN_CLASS} mt-5 w-full`}>
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Zurück zum Login</span>
      </button>
    </AuthSplitFrame>
  );
}
