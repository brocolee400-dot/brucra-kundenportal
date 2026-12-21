import {
  BarChart3,
  Blocks,
  BookOpen,
  Briefcase,
  Building2,
  CheckSquare,
  Clock,
  FileSpreadsheet,
  FolderOpen,
  Globe,
  MessageSquare,
  Receipt,
  Settings,
  Snowflake,
  Trees,
  Users,
  Wrench,
} from 'lucide-react';
import {createElement, type ReactNode} from 'react';
import type {
  CustomerModuleFlags,
  ModuleDefinition,
  ModuleIconKey,
  PlanModuleMap,
  PlanName,
  PortalApp,
  PortalUser,
} from '../types/portal';
import {pb} from './pocketbase';

export const PORTAL_APPS: readonly PortalApp[] = [
  'Hausmeister Pro',
  'BauStimme',
  'Portal',
  'Automatisierung',
] as const;

export const MODULE_ICON_OPTIONS: Array<{value: ModuleIconKey; label: string}> = [
  {value: 'CheckSquare', label: 'Aufgaben (Häkchen)'},
  {value: 'Clock', label: 'Zeit / Uhr'},
  {value: 'Trees', label: 'Garten / Bäume'},
  {value: 'Snowflake', label: 'Winterdienst / Schnee'},
  {value: 'Wrench', label: 'Wartung / Werkzeug'},
  {value: 'FolderOpen', label: 'Dokumente / Ordner'},
  {value: 'Receipt', label: 'Rechnungen / Beleg'},
  {value: 'MessageSquare', label: 'Nachrichten / Chat'},
  {value: 'Users', label: 'Team / Personen'},
  {value: 'Building2', label: 'Kunden / Gebäude'},
  {value: 'BarChart3', label: 'Finanzen / Diagramm'},
  {value: 'FileSpreadsheet', label: 'DATEV / Tabelle'},
  {value: 'BookOpen', label: 'Lexoffice / Buchhaltung'},
  {value: 'Briefcase', label: 'Pakete / Koffer'},
  {value: 'Blocks', label: 'Module / Bausteine'},
  {value: 'Globe', label: 'Web / Homepage'},
  {value: 'Settings', label: 'Workflow / Einstellungen'},
];

const MODULES_STORAGE_KEY = 'bructa_modules_catalog_v1';
const PLAN_MODULES_STORAGE_KEY = 'bructa_plan_modules_v1';
const CUSTOMER_MODULES_PREFIX = 'bructa_customer_modules_v1_';

