import {useEffect, useState, type FormEvent} from 'react';
import {Blocks, Plus, X} from 'lucide-react';
import type {
  CustomerModuleFlags,
  ModuleDefinition,
  ModuleIconKey,
  PortalApp,
  PortalUser,
  ToastMessage,
} from '../types/portal';
import {
  MODULE_ICON_OPTIONS,
  PORTAL_APPS,
  renderModuleIcon,
  slugifyModuleField,
} from '../lib/modules';
import {CARD_CLASS, INPUT_CLASS, Modal, PRIMARY_BTN_CLASS, SECONDARY_BTN_CLASS, SELECT_CLASS} from './ui';

function formatPriceMonthly(price: number): string {
  const num = Number(price) || 0;
  if (num === 0) return '0 €';
  return `${num} €`;
}

export function ModuleToggleSwitch({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`inline-flex items-center gap-2 focus:outline-none disabled:opacity-50 ${
        disabled ? 'cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-[#1A7A4C]' : 'bg-[#CBD5E1] dark:bg-slate-700'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
            checked ? 'translate-x-4 ml-0.5' : 'translate-x-0.5'
          }`}
        />
      </span>
      <span
        className={`text-xs font-semibold tabular-nums whitespace-nowrap ${
          checked ? 'text-[#1A7A4C] dark:text-emerald-400' : 'text-[#6B7280] dark:text-slate-400'
        }`}
      >
        {checked ? 'AN' : 'AUS'}
      </span>
    </button>
  );
}

interface AdminModulesPageProps {
  modules: ModuleDefinition[];
  activeAppFilter?: PortalApp | 'all';
  onToggleGlobal: (moduleId: string, nextEnabled: boolean) => void;
  onAddModule: (newMod: ModuleDefinition) => void;
  onNotify: (text: string, tone?: ToastMessage['tone']) => void;
}

