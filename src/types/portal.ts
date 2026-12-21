export type UserRole = 'customer' | 'admin';
export type AuthCollection = 'users' | '_superusers';
export type PlanName = 'STANDALONE' | 'COMPLETE' | 'TEAM';
export type LegacyPlanName = PlanName | 'STARTER' | 'KOMPLETT' | 'PRO';
export type AccountStatus = 'active' | 'paused';
export type CustomerStatus = 'Aktiv' | 'Testphase' | 'Überfällig' | 'Gekündigt';
export type PaymentMethodType = 'SEPA' | 'Überweisung' | 'Kreditkarte';
export type PaymentStatus = 'Bezahlt' | 'Offen' | 'Fehlgeschlagen';

export interface PortalUser {
  id: string;
  collectionId: string;
  collectionName: string;
  email: string;
  name: string;
  role?: string;
  customer_number?: string;
  tenant_slug?: string;
  pb_url?: string;
  docker_container?: string;
  company?: string;
  phone?: string;
  strasse?: string;
  plz?: string;
  ort?: string;
  ust_id?: string;
  rechnungs_email?: string;
  billing_strasse?: string;
  billing_plz?: string;
  billing_ort?: string;
  billing_same_as_company?: boolean;
  plan?: PlanName;
  plan_price?: number;
  customer_status?: CustomerStatus;
  trial_ends_at?: string;
  contract_start?: string;
  next_billing_date?: string;
  auto_renew?: boolean;
  canceled_at?: string;
  payment_method?: PaymentMethodType;
  payment_status?: PaymentStatus;
  payment_method_label?: string;
  iban?: string;
  kontoinhaber?: string;
  sepa_mandat_am?: string;
  sepa_mandat_accepted?: boolean;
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

export type InvoiceStatus = 'open' | 'paid' | 'overdue' | 'failed';

export interface InvoiceRecord {
  id: string;
  collectionId: string;
  collectionName: string;
  customer: string;
  order?: string;
  invoice_number: string;
  description?: string;
  amount: number;
  amount_gross?: number;
  rechnungs_email?: string;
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
  role: UserRole;
}

export type ThemeMode = 'light' | 'dark';
export type CustomerTab =
  | 'dashboard'
  | 'orders'
  | 'invoices'
  | 'documents'
  | 'messages'
  | 'billing'
  | 'profile';
export type AdminTab =
  | 'dashboard'
  | 'customers'
  | 'trials'
  | 'orders'
  | 'invoices'
  | 'plans'
  | 'modules'
  | 'documents'
  | 'messages'
  | 'finance'
  | 'settings';

export type PortalApp = 'Hausmeister Pro' | 'BauStimme' | 'Portal' | 'Automatisierung';

export type ModuleIconKey =
  | 'CheckSquare'
  | 'Clock'
  | 'Trees'
  | 'FolderOpen'
  | 'Receipt'
  | 'MessageSquare'
  | 'Users'
  | 'Building2'
  | 'BarChart3'
  | 'FileSpreadsheet'
  | 'BookOpen'
  | 'Blocks'
  | 'Briefcase'
  | 'Globe'
  | 'Snowflake'
  | 'Wrench'
  | 'Settings';

export interface ModuleDefinition {
  id: string;
  name: string;
  pbField: string;
  priceMonthly: number;
  description: string;
  icon: ModuleIconKey;
  app: PortalApp;
  globalEnabled: boolean;
  isCustom?: boolean;
}

export type CustomerModuleFlags = Record<string, boolean>;
export type PlanModuleMap = Record<PlanName, Record<string, boolean>>;

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error' | 'info';
}

export const PLAN_CATALOG: Record<PlanName, {price: number; label: string; summary: string}> = {
  STANDALONE: {
    price: 49,
    label: 'STANDALONE',
    summary: 'Eigene PocketBase-Instanz mit Basis-Modulen für Aufträge, Dokumente und Rechnungen.',
  },
  COMPLETE: {
    price: 99,
    label: 'COMPLETE',
    summary: 'Vollständiges Portal inkl. Docker-Tenant, Protokollen, Chat, Mahnwesen und SEPA-Abrechnung.',
  },
  TEAM: {
    price: 179,
    label: 'TEAM',
    summary: 'Mehrbenutzer-Betrieb für Mitarbeiter & Standorte mit priorisiertem Support und Automationen.',
  },
};
