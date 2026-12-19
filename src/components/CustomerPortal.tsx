import {useCallback, useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  FolderOpen,
  LayoutGrid,
  Mail,
  Receipt,
  RefreshCw,
  Search,
  Send,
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
  pb,
  safeExternalUrl,
} from '../lib/pocketbase';
import {
  CARD_CLASS,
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

  // Messages
  const [draftMessage, setDraftMessage] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Profile / billing form
  const [profileName, setProfileName] = useState(user.name);
  const [profileCompany, setProfileCompany] = useState(user.company || '');
  const [profilePhone, setProfilePhone] = useState(user.phone || '');
  const [paymentMethodLabel, setPaymentMethodLabel] = useState(user.payment_method_label || '');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    setProfileName(user.name);
    setProfileCompany(user.company || '');
    setProfilePhone(user.phone || '');
    setPaymentMethodLabel(user.payment_method_label || '');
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
    () => invoices.filter((i) => i.status === 'open' || i.status === 'overdue'),
    [invoices],
  );
  const unpaidTotal = useMemo(
    () => unpaidInvoices.reduce((sum, inv) => sum + (Number(inv.amount) || 0), 0),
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
        ? `Zahlungshinweis zu Rechnung ${paymentInvoice.invoice_number} (${formatCurrency(paymentInvoice.amount)}): Überweisung veranlasst. Referenz: ${ref}`
        : `Zahlungshinweis zu Rechnung ${paymentInvoice.invoice_number} (${formatCurrency(paymentInvoice.amount)}): Bitte Zahlungseingang prüfen.`;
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
      onNotify('Bitte einen Namen eingeben.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await pb.collection('users').update<PortalUser>(user.id, {
        name: trimmedName.slice(0, 120),
        company: profileCompany.trim().slice(0, 140),
        phone: profilePhone.trim().slice(0, 40),
        payment_method_label: paymentMethodLabel.trim().slice(0, 80),
      });
      onUserUpdated({
        ...user,
        name: updated.name || trimmedName,
        company: updated.company,
        phone: updated.phone,
        payment_method_label: updated.payment_method_label,
      });
      onNotify('Daten wurden gespeichert.', 'success');
    } catch (err) {
      onNotify(getErrorMessage(err, 'Änderungen konnten nicht gespeichert werden.'), 'error');
    } finally {
      setSavingProfile(false);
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
  ];

  const firstName = user.name.split(' ')[0] || user.name;
  const activePlan = user.plan || 'KOMPLETT';
  const activePlanPrice =
    typeof user.plan_price === 'number' && user.plan_price > 0
      ? user.plan_price
      : PLAN_CATALOG[activePlan].price;
  const customerCode = formatCustomerCode(user.customer_number, user.id);
  const safePayUrl = safeExternalUrl(paymentInvoice?.payment_url);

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
              tone="amber"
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
              tone="peach"
              icon={<Clock className="w-5 h-5" />}
              subtext={
                nextDueInvoice ? (
                  <span
                    className={
                      nextDueInvoice.status === 'overdue'
                        ? 'font-semibold text-[#DC2626] dark:text-rose-400'
                        : 'font-semibold text-amber-700 dark:text-amber-300'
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
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] dark:text-sky-400 hover:underline"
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
                      className="w-full text-left px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAFC] dark:hover:bg-[#0E2748]/50 transition-colors"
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
                    className="text-xs font-semibold text-[#2563EB] dark:text-sky-400 hover:underline"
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
                        {formatCurrency(nextDueInvoice.amount)}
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
                    className="text-xs font-semibold text-[#2563EB] dark:text-sky-400 hover:underline"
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
                          className="w-full text-left px-5 py-3.5 hover:bg-[#F8FAFC] dark:hover:bg-[#0E2748]/50 transition-colors"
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
                      orderFilter === value
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30'
                        : 'border-transparent text-[#475569] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800'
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
                  className="w-full rounded-lg bg-white dark:bg-[#061325] border border-[#DCE2EC] dark:border-slate-700/80 pl-8 pr-3 py-2 text-xs text-[#0F172A] dark:text-white placeholder:text-[#94A3B8] focus:border-[#F59E0B] focus:outline-none"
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
                    <tr className="bg-[#F4F6F9] dark:bg-[#07182E] border-b border-[#E5E9F0] dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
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
                        className="hover:bg-[#F8FAFC] dark:hover:bg-[#0E2748]/50 transition-colors"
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
                  ['paid', 'Bezahlt'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setInvoiceFilter(value)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                    invoiceFilter === value
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30'
                      : 'border-transparent text-[#475569] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800'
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
                    <tr className="bg-[#F4F6F9] dark:bg-[#07182E] border-b border-[#E5E9F0] dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                      <th className="py-3 px-4">Nummer</th>
                      <th className="py-3 px-4">Beschreibung</th>
                      <th className="py-3 px-4">Fällig am</th>
                      <th className="py-3 px-4 text-right">Betrag</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Aktion</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF0F5] dark:divide-slate-800/70 text-[13px]">
                    {filteredInvoices.map((inv) => (
                      <tr
                        key={inv.id}
                        className="hover:bg-[#F8FAFC] dark:hover:bg-[#0E2748]/50 transition-colors"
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
                          {formatCurrency(inv.amount)}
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
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#F59E0B] hover:bg-[#D97706] text-slate-950 transition-colors whitespace-nowrap"
                              >
                                Bezahlen
                              </button>
                            )}
                          </div>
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
                        docCategory === cat
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30'
                          : 'border-transparent text-[#475569] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800'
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
                  className="w-full rounded-lg bg-white dark:bg-[#061325] border border-[#DCE2EC] dark:border-slate-700/80 pl-8 pr-3 py-2 text-xs text-[#0F172A] dark:text-white placeholder:text-[#94A3B8] focus:border-[#F59E0B] focus:outline-none"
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
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAFC] dark:hover:bg-[#0E2748]/50 transition-colors"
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
            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4 bg-[#F4F6F9]/50 dark:bg-[#051224]/40">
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
                            ? 'bg-[#0A1F44] dark:bg-[#F59E0B] text-white dark:text-slate-950 rounded-br-sm'
                            : 'bg-white dark:bg-[#0E2748] border border-[#E5E9F0] dark:border-slate-700 text-[#0F172A] dark:text-slate-100 rounded-bl-sm'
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
              className="p-3.5 border-t border-[#E5E9F0] dark:border-slate-800 bg-white dark:bg-[#0A203C] flex items-center gap-2.5 shrink-0"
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

      {activeTab === 'billing' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
              Abo & Zahlung
            </h1>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
              {activePlan} · {formatCurrencyCompact(activePlanPrice)} / Monat · Monatlich kündbar
              {user.next_billing_date
                ? ` · Nächste Abbuchung: ${formatDate(user.next_billing_date)}`
                : ''}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <section className={`lg:col-span-6 ${CARD_CLASS} p-6`}>
              <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
                Konto- & Zahlungsangaben
              </h2>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                Hinterlege Kontaktdaten und deine bevorzugte Zahlungsart als Referenz.
              </p>

              <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="prof-name" className={LABEL_CLASS}>
                    Name
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    maxLength={120}
                    required
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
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
                <div>
                  <label htmlFor="prof-pay" className={LABEL_CLASS}>
                    Zahlungsmethode (Hinweis, z. B. SEPA-Lastschrift)
                  </label>
                  <input
                    id="prof-pay"
                    type="text"
                    maxLength={80}
                    value={paymentMethodLabel}
                    onChange={(e) => setPaymentMethodLabel(e.target.value)}
                    placeholder="z. B. SEPA-Überweisung"
                    className={INPUT_CLASS}
                  />
                </div>
                <button type="submit" disabled={savingProfile} className={PRIMARY_BTN_CLASS}>
                  {savingProfile ? 'Wird gespeichert...' : 'Änderungen speichern'}
                </button>
              </form>
            </section>

            <section
              className={`lg:col-span-6 ${CARD_CLASS} divide-y divide-[#EDF0F5] dark:divide-slate-800/80 overflow-hidden`}
            >
              <div className="px-6 py-4">
                <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
                  Verfügbare Tarife
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                  Tarifwechsel werden direkt durch das BRUCTA Team bestätigt.
                </p>
              </div>
              {(['STARTER', 'KOMPLETT', 'PRO'] as PlanName[]).map((planKey) => {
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
            ? `${formatCurrency(paymentInvoice.amount)} · ${formatRelativeDue(paymentInvoice.due_at)}`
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