export function AdminModulesPage({
  modules,
  activeAppFilter = 'all',
  onToggleGlobal,
  onAddModule,
  onNotify,
}: AdminModulesPageProps) {
  const [appFilter, setAppFilter] = useState<'all' | PortalApp>(activeAppFilter);
  const [createOpen, setCreateOpen] = useState(false);

  // Create form state
  const [name, setName] = useState('');
  const [priceMonthly, setPriceMonthly] = useState('0');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState<ModuleIconKey>('Snowflake');
  const [app, setApp] = useState<PortalApp>('Hausmeister Pro');

  const visibleModules =
    appFilter === 'all' ? modules : modules.filter((m) => m.app === appFilter);

  function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      onNotify('Bitte Modul-Namen eingeben.', 'error');
      return;
    }
    const parsedPrice = Math.max(0, Number(priceMonthly.replace(',', '.')) || 0);
    const pbField = slugifyModuleField(cleanName);
    if (modules.some((m) => m.pbField === pbField && m.app === app)) {
      onNotify('Ein Modul mit diesem Namen existiert in dieser App bereits.', 'error');
      return;
    }

    const newModule: ModuleDefinition = {
      id: `custom-${Date.now()}`,
      name: cleanName,
      pbField,
      priceMonthly: Math.round(parsedPrice * 100) / 100,
      description: description.trim() || `Zusatzmodul ${cleanName} für ${app}.`,
      icon,
      app,
      globalEnabled: true,
      isCustom: true,
    };

    onAddModule(newModule);
    setName('');
    setPriceMonthly('0');
    setDescription('');
    setIcon('Snowflake');
    setApp('Hausmeister Pro');
    setCreateOpen(false);
    onNotify(`Modul "${cleanName}" hinzugefügt.`, 'success');
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold text-[#0A1F44] dark:text-white tracking-tight">
            Module
          </h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
            Steuerung aller Menüpunkte & Add-ons in Hausmeister Pro, BauStimme, Portal und
            Automatisierung. AUS = Menüpunkt sofort versteckt.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setName('');
            setPriceMonthly('0');
            setDescription('');
            setIcon('Snowflake');
            setApp(appFilter === 'all' ? 'Hausmeister Pro' : appFilter);
            setCreateOpen(true);
          }}
          className={PRIMARY_BTN_CLASS}
        >
          <Plus className="w-4 h-4" />
          <span>Neues Modul hinzufügen</span>
        </button>
      </div>

      <section className={`${CARD_CLASS} overflow-hidden`}>
        <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E9F0] dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', ...PORTAL_APPS] as const).map((entry) => {
              const active = appFilter === entry;
              const count =
                entry === 'all'
                  ? modules.length
                  : modules.filter((m) => m.app === entry).length;
              return (
                <button
                  key={entry}
                  type="button"
                  onClick={() => setAppFilter(entry)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[#FF6B00]/15 text-[#EA580C] dark:text-[#FF8A33] border-[#FF6B00]/35'
                      : 'border-transparent text-[#475569] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{entry === 'all' ? 'Alle Apps' : entry}</span>
                  <span
                    className={`text-[10.5px] font-semibold tabular-nums px-1.5 py-0.5 rounded-full leading-none ${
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
          <p className="text-xs text-[#64748B] dark:text-slate-400">
            Steuerung nur für Admin (Samir)
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F4F6F9] dark:bg-[#111827] border-b border-[#E5E9F0] dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                <th className="py-3 px-4">Modul Name</th>
                <th className="py-3 px-4">Preis / Monat</th>
                <th className="py-3 px-4">Beschreibung</th>
                <th className="py-3 px-4 text-right">Global AN/AUS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF0F5] dark:divide-slate-800/70 text-[13px]">
              {visibleModules.map((mod) => (
                <tr
                  key={mod.id}
                  className="hover:bg-[#F8FAFC] dark:hover:bg-[#111827] transition-colors"
                >
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 rounded-lg bg-[#FFEAD7] dark:bg-[#FF6B00]/15 text-[#FF6B00] dark:text-[#FF8A33] flex items-center justify-center shrink-0">
                        {renderModuleIcon(mod.icon, 'w-4 h-4')}
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0A1F44] dark:text-white flex items-center gap-2">
                          <span>{mod.name}</span>
                          {mod.isCustom && (
                            <span className="text-[10px] font-semibold uppercase bg-[#0A1F44] text-white px-1.5 py-0.5 rounded">
                              Neu
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-[#64748B] dark:text-slate-400 font-mono">
                          {mod.app} · {mod.pbField}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 font-semibold text-[#0A1F44] dark:text-white tabular-nums whitespace-nowrap">
                    {formatPriceMonthly(mod.priceMonthly)}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[#475569] dark:text-slate-300 max-w-md">
                    {mod.description}
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <ModuleToggleSwitch
                      checked={mod.globalEnabled}
                      ariaLabel={`${mod.name} global umschalten`}
                      onChange={(next) => onToggleGlobal(mod.id, next)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ==================== MODAL: NEUES MODUL HINZUFÜGEN ==================== */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Neues Modul hinzufügen"
        subtitle="Das Modul erscheint sofort in dieser Liste, unter Kunden → Module und in Pakete & Tarife."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="new-mod-name"
              className="block text-xs font-semibold text-[#0A1F44] dark:text-slate-200 mb-1.5"
            >
              Modul Name
            </label>
            <input
              id="new-mod-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="z.B. Winterdienst"
              className={INPUT_CLASS}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="new-mod-price"
                className="block text-xs font-semibold text-[#0A1F44] dark:text-slate-200 mb-1.5"
              >
                Preis / Monat (€)
              </label>
              <input
                id="new-mod-price"
                type="number"
                min="0"
                step="0.01"
                required
                value={priceMonthly}
                onChange={(e) => setPriceMonthly(e.target.value)}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>

            <div>
              <label
                htmlFor="new-mod-app"
                className="block text-xs font-semibold text-[#0A1F44] dark:text-slate-200 mb-1.5"
              >
                Für welche App?
              </label>
              <select
                id="new-mod-app"
                value={app}
                onChange={(e) => setApp(e.target.value as PortalApp)}
                className={SELECT_CLASS}
              >
                {PORTAL_APPS.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="new-mod-icon"
              className="block text-xs font-semibold text-[#0A1F44] dark:text-slate-200 mb-1.5"
            >
              Icon
            </label>
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-lg bg-[#FFEAD7] dark:bg-[#FF6B00]/15 text-[#FF6B00] flex items-center justify-center shrink-0">
                {renderModuleIcon(icon, 'w-4 h-4')}
              </span>
              <select
                id="new-mod-icon"
                value={icon}
                onChange={(e) => setIcon(e.target.value as ModuleIconKey)}
                className={SELECT_CLASS}
              >
                {MODULE_ICON_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="new-mod-desc"
              className="block text-xs font-semibold text-[#0A1F44] dark:text-slate-200 mb-1.5"
            >
              Beschreibung
            </label>
            <textarea
              id="new-mod-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Kurze Beschreibung, wofür das Modul genutzt wird..."
              className={INPUT_CLASS}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className={SECONDARY_BTN_CLASS}
            >
              Abbrechen
            </button>
            <button type="submit" className={PRIMARY_BTN_CLASS}>
              Modul speichern
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

interface AppModulesFloatingCardProps {
  open: boolean;
  app: PortalApp;
  modules: ModuleDefinition[];
  targetCustomer: PortalUser | null;
  initialFlags: CustomerModuleFlags;
  saving?: boolean;
  onCancel: () => void;
  onSave: (nextFlags: CustomerModuleFlags) => Promise<void> | void;
}

export function AppModulesFloatingCard({
  open,
  app,
  modules,
  targetCustomer,
  initialFlags,
  saving = false,
  onCancel,
  onSave,
}: AppModulesFloatingCardProps) {
  const [draftFlags, setDraftFlags] = useState<CustomerModuleFlags>(initialFlags);

  useEffect(() => {
    if (open) {
      setDraftFlags({...initialFlags});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, app, targetCustomer?.id]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCancel();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  const appModules = modules.filter((m) => m.app === app);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Module für ${app}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#040B16]/65 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0B1220] border border-[#E5E9F0] dark:border-slate-700/80 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E5E9F0] dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-[#FFEAD7] dark:bg-[#FF6B00]/15 text-[#FF6B00] flex items-center justify-center shrink-0">
              <Blocks className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#0A1F44] dark:text-white truncate">
                Module – {app}
              </h2>
              <p className="text-xs text-[#64748B] dark:text-slate-400 truncate">
                {targetCustomer
                  ? `Tenant: ${targetCustomer.company || targetCustomer.name}`
                  : 'Globale Standard-Module für diese App'}
                {' · '}Änderungen gelten erst nach „Speichern“
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Schließen ohne Speichern"
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0A1F44] dark:hover:text-white hover:bg-[#F1F5F9] dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable module toggles */}
        <div className="px-6 py-4 overflow-y-auto flex-1 space-y-2">
          {appModules.length === 0 ? (
            <p className="text-sm text-[#64748B] dark:text-slate-400 py-6 text-center">
              Für {app} sind noch keine Module angelegt.
            </p>
          ) : (
            appModules.map((mod) => {
              const enabled = Boolean(draftFlags[mod.pbField]);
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
                      <p className="text-sm font-semibold text-[#0A1F44] dark:text-white truncate">
                        {mod.name}
                      </p>
                      <p className="text-[11px] text-[#64748B] dark:text-slate-400 truncate">
                        {formatPriceMonthly(mod.priceMonthly)}/Monat · {mod.pbField}
                      </p>
                    </div>
                  </div>
                  <ModuleToggleSwitch
                    checked={enabled}
                    ariaLabel={`${mod.name} umschalten`}
                    onChange={(next) =>
                      setDraftFlags((prev) => ({...prev, [mod.pbField]: next}))
                    }
                  />
                </div>
              );
            })
          )}
        </div>

        {/* Sticky Footer with Speichern + Abbrechen */}
        <div className="px-6 py-4 border-t border-[#E5E9F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#111827] flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className={SECONDARY_BTN_CLASS}
          >
            Abbrechen
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void onSave(draftFlags)}
            className={PRIMARY_BTN_CLASS}
          >
            {saving ? 'Speichert...' : 'Speichern'}
          </button>
        </div>
      </div>
    </div>
  );
}