export const DEFAULT_MODULES: ModuleDefinition[] = [
  // Hausmeister Pro
  {
    id: 'hm-aufgaben',
    name: 'Aufgaben',
    pbField: 'modul_aufgaben',
    priceMonthly: 0,
    description: 'Aufgabenverwaltung, Checklisten und Status-Updates für Mitarbeiter.',
    icon: 'CheckSquare',
    app: 'Hausmeister Pro',
    globalEnabled: true,
  },
  {
    id: 'hm-zeit',
    name: 'Zeit tracking',
    pbField: 'modul_zeit',
    priceMonthly: 0,
    description: 'Arbeitszeiterfassung mit Timer direkt an Aufgaben und Objekten.',
    icon: 'Clock',
    app: 'Hausmeister Pro',
    globalEnabled: true,
  },
  {
    id: 'hm-garten',
    name: 'Garten',
    pbField: 'modul_garten',
    priceMonthly: 0,
    description: 'Grünflächenpflege, Saisonplanung und Gartenprotokolle.',
    icon: 'Trees',
    app: 'Hausmeister Pro',
    globalEnabled: true,
  },
  {
    id: 'hm-dokumente',
    name: 'Dokumente',
    pbField: 'modul_dokumente',
    priceMonthly: 0,
    description: 'Dateiverwaltung für Protokolle, Verträge und Nachweise.',
    icon: 'FolderOpen',
    app: 'Hausmeister Pro',
    globalEnabled: true,
  },
  {
    id: 'hm-rechnungen',
    name: 'Rechnungen',
    pbField: 'modul_rechnungen',
    priceMonthly: 0,
    description: 'Rechnungserstellung, PDF-Export und Zahlungsstatus.',
    icon: 'Receipt',
    app: 'Hausmeister Pro',
    globalEnabled: true,
  },
  {
    id: 'hm-nachrichten',
    name: 'Nachrichten',
    pbField: 'modul_nachrichten',
    priceMonthly: 0,
    description: 'Direkte Kommunikation zwischen Kunden und Betrieb.',
    icon: 'MessageSquare',
    app: 'Hausmeister Pro',
    globalEnabled: true,
  },
  {
    id: 'hm-team',
    name: 'Team',
    pbField: 'modul_team',
    priceMonthly: 0,
    description: 'Mitarbeiterübersicht, Einsätze und Aufgabenverteilung.',
    icon: 'Users',
    app: 'Hausmeister Pro',
    globalEnabled: true,
  },
  {
    id: 'hm-kunden',
    name: 'Kunden',
    pbField: 'modul_kunden',
    priceMonthly: 0,
    description: 'Kundenstamm, Objekte und Ansprechpartner verwalten.',
    icon: 'Building2',
    app: 'Hausmeister Pro',
    globalEnabled: true,
  },
  {
    id: 'hm-finanzen',
    name: 'Finanzen',
    pbField: 'modul_finanzen',
    priceMonthly: 0,
    description: 'Einnahmen, Ausgaben und Monatsübersichten.',
    icon: 'BarChart3',
    app: 'Hausmeister Pro',
    globalEnabled: true,
  },
  {
    id: 'hm-datev',
    name: 'DATEV Export',
    pbField: 'datev_aktiv',
    priceMonthly: 9,
    description: 'Automatischer Export im DATEV-Format für den Steuerberater.',
    icon: 'FileSpreadsheet',
    app: 'Hausmeister Pro',
    globalEnabled: true,
  },
  {
    id: 'hm-lexoffice',
    name: 'Lexoffice',
    pbField: 'lexoffice_aktiv',
    priceMonthly: 9,
    description: 'Schnittstelle zur Synchronisation von Belegen mit Lexoffice.',
    icon: 'BookOpen',
    app: 'Hausmeister Pro',
    globalEnabled: true,
  },

  // Portal
  {
    id: 'pt-kunden',
    name: 'Kunden',
    pbField: 'portal_kunden',
    priceMonthly: 0,
    description: 'Zentrale Kunden- und Tenant-Verwaltung im Admin Portal.',
    icon: 'Users',
    app: 'Portal',
    globalEnabled: true,
  },
  {
    id: 'pt-rechnungen',
    name: 'Rechnungen',
    pbField: 'portal_rechnungen',
    priceMonthly: 0,
    description: 'BRUCTA-Abrechnung und Mahnwesen für alle Tenants.',
    icon: 'Receipt',
    app: 'Portal',
    globalEnabled: true,
  },
  {
    id: 'pt-pakete',
    name: 'Pakete',
    pbField: 'portal_pakete',
    priceMonthly: 0,
    description: 'Verwaltung von Paketen & Tarifen (STANDALONE / COMPLETE / TEAM).',
    icon: 'Briefcase',
    app: 'Portal',
    globalEnabled: true,
  },
  {
    id: 'pt-module',
    name: 'Module',
    pbField: 'portal_module',
    priceMonthly: 0,
    description: 'Zentrale Feature-Steuerung und Menü-Sichtbarkeit pro Tenant.',
    icon: 'Blocks',
    app: 'Portal',
    globalEnabled: true,
  },
  {
    id: 'pt-finanzen',
    name: 'Finanzen',
    pbField: 'portal_finanzen',
    priceMonthly: 0,
    description: 'Umsatz, MRR und Kostenauswertung über alle Apps.',
    icon: 'BarChart3',
    app: 'Portal',
    globalEnabled: true,
  },
  {
    id: 'pt-homepage',
    name: 'BructaHomePage',
    pbField: 'portal_homepage',
    priceMonthly: 0,
    description: 'Anbindung und Inhaltssteuerung für bructa.de.',
    icon: 'Globe',
    app: 'Portal',
    globalEnabled: true,
  },
  {
    id: 'pt-dokumente',
    name: 'Dokumente',
    pbField: 'portal_dokumente',
    priceMonthly: 0,
    description: 'Verträge, Protokolle und freigegebene Dateien.',
    icon: 'FolderOpen',
    app: 'Portal',
    globalEnabled: true,
  },
  {
    id: 'pt-nachrichten',
    name: 'Nachrichten',
    pbField: 'portal_nachrichten',
    priceMonthly: 0,
    description: 'Support-Postfach für alle verbundenen Tenants.',
    icon: 'MessageSquare',
    app: 'Portal',
    globalEnabled: true,
  },

  // BauStimme
  {
    id: 'bs-baustellen',
    name: 'Baustellen',
    pbField: 'baustimme_baustellen',
    priceMonthly: 0,
    description: 'Übersicht aller Baustellen, Projekte und Gewerke.',
    icon: 'Building2',
    app: 'BauStimme',
    globalEnabled: true,
  },
  {
    id: 'bs-sprachnotizen',
    name: 'Sprachnotizen',
    pbField: 'baustimme_sprachnotizen',
    priceMonthly: 0,
    description: 'Spracheingabe und automatische Transkription vor Ort.',
    icon: 'MessageSquare',
    app: 'BauStimme',
    globalEnabled: true,
  },
  {
    id: 'bs-fotos',
    name: 'Fotos & Doku',
    pbField: 'baustimme_fotos',
    priceMonthly: 0,
    description: 'Fotodokumentation direkt dem Projekt zuordnen.',
    icon: 'FolderOpen',
    app: 'BauStimme',
    globalEnabled: true,
  },
  {
    id: 'bs-berichte',
    name: 'Berichte',
    pbField: 'baustimme_berichte',
    priceMonthly: 9,
    description: 'Automatische Bautagebücher und PDF-Berichte.',
    icon: 'FileSpreadsheet',
    app: 'BauStimme',
    globalEnabled: true,
  },

  // Automatisierung
  {
    id: 'au-workflows',
    name: 'Workflows',
    pbField: 'auto_workflows',
    priceMonthly: 0,
    description: 'Automatisierte Abläufe und Trigger für Kundenprozesse.',
    icon: 'Settings',
    app: 'Automatisierung',
    globalEnabled: true,
  },
  {
    id: 'au-email',
    name: 'E-Mail Automation',
    pbField: 'auto_email',
    priceMonthly: 9,
    description: 'Automatische Erinnerungen, Bestätigungen und Nachfass-Mails.',
    icon: 'MessageSquare',
    app: 'Automatisierung',
    globalEnabled: true,
  },
  {
    id: 'au-whatsapp',
    name: 'WhatsApp Bot',
    pbField: 'auto_whatsapp',
    priceMonthly: 19,
    description: 'Automatisierte Kundenbenachrichtigungen per WhatsApp.',
    icon: 'MessageSquare',
    app: 'Automatisierung',
    globalEnabled: true,
  },
];

