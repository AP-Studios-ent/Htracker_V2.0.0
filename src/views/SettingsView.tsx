import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { Clock, Download, History, LogOut, Plane, Smartphone, Upload, UserRound, Zap } from 'lucide-react';
import type { UserSettings } from '../types/htracker';
import { RATE_KEYS, type RateKey } from '../types/htracker';
import type { RateChangeScope } from '../firebase/useHTrackerData';
import { APP_VERSION, fmtEur, fmtHours, formatItalianDate, getInitials } from '../utils/calculations';
import { RateScopeModal } from '../components/Modals';
import { InstallGuide } from '../components/InstallGuide';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { SettingsGroup, SettingsRow } from '../components/SettingsList';
import { Sheet } from '../components/Sheet';
import { SyncStatus } from '../components/SyncStatus';
import { ThemePicker } from '../components/ThemePicker';

const RATE_LABELS: Record<RateKey, { label: string; fmt: (n: number) => string }> = {
  ore_ordinarie: { label: 'Ore ordinarie / giorno', fmt: (n) => `${fmtHours(n)}h` },
  ore_ordinarie_sabato: { label: 'Ore ordinarie sabato', fmt: (n) => `${fmtHours(n)}h` },
  tariffa_straordinario: { label: 'Tariffa straordinario', fmt: (n) => `€ ${fmtEur(n)}` },
  trasferta_italia: { label: 'Trasferta Italia', fmt: (n) => `€ ${fmtEur(n)}` },
  trasferta_europa: { label: 'Trasferta Europa', fmt: (n) => `€ ${fmtEur(n)}` },
  trasferta_extra_ue: { label: 'Trasferta Extra UE', fmt: (n) => `€ ${fmtEur(n)}` },
};

type ProfileKey = 'nome_utente' | 'full_nome' | 'cognome_utente' | 'email_report';
type FieldKey = RateKey | ProfileKey;

interface Field {
  key: FieldKey;
  label: string;
  hint?: string;
  /** Upper limit for numbers, maximum length for text. */
  max: number;
  type: 'number' | 'text' | 'email';
}

type SectionId = 'orario' | 'straordinari' | 'trasferte' | 'dati';

/** The fields edited together, in one panel. */
const SECTIONS: Record<SectionId, { title: string; fields: Field[] }> = {
  orario: {
    title: 'Orario ordinario',
    fields: [
      {
        key: 'ore_ordinarie',
        label: 'Ore ordinarie al giorno',
        hint: 'Le ore oltre questa soglia sono straordinari.',
        max: 24,
        type: 'number',
      },
      {
        key: 'ore_ordinarie_sabato',
        label: 'Ore ordinarie il sabato',
        hint: 'Con 0 tutte le ore del sabato sono straordinari.',
        max: 24,
        type: 'number',
      },
    ],
  },
  straordinari: {
    title: 'Straordinari',
    fields: [
      { key: 'tariffa_straordinario', label: 'Tariffa per ora extra (€)', max: 10000, type: 'number' },
    ],
  },
  trasferte: {
    title: 'Trasferte',
    fields: [
      { key: 'trasferta_italia', label: 'Italia (€ netti al giorno)', max: 10000, type: 'number' },
      { key: 'trasferta_europa', label: 'Europa (€ netti al giorno)', max: 10000, type: 'number' },
      { key: 'trasferta_extra_ue', label: 'Extra UE (€ netti al giorno)', max: 10000, type: 'number' },
    ],
  },
  dati: {
    title: 'Dati personali',
    fields: [
      {
        key: 'nome_utente',
        label: 'Nome mostrato nella dashboard',
        max: 80,
        type: 'text',
      },
      { key: 'full_nome', label: 'Nome', max: 80, type: 'text' },
      { key: 'cognome_utente', label: 'Cognome', max: 80, type: 'text' },
      { key: 'email_report', label: 'Email per i report', max: 160, type: 'email' },
    ],
  },
};

/** 15 instead of 15,00: three amounts have to fit on one line of a phone. */
const short = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: 2 });

