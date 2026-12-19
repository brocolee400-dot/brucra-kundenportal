import {useCallback, useEffect, useRef, useState} from 'react';
import type {AuthSession, PortalUser, ThemeMode, ToastMessage} from './types/portal';
import {pb, parseBoolFlag} from './lib/pocketbase';
import {AuthScreen} from './components/AuthScreen';
import {CustomerPortal} from './components/CustomerPortal';
import {AdminPortal} from './components/AdminPortal';
import {ToastStack} from './components/ui';

const THEME_STORAGE_KEY = 'bructa_portal_theme';
const LOGIN_PATH = '/';
const ADMIN_PATH = '/portal/admin';
const CUSTOMER_PATH = '/portal/kunde';

function isAdminUser(user: PortalUser): boolean {
  return parseBoolFlag(user.is_admin);
}

function getPortalPath(user: PortalUser): string {
  if (isAdminUser(user)) return ADMIN_PATH;
  if (parseBoolFlag(user.is_customer)) return CUSTOMER_PATH;
  return CUSTOMER_PATH;
}

function syncBrowserPath(target: string, push = false): void {
  try {
    if (window.location.pathname === target) return;
    if (push) {
      window.history.pushState(null, '', target);
    } else {
      window.history.replaceState(null, '', target);
    }
  } catch {
    // Ignore history API restrictions inside sandboxed frames
  }
}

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
  // Session tokens remain strictly in React memory (never persisted to storage).
  const [session, setSession] = useState<AuthSession | null>(null);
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

  const [routeTick, setRouteTick] = useState(0);

  useEffect(() => {
    const onPopState = () => setRouteTick((t) => t + 1);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const expectedPath = session ? getPortalPath(session.user) : LOGIN_PATH;
    syncBrowserPath(expectedPath, false);
  }, [session, routeTick]);

  const handleAuthenticated = useCallback(
    (next: AuthSession) => {
      setSession(next);
      const targetPath = getPortalPath(next.user);
      syncBrowserPath(targetPath, true);
      if (isAdminUser(next.user)) {
        notify('Admin-Bereich geöffnet.', 'success');
      } else {
        notify(`Willkommen zurück, ${next.user.name}.`, 'success');
      }
    },
    [notify],
  );

  const handleLogout = useCallback(() => {
    pb.authStore.clear();
    setSession(null);
    syncBrowserPath(LOGIN_PATH, true);
    notify('Abgemeldet.', 'info');
  }, [notify]);

  const handleUserUpdated = useCallback((updatedUser: PortalUser) => {
    setSession((prev) =>
      prev
        ? {
            ...prev,
            user: {
              ...updatedUser,
              is_admin: prev.user.is_admin,
              is_customer: prev.user.is_customer,
            },
          }
        : prev,
    );
  }, []);

  let content: React.ReactNode;
  if (!session) {
    content = (
      <AuthScreen onAuthenticated={handleAuthenticated} theme={theme} onThemeChange={setTheme} />
    );
  } else if (isAdminUser(session.user)) {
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
    // Handles is_customer === true as well as the fallback when both flags are false/unset.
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
