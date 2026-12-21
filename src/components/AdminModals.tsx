import {useEffect, useState, type FormEvent} from 'react';
import {ExternalLink, Pencil, Server} from 'lucide-react';
import {
  PLAN_CATALOG,
  type AccountStatus,
  type CustomerModuleFlags,
  type CustomerStatus,
  type DocumentCategory,
  type ExpenseCategory,
  type InvoiceRecord,
  type InvoiceStatus,
  type ModuleDefinition,
  type OrderRecord,
  type OrderStatus,
  type PaymentMethodType,
  type PaymentStatus,
  type PlanModuleMap,
  type PlanName,
  type PortalApp,
  type PortalUser,
  type ToastMessage,
} from '../types/portal';
import {
  loadCustomerModules,
  PORTAL_APPS,
  renderModuleIcon,
  syncCustomerModulesToPocketBase,
} from '../lib/modules';
import {ModuleToggleSwitch} from './AdminModulesPage';
import {
  formatCurrency,
  formatCustomerCode,
  formatDate,
  getErrorMessage,
  normalizeCustomerStatus,
  normalizePaymentMethod,
  normalizePaymentStatus,
  normalizePlan,
  pb,
  safeExternalUrl,
  sanitizeSlug,
  toInputDate,
} from '../lib/pocketbase';
import {
  CustomerStatusLabel,
  INPUT_CLASS,
  LABEL_CLASS,
  Modal,
  PaymentStatusLabel,
  PRIMARY_BTN_CLASS,
  SECONDARY_BTN_CLASS,
  SELECT_CLASS,
  TariffBadge,
} from './ui';

type NotifyFn = (text: string, tone?: ToastMessage['tone']) => void;

interface CustomerDetailModalProps {
  open: boolean;
  customer: PortalUser | null;
  derivedPaymentStatus?: PaymentStatus;
  modules?: ModuleDefinition[];
  planModules?: PlanModuleMap;
  onNotify?: NotifyFn;
  onClose: () => void;
  onEdit: (customer: PortalUser) => void;
  onOpenChat: (customerId: string) => void;
  onCreateOrder: (customerId: string) => void;
  onCreateInvoice: (customerId: string) => void;
}

