import {useCallback, useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  FolderOpen,
  LayoutGrid,
  Lock,
  Mail,
  Receipt,
  RefreshCw,
  Search,
  Send,
  Settings,
} from 'lucide-react';
import {
  PLAN_CATALOG,
  type AuthSession,
  type CustomerTab,
  type DocumentCategory,
  type DocumentRecord,
  type InvoiceRecord,
  type InvoiceStatus,
  type MessageRecord,
  type OrderRecord,
  type OrderStatus,
  type PaymentMethodType,
  type PlanName,
  type PortalUser,
  type ThemeMode,
  type ToastMessage,
} from '../types/portal';
import {
  formatCurrency,
  formatCurrencyCompact,
  formatCustomerCode,
  formatDate,
  formatDateTime,
  formatRelativeDue,
  formatSmartActivity,
  getErrorMessage,
  getProtectedFileUrl,
  normalizeCustomerStatus,
  normalizePaymentMethod,
  normalizePlan,
  pb,
  safeExternalUrl,
  toInputDate,
} from '../lib/pocketbase';
import {
  CARD_CLASS,
  CustomerStatusLabel,
  EmptyState,
  INPUT_CLASS,
  InvoiceStatusLabel,
  KpiCard,
  LABEL_CLASS,
  Modal,
  OrderStatusLabel,
  PRIMARY_BTN_CLASS,
  ProgressBar,
  ProtectedDownloadButton,
  SECONDARY_BTN_CLASS,
  SELECT_CLASS,
  SkeletonRows,
  TariffBadge,
  WorkspaceShell,
  type NavItem,
} from './ui';

interface CustomerPortalProps {
  session: AuthSession;
  theme: ThemeMode;
  onThemeChange: (next: ThemeMode) => void;
  onUserUpdated: (user: PortalUser) => void;
  onLogout: () => void;
  onNotify: (text: string, tone?: ToastMessage['tone']) => void;
}

const TAB_TITLES: Record<CustomerTab, string> = {
  dashboard: 'Dashboard',
  orders: 'Meine Aufträge',
  invoices: 'Rechnungen',
  documents: 'Dokumente',
  messages: 'Nachrichten',
  billing: 'Abo & Zahlung',
  profile: 'Profil / Einstellungen',
};