interface SettingsViewProps {
  user: User;
  settings: UserSettings;
  giorniCount: number;
  pagamentiCount: number;
  hasPending: boolean | null;
  storageProtected: boolean | null;
  onSaveSettings: (next: UserSettings, scope?: RateChangeScope) => Promise<void>;
  onLogout: () => void;
  onOpenImport: () => void;
  onOpenExport: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  settings,
  giorniCount,
  pagamentiCount,
  hasPending,
  storageProtected,
  onSaveSettings,
  onLogout,
  onOpenImport,
  onOpenExport,
}) => {
  const [section, setSection] = useState<SectionId | null>(null);
  /** Text of the fields in the open panel; numbers too, so a field can be emptied while typing. */
  const [draft, setDraft] = useState<Partial<Record<FieldKey, string>>>({});
  const [saving, setSaving] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);

  const openSection = (id: SectionId) => {
    setDraft(Object.fromEntries(SECTIONS[id].fields.map((f) => [f.key, String(settings[f.key] ?? '')])));
    setSection(id);
  };

  const fields = section ? SECTIONS[section].fields : [];
  // Only the fields of the open panel change: the others keep their saved value
  const next: UserSettings = {
    ...settings,
    ...Object.fromEntries(
      fields.map((f) => {
        const text = draft[f.key] ?? '';
        return [f.key, f.type === 'number' ? parseFloat(text) || 0 : text];
      })
    ),
  };
  const rateChanges = RATE_KEYS.filter((k) => Number(next[k]) !== Number(settings[k])).map((k) => ({
    label: RATE_LABELS[k].label,
    from: RATE_LABELS[k].fmt(Number(settings[k])),
    to: RATE_LABELS[k].fmt(Number(next[k])),
  }));

  const save = async (scope?: RateChangeScope) => {
    setSaving(true);
    try {
      await onSaveSettings(next, scope);
      setSection(null);
    } catch {
      // The caller already showed the error: keep the panel open with what was typed
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Changing a rate changes money already earned: ask whether it is retroactive and from when.
    if (rateChanges.length > 0) setScopeOpen(true);
    else void save();
  };

  const storico = settings.tariffe_storico ?? [];
  const fullName = [settings.full_nome, settings.cognome_utente].filter(Boolean).join(' ');

  return (
    <div className="max-w-5xl space-y-6">
      <h1 className="font-display text-2xl font-extrabold text-ink">Profilo</h1>

      {/* Who is signed in, and whether everything is safe */}
      <div className="rounded-3xl bg-surface border border-line p-5 flex items-center gap-4">
        {user.photoURL ? (
          <img
            src={user.photoURL}
            alt=""
            referrerPolicy="no-referrer"
            className="h-16 w-16 rounded-full border border-line object-cover shrink-0"
          />
        ) : (
          <div className="h-16 w-16 rounded-full bg-gradient-to-br from-brand-mark to-brand-fill flex items-center justify-center font-display font-extrabold text-xl text-on-fill shrink-0">
            {getInitials(settings)}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="text-lg font-bold text-ink truncate">{user.displayName || settings.nome_utente}</div>
          <div className="text-xs text-muted truncate">{user.email}</div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-num text-xs text-muted">
            <SyncStatus hasPending={hasPending} />
            <span>
              {giorniCount} giorni · {pagamentiCount} pagamenti
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className="space-y-6">
          <SettingsGroup title="Lavoro e tariffe">
            <SettingsRow
              icon={Clock}
              label="Orario ordinario"
              value={`${fmtHours(settings.ore_ordinarie)}h al giorno · sabato ${fmtHours(settings.ore_ordinarie_sabato)}h`}
              onClick={() => openSection('orario')}
            />
            <SettingsRow
              icon={Zap}
              label="Straordinari"
              value={`€ ${fmtEur(settings.tariffa_straordinario)} all'ora`}
              onClick={() => openSection('straordinari')}
            />
            <SettingsRow
              icon={Plane}
              label="Trasferte"
              value={`Italia € ${short(settings.trasferta_italia)} · Europa € ${short(settings.trasferta_europa)} · Extra UE € ${short(settings.trasferta_extra_ue)}`}
              onClick={() => openSection('trasferte')}
            />
            {storico.length > 1 && (
              <SettingsRow
                icon={History}
                label="Storico tariffe"
                value={`${storico.length} periodi, l'ultimo dal ${formatItalianDate(storico[storico.length - 1].dal)}`}
                onClick={() => setHistoryOpen(true)}
              />
            )}
          </SettingsGroup>

          <SettingsGroup title="Account">
            <SettingsRow
              icon={UserRound}
              label="Dati personali"
              value={[fullName || settings.nome_utente, settings.email_report].filter(Boolean).join(' · ')}
              onClick={() => openSection('dati')}
            />
          </SettingsGroup>
        </div>

        <div className="space-y-6">
          <SettingsGroup title="Aspetto">
            <ThemePicker />
          </SettingsGroup>

          <SettingsGroup
            title="Dati e app"
            footer={
              storageProtected === null
                ? undefined
                : storageProtected
                  ? 'Il dispositivo conserva i dati offline anche se manca spazio.'
                  : 'Il dispositivo potrebbe cancellare i dati offline se manca spazio: apri l’app dalla Home.'
            }
          >
            <SettingsRow
              icon={Upload}
              label="Importa dati"
              value="Vecchia app, Google Sheets o backup"
              onClick={onOpenImport}
            />
            <SettingsRow
              icon={Download}
              label="Esporta e backup"
              value="PDF, CSV o backup completo"
              onClick={onOpenExport}
            />
            <SettingsRow
              icon={Smartphone}
              label="Installa l'app"
              value="iPhone, Android e computer"
              onClick={() => setInstallOpen(true)}
            />
          </SettingsGroup>
        </div>
      </div>

      <button
        type="button"
        onClick={onLogout}
        className="w-full sm:w-auto sm:px-8 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-surface hover:bg-danger/10 border border-line text-danger text-sm font-semibold transition-colors cursor-pointer"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" />
        Esci dall&apos;account
      </button>

      <div className="pb-4 text-center text-xs text-faint">hTracker {APP_VERSION} · AP Studios</div>

      <Sheet
        open={section !== null}
        onClose={() => setSection(null)}
        title={section ? SECTIONS[section].title : ''}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {fields.map((f) => (
            <div key={f.key}>
              <label htmlFor={`settings-${f.key}`} className="block text-xs font-medium text-muted mb-1.5">
                {f.label}
              </label>
              <input
                id={`settings-${f.key}`}
                type={f.type}
                value={draft[f.key] ?? ''}
                onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                {...(f.type === 'number'
                  ? { inputMode: 'decimal' as const, step: 'any', min: 0, max: f.max, required: true }
                  : { maxLength: f.max })}
                className="w-full h-12 rounded-xl bg-app border border-line px-3.5 font-num text-base text-ink focus:border-brand focus:outline-none"
              />
              {f.hint && <p className="text-xs text-muted mt-1.5">{f.hint}</p>}
            </div>
          ))}
          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] rounded-xl bg-brand-fill hover:bg-brand-fill-hover text-on-fill font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Salvataggio…' : 'Salva'}
          </button>
        </form>
      </Sheet>

      <RateScopeModal
        open={scopeOpen}
        changes={rateChanges}
        onCancel={() => setScopeOpen(false)}
        onConfirm={(scope) => {
          setScopeOpen(false);
          void save(scope);
        }}
      />

      <Sheet open={historyOpen} onClose={() => setHistoryOpen(false)} title="Storico tariffe">
        <ul className="divide-y divide-line">
          {[...storico].reverse().map((p, i) => (
            <li key={p.dal} className="py-3">
              <div className="text-sm font-semibold text-ink">
                {i === 0 ? 'In vigore dal' : 'Dal'}
                {p.dal <= '2000-01-01' ? "l'inizio" : ` ${formatItalianDate(p.dal)}`}
              </div>
              <div className="font-num text-xs text-muted leading-relaxed mt-1">
                {fmtHours(p.ore_ordinarie)}h ordinarie, sabato {fmtHours(p.ore_ordinarie_sabato)}h · €{' '}
                {fmtEur(p.tariffa_straordinario)} per ora extra
                <br />
                Trasferte: Italia € {fmtEur(p.trasferta_italia)}, Europa € {fmtEur(p.trasferta_europa)}, Extra UE €{' '}
                {fmtEur(p.trasferta_extra_ue)}
              </div>
            </li>
          ))}
        </ul>
      </Sheet>

      <Sheet open={installOpen} onClose={() => setInstallOpen(false)} title="Installa l'app">
        <div className="space-y-4">
          <p className="text-xs text-muted leading-relaxed">
            Con hTracker sulla schermata Home o sul desktop la apri a tutto schermo, anche senza rete.
          </p>
          <PWAInstallButton variant="full" withoutGuide />
          <InstallGuide compact />
        </div>
      </Sheet>
    </div>
  );
};
