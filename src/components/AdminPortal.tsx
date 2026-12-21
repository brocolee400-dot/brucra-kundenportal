import {useCallback, useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BarChart3,
  Bell,
  Blocks,
  Briefcase,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Clock,
  Download,
  Euro,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  FolderOpen,
  Hourglass,
  LayoutGrid,
  List,
  LogOut,
  Mail,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  PLAN_CATALOG,
  type AdminTab,
  type AuthSession,
  type CustomerModuleFlags,
  type ModuleDefinition,
  type PlanModuleMap,
  type PortalApp,
  type CustomerStatus,
  type DocumentCategory,
  type DocumentRecord,
  type ExpenseRecord,
  type InvoiceRecord,
  type InvoiceStatus,
  type MessageChannel,
  type MessageRecord,
  type OrderRecord,
  type OrderStatus,
  type PaymentStatus,
  type PlanName,
  type PortalUser,
  type ThemeMode,
  type ToastMessage,
} from '../types/portal';
import {
  downloadCsv,
  formatCurrency,
  formatCurrencyCompact,
  formatCustomerCode,
  formatDate,
  formatDateTime,
  formatSmartActivity,
  getErrorMessage,
  normalizeCustomerStatus,
  normalizePlan,
  normalizeRole,
  pb,
  safeExternalUrl,
} from '../lib/pocketbase';
import {
  CARD_CLASS,
  CustomerStatusLabel,
  EmptyState,
  ICON_BTN_CLASS,
  INPUT_CLASS,
  InitialsAvatar,
  InvoiceStatusLabel,
  KpiCard,
  LABEL_CLASS,
  NAVY_BTN_CLASS,
  OrderStatusLabel,
  PaymentStatusLabel,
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
import {
  CustomerDetailModal,
  CustomerModal,
  DocumentModal,
  ExpenseModal,
  InvoiceModal,
  OrderModal,
} from './AdminModals';
import {AdminSettingsPage} from './AdminSettingsPage';
import {AdminModulesPage, AppModulesFloatingCard} from './AdminModulesPage';
import {
  loadCustomerModules,
  loadModulesCatalog,
  loadPlanModules,
  PORTAL_APPS,
  saveModulesCatalog,
  savePlanModules,
  syncCustomerModulesToPocketBase,
} from '../lib/modules';

interface AdminPortalProps {
  session: AuthSession;
  theme: ThemeMode;
  onThemeChange: (next: ThemeMode) => void;
  onLogout: () => void;
  onNotify: (text: string, tone?: ToastMessage['tone']) => void;
}

const TAB_TITLES: Record<AdminTab, string> = {
  dashboard: 'Übersicht',
  customers: 'Kunden',
  trials: 'Testphasen',
  orders: 'Aufträge',
  invoices: 'Rechnungen',
  plans: 'Pakete & Tarife',
  modules: 'Module',
  documents: 'Dokumente',
  messages: 'Nachrichten',
  finance: 'Finanzen',
  settings: 'Einstellungen',
};

type CustomerSegment = 'all' | 'active' | 'trial' | 'overdue' | 'canceled';
type CustomerSort = 'newest' | 'oldest' | 'name_asc' | 'name_desc';

export function AdminPortal({
  session,
  theme,
  onThemeChange,
  onLogout,
  onNotify,
}: AdminPortalProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [loading, setLoading] = useState(true);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);

  const [allCustomers, setAllCustomers] = useState<PortalUser[]>([]);
  const [allOrders, setAllOrders] = useState<OrderRecord[]>([]);
  const [allInvoices, setAllInvoices] = useState<InvoiceRecord[]>([]);
  const [allDocuments, setAllDocuments] = useState<DocumentRecord[]>([]);
  const [allMessages, setAllMessages] = useState<MessageRecord[]>([]);
  const [allExpenses, setAllExpenses] = useState<ExpenseRecord[]>([]);

  // App & Tenant Switcher state (Portal-Admin sees ALL Apps & ALL Tenants)
  const [modulesCatalog, setModulesCatalog] = useState<ModuleDefinition[]>(() =>
    loadModulesCatalog(),
  );
  const [planModules, setPlanModules] = useState<PlanModuleMap>(() =>
    loadPlanModules(loadModulesCatalog()),
  );
  const [floatingModulesApp, setFloatingModulesApp] = useState<PortalApp | null>(null);
  const [savingFloatingModules, setSavingFloatingModules] = useState(false);

  const [activeApp, setActiveApp] = useState<PortalApp>(() => {
    try {
      const saved = window.localStorage.getItem('bructa_active_app');
      if (
        saved === 'Hausmeister Pro' ||
        saved === 'BauStimme' ||
        saved === 'Portal' ||
        saved === 'Automatisierung'
      ) {
        return saved;
      }
    } catch {
      // Ignore storage restrictions
    }
    return 'Hausmeister Pro';
  });
  const [activeTenantId, setActiveTenantId] = useState<string>('all');

  useEffect(() => {
    try {
      window.localStorage.setItem('bructa_active_app', activeApp);
    } catch {
      // Ignore storage restrictions
    }
  }, [activeApp]);

  function normalizeRecordApp(record: unknown): PortalApp {
    if (!record || typeof record !== 'object') return 'Hausmeister Pro';
    const obj = record as Record<string, unknown>;
    const raw =
      typeof obj.app === 'string'
        ? obj.app
        : typeof obj.product === 'string'
          ? obj.product
          : typeof obj.app_name === 'string'
            ? obj.app_name
            : '';
    const norm = raw.trim().toLowerCase();
    if (!norm) return 'Hausmeister Pro';
    if (norm.includes('baustimme')) return 'BauStimme';
    if (norm.includes('automatisierung') || norm.includes('automation')) return 'Automatisierung';
    if (norm === 'portal' || norm.includes('bructa portal')) return 'Portal';
    return 'Hausmeister Pro';
  }

  const appCustomers = useMemo(
    () => allCustomers.filter((c) => normalizeRecordApp(c) === activeApp),
    [allCustomers, activeApp],
  );

  // If tenant no longer belongs to selected app, reset to 'all'
  useEffect(() => {
    if (activeTenantId !== 'all' && !appCustomers.some((c) => c.id === activeTenantId)) {
      setActiveTenantId('all');
    }
  }, [activeTenantId, appCustomers]);

  const customers = useMemo(
    () =>
      activeTenantId === 'all'
        ? appCustomers
        : appCustomers.filter((c) => c.id === activeTenantId),
    [appCustomers, activeTenantId],
  );
  const scopedCustomerIds = useMemo(() => new Set(customers.map((c) => c.id)), [customers]);
  const orders = useMemo(
    () => allOrders.filter((o) => scopedCustomerIds.has(o.customer)),
    [allOrders, scopedCustomerIds],
  );
  const invoices = useMemo(
    () => allInvoices.filter((i) => scopedCustomerIds.has(i.customer)),
    [allInvoices, scopedCustomerIds],
  );
  const documents = useMemo(
    () => allDocuments.filter((d) => scopedCustomerIds.has(d.customer)),
    [allDocuments, scopedCustomerIds],
  );
  const messages = useMemo(
    () => allMessages.filter((m) => scopedCustomerIds.has(m.customer)),
    [allMessages, scopedCustomerIds],
  );
  const expenses = useMemo(
    () =>
      activeTenantId !== 'all'
        ? []
        : allExpenses.filter((e) => normalizeRecordApp(e) === activeApp),
    [allExpenses, activeApp, activeTenantId],
  );

  const activeTenantRecord = useMemo(
    () => (activeTenantId === 'all' ? null : appCustomers.find((c) => c.id === activeTenantId) || null),
    [appCustomers, activeTenantId],
  );
  const activeTenantLabel = activeTenantRecord
    ? activeTenantRecord.company || activeTenantRecord.name || activeTenantRecord.email
    : 'Alle';
  const adminDisplayName =
    session.user.name?.trim() || session.user.email?.split('@')[0]?.trim() || 'Administrator';

  // Filters
  const [globalSearch, setGlobalSearch] = useState('');
  const [customerSegment, setCustomerSegment] = useState<CustomerSegment>('all');
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerPlanFilter, setCustomerPlanFilter] = useState<'all' | PlanName>('all');
  const [customerStatusFilter, setCustomerStatusFilter] = useState<'all' | CustomerStatus>('all');
  const [customerPayFilter, setCustomerPayFilter] = useState<'all' | PaymentStatus>('all');
  const [customerSort, setCustomerSort] = useState<CustomerSort>('newest');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [compactRows, setCompactRows] = useState(false);
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState({
    contact: true,
    tenant: true,
    activity: true,
    created: true,
  });
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);

  // Other views
  const [orderSearch, setOrderSearch] = useState('');
  const [orderView, setOrderView] = useState<'kanban' | 'list'>('kanban');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [invoiceFilter, setInvoiceFilter] = useState<'all' | InvoiceStatus>('all');
  const [docSearch, setDocSearch] = useState('');
  const [docCategory, setDocCategory] = useState<'all' | DocumentCategory>('all');
  const [chatSearch, setChatSearch] = useState('');
  const [activeChatCustomerId, setActiveChatCustomerId] = useState<string>('');
  const [replyBody, setReplyBody] = useState('');
  const [replyChannel, setReplyChannel] = useState<MessageChannel>('Portal');
  const [sendingReply, setSendingReply] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Modals
  const [detailCustomer, setDetailCustomer] = useState<PortalUser | null>(null);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<PortalUser | null>(null);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<OrderRecord | null>(null);
  const [defaultModalCustomerId, setDefaultModalCustomerId] = useState<string | undefined>(undefined);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<InvoiceRecord | null>(null);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [documentModalOpen, setDocumentModalOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const errors: string[] = [];

    const [usersRes, ordersRes, invoicesRes, docsRes, msgsRes, expRes] = await Promise.allSettled([
      pb.collection('users').getList<PortalUser>(1, 500, {sort: '-created'}),
      pb.collection('orders').getList<OrderRecord>(1, 300, {sort: '-created', expand: 'customer'}),
      pb.collection('invoices').getList<InvoiceRecord>(1, 300, {sort: '-created', expand: 'customer'}),
      pb.collection('documents').getList<DocumentRecord>(1, 300, {sort: '-created', expand: 'customer'}),
      pb.collection('messages').getList<MessageRecord>(1, 500, {sort: 'created', expand: 'customer'}),
      pb.collection('expenses').getList<ExpenseRecord>(1, 300, {sort: '-incurred_at'}),
    ]);

    if (usersRes.status === 'fulfilled') {
      setAllCustomers(usersRes.value.items.filter((u) => normalizeRole(u.role) !== 'admin'));
    } else {
      errors.push(`Kunden: ${getErrorMessage(usersRes.reason)}`);
    }

    if (ordersRes.status === 'fulfilled') setAllOrders(ordersRes.value.items);
    else errors.push(`Aufträge: ${getErrorMessage(ordersRes.reason)}`);

    if (invoicesRes.status === 'fulfilled') setAllInvoices(invoicesRes.value.items);
    else errors.push(`Rechnungen: ${getErrorMessage(invoicesRes.reason)}`);

    if (docsRes.status === 'fulfilled') setAllDocuments(docsRes.value.items);
    else errors.push(`Dokumente: ${getErrorMessage(docsRes.reason)}`);

    if (msgsRes.status === 'fulfilled') setAllMessages(msgsRes.value.items);
    else errors.push(`Nachrichten: ${getErrorMessage(msgsRes.reason)}`);

    if (expRes.status === 'fulfilled') setAllExpenses(expRes.value.items);
    else errors.push(`Ausgaben: ${getErrorMessage(expRes.reason)}`);

    setLoadErrors(errors);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Realtime messages inbox
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => Promise<void>) | undefined;

    pb.collection('messages')
      .subscribe<MessageRecord>('*', (e) => {
        if (!active) return;
        setAllMessages((prev) => {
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
  }, []);

  // Close row/view popovers on outside click or Escape
  useEffect(() => {
    if (!openRowMenuId && !viewMenuOpen) return;
    function closeMenus() {
      setOpenRowMenuId(null);
      setViewMenuOpen(false);
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') closeMenus();
    }
    window.addEventListener('click', closeMenus);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('click', closeMenus);
      window.removeEventListener('keydown', handleKey);
    };
  }, [openRowMenuId, viewMenuOpen]);

  const customerMap = useMemo(() => {
    const map = new Map<string, PortalUser>();
    for (const c of customers) map.set(c.id, c);
    return map;
  }, [customers]);

  function getCustomerLabel(id: string, expanded?: PortalUser): string {
    const c = expanded || customerMap.get(id);
    if (!c) return 'Unbekannter Kunde';
    return c.company || c.name || c.email || 'Kunde';
  }

  // Per-customer invoice payment summary
  const customerPaySummary = useMemo(() => {
    const map = new Map<
      string,
      {invStatus: InvoiceStatus; payStatus: PaymentStatus; openCount: number; openAmount: number}
    >();
    for (const inv of invoices) {
      if (inv.status === 'paid') continue;
      const prev = map.get(inv.customer);
      let nextInvStatus: InvoiceStatus = inv.status;
      if (prev) {
        if (prev.invStatus === 'failed' || inv.status === 'failed') nextInvStatus = 'failed';
        else if (prev.invStatus === 'overdue' || inv.status === 'overdue') nextInvStatus = 'overdue';
        else nextInvStatus = 'open';
      }
      const nextPayStatus: PaymentStatus =
        nextInvStatus === 'failed' ? 'Fehlgeschlagen' : 'Offen';
      map.set(inv.customer, {
        invStatus: nextInvStatus,
        payStatus: nextPayStatus,
        openCount: (prev?.openCount || 0) + 1,
        openAmount: (prev?.openAmount || 0) + (Number(inv.amount) || 0),
      });
    }
    return map;
  }, [invoices]);

  function resolveCustomerPaymentStatus(c: PortalUser): PaymentStatus {
    if (c.payment_status) return c.payment_status;
    return customerPaySummary.get(c.id)?.payStatus || 'Bezahlt';
  }

  // Metrics
  const nowMs = Date.now();
  const currentMonth = new Date().getMonth();
  const currentYear = new Date().getFullYear();

  const activeCustomers = useMemo(
    () =>
      customers.filter(
        (c) => normalizeCustomerStatus(c.customer_status, c.account_status) === 'Aktiv',
      ),
    [customers],
  );
  const trialCustomers = useMemo(
    () =>
      customers.filter(
        (c) => normalizeCustomerStatus(c.customer_status, c.account_status) === 'Testphase',
      ),
    [customers],
  );
  const expiredTrialCustomers = useMemo(
    () =>
      trialCustomers.filter((c) => {
        if (!c.trial_ends_at) return false;
        const ts = new Date(c.trial_ends_at).getTime();
        return !Number.isNaN(ts) && ts < nowMs;
      }),
    [trialCustomers, nowMs],
  );
  const overdueStatusCustomers = useMemo(
    () =>
      customers.filter(
        (c) => normalizeCustomerStatus(c.customer_status, c.account_status) === 'Überfällig',
      ),
    [customers],
  );
  const canceledCustomers = useMemo(
    () =>
      customers.filter(
        (c) => normalizeCustomerStatus(c.customer_status, c.account_status) === 'Gekündigt',
      ),
    [customers],
  );
  const newCustomersThisMonth = useMemo(
    () =>
      customers.filter((c) => {
        const d = new Date(c.created);
        return d.getFullYear() === currentYear && d.getMonth() === currentMonth;
      }),
    [customers, currentYear, currentMonth],
  );

  const openOrders = useMemo(() => orders.filter((o) => o.status !== 'completed'), [orders]);
  const paidInvoices = useMemo(() => invoices.filter((i) => i.status === 'paid'), [invoices]);
  const overdueInvoices = useMemo(
    () => invoices.filter((i) => i.status === 'overdue' || i.status === 'failed'),
    [invoices],
  );
  const unpaidInvoices = useMemo(
    () => invoices.filter((i) => i.status !== 'paid'),
    [invoices],
  );
  const totalRevenue = useMemo(
    () => paidInvoices.reduce((s, i) => s + (Number(i.amount) || 0), 0),
    [paidInvoices],
  );
  const mrrRevenue = useMemo(
    () =>
      activeCustomers.reduce((sum, c) => {
        const plan = normalizePlan(c.plan);
        const price =
          typeof c.plan_price === 'number' && c.plan_price > 0
            ? c.plan_price
            : PLAN_CATALOG[plan].price;
        return sum + price;
      }, 0),
    [activeCustomers],
  );
  const overdueAmount = useMemo(
    () => overdueInvoices.reduce((s, i) => s + (Number(i.amount) || 0), 0),
    [overdueInvoices],
  );
  const totalExpenses = useMemo(
    () => expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0),
    [expenses],
  );
  const totalOpenAmount = useMemo(
    () => unpaidInvoices.reduce((s, i) => s + (Number(i.amount) || 0), 0),
    [unpaidInvoices],
  );
  const totalUnreadMessages = useMemo(
    () => messages.filter((m) => m.sender_role === 'customer' && !m.read_by_admin).length,
    [messages],
  );
  const openInquiriesCount = useMemo(() => {
    const map = new Map<string, MessageRecord>();
    for (const m of messages) map.set(m.customer, m);
    let count = 0;
    for (const last of map.values()) {
      if (last.sender_role === 'customer') count++;
    }
    return count;
  }, [messages]);

  // 6-month finance chart series
  const monthlySeries = useMemo(() => {
    const now = new Date();
    const months: Array<{key: string; label: string; income: number; expense: number}> = [];
    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = new Intl.DateTimeFormat('de-DE', {month: 'short'}).format(d);
      months.push({key, label, income: 0, expense: 0});
    }
    const index = new Map(months.map((m) => [m.key, m]));
    for (const inv of paidInvoices) {
      const d = new Date(inv.paid_at || inv.issued_at || inv.created);
      if (Number.isNaN(d.getTime())) continue;
      const bucket = index.get(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      if (bucket) bucket.income += Number(inv.amount) || 0;
    }
    for (const exp of expenses) {
      const d = new Date(exp.incurred_at || exp.created);
      if (Number.isNaN(d.getTime())) continue;
      const bucket = index.get(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      if (bucket) bucket.expense += Number(exp.amount) || 0;
    }
    return months;
  }, [paidInvoices, expenses]);

  const chartMax = useMemo(() => {
    const maxVal = monthlySeries.reduce((m, b) => Math.max(m, b.income, b.expense), 0);
    return maxVal > 0 ? maxVal : 1;
  }, [monthlySeries]);

  function handleGlobalSearch(val: string) {
    setGlobalSearch(val);
    setCustomerSearch(val);
    setPage(1);
    if (val.trim() && activeTab !== 'customers' && activeTab !== 'orders' && activeTab !== 'invoices') {
      setActiveTab('customers');
    }
  }

  // Filtered & sorted customers
  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    const list = customers.filter((c) => {
      const cStatus = normalizeCustomerStatus(c.customer_status, c.account_status);
      if (customerSegment === 'active' && cStatus !== 'Aktiv') return false;
      if (customerSegment === 'trial' && cStatus !== 'Testphase') return false;
      if (customerSegment === 'overdue' && cStatus !== 'Überfällig') return false;
      if (customerSegment === 'canceled' && cStatus !== 'Gekündigt') return false;

      if (customerStatusFilter !== 'all' && cStatus !== customerStatusFilter) return false;

      const plan = normalizePlan(c.plan);
      if (customerPlanFilter !== 'all' && plan !== customerPlanFilter) return false;

      const payStatus = resolveCustomerPaymentStatus(c);
      if (customerPayFilter !== 'all' && payStatus !== customerPayFilter) return false;

      if (!q) return true;
      const code = formatCustomerCode(c.customer_number, c.id).toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (c.company || '').toLowerCase().includes(q) ||
        (c.tenant_slug || '').toLowerCase().includes(q) ||
        code.includes(q) ||
        (c.customer_number || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (customerSort === 'oldest') {
        return new Date(a.created).getTime() - new Date(b.created).getTime();
      }
      if (customerSort === 'name_asc') {
        return (a.company || a.name).localeCompare(b.company || b.name, 'de');
      }
      if (customerSort === 'name_desc') {
        return (b.company || b.name).localeCompare(a.company || a.name, 'de');
      }
      return new Date(b.created).getTime() - new Date(a.created).getTime();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    customers,
    customerSegment,
    customerStatusFilter,
    customerPlanFilter,
    customerPayFilter,
    customerPaySummary,
    customerSearch,
    customerSort,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredCustomers.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedCustomers = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredCustomers.slice(start, start + pageSize);
  }, [filteredCustomers, safePage, pageSize]);

  const hasActiveCustomerFilters =
    customerSegment !== 'all' ||
    customerPlanFilter !== 'all' ||
    customerStatusFilter !== 'all' ||
    customerPayFilter !== 'all' ||
    customerSearch.trim().length > 0;

  function resetCustomerFilters() {
    setCustomerSegment('all');
    setCustomerPlanFilter('all');
    setCustomerStatusFilter('all');
    setCustomerPayFilter('all');
    setCustomerSearch('');
    setGlobalSearch('');
    setCustomerSort('newest');
    setPage(1);
  }

  function handleExportCustomers(subset?: PortalUser[]) {
    const target = subset && subset.length > 0 ? subset : filteredCustomers;
    if (target.length === 0) {
      onNotify('Keine Kunden zum Exportieren.', 'info');
      return;
    }
    const headers = [
      'Kundennummer',
      'Tenant Slug',
      'PB URL',
      'Docker Container',
      'Firma',
      'Ansprechpartner',
      'E-Mail',
      'Telefon',
      'Tarif',
      'Monatspreis (€)',
      'Status',
      'Testphase endet am',
      'Vertragsstart',
      'Nächste Abbuchung',
      'Zahlungsmethode',
      'Zahlungsstatus',
    ];
    const rows = target.map((c) => {
      const plan = normalizePlan(c.plan);
      const price =
        typeof c.plan_price === 'number' && c.plan_price > 0
          ? c.plan_price
          : PLAN_CATALOG[plan].price;
      return [
        formatCustomerCode(c.customer_number, c.id),
        c.tenant_slug || '',
        c.pb_url || '',
        c.docker_container || '',
        c.company || '',
        c.name,
        c.email,
        c.phone || '',
        plan,
        price,
        normalizeCustomerStatus(c.customer_status, c.account_status),
        formatDate(c.trial_ends_at),
        formatDate(c.contract_start || c.created),
        formatDate(c.next_billing_date),
        c.payment_method || c.payment_method_label || '',
        resolveCustomerPaymentStatus(c),
      ];
    });
    downloadCsv(`bructa-kunden-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    onNotify(`${target.length} Kunden als CSV exportiert.`, 'success');
  }

  function handleExportInvoices() {
    if (filteredInvoices.length === 0) {
      onNotify('Keine Rechnungen zum Exportieren.', 'info');
      return;
    }
    downloadCsv(
      `bructa-rechnungen-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Nummer', 'Kunde', 'Beschreibung', 'Netto (€)', 'Inkl. MwSt. (€)', 'Status', 'Fällig am'],
      filteredInvoices.map((i) => [
        i.invoice_number,
        getCustomerLabel(i.customer, i.expand?.customer),
        i.description || '',
        i.amount,
        i.amount_gross ?? Number(((i.amount || 0) * 1.19).toFixed(2)),
        i.status === 'paid'
          ? 'Bezahlt'
          : i.status === 'overdue'
            ? 'Überfällig'
            : i.status === 'failed'
              ? 'Fehlgeschlagen'
              : 'Offen',
        formatDate(i.due_at),
      ]),
    );
    onNotify(`${filteredInvoices.length} Rechnungen als CSV exportiert.`, 'success');
  }

  function toggleSelectAllOnPage() {
    const pageIds = paginatedCustomers.map((c) => c.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  }

  function toggleSelectOne(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (!q) return true;
      return (
        o.title.toLowerCase().includes(q) ||
        (o.service_type || '').toLowerCase().includes(q) ||
        getCustomerLabel(o.customer, o.expand?.customer).toLowerCase().includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, orderSearch, customerMap]);

  const filteredInvoices = useMemo(() => {
    const q = invoiceSearch.trim().toLowerCase();
    return invoices.filter((i) => {
      if (invoiceFilter !== 'all' && i.status !== invoiceFilter) return false;
      if (!q) return true;
      return (
        i.invoice_number.toLowerCase().includes(q) ||
        (i.description || '').toLowerCase().includes(q) ||
        getCustomerLabel(i.customer, i.expand?.customer).toLowerCase().includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoices, invoiceFilter, invoiceSearch, customerMap]);

  const filteredDocuments = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return documents.filter((d) => {
      if (docCategory !== 'all' && d.category !== docCategory) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        getCustomerLabel(d.customer, d.expand?.customer).toLowerCase().includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documents, docCategory, docSearch, customerMap]);

  // Unified inbox threads
  const threads = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    const list = customers.map((c) => {
      const custMsgs = messages.filter((m) => m.customer === c.id);
      const last = custMsgs[custMsgs.length - 1];
      const unread = custMsgs.filter((m) => m.sender_role === 'customer' && !m.read_by_admin).length;
      return {customer: c, last, unread};
    });
    return list
      .filter((t) => {
        if (!q) return true;
        return (
          t.customer.name.toLowerCase().includes(q) ||
          (t.customer.company || '').toLowerCase().includes(q) ||
          t.customer.email.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (b.unread !== a.unread) return b.unread - a.unread;
        const ta = a.last ? new Date(a.last.created).getTime() : 0;
        const tb = b.last ? new Date(b.last.created).getTime() : 0;
        return tb - ta;
      });
  }, [customers, messages, chatSearch]);

  useEffect(() => {
    if (activeTab !== 'messages') return;
    if (!activeChatCustomerId && threads[0]) {
      setActiveChatCustomerId(threads[0].customer.id);
    }
  }, [activeTab, activeChatCustomerId, threads]);

  const activeThreadMessages = useMemo(
    () => messages.filter((m) => m.customer === activeChatCustomerId),
    [messages, activeChatCustomerId],
  );

  useEffect(() => {
    if (activeTab !== 'messages' || !activeChatCustomerId) return;
    const unread = activeThreadMessages.filter(
      (m) => m.sender_role === 'customer' && !m.read_by_admin,
    );
    if (unread.length === 0) return;
    Promise.allSettled(
      unread.map((m) => pb.collection('messages').update(m.id, {read_by_admin: true})),
    ).then(() => {
      setAllMessages((prev) =>
        prev.map((m) =>
          m.customer === activeChatCustomerId && m.sender_role === 'customer'
            ? {...m, read_by_admin: true}
            : m,
        ),
      );
    });
  }, [activeTab, activeChatCustomerId, activeThreadMessages]);

  useEffect(() => {
    if (activeTab === 'messages') {
      chatEndRef.current?.scrollIntoView({behavior: 'smooth'});
    }
  }, [activeTab, activeChatCustomerId, activeThreadMessages.length]);

  async function handleActivateTrialCustomer(cust: PortalUser) {
    try {
      const nextBill = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      await pb.collection('users').update(cust.id, {
        customer_status: 'Aktiv',
        account_status: 'active',
        next_billing_date: nextBill,
      });
      setAllCustomers((prev) =>
        prev.map((c) =>
          c.id === cust.id
            ? {...c, customer_status: 'Aktiv', account_status: 'active', next_billing_date: nextBill}
            : c,
        ),
      );
      onNotify(`${cust.company || cust.name} wurde auf Aktiv gesetzt.`, 'success');
    } catch (err) {
      onNotify(getErrorMessage(err, 'Status konnte nicht geändert werden.'), 'error');
    }
  }

  async function handleExtendTrial(cust: PortalUser) {
    try {
      const baseMs = cust.trial_ends_at
        ? Math.max(Date.now(), new Date(cust.trial_ends_at).getTime())
        : Date.now();
      const nextTrialEnd = new Date(baseMs + 14 * 24 * 60 * 60 * 1000).toISOString();
      await pb.collection('users').update(cust.id, {
        customer_status: 'Testphase',
        trial_ends_at: nextTrialEnd,
      });
      setAllCustomers((prev) =>
        prev.map((c) =>
          c.id === cust.id
            ? {...c, customer_status: 'Testphase', trial_ends_at: nextTrialEnd}
            : c,
        ),
      );
      onNotify(`Testphase für ${cust.company || cust.name} um 14 Tage verlängert.`, 'success');
    } catch (err) {
      onNotify(getErrorMessage(err, 'Verlängerung fehlgeschlagen.'), 'error');
    }
  }

  async function handleMarkInvoicePaid(inv: InvoiceRecord) {
    try {
      const paidAt = new Date().toISOString();
      await pb.collection('invoices').update(inv.id, {status: 'paid', paid_at: paidAt});
      setAllInvoices((prev) =>
        prev.map((item) => (item.id === inv.id ? {...item, status: 'paid', paid_at: paidAt} : item)),
      );
      onNotify(`Rechnung ${inv.invoice_number} als bezahlt markiert.`, 'success');
    } catch (err) {
      onNotify(getErrorMessage(err, 'Status konnte nicht aktualisiert werden.'), 'error');
    }
  }

  async function handleSendReminder(inv: InvoiceRecord) {
    try {
      const nowIso = new Date().toISOString();
      await pb.collection('invoices').update(inv.id, {last_reminder_at: nowIso});
      const created = await pb.collection('messages').create<MessageRecord>({
        customer: inv.customer,
        sender_name: session.user.name || 'BRUCTA Team',
        sender_role: 'admin',
        channel: 'Portal',
        body: `Zahlungserinnerung: Rechnung ${inv.invoice_number} über ${formatCurrency(inv.amount)} ist noch offen${inv.due_at ? ` (fällig am ${formatDate(inv.due_at)})` : ''}.`,
        read_by_customer: false,
        read_by_admin: true,
      });
      setAllMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      setAllInvoices((prev) =>
        prev.map((item) => (item.id === inv.id ? {...item, last_reminder_at: nowIso} : item)),
      );
      onNotify(
        `Erinnerung an ${getCustomerLabel(inv.customer, inv.expand?.customer)} gesendet.`,
        'success',
      );
    } catch (err) {
      onNotify(getErrorMessage(err, 'Erinnerung konnte nicht gesendet werden.'), 'error');
    }
  }

  async function handleUpdateOrderStatus(order: OrderRecord, nextStatus: OrderStatus) {
    try {
      const nextProgress =
        nextStatus === 'completed'
          ? 100
          : nextStatus === 'planned'
            ? 0
            : Math.max(25, order.progress || 25);
      await pb.collection('orders').update(order.id, {status: nextStatus, progress: nextProgress});
      setAllOrders((prev) =>
        prev.map((o) =>
          o.id === order.id ? {...o, status: nextStatus, progress: nextProgress} : o,
        ),
      );
      onNotify('Auftragsstatus aktualisiert.', 'success');
    } catch (err) {
      onNotify(getErrorMessage(err, 'Status konnte nicht geändert werden.'), 'error');
    }
  }

  async function handleDeleteRecord(collection: 'orders' | 'documents' | 'expenses', id: string) {
    try {
      await pb.collection(collection).delete(id);
      if (collection === 'orders') setAllOrders((prev) => prev.filter((o) => o.id !== id));
      if (collection === 'documents') setAllDocuments((prev) => prev.filter((d) => d.id !== id));
      if (collection === 'expenses') setAllExpenses((prev) => prev.filter((e) => e.id !== id));
      setConfirmDeleteId(null);
      onNotify('Eintrag gelöscht.', 'success');
    } catch (err) {
      onNotify(getErrorMessage(err, 'Löschen fehlgeschlagen.'), 'error');
    }
  }

  async function handleSendReply(e: FormEvent) {
    e.preventDefault();
    const body = replyBody.trim();
    if (!body || !activeChatCustomerId || sendingReply) return;
    setSendingReply(true);
    try {
      const created = await pb.collection('messages').create<MessageRecord>({
        customer: activeChatCustomerId,
        sender_name: session.user.name || 'BRUCTA Team',
        sender_role: 'admin',
        channel: replyChannel,
        body: body.slice(0, 2000),
        read_by_customer: false,
        read_by_admin: true,
      });
      setAllMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      setReplyBody('');
    } catch (err) {
      onNotify(getErrorMessage(err, 'Antwort konnte nicht gesendet werden.'), 'error');
    } finally {
      setSendingReply(false);
    }
  }

  const navItems: NavItem[] = [
    {id: 'dashboard', label: 'Übersicht', icon: <LayoutGrid className="w-[17px] h-[17px]" />},
    {
      id: 'customers',
      label: 'Kunden',
      icon: <Users className="w-[17px] h-[17px]" />,
      count: customers.length,
    },
    {
      id: 'trials',
      label: 'Testphasen',
      icon: <Hourglass className="w-[17px] h-[17px]" />,
      count: trialCustomers.length,
    },
    {id: 'orders', label: 'Aufträge', icon: <FileText className="w-[17px] h-[17px]" />},
    {id: 'invoices', label: 'Rechnungen', icon: <Receipt className="w-[17px] h-[17px]" />},
    {id: 'plans', label: 'Pakete & Tarife', icon: <Briefcase className="w-[17px] h-[17px]" />},
    {id: 'modules', label: 'Module', icon: <Blocks className="w-[17px] h-[17px]" />},
    {id: 'documents', label: 'Dokumente', icon: <FolderOpen className="w-[17px] h-[17px]" />},
    {
      id: 'messages',
      label: 'Nachrichten',
      icon: <Mail className="w-[17px] h-[17px]" />,
      count: totalUnreadMessages,
    },
    {id: 'finance', label: 'Finanzen', icon: <BarChart3 className="w-[17px] h-[17px]" />},
    {id: 'settings', label: 'Einstellungen', icon: <Settings className="w-[17px] h-[17px]" />},
    {
      id: 'system_status',
      label: 'System / Status',
      icon: <Activity className="w-[17px] h-[17px]" />,
      href: 'https://status.bructa.de',
    },
    {
      id: 'logout_nav',
      label: 'Abmelden',
      icon: <LogOut className="w-[17px] h-[17px]" />,
      action: 'logout',
    },
  ];

  const headerAction = (() => {
    switch (activeTab) {
      case 'orders':
        return (
          <button
            type="button"
            onClick={() => {
              setEditingOrder(null);
              setDefaultModalCustomerId(undefined);
              setOrderModalOpen(true);
            }}
            className={PRIMARY_BTN_CLASS}
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Auftrag anlegen</span>
          </button>
        );
      case 'invoices':
        return (
          <button
            type="button"
            onClick={() => {
              setEditingInvoice(null);
              setDefaultModalCustomerId(undefined);
              setInvoiceModalOpen(true);
            }}
            className={PRIMARY_BTN_CLASS}
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Neue Rechnung</span>
          </button>
        );
      case 'finance':
        return (
          <button
            type="button"
            onClick={() => setExpenseModalOpen(true)}
            className={PRIMARY_BTN_CLASS}
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Neue Ausgabe</span>
          </button>
        );
      case 'documents':
        return (
          <button
            type="button"
            onClick={() => setDocumentModalOpen(true)}
            className={PRIMARY_BTN_CLASS}
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Hochladen</span>
          </button>
        );
      default:
        return (
          <button
            type="button"
            onClick={() => {
              setEditingCustomer(null);
              setCustomerModalOpen(true);
            }}
            className={PRIMARY_BTN_CLASS}
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Kunde hinzufügen</span>
          </button>
        );
    }
  })();

  const allOnPageSelected =
    paginatedCustomers.length > 0 && paginatedCustomers.every((c) => selectedIds.includes(c.id));
  const rowPadY = compactRows ? 'py-2' : 'py-3.5';
  const showFrom = filteredCustomers.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const showTo = Math.min(filteredCustomers.length, safePage * pageSize);

  const visiblePageNumbers = useMemo(() => {
    const pages: Array<number | 'ellipsis'> = [];
    if (totalPages <= 5) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (safePage > 3) pages.push('ellipsis');
      for (let i = Math.max(2, safePage - 1); i <= Math.min(totalPages - 1, safePage + 1); i++) {
        pages.push(i);
      }
      if (safePage < totalPages - 2) pages.push('ellipsis');
      pages.push(totalPages);
    }
    return pages;
  }, [totalPages, safePage]);

  const filterSelectClass =
    'rounded-lg bg-white dark:bg-[#111827] border border-[#DCE2EC] dark:border-slate-700/80 px-3 py-2 text-xs font-medium text-[#1E293B] dark:text-slate-200 focus:border-[#FF6B00] focus:outline-none transition-colors';

  const activeChipClass =
    'bg-[#FF6B00]/15 text-[#EA580C] dark:text-[#FF8A33] border-[#FF6B00]/35';
  const inactiveChipClass =
    'border-transparent text-[#475569] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800';

  return (
    <WorkspaceShell
      brandSubtitle="ADMIN PANEL"
      areaLabel="Admin"
      sectionLabel={TAB_TITLES[activeTab]}
      navItems={navItems}
      activeId={activeTab}
      onSelect={(id) => setActiveTab(id as AdminTab)}
      accountTitle={session.user.name}
      accountRole="Administrator"
      accountSeed={session.user.id}
      theme={theme}
      onThemeChange={onThemeChange}
      onLogout={onLogout}
      onOpenSupport={() => setActiveTab('messages')}
      unreadNotifications={totalUnreadMessages}
      onOpenNotifications={() => setActiveTab('messages')}
      searchPlaceholder="Kunden, Tenant oder Kundennummer suchen..."
      searchValue={globalSearch}
      onSearchChange={handleGlobalSearch}
      headerAction={headerAction}
      headerSwitchers={
        <>
          <label className="inline-flex items-center gap-1.5 text-xs text-[#64748B] dark:text-slate-400">
            <span className="font-semibold text-[#0A1F44] dark:text-slate-200 whitespace-nowrap">
              App:
            </span>
            <select
              aria-label="App wechseln"
              value={activeApp}
              onChange={(e) => {
                const nextApp = e.target.value as PortalApp;
                setActiveApp(nextApp);
                setActiveTenantId('all');
                setPage(1);
                setSelectedIds([]);
                setActiveChatCustomerId('');
                // Open Floating Card with all modules of the chosen App
                setFloatingModulesApp(nextApp);
              }}
              className="rounded-lg bg-[#F4F6F9] dark:bg-[#111827] border border-[#DCE2EC] dark:border-slate-700 px-2 py-1 text-xs font-semibold text-[#0A1F44] dark:text-white focus:border-[#FF6B00] focus:outline-none"
            >
              {PORTAL_APPS.map((appName) => (
                <option key={appName} value={appName}>
                  {appName}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs text-[#64748B] dark:text-slate-400">
            <span className="font-semibold text-[#0A1F44] dark:text-slate-200 whitespace-nowrap">
              Tenant:
            </span>
            <select
              aria-label="Tenant wechseln"
              value={activeTenantId}
              onChange={(e) => {
                setActiveTenantId(e.target.value);
                setPage(1);
                setSelectedIds([]);
                setActiveChatCustomerId(e.target.value === 'all' ? '' : e.target.value);
              }}
              className="rounded-lg bg-[#F4F6F9] dark:bg-[#111827] border border-[#DCE2EC] dark:border-slate-700 px-2 py-1 text-xs font-semibold text-[#0A1F44] dark:text-white max-w-[210px] focus:border-[#FF6B00] focus:outline-none"
            >
              <option value="all">Alle ({appCustomers.length})</option>
              {appCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.company || c.name || c.email}
                </option>
              ))}
            </select>
          </label>
        </>
      }
      contextBar={
        <>
          <button
            type="button"
            onClick={() => setFloatingModulesApp(activeApp)}
            title="Module für diese App öffnen"
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0A1F44] hover:bg-[#132C5E] text-white px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors"
          >
            Aktive App: {activeApp}
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-[#FFEAD7] dark:bg-[#FF6B00]/15 text-[#EA580C] dark:text-[#FF8A33] border border-[#FED7AA] dark:border-[#FF6B00]/30 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap">
            Tenant: {activeTenantLabel}
          </span>
          {activeTenantId !== 'all' && (
            <button
              type="button"
              onClick={() => setActiveTenantId('all')}
              className="text-[11px] font-semibold text-[#0A1F44] dark:text-slate-300 hover:underline whitespace-nowrap"
            >
              Alle Tenants anzeigen
            </button>
          )}
        </>
      }
    >
      {loadErrors.length > 0 && (
        <div
          role="alert"
          className="mb-5 rounded-xl bg-[#FEF2F2] dark:bg-[#2A1219] border border-[#FECACA] dark:border-rose-500/35 px-4 py-3 text-xs text-[#991B1B] dark:text-rose-200 flex items-start gap-3"
        >
          <AlertCircle className="w-4 h-4 text-[#DC2626] dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1 flex-1">
            <p className="font-semibold">
              Einige Collections konnten nicht aus PocketBase geladen werden.
            </p>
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

      {/* ==================== ÜBERSICHT / DASHBOARD ==================== */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
                Guten Morgen, {adminDisplayName}
              </h1>
              <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
                {activeApp} · Tenant: {activeTenantLabel} — MRR, Testphasen, fällige Rechnungen und
                Aufträge auf einen Blick.
              </p>
            </div>
            <button type="button" onClick={loadData} disabled={loading} className={SECONDARY_BTN_CLASS}>
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Aktualisieren</span>
            </button>
          </div>

          {/* Requested Top KPI Cards */}
          <section
            aria-label="Admin Kennzahlen"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
          >
            <KpiCard
              label="MRR (Monatlich wiederkehrend)"
              value={formatCurrencyCompact(mrrRevenue)}
              tone="blue"
              icon={<Euro className="w-5 h-5" />}
              subtext={`${activeCustomers.length} aktive Abos`}
            />
            <KpiCard
              label="Neue Testphasen"
              value={trialCustomers.length}
              tone="navy"
              icon={<Hourglass className="w-5 h-5" />}
              delta={
                expiredTrialCustomers.length > 0
                  ? `${expiredTrialCustomers.length} abgelaufen`
                  : undefined
              }
              deltaTone="danger"
              subtext="Aktuell im Testzeitraum"
            />
            <KpiCard
              label="Überfällige Rechnungen"
              value={overdueInvoices.length}
              tone="orange"
              icon={<AlertCircle className="w-5 h-5" />}
              subtext={
                overdueInvoices.length > 0 ? (
                  <span className="font-semibold text-[#DC2626] dark:text-rose-400 tabular-nums">
                    {formatCurrencyCompact(overdueAmount)} überfällig
                  </span>
                ) : (
                  'Keine überfälligen Rechnungen'
                )
              }
            />
            <KpiCard
              label="Neue Kunden diesen Monat"
              value={newCustomersThisMonth.length}
              tone="orangeSoft"
              icon={<UserPlus className="w-5 h-5" />}
              subtext={`Gesamt: ${customers.length} Kunden`}
            />
          </section>

          {/* Aktivität / Heute zu tun + Letzte Rechnungen */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <section className={`lg:col-span-5 ${CARD_CLASS} overflow-hidden`}>
              <div className="px-5 py-4 border-b border-[#E5E9F0] dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
                  Aktivität / Heute zu tun
                </h2>
                <span className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                  Live-Stand
                </span>
              </div>
              <div className="divide-y divide-[#EDF0F5] dark:divide-slate-800/70">
                {[
                  {
                    label: 'Offene Nachrichten',
                    count: totalUnreadMessages,
                    hint: 'Ungelesene Kunden-Nachrichten',
                    icon: <Mail className="w-4 h-4 text-[#FF6B00] dark:text-[#FF8A33]" />,
                    target: 'messages' as AdminTab,
                  },
                  {
                    label: 'Abgelaufene Testphasen',
                    count: expiredTrialCustomers.length,
                    hint: 'Testphase beendet · Entscheidung offen',
                    icon: <Hourglass className="w-4 h-4 text-[#FF6B00] dark:text-[#FF8A33]" />,
                    target: 'trials' as AdminTab,
                  },
                  {
                    label: 'Fällige Rechnungen',
                    count: unpaidInvoices.length,
                    hint: `${formatCurrencyCompact(totalOpenAmount)} offen / überfällig`,
                    icon: <Receipt className="w-4 h-4 text-[#FF6B00] dark:text-[#FF8A33]" />,
                    target: 'invoices' as AdminTab,
                  },
                  {
                    label: 'Offene Anfragen',
                    count: openInquiriesCount,
                    hint: 'Threads mit wartender Antwort',
                    icon: <MessageSquare className="w-4 h-4 text-[#FF6B00] dark:text-[#FF8A33]" />,
                    target: 'messages' as AdminTab,
                  },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => setActiveTab(item.target)}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFC] dark:hover:bg-[#111827] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-lg bg-[#FFEAD7] dark:bg-[#FF6B00]/15 flex items-center justify-center shrink-0">
                        {item.icon}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#0A1F44] dark:text-white truncate">
                          {item.label}
                        </p>
                        <p className="text-xs text-[#64748B] dark:text-slate-400 truncate">
                          {item.hint}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold tabular-nums shrink-0 ${
                        item.count > 0
                          ? 'bg-[#FF6B00] text-white'
                          : 'bg-[#EEF2F6] dark:bg-slate-800 text-[#64748B] dark:text-slate-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section className={`lg:col-span-7 ${CARD_CLASS} overflow-hidden`}>
              <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E9F0] dark:border-slate-800">
                <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
                  Letzte Rechnungen
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('invoices')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline"
                >
                  <span>Alle ansehen</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {loading ? (
                <SkeletonRows rows={4} />
              ) : invoices.length === 0 ? (
                <EmptyState
                  title="Keine Rechnungen vorhanden"
                  description="Erstelle deine erste Rechnung im Bereich Rechnungen."
                />
              ) : (
                <div className="divide-y divide-[#EDF0F5] dark:divide-slate-800/70">
                  {invoices.slice(0, 5).map((inv) => (
                    <div
                      key={inv.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAFC] dark:hover:bg-[#111827] transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#0A1F44] dark:text-white truncate flex items-center gap-2">
                          <span className="truncate">
                            {activeTenantId === 'all' ? 'Tenant: ' : ''}
                            {getCustomerLabel(inv.customer, inv.expand?.customer)}
                          </span>
                        </p>
                        <p className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums mt-0.5">
                          {inv.invoice_number} · {formatCurrency(inv.amount_gross ?? inv.amount)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <InvoiceStatusLabel status={inv.status} />
                        {inv.status !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => handleSendReminder(inv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#F1F5F9] dark:bg-slate-800 hover:bg-[#E2E8F0] dark:hover:bg-slate-700 text-[#0A1F44] dark:text-slate-100"
                          >
                            <Bell className="w-3.5 h-3.5" />
                            <span>Erinnern</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className={`${CARD_CLASS} overflow-hidden`}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E9F0] dark:border-slate-800">
              <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
                Aktuelle Aufträge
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
            ) : openOrders.length === 0 ? (
              <EmptyState
                title="Keine offenen Aufträge"
                description="Alle Aufträge sind abgeschlossen oder noch nicht angelegt."
              />
            ) : (
              <div className="divide-y divide-[#EDF0F5] dark:divide-slate-800/70">
                {openOrders.slice(0, 5).map((order) => (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => {
                      setEditingOrder(order);
                      setOrderModalOpen(true);
                    }}
                    className="w-full text-left px-5 py-3.5 hover:bg-[#F8FAFC] dark:hover:bg-[#111827] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#0A1F44] dark:text-white truncate">
                        {order.title}
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-slate-400 truncate mt-0.5">
                        {activeTenantId === 'all' ? 'Tenant: ' : ''}
                        {getCustomerLabel(order.customer, order.expand?.customer)}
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
        </div>
      )}

      {/* ==================== KUNDENVERWALTUNG ==================== */}
      {activeTab === 'customers' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight leading-tight">
                Kundenverwaltung
              </h1>
              <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
                Klicken Sie auf einen Kunden für alle Tenant-, Docker-, Abo- und Zahlungsdetails.
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => handleExportCustomers()}
                className={SECONDARY_BTN_CLASS}
              >
                <Download className="w-4 h-4" />
                <span>Exportieren</span>
              </button>
              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => {
                    setOpenRowMenuId(null);
                    setViewMenuOpen((v) => !v);
                  }}
                  aria-expanded={viewMenuOpen}
                  className={NAVY_BTN_CLASS}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>Ansicht anpassen</span>
                </button>
                {viewMenuOpen && (
                  <div className="absolute right-0 mt-2 w-56 rounded-xl bg-white dark:bg-[#0B1220] border border-[#E5E9F0] dark:border-slate-700 shadow-lg p-3 z-30 space-y-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                      Sichtbare Spalten
                    </p>
                    {(
                      [
                        ['contact', 'Kontakt'],
                        ['tenant', 'Tenant / Docker'],
                        ['activity', 'Letzte Aktivität'],
                        ['created', 'Erstellt'],
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="flex items-center gap-2 text-xs text-[#0F172A] dark:text-slate-200 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={visibleCols[key]}
                          onChange={(e) =>
                            setVisibleCols((prev) => ({...prev, [key]: e.target.checked}))
                          }
                          className="rounded border-slate-300 dark:border-slate-600 accent-[#FF6B00]"
                        />
                        {label}
                      </label>
                    ))}
                    <div className="pt-2 border-t border-[#EDF0F5] dark:border-slate-800">
                      <label className="flex items-center gap-2 text-xs text-[#0F172A] dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={compactRows}
                          onChange={(e) => setCompactRows(e.target.checked)}
                          className="rounded border-slate-300 dark:border-slate-600 accent-[#FF6B00]"
                        />
                        Kompakte Zeilen
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <section className={CARD_CLASS}>
            {/* Toolbar */}
            <div className="px-4 py-3.5 flex flex-wrap items-center gap-2.5 border-b border-[#E5E9F0] dark:border-slate-800">
              <div className="flex items-center gap-1 flex-wrap">
                {(
                  [
                    ['all', 'Alle Kunden', customers.length],
                    ['active', 'Aktiv', activeCustomers.length],
                    ['trial', 'Testphase', trialCustomers.length],
                    ['overdue', 'Überfällig', overdueStatusCustomers.length],
                    ['canceled', 'Gekündigt', canceledCustomers.length],
                  ] as const
                ).map(([key, label, count]) => {
                  const active = customerSegment === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setCustomerSegment(key);
                        setPage(1);
                      }}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                        active ? activeChipClass : inactiveChipClass
                      }`}
                    >
                      <span>{label}</span>
                      <span
                        className={`text-[10.5px] font-medium tabular-nums px-1.5 py-0.5 rounded-full leading-none ${
                          active
                            ? 'bg-[#FF6B00] text-white'
                            : 'bg-[#EEF2F6] dark:bg-slate-800 text-[#64748B] dark:text-slate-300'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={customerSearch}
                  onChange={(e) => {
                    setCustomerSearch(e.target.value);
                    setGlobalSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Name, Firma, Slug oder KD-Nr..."
                  className="w-full rounded-lg bg-white dark:bg-[#111827] border border-[#DCE2EC] dark:border-slate-700/80 pl-8 pr-3 py-2 text-xs text-[#0F172A] dark:text-white placeholder:text-[#94A3B8] focus:border-[#FF6B00] focus:outline-none"
                />
              </div>

              <select
                aria-label="Nach Tarif filtern"
                value={customerPlanFilter}
                onChange={(e) => {
                  setCustomerPlanFilter(e.target.value as 'all' | PlanName);
                  setPage(1);
                }}
                className={filterSelectClass}
              >
                <option value="all">Tarif: Alle</option>
                <option value="STANDALONE">Tarif: STANDALONE</option>
                <option value="COMPLETE">Tarif: COMPLETE</option>
                <option value="TEAM">Tarif: TEAM</option>
              </select>

              <select
                aria-label="Nach Status filtern"
                value={customerStatusFilter}
                onChange={(e) => {
                  setCustomerStatusFilter(e.target.value as 'all' | CustomerStatus);
                  setPage(1);
                }}
                className={filterSelectClass}
              >
                <option value="all">Status: Alle</option>
                <option value="Aktiv">Status: Aktiv</option>
                <option value="Testphase">Status: Testphase</option>
                <option value="Überfällig">Status: Überfällig</option>
                <option value="Gekündigt">Status: Gekündigt</option>
              </select>

              <select
                aria-label="Nach Zahlstatus filtern"
                value={customerPayFilter}
                onChange={(e) => {
                  setCustomerPayFilter(e.target.value as 'all' | PaymentStatus);
                  setPage(1);
                }}
                className={filterSelectClass}
              >
                <option value="all">Zahlstatus: Alle</option>
                <option value="Bezahlt">Zahlstatus: Bezahlt</option>
                <option value="Offen">Zahlstatus: Offen</option>
                <option value="Fehlgeschlagen">Zahlstatus: Fehlgeschlagen</option>
              </select>

              <select
                aria-label="Sortierung"
                value={customerSort}
                onChange={(e) => setCustomerSort(e.target.value as CustomerSort)}
                className={filterSelectClass}
              >
                <option value="newest">Sortierung: Neueste zuerst</option>
                <option value="oldest">Sortierung: Älteste zuerst</option>
                <option value="name_asc">Sortierung: Name A–Z</option>
                <option value="name_desc">Sortierung: Name Z–A</option>
              </select>

              <button
                type="button"
                onClick={resetCustomerFilters}
                title="Filter zurücksetzen"
                className="relative inline-flex items-center gap-1.5 rounded-lg bg-white dark:bg-[#111827] border border-[#DCE2EC] dark:border-slate-700/80 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 px-3 py-2 text-xs font-medium text-[#1E293B] dark:text-slate-200 transition-colors whitespace-nowrap"
              >
                <Filter className="w-3.5 h-3.5" />
                <span>Filter</span>
                {hasActiveCustomerFilters && (
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full bg-[#FF6B00] -mr-0.5"
                  />
                )}
              </button>

              <button
                type="button"
                onClick={() => setCompactRows((v) => !v)}
                aria-label="Zeilenabstand umschalten"
                title={compactRows ? 'Standard-Zeilen' : 'Kompakte Zeilen'}
                className={ICON_BTN_CLASS}
              >
                <List className="w-4 h-4" />
              </button>
            </div>

            {selectedIds.length > 0 && (
              <div className="px-4 py-2.5 bg-[#FFF7ED] dark:bg-[#162033] border-b border-[#FED7AA] dark:border-slate-800 flex items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-[#0A1F44] dark:text-white tabular-nums">
                  {selectedIds.length} ausgewählt
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleExportCustomers(customers.filter((c) => selectedIds.includes(c.id)))
                    }
                    className="text-[#EA580C] dark:text-[#FF8A33] font-semibold hover:underline"
                  >
                    Auswahl als CSV exportieren
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="text-[#64748B] dark:text-slate-300 hover:underline ml-2"
                  >
                    Aufheben
                  </button>
                </div>
              </div>
            )}

            {loading ? (
              <SkeletonRows rows={6} />
            ) : paginatedCustomers.length === 0 ? (
              <EmptyState
                title="Keine Kunden gefunden"
                description={
                  hasActiveCustomerFilters
                    ? 'Passe deine Filterkriterien an oder setze alle Filter zurück.'
                    : 'Lege deinen ersten Kunden über „Kunde hinzufügen“ an.'
                }
                action={
                  hasActiveCustomerFilters ? (
                    <button
                      type="button"
                      onClick={resetCustomerFilters}
                      className={SECONDARY_BTN_CLASS}
                    >
                      Filter zurücksetzen
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCustomer(null);
                        setCustomerModalOpen(true);
                      }}
                      className={PRIMARY_BTN_CLASS}
                    >
                      <Plus className="w-4 h-4" />
                      <span>Kunde hinzufügen</span>
                    </button>
                  )
                }
              />
            ) : (
              <div className="overflow-x-auto xl:overflow-visible">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F4F6F9] dark:bg-[#111827] border-b border-[#E5E9F0] dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                      <th className="py-3 pl-4 pr-2 w-10">
                        <input
                          type="checkbox"
                          checked={allOnPageSelected}
                          onChange={toggleSelectAllOnPage}
                          aria-label="Alle Kunden auf dieser Seite auswählen"
                          className="rounded border-slate-300 dark:border-slate-600 accent-[#FF6B00]"
                        />
                      </th>
                      <th className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() =>
                            setCustomerSort((s) => (s === 'name_asc' ? 'name_desc' : 'name_asc'))
                          }
                          className="inline-flex items-center gap-1 uppercase hover:text-[#0A1F44] dark:hover:text-white"
                        >
                          <span>Kunde</span>
                          <ChevronsUpDown className="w-3 h-3" />
                        </button>
                      </th>
                      {visibleCols.contact && <th className="py-3 px-3">Kontakt</th>}
                      {visibleCols.tenant && <th className="py-3 px-3">Tenant / Docker</th>}
                      <th className="py-3 px-3">Tarif</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3">Zahlstatus</th>
                      {visibleCols.activity && <th className="py-3 px-3">Letzte Aktivität</th>}
                      {visibleCols.created && <th className="py-3 px-3">Erstellt</th>}
                      <th className="py-3 pl-3 pr-4 text-right">Aktionen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF0F5] dark:divide-slate-800/70 text-[13px]">
                    {paginatedCustomers.map((c, rowIdx) => {
                      const payStatus = resolveCustomerPaymentStatus(c);
                      const checked = selectedIds.includes(c.id);
                      const openUpward =
                        paginatedCustomers.length > 2 && rowIdx >= paginatedCustomers.length - 2;
                      const safePb = safeExternalUrl(c.pb_url);
                      return (
                        <tr
                          key={c.id}
                          className={`transition-colors ${
                            checked
                              ? 'bg-[#FFF7ED]/70 dark:bg-[#FF6B00]/15'
                              : 'hover:bg-[#F8FAFC] dark:hover:bg-[#111827]'
                          }`}
                        >
                          <td className={`${rowPadY} pl-4 pr-2`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelectOne(c.id)}
                              aria-label={`${c.name} auswählen`}
                              className="rounded border-slate-300 dark:border-slate-600 accent-[#FF6B00]"
                            />
                          </td>
                          <td className={`${rowPadY} px-3`}>
                            <button
                              type="button"
                              onClick={() => setDetailCustomer(c)}
                              className="flex items-center gap-3 min-w-[180px] text-left group"
                            >
                              <InitialsAvatar name={c.company || c.name} seed={c.id} />
                              <div className="min-w-0">
                                <p className="font-medium text-[#0A1F44] dark:text-white group-hover:text-[#FF6B00] dark:group-hover:text-[#FF8A33] transition-colors truncate">
                                  {c.company || c.name}
                                </p>
                                <p className="text-[11.5px] text-[#64748B] dark:text-slate-400 tabular-nums truncate">
                                  {formatCustomerCode(c.customer_number, c.id)} · {c.name}
                                </p>
                              </div>
                            </button>
                          </td>
                          {visibleCols.contact && (
                            <td className={`${rowPadY} px-3`}>
                              <p className="text-[#0F172A] dark:text-slate-100 truncate max-w-[200px]">
                                {c.email}
                              </p>
                              <p className="text-[11.5px] text-[#64748B] dark:text-slate-400 tabular-nums mt-0.5">
                                {c.phone || '–'}
                              </p>
                            </td>
                          )}
                          {visibleCols.tenant && (
                            <td className={`${rowPadY} px-3`}>
                              <p className="font-mono text-xs text-[#0A1F44] dark:text-slate-200 truncate">
                                {c.tenant_slug || '–'}
                                {c.docker_container ? ` (${c.docker_container})` : ''}
                              </p>
                              {safePb ? (
                                <a
                                  href={safePb}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-mono text-[#2563EB] dark:text-[#60A5FA] hover:underline mt-0.5 truncate max-w-[200px]"
                                >
                                  <span className="truncate">{safePb.replace(/^https?:\/\//, '')}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </a>
                              ) : (
                                <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
                                  Kein PB Link
                                </p>
                              )}
                            </td>
                          )}
                          <td className={`${rowPadY} px-3`}>
                            <TariffBadge plan={c.plan} price={c.plan_price} />
                          </td>
                          <td className={`${rowPadY} px-3`}>
                            <CustomerStatusLabel
                              customerStatus={c.customer_status}
                              accountStatus={c.account_status}
                            />
                          </td>
                          <td className={`${rowPadY} px-3`}>
                            <PaymentStatusLabel status={payStatus} />
                          </td>
                          {visibleCols.activity && (
                            <td
                              className={`${rowPadY} px-3 text-xs text-[#334155] dark:text-slate-300 tabular-nums whitespace-nowrap`}
                            >
                              {formatSmartActivity(c.last_login_at || c.updated)}
                            </td>
                          )}
                          {visibleCols.created && (
                            <td
                              className={`${rowPadY} px-3 text-xs text-[#334155] dark:text-slate-300 tabular-nums whitespace-nowrap`}
                            >
                              {formatDate(c.created)}
                            </td>
                          )}
                          <td className={`${rowPadY} pl-3 pr-4 text-right`}>
                            <div className="inline-flex items-center gap-1.5 justify-end relative">
                              <button
                                type="button"
                                onClick={() => setDetailCustomer(c)}
                                aria-label="Kundendetail ansehen"
                                title="Kundendetail"
                                className={ICON_BTN_CLASS}
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCustomer(c);
                                  setCustomerModalOpen(true);
                                }}
                                aria-label="Kunde bearbeiten"
                                title="Bearbeiten"
                                className={ICON_BTN_CLASS}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenRowMenuId((prev) => (prev === c.id ? null : c.id));
                                }}
                                aria-label="Weitere Aktionen"
                                className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#475569] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 transition-colors"
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>
                              {openRowMenuId === c.id && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className={`absolute right-0 ${openUpward ? 'bottom-9' : 'top-9'} w-48 rounded-xl bg-white dark:bg-[#0B1220] border border-[#E5E9F0] dark:border-slate-700 shadow-lg py-1 z-30 text-left`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenRowMenuId(null);
                                      setDetailCustomer(c);
                                    }}
                                    className="w-full px-3.5 py-2 text-xs font-medium text-[#0F172A] dark:text-slate-100 hover:bg-[#F4F6F9] dark:hover:bg-slate-800 text-left"
                                  >
                                    Kundendetail öffnen
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenRowMenuId(null);
                                      setActiveChatCustomerId(c.id);
                                      setActiveTab('messages');
                                    }}
                                    className="w-full px-3.5 py-2 text-xs font-medium text-[#0F172A] dark:text-slate-100 hover:bg-[#F4F6F9] dark:hover:bg-slate-800 text-left"
                                  >
                                    Nachricht schreiben
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenRowMenuId(null);
                                      setEditingOrder(null);
                                      setDefaultModalCustomerId(c.id);
                                      setOrderModalOpen(true);
                                    }}
                                    className="w-full px-3.5 py-2 text-xs font-medium text-[#0F172A] dark:text-slate-100 hover:bg-[#F4F6F9] dark:hover:bg-slate-800 text-left"
                                  >
                                    Neuer Auftrag
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenRowMenuId(null);
                                      setEditingInvoice(null);
                                      setDefaultModalCustomerId(c.id);
                                      setInvoiceModalOpen(true);
                                    }}
                                    className="w-full px-3.5 py-2 text-xs font-medium text-[#0F172A] dark:text-slate-100 hover:bg-[#F4F6F9] dark:hover:bg-slate-800 text-left"
                                  >
                                    Neue Rechnung
                                  </button>
                                </div>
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

            {/* Pagination Footer */}
            <div className="px-4 py-3 border-t border-[#E5E9F0] dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <p className="text-[#64748B] dark:text-slate-400 tabular-nums">
                {showFrom}–{showTo} von {filteredCustomers.length} Kunden
              </p>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Vorherige Seite"
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#475569] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                {visiblePageNumbers.map((item, idx) =>
                  item === 'ellipsis' ? (
                    <span key={`e-${idx}`} className="px-1.5 text-[#94A3B8]">
                      …
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setPage(item)}
                      className={`w-8 h-8 rounded-lg border text-xs font-medium tabular-nums transition-colors ${
                        item === safePage
                          ? activeChipClass
                          : 'border-transparent text-[#334155] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800'
                      }`}
                    >
                      {item}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Nächste Seite"
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#475569] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <select
                aria-label="Einträge pro Seite"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className={filterSelectClass}
              >
                <option value={10}>10 pro Seite</option>
                <option value={25}>25 pro Seite</option>
                <option value={50}>50 pro Seite</option>
              </select>
            </div>
          </section>
        </div>
      )}

      {/* ==================== TESTPHASEN ==================== */}
      {activeTab === 'trials' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
              Testphasen
            </h1>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
              Kunden im laufenden oder abgelaufenen Testzeitraum verwalten und aktivieren.
            </p>
          </div>

          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <KpiCard
              label="Testphasen gesamt"
              value={trialCustomers.length}
              tone="blueSoft"
              icon={<Hourglass className="w-5 h-5" />}
            />
            <KpiCard
              label="Laufend"
              value={trialCustomers.length - expiredTrialCustomers.length}
              tone="emerald"
              icon={<Check className="w-5 h-5" />}
            />
            <KpiCard
              label="Abgelaufen"
              value={expiredTrialCustomers.length}
              tone="danger"
              icon={<AlertCircle className="w-5 h-5" />}
            />
          </section>

          <section className={`${CARD_CLASS} overflow-hidden`}>
            {loading ? (
              <SkeletonRows rows={4} />
            ) : trialCustomers.length === 0 ? (
              <EmptyState
                title="Keine aktiven Testphasen"
                description="Neue Kunden mit Status „Testphase“ erscheinen automatisch hier."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F4F6F9] dark:bg-[#111827] border-b border-[#E5E9F0] dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                      <th className="py-3 px-4">Kunde</th>
                      <th className="py-3 px-4">Tenant / PB</th>
                      <th className="py-3 px-4">Tarif</th>
                      <th className="py-3 px-4">Testphase endet am</th>
                      <th className="py-3 px-4 text-right">Aktionen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF0F5] dark:divide-slate-800/70 text-[13px]">
                    {trialCustomers.map((c) => {
                      const endMs = c.trial_ends_at ? new Date(c.trial_ends_at).getTime() : NaN;
                      const diffDays = Number.isNaN(endMs)
                        ? null
                        : Math.ceil((endMs - nowMs) / (1000 * 60 * 60 * 24));
                      const isExpired = diffDays !== null && diffDays < 0;
                      const safePb = safeExternalUrl(c.pb_url);
                      return (
                        <tr
                          key={c.id}
                          className="hover:bg-[#F8FAFC] dark:hover:bg-[#111827] transition-colors"
                        >
                          <td className="py-3.5 px-4">
                            <button
                              type="button"
                              onClick={() => setDetailCustomer(c)}
                              className="text-left group"
                            >
                              <p className="font-medium text-[#0A1F44] dark:text-white group-hover:text-[#FF6B00] dark:group-hover:text-[#FF8A33]">
                                {c.company || c.name}
                              </p>
                              <p className="text-xs text-[#64748B] dark:text-slate-400">
                                {formatCustomerCode(c.customer_number, c.id)} · {c.email}
                              </p>
                            </button>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-[#334155] dark:text-slate-300">
                            <p>{c.tenant_slug || '–'}</p>
                            {safePb && (
                              <a
                                href={safePb}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#2563EB] dark:text-[#60A5FA] hover:underline"
                              >
                                {safePb.replace(/^https?:\/\//, '')}
                              </a>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <TariffBadge plan={c.plan} price={c.plan_price} />
                          </td>
                          <td className="py-3.5 px-4 tabular-nums">
                            <p className="text-xs font-semibold text-[#0A1F44] dark:text-white">
                              {formatDate(c.trial_ends_at)}
                            </p>
                            {diffDays !== null && (
                              <p
                                className={`text-[11px] font-medium mt-0.5 ${
                                  isExpired
                                    ? 'text-[#DC2626] dark:text-rose-400'
                                    : 'text-[#EA580C] dark:text-[#FF8A33]'
                                }`}
                              >
                                {isExpired
                                  ? `${Math.abs(diffDays)} Tage abgelaufen`
                                  : `Noch ${diffDays} Tage`}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleExtendTrial(c)}
                                className={SECONDARY_BTN_CLASS}
                              >
                                +14 Tage
                              </button>
                              <button
                                type="button"
                                onClick={() => handleActivateTrialCustomer(c)}
                                className={PRIMARY_BTN_CLASS}
                              >
                                Aktivieren
                              </button>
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

      {/* ==================== AUFTRÄGE ==================== */}
      {activeTab === 'orders' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
                Aufträge
              </h1>
              <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
                Laufende, geplante und abgeschlossene Aufträge als Kanban oder Liste.
              </p>
            </div>
            <div className="inline-flex items-center p-1 rounded-lg bg-white dark:bg-[#0B1220] border border-[#E5E9F0] dark:border-slate-800 self-start">
              <button
                type="button"
                onClick={() => setOrderView('kanban')}
                className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                  orderView === 'kanban' ? activeChipClass : inactiveChipClass
                }`}
              >
                Kanban
              </button>
              <button
                type="button"
                onClick={() => setOrderView('list')}
                className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                  orderView === 'list' ? activeChipClass : inactiveChipClass
                }`}
              >
                Liste
              </button>
            </div>
          </div>

          <div className="relative max-w-xs w-full">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Auftrag oder Kunde suchen..."
              className={`${INPUT_CLASS} pl-9`}
            />
          </div>

          {loading ? (
            <div className={CARD_CLASS}>
              <SkeletonRows rows={4} />
            </div>
          ) : orderView === 'kanban' ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
              {(
                [
                  {
                    key: 'planned',
                    title: 'Geplant',
                    items: filteredOrders.filter((o) => o.status === 'planned'),
                  },
                  {
                    key: 'in_progress',
                    title: 'In Bearbeitung',
                    items: filteredOrders
                      .filter((o) => o.status === 'in_progress' || o.status === 'overdue')
                      .sort((a, b) => (a.status === 'overdue' ? -1 : b.status === 'overdue' ? 1 : 0)),
                  },
                  {
                    key: 'completed',
                    title: 'Abgeschlossen',
                    items: filteredOrders.filter((o) => o.status === 'completed'),
                  },
                ] as const
              ).map((col) => (
                <section key={col.key} className={`${CARD_CLASS} overflow-hidden`}>
                  <div className="px-4 py-3.5 bg-[#F4F6F9] dark:bg-[#111827] border-b border-[#E5E9F0] dark:border-slate-800 flex items-center justify-between">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-[#0A1F44] dark:text-slate-200">
                      {col.title}
                    </h2>
                    <span className="text-xs font-semibold tabular-nums bg-[#FF6B00] text-white px-2 py-0.5 rounded-full">
                      {col.items.length}
                    </span>
                  </div>
                  {col.items.length === 0 ? (
                    <p className="px-4 py-10 text-xs text-[#64748B] dark:text-slate-400 text-center">
                      Keine Einträge
                    </p>
                  ) : (
                    <div className="divide-y divide-[#EDF0F5] dark:divide-slate-800/70">
                      {col.items.map((order) => (
                        <div
                          key={order.id}
                          className="p-4 space-y-3 hover:bg-[#F8FAFC] dark:hover:bg-[#111827] transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingOrder(order);
                                setOrderModalOpen(true);
                              }}
                              className="text-left min-w-0"
                            >
                              <p className="text-sm font-medium text-[#0A1F44] dark:text-white hover:text-[#FF6B00] dark:hover:text-[#FF8A33] transition-colors">
                                {order.title}
                              </p>
                              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 truncate">
                                {activeTenantId === 'all' ? 'Tenant: ' : ''}
                                {getCustomerLabel(order.customer, order.expand?.customer)}
                                {order.amount ? ` · ${formatCurrency(order.amount)}` : ''}
                              </p>
                            </button>
                            {order.status === 'overdue' && <OrderStatusLabel status="overdue" />}
                          </div>

                          <ProgressBar value={order.progress} className="w-full" />

                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <span className="text-[11.5px] text-[#64748B] dark:text-slate-400 tabular-nums">
                              {order.scheduled_at ? formatDate(order.scheduled_at) : 'Kein Termin'}
                            </span>
                            <div className="flex items-center gap-2">
                              {col.key !== 'completed' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateOrderStatus(
                                      order,
                                      col.key === 'planned' ? 'in_progress' : 'completed',
                                    )
                                  }
                                  className="text-xs font-semibold text-[#EA580C] dark:text-[#FF8A33] hover:underline whitespace-nowrap"
                                >
                                  {col.key === 'planned' ? 'Starten' : 'Abschließen'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingOrder(order);
                                  setOrderModalOpen(true);
                                }}
                                aria-label="Auftrag bearbeiten"
                                className={ICON_BTN_CLASS}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              ))}
            </div>
          ) : (
            <div className={`${CARD_CLASS} overflow-hidden`}>
              {filteredOrders.length === 0 ? (
                <EmptyState
                  title="Keine Aufträge gefunden"
                  description="Erstelle einen neuen Auftrag über die Schaltfläche oben rechts."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#F4F6F9] dark:bg-[#111827] border-b border-[#E5E9F0] dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                        <th className="py-3 px-4">Auftrag</th>
                        <th className="py-3 px-4">Kunde</th>
                        <th className="py-3 px-4">Fortschritt</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Betrag</th>
                        <th className="py-3 px-4 text-right">Aktionen</th>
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
                            <p className="text-xs text-[#64748B] dark:text-slate-400">
                              {order.service_type || '–'}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-[#334155] dark:text-slate-300">
                            {activeTenantId === 'all' ? 'Tenant: ' : ''}
                            {getCustomerLabel(order.customer, order.expand?.customer)}
                          </td>
                          <td className="py-3.5 px-4">
                            <ProgressBar value={order.progress} className="w-28" />
                          </td>
                          <td className="py-3.5 px-4">
                            <OrderStatusLabel status={order.status} />
                          </td>
                          <td className="py-3.5 px-4 text-right font-semibold text-[#0A1F44] dark:text-white tabular-nums">
                            {order.amount ? formatCurrency(order.amount) : '–'}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingOrder(order);
                                  setOrderModalOpen(true);
                                }}
                                aria-label="Bearbeiten"
                                className={ICON_BTN_CLASS}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              {confirmDeleteId === order.id ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRecord('orders', order.id)}
                                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#DC2626] text-white"
                                >
                                  Löschen
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(order.id)}
                                  aria-label="Löschen"
                                  className={`${ICON_BTN_CLASS} hover:text-[#DC2626] dark:hover:text-rose-400`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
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
            </div>
          )}
        </div>
      )}

      {/* ==================== RECHNUNGEN ==================== */}
      {activeTab === 'invoices' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
                Rechnungen
              </h1>
              <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
                Erstellen, versenden und überwachen Sie alle Kundenrechnungen.
              </p>
            </div>
            <button type="button" onClick={handleExportInvoices} className={SECONDARY_BTN_CLASS}>
              <Download className="w-4 h-4" />
              <span>Exportieren</span>
            </button>
          </div>

          <section className={`${CARD_CLASS} overflow-hidden`}>
            <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E9F0] dark:border-slate-800">
              <div className="flex items-center gap-1 flex-wrap">
                {(
                  [
                    ['all', 'Alle', invoices.length],
                    ['open', 'Offen', invoices.filter((i) => i.status === 'open').length],
                    ['overdue', 'Überfällig', invoices.filter((i) => i.status === 'overdue').length],
                    [
                      'failed',
                      'Fehlgeschlagen',
                      invoices.filter((i) => i.status === 'failed').length,
                    ],
                    ['paid', 'Bezahlt', paidInvoices.length],
                  ] as const
                ).map(([val, label, count]) => {
                  const active = invoiceFilter === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setInvoiceFilter(val)}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                        active ? activeChipClass : inactiveChipClass
                      }`}
                    >
                      <span>{label}</span>
                      <span
                        className={`text-[10.5px] font-medium tabular-nums px-1.5 py-0.5 rounded-full leading-none ${
                          active
                            ? 'bg-[#FF6B00] text-white'
                            : 'bg-[#EEF2F6] dark:bg-slate-800 text-[#64748B] dark:text-slate-300'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={invoiceSearch}
                  onChange={(e) => setInvoiceSearch(e.target.value)}
                  placeholder="Nummer oder Kunde suchen..."
                  className="w-full rounded-lg bg-white dark:bg-[#111827] border border-[#DCE2EC] dark:border-slate-700/80 pl-8 pr-3 py-2 text-xs text-[#0F172A] dark:text-white placeholder:text-[#94A3B8] focus:border-[#FF6B00] focus:outline-none"
                />
              </div>
            </div>

            {loading ? (
              <SkeletonRows rows={4} />
            ) : filteredInvoices.length === 0 ? (
              <EmptyState
                title="Keine Rechnungen gefunden"
                description="Erstelle eine neue Rechnung über die Schaltfläche oben rechts."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F4F6F9] dark:bg-[#111827] border-b border-[#E5E9F0] dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                      <th className="py-3 px-4">Nummer</th>
                      <th className="py-3 px-4">Kunde</th>
                      <th className="py-3 px-4">Fällig am</th>
                      <th className="py-3 px-4 text-right">Betrag (inkl. MwSt.)</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Aktionen</th>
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
                          <td className="py-3.5 px-4">
                            <p className="font-semibold text-[#0A1F44] dark:text-white">
                              {activeTenantId === 'all' ? 'Tenant: ' : ''}
                              {getCustomerLabel(inv.customer, inv.expand?.customer)}
                            </p>
                            {inv.description && (
                              <p className="text-xs text-[#64748B] dark:text-slate-400 truncate max-w-[240px]">
                                {inv.description}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#334155] dark:text-slate-300 tabular-nums whitespace-nowrap">
                            {formatDate(inv.due_at)}
                          </td>
                          <td className="py-3.5 px-4 text-right tabular-nums whitespace-nowrap">
                            <p className="font-semibold text-[#0A1F44] dark:text-white">
                              {formatCurrency(gross)}
                            </p>
                            <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                              Netto {formatCurrency(inv.amount)}
                            </p>
                          </td>
                          <td className="py-3.5 px-4">
                            <InvoiceStatusLabel status={inv.status} />
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {inv.pdf_file && (
                                <ProtectedDownloadButton
                                  record={inv}
                                  filename={inv.pdf_file}
                                  label="PDF"
                                  onError={(m) => onNotify(m, 'error')}
                                />
                              )}
                              {inv.status !== 'paid' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleMarkInvoicePaid(inv)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#DCFCE7] dark:bg-emerald-500/15 hover:bg-[#BBF7D0] dark:hover:bg-emerald-500/25 text-[#15803D] dark:text-emerald-300 whitespace-nowrap"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Bezahlt</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSendReminder(inv)}
                                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#F1F5F9] dark:bg-slate-800 hover:bg-[#E2E8F0] dark:hover:bg-slate-700 text-[#0A1F44] dark:text-slate-100 whitespace-nowrap"
                                  >
                                    Mahnen
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingInvoice(inv);
                                  setInvoiceModalOpen(true);
                                }}
                                aria-label="Rechnung bearbeiten"
                                className={ICON_BTN_CLASS}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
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

      {/* ==================== PAKETE & TARIFE ==================== */}
      {activeTab === 'plans' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
              Pakete & Tarife
            </h1>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
              Aktive BRUCTA Tarife (STANDALONE / COMPLETE / TEAM) und monatliches Volumen.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {(['STANDALONE', 'COMPLETE', 'TEAM'] as PlanName[]).map((planKey) => {
              const info = PLAN_CATALOG[planKey];
              const assigned = customers.filter((c) => normalizePlan(c.plan) === planKey);
              const activeAssigned = assigned.filter(
                (c) => normalizeCustomerStatus(c.customer_status, c.account_status) === 'Aktiv',
              );
              const monthlyTotal = activeAssigned.reduce((sum, c) => {
                const p =
                  typeof c.plan_price === 'number' && c.plan_price > 0 ? c.plan_price : info.price;
                return sum + p;
              }, 0);
              return (
                <section
                  key={planKey}
                  className={`${CARD_CLASS} p-6 flex flex-col justify-between gap-6`}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <TariffBadge plan={planKey} price={info.price} />
                      <span className="text-xs font-semibold text-[#64748B] dark:text-slate-400 tabular-nums">
                        {assigned.length} Kunden
                      </span>
                    </div>
                    <p className="text-sm text-[#475569] dark:text-slate-300 leading-relaxed">
                      {info.summary}
                    </p>
                    <div className="pt-3 border-t border-[#EDF0F5] dark:border-slate-800 space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                        Enthaltene Module ({modulesCatalog.filter((m) => planModules[planKey]?.[m.pbField]).length}/{modulesCatalog.length})
                      </p>
                      <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                        {modulesCatalog
                          .filter((m) => m.app === 'Hausmeister Pro' || m.isCustom)
                          .map((mod) => {
                            const included = Boolean(planModules[planKey]?.[mod.pbField]);
                            return (
                              <label
                                key={mod.id}
                                className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded-lg hover:bg-[#F8FAFC] dark:hover:bg-[#111827] cursor-pointer"
                              >
                                <span className="text-[#1F2937] dark:text-slate-200 truncate">
                                  {mod.name}
                                  {mod.priceMonthly > 0 && (
                                    <span className="text-[#64748B] dark:text-slate-400 ml-1">
                                      ({mod.priceMonthly}€)
                                    </span>
                                  )}
                                </span>
                                <input
                                  type="checkbox"
                                  checked={included}
                                  onChange={(e) => {
                                    const next: PlanModuleMap = {
                                      ...planModules,
                                      [planKey]: {
                                        ...(planModules[planKey] || {}),
                                        [mod.pbField]: e.target.checked,
                                      },
                                    };
                                    setPlanModules(next);
                                    savePlanModules(next);
                                    onNotify(
                                      `Modul "${mod.name}" in Paket ${planKey} ${e.target.checked ? 'aktiviert' : 'deaktiviert'}.`,
                                      'success',
                                    );
                                  }}
                                  className="rounded border-slate-300 accent-[#FF6B00]"
                                />
                              </label>
                            );
                          })}
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[#EDF0F5] dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#64748B] dark:text-slate-400">Aktive Abos</span>
                      <span className="font-semibold text-[#0A1F44] dark:text-white tabular-nums">
                        {activeAssigned.length}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#64748B] dark:text-slate-400">MRR-Beitrag</span>
                      <span className="font-semibold text-[#0A1F44] dark:text-white tabular-nums">
                        {formatCurrencyCompact(monthlyTotal)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerPlanFilter(planKey);
                        setCustomerSegment('all');
                        setPage(1);
                        setActiveTab('customers');
                      }}
                      className={`${SECONDARY_BTN_CLASS} w-full mt-2`}
                    >
                      <span>Kunden in diesem Tarif anzeigen</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== MODULE (ADMIN / SAMIR) ==================== */}
      {activeTab === 'modules' && (
        <AdminModulesPage
          modules={modulesCatalog}
          activeAppFilter="all"
          onToggleGlobal={(moduleId, nextEnabled) => {
            const next = modulesCatalog.map((m) =>
              m.id === moduleId ? {...m, globalEnabled: nextEnabled} : m,
            );
            setModulesCatalog(next);
            saveModulesCatalog(next);
            onNotify(
              `Modul ${nextEnabled ? 'global aktiviert' : 'global deaktiviert'}.`,
              'success',
            );
          }}
          onAddModule={(newMod) => {
            const nextCatalog = [...modulesCatalog, newMod];
            setModulesCatalog(nextCatalog);
            saveModulesCatalog(nextCatalog);
            const nextPlanMap: PlanModuleMap = {
              STANDALONE: {...planModules.STANDALONE, [newMod.pbField]: false},
              COMPLETE: {...planModules.COMPLETE, [newMod.pbField]: true},
              TEAM: {...planModules.TEAM, [newMod.pbField]: newMod.priceMonthly === 0},
            };
            setPlanModules(nextPlanMap);
            savePlanModules(nextPlanMap);
          }}
          onNotify={onNotify}
        />
      )}

      {/* ==================== DOKUMENTE ==================== */}
      {activeTab === 'documents' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
              Dokumente
            </h1>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
              Geschützte Protokolle, Angebote und Verträge für einzelne Kunden.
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
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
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
                  placeholder="Dokument oder Kunde suchen..."
                  className="w-full rounded-lg bg-white dark:bg-[#111827] border border-[#DCE2EC] dark:border-slate-700/80 pl-8 pr-3 py-2 text-xs text-[#0F172A] dark:text-white placeholder:text-[#94A3B8] focus:border-[#FF6B00] focus:outline-none"
                />
              </div>
            </div>

            {loading ? (
              <SkeletonRows rows={3} />
            ) : filteredDocuments.length === 0 ? (
              <EmptyState
                title="Keine Dokumente vorhanden"
                description="Lade ein Dokument hoch, um es einem Kunden im Portal bereitzustellen."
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
                        {activeTenantId === 'all' ? 'Tenant: ' : ''}
                        {getCustomerLabel(doc.customer, doc.expand?.customer)} · {doc.category} ·{' '}
                        {formatDate(doc.created)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <ProtectedDownloadButton
                        record={doc}
                        filename={doc.file}
                        label="Download"
                        onError={(m) => onNotify(m, 'error')}
                      />
                      {confirmDeleteId === doc.id ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteRecord('documents', doc.id)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#DC2626] text-white"
                        >
                          Bestätigen
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(doc.id)}
                          aria-label="Dokument löschen"
                          className={`${ICON_BTN_CLASS} hover:text-[#DC2626] dark:hover:text-rose-400`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== FINANZEN ==================== */}
      {activeTab === 'finance' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
              Finanzen & Berichte
            </h1>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
              Einnahmen, Ausgaben und Gewinn auf Basis deiner PocketBase-Buchungen.
            </p>
          </div>

          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiCard
              label="Einnahmen"
              value={formatCurrencyCompact(totalRevenue)}
              tone="blue"
              icon={<Euro className="w-5 h-5" />}
            />
            <KpiCard
              label="Ausgaben"
              value={formatCurrencyCompact(totalExpenses)}
              tone="blueSoft"
              icon={<TrendingUp className="w-5 h-5" />}
            />
            <KpiCard
              label="Gewinn"
              value={formatCurrencyCompact(totalRevenue - totalExpenses)}
              tone="navy"
              icon={<ShieldCheck className="w-5 h-5" />}
            />
            <KpiCard
              label="Offene Forderungen"
              value={formatCurrencyCompact(totalOpenAmount)}
              tone="danger"
              icon={<Clock className="w-5 h-5" />}
              subtext={`${unpaidInvoices.length} Rechnungen`}
            />
          </section>

          <section className={`${CARD_CLASS} p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
              <h2 className="text-sm font-semibold text-[#0A1F44] dark:text-white">
                Letzte 6 Monate
              </h2>
              <div className="flex items-center gap-4 text-xs text-[#64748B] dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#FF6B00]" aria-hidden="true" />
                  Einnahmen
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#64748B]" aria-hidden="true" />
                  Ausgaben
                </span>
              </div>
            </div>
            <div className="grid grid-cols-6 gap-3 h-40 items-end">
              {monthlySeries.map((bucket) => {
                const incPct = Math.round((bucket.income / chartMax) * 100);
                const expPct = Math.round((bucket.expense / chartMax) * 100);
                return (
                  <div key={bucket.key} className="flex flex-col items-center h-full justify-end gap-2">
                    <div className="w-full flex-1 flex items-end justify-center gap-1.5">
                      <div
                        title={`Einnahmen ${bucket.label}: ${formatCurrency(bucket.income)}`}
                        className="w-3.5 sm:w-5 rounded-t-md bg-[#FF6B00] min-h-[3px]"
                        style={{height: `${bucket.income > 0 ? Math.max(6, incPct) : 2}%`}}
                      />
                      <div
                        title={`Ausgaben ${bucket.label}: ${formatCurrency(bucket.expense)}`}
                        className="w-3.5 sm:w-5 rounded-t-md bg-[#64748B] min-h-[3px]"
                        style={{height: `${bucket.expense > 0 ? Math.max(6, expPct) : 2}%`}}
                      />
                    </div>
                    <span className="text-xs font-medium text-[#64748B] dark:text-slate-400">
                      {bucket.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className={`${CARD_CLASS} overflow-hidden`}>
            <div className="px-5 py-4 border-b border-[#E5E9F0] dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white">
                Ausgaben ({expenses.length})
              </h2>
            </div>
            {loading ? (
              <SkeletonRows rows={3} />
            ) : expenses.length === 0 ? (
              <EmptyState
                title="Keine Ausgaben erfasst"
                description="Erfasse betriebliche Ausgaben über „Neue Ausgabe“, um den Gewinn zu berechnen."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F4F6F9] dark:bg-[#111827] border-b border-[#E5E9F0] dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                      <th className="py-3 px-4">Bezeichnung</th>
                      <th className="py-3 px-4">Kategorie</th>
                      <th className="py-3 px-4">Datum</th>
                      <th className="py-3 px-4 text-right">Betrag</th>
                      <th className="py-3 px-4 text-right">Aktion</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF0F5] dark:divide-slate-800/70 text-[13px]">
                    {expenses.map((exp) => (
                      <tr
                        key={exp.id}
                        className="hover:bg-[#F8FAFC] dark:hover:bg-[#111827] transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-[#0A1F44] dark:text-white">{exp.title}</p>
                          {exp.notes && (
                            <p className="text-xs text-[#64748B] dark:text-slate-400">{exp.notes}</p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#334155] dark:text-slate-300">
                          {exp.category}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#334155] dark:text-slate-300 tabular-nums">
                          {formatDate(exp.incurred_at)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold text-[#0A1F44] dark:text-white tabular-nums">
                          {formatCurrency(exp.amount)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {confirmDeleteId === exp.id ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteRecord('expenses', exp.id)}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#DC2626] text-white"
                            >
                              Bestätigen
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(exp.id)}
                              aria-label="Ausgabe löschen"
                              className={`${ICON_BTN_CLASS} hover:text-[#DC2626] dark:hover:text-rose-400`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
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

      {/* ==================== NACHRICHTEN ==================== */}
      {activeTab === 'messages' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
              Nachrichten
            </h1>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
              Alle Kunden-Chats gesammelt in einem Posteingang.
            </p>
          </div>

          <div
            className={`grid grid-cols-1 lg:grid-cols-12 ${CARD_CLASS} overflow-hidden h-[68vh] min-h-[460px]`}
          >
            <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#E5E9F0] dark:border-slate-800 flex flex-col min-h-0">
              <div className="p-3 border-b border-[#E5E9F0] dark:border-slate-800 shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={chatSearch}
                    onChange={(e) => setChatSearch(e.target.value)}
                    placeholder="Kunde suchen..."
                    className="w-full rounded-lg bg-[#F4F6F9] dark:bg-[#111827] border border-[#E5E9F0] dark:border-slate-700/80 pl-8 pr-3 py-2 text-xs text-[#0F172A] dark:text-white placeholder:text-[#94A3B8] focus:bg-white dark:focus:bg-[#162033] focus:border-[#FF6B00] focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-[#EDF0F5] dark:divide-slate-800/70">
                {threads.length === 0 ? (
                  <p className="p-6 text-xs text-[#64748B] dark:text-slate-400 text-center">
                    Keine Kunden vorhanden
                  </p>
                ) : (
                  threads.map((t) => {
                    const active = t.customer.id === activeChatCustomerId;
                    return (
                      <button
                        key={t.customer.id}
                        type="button"
                        onClick={() => setActiveChatCustomerId(t.customer.id)}
                        className={`w-full text-left px-4 py-3 flex items-center gap-3 transition-colors ${
                          active
                            ? 'bg-[#FFF7ED] dark:bg-[#FF6B00]/15'
                            : 'hover:bg-[#F8FAFC] dark:hover:bg-[#111827]'
                        }`}
                      >
                        <InitialsAvatar
                          name={t.customer.company || t.customer.name}
                          seed={t.customer.id}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-[#0A1F44] dark:text-white truncate">
                              {t.customer.company || t.customer.name}
                            </span>
                            {t.unread > 0 && (
                              <span className="bg-[#FF6B00] text-white text-[10.5px] font-semibold tabular-nums px-1.5 py-0.5 rounded-full leading-none shrink-0">
                                {t.unread}
                              </span>
                            )}
                          </div>
                          <p className="text-[11.5px] text-[#64748B] dark:text-slate-400 truncate mt-0.5">
                            {t.last ? t.last.body : 'Noch keine Nachrichten'}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="lg:col-span-8 flex flex-col min-h-0">
              {!activeChatCustomerId ? (
                <EmptyState
                  title="Unterhaltung auswählen"
                  description="Wähle links einen Kunden aus, um den Chatverlauf anzuzeigen."
                />
              ) : (
                <>
                  <div className="px-5 py-3.5 bg-[#F8FAFC] dark:bg-[#111827] border-b border-[#E5E9F0] dark:border-slate-800 flex items-center gap-3 shrink-0">
                    <InitialsAvatar
                      name={getCustomerLabel(activeChatCustomerId)}
                      seed={activeChatCustomerId}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0A1F44] dark:text-white truncate">
                        {getCustomerLabel(activeChatCustomerId)}
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-slate-400 truncate">
                        {customerMap.get(activeChatCustomerId)?.email || ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4 bg-[#F4F6F9]/50 dark:bg-[#0B1220]/60">
                    {activeThreadMessages.length === 0 ? (
                      <EmptyState
                        title="Noch keine Nachrichten"
                        description="Sende die erste Nachricht an diesen Kunden."
                      />
                    ) : (
                      activeThreadMessages.map((msg) => {
                        const isAdminMsg = msg.sender_role === 'admin';
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${isAdminMsg ? 'items-end' : 'items-start'}`}
                          >
                            <div
                              className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                                isAdminMsg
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
                    onSubmit={handleSendReply}
                    className="p-3.5 border-t border-[#E5E9F0] dark:border-slate-800 bg-white dark:bg-[#0B1220] flex items-center gap-2.5 shrink-0"
                  >
                    <select
                      aria-label="Kanal"
                      value={replyChannel}
                      onChange={(e) => setReplyChannel(e.target.value as MessageChannel)}
                      className={`${SELECT_CLASS} w-28 sm:w-32 py-2.5 text-xs shrink-0`}
                    >
                      <option value="Portal">Portal</option>
                      <option value="E-Mail">E-Mail</option>
                      <option value="WhatsApp">WhatsApp</option>
                      <option value="Telegram">Telegram</option>
                    </select>
                    <input
                      type="text"
                      maxLength={2000}
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      placeholder="Antwort schreiben..."
                      className={INPUT_CLASS}
                    />
                    <button
                      type="submit"
                      disabled={sendingReply || !replyBody.trim()}
                      className={PRIMARY_BTN_CLASS}
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Senden</span>
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== EINSTELLUNGEN ==================== */}
      {activeTab === 'settings' && (
        <AdminSettingsPage
          key={`${activeApp}:${activeTenantId}`}
          session={session}
          activeApp={activeApp}
          activeTenantId={activeTenantId}
          activeTenantLabel={activeTenantLabel}
          stats={{
            customers: customers.length,
            orders: orders.length,
            invoices: invoices.length,
            documents: documents.length,
          }}
          onLogout={onLogout}
          onNotify={onNotify}
        />
      )}

      <CustomerDetailModal
        open={Boolean(detailCustomer)}
        customer={detailCustomer}
        derivedPaymentStatus={
          detailCustomer ? resolveCustomerPaymentStatus(detailCustomer) : undefined
        }
        modules={modulesCatalog}
        planModules={planModules}
        onNotify={onNotify}
        onClose={() => setDetailCustomer(null)}
        onEdit={(c) => {
          setEditingCustomer(c);
          setCustomerModalOpen(true);
        }}
        onOpenChat={(custId) => {
          setActiveChatCustomerId(custId);
          setActiveTab('messages');
        }}
        onCreateOrder={(custId) => {
          setEditingOrder(null);
          setDefaultModalCustomerId(custId);
          setOrderModalOpen(true);
        }}
        onCreateInvoice={(custId) => {
          setEditingInvoice(null);
          setDefaultModalCustomerId(custId);
          setInvoiceModalOpen(true);
        }}
      />

      <CustomerModal
        open={customerModalOpen}
        customer={editingCustomer}
        onClose={() => setCustomerModalOpen(false)}
        onSaved={loadData}
        onNotify={onNotify}
        onOpenChat={(custId) => {
          setActiveChatCustomerId(custId);
          setActiveTab('messages');
        }}
      />
      <OrderModal
        open={orderModalOpen}
        order={editingOrder}
        defaultCustomerId={defaultModalCustomerId}
        customers={customers}
        onClose={() => setOrderModalOpen(false)}
        onSaved={loadData}
        onNotify={onNotify}
      />
      <InvoiceModal
        open={invoiceModalOpen}
        invoice={editingInvoice}
        defaultCustomerId={defaultModalCustomerId}
        customers={customers}
        onClose={() => setInvoiceModalOpen(false)}
        onSaved={loadData}
        onNotify={onNotify}
      />
      <ExpenseModal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        onSaved={loadData}
        onNotify={onNotify}
      />
      <DocumentModal
        open={documentModalOpen}
        customers={customers}
        orders={orders}
        onClose={() => setDocumentModalOpen(false)}
        onSaved={loadData}
        onNotify={onNotify}
      />

      {/* ==================== FLOATING CARD: APP-SWITCHER MODULE ==================== */}
      <AppModulesFloatingCard
        open={Boolean(floatingModulesApp)}
        app={floatingModulesApp || activeApp}
        modules={modulesCatalog}
        targetCustomer={activeTenantRecord}
        initialFlags={(() => {
          const targetApp = floatingModulesApp || activeApp;
          if (activeTenantRecord) {
            return loadCustomerModules(
              activeTenantRecord.id,
              modulesCatalog,
              normalizePlan(activeTenantRecord.plan),
              planModules,
            );
          }
          const flags: CustomerModuleFlags = {};
          for (const m of modulesCatalog) {
            if (m.app === targetApp) flags[m.pbField] = m.globalEnabled;
          }
          return flags;
        })()}
        saving={savingFloatingModules}
        onCancel={() => setFloatingModulesApp(null)}
        onSave={async (nextFlags) => {
          const targetApp = floatingModulesApp || activeApp;
          setSavingFloatingModules(true);
          try {
            if (activeTenantRecord) {
              await syncCustomerModulesToPocketBase(
                activeTenantRecord,
                nextFlags,
                modulesCatalog,
              );
            } else {
              const nextCatalog = modulesCatalog.map((m) =>
                m.app === targetApp && typeof nextFlags[m.pbField] === 'boolean'
                  ? {...m, globalEnabled: nextFlags[m.pbField]}
                  : m,
              );
              setModulesCatalog(nextCatalog);
              saveModulesCatalog(nextCatalog);
              // Best-effort sync to all customers in the active app
              await Promise.allSettled(
                appCustomers.map((c) =>
                  syncCustomerModulesToPocketBase(c, nextFlags, nextCatalog),
                ),
              );
            }
            onNotify('Module gespeichert', 'success');
            setFloatingModulesApp(null);
          } finally {
            setSavingFloatingModules(false);
          }
        }}
      />
    </WorkspaceShell>
  );
}