export function CustomerDetailModal({
  open,
  customer,
  derivedPaymentStatus,
  modules = [],
  planModules,
  onNotify,
  onClose,
  onEdit,
  onOpenChat,
  onCreateOrder,
  onCreateInvoice,
}: CustomerDetailModalProps) {
  const [modalTab, setModalTab] = useState<'overview' | 'modules'>('overview');
  const [moduleAppFilter, setModuleAppFilter] = useState<'all' | PortalApp>('all');
  const [moduleFlags, setModuleFlags] = useState<CustomerModuleFlags>({});
  const [savingModules, setSavingModules] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !customer) return;
    setModalTab('overview');
    setModuleAppFilter('all');
    setSyncNote(null);
    const resolvedPlan = normalizePlan(customer.plan);
    const fallbackPlanMap: PlanModuleMap = planModules || {
      STANDALONE: {},
      COMPLETE: {},
      TEAM: {},
    };
    setModuleFlags(loadCustomerModules(customer.id, modules, resolvedPlan, fallbackPlanMap));
  }, [open, customer?.id, modules, planModules]);

  if (!customer) return null;

  const plan = normalizePlan(customer.plan);
  const price =
    typeof customer.plan_price === 'number' && customer.plan_price > 0
      ? customer.plan_price
      : PLAN_CATALOG[plan].price;
  const safePbUrl = safeExternalUrl(customer.pb_url);
  const resolvedPayStatus: PaymentStatus =
    customer.payment_status || derivedPaymentStatus || 'Bezahlt';
  const resolvedCustStatus: CustomerStatus = normalizeCustomerStatus(
    customer.customer_status,
    customer.account_status,
  );
  const addressParts = [
    customer.strasse,
    [customer.plz, customer.ort].filter(Boolean).join(' '),
  ]
    .filter(Boolean)
    .join(', ');

  const visibleCustomerModules =
    moduleAppFilter === 'all' ? modules : modules.filter((m) => m.app === moduleAppFilter);

  async function handleSaveCustomerModules(nextFlags: CustomerModuleFlags) {
    if (!customer) return;
    setSavingModules(true);
    try {
      const result = await syncCustomerModulesToPocketBase(customer, nextFlags, modules);
      setSyncNote(result.note);
      onNotify?.(result.note, result.adminSynced || result.tenantSynced ? 'success' : 'info');
    } finally {
      setSavingModules(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={customer.company || customer.name}
      subtitle={`${formatCustomerCode(customer.customer_number, customer.id)} · ${customer.email}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        {/* Tabs: Übersicht | Module */}
        <div className="flex items-center gap-2 border-b border-[#E5E9F0] dark:border-slate-800 pb-2.5">
          <button
            type="button"
            onClick={() => setModalTab('overview')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              modalTab === 'overview'
                ? 'bg-[#FF6B00] text-white'
                : 'text-[#475569] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800'
            }`}
          >
            Übersicht
          </button>
          <button
            type="button"
            onClick={() => setModalTab('modules')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              modalTab === 'modules'
                ? 'bg-[#FF6B00] text-white'
                : 'text-[#475569] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800'
            }`}
          >
            Module ({modules.filter((m) => moduleFlags[m.pbField]).length}/{modules.length})
          </button>
        </div>

        {modalTab === 'modules' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', ...PORTAL_APPS] as const).map((entry) => (
                  <button
                    key={entry}
                    type="button"
                    onClick={() => setModuleAppFilter(entry)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                      moduleAppFilter === entry
                        ? 'bg-[#FF6B00]/15 text-[#EA580C] dark:text-[#FF8A33] border-[#FF6B00]/35'
                        : 'border-transparent text-[#64748B] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800'
                    }`}
                  >
                    {entry === 'all' ? 'Alle Apps' : entry}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={savingModules}
                onClick={() => void handleSaveCustomerModules(moduleFlags)}
                className={PRIMARY_BTN_CLASS}
              >
                {savingModules ? 'Speichert...' : 'Speichern'}
              </button>
            </div>

            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
              {visibleCustomerModules.map((mod) => {
                const enabled = Boolean(moduleFlags[mod.pbField]);
                return (
                  <div
                    key={mod.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#E5E9F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#111827] px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-white dark:bg-[#0B1220] border border-[#E5E9F0] dark:border-slate-700 text-[#FF6B00] flex items-center justify-center shrink-0">
                        {renderModuleIcon(mod.icon, 'w-4 h-4')}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#0A1F44] dark:text-white truncate">
                          {mod.name}{' '}
                          <span className="font-normal text-[#64748B] dark:text-slate-400">
                            ({mod.priceMonthly} €/Monat)
                          </span>
                        </p>
                        <p className="text-[11px] font-mono text-[#64748B] dark:text-slate-400 truncate">
                          {mod.app} · {mod.pbField}
                        </p>
                      </div>
                    </div>
                    <ModuleToggleSwitch
                      checked={enabled}
                      disabled={savingModules}
                      ariaLabel={`${mod.name} für ${customer.name} umschalten`}
                      onChange={(next) => {
                        const updated = {...moduleFlags, [mod.pbField]: next};
                        setModuleFlags(updated);
                        void handleSaveCustomerModules(updated);
                      }}
                    />
                  </div>
                );
              })}
            </div>

            {syncNote && (
              <p className="text-xs font-medium text-[#1A7A4C] dark:text-emerald-400 bg-[#ECFDF5] dark:bg-emerald-500/10 border border-[#A7F3D0] dark:border-emerald-500/30 rounded-lg px-3 py-2">
                {syncNote}
              </p>
            )}

            <p className="text-[11px] text-[#64748B] dark:text-slate-400">
              Synchronisiert <code className="font-mono">pb-admin.bructa.de → tenants</code> und
              sendet ein Update an die Firmen-PocketBase (
              <code className="font-mono">
                {customer.pb_url ||
                  (customer.tenant_slug
                    ? `https://pb-${customer.tenant_slug}.bructa.de`
                    : 'pb-[slug].bructa.de')}
              </code>
              ).
            </p>
          </div>
        ) : (
          <>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E5E9F0] dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2.5">
            <TariffBadge plan={plan} price={price} />
            <CustomerStatusLabel
              customerStatus={resolvedCustStatus}
              accountStatus={customer.account_status}
            />
            <PaymentStatusLabel status={resolvedPayStatus} />
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(customer);
            }}
            className={SECONDARY_BTN_CLASS}
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Bearbeiten</span>
          </button>
        </div>

        {/* Requested 11 Kundendetail fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <p className="text-[#64748B] dark:text-slate-400">Kundennummer</p>
            <p className="mt-1 font-mono font-semibold text-[#0A1F44] dark:text-white tabular-nums">
              {formatCustomerCode(customer.customer_number, customer.id)}
            </p>
          </div>
          <div>
            <p className="text-[#64748B] dark:text-slate-400">Tenant Slug</p>
            <p className="mt-1 font-mono font-semibold text-[#0A1F44] dark:text-white">
              {customer.tenant_slug || '–'}
            </p>
          </div>
          <div>
            <p className="text-[#64748B] dark:text-slate-400">Docker Container Name</p>
            <p className="mt-1 font-mono font-semibold text-[#0A1F44] dark:text-white inline-flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-[#FF6B00] dark:text-[#FF8A33]" />
              <span>{customer.docker_container || '–'}</span>
            </p>
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <p className="text-[#64748B] dark:text-slate-400">PB URL</p>
            {safePbUrl ? (
              <a
                href={safePbUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex items-center gap-1.5 font-mono font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline break-all"
              >
                <span>{safePbUrl}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            ) : (
              <p className="mt-1 font-mono text-[#0A1F44] dark:text-slate-200">
                {customer.pb_url || '–'}
              </p>
            )}
          </div>

          <div>
            <p className="text-[#64748B] dark:text-slate-400">Tarif</p>
            <p className="mt-1 font-semibold text-[#0A1F44] dark:text-white">
              {plan} ({formatCurrency(price)}/Monat)
            </p>
          </div>
          <div>
            <p className="text-[#64748B] dark:text-slate-400">Status</p>
            <p className="mt-1 font-semibold text-[#0A1F44] dark:text-white">{resolvedCustStatus}</p>
          </div>
          <div>
            <p className="text-[#64748B] dark:text-slate-400">Testphase endet am</p>
            <p className="mt-1 font-semibold text-[#0A1F44] dark:text-white tabular-nums">
              {formatDate(customer.trial_ends_at)}
            </p>
          </div>

          <div>
            <p className="text-[#64748B] dark:text-slate-400">Vertragsstart</p>
            <p className="mt-1 font-semibold text-[#0A1F44] dark:text-white tabular-nums">
              {formatDate(customer.contract_start || customer.created)}
            </p>
          </div>
          <div>
            <p className="text-[#64748B] dark:text-slate-400">Nächste Abbuchung</p>
            <p className="mt-1 font-semibold text-[#0A1F44] dark:text-white tabular-nums">
              {customer.next_billing_date
                ? `${formatDate(customer.next_billing_date)} · ${formatCurrency(price)}`
                : `– · ${formatCurrency(price)}`}
            </p>
          </div>
          <div>
            <p className="text-[#64748B] dark:text-slate-400">Zahlungsmethode</p>
            <p className="mt-1 font-semibold text-[#0A1F44] dark:text-white">
              {customer.payment_method || customer.payment_method_label || '–'}
            </p>
          </div>
          <div>
            <p className="text-[#64748B] dark:text-slate-400">Zahlungsstatus</p>
            <p className="mt-1 font-semibold text-[#0A1F44] dark:text-white">{resolvedPayStatus}</p>
          </div>
          <div>
            <p className="text-[#64748B] dark:text-slate-400">Ansprechpartner</p>
            <p className="mt-1 font-semibold text-[#0A1F44] dark:text-white">{customer.name}</p>
          </div>
          <div>
            <p className="text-[#64748B] dark:text-slate-400">Telefon</p>
            <p className="mt-1 font-semibold text-[#0A1F44] dark:text-white tabular-nums">
              {customer.phone || '–'}
            </p>
          </div>
        </div>

        {(addressParts || customer.ust_id || customer.rechnungs_email || customer.iban) && (
          <div className="pt-4 border-t border-[#E5E9F0] dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {addressParts && (
              <div>
                <p className="text-[#64748B] dark:text-slate-400">Adresse</p>
                <p className="mt-1 text-[#0A1F44] dark:text-slate-200">{addressParts}</p>
              </div>
            )}
            {customer.rechnungs_email && (
              <div>
                <p className="text-[#64748B] dark:text-slate-400">Rechnungs-E-Mail</p>
                <p className="mt-1 text-[#0A1F44] dark:text-slate-200">{customer.rechnungs_email}</p>
              </div>
            )}
            {customer.ust_id && (
              <div>
                <p className="text-[#64748B] dark:text-slate-400">USt-ID / Steuernummer</p>
                <p className="mt-1 font-mono text-[#0A1F44] dark:text-slate-200">{customer.ust_id}</p>
              </div>
            )}
            {customer.iban && (
              <div>
                <p className="text-[#64748B] dark:text-slate-400">IBAN / Kontoinhaber</p>
                <p className="mt-1 font-mono text-[#0A1F44] dark:text-slate-200">
                  {customer.iban}
                  {customer.kontoinhaber ? ` (${customer.kontoinhaber})` : ''}
                </p>
              </div>
            )}
          </div>
        )}

        <div className="pt-4 border-t border-[#E5E9F0] dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenChat(customer.id);
            }}
            className={SECONDARY_BTN_CLASS}
          >
            Nachricht schreiben
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onCreateOrder(customer.id);
            }}
            className={SECONDARY_BTN_CLASS}
          >
            Neuer Auftrag
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onCreateInvoice(customer.id);
            }}
            className={PRIMARY_BTN_CLASS}
          >
            Neue Rechnung
          </button>
        </div>
          </>
        )}
      </div>
    </Modal>
  );
}

interface CustomerModalProps {
  open: boolean;
  customer: PortalUser | null;
  onClose: () => void;
  onSaved: () => void;
  onNotify: NotifyFn;
  onOpenChat?: (customerId: string) => void;
}

export function CustomerModal({
  open,
  customer,
  onClose,
  onSaved,
  onNotify,
  onOpenChat,
}: CustomerModalProps) {
  const isEdit = Boolean(customer);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [customerNumber, setCustomerNumber] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [tenantSlug, setTenantSlug] = useState('');
  const [pbUrl, setPbUrl] = useState('');
  const [dockerContainer, setDockerContainer] = useState('');
  const [plan, setPlan] = useState<PlanName>('COMPLETE');
  const [planPrice, setPlanPrice] = useState('99');
  const [customerStatus, setCustomerStatus] = useState<CustomerStatus>('Aktiv');
  const [trialEndsAt, setTrialEndsAt] = useState('');
  const [contractStart, setContractStart] = useState('');
  const [nextBilling, setNextBilling] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('SEPA');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Bezahlt');
  const [strasse, setStrasse] = useState('');
  const [plz, setPlz] = useState('');
  const [ort, setOrt] = useState('');
  const [ustId, setUstId] = useState('');
  const [rechnungsEmail, setRechnungsEmail] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (customer) {
      const p = normalizePlan(customer.plan);
      setName(customer.name || '');
      setEmail(customer.email || '');
      setPassword('');
      setCustomerNumber(customer.customer_number || '');
      setCompany(customer.company || '');
      setPhone(customer.phone || '');
      setTenantSlug(customer.tenant_slug || '');
      setPbUrl(customer.pb_url || '');
      setDockerContainer(customer.docker_container || '');
      setPlan(p);
      setPlanPrice(String(customer.plan_price ?? PLAN_CATALOG[p].price));
      setCustomerStatus(normalizeCustomerStatus(customer.customer_status, customer.account_status));
      setTrialEndsAt(toInputDate(customer.trial_ends_at));
      setContractStart(toInputDate(customer.contract_start || customer.created));
      setNextBilling(toInputDate(customer.next_billing_date));
      setPaymentMethod(
        normalizePaymentMethod(customer.payment_method, customer.payment_method_label) || 'SEPA',
      );
      setPaymentStatus(normalizePaymentStatus(customer.payment_status) || 'Bezahlt');
      setStrasse(customer.strasse || '');
      setPlz(customer.plz || '');
      setOrt(customer.ort || '');
      setUstId(customer.ust_id || '');
      setRechnungsEmail(customer.rechnungs_email || customer.email || '');
    } else {
      const today = new Date().toISOString().slice(0, 10);
      setName('');
      setEmail('');
      setPassword('');
      setCustomerNumber(String(Math.floor(10000 + Math.random() * 89999)));
      setCompany('');
      setPhone('');
      setTenantSlug('');
      setPbUrl('');
      setDockerContainer('');
      setPlan('COMPLETE');
      setPlanPrice('99');
      setCustomerStatus('Testphase');
      const trialEnd = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      setTrialEndsAt(trialEnd);
      setContractStart(today);
      setNextBilling(trialEnd);
      setPaymentMethod('SEPA');
      setPaymentStatus('Offen');
      setStrasse('');
      setPlz('');
      setOrt('');
      setUstId('');
      setRechnungsEmail('');
    }
  }, [open, customer]);

  function handleSlugChange(raw: string) {
    const clean = sanitizeSlug(raw);
    const prevAutoPb = tenantSlug ? `https://pb-${tenantSlug}.bructa.de` : '';
    const prevAutoDocker = tenantSlug ? `pb-${tenantSlug}` : '';
    setTenantSlug(raw.toLowerCase().replace(/[^a-z0-9-]/g, ''));
    if (!pbUrl || pbUrl === prevAutoPb) {
      setPbUrl(clean ? `https://pb-${clean}.bructa.de` : '');
    }
    if (!dockerContainer || dockerContainer === prevAutoDocker) {
      setDockerContainer(clean ? `pb-${clean}` : '');
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!name.trim() || (!isEdit && (!email.trim() || password.length < 8))) {
      onNotify(
        isEdit
          ? 'Bitte einen Namen eingeben.'
          : 'Name, E-Mail und ein Passwort (mind. 8 Zeichen) sind erforderlich.',
        'error',
      );
      return;
    }

    const trimmedPbUrl = pbUrl.trim();
    if (trimmedPbUrl && !safeExternalUrl(trimmedPbUrl)) {
      onNotify('Die PB URL muss eine gültige https://-Adresse sein.', 'error');
      return;
    }

    const cleanSlug = sanitizeSlug(tenantSlug);
    const accountStatus: AccountStatus = customerStatus === 'Gekündigt' ? 'paused' : 'active';

    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim().slice(0, 120),
        customer_number: customerNumber.trim().slice(0, 40),
        company: company.trim().slice(0, 140),
        phone: phone.trim().slice(0, 40),
        tenant_slug: cleanSlug,
        pb_url: trimmedPbUrl,
        docker_container: dockerContainer.trim().slice(0, 80),
        plan,
        plan_price: Math.max(0, Number(planPrice) || PLAN_CATALOG[plan].price),
        customer_status: customerStatus,
        account_status: accountStatus,
        trial_ends_at: trialEndsAt ? new Date(trialEndsAt).toISOString() : '',
        contract_start: contractStart ? new Date(contractStart).toISOString() : '',
        next_billing_date: nextBilling ? new Date(nextBilling).toISOString() : '',
        payment_method: paymentMethod,
        payment_method_label: paymentMethod,
        payment_status: paymentStatus,
        strasse: strasse.trim().slice(0, 160),
        plz: plz.trim().slice(0, 20),
        ort: ort.trim().slice(0, 100),
        ust_id: ustId.trim().slice(0, 40),
        rechnungs_email: rechnungsEmail.trim().toLowerCase(),
      };
      if (isEdit && customer) {
        await pb.collection('users').update(customer.id, payload);
        onNotify('Kundendaten wurden aktualisiert.', 'success');
      } else {
        await pb.collection('users').create({
          ...payload,
          email: email.trim().toLowerCase(),
          emailVisibility: true,
          password,
          passwordConfirm: password,
          role: 'kunde',
        });
        onNotify('Kunde wurde erfolgreich angelegt.', 'success');
      }
      onSaved();
      onClose();
    } catch (err) {
      onNotify(getErrorMessage(err, 'Kunde konnte nicht gespeichert werden.'), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? customer?.name || 'Kunde bearbeiten' : 'Neuer Kunde'}
      subtitle={isEdit ? customer?.email : 'Kundenkonto inkl. Tenant-PB & Docker-Zuordnung anlegen'}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cust-name" className={LABEL_CLASS}>
              Ansprechpartner / Name *
            </label>
            <input
              id="cust-name"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="cust-nr" className={LABEL_CLASS}>
              Kundennummer
            </label>
            <input
              id="cust-nr"
              maxLength={40}
              value={customerNumber}
              onChange={(e) => setCustomerNumber(e.target.value)}
              placeholder="z. B. KD-67417"
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
        </div>

        {!isEdit && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cust-email" className={LABEL_CLASS}>
                Login E-Mail *
              </label>
              <input
                id="cust-email"
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (!rechnungsEmail) setRechnungsEmail(e.target.value);
                }}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="cust-pw" className={LABEL_CLASS}>
                Start-Passwort (mind. 8 Zeichen) *
              </label>
              <input
                id="cust-pw"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cust-company" className={LABEL_CLASS}>
              Firma
            </label>
            <input
              id="cust-company"
              maxLength={140}
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="cust-phone" className={LABEL_CLASS}>
              Telefon
            </label>
            <input
              id="cust-phone"
              maxLength={40}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        {/* Tenant / PocketBase / Docker mapping */}
        <div className="pt-2 border-t border-[#EDF0F5] dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="cust-slug" className={LABEL_CLASS}>
              Tenant Slug
            </label>
            <input
              id="cust-slug"
              maxLength={40}
              value={tenantSlug}
              onChange={(e) => handleSlugChange(e.target.value)}
              placeholder="z. B. zuzul"
              className={`${INPUT_CLASS} font-mono`}
            />
          </div>
          <div>
            <label htmlFor="cust-pb" className={LABEL_CLASS}>
              PB URL
            </label>
            <input
              id="cust-pb"
              type="url"
              value={pbUrl}
              onChange={(e) => setPbUrl(e.target.value)}
              placeholder="https://pb-zuzul.bructa.de"
              className={`${INPUT_CLASS} font-mono text-xs`}
            />
          </div>
          <div>
            <label htmlFor="cust-docker" className={LABEL_CLASS}>
              Docker Container Name
            </label>
            <input
              id="cust-docker"
              maxLength={80}
              value={dockerContainer}
              onChange={(e) => setDockerContainer(e.target.value)}
              placeholder="pb-zuzul"
              className={`${INPUT_CLASS} font-mono`}
            />
          </div>
        </div>

        {/* Tarif, Status, Dates */}
        <div className="pt-2 border-t border-[#EDF0F5] dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="cust-plan" className={LABEL_CLASS}>
              Tarif
            </label>
            <select
              id="cust-plan"
              value={plan}
              onChange={(e) => {
                const next = e.target.value as PlanName;
                setPlan(next);
                setPlanPrice(String(PLAN_CATALOG[next].price));
              }}
              className={SELECT_CLASS}
            >
              <option value="STANDALONE">STANDALONE ({PLAN_CATALOG.STANDALONE.price} €)</option>
              <option value="COMPLETE">COMPLETE ({PLAN_CATALOG.COMPLETE.price} €)</option>
              <option value="TEAM">TEAM ({PLAN_CATALOG.TEAM.price} €)</option>
            </select>
          </div>
          <div>
            <label htmlFor="cust-price" className={LABEL_CLASS}>
              Monatspreis (€)
            </label>
            <input
              id="cust-price"
              type="number"
              min="0"
              step="0.01"
              value={planPrice}
              onChange={(e) => setPlanPrice(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="cust-status" className={LABEL_CLASS}>
              Status
            </label>
            <select
              id="cust-status"
              value={customerStatus}
              onChange={(e) => setCustomerStatus(e.target.value as CustomerStatus)}
              className={SELECT_CLASS}
            >
              <option value="Aktiv">Aktiv</option>
              <option value="Testphase">Testphase</option>
              <option value="Überfällig">Überfällig</option>
              <option value="Gekündigt">Gekündigt</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="cust-trial" className={LABEL_CLASS}>
              Testphase endet am
            </label>
            <input
              id="cust-trial"
              type="date"
              value={trialEndsAt}
              onChange={(e) => setTrialEndsAt(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="cust-start" className={LABEL_CLASS}>
              Vertragsstart
            </label>
            <input
              id="cust-start"
              type="date"
              value={contractStart}
              onChange={(e) => setContractStart(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="cust-bill" className={LABEL_CLASS}>
              Nächste Abbuchung
            </label>
            <input
              id="cust-bill"
              type="date"
              value={nextBilling}
              onChange={(e) => setNextBilling(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cust-pay-method" className={LABEL_CLASS}>
              Zahlungsmethode
            </label>
            <select
              id="cust-pay-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethodType)}
              className={SELECT_CLASS}
            >
              <option value="SEPA">SEPA</option>
              <option value="Überweisung">Überweisung</option>
              <option value="Kreditkarte">Kreditkarte</option>
            </select>
          </div>
          <div>
            <label htmlFor="cust-pay-status" className={LABEL_CLASS}>
              Zahlungsstatus
            </label>
            <select
              id="cust-pay-status"
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
              className={SELECT_CLASS}
            >
              <option value="Bezahlt">Bezahlt</option>
              <option value="Offen">Offen</option>
              <option value="Fehlgeschlagen">Fehlgeschlagen</option>
            </select>
          </div>
        </div>

        <div className="pt-2 border-t border-[#EDF0F5] dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="cust-strasse" className={LABEL_CLASS}>
              Straße + Hausnummer
            </label>
            <input
              id="cust-strasse"
              maxLength={160}
              value={strasse}
              onChange={(e) => setStrasse(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="cust-plz" className={LABEL_CLASS}>
                PLZ
              </label>
              <input
                id="cust-plz"
                maxLength={20}
                value={plz}
                onChange={(e) => setPlz(e.target.value)}
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label htmlFor="cust-ort" className={LABEL_CLASS}>
                Ort
              </label>
              <input
                id="cust-ort"
                maxLength={100}
                value={ort}
                onChange={(e) => setOrt(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cust-rec-email" className={LABEL_CLASS}>
              Rechnungs-E-Mail
            </label>
            <input
              id="cust-rec-email"
              type="email"
              value={rechnungsEmail}
              onChange={(e) => setRechnungsEmail(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="cust-ust" className={LABEL_CLASS}>
              USt-ID / Steuernummer
            </label>
            <input
              id="cust-ust"
              maxLength={40}
              value={ustId}
              onChange={(e) => setUstId(e.target.value)}
              placeholder="DE..."
              className={`${INPUT_CLASS} font-mono`}
            />
          </div>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
          {isEdit && customer && onOpenChat ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenChat(customer.id);
              }}
              className={SECONDARY_BTN_CLASS}
            >
              Nachricht öffnen
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={onClose} className={SECONDARY_BTN_CLASS}>
              Abbrechen
            </button>
            <button type="submit" disabled={busy} className={PRIMARY_BTN_CLASS}>
              {busy ? 'Speichert...' : isEdit ? 'Speichern' : 'Kunde anlegen'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

interface OrderModalProps {
  open: boolean;
  order: OrderRecord | null;
  defaultCustomerId?: string;
  customers: PortalUser[];
  onClose: () => void;
  onSaved: () => void;
  onNotify: NotifyFn;
}

export function OrderModal({
  open,
  order,
  defaultCustomerId,
  customers,
  onClose,
  onSaved,
  onNotify,
}: OrderModalProps) {
  const isEdit = Boolean(order);
  const [customerId, setCustomerId] = useState('');
  const [title, setTitle] = useState('');
  const [serviceType, setServiceType] = useState('');
  const [propertyName, setPropertyName] = useState('');
  const [status, setStatus] = useState<OrderStatus>('planned');
  const [progress, setProgress] = useState(0);
  const [amount, setAmount] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<FileList | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (order) {
      setCustomerId(order.customer);
      setTitle(order.title);
      setServiceType(order.service_type || '');
      setPropertyName(order.property_name || '');
      setStatus(order.status);
      setProgress(order.progress ?? 0);
      setAmount(order.amount ? String(order.amount) : '');
      setScheduledAt(order.scheduled_at ? new Date(order.scheduled_at).toISOString().slice(0, 16) : '');
      setAssignedTo(order.assigned_to || '');
      setNotes(order.notes || '');
      setPhotos(null);
    } else {
      setCustomerId(defaultCustomerId || customers[0]?.id || '');
      setTitle('');
      setServiceType('PocketBase Setup');
      setPropertyName('');
      setStatus('planned');
      setProgress(0);
      setAmount('');
      setScheduledAt('');
      setAssignedTo('');
      setNotes('');
      setPhotos(null);
    }
  }, [open, order, customers, defaultCustomerId]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!customerId || !title.trim()) {
      onNotify('Bitte Kunde und Auftragstitel auswählen.', 'error');
      return;
    }

    const safeProgress = Math.max(0, Math.min(100, status === 'completed' ? 100 : progress));
    const safeAmount = Math.max(0, Number(amount) || 0);
    const isoScheduled = scheduledAt ? new Date(scheduledAt).toISOString() : '';

    setBusy(true);
    try {
      if (photos && photos.length > 0) {
        const fd = new FormData();
        fd.append('customer', customerId);
        fd.append('title', title.trim().slice(0, 180));
        fd.append('service_type', serviceType.trim().slice(0, 80));
        fd.append('property_name', propertyName.trim().slice(0, 140));
        fd.append('status', status);
        fd.append('progress', String(safeProgress));
        fd.append('amount', String(safeAmount));
        fd.append('scheduled_at', isoScheduled);
        fd.append('assigned_to', assignedTo.trim().slice(0, 100));
        fd.append('notes', notes.trim().slice(0, 2000));
        for (const file of Array.from(photos).slice(0, 8)) {
          if (file.size <= 10 * 1024 * 1024) {
            fd.append('protocol_photos', file);
          }
        }
        if (isEdit && order) await pb.collection('orders').update(order.id, fd);
        else await pb.collection('orders').create(fd);
      } else {
        const payload = {
          customer: customerId,
          title: title.trim().slice(0, 180),
          service_type: serviceType.trim().slice(0, 80),
          property_name: propertyName.trim().slice(0, 140),
          status,
          progress: safeProgress,
          amount: safeAmount,
          scheduled_at: isoScheduled,
          assigned_to: assignedTo.trim().slice(0, 100),
          notes: notes.trim().slice(0, 2000),
        };
        if (isEdit && order) await pb.collection('orders').update(order.id, payload);
        else await pb.collection('orders').create(payload);
      }

      onNotify(isEdit ? 'Auftrag aktualisiert.' : 'Auftrag erstellt.', 'success');
      onSaved();
      onClose();
    } catch (err) {
      onNotify(getErrorMessage(err, 'Auftrag konnte nicht gespeichert werden.'), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Auftrag bearbeiten' : 'Neuer Auftrag'}
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="ord-cust" className={LABEL_CLASS}>
            Kunde *
          </label>
          <select
            id="ord-cust"
            required
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">Kunde wählen...</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.company ? `(${c.company})` : `(${c.email})`}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ord-title" className={LABEL_CLASS}>
            Titel *
          </label>
          <input
            id="ord-title"
            required
            maxLength={180}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="z. B. Tenant Docker & PocketBase Setup"
            className={INPUT_CLASS}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ord-service" className={LABEL_CLASS}>
              Leistung / Bereich
            </label>
            <input
              id="ord-service"
              maxLength={80}
              value={serviceType}
              onChange={(e) => setServiceType(e.target.value)}
              placeholder="z. B. Automation, BauStimme"
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="ord-prop" className={LABEL_CLASS}>
              Objekt / Standort
            </label>
            <input
              id="ord-prop"
              maxLength={140}
              value={propertyName}
              onChange={(e) => setPropertyName(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="ord-status" className={LABEL_CLASS}>
              Status
            </label>
            <select
              id="ord-status"
              value={status}
              onChange={(e) => {
                const next = e.target.value as OrderStatus;
                setStatus(next);
                if (next === 'completed') setProgress(100);
              }}
              className={SELECT_CLASS}
            >
              <option value="planned">Geplant</option>
              <option value="in_progress">In Bearbeitung</option>
              <option value="overdue">Überfällig</option>
              <option value="completed">Abgeschlossen</option>
            </select>
          </div>
          <div>
            <label htmlFor="ord-progress" className={LABEL_CLASS}>
              Fortschritt ({status === 'completed' ? 100 : progress}%)
            </label>
            <input
              id="ord-progress"
              type="range"
              min="0"
              max="100"
              step="5"
              value={status === 'completed' ? 100 : progress}
              onChange={(e) => setProgress(Number(e.target.value))}
              className="w-full mt-2.5 accent-[#FF6B00]"
            />
          </div>
          <div>
            <label htmlFor="ord-amount" className={LABEL_CLASS}>
              Betrag (€)
            </label>
            <input
              id="ord-amount"
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ord-date" className={LABEL_CLASS}>
              Termin
            </label>
            <input
              id="ord-date"
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="ord-assigned" className={LABEL_CLASS}>
              Mitarbeiter
            </label>
            <input
              id="ord-assigned"
              maxLength={100}
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
              placeholder="z. B. Markus Weber"
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div>
          <label htmlFor="ord-notes" className={LABEL_CLASS}>
            Notizen & Protokolltext
          </label>
          <textarea
            id="ord-notes"
            rows={3}
            maxLength={2000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor="ord-photos" className={LABEL_CLASS}>
            Protokollfotos hinzufügen (JPG/PNG/WebP, max. 10 MB)
          </label>
          <input
            id="ord-photos"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => setPhotos(e.target.files)}
            className="block w-full text-xs text-[#475569] dark:text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-[#DCE2EC] dark:file:border-slate-700 file:bg-[#F1F5F9] dark:file:bg-slate-800/80 file:text-[#0A1F44] dark:file:text-slate-100 file:text-xs file:font-semibold hover:file:bg-[#E2E8F0] dark:hover:file:bg-slate-800"
          />
        </div>

        <div className="pt-2 flex items-center justify-end gap-2.5">
          <button type="button" onClick={onClose} className={SECONDARY_BTN_CLASS}>
            Abbrechen
          </button>
          <button type="submit" disabled={busy} className={PRIMARY_BTN_CLASS}>
            {busy ? 'Speichert...' : isEdit ? 'Speichern' : 'Auftrag anlegen'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface InvoiceModalProps {
  open: boolean;
  invoice: InvoiceRecord | null;
  defaultCustomerId?: string;
  customers: PortalUser[];
  onClose: () => void;
  onSaved: () => void;
  onNotify: NotifyFn;
}

export function InvoiceModal({
  open,
  invoice,
  defaultCustomerId,
  customers,
  onClose,
  onSaved,
  onNotify,
}: InvoiceModalProps) {
  const isEdit = Boolean(invoice);
  const [customerId, setCustomerId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [amountGross, setAmountGross] = useState('');
  const [rechnungsEmail, setRechnungsEmail] = useState('');
  const [status, setStatus] = useState<InvoiceStatus>('open');
  const [issuedAt, setIssuedAt] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [paymentUrl, setPaymentUrl] = useState('');
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (invoice) {
      setCustomerId(invoice.customer);
      setInvoiceNumber(invoice.invoice_number);
      setDescription(invoice.description || '');
      setAmount(String(invoice.amount ?? ''));
      setAmountGross(
        String(
          invoice.amount_gross ??
            (invoice.amount ? Number((invoice.amount * 1.19).toFixed(2)) : ''),
        ),
      );
      const cust = customers.find((c) => c.id === invoice.customer);
      setRechnungsEmail(invoice.rechnungs_email || cust?.rechnungs_email || cust?.email || '');
      setStatus(invoice.status);
      setIssuedAt(toInputDate(invoice.issued_at));
      setDueAt(toInputDate(invoice.due_at));
      setPaymentUrl(invoice.payment_url || '');
      setPdfFile(null);
    } else {
      const today = new Date();
      const due = new Date(today.getTime() + 14 * 24 * 60 * 60 * 1000);
      const initialCustId = defaultCustomerId || customers[0]?.id || '';
      const cust = customers.find((c) => c.id === initialCustId);
      setCustomerId(initialCustId);
      setInvoiceNumber(`RE-${today.getFullYear()}-${String(Math.floor(100 + Math.random() * 900))}`);
      setDescription('');
      setAmount('');
      setAmountGross('');
      setRechnungsEmail(cust?.rechnungs_email || cust?.email || '');
      setStatus('open');
      setIssuedAt(today.toISOString().slice(0, 10));
      setDueAt(due.toISOString().slice(0, 10));
      setPaymentUrl('');
      setPdfFile(null);
    }
  }, [open, invoice, customers, defaultCustomerId]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!customerId || !invoiceNumber.trim() || !amount) {
      onNotify('Bitte Kunde, Rechnungsnummer und Betrag angeben.', 'error');
      return;
    }

    const trimmedUrl = paymentUrl.trim();
    if (trimmedUrl && !safeExternalUrl(trimmedUrl)) {
      onNotify('Der Zahlungslink muss eine gültige https://-URL sein.', 'error');
      return;
    }

    const netVal = Math.max(0, Number(amount) || 0);
    const grossVal =
      amountGross.trim() !== ''
        ? Math.max(0, Number(amountGross) || netVal)
        : Number((netVal * 1.19).toFixed(2));
    const paidAt = status === 'paid' ? invoice?.paid_at || new Date().toISOString() : '';

    setBusy(true);
    try {
      if (pdfFile) {
        if (pdfFile.size > 15 * 1024 * 1024) {
          onNotify('Die PDF-Datei darf maximal 15 MB groß sein.', 'error');
          setBusy(false);
          return;
        }
        const fd = new FormData();
        fd.append('customer', customerId);
        fd.append('invoice_number', invoiceNumber.trim().slice(0, 60));
        fd.append('description', description.trim().slice(0, 240));
        fd.append('amount', String(netVal));
        fd.append('amount_gross', String(grossVal));
        fd.append('rechnungs_email', rechnungsEmail.trim().toLowerCase());
        fd.append('status', status);
        fd.append('issued_at', issuedAt ? new Date(issuedAt).toISOString() : '');
        fd.append('due_at', dueAt ? new Date(dueAt).toISOString() : '');
        fd.append('paid_at', paidAt);
        fd.append('payment_url', trimmedUrl);
        fd.append('pdf_file', pdfFile);
        if (isEdit && invoice) await pb.collection('invoices').update(invoice.id, fd);
        else await pb.collection('invoices').create(fd);
      } else {
        const payload = {
          customer: customerId,
          invoice_number: invoiceNumber.trim().slice(0, 60),
          description: description.trim().slice(0, 240),
          amount: netVal,
          amount_gross: grossVal,
          rechnungs_email: rechnungsEmail.trim().toLowerCase(),
          status,
          issued_at: issuedAt ? new Date(issuedAt).toISOString() : '',
          due_at: dueAt ? new Date(dueAt).toISOString() : '',
          paid_at: paidAt,
          payment_url: trimmedUrl,
        };
        if (isEdit && invoice) await pb.collection('invoices').update(invoice.id, payload);
        else await pb.collection('invoices').create(payload);
      }
      onNotify(isEdit ? 'Rechnung aktualisiert.' : 'Rechnung erstellt.', 'success');
      onSaved();
      onClose();
    } catch (err) {
      onNotify(getErrorMessage(err, 'Rechnung konnte nicht gespeichert werden.'), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Rechnung bearbeiten' : 'Neue Rechnung'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="inv-cust" className={LABEL_CLASS}>
            Kunde *
          </label>
          <select
            id="inv-cust"
            required
            value={customerId}
            onChange={(e) => {
              const id = e.target.value;
              setCustomerId(id);
              const c = customers.find((item) => item.id === id);
              if (c) setRechnungsEmail(c.rechnungs_email || c.email);
            }}
            className={SELECT_CLASS}
          >
            <option value="">Kunde wählen...</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.company ? `(${c.company})` : `(${c.email})`}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="inv-nr" className={LABEL_CLASS}>
              Rechnungsnummer *
            </label>
            <input
              id="inv-nr"
              required
              maxLength={60}
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="inv-amount" className={LABEL_CLASS}>
              Netto (€) *
            </label>
            <input
              id="inv-amount"
              type="number"
              min="0"
              step="0.01"
              required
              value={amount}
              onChange={(e) => {
                const v = e.target.value;
                setAmount(v);
                const num = Number(v);
                if (v && Number.isFinite(num)) {
                  setAmountGross(String(Number((num * 1.19).toFixed(2))));
                }
              }}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="inv-gross" className={LABEL_CLASS}>
              Inkl. MwSt. (€)
            </label>
            <input
              id="inv-gross"
              type="number"
              min="0"
              step="0.01"
              value={amountGross}
              onChange={(e) => setAmountGross(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="inv-desc" className={LABEL_CLASS}>
              Beschreibung
            </label>
            <input
              id="inv-desc"
              maxLength={240}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="z. B. Monatsabo COMPLETE"
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="inv-rec-mail" className={LABEL_CLASS}>
              Rechnungs-E-Mail
            </label>
            <input
              id="inv-rec-mail"
              type="email"
              value={rechnungsEmail}
              onChange={(e) => setRechnungsEmail(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="inv-status" className={LABEL_CLASS}>
              Status
            </label>
            <select
              id="inv-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as InvoiceStatus)}
              className={SELECT_CLASS}
            >
              <option value="open">Offen</option>
              <option value="overdue">Überfällig</option>
              <option value="failed">Fehlgeschlagen</option>
              <option value="paid">Bezahlt</option>
            </select>
          </div>
          <div>
            <label htmlFor="inv-issued" className={LABEL_CLASS}>
              Datum
            </label>
            <input
              id="inv-issued"
              type="date"
              value={issuedAt}
              onChange={(e) => setIssuedAt(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="inv-due" className={LABEL_CLASS}>
              Fällig am
            </label>
            <input
              id="inv-due"
              type="date"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
        </div>

        <div>
          <label htmlFor="inv-url" className={LABEL_CLASS}>
            Externer Zahlungslink (optional, https://)
          </label>
          <input
            id="inv-url"
            type="url"
            value={paymentUrl}
            onChange={(e) => setPaymentUrl(e.target.value)}
            placeholder="https://buy.stripe.com/..."
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor="inv-pdf" className={LABEL_CLASS}>
            Rechnungs-PDF (optional, max. 15 MB)
          </label>
          <input
            id="inv-pdf"
            type="file"
            accept="application/pdf"
            onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
            className="block w-full text-xs text-[#475569] dark:text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-[#DCE2EC] dark:file:border-slate-700 file:bg-[#F1F5F9] dark:file:bg-slate-800/80 file:text-[#0A1F44] dark:file:text-slate-100 file:text-xs file:font-semibold hover:file:bg-[#E2E8F0] dark:hover:file:bg-slate-800"
          />
        </div>

        <div className="pt-2 flex items-center justify-end gap-2.5">
          <button type="button" onClick={onClose} className={SECONDARY_BTN_CLASS}>
            Abbrechen
          </button>
          <button type="submit" disabled={busy} className={PRIMARY_BTN_CLASS}>
            {busy ? 'Speichert...' : isEdit ? 'Speichern' : 'Rechnung anlegen'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface ExpenseModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  onNotify: NotifyFn;
}

export function ExpenseModal({open, onClose, onSaved, onNotify}: ExpenseModalProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Material');
  const [amount, setAmount] = useState('');
  const [incurredAt, setIncurredAt] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setCategory('Material');
    setAmount('');
    setIncurredAt(new Date().toISOString().slice(0, 10));
    setNotes('');
  }, [open]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!title.trim() || !amount || !incurredAt) {
      onNotify('Bitte Titel, Betrag und Datum ausfüllen.', 'error');
      return;
    }
    setBusy(true);
    try {
      await pb.collection('expenses').create({
        title: title.trim().slice(0, 180),
        category,
        amount: Math.max(0, Number(amount) || 0),
        incurred_at: new Date(incurredAt).toISOString(),
        notes: notes.trim().slice(0, 1000),
      });
      onNotify('Ausgabe wurde erfasst.', 'success');
      onSaved();
      onClose();
    } catch (err) {
      onNotify(getErrorMessage(err, 'Ausgabe konnte nicht gespeichert werden.'), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Neue Ausgabe">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="exp-title" className={LABEL_CLASS}>
            Bezeichnung *
          </label>
          <input
            id="exp-title"
            required
            maxLength={180}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="z. B. Hetzner Server Cluster"
            className={INPUT_CLASS}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="exp-cat" className={LABEL_CLASS}>
              Kategorie
            </label>
            <select
              id="exp-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className={SELECT_CLASS}
            >
              <option value="Personal">Personal</option>
              <option value="Material">Material</option>
              <option value="Fahrzeuge">Fahrzeuge</option>
              <option value="Software">Software</option>
              <option value="Sonstiges">Sonstiges</option>
            </select>
          </div>
          <div>
            <label htmlFor="exp-amount" className={LABEL_CLASS}>
              Betrag (€) *
            </label>
            <input
              id="exp-amount"
              type="number"
              min="0"
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="exp-date" className={LABEL_CLASS}>
              Datum *
            </label>
            <input
              id="exp-date"
              type="date"
              required
              value={incurredAt}
              onChange={(e) => setIncurredAt(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
        </div>
        <div>
          <label htmlFor="exp-notes" className={LABEL_CLASS}>
            Notiz (optional)
          </label>
          <textarea
            id="exp-notes"
            rows={2}
            maxLength={1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>
        <div className="pt-2 flex items-center justify-end gap-2.5">
          <button type="button" onClick={onClose} className={SECONDARY_BTN_CLASS}>
            Abbrechen
          </button>
          <button type="submit" disabled={busy} className={PRIMARY_BTN_CLASS}>
            {busy ? 'Speichert...' : 'Ausgabe speichern'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface DocumentModalProps {
  open: boolean;
  customers: PortalUser[];
  orders: OrderRecord[];
  onClose: () => void;
  onSaved: () => void;
  onNotify: NotifyFn;
}

export function DocumentModal({
  open,
  customers,
  orders,
  onClose,
  onSaved,
  onNotify,
}: DocumentModalProps) {
  const [customerId, setCustomerId] = useState('');
  const [orderId, setOrderId] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('Protokoll');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCustomerId(customers[0]?.id || '');
    setOrderId('');
    setTitle('');
    setCategory('Protokoll');
    setDescription('');
    setFile(null);
  }, [open, customers]);

  const customerOrders = orders.filter((o) => o.customer === customerId);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!customerId || !title.trim() || !file) {
      onNotify('Bitte Kunde, Titel und eine Datei auswählen.', 'error');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      onNotify('Die Datei darf maximal 20 MB groß sein.', 'error');
      return;
    }

    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('customer', customerId);
      if (orderId) fd.append('order', orderId);
      fd.append('title', title.trim().slice(0, 180));
      fd.append('category', category);
      fd.append('description', description.trim().slice(0, 300));
      fd.append('file', file);
      await pb.collection('documents').create(fd);
      onNotify('Dokument wurde hochgeladen.', 'success');
      onSaved();
      onClose();
    } catch (err) {
      onNotify(getErrorMessage(err, 'Dokument konnte nicht hochgeladen werden.'), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Dokument hochladen">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="doc-cust" className={LABEL_CLASS}>
              Kunde *
            </label>
            <select
              id="doc-cust"
              required
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setOrderId('');
              }}
              className={SELECT_CLASS}
            >
              <option value="">Kunde wählen...</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="doc-cat" className={LABEL_CLASS}>
              Kategorie
            </label>
            <select
              id="doc-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as DocumentCategory)}
              className={SELECT_CLASS}
            >
              <option value="Protokoll">Protokoll</option>
              <option value="Angebot">Angebot</option>
              <option value="Vertrag">Vertrag</option>
              <option value="Rechnung">Rechnung</option>
              <option value="Sonstiges">Sonstiges</option>
            </select>
          </div>
        </div>

        {customerOrders.length > 0 && (
          <div>
            <label htmlFor="doc-ord" className={LABEL_CLASS}>
              Auftrag verknüpfen (optional)
            </label>
            <select
              id="doc-ord"
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">Kein Auftrag</option>
              {customerOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="doc-title" className={LABEL_CLASS}>
            Titel *
          </label>
          <input
            id="doc-title"
            required
            maxLength={180}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="z. B. Wartungsprotokoll - Dez.pdf"
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor="doc-desc" className={LABEL_CLASS}>
            Kurzbeschreibung (optional)
          </label>
          <input
            id="doc-desc"
            maxLength={300}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="z. B. Mit Foto, GPS & Zeit"
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor="doc-file" className={LABEL_CLASS}>
            Datei (PDF/JPG/PNG/WebP, max. 20 MB) *
          </label>
          <input
            id="doc-file"
            type="file"
            required
            accept="application/pdf,image/jpeg,image/png,image/webp"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="block w-full text-xs text-[#475569] dark:text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-[#DCE2EC] dark:file:border-slate-700 file:bg-[#F1F5F9] dark:file:bg-slate-800/80 file:text-[#0A1F44] dark:file:text-slate-100 file:text-xs file:font-semibold hover:file:bg-[#E2E8F0] dark:hover:file:bg-slate-800"
          />
        </div>

        <div className="pt-2 flex items-center justify-end gap-2.5">
          <button type="button" onClick={onClose} className={SECONDARY_BTN_CLASS}>
            Abbrechen
          </button>
          <button type="submit" disabled={busy} className={PRIMARY_BTN_CLASS}>
            {busy ? 'Lädt hoch...' : 'Hochladen'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