export function renderModuleIcon(icon: ModuleIconKey, className = 'w-4 h-4'): ReactNode {
  switch (icon) {
    case 'CheckSquare':
      return createElement(CheckSquare, {className});
    case 'Clock':
      return createElement(Clock, {className});
    case 'Trees':
      return createElement(Trees, {className});
    case 'FolderOpen':
      return createElement(FolderOpen, {className});
    case 'Receipt':
      return createElement(Receipt, {className});
    case 'MessageSquare':
      return createElement(MessageSquare, {className});
    case 'Users':
      return createElement(Users, {className});
    case 'Building2':
      return createElement(Building2, {className});
    case 'BarChart3':
      return createElement(BarChart3, {className});
    case 'FileSpreadsheet':
      return createElement(FileSpreadsheet, {className});
    case 'BookOpen':
      return createElement(BookOpen, {className});
    case 'Blocks':
      return createElement(Blocks, {className});
    case 'Briefcase':
      return createElement(Briefcase, {className});
    case 'Globe':
      return createElement(Globe, {className});
    case 'Snowflake':
      return createElement(Snowflake, {className});
    case 'Wrench':
      return createElement(Wrench, {className});
    case 'Settings':
    default:
      return createElement(Settings, {className});
  }
}

export function slugifyModuleField(name: string): string {
  const clean = name
    .trim()
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return clean ? `modul_${clean}` : `modul_${Date.now()}`;
}

