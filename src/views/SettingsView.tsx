import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Download,
  LogOut,
  Upload,
} from 'lucide-react';
import type { UserSettings } from '../types/htracker';
import { RATE_KEYS, type RateKey } from '../types/htracker';
import type { RateChangeScope } from '../firebase/useHTrackerData';
import { APP_VERSION, fmtEur, fmtHours, formatItalianDate, getInitials } from '../utils/calculations';
import { RateScopeModal } from '../components/Modals';

const RATE_LABELS: Record<RateKey, { label: string; fmt: (n: number) => string }> = {
  ore_ordinarie: { label: 'Ore ordinarie / giorno', fmt: (n) => `${fmtHours(n)}h` },
  ore_ordinarie_sabato: { label: 'Ore ordinarie sabato', fmt: (n) => `${fmtHours(n)}h` },
  tariffa_straordinario: { label: 'Tariffa straordinario', fmt: (n) => `€ ${fmtEur(n)}` },
  trasferta_italia: { label: 'Trasferta Italia', fmt: (n) => `€ ${fmtEur(n)}` },
  trasferta_europa: { label: 'Trasferta Europa', fmt: (n) => `€ ${fmtEur(n)}` },
  trasferta_extra_ue: { label: 'Trasferta Extra UE', fmt: (n) => `€ ${fmtEur(n)}` },
};
import { SyncStatus } from '../components/SyncStatus';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { InstallGuide } from '../components/InstallGuide';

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
  const [form, setForm] = useState<UserSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const rateChanges = RATE_KEYS.filter((k) => Number(form[k]) !== Number(settings[k])).map((k) => ({
    label: RATE_LABELS[k].label,
    from: RATE_LABELS[k].fmt(Number(settings[k])),
    to: RATE_LABELS[k].fmt(Number(form[k])),
  }));
  const storico = settings.tariffe_storico ?? [];

  const save = async (scope?: RateChangeScope) => {
    setSaving(true);
    try {
      await onSaveSettings(form, scope);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Changing a rate changes money already earned: ask whether it is retroactive and from when.
    if (rateChanges.length > 0) {
      setScopeOpen(true);
      return;
    }
    await save();
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-white">
          Impostazioni <span className="text-blue-500">Account</span>
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Profilo Google, tariffe, importazione storico da Google Sheets e app PWA
        </p>
      </div>

      {/* Account & Cloud Card */}
      <div className="rounded-2xl bg-surface border border-line p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Profilo Google'}
              referrerPolicy="no-referrer"
              className="h-12 w-12 rounded-full border border-line object-cover shrink-0"
            />
          ) : (
            <div className="h-12 w-12 rounded-full bg-gradient-to-br from-blue-800 to-blue-500 flex items-center justify-center font-display font-extrabold text-base text-white shrink-0">
              {getInitials(settings)}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-sm font-bold text-white truncate">
              {user.displayName || settings.nome_utente}
            </div>
            <div className="text-xs text-slate-400 truncate">{user.email}</div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 mt-1">
              <SyncStatus hasPending={hasPending} />
              <span>
                {giorniCount} giorni · {pagamentiCount} pagamenti
              </span>
            </div>
            {storageProtected !== null && (
              <div className="text-[11px] text-slate-400 mt-1">
                {storageProtected
                  ? 'Il dispositivo conserva i dati offline anche se manca spazio.'
                  : 'Il dispositivo potrebbe cancellare i dati offline se manca spazio: apri l’app dalla Home.'}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 text-xs font-semibold px-4 py-2 transition-colors cursor-pointer shrink-0"
        >
          <LogOut className="h-4 w-4" />
          <span>Esci</span>
        </button>
      </div>

      {/* Data Migration & Backup Card */}
      <div className="rounded-2xl bg-surface border border-line p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="max-w-xl">
          <h2 className="font-display text-base font-bold text-white">
            Migrazione &amp; Backup Dati
          </h2>
          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
            Importa <strong className="text-emerald-300">hTracker_migrazione.csv</strong> dalla
            vecchia app (giorni, pagamenti, tariffe e obiettivi insieme), un CSV Google Sheets o un
            backup JSON.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenImport}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-4 py-2.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            <span>Importa CSV / JSON</span>
          </button>
          <button
            type="button"
            onClick={onOpenExport}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-slate-200 text-xs font-semibold px-4 py-2.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4 text-blue-400" />
            <span>Esporta / Backup</span>
          </button>
        </div>
      </div>

      {/* Dedicated Multi-Platform PWA Installation Guide */}
      <div className="rounded-2xl bg-surface border border-line p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-white">
              Guida Installazione App (iPhone, Android &amp; Web)
            </h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Aggiungi hTracker alla schermata Home o al Desktop per usarla a tutto schermo come
              un&apos;app nativa con accesso rapido e cache offline.
            </p>
          </div>
          <div className="sm:w-52 shrink-0">
            <PWAInstallButton variant="full" />
          </div>
        </div>

        <InstallGuide />
      </div>

      {/* Main Settings Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Profile */}
          <div className="rounded-2xl bg-surface border border-line p-5 space-y-3.5">
            <h2 className="text-xs font-semibold text-slate-400">Profilo & Report</h2>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Username (Dashboard)</label>
              <input
                type="text"
                maxLength={80}
                value={form.nome_utente}
                onChange={(e) => setForm({ ...form, nome_utente: e.target.value })}
                className="w-full min-h-[42px] rounded-xl bg-app border border-line px-3.5 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Nome</label>
                <input
                  type="text"
                  maxLength={80}
                  value={form.full_nome}
                  onChange={(e) => setForm({ ...form, full_nome: e.target.value })}
                  className="w-full min-h-[42px] rounded-xl bg-app border border-line px-3.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Cognome</label>
                <input
                  type="text"
                  maxLength={80}
                  value={form.cognome_utente}
                  onChange={(e) => setForm({ ...form, cognome_utente: e.target.value })}
                  className="w-full min-h-[42px] rounded-xl bg-app border border-line px-3.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Email per Report</label>
              <input
                type="email"
                maxLength={160}
                value={form.email_report}
                onChange={(e) => setForm({ ...form, email_report: e.target.value })}
                className="w-full min-h-[42px] rounded-xl bg-app border border-line px-3.5 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Work Schedule & Overtime */}
          <div className="rounded-2xl bg-surface border border-line p-5 space-y-3.5">
            <h2 className="text-xs font-semibold text-slate-400">Orario & Retribuzione</h2>
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-white">Ore ordinarie / giorno</div>
                <div className="text-xs text-slate-400">Ore oltre soglia = straordinari</div>
              </div>
              <input
                type="number"
                step="0.5"
                min="0"
                max="24"
                value={form.ore_ordinarie}
                onChange={(e) =>
                  setForm({ ...form, ore_ordinarie: parseFloat(e.target.value) || 0 })
                }
                className="w-24 min-h-[42px] rounded-xl bg-app border border-line px-3 text-right font-num text-sm text-white"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-white">Ore ordinarie sabato</div>
                <div className="text-xs text-slate-400">0 = tutto straordinario</div>
              </div>
              <input
                type="number"
                step="0.5"
                min="0"
                max="24"
                value={form.ore_ordinarie_sabato}
                onChange={(e) =>
                  setForm({ ...form, ore_ordinarie_sabato: parseFloat(e.target.value) || 0 })
                }
                className="w-24 min-h-[42px] rounded-xl bg-app border border-line px-3 text-right font-num text-sm text-white"
              />
            </div>

            <div className="flex items-center justify-between gap-4 pt-2 border-t border-line">
              <div>
                <div className="text-sm font-medium text-white">Tariffa straordinario</div>
                <div className="text-xs text-slate-400">€ per ora extra</div>
              </div>
              <input
                type="number"
                step="0.5"
                min="0"
                max="10000"
                value={form.tariffa_straordinario}
                onChange={(e) =>
                  setForm({ ...form, tariffa_straordinario: parseFloat(e.target.value) || 0 })
                }
                className="w-24 min-h-[42px] rounded-xl bg-app border border-line px-3 text-right font-num text-sm text-white"
              />
            </div>
          </div>
        </div>

        {/* Tariffe Trasferta */}
        <div className="rounded-2xl bg-surface border border-line p-5">
          <h2 className="text-xs font-semibold text-slate-400 mb-3.5">
            Tariffe Trasferta (€ / giorno netti)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Italia (€)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="10000"
                value={form.trasferta_italia}
                onChange={(e) =>
                  setForm({ ...form, trasferta_italia: parseFloat(e.target.value) || 0 })
                }
                className="w-full min-h-[42px] rounded-xl bg-app border border-line px-3.5 font-num text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Europa (€)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="10000"
                value={form.trasferta_europa}
                onChange={(e) =>
                  setForm({ ...form, trasferta_europa: parseFloat(e.target.value) || 0 })
                }
                className="w-full min-h-[42px] rounded-xl bg-app border border-line px-3.5 font-num text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Extra UE (€)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="10000"
                value={form.trasferta_extra_ue}
                onChange={(e) =>
                  setForm({ ...form, trasferta_extra_ue: parseFloat(e.target.value) || 0 })
                }
                className="w-full min-h-[42px] rounded-xl bg-app border border-line px-3.5 font-num text-sm text-white"
              />
            </div>
          </div>
        </div>

        {storico.length > 1 && (
          <div className="rounded-2xl bg-surface border border-line p-5">
            <h2 className="text-xs font-semibold text-slate-400 mb-3">Storico tariffe</h2>
            <ul className="divide-y divide-line text-sm">
              {[...storico].reverse().map((p, i) => (
                <li key={p.dal} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
                  <span className="text-slate-200 font-medium">
                    {i === 0 ? 'In vigore dal ' : 'Dal '}
                    {p.dal <= '2000-01-01' ? 'inizio' : formatItalianDate(p.dal)}
                  </span>
                  <span className="font-num text-xs text-slate-400">
                    {fmtHours(p.ore_ordinarie)}h · € {fmtEur(p.tariffa_straordinario)}/h extra · trasferta € {fmtEur(p.trasferta_italia)} / {fmtEur(p.trasferta_europa)} / {fmtEur(p.trasferta_extra_ue)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm px-6 py-3 transition-colors cursor-pointer disabled:opacity-60"
        >
          <Check className="h-4 w-4" />
          <span>{saving ? 'Salvataggio…' : 'Salva Impostazioni'}</span>
        </button>
      </form>

      <RateScopeModal
        open={scopeOpen}
        changes={rateChanges}
        onCancel={() => setScopeOpen(false)}
        onConfirm={(scope) => {
          setScopeOpen(false);
          void save(scope);
        }}
      />

      <div className="pt-2 pb-4 text-center text-xs text-slate-500">
        hTracker {APP_VERSION} · AP Studios
      </div>
    </div>
  );
};
