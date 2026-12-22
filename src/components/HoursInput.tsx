import React, { useState } from 'react';
import { Clock, Hash } from 'lucide-react';

type Mode = 'totale' | 'orari';

interface TimeRange {
  entrata: string;
  uscita: string;
  pausa: number; // minutes
}

const MODE_KEY = 'htracker_hours_mode';
const RANGE_KEY = 'htracker_last_time_range';
const DEFAULT_RANGE: TimeRange = { entrata: '08:00', uscita: '17:00', pausa: 60 };
const PAUSE_OPTIONS = [0, 15, 30, 45, 60, 90];
const QUICK_HOURS = [8, 8.5, 9, 9.5, 10];

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable (private mode): the choice simply isn't remembered
  }
}

function toMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

/**
 * Worked hours between two times minus the break, rounded to the quarter hour.
 * An exit earlier than the entry is treated as a shift that ends after midnight.
 */
export function hoursFromRange({ entrata, uscita, pausa }: TimeRange): number | null {
  const start = toMinutes(entrata);
  const end = toMinutes(uscita);
  if (start === null || end === null) return null;
  let span = end - start;
  if (span <= 0) span += 24 * 60;
  const worked = Math.max(0, span - pausa);
  return Math.min(24, Math.round((worked / 60) * 4) / 4);
}

function fmtH(n: number): string {
  return n.toLocaleString('it-IT', { maximumFractionDigits: 2 });
}

interface HoursInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
}

/**
 * Hours field with two ways in: the total (with one-tap presets) or entry/exit/break times.
 * The chosen mode and the last time range are remembered on the device.
 */
export const HoursInput: React.FC<HoursInputProps> = ({ id, value, onChange }) => {
  const [mode, setMode] = useState<Mode>(() => readStorage<Mode>(MODE_KEY, 'totale'));
  const [range, setRange] = useState<TimeRange>(() => readStorage(RANGE_KEY, DEFAULT_RANGE));
  const computed = hoursFromRange(range);

  // The total is recalculated only when the user touches the times (or switches to them),
  // so opening an already saved day never silently changes its hours.
  const switchMode = (next: Mode) => {
    setMode(next);
    writeStorage(MODE_KEY, next);
    if (next === 'orari' && computed !== null) onChange(String(computed));
  };

  const updateRange = (patch: Partial<TimeRange>) => {
    const next = { ...range, ...patch };
    setRange(next);
    writeStorage(RANGE_KEY, next);
    const h = hoursFromRange(next);
    if (h !== null) onChange(String(h));
  };

  const parsed = parseFloat(value);
  const inputCls =
    'w-full h-12 rounded-xl bg-app border border-line px-3.5 text-base font-num text-white focus:border-blue-500 focus:outline-none';

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-2">
        <label htmlFor={id} className="text-xs font-medium text-slate-400">
          Ore lavorate
        </label>
        <div role="tablist" aria-label="Modalità inserimento ore" className="inline-flex rounded-lg bg-app border border-line p-0.5">
          {(
            [
              { id: 'totale', label: 'Totale', icon: Hash },
              { id: 'orari', label: 'Orari', icon: Clock },
            ] as const
          ).map((opt) => {
            const Icon = opt.icon;
            const active = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => switchMode(opt.id)}
                className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  active ? 'bg-surface-3 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {mode === 'totale' ? (
        <>
          <input
            id={id}
            type="number"
            inputMode="decimal"
            step="0.25"
            min="0"
            max="24"
            placeholder="es. 8,5"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className={inputCls}
          />
          <div className="grid grid-cols-5 gap-1.5 mt-2">
            {QUICK_HOURS.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => onChange(String(v))}
                className={`h-10 rounded-lg text-sm font-num font-semibold border transition-colors cursor-pointer ${
                  parsed === v
                    ? 'bg-blue-600 border-blue-500 text-white'
                    : 'bg-surface-2 border-line text-slate-300 hover:text-white hover:border-line-strong'
                }`}
              >
                {fmtH(v)}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <label htmlFor={id} className="block text-[11px] text-slate-500 mb-1">
                Entrata
              </label>
              <input
                id={id}
                type="time"
                step={300}
                value={range.entrata}
                onChange={(e) => updateRange({ entrata: e.target.value })}
                className={`${inputCls} [color-scheme:dark]`}
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] text-slate-500 mb-1">Uscita</label>
              <input
                type="time"
                step={300}
                value={range.uscita}
                onChange={(e) => updateRange({ uscita: e.target.value })}
                className={`${inputCls} [color-scheme:dark]`}
              />
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 mb-1">Pausa</div>
            <div className="grid grid-cols-6 gap-1.5">
              {PAUSE_OPTIONS.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={range.pausa === p}
                  onClick={() => updateRange({ pausa: p })}
                  className={`h-10 rounded-lg text-xs font-num font-semibold border transition-colors cursor-pointer ${
                    range.pausa === p
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : 'bg-surface-2 border-line text-slate-300 hover:text-white'
                  }`}
                >
                  {p === 0 ? 'No' : p < 60 ? `${p}'` : `${fmtH(p / 60)}h`}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-blue-500/10 border border-blue-500/20 px-3.5 py-2.5">
            <span className="text-xs text-slate-300">
              {Number.isFinite(parsed) && parsed !== computed
                ? 'Ore salvate (cambia gli orari per ricalcolare)'
                : 'Totale calcolato'}
            </span>
            <span className="font-num text-base font-bold text-white">
              {Number.isFinite(parsed) ? `${fmtH(parsed)} h` : '—'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