export function loadModulesCatalog(): ModuleDefinition[] {
  try {
    const raw = window.localStorage.getItem(MODULES_STORAGE_KEY);
    if (!raw) return [...DEFAULT_MODULES];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return [...DEFAULT_MODULES];
    const valid = parsed.filter(
      (item): item is ModuleDefinition =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as ModuleDefinition).id === 'string' &&
        typeof (item as ModuleDefinition).name === 'string' &&
        typeof (item as ModuleDefinition).pbField === 'string' &&
        typeof (item as ModuleDefinition).app === 'string',
    );
    return valid.length > 0 ? valid : [...DEFAULT_MODULES];
  } catch {
    return [...DEFAULT_MODULES];
  }
}

export function saveModulesCatalog(modules: ModuleDefinition[]): void {
  try {
    window.localStorage.setItem(MODULES_STORAGE_KEY, JSON.stringify(modules));
  } catch {
    // Ignore storage quota restrictions
  }
}

export function buildDefaultPlanModules(catalog: ModuleDefinition[]): PlanModuleMap {
  const standalone: Record<string, boolean> = {};
  const complete: Record<string, boolean> = {};
  const team: Record<string, boolean> = {};

  for (const mod of catalog) {
    // COMPLETE = alle Module AN
    complete[mod.pbField] = true;
    // STANDALONE (Basis) = nur Aufgaben + Zeit tracking AN
    standalone[mod.pbField] =
      mod.pbField === 'modul_aufgaben' || mod.pbField === 'modul_zeit';
    // TEAM = alle Kernmodule AN, bezahlte Add-ons (DATEV/Lexoffice) optional AN
    team[mod.pbField] = mod.priceMonthly === 0 || mod.app !== 'Hausmeister Pro';
  }

  return {STANDALONE: standalone, COMPLETE: complete, TEAM: team};
}

export function loadPlanModules(catalog: ModuleDefinition[]): PlanModuleMap {
  const defaults = buildDefaultPlanModules(catalog);
  try {
    const raw = window.localStorage.getItem(PLAN_MODULES_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PlanModuleMap>;
    return {
      STANDALONE: {...defaults.STANDALONE, ...(parsed.STANDALONE || {})},
      COMPLETE: {...defaults.COMPLETE, ...(parsed.COMPLETE || {})},
      TEAM: {...defaults.TEAM, ...(parsed.TEAM || {})},
    };
  } catch {
    return defaults;
  }
}

export function savePlanModules(planModules: PlanModuleMap): void {
  try {
    window.localStorage.setItem(PLAN_MODULES_STORAGE_KEY, JSON.stringify(planModules));
  } catch {
    // Ignore storage quota restrictions
  }
}

export function loadCustomerModules(
  customerId: string,
  catalog: ModuleDefinition[],
  plan: PlanName,
  planModules: PlanModuleMap,
): CustomerModuleFlags {
  const base: CustomerModuleFlags = {};
  const planDefaults = planModules[plan] || {};
  for (const mod of catalog) {
    const enabledByPlan =
      typeof planDefaults[mod.pbField] === 'boolean' ? planDefaults[mod.pbField] : true;
    base[mod.pbField] = mod.globalEnabled && enabledByPlan;
  }
  try {
    const raw = window.localStorage.getItem(`${CUSTOMER_MODULES_PREFIX}${customerId}`);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'boolean') base[k] = v;
    }
  } catch {
    // Ignore storage restrictions
  }
  return base;
}

export function saveCustomerModulesLocal(customerId: string, flags: CustomerModuleFlags): void {
  try {
    window.localStorage.setItem(`${CUSTOMER_MODULES_PREFIX}${customerId}`, JSON.stringify(flags));
  } catch {
    // Ignore storage quota restrictions
  }
}

