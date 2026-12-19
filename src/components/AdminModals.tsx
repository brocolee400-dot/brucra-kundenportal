import {useEffect, useState, type FormEvent} from 'react';
import {
  PLAN_CATALOG,
  type AccountStatus,
  type DocumentCategory,
  type ExpenseCategory,
  type InvoiceRecord,
  type InvoiceStatus,
  type OrderRecord,
  type OrderStatus,
  type PlanName,
  type PortalUser,
  type ToastMessage,
} from '../types/portal';
import {getErrorMessage, pb, safeExternalUrl, toInputDate} from '../lib/pocketbase';
import {
  INPUT_CLASS,
  LABEL_CLASS,
  Modal,
  PRIMARY_BTN_CLASS,
  SECONDARY_BTN_CLASS,
  SELECT_CLASS,
} from './ui';

type NotifyFn = (text: string, tone?: ToastMessage['tone']) => void;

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
  const [plan, setPlan] = useState<PlanName>('KOMPLETT');
  const [planPrice, setPlanPrice] = useState('99');
  const [nextBilling, setNextBilling] = useState('');
  const [accountStatus, setAccountStatus] = useState<AccountStatus>('active');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (customer) {
      setName(customer.name || '');
      setEmail(customer.email || '');
      setPassword('');
      setCustomerNumber(customer.customer_number || '');
      setCompany(customer.company || '');
      setPhone(customer.phone || '');
      const p = customer.plan || 'KOMPLETT';
      setPlan(p);
      setPlanPrice(String(customer.plan_price ?? PLAN_CATALOG[p].price));
      setNextBilling(toInputDate(customer.next_billing_date));
      setAccountStatus(customer.account_status || 'active');
    } else {
      setName('');
      setEmail('');
      setPassword('');
      setCustomerNumber('');
      setCompany('');
      setPhone('');
      setPlan('KOMPLETT');
      setPlanPrice('99');
      setNextBilling('');
      setAccountStatus('active');
    }
  }, [open, customer]);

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

    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim().slice(0, 120),
        customer_number: customerNumber.trim().slice(0, 40),
        company: company.trim().slice(0, 140),
        phone: phone.trim().slice(0, 40),
        plan,
        plan_price: Math.max(0, Number(planPrice) || PLAN_CATALOG[plan].price),
        next_billing_date: nextBilling ? new Date(nextBilling).toISOString() : '',
        account_status: accountStatus,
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
          is_admin: false,
          is_customer: true,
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
      subtitle={isEdit ? customer?.email : 'Kundenkonto in PocketBase anlegen'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cust-name" className={LABEL_CLASS}>
              Name *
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
              placeholder="z. B. 2847"
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
        </div>

        {!isEdit && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cust-email" className={LABEL_CLASS}>
                E-Mail *
              </label>
              <input
                id="cust-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
              <option value="STARTER">STARTER (39 €)</option>
              <option value="KOMPLETT">KOMPLETT (99 €)</option>
              <option value="PRO">PRO (149 €)</option>
            </select>
          </div>
          <div>
            <label htmlFor="cust-price" className={LABEL_CLASS}>
              Preis / Monat (€)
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
              value={accountStatus}
              onChange={(e) => setAccountStatus(e.target.value as AccountStatus)}
              className={SELECT_CLASS}
            >
              <option value="active">Aktiv</option>
              <option value="paused">Pausiert</option>
            </select>
          </div>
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
  customers: PortalUser[];
  onClose: () => void;
  onSaved: () => void;
  onNotify: NotifyFn;
}

export function OrderModal({open, order, customers, onClose, onSaved, onNotify}: OrderModalProps) {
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
      setCustomerId(customers[0]?.id || '');
      setTitle('');
      setServiceType('Hausmeister Pro');
      setPropertyName('');
      setStatus('planned');
      setProgress(0);
      setAmount('');
      setScheduledAt('');
      setAssignedTo('');
      setNotes('');
      setPhotos(null);
    }
  }, [open, order, customers]);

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
            placeholder="z. B. Winterdienst - Objekt A"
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
              placeholder="z. B. Hausmeister Pro, BauStimme"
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
  customers: PortalUser[];
  onClose: () => void;
  onSaved: () => void;
  onNotify: NotifyFn;
}

export function InvoiceModal({
  open,
  invoice,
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
      setStatus(invoice.status);
      setIssuedAt(toInputDate(invoice.issued_at));
      setDueAt(toInputDate(invoice.due_at));
      setPaymentUrl(invoice.payment_url || '');
      setPdfFile(null);
    } else {
      const today = new Date();
      const due = new Date(today.getTime() + 14 * 24 * 60 * 60 * 1000);
      setCustomerId(customers[0]?.id || '');
      setInvoiceNumber(`RE-${today.getFullYear()}-${String(Math.floor(100 + Math.random() * 900))}`);
      setDescription('');
      setAmount('');
      setStatus('open');
      setIssuedAt(today.toISOString().slice(0, 10));
      setDueAt(due.toISOString().slice(0, 10));
      setPaymentUrl('');
      setPdfFile(null);
    }
  }, [open, invoice, customers]);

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

    const paidAt =
      status === 'paid' ? invoice?.paid_at || new Date().toISOString() : '';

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
        fd.append('amount', String(Math.max(0, Number(amount) || 0)));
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
          amount: Math.max(0, Number(amount) || 0),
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
              Betrag (€) *
            </label>
            <input
              id="inv-amount"
              type="number"
              min="0"
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
        </div>

        <div>
          <label htmlFor="inv-desc" className={LABEL_CLASS}>
            Beschreibung
          </label>
          <input
            id="inv-desc"
            maxLength={240}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="z. B. Winterdienst Dezember"
            className={INPUT_CLASS}
          />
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
            placeholder="z. B. Streugut Lieferung"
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
