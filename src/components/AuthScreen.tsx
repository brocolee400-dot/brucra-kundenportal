import {useState, type FormEvent, type ReactNode} from 'react';
import {AlertCircle, ArrowLeft, ArrowRight, Check, Eye, EyeOff} from 'lucide-react';
import type {AuthSession, ThemeMode} from '../types/portal';
import {authenticateWithPocketBase, getErrorMessage, pb} from '../lib/pocketbase';
import {BrandMark} from './BrandMark';
import {INPUT_CLASS, LABEL_CLASS, ThemeToggle} from './ui';

type AuthMode = 'login' | 'register' | 'reset';

const HERO_IMAGE = '/src/assets/images/login_architecture_hero_1797695908719.jpg';

interface AuthSplitFrameProps {
  theme: ThemeMode;
  onThemeChange: (next: ThemeMode) => void;
  children: ReactNode;
}

export function AuthSplitFrame({theme, onThemeChange, children}: AuthSplitFrameProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen grid lg:grid-cols-12 items-stretch bg-white dark:bg-[#051224]">
      <div className="relative hidden lg:flex lg:col-span-7 flex-col justify-between p-12 overflow-hidden bg-gradient-to-br from-[#062042] via-[#051B38] to-[#031328]">
        {!imgFailed && (
          <img
            src={HERO_IMAGE}
            alt="Modernes Gewerbe- und Wohnobjekt in der Abenddämmerung"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#04152D]/94 via-[#051B38]/55 to-[#051B38]/65"
          aria-hidden="true"
        />

        <div className="relative z-10">
          <BrandMark subtitle="PORTAL" tone="onDark" size="lg" />
        </div>

        <div className="relative z-10 max-w-xl">
          <h1 className="text-4xl font-bold tracking-tight text-white leading-[1.12]">
            Alles im Blick.
            <br />
            <span className="text-amber-400">Alles im Griff.</span>
          </h1>
          <p className="mt-4 text-sm text-slate-200 leading-relaxed">
            Ein zentrales Portal für Kunden und Team. Aufträge, Protokolle, Rechnungen und
            Nachrichten an einem Ort.
          </p>
          <p className="mt-6 text-xs text-slate-300/80">portal.bructa.de · DSGVO-konform</p>
        </div>
      </div>

      <div className="lg:col-span-5 flex flex-col bg-white dark:bg-[#051224]">
        <div className="flex items-center justify-between lg:justify-end px-6 py-5 sm:px-10">
          <div className="lg:hidden">
            <BrandMark
              subtitle="PORTAL"
              tone={theme === 'dark' ? 'onDark' : 'onLight'}
              size="sm"
            />
          </div>
          <ThemeToggle theme={theme} onToggle={onThemeChange} />
        </div>

        <div className="flex-1 flex flex-col justify-center px-6 pb-12 pt-4 sm:px-12 lg:px-14">
          <div className="w-full max-w-sm mx-auto">{children}</div>
        </div>
      </div>
    </div>
  );
}

interface AuthScreenProps {
  theme: ThemeMode;
  onThemeChange: (next: ThemeMode) => void;
  onAuthenticated: (session: AuthSession) => void;
}

export function AuthScreen({theme, onThemeChange, onAuthenticated}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function switchMode(next: AuthMode) {
    setMode(next);
    setError(null);
    setNotice(null);
    setPassword('');
    setPasswordConfirm('');
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Bitte E-Mail-Adresse und Passwort eingeben.');
      return;
    }

    setBusy(true);
    try {
      const session = await authenticateWithPocketBase(trimmedEmail, password);
      if (session.collection === 'users' && session.user.id) {
        pb.collection('users')
          .update(session.user.id, {last_login_at: new Date().toISOString()})
          .catch(() => {});
      }
      onAuthenticated(session);
    } catch (err) {
      setError(getErrorMessage(err, 'Anmeldung fehlgeschlagen.'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName || !trimmedEmail || !password) {
      setError('Bitte alle Pflichtfelder ausfüllen.');
      return;
    }
    if (password.length < 8) {
      setError('Das Passwort muss mindestens 8 Zeichen lang sein.');
      return;
    }
    if (password !== passwordConfirm) {
      setError('Die Passwörter stimmen nicht überein.');
      return;
    }

    setBusy(true);
    try {
      await pb.collection('users').create({
        name: trimmedName,
        email: trimmedEmail,
        emailVisibility: true,
        password,
        passwordConfirm,
        company: company.trim() || undefined,
      });
      const session = await authenticateWithPocketBase(trimmedEmail, password);
      onAuthenticated(session);
    } catch (err) {
      setError(getErrorMessage(err, 'Registrierung fehlgeschlagen.'));
    } finally {
      setBusy(false);
    }
  }

  async function handleReset(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setError('Bitte eine E-Mail-Adresse eingeben.');
      return;
    }

    setBusy(true);
    try {
      await pb.collection('users').requestPasswordReset(trimmedEmail);
      setNotice(
        'Falls ein Konto mit dieser E-Mail existiert, wurde ein Link zum Zurücksetzen gesendet.',
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Anfrage konnte nicht gesendet werden.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthSplitFrame theme={theme} onThemeChange={onThemeChange}>
      {mode === 'login' && (
        <>
          <h2 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
            Anmelden
          </h2>
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1.5">
            Ein Login für Kunden und das BRUCTA Team.
          </p>

          <form onSubmit={handleLogin} className="mt-7 space-y-4" noValidate>
            <div>
              <label htmlFor="login-email" className={LABEL_CLASS}>
                E-Mail
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@firma.de"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="login-password"
                  className="text-xs font-semibold text-[#334155] dark:text-slate-300"
                >
                  Passwort
                </label>
                <button
                  type="button"
                  onClick={() => switchMode('reset')}
                  className="text-xs font-medium text-[#64748B] dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 transition-colors"
                >
                  Passwort vergessen?
                </button>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Passwort eingeben"
                  className={`${INPUT_CLASS} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Passwort verbergen' : 'Passwort anzeigen'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#0A1F44] dark:hover:text-white"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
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
              <span>{busy ? 'Wird angemeldet...' : 'Einloggen'}</span>
              {!busy && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <p className="mt-6 text-xs text-[#64748B] dark:text-slate-400">
            Noch kein Konto?{' '}
            <button
              type="button"
              onClick={() => switchMode('register')}
              className="text-[#0A1F44] dark:text-white font-semibold hover:text-amber-600 dark:hover:text-amber-400 transition-colors"
            >
              Kundenkonto erstellen
            </button>
          </p>
        </>
      )}

      {mode === 'register' && (
        <>
          <button
            type="button"
            onClick={() => switchMode('login')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-slate-400 hover:text-[#0A1F44] dark:hover:text-white mb-5 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Zurück zum Login</span>
          </button>
          <h2 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
            Registrieren
          </h2>
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1.5">
            Erstelle dein persönliches Kundenkonto bei BRUCTA.DE.
          </p>

          <form onSubmit={handleRegister} className="mt-6 space-y-4" noValidate>
            <div>
              <label htmlFor="reg-name" className={LABEL_CLASS}>
                Vollständiger Name
              </label>
              <input
                id="reg-name"
                type="text"
                autoComplete="name"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Vor- und Nachname"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label htmlFor="reg-company" className={LABEL_CLASS}>
                Firma (optional)
              </label>
              <input
                id="reg-company"
                type="text"
                autoComplete="organization"
                maxLength={140}
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Unternehmensname"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label htmlFor="reg-email" className={LABEL_CLASS}>
                E-Mail
              </label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@firma.de"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label htmlFor="reg-password" className={LABEL_CLASS}>
                Passwort (mind. 8 Zeichen)
              </label>
              <input
                id="reg-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Passwort wählen"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label htmlFor="reg-password-confirm" className={LABEL_CLASS}>
                Passwort bestätigen
              </label>
              <input
                id="reg-password-confirm"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={passwordConfirm}
                onChange={(e) => setPasswordConfirm(e.target.value)}
                placeholder="Passwort wiederholen"
                className={INPUT_CLASS}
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
              <span>{busy ? 'Konto wird erstellt...' : 'Konto anlegen'}</span>
              {!busy && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>
        </>
      )}

      {mode === 'reset' && (
        <>
          <button
            type="button"
            onClick={() => switchMode('login')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-slate-400 hover:text-[#0A1F44] dark:hover:text-white mb-5 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Zurück zum Login</span>
          </button>
          <h2 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
            Passwort zurücksetzen
          </h2>
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1.5">
            Wir senden dir einen Link zum Festlegen eines neuen Passworts.
          </p>

          <form onSubmit={handleReset} className="mt-6 space-y-4" noValidate>
            <div>
              <label htmlFor="reset-email" className={LABEL_CLASS}>
                E-Mail
              </label>
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@firma.de"
                className={INPUT_CLASS}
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

            {notice && (
              <div className="flex items-start gap-2.5 rounded-lg bg-[#ECFDF5] dark:bg-[#082B2B] border border-[#A7F3D0] dark:border-emerald-500/35 px-3.5 py-2.5 text-xs text-[#065F46] dark:text-emerald-100">
                <Check className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-slate-950 font-semibold text-sm py-2.5 px-4 transition-colors disabled:opacity-50 shadow-xs"
            >
              <span>{busy ? 'Wird gesendet...' : 'Reset-Link anfordern'}</span>
            </button>
          </form>
        </>
      )}

      <p className="mt-10 text-xs text-[#94A3B8] lg:hidden">portal.bructa.de · DSGVO-konform</p>
    </AuthSplitFrame>
  );
}
