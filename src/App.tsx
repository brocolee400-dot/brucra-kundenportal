import {useCallback, useEffect, useRef, useState} from 'react';
import type {AuthSession, PortalUser, ThemeMode, ToastMessage} from './types/portal';
import {pb} from './lib/pocketbase';
import {AuthScreen} from './components/AuthScreen';
import {AdminPinGate} from './components/AdminPinGate';
import {CustomerPortal} from './components/CustomerPortal';
import {AdminPortal} from './components/AdminPortal';
import {ToastStack} from './components/ui';

const THEME_STORAGE_KEY = 'bructa_portal_theme';

function readInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage access restrictions
  }
  return 'light';
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  // Session & admin gate tokens remain strictly in React memory (never persisted to storage).
  const [session, setSession] = useState<AuthSession | null>(null);
  const [adminGateToken, setAdminGateToken] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastIdRef = useRef(0);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage access restrictions
    }
  }, [theme]);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = ++toastIdRef.current;
    setToasts((prev) => [...prev.slice(-3), {id, text, tone}]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const handleAuthenticated = useCallback(
    (next: AuthSession) => {
      setSession(next);
      setAdminGateToken(null);
      if (next.isAdmin) {
        notify('Admin erkannt. Bitte PIN bestätigen.', 'info');
      } else {
        notify(`Willkommen zurück, ${next.user.name}.`, 'success');
      }
    },
    [notify],
  );

  const handleLogout = useCallback(() => {
    pb.authStore.clear();
    setSession(null);
    setAdminGateToken(null);
    notify('Abgemeldet.', 'info');
  }, [notify]);

  const handleUserUpdated = useCallback((updatedUser: PortalUser) => {
    setSession((prev) => (prev ? {...prev, user: updatedUser} : prev));
  }, []);

  let content: React.ReactNode;
  if (!session) {
    content = (
      <AuthScreen onAuthenticated={handleAuthenticated} theme={theme} onThemeChange={setTheme} />
    );
  } else if (session.isAdmin && !adminGateToken) {
    content = (
      <AdminPinGate
        session={session}
        theme={theme}
        onThemeChange={setTheme}
        onVerified={(token) => {
          setAdminGateToken(token);
          notify('Admin-Bereich geöffnet.', 'success');
        }}
        onCancel={handleLogout}
      />
    );
  } else if (session.isAdmin) {
    content = (
      <AdminPortal
        session={session}
        theme={theme}
        onThemeChange={setTheme}
        onLogout={handleLogout}
        onNotify={notify}
      />
    );
  } else {
    content = (
      <CustomerPortal
        session={session}
        theme={theme}
        onThemeChange={setTheme}
        onUserUpdated={handleUserUpdated}
        onLogout={handleLogout}
        onNotify={notify}
      />
    );
  }

  return (
    <>
      {content}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
