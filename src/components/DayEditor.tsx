import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Palmtree, Plane, Trash2 } from 'lucide-react';
import { HoursInput } from './HoursInput';
import type { Giorno, GiornoInput, TariffaTrasferta, UserSettings } from '../types/htracker';
import {
  calcExtra,
  fmtEur,
  fmtHours,
  getTrasfertaVal,
  isGiornoFestivo,
  ricavoExtra,
} from '../utils/calculations';

type Destinazione = Exclude<TariffaTrasferta, ''>;

interface DayEditorProps {
  open: boolean;
  date: string;
  existing?: Giorno;
  settings: UserSettings;
  todayIso: string;
  onClose: () => void;
  onSave: (input: GiornoInput) => Promise<void>;
  onDelete: (dateIso: string) => void;
  onError: (msg: string) => void;
}

function longDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

const Toggle: React.FC<{
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  checked: boolean;
  color: string;
  onChange: (v: boolean) => void;
}> = ({ label, hint, icon: Icon, checked, color, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center gap-3 py-3 text-left cursor-pointer"
  >
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-slate-300">
      <Icon className="h-4 w-4" />
    </span>
    <span className="flex-1 min-w-0">
      <span className="block text-sm font-medium text-white">{label}</span>
      {hint && <span className="block text-xs text-slate-500">{hint}</span>}
    </span>
    <span
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
        checked ? color : 'bg-surface-3'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </span>
  </button>
);

/**
 * Full-screen editor for one day: back arrow at the top, Annulla / Salva at the bottom.
 */
export const DayEditor: React.FC<DayEditorProps> = ({
  open,
  date: initialDate,
  existing,
  settings,
  todayIso,
  onClose,
  onSave,
  onDelete,
  onError,
}) => {
  const [date, setDate] = useState(initialDate);
  const [isFerie, setIsFerie] = useState(false);
  const [ore, setOre] = useState('');
  const [isTrasferta, setIsTrasferta] = useState(false);
  const [tariffa, setTariffa] = useState<Destinazione>('italia');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  // Load the day into the form each time the editor opens
  useEffect(() => {
    if (!open) return;
    setDate(initialDate);
    if (existing) {
      setIsFerie(existing.is_ferie);
      setOre(String(existing.ore_totali));
      setIsTrasferta(existing.is_trasferta);
      setTariffa((existing.tariffa_trasferta || 'italia') as Destinazione);
      setNote(existing.note || '');
    } else {
      const isFuture = initialDate > todayIso;
      setIsFerie(isFuture);
      setOre(isFuture ? String(settings.ore_ordinarie || 8) : '');
      setIsTrasferta(false);
      setTariffa('italia');
      setNote('');
    }
  }, [open, initialDate, existing, todayIso, settings.ore_ordinarie]);

  // Lock page scroll and close with Escape while open
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const preview = useMemo(() => {
    const oreNum = isFerie ? settings.ore_ordinarie || 8 : parseFloat(ore);
    if (!date || Number.isNaN(oreNum)) return null;
    const isSab = new Date(`${date}T12:00:00`).getDay() === 6;
    const c = calcExtra(oreNum, isSab, isFerie, settings, date);
    const extraPay = ricavoExtra(c.straordinarie, settings, date);
    const trasfPay =
      !isFerie && isTrasferta
        ? getTrasfertaVal({ is_trasferta: true, is_ferie: false, tariffa_trasferta: tariffa, data: date }, settings)
        : 0;
    return { ord: c.ordinarie, extra: c.straordinarie, trasfPay, total: extraPay + trasfPay };
  }, [date, ore, isFerie, isTrasferta, tariffa, settings]);

  if (!open) return null;

  const isSabato = new Date(`${date}T12:00:00`).getDay() === 6;

  const handleSave = async () => {
    if (!date) {
      onError('Seleziona una data');
      return;
    }
    if (!isFerie && date > todayIso) {
      onError('Non puoi registrare ore lavorative nel futuro (usa Ferie per pianificare)');
      return;
    }
    const oreNum = isFerie ? settings.ore_ordinarie || 8 : parseFloat(ore);
    if (!isFerie && (Number.isNaN(oreNum) || oreNum < 0 || oreNum > 24)) {
      onError('Inserisci un numero di ore valido (0–24)');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        data: date,
        ore_totali: oreNum,
        is_ferie: isFerie,
        is_trasferta: isFerie ? false : isTrasferta,
        tariffa_trasferta: isFerie || !isTrasferta ? '' : tariffa,
        note,
      });
      onClose();
    } catch {
      // the error toast is shown by the caller; keep the editor open
    } finally {
      setSaving(false);
    }
  };

  const destinazioni: { id: Destinazione; label: string; rate: number }[] = [
    { id: 'italia', label: 'Italia', rate: settings.trasferta_italia },
    { id: 'europa', label: 'Europa', rate: settings.trasferta_europa },
    { id: 'extra_ue', label: 'Extra UE', rate: settings.trasferta_extra_ue },
  ];

  const sectionCls = 'rounded-2xl bg-surface border border-line';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={existing ? 'Modifica giornata' : 'Registra giornata'}
      className="fixed inset-0 z-50 flex flex-col bg-app px-safe"
    >
      {/* Header */}
      <header className="app-bar shrink-0 pt-safe border-b border-line bg-app">
        <div className="mx-auto w-full max-w-xl h-14 px-2 flex items-center gap-1">
          <button
            type="button"
            onClick={onClose}
            aria-label="Indietro"
            className="h-11 w-11 flex items-center justify-center rounded-xl text-slate-200 hover:bg-surface-2 cursor-pointer"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold text-white truncate">
              {existing ? 'Modifica giornata' : 'Registra giornata'}
            </div>
            <div className="text-xs text-slate-400 capitalize truncate">{longDate(date)}</div>
          </div>
          {existing && (
            <button
              type="button"
              onClick={() => onDelete(existing.data)}
              aria-label="Elimina giornata"
              className="h-11 w-11 flex items-center justify-center rounded-xl text-rose-400 hover:bg-rose-500/10 cursor-pointer"
            >
              <Trash2 className="h-5 w-5" />
            </button>
          )}
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-xl px-4 py-5 space-y-4">
          <div className={`${sectionCls} p-4`}>
            <label htmlFor="editor-date" className="block text-xs font-medium text-slate-400 mb-1.5">
              Data
            </label>
            <input
              id="editor-date"
              type="date"
              value={date}
              // A logged day keeps its date: changing it here would leave a copy on the old date
              disabled={Boolean(existing)}
              onChange={(e) => setDate(e.target.value)}
              className="w-full h-12 rounded-xl bg-app border border-line px-3.5 text-base text-white focus:border-blue-500 focus:outline-none disabled:opacity-60"
            />
            {isGiornoFestivo(date) && !isFerie && (
              <p className="mt-2 text-xs text-violet-300">Domenica o festivo: tutte le ore contano come straordinario.</p>
            )}
          </div>

          <div className={`${sectionCls} px-4 divide-y divide-line`}>
            <Toggle
              label="Giorno di ferie"
              hint={isSabato ? 'Di sabato non viene conteggiato' : `Conta ${fmtHours(settings.ore_ordinarie)}h ordinarie`}
              icon={Palmtree}
              checked={isFerie}
              color="bg-cyan-500"
              onChange={(v) => {
                setIsFerie(v);
                if (v) setIsTrasferta(false);
              }}
            />
            {!isFerie && (
              <Toggle
                label="Trasferta"
                hint="Aggiunge l'indennità giornaliera"
                icon={Plane}
                checked={isTrasferta}
                color="bg-blue-600"
                onChange={setIsTrasferta}
              />
            )}
            {!isFerie && isTrasferta && (
              <div className="py-3">
                <div role="radiogroup" aria-label="Destinazione" className="grid grid-cols-3 gap-1.5">
                  {destinazioni.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      role="radio"
                      aria-checked={tariffa === d.id}
                      onClick={() => setTariffa(d.id)}
                      className={`rounded-xl border px-2 py-2.5 text-center transition-colors cursor-pointer ${
                        tariffa === d.id
                          ? 'bg-blue-600 border-blue-500 text-white'
                          : 'bg-app border-line text-slate-300 hover:border-line-strong'
                      }`}
                    >
                      <span className="block text-sm font-semibold">{d.label}</span>
                      <span className="block font-num text-[11px] opacity-80">€ {fmtEur(d.rate)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {!isFerie && (
            <div className={`${sectionCls} p-4`}>
              <HoursInput id="editor-hours" value={ore} onChange={setOre} />
            </div>
          )}

          <div className={`${sectionCls} p-4`}>
            <label htmlFor="editor-note" className="block text-xs font-medium text-slate-400 mb-1.5">
              Note (opzionale)
            </label>
            <textarea
              id="editor-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Es. cantiere, lavoro da remoto…"
              className="w-full rounded-xl bg-app border border-line p-3.5 text-base text-white focus:border-blue-500 focus:outline-none resize-none"
            />
          </div>

          {preview && (
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Ordinarie', value: `${fmtHours(preview.ord)}h`, cls: 'text-white' },
                { label: 'Straordinari', value: `${fmtHours(preview.extra)}h`, cls: preview.extra > 0 ? 'text-amber-300' : 'text-white' },
                { label: 'Guadagno extra', value: `€ ${fmtEur(preview.total)}`, cls: preview.total > 0 ? 'text-emerald-300' : 'text-white' },
              ].map((s) => (
                <div key={s.label} className="rounded-xl bg-surface border border-line px-3 py-2.5">
                  <div className="text-[11px] text-slate-500">{s.label}</div>
                  <div className={`font-num text-sm font-semibold mt-0.5 ${s.cls}`}>{s.value}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <footer className="app-bar shrink-0 border-t border-line bg-app pb-safe">
        <div className="mx-auto w-full max-w-xl px-4 py-3 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 h-12 rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-sm font-semibold text-slate-200 transition-colors cursor-pointer"
          >
            Annulla
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="flex-1 h-12 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white transition-colors cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Salvataggio…' : 'Salva'}
          </button>
        </div>
      </footer>
    </div>
  );
};