export function CustomerPortal({
  session,
  theme,
  onThemeChange,
  onUserUpdated,
  onLogout,
  onNotify,
}: CustomerPortalProps) {
  const user = session.user;
  const [activeTab, setActiveTab] = useState<CustomerTab>('dashboard');
  const [loading, setLoading] = useState(true);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [messages, setMessages] = useState<MessageRecord[]>([]);

  // Filters
  const [globalSearch, setGlobalSearch] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderFilter, setOrderFilter] = useState<'all' | OrderStatus>('all');
  const [invoiceFilter, setInvoiceFilter] = useState<'all' | InvoiceStatus>('all');
  const [docSearch, setDocSearch] = useState('');
  const [docCategory, setDocCategory] = useState<'all' | DocumentCategory>('all');

  // Modals
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [orderPhotoUrls, setOrderPhotoUrls] = useState<string[]>([]);
  const [paymentInvoice, setPaymentInvoice] = useState<InvoiceRecord | null>(null);
  const [paymentReference, setPaymentReference] = useState('');
  const [sendingPaymentNote, setSendingPaymentNote] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelingAbo, setCancelingAbo] = useState(false);

  // Messages
  const [draftMessage, setDraftMessage] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Profil / Einstellungen form
  const [profileCompany, setProfileCompany] = useState(user.company || '');
  const [profileName, setProfileName] = useState(user.name);
  const [profilePhone, setProfilePhone] = useState(user.phone || '');
  const [profileStrasse, setProfileStrasse] = useState(user.strasse || '');
  const [profilePlz, setProfilePlz] = useState(user.plz || '');
  const [profileOrt, setProfileOrt] = useState(user.ort || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSavedBadge, setProfileSavedBadge] = useState(false);

  // Abo & Zahlung forms
  const [billingSameAsCompany, setBillingSameAsCompany] = useState(
    Boolean(user.billing_same_as_company),
  );
  const [billingStrasse, setBillingStrasse] = useState(user.billing_strasse || user.strasse || '');
  const [billingPlz, setBillingPlz] = useState(user.billing_plz || user.plz || '');
  const [billingOrt, setBillingOrt] = useState(user.billing_ort || user.ort || '');
  const [rechnungsEmail, setRechnungsEmail] = useState(user.rechnungs_email || user.email || '');
  const [ustId, setUstId] = useState(user.ust_id || '');
  const [payMethod, setPayMethod] = useState<PaymentMethodType>(
    normalizePaymentMethod(user.payment_method, user.payment_method_label) || 'SEPA',
  );
  const [iban, setIban] = useState(user.iban || '');
  const [kontoinhaber, setKontoinhaber] = useState(user.kontoinhaber || '');
  const [sepaMandatAm, setSepaMandatAm] = useState(
    toInputDate(user.sepa_mandat_am) || new Date().toISOString().slice(0, 10),
  );
  const [sepaMandatAccepted, setSepaMandatAccepted] = useState(Boolean(user.sepa_mandat_accepted));
  const [savingBilling, setSavingBilling] = useState(false);
  const [billingSavedBadge, setBillingSavedBadge] = useState(false);

  useEffect(() => {
    setProfileCompany(user.company || '');
    setProfileName(user.name);
    setProfilePhone(user.phone || '');
    setProfileStrasse(user.strasse || '');
    setProfilePlz(user.plz || '');
    setProfileOrt(user.ort || '');
    const same = Boolean(user.billing_same_as_company);
    setBillingSameAsCompany(same);
    setBillingStrasse(same ? user.strasse || '' : user.billing_strasse || user.strasse || '');
    setBillingPlz(same ? user.plz || '' : user.billing_plz || user.plz || '');
    setBillingOrt(same ? user.ort || '' : user.billing_ort || user.ort || '');
    setRechnungsEmail(user.rechnungs_email || user.email || '');
    setUstId(user.ust_id || '');
    setPayMethod(
      normalizePaymentMethod(user.payment_method, user.payment_method_label) || 'SEPA',
    );
    setIban(user.iban || '');
    setKontoinhaber(user.kontoinhaber || '');
    setSepaMandatAm(toInputDate(user.sepa_mandat_am) || new Date().toISOString().slice(0, 10));
    setSepaMandatAccepted(Boolean(user.sepa_mandat_accepted));
  }, [user]);

  const loadData = useCallback(async () => {
    setLoading(true);
    const errors: string[] = [];
    const ownerFilter = pb.filter('customer = {:id}', {id: user.id});

    const [ordersRes, invoicesRes, docsRes, msgsRes] = await Promise.allSettled([
      pb.collection('orders').getList<OrderRecord>(1, 100, {filter: ownerFilter, sort: '-created'}),
      pb.collection('invoices').getList<InvoiceRecord>(1, 100, {
        filter: ownerFilter,
        sort: '-created',
      }),
      pb.collection('documents').getList<DocumentRecord>(1, 100, {
        filter: ownerFilter,
        sort: '-created',
      }),
      pb.collection('messages').getList<MessageRecord>(1, 200, {
        filter: ownerFilter,
        sort: 'created',
      }),
    ]);

    if (ordersRes.status === 'fulfilled') setOrders(ordersRes.value.items);
    else errors.push(`Aufträge: ${getErrorMessage(ordersRes.reason)}`);

    if (invoicesRes.status === 'fulfilled') setInvoices(invoicesRes.value.items);
    else errors.push(`Rechnungen: ${getErrorMessage(invoicesRes.reason)}`);

    if (docsRes.status === 'fulfilled') setDocuments(docsRes.value.items);
    else errors.push(`Dokumente: ${getErrorMessage(docsRes.reason)}`);

    if (msgsRes.status === 'fulfilled') setMessages(msgsRes.value.items);
    else errors.push(`Nachrichten: ${getErrorMessage(msgsRes.reason)}`);

    setLoadErrors(errors);
    setLoading(false);
  }, [user.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Real-time messages subscription
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => Promise<void>) | undefined;

    pb.collection('messages')
      .subscribe<MessageRecord>('*', (e) => {
        if (!active || e.record.customer !== user.id) return;
        setMessages((prev) => {
          if (e.action === 'create') {
            if (prev.some((m) => m.id === e.record.id)) return prev;
            return [...prev, e.record];
          }
          if (e.action === 'update') {
            return prev.map((m) => (m.id === e.record.id ? e.record : m));
          }
          if (e.action === 'delete') {
            return prev.filter((m) => m.id !== e.record.id);
          }
          return prev;
        });
      })
      .then((unsub) => {
        if (active) unsubscribe = unsub;
        else unsub().catch(() => {});
      })
      .catch(() => {});

    return () => {
      active = false;
      unsubscribe?.().catch(() => {});
    };
  }, [user.id]);

  useEffect(() => {
    if (activeTab !== 'messages') return;
    const unread = messages.filter((m) => m.sender_role === 'admin' && !m.read_by_customer);
    if (unread.length === 0) return;
    Promise.allSettled(
      unread.map((m) => pb.collection('messages').update(m.id, {read_by_customer: true})),
    ).then(() => {
      setMessages((prev) =>
        prev.map((m) => (m.sender_role === 'admin' ? {...m, read_by_customer: true} : m)),
      );
    });
  }, [activeTab, messages]);

  useEffect(() => {
    if (activeTab === 'messages') {
      chatEndRef.current?.scrollIntoView({behavior: 'smooth'});
    }
  }, [activeTab, messages.length]);

  useEffect(() => {
    let active = true;
    async function loadPhotos() {
      if (!selectedOrder?.protocol_photos?.length) {
        setOrderPhotoUrls([]);
        return;
      }
      const urls = await Promise.all(
        selectedOrder.protocol_photos.map((file) => getProtectedFileUrl(selectedOrder, file, false)),
      );
      if (active) setOrderPhotoUrls(urls.filter((u): u is string => Boolean(u)));
    }
    loadPhotos();
    return () => {
      active = false;
    };
  }, [selectedOrder]);

  function handleGlobalSearch(val: string) {
    setGlobalSearch(val);
    setOrderSearch(val);
    setDocSearch(val);
    if (val.trim() && activeTab === 'dashboard') {
      setActiveTab('orders');
    }
  }

  const openOrders = useMemo(() => orders.filter((o) => o.status !== 'completed'), [orders]);
  const completedOrders = useMemo(() => orders.filter((o) => o.status === 'completed'), [orders]);
  const nextScheduledOrder = useMemo(() => {
    const now = Date.now();
    return [...orders]
      .filter(
        (o) =>
          o.status !== 'completed' && o.scheduled_at && new Date(o.scheduled_at).getTime() >= now,
      )
      .sort((a, b) => new Date(a.scheduled_at!).getTime() - new Date(b.scheduled_at!).getTime())[0];
  }, [orders]);

  const unpaidInvoices = useMemo(
    () => invoices.filter((i) => i.status !== 'paid'),
    [invoices],
  );
  const unpaidTotal = useMemo(
    () => unpaidInvoices.reduce((sum, inv) => sum + (Number(inv.amount_gross ?? inv.amount) || 0), 0),
    [unpaidInvoices],
  );
  const nextDueInvoice = useMemo(() => {
    return [...unpaidInvoices].sort((a, b) => {
      const da = a.due_at ? new Date(a.due_at).getTime() : Number.MAX_SAFE_INTEGER;
      const db = b.due_at ? new Date(b.due_at).getTime() : Number.MAX_SAFE_INTEGER;
      return da - db;
    })[0];
  }, [unpaidInvoices]);

  const unreadCount = useMemo(
    () => messages.filter((m) => m.sender_role === 'admin' && !m.read_by_customer).length,
    [messages],
  );

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderFilter !== 'all' && o.status !== orderFilter) return false;
      if (!q) return true;
      return (
        o.title.toLowerCase().includes(q) ||
        (o.service_type || '').toLowerCase().includes(q) ||
        (o.property_name || '').toLowerCase().includes(q)
      );
    });
  }, [orders, orderFilter, orderSearch]);

  const filteredInvoices = useMemo(
    () => invoices.filter((i) => invoiceFilter === 'all' || i.status === invoiceFilter),
    [invoices, invoiceFilter],
  );

  const filteredDocuments = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return documents.filter((d) => {
      if (docCategory !== 'all' && d.category !== docCategory) return false;
      if (!q) return true;
      return d.title.toLowerCase().includes(q) || (d.description || '').toLowerCase().includes(q);
    });
  }, [documents, docCategory, docSearch]);

  async function handleSendMessage(e: FormEvent) {
    e.preventDefault();
    const body = draftMessage.trim();
    if (!body || sendingMessage) return;
    setSendingMessage(true);
    try {
      const created = await pb.collection('messages').create<MessageRecord>({
        customer: user.id,
        sender_name: user.name,
        sender_role: 'customer',
        channel: 'Portal',
        body: body.slice(0, 2000),
        read_by_customer: true,
        read_by_admin: false,
      });
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      setDraftMessage('');
    } catch (err) {
      onNotify(getErrorMessage(err, 'Nachricht konnte nicht gesendet werden.'), 'error');
    } finally {
      setSendingMessage(false);
    }
  }

  async function handleSubmitPaymentNotice(e: FormEvent) {
    e.preventDefault();
    if (!paymentInvoice || sendingPaymentNote) return;
    const ref = paymentReference.trim();
    setSendingPaymentNote(true);
    try {
      const text = ref
        ? `Zahlungshinweis zu Rechnung ${paymentInvoice.invoice_number} (${formatCurrency(paymentInvoice.amount_gross ?? paymentInvoice.amount)}): Überweisung veranlasst. Referenz: ${ref}`
        : `Zahlungshinweis zu Rechnung ${paymentInvoice.invoice_number} (${formatCurrency(paymentInvoice.amount_gross ?? paymentInvoice.amount)}): Bitte Zahlungseingang prüfen.`;
      const created = await pb.collection('messages').create<MessageRecord>({
        customer: user.id,
        sender_name: user.name,
        sender_role: 'customer',
        channel: 'Portal',
        body: text,
        read_by_customer: true,
        read_by_admin: false,
      });
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      onNotify('Zahlungshinweis wurde an das BRUCTA Team übermittelt.', 'success');
      setPaymentInvoice(null);
      setPaymentReference('');
    } catch (err) {
      onNotify(getErrorMessage(err, 'Hinweis konnte nicht gesendet werden.'), 'error');
    } finally {
      setSendingPaymentNote(false);
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (savingProfile) return;
    const trimmedName = profileName.trim();
    if (!trimmedName) {
      onNotify('Bitte Ansprechpartner eingeben.', 'error');
      return;
    }
    setSavingProfile(true);
    setProfileSavedBadge(false);
    try {
      const payload = {
        company: profileCompany.trim().slice(0, 140),
        name: trimmedName.slice(0, 120),
        phone: profilePhone.trim().slice(0, 40),
        strasse: profileStrasse.trim().slice(0, 160),
        plz: profilePlz.trim().slice(0, 20),
        ort: profileOrt.trim().slice(0, 100),
      };
      await pb.collection('users').update(user.id, payload);
      onUserUpdated({
        ...user,
        ...payload,
      });
      setProfileSavedBadge(true);
      onNotify('Profil gespeichert.', 'success');
      window.setTimeout(() => setProfileSavedBadge(false), 3500);
    } catch (err) {
      onNotify(getErrorMessage(err, 'Profil konnte nicht gespeichert werden.'), 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSaveBilling(e: FormEvent) {
    e.preventDefault();
    if (savingBilling) return;
    if (payMethod === 'SEPA') {
      if (!iban.trim() || !kontoinhaber.trim()) {
        onNotify('Für SEPA-Lastschrift bitte IBAN und Kontoinhaber angeben.', 'error');
        return;
      }
      if (!sepaMandatAccepted) {
        onNotify('Bitte bestätigen Sie das SEPA-Lastschriftmandat.', 'error');
        return;
      }
    }

    setSavingBilling(true);
    setBillingSavedBadge(false);
    try {
      const effectiveStrasse = billingSameAsCompany ? profileStrasse.trim() : billingStrasse.trim();
      const effectivePlz = billingSameAsCompany ? profilePlz.trim() : billingPlz.trim();
      const effectiveOrt = billingSameAsCompany ? profileOrt.trim() : billingOrt.trim();

      const payload = {
        billing_same_as_company: billingSameAsCompany,
        billing_strasse: effectiveStrasse.slice(0, 160),
        billing_plz: effectivePlz.slice(0, 20),
        billing_ort: effectiveOrt.slice(0, 100),
        rechnungs_email: rechnungsEmail.trim().toLowerCase(),
        ust_id: ustId.trim().slice(0, 40),
        payment_method: payMethod,
        payment_method_label: payMethod === 'SEPA' ? 'SEPA-Lastschrift' : payMethod,
        iban: payMethod === 'SEPA' ? iban.replace(/\s+/g, '').toUpperCase().slice(0, 40) : iban.trim(),
        kontoinhaber: kontoinhaber.trim().slice(0, 120),
        sepa_mandat_am: sepaMandatAm ? new Date(sepaMandatAm).toISOString() : '',
        sepa_mandat_accepted: sepaMandatAccepted,
      };
      await pb.collection('users').update(user.id, payload);
      onUserUpdated({
        ...user,
        ...payload,
      });
      setBillingSavedBadge(true);
      onNotify('Zahlungs- & Rechnungsdaten gespeichert.', 'success');
      window.setTimeout(() => setBillingSavedBadge(false), 3500);
    } catch (err) {
      onNotify(getErrorMessage(err, 'Änderungen konnten nicht gespeichert werden.'), 'error');
    } finally {
      setSavingBilling(false);
    }
  }

  async function handleCancelAbo() {
    if (cancelingAbo) return;
    setCancelingAbo(true);
    try {
      const canceledIso = new Date().toISOString();
      await pb.collection('users').update(user.id, {
        auto_renew: false,
        canceled_at: canceledIso,
      });
      const created = await pb.collection('messages').create<MessageRecord>({
        customer: user.id,
        sender_name: user.name,
        sender_role: 'customer',
        channel: 'Portal',
        body: `Abo-Kündigung vorgemerkt (${activePlan}). Zugang bis Monatsende, Datenlöschung nach 30 Tagen.`,
        read_by_customer: true,
        read_by_admin: false,
      });
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      onUserUpdated({
        ...user,
        auto_renew: false,
        canceled_at: canceledIso,
      });
      setCancelModalOpen(false);
      onNotify('Kündigung vorgemerkt. Zugang bleibt bis Monatsende aktiv.', 'info');
    } catch (err) {
      onNotify(getErrorMessage(err, 'Kündigung konnte nicht übermittelt werden.'), 'error');
    } finally {
      setCancelingAbo(false);
    }
  }

  async function handleRequestPlanChange(plan: PlanName) {
    try {
      const catalog = PLAN_CATALOG[plan];
      const created = await pb.collection('messages').create<MessageRecord>({
        customer: user.id,
        sender_name: user.name,
        sender_role: 'customer',
        channel: 'Portal',
        body: `Tarifwechsel-Anfrage: Wechsel auf ${catalog.label} (${formatCurrency(catalog.price)} / Monat).`,
        read_by_customer: true,
        read_by_admin: false,
      });
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      onNotify(`Anfrage für Tarif ${catalog.label} wurde gesendet.`, 'success');
    } catch (err) {
      onNotify(getErrorMessage(err, 'Anfrage konnte nicht gesendet werden.'), 'error');
    }
  }

  const navItems: NavItem[] = [
    {id: 'dashboard', label: 'Dashboard', icon: <LayoutGrid className="w-[17px] h-[17px]" />},
    {
      id: 'orders',
      label: 'Meine Aufträge',
      icon: <ClipboardList className="w-[17px] h-[17px]" />,
      count: openOrders.length,
    },
    {
      id: 'invoices',
      label: 'Rechnungen',
      icon: <Receipt className="w-[17px] h-[17px]" />,
      count: unpaidInvoices.length,
    },
    {id: 'documents', label: 'Dokumente', icon: <FolderOpen className="w-[17px] h-[17px]" />},
    {
      id: 'messages',
      label: 'Nachrichten',
      icon: <Mail className="w-[17px] h-[17px]" />,
      count: unreadCount,
    },
    {id: 'billing', label: 'Abo & Zahlung', icon: <CreditCard className="w-[17px] h-[17px]" />},
    {
      id: 'profile',
      label: 'Profil / Einstellungen',
      icon: <Settings className="w-[17px] h-[17px]" />,
    },
  ];

  const firstName = user.name.split(' ')[0] || user.name;
  const activePlan = normalizePlan(user.plan);
  const activePlanPrice =
    typeof user.plan_price === 'number' && user.plan_price > 0
      ? user.plan_price
      : PLAN_CATALOG[activePlan].price;
  const customerCode = formatCustomerCode(user.customer_number, user.id);
  const safePayUrl = safeExternalUrl(paymentInvoice?.payment_url);
  const paymentMethodStored =
    payMethod === 'SEPA'
      ? Boolean(iban.trim() && kontoinhaber.trim() && sepaMandatAccepted)
      : payMethod === 'Überweisung' || payMethod === 'Kreditkarte';

  const activeChipClass =
    'bg-[#FF6B00]/15 text-[#EA580C] dark:text-[#FF8A33] border-[#FF6B00]/35';
  const inactiveChipClass =
    'border-transparent text-[#475569] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800';

  return (
    <WorkspaceShell
      brandSubtitle="KUNDENPORTAL"
      areaLabel="Kundenportal"
      sectionLabel={TAB_TITLES[activeTab]}
      navItems={navItems}
      activeId={activeTab}
      onSelect={(id) => setActiveTab(id as CustomerTab)}
      accountTitle={user.name}
      accountRole={`${customerCode} · ${activePlan}`}
      accountSeed={user.id}
      theme={theme}
      onThemeChange={onThemeChange}
      onLogout={onLogout}
      onOpenSupport={() => setActiveTab('messages')}
      unreadNotifications={unreadCount}
      onOpenNotifications={() => setActiveTab('messages')}
      searchPlaceholder="Aufträge oder Dokumente suchen..."
      searchValue={globalSearch}
      onSearchChange={handleGlobalSearch}
      headerAction={
        <button
          type="button"
          onClick={() => setActiveTab('messages')}
          className={PRIMARY_BTN_CLASS}
        >
          <Mail className="w-4 h-4" />
          <span className="hidden sm:inline">Nachricht senden</span>
        </button>
      }
    >
      {loadErrors.length > 0 && (
        <div
          role="alert"
          className="mb-5 rounded-xl bg-[#FEF2F2] dark:bg-[#2A1219] border border-[#FECACA] dark:border-rose-500/35 px-4 py-3 text-xs text-[#991B1B] dark:text-rose-200 flex items-start gap-3"
        >
          <AlertCircle className="w-4 h-4 text-[#DC2626] dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1 flex-1">
            <p className="font-semibold">Einige Daten konnten nicht geladen werden.</p>
            {loadErrors.map((msg, i) => (
              <p key={i} className="opacity-90">
                {msg}
              </p>
            ))}
          </div>
          <button type="button" onClick={loadData} className={SECONDARY_BTN_CLASS}>
            <RefreshCw className="w-3.5 h-3.5" />
            Erneut laden
          </button>
        </div>
      )}

      {/* ==================== DASHBOARD ==================== */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
                Willkommen zurück, {firstName}
              </h1>
              <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
                {customerCode}
                {user.company ? ` · ${user.company}` : ''} · Letzter Login:{' '}
                {user.last_login_at ? formatSmartActivity(user.last_login_at) : 'Heute'} ·
                DSGVO-konform
              </p>
            </div>
            <button type="button" onClick={loadData} disabled={loading} className={SECONDARY_BTN_CLASS}>
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Aktualisieren</span>
            </button>
          </div>

          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiCard
              label="Offene Aufträge"
              value={openOrders.length}
              tone="navy"
              icon={<FileText className="w-5 h-5" />}
              subtext={`${orders.filter((o) => o.status === 'in_progress').length} in Bearbeitung`}
            />
            <KpiCard
              label="Abgeschlossen"
              value={completedOrders.length}
              tone="emerald"
              icon={<CheckCircle2 className="w-5 h-5" />}
              subtext="Dokumentiert im Portal"
            />
            <KpiCard
              label="Nächster Termin"
              value={
                nextScheduledOrder?.scheduled_at
                  ? formatDate(nextScheduledOrder.scheduled_at)
                  : 'Keiner'
              }
              tone="blue"
              icon={<Calendar className="w-5 h-5" />}
              subtext={nextScheduledOrder?.title || 'Aktuell nichts geplant'}
            />
            <KpiCard
              label="Offene Rechnung"
              value={formatCurrencyCompact(unpaidTotal)}
              tone="orangeSoft"
              icon={<Clock className="w-5 h-5" />}
              subtext={
                nextDueInvoice ? (
                  <span
                    className={
                      nextDueInvoice.status === 'overdue' || nextDueInvoice.status === 'failed'
                        ? 'font-semibold text-[#DC2626] dark:text-rose-400'
                        : 'font-semibold text-[#EA580C] dark:text-[#FF8A33]'
                    }
                  >
                    {formatRelativeDue(nextDueInvoice.due_at)}
                  </span>
                ) : (
                  'Alles ausgeglichen'
                )
              }
            />
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <section className={`lg:col-span-7 ${CARD_CLASS} overflow-hidden`}>
              <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E9F0] dark:border-slate-800">
                <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
                  Meine Aufträge
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline"
                >
                  <span>Alle ansehen</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {loading ? (
                <SkeletonRows rows={3} />
              ) : orders.length === 0 ? (
                <EmptyState
                  title="Noch keine Aufträge vorhanden"
                  description="Sobald BRUCTA einen Auftrag für dein Konto anlegt, erscheint er hier mit Fortschritt und Protokollen."
                />
              ) : (
                <div className="divide-y divide-[#EDF0F5] dark:divide-slate-800/70">
                  {orders.slice(0, 5).map((order) => (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => setSelectedOrder(order)}
                      className="w-full text-left px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAFC] dark:hover:bg-[#111827] transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#0A1F44] dark:text-white truncate">
                          {order.title}
                        </p>
                        <p className="text-xs text-[#64748B] dark:text-slate-400 truncate mt-0.5">
                          {[order.service_type, order.property_name].filter(Boolean).join(' · ') ||
                            'Ohne Zusatzangabe'}
                        </p>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <ProgressBar value={order.progress} className="w-28" />
                        <OrderStatusLabel status={order.status} />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <div className="lg:col-span-5 space-y-5">
              <section className={`${CARD_CLASS} overflow-hidden`}>
                <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E9F0] dark:border-slate-800">
                  <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
                    Offene Rechnung
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('invoices')}
                    className="text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline"
                  >
                    Alle Rechnungen
                  </button>
                </div>
                {loading ? (
                  <SkeletonRows rows={1} />
                ) : !nextDueInvoice ? (
                  <EmptyState
                    title="Keine offene Rechnung"
                    description="Derzeit sind alle Rechnungen vollständig bezahlt."
                  />
                ) : (
                  <div className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-semibold text-[#0A1F44] dark:text-white tabular-nums">
                        {nextDueInvoice.invoice_number}
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 truncate">
                        {formatCurrency(nextDueInvoice.amount_gross ?? nextDueInvoice.amount)}
                        {nextDueInvoice.description ? ` · ${nextDueInvoice.description}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPaymentInvoice(nextDueInvoice)}
                      className={PRIMARY_BTN_CLASS}
                    >
                      <span>Bezahlen</span>
                    </button>
                  </div>
                )}
              </section>

              <section className={`${CARD_CLASS} overflow-hidden`}>
                <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E9F0] dark:border-slate-800">
                  <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
                    Nachrichten
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('messages')}
                    className="text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline"
                  >
                    Chat öffnen
                  </button>
                </div>
                {loading ? (
                  <SkeletonRows rows={2} />
                ) : messages.length === 0 ? (
                  <EmptyState
                    title="Keine Nachrichten"
                    description="Schreibe dem BRUCTA Team direkt bei Rückfragen."
                  />
                ) : (
                  <div className="divide-y divide-[#EDF0F5] dark:divide-slate-800/70">
                    {[...messages]
                      .slice(-2)
                      .reverse()
                      .map((msg) => (
                        <button
                          key={msg.id}
                          type="button"
                          onClick={() => setActiveTab('messages')}
                          className="w-full text-left px-5 py-3.5 hover:bg-[#F8FAFC] dark:hover:bg-[#111827] transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#0A1F44] dark:text-white truncate">
                              {msg.sender_name}
                            </span>
                            <span className="text-[11px] text-[#64748B] dark:text-slate-400 tabular-nums shrink-0">
                              {formatSmartActivity(msg.created)}
                            </span>
                          </div>
                          <p className="text-xs text-[#64748B] dark:text-slate-400 truncate mt-1">
                            {msg.body}
                          </p>
                        </button>
                      ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MEINE AUFTRÄGE ==================== */}
      {activeTab === 'orders' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
              Meine Aufträge
            </h1>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
              Nur deine Aufträge sind hier sichtbar.
            </p>
          </div>

          <section className={`${CARD_CLASS} overflow-hidden`}>
            <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E9F0] dark:border-slate-800">
              <div className="flex items-center gap-1 flex-wrap">
                {(
                  [
                    ['all', 'Alle'],
                    ['planned', 'Geplant'],
                    ['in_progress', 'In Bearbeitung'],
                    ['overdue', 'Überfällig'],
                    ['completed', 'Abgeschlossen'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setOrderFilter(value)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                      orderFilter === value ? activeChipClass : inactiveChipClass
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Auftrag oder Objekt suchen..."
                  className="w-full rounded-lg bg-white dark:bg-[#111827] border border-[#DCE2EC] dark:border-slate-700/80 pl-8 pr-3 py-2 text-xs text-[#0F172A] dark:text-white placeholder:text-[#94A3B8] focus:border-[#FF6B00] focus:outline-none"
                />
              </div>
            </div>

            {loading ? (
              <SkeletonRows rows={4} />
            ) : filteredOrders.length === 0 ? (
              <EmptyState
                title="Keine Aufträge gefunden"
                description="Passe den Filter an oder warte auf neue Einträge des BRUCTA Teams."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F4F6F9] dark:bg-[#111827] border-b border-[#E5E9F0] dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                      <th className="py-3 px-4">Auftrag</th>
                      <th className="py-3 px-4">Termin</th>
                      <th className="py-3 px-4">Fortschritt</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Betrag</th>
                      <th className="py-3 px-4 text-right">Aktion</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF0F5] dark:divide-slate-800/70 text-[13px]">
                    {filteredOrders.map((order) => (
                      <tr
                        key={order.id}
                        className="hover:bg-[#F8FAFC] dark:hover:bg-[#111827] transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-[#0A1F44] dark:text-white">
                            {order.title}
                          </p>
                          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                            {[order.service_type, order.property_name].filter(Boolean).join(' · ') ||
                              '–'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#334155] dark:text-slate-300 tabular-nums whitespace-nowrap">
                          {order.scheduled_at ? formatDateTime(order.scheduled_at) : '–'}
                        </td>
                        <td className="py-3.5 px-4">
                          <ProgressBar value={order.progress} className="w-28" />
                        </td>
                        <td className="py-3.5 px-4">
                          <OrderStatusLabel status={order.status} />
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold text-[#0A1F44] dark:text-white tabular-nums whitespace-nowrap">
                          {order.amount ? formatCurrency(order.amount) : '–'}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(order)}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#F1F5F9] dark:bg-slate-800 hover:bg-[#E2E8F0] dark:hover:bg-slate-700 text-[#0A1F44] dark:text-slate-100 whitespace-nowrap"
                          >
                            Details
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== RECHNUNGEN ==================== */}
      {activeTab === 'invoices' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
              Rechnungen
            </h1>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
              Übersicht deiner offenen und bezahlten Abrechnungen.
            </p>
          </div>

          <section className={`${CARD_CLASS} overflow-hidden`}>
            <div className="px-4 py-3.5 flex items-center gap-1 flex-wrap border-b border-[#E5E9F0] dark:border-slate-800">
              {(
                [
                  ['all', 'Alle'],
                  ['open', 'Offen'],
                  ['overdue', 'Überfällig'],
                  ['failed', 'Fehlgeschlagen'],
                  ['paid', 'Bezahlt'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setInvoiceFilter(value)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                    invoiceFilter === value ? activeChipClass : inactiveChipClass
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {loading ? (
              <SkeletonRows rows={4} />
            ) : filteredInvoices.length === 0 ? (
              <EmptyState
                title="Keine Rechnungen vorhanden"
                description="Neue Rechnungen erscheinen hier automatisch nach Erstellung."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F4F6F9] dark:bg-[#111827] border-b border-[#E5E9F0] dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                      <th className="py-3 px-4">Nummer</th>
                      <th className="py-3 px-4">Beschreibung</th>
                      <th className="py-3 px-4">Fällig am</th>
                      <th className="py-3 px-4 text-right">Betrag inkl. MwSt.</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Aktion</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF0F5] dark:divide-slate-800/70 text-[13px]">
                    {filteredInvoices.map((inv) => {
                      const gross =
                        typeof inv.amount_gross === 'number' && inv.amount_gross > 0
                          ? inv.amount_gross
                          : Number(((inv.amount || 0) * 1.19).toFixed(2));
                      return (
                        <tr
                          key={inv.id}
                          className="hover:bg-[#F8FAFC] dark:hover:bg-[#111827] transition-colors"
                        >
                          <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#0A1F44] dark:text-white tabular-nums whitespace-nowrap">
                            {inv.invoice_number}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#334155] dark:text-slate-300">
                            {inv.description || '–'}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#334155] dark:text-slate-300 tabular-nums whitespace-nowrap">
                            {formatDate(inv.due_at)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-semibold text-[#0A1F44] dark:text-white tabular-nums whitespace-nowrap">
                            {formatCurrency(gross)}
                          </td>
                          <td className="py-3.5 px-4">
                            <InvoiceStatusLabel status={inv.status} />
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-2 justify-end">
                              {inv.pdf_file && (
                                <ProtectedDownloadButton
                                  record={inv}
                                  filename={inv.pdf_file}
                                  label="PDF"
                                  onError={(m) => onNotify(m, 'error')}
                                />
                              )}
                              {inv.status !== 'paid' && (
                                <button
                                  type="button"
                                  onClick={() => setPaymentInvoice(inv)}
                                  className={PRIMARY_BTN_CLASS}
                                >
                                  Bezahlen
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== DOKUMENTE ==================== */}
      {activeTab === 'documents' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
              Dokumente
            </h1>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
              Geschützte Protokolle, Angebote und Verträge für dein Konto.
            </p>
          </div>

          <section className={`${CARD_CLASS} overflow-hidden`}>
            <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E9F0] dark:border-slate-800">
              <div className="flex items-center gap-1 flex-wrap">
                {(['all', 'Protokoll', 'Angebot', 'Vertrag', 'Rechnung', 'Sonstiges'] as const).map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setDocCategory(cat)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                        docCategory === cat ? activeChipClass : inactiveChipClass
                      }`}
                    >
                      {cat === 'all' ? 'Alle' : cat}
                    </button>
                  ),
                )}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder="Dokument suchen..."
                  className="w-full rounded-lg bg-white dark:bg-[#111827] border border-[#DCE2EC] dark:border-slate-700/80 pl-8 pr-3 py-2 text-xs text-[#0F172A] dark:text-white placeholder:text-[#94A3B8] focus:border-[#FF6B00] focus:outline-none"
                />
              </div>
            </div>

            {loading ? (
              <SkeletonRows rows={3} />
            ) : filteredDocuments.length === 0 ? (
              <EmptyState
                title="Keine Dokumente gefunden"
                description="Hochgeladene Protokolle und Angebote werden hier bereitgestellt."
              />
            ) : (
              <div className="divide-y divide-[#EDF0F5] dark:divide-slate-800/70">
                {filteredDocuments.map((doc) => (
                  <div
                    key={doc.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAFC] dark:hover:bg-[#111827] transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0A1F44] dark:text-white truncate">
                        {doc.title}
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                        {doc.category}
                        {doc.description ? ` · ${doc.description}` : ''} · {formatDate(doc.created)}
                      </p>
                    </div>
                    <ProtectedDownloadButton
                      record={doc}
                      filename={doc.file}
                      label="Herunterladen"
                      onError={(m) => onNotify(m, 'error')}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== NACHRICHTEN ==================== */}
      {activeTab === 'messages' && (
        <div className="space-y-5 max-w-3xl">
          <div>
            <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
              Nachrichten
            </h1>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
              Direkte Kommunikation mit dem BRUCTA Team.
            </p>
          </div>

          <div className={`${CARD_CLASS} flex flex-col h-[64vh] min-h-[420px] overflow-hidden`}>
            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4 bg-[#F4F6F9]/50 dark:bg-[#0B1220]/60">
              {loading ? (
                <SkeletonRows rows={3} />
              ) : messages.length === 0 ? (
                <EmptyState
                  title="Noch keine Nachrichten"
                  description="Starte eine Unterhaltung mit dem BRUCTA Team."
                />
              ) : (
                messages.map((msg) => {
                  const isOwn = msg.sender_role === 'customer';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                          isOwn
                            ? 'bg-[#FF6B00] text-white rounded-br-sm'
                            : 'bg-white dark:bg-[#162033] border border-[#E5E9F0] dark:border-slate-700 text-[#0F172A] dark:text-slate-100 rounded-bl-sm'
                        }`}
                      >
                        {msg.body}
                      </div>
                      <p className="text-[11px] text-[#64748B] dark:text-slate-500 mt-1 tabular-nums">
                        {msg.sender_name}
                        {msg.channel && msg.channel !== 'Portal' ? ` · ${msg.channel}` : ''} ·{' '}
                        {formatSmartActivity(msg.created)}
                      </p>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={handleSendMessage}
              className="p-3.5 border-t border-[#E5E9F0] dark:border-slate-800 bg-white dark:bg-[#0B1220] flex items-center gap-2.5 shrink-0"
            >
              <input
                type="text"
                maxLength={2000}
                value={draftMessage}
                onChange={(e) => setDraftMessage(e.target.value)}
                placeholder="Nachricht schreiben..."
                aria-label="Nachricht schreiben"
                className={INPUT_CLASS}
              />
              <button
                type="submit"
                disabled={sendingMessage || !draftMessage.trim()}
                className={PRIMARY_BTN_CLASS}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Senden</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== ABO & ZAHLUNG ==================== */}
      {activeTab === 'billing' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
              Abo & Zahlung
            </h1>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
              Verwalten Sie Ihren Tarif, Zahlungsverlauf, Rechnungsadresse und Zahlungsmethode.
            </p>
          </div>

          {/* 1. Aktuelles Abo */}
          <section className={`${CARD_CLASS} p-6`}>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#EDF0F5] dark:border-slate-800">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
                    Aktuelles Abo
                  </h2>
                  <TariffBadge plan={activePlan} price={activePlanPrice} />
                  <CustomerStatusLabel
                    customerStatus={normalizeCustomerStatus(
                      user.customer_status,
                      user.account_status,
                    )}
                    accountStatus={user.account_status}
                  />
                </div>
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  {PLAN_CATALOG[activePlan].summary}
                </p>
              </div>
              <div className="flex flex-col items-start md:items-end gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setCancelModalOpen(true)}
                  disabled={Boolean(user.canceled_at) && user.auto_renew === false}
                  className="px-3.5 py-2 rounded-lg border border-[#FECACA] dark:border-rose-500/40 bg-[#FEF2F2] dark:bg-rose-500/10 hover:bg-[#FEE2E2] dark:hover:bg-rose-500/20 text-[#B91C1C] dark:text-rose-300 text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  {user.canceled_at && user.auto_renew === false
                    ? 'Kündigung vorgemerkt'
                    : 'Abo kündigen'}
                </button>
                <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                  Zugang bis Monatsende, Datenlöschung nach 30 Tagen
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 pt-5 text-xs">
              <div>
                <p className="text-[#64748B] dark:text-slate-400">Tarif</p>
                <p className="mt-1 font-semibold text-[#0A1F44] dark:text-white">
                  {activePlan} ({formatCurrencyCompact(activePlanPrice)}/Monat)
                </p>
              </div>
              <div>
                <p className="text-[#64748B] dark:text-slate-400">Startdatum</p>
                <p className="mt-1 font-semibold text-[#0A1F44] dark:text-white tabular-nums">
                  {formatDate(user.contract_start || user.created)}
                </p>
              </div>
              <div>
                <p className="text-[#64748B] dark:text-slate-400">Nächste Abbuchung</p>
                <p className="mt-1 font-semibold text-[#0A1F44] dark:text-white tabular-nums">
                  {user.next_billing_date ? formatDate(user.next_billing_date) : '–'}
                </p>
              </div>
              <div>
                <p className="text-[#64748B] dark:text-slate-400">Automatische Verlängerung</p>
                <p className="mt-1 font-semibold text-[#0A1F44] dark:text-white">
                  {user.auto_renew === false ? 'Nein' : 'Ja'}
                </p>
              </div>
              <div>
                <p className="text-[#64748B] dark:text-slate-400">Testphase endet am</p>
                <p className="mt-1 font-semibold text-[#0A1F44] dark:text-white tabular-nums">
                  {formatDate(user.trial_ends_at)}
                </p>
              </div>
            </div>
          </section>

          {/* 2. Zahlungsverlauf */}
          <section className={`${CARD_CLASS} overflow-hidden`}>
            <div className="px-6 py-4 border-b border-[#E5E9F0] dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
                  Zahlungsverlauf
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                  Kopie Ihrer BRUCTA-Abo-Rechnungen inkl. MwSt. und direktem PDF-Download.
                </p>
              </div>
            </div>
            {loading ? (
              <SkeletonRows rows={3} />
            ) : invoices.length === 0 ? (
              <EmptyState
                title="Noch kein Zahlungsverlauf"
                description="Sobald Abrechnungen vorliegen, erscheinen diese hier mit Status und PDF-Download."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F4F6F9] dark:bg-[#111827] border-b border-[#E5E9F0] dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                      <th className="py-3 px-5">Datum</th>
                      <th className="py-3 px-4">Rechnung</th>
                      <th className="py-3 px-4 text-right">Betrag inkl. MwSt.</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-5 text-right">Rechnung PDF</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF0F5] dark:divide-slate-800/70 text-[13px]">
                    {invoices.map((inv) => {
                      const gross =
                        typeof inv.amount_gross === 'number' && inv.amount_gross > 0
                          ? inv.amount_gross
                          : Number(((inv.amount || 0) * 1.19).toFixed(2));
                      return (
                        <tr
                          key={inv.id}
                          className="hover:bg-[#F8FAFC] dark:hover:bg-[#111827] transition-colors"
                        >
                          <td className="py-3.5 px-5 text-xs text-[#334155] dark:text-slate-300 tabular-nums whitespace-nowrap">
                            {formatDate(inv.issued_at || inv.created)}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#0A1F44] dark:text-white">
                            {inv.invoice_number}
                          </td>
                          <td className="py-3.5 px-4 text-right font-semibold text-[#0A1F44] dark:text-white tabular-nums">
                            {formatCurrency(gross)}
                          </td>
                          <td className="py-3.5 px-4">
                            <InvoiceStatusLabel status={inv.status} />
                          </td>
                          <td className="py-3.5 px-5 text-right">
                            {inv.pdf_file ? (
                              <ProtectedDownloadButton
                                record={inv}
                                filename={inv.pdf_file}
                                label="PDF Download"
                                onError={(m) => onNotify(m, 'error')}
                              />
                            ) : (
                              <span className="text-xs text-[#64748B] dark:text-slate-400">–</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 3. Rechnungsadresse + 4. Zahlungsmethode */}
          <form onSubmit={handleSaveBilling} className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <section className={`lg:col-span-6 ${CARD_CLASS} p-6 space-y-4`}>
              <div>
                <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
                  Rechnungsadresse
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                  Angaben für Ihre monatlichen PDF-Rechnungen.
                </p>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-medium text-[#0A1F44] dark:text-slate-200 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={billingSameAsCompany}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setBillingSameAsCompany(checked);
                    if (checked) {
                      setBillingStrasse(profileStrasse);
                      setBillingPlz(profilePlz);
                      setBillingOrt(profileOrt);
                    }
                  }}
                  className="rounded border-slate-300 dark:border-slate-600 accent-[#FF6B00]"
                />
                <span>Rechnungsadresse = Firmenadresse</span>
              </label>

              <div>
                <label htmlFor="bill-strasse" className={LABEL_CLASS}>
                  Straße + Hausnummer
                </label>
                <input
                  id="bill-strasse"
                  maxLength={160}
                  disabled={billingSameAsCompany}
                  value={billingSameAsCompany ? profileStrasse : billingStrasse}
                  onChange={(e) => setBillingStrasse(e.target.value)}
                  placeholder="z. B. Musterstraße 12"
                  className={`${INPUT_CLASS} disabled:opacity-60`}
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="bill-plz" className={LABEL_CLASS}>
                    PLZ
                  </label>
                  <input
                    id="bill-plz"
                    maxLength={20}
                    disabled={billingSameAsCompany}
                    value={billingSameAsCompany ? profilePlz : billingPlz}
                    onChange={(e) => setBillingPlz(e.target.value)}
                    placeholder="10115"
                    className={`${INPUT_CLASS} font-mono disabled:opacity-60`}
                  />
                </div>
                <div className="col-span-2">
                  <label htmlFor="bill-ort" className={LABEL_CLASS}>
                    Ort
                  </label>
                  <input
                    id="bill-ort"
                    maxLength={100}
                    disabled={billingSameAsCompany}
                    value={billingSameAsCompany ? profileOrt : billingOrt}
                    onChange={(e) => setBillingOrt(e.target.value)}
                    placeholder="Berlin"
                    className={`${INPUT_CLASS} disabled:opacity-60`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="bill-email" className={LABEL_CLASS}>
                    Rechnungs-E-Mail
                  </label>
                  <input
                    id="bill-email"
                    type="email"
                    value={rechnungsEmail}
                    onChange={(e) => setRechnungsEmail(e.target.value)}
                    placeholder="buchhaltung@firma.de"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor="bill-ust" className={LABEL_CLASS}>
                    USt-ID / Steuernummer
                  </label>
                  <input
                    id="bill-ust"
                    maxLength={40}
                    value={ustId}
                    onChange={(e) => setUstId(e.target.value)}
                    placeholder="DE123456789"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
              </div>
            </section>

            <section className={`lg:col-span-6 ${CARD_CLASS} p-6 space-y-4`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
                    Zahlungsmethode
                  </h2>
                  <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                    Auswahl SEPA-Lastschrift, Überweisung oder Kreditkarte.
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                    paymentMethodStored
                      ? 'bg-[#DCFCE7] dark:bg-emerald-500/15 text-[#15803D] dark:text-emerald-300'
                      : 'bg-[#EEF2F6] dark:bg-slate-800 text-[#475569] dark:text-slate-300'
                  }`}
                >
                  {paymentMethodStored ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Hinterlegt
                    </>
                  ) : (
                    'Nicht hinterlegt'
                  )}
                </span>
              </div>

              <div>
                <label htmlFor="pay-method-sel" className={LABEL_CLASS}>
                  Zahlungsart
                </label>
                <select
                  id="pay-method-sel"
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethodType)}
                  className={SELECT_CLASS}
                >
                  <option value="SEPA">SEPA-Lastschrift</option>
                  <option value="Überweisung">Überweisung</option>
                  <option value="Kreditkarte">Kreditkarte</option>
                </select>
              </div>

              {payMethod === 'SEPA' && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label htmlFor="sepa-iban" className={LABEL_CLASS}>
                      IBAN *
                    </label>
                    <input
                      id="sepa-iban"
                      maxLength={40}
                      value={iban}
                      onChange={(e) => setIban(e.target.value)}
                      placeholder="DE89 3704 0044 0532 0130 00"
                      className={`${INPUT_CLASS} font-mono uppercase`}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="sepa-holder" className={LABEL_CLASS}>
                        Kontoinhaber *
                      </label>
                      <input
                        id="sepa-holder"
                        maxLength={120}
                        value={kontoinhaber}
                        onChange={(e) => setKontoinhaber(e.target.value)}
                        placeholder={user.company || user.name}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label htmlFor="sepa-date" className={LABEL_CLASS}>
                        SEPA-Mandat erteilt am
                      </label>
                      <input
                        id="sepa-date"
                        type="date"
                        value={sepaMandatAm}
                        onChange={(e) => setSepaMandatAm(e.target.value)}
                        className={`${INPUT_CLASS} font-mono tabular-nums`}
                      />
                    </div>
                  </div>
                  <label className="flex items-start gap-2.5 text-xs text-[#334155] dark:text-slate-300 leading-relaxed cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={sepaMandatAccepted}
                      onChange={(e) => setSepaMandatAccepted(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 dark:border-slate-600 accent-[#FF6B00]"
                    />
                    <span>
                      Ich ermächtige BRUCTA Consulting & Automatisierung, fällige Beträge mittels
                      SEPA-Lastschrift von meinem angegebenen Konto einzuziehen.
                    </span>
                  </label>
                </div>
              )}

              {payMethod !== 'SEPA' && (
                <p className="text-xs text-[#64748B] dark:text-slate-400 rounded-lg bg-[#F4F6F9] dark:bg-[#111827] border border-[#E5E9F0] dark:border-slate-800 p-3.5 leading-relaxed">
                  {payMethod === 'Überweisung'
                    ? 'Sie erhalten jede Monatsrechnung per E-Mail an Ihre hinterlegte Rechnungsadresse zur Überweisung innerhalb von 14 Tagen.'
                    : 'Für Kreditkartenzahlung senden wir Ihnen monatlich einen sicheren Stripe-Zahlungslink direkt im Portal.'}
                </p>
              )}

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button type="submit" disabled={savingBilling} className={PRIMARY_BTN_CLASS}>
                  {savingBilling ? 'Speichert...' : 'Speichern'}
                </button>
                {billingSavedBadge && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#DCFCE7] dark:bg-emerald-500/15 text-[#15803D] dark:text-emerald-300 px-2.5 py-1 text-xs font-semibold">
                    Gespeichert ✓
                  </span>
                )}
              </div>

              <p className="text-[11.5px] text-[#64748B] dark:text-slate-400 inline-flex items-center gap-1.5 pt-1">
                <Lock className="w-3.5 h-3.5 text-[#FF6B00] dark:text-[#FF8A33] shrink-0" />
                <span>Ihre Zahlungsdaten werden DSGVO-konform in Deutschland gespeichert.</span>
              </p>
            </section>
          </form>

          {/* Tarife Vergleich */}
          <section
            className={`${CARD_CLASS} divide-y divide-[#EDF0F5] dark:divide-slate-800/80 overflow-hidden`}
          >
            <div className="px-6 py-4">
              <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
                Verfügbare Tarife
              </h2>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                Tarifwechsel werden direkt durch das BRUCTA Team bestätigt.
              </p>
            </div>
            {(['STANDALONE', 'COMPLETE', 'TEAM'] as PlanName[]).map((planKey) => {
              const item = PLAN_CATALOG[planKey];
              const isCurrent = activePlan === planKey;
              return (
                <div
                  key={planKey}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0">
                    <TariffBadge plan={planKey} price={item.price} />
                    <p className="text-xs text-[#64748B] dark:text-slate-400">{item.summary}</p>
                  </div>
                  {isCurrent ? (
                    <span className="inline-flex items-center rounded-md bg-[#DCFCE7] dark:bg-emerald-500/15 text-[#15803D] dark:text-emerald-300 px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0">
                      Aktiver Tarif
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleRequestPlanChange(planKey)}
                      className={SECONDARY_BTN_CLASS}
                    >
                      Wechsel anfragen
                    </button>
                  )}
                </div>
              );
            })}
          </section>
        </div>
      )}

      {/* ==================== PROFIL / EINSTELLUNGEN ==================== */}
      {activeTab === 'profile' && (
        <div className="space-y-5 max-w-2xl">
          <div>
            <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
              Profil / Einstellungen
            </h1>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
              Firmen- und Kontaktdaten für Ihr BRUCTA Kundenkonto ({customerCode}).
            </p>
          </div>

          <section className={`${CARD_CLASS} p-6`}>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prof-company" className={LABEL_CLASS}>
                    Firma
                  </label>
                  <input
                    id="prof-company"
                    type="text"
                    maxLength={140}
                    value={profileCompany}
                    onChange={(e) => setProfileCompany(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor="prof-name" className={LABEL_CLASS}>
                    Ansprechpartner *
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    required
                    maxLength={120}
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prof-email" className={LABEL_CLASS}>
                    E-Mail
                  </label>
                  <input
                    id="prof-email"
                    type="email"
                    readOnly
                    value={user.email}
                    className={`${INPUT_CLASS} opacity-75 cursor-not-allowed`}
                  />
                </div>
                <div>
                  <label htmlFor="prof-phone" className={LABEL_CLASS}>
                    Telefon
                  </label>
                  <input
                    id="prof-phone"
                    type="tel"
                    maxLength={40}
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="prof-strasse" className={LABEL_CLASS}>
                  Straße
                </label>
                <input
                  id="prof-strasse"
                  type="text"
                  maxLength={160}
                  value={profileStrasse}
                  onChange={(e) => setProfileStrasse(e.target.value)}
                  placeholder="Straße + Hausnummer"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="prof-plz" className={LABEL_CLASS}>
                    PLZ
                  </label>
                  <input
                    id="prof-plz"
                    type="text"
                    maxLength={20}
                    value={profilePlz}
                    onChange={(e) => setProfilePlz(e.target.value)}
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
                <div className="col-span-2">
                  <label htmlFor="prof-ort" className={LABEL_CLASS}>
                    Ort
                  </label>
                  <input
                    id="prof-ort"
                    type="text"
                    maxLength={100}
                    value={profileOrt}
                    onChange={(e) => setProfileOrt(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button type="submit" disabled={savingProfile} className={PRIMARY_BTN_CLASS}>
                  {savingProfile ? 'Speichert...' : 'Speichern'}
                </button>
                {profileSavedBadge && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#DCFCE7] dark:bg-emerald-500/15 text-[#15803D] dark:text-emerald-300 px-2.5 py-1 text-xs font-semibold">
                    Gespeichert ✓
                  </span>
                )}
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Order Detail Modal */}
      <Modal
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={selectedOrder?.title || 'Auftragsdetails'}
        subtitle={
          selectedOrder
            ? [selectedOrder.service_type, selectedOrder.property_name].filter(Boolean).join(' · ')
            : undefined
        }
        maxWidthClass="max-w-xl"
      >
        {selectedOrder && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <p className="text-[#64748B] dark:text-slate-400">Status</p>
                <div className="mt-1.5">
                  <OrderStatusLabel status={selectedOrder.status} />
                </div>
              </div>
              <div>
                <p className="text-[#64748B] dark:text-slate-400">Fortschritt</p>
                <div className="mt-1.5">
                  <ProgressBar value={selectedOrder.progress} className="w-36" />
                </div>
              </div>
              <div>
                <p className="text-[#64748B] dark:text-slate-400">Termin</p>
                <p className="mt-1 font-semibold text-[#0A1F44] dark:text-slate-200 tabular-nums">
                  {selectedOrder.scheduled_at ? formatDateTime(selectedOrder.scheduled_at) : '–'}
                </p>
              </div>
              <div>
                <p className="text-[#64748B] dark:text-slate-400">Zuständig</p>
                <p className="mt-1 font-semibold text-[#0A1F44] dark:text-slate-200">
                  {selectedOrder.assigned_to || 'BRUCTA Team'}
                </p>
              </div>
              <div>
                <p className="text-[#64748B] dark:text-slate-400">Betrag</p>
                <p className="mt-1 font-semibold text-[#0A1F44] dark:text-slate-200 tabular-nums">
                  {selectedOrder.amount ? formatCurrency(selectedOrder.amount) : '–'}
                </p>
              </div>
            </div>

            {selectedOrder.notes && (
              <div className="pt-4 border-t border-[#EDF0F5] dark:border-slate-800">
                <p className="text-xs text-[#64748B] dark:text-slate-400 mb-1.5">
                  Notizen & Protokoll
                </p>
                <p className="text-sm text-[#0F172A] dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {selectedOrder.notes}
                </p>
              </div>
            )}

            {orderPhotoUrls.length > 0 && (
              <div className="pt-4 border-t border-[#EDF0F5] dark:border-slate-800">
                <p className="text-xs text-[#64748B] dark:text-slate-400 mb-2.5">Fotos</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {orderPhotoUrls.map((url, idx) => (
                    <a
                      key={idx}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block aspect-4/3 rounded-lg overflow-hidden bg-[#F1F5F9] dark:bg-slate-900 border border-[#E5E9F0] dark:border-slate-800"
                    >
                      <img
                        src={url}
                        alt={`Protokollfoto ${idx + 1} zu ${selectedOrder.title}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Abo Cancel Confirmation Modal */}
      <Modal
        open={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        title="Abo kündigen"
        subtitle={`${activePlan} (${formatCurrencyCompact(activePlanPrice)} / Monat)`}
      >
        <div className="space-y-4">
          <p className="text-sm text-[#334155] dark:text-slate-300 leading-relaxed">
            Möchten Sie die automatische Verlängerung Ihres Abonnements beenden?
          </p>
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400 rounded-lg bg-[#F4F6F9] dark:bg-[#111827] border border-[#E5E9F0] dark:border-slate-800 p-3.5">
            Zugang bis Monatsende, Datenlöschung nach 30 Tagen.
          </p>
          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setCancelModalOpen(false)}
              className={SECONDARY_BTN_CLASS}
            >
              Behalten
            </button>
            <button
              type="button"
              onClick={handleCancelAbo}
              disabled={cancelingAbo}
              className="inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs sm:text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {cancelingAbo ? 'Wird übermittelt...' : 'Kündigung bestätigen'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Invoice Payment Modal */}
      <Modal
        open={Boolean(paymentInvoice)}
        onClose={() => {
          setPaymentInvoice(null);
          setPaymentReference('');
        }}
        title={paymentInvoice ? `Rechnung ${paymentInvoice.invoice_number}` : 'Zahlung'}
        subtitle={
          paymentInvoice
            ? `${formatCurrency(paymentInvoice.amount_gross ?? paymentInvoice.amount)} · ${formatRelativeDue(paymentInvoice.due_at)}`
            : undefined
        }
      >
        {paymentInvoice && (
          <div className="space-y-5">
            {safePayUrl && (
              <div className="pb-5 border-b border-[#EDF0F5] dark:border-slate-800">
                <p className="text-xs text-[#334155] dark:text-slate-300 leading-relaxed mb-3">
                  Für diese Rechnung ist ein externer Zahlungslink hinterlegt.
                </p>
                <a
                  href={safePayUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={PRIMARY_BTN_CLASS}
                >
                  <span>Zur Online-Zahlung</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}

            <form onSubmit={handleSubmitPaymentNotice} className="space-y-4">
              <p className="text-xs text-[#64748B] dark:text-slate-400 leading-relaxed">
                {safePayUrl
                  ? 'Alternativ per Überweisung bezahlt? Melde uns hier die Referenz, damit wir den Zahlungseingang prüfen können.'
                  : 'Bitte überweise den offenen Betrag unter Angabe der Rechnungsnummer und sende uns optional deine Überweisungsreferenz.'}
              </p>
              <div>
                <label htmlFor="pay-ref" className={LABEL_CLASS}>
                  Verwendungszweck / Referenz (optional)
                </label>
                <input
                  id="pay-ref"
                  type="text"
                  maxLength={120}
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder={paymentInvoice.invoice_number}
                  className={INPUT_CLASS}
                />
              </div>
              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setPaymentInvoice(null)}
                  className={SECONDARY_BTN_CLASS}
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={sendingPaymentNote}
                  className={safePayUrl ? SECONDARY_BTN_CLASS : PRIMARY_BTN_CLASS}
                >
                  {sendingPaymentNote ? 'Wird gesendet...' : 'Zahlungshinweis senden'}
                </button>
              </div>
            </form>
          </div>
        )}
      </Modal>
    </WorkspaceShell>
  );
}
