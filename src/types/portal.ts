export type UserRole = 'customer' | 'admin';
export type AuthCollection = 'users';
export type PlanName = 'STARTER' | 'KOMPLETT' | 'PRO';
export type AccountStatus = 'active' | 'paused';

export interface PortalUser {
  id: string;
  collectionId: string;
  collectionName: string;
  email: string;
  name: string;
  is_admin?: boolean;
  is_customer?: boolean;
  customer_number?: string;
  company?: string;
  phone?: string;
  plan?: PlanName;
  plan_price?: number;
  next_billing_date?: string;
  payment_method_label?: string;
  account_status?: AccountStatus;
  last_login_at?: string;
  created: string;
  updated: string;
}

export type OrderStatus = 'planned' | 'in_progress' | 'completed' | 'overdue';

export interface OrderRecord {
  id: string;
  collectionId: string;
  collectionName: string;
  customer: string;
  title: string;
  service_type?: string;
  property_name?: string;
  status: OrderStatus;
  progress: number;
  amount: number;
  scheduled_at?: string;
  assigned_to?: string;
  notes?: string;
  protocol_photos?: string[];
  created: string;
  updated: string;
  expand?: {
    customer?: PortalUser;
  };
}

export type InvoiceStatus = 'open' | 'paid' | 'overdue';

export interface InvoiceRecord {
  id: string;
  collectionId: string;
  collectionName: string;
  customer: string;
  order?: string;
  invoice_number: string;
  description?: string;
  amount: number;
  status: InvoiceStatus;
  issued_at?: string;
  due_at?: string;
  paid_at?: string;
  payment_url?: string;
  last_reminder_at?: string;
  pdf_file?: string;
  created: string;
  updated: string;
  expand?: {
    customer?: PortalUser;
  };
}

export type DocumentCategory = 'Protokoll' | 'Angebot' | 'Vertrag' | 'Rechnung' | 'Sonstiges';

export interface DocumentRecord {
  id: string;
  collectionId: string;
  collectionName: string;
  customer: string;
  order?: string;
  title: string;
  category: DocumentCategory;
  description?: string;
  file: string;
  created: string;
  updated: string;
  expand?: {
    customer?: PortalUser;
  };
}

export type MessageChannel = 'Portal' | 'WhatsApp' | 'Telegram' | 'E-Mail';

export interface MessageRecord {
  id: string;
  collectionId: string;
  collectionName: string;
  customer: string;
  sender_name: string;
  sender_role: UserRole;
  channel?: MessageChannel;
  body: string;
  read_by_customer: boolean;
  read_by_admin: boolean;
  created: string;
  updated: string;
  expand?: {
    customer?: PortalUser;
  };
}

export type ExpenseCategory = 'Personal' | 'Material' | 'Fahrzeuge' | 'Software' | 'Sonstiges';

export interface ExpenseRecord {
  id: string;
  collectionId: string;
  collectionName: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  incurred_at: string;
  notes?: string;
  created: string;
  updated: string;
}

export interface AuthSession {
  user: PortalUser;
  collection: AuthCollection;
  token: string;
  isAdmin: boolean;
  isCustomer: boolean;
}

export type ThemeMode = 'light' | 'dark';
export type CustomerTab = 'dashboard' | 'orders' | 'invoices' | 'documents' | 'messages' | 'billing';
export type AdminTab =
  | 'dashboard'
  | 'customers'
  | 'orders'
  | 'invoices'
  | 'plans'
  | 'documents'
  | 'messages'
  | 'finance';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error' | 'info';
}

export const PLAN_CATALOG: Record<PlanName, {price: number; label: string; summary: string}> = {
  STARTER: {
    price: 39,
    label: 'STARTER',
    summary: 'Basiszugang für einzelne Objekte mit Auftrags- und Dokumentenübersicht.',
  },
  KOMPLETT: {
    price: 99,
    label: 'KOMPLETT',
    summary: 'Vollständiges Portal mit Protokollen, Rechnungen, Chat und Objektverwaltung.',
  },
  PRO: {
    price: 149,
    label: 'PRO',
    summary: 'Erweiterte Betreuung für mehrere Standorte und priorisierte Rückmeldung.',
  },
};