function validateTenantPbOrigin(rawUrl?: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    // Block localhost / loopback / private IP ranges to prevent SSRF
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.')
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export interface ModuleSyncResult {
  adminSynced: boolean;
  tenantSynced: boolean;
  tenantOrigin: string | null;
  note: string;
}

export async function syncCustomerModulesToPocketBase(
  customer: PortalUser,
  flags: CustomerModuleFlags,
  catalog: ModuleDefinition[],
): Promise<ModuleSyncResult> {
  // Always persist locally first so Admin Portal UI is immediately consistent
  saveCustomerModulesLocal(customer.id, flags);

  const booleanPayload: Record<string, boolean> = {};
  for (const mod of catalog) {
    if (typeof flags[mod.pbField] === 'boolean') {
      booleanPayload[mod.pbField] = flags[mod.pbField];
    }
  }

  // 1. Update pb-admin.bructa.de -> tenants (and users fallback)
  let adminSynced = false;
  try {
    const slug = customer.tenant_slug?.trim();
    if (slug && /^[a-z0-9-]+$/i.test(slug)) {
      const list = await pb.collection('tenants').getList(1, 1, {
        filter: pb.filter('slug = {:slug}', {slug}),
      });
      if (list.items[0]) {
        await pb.collection('tenants').update(list.items[0].id, {
          ...booleanPayload,
          modules_json: flags,
        });
        adminSynced = true;
      }
    }
  } catch {
    // tenants collection may not have custom modul_* fields yet
  }

  if (!adminSynced) {
    try {
      await pb.collection('users').update(customer.id, {
        ...booleanPayload,
        modules_json: flags,
      });
      adminSynced = true;
    } catch {
      // Ignore if backend schema does not yet expose modul_* fields
    }
  }

  // 2. Call Firmen-PB of customer: pb-[slug].bructa.de -> settings -> modul AN/AUS
  const derivedUrl =
    customer.pb_url ||
    (customer.tenant_slug && /^[a-z0-9-]+$/i.test(customer.tenant_slug)
      ? `https://pb-${customer.tenant_slug.toLowerCase()}.bructa.de`
      : '');
  const tenantOrigin = validateTenantPbOrigin(derivedUrl);
  let tenantSynced = false;

  if (tenantOrigin) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    try {
      const endpoints = [
        `${tenantOrigin}/api/collections/settings/records?perPage=1`,
        `${tenantOrigin}/api/collections/einstellungen/records?perPage=1`,
      ];
      for (const listUrl of endpoints) {
        const res = await fetch(listUrl, {signal: controller.signal});
        if (!res.ok) continue;
        const json = (await res.json()) as {items?: Array<{id: string}>};
        const recordId = json.items?.[0]?.id;
        const baseCollectionUrl = listUrl.split('?')[0];
        const targetUrl = recordId ? `${baseCollectionUrl}/${recordId}` : baseCollectionUrl;
        const patchRes = await fetch(targetUrl, {
          method: recordId ? 'PATCH' : 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({...booleanPayload, modules: flags}),
          signal: controller.signal,
        });
        if (patchRes.ok) {
          tenantSynced = true;
          break;
        }
      }
    } catch {
      // CORS / offline / schema not yet deployed on tenant PB
    } finally {
      window.clearTimeout(timer);
    }
  }

  let note = 'Module gespeichert.';
  if (adminSynced && tenantSynced) {
    note = `Module gespeichert & mit pb-admin.bructa.de sowie ${tenantOrigin} synchronisiert.`;
  } else if (adminSynced && tenantOrigin) {
    note = `In pb-admin.bructa.de gespeichert. Firmen-PB (${tenantOrigin}) nicht erreichbar – bitte API/CORS prüfen.`;
  } else if (tenantSynced) {
    note = `An ${tenantOrigin} gesendet.`;
  } else {
    note = 'Module gespeichert (Lokal aktiv; PocketBase-Felder ggf. noch anlegen).';
  }

  return {adminSynced, tenantSynced, tenantOrigin, note};
}
