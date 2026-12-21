import React from 'react';
import { ChevronRight, Plane, Palmtree } from 'lucide-react';
import type { Giorno, UserSettings } from '../types/htracker';
import { calcExtra, cleanNote, fmtHours, getTrasfertaVal, fmtEur } from '../utils/calculations';

interface DayRowProps {
  giorno: Giorno;
  settings: UserSettings;
  onClick: (g: Giorno) => void;
}

export const DayRow: React.FC<DayRowProps> = ({ giorno, settings, onClick }) => {
  const c = calcExtra(giorno.ore_totali, giorno.is_sabato, giorno.is_ferie, settings, giorno.data);
  const dt = new Date(`${giorno.data}T12:00:00`);
  const dateStr = dt.toLocaleDateString('it-IT', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const dotColor = giorno.is_ferie
    ? 'bg-cyan-400'
    : giorno.is_sabato
      ? 'bg-emerald-400'
      : c.straordinarie > 0
        ? 'bg-amber-400'
        : 'bg-blue-500';

  const noteText = cleanNote(giorno.note);
  const trasfVal = getTrasfertaVal(giorno, settings);
  const trasfLabel = giorno.is_trasferta
    ? `Trasferta ${(giorno.tariffa_trasferta || 'italia').replace('_', ' ').toUpperCase()} (€${fmtEur(trasfVal)})`
    : '';

  const subtitleParts: string[] = [];
  if (giorno.is_ferie) {
    subtitleParts.push('Ferie');
  } else if (giorno.is_sabato) {
    subtitleParts.push('Sabato');
  } else {
    subtitleParts.push('Lavoro');
  }
  if (trasfLabel) subtitleParts.push(trasfLabel);
  if (noteText) subtitleParts.push(noteText);

  return (
    <button
      type="button"
      onClick={() => onClick(giorno)}
      className="w-full min-h-[60px] flex items-center gap-3.5 py-3 px-2 -mx-2 rounded-xl border-b border-line/70 last:border-b-0 hover:bg-white/[0.03] active:bg-white/[0.06] transition-colors text-left cursor-pointer"
    >
      <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${dotColor}`} aria-hidden="true" />

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-100">
          <span className="capitalize truncate">{dateStr}</span>
          {giorno.is_ferie && (
            <Palmtree className="h-3.5 w-3.5 text-cyan-400 shrink-0" aria-label="Ferie" />
          )}
          {giorno.is_trasferta && !giorno.is_ferie && (
            <Plane className="h-3.5 w-3.5 text-blue-400 shrink-0" aria-label="Trasferta" />
          )}
        </div>
        <div className="text-xs text-slate-400 truncate mt-0.5">
          {subtitleParts.join(' · ')}
        </div>
      </div>

      <div className="text-right shrink-0">
        <div className="font-num text-sm font-bold text-white">
          {giorno.is_ferie ? `${fmtHours(c.ordinarie)}h` : `${fmtHours(giorno.ore_totali)}h`}
        </div>
        {!giorno.is_ferie && c.straordinarie > 0 && (
          <div className="font-num text-[11px] font-semibold text-amber-400 mt-0.5">
            +{fmtHours(c.straordinarie)}h extra
          </div>
        )}
        {giorno.is_ferie && (
          <div className="text-[11px] font-medium text-cyan-400 mt-0.5">Ferie</div>
        )}
      </div>

      <ChevronRight className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
    </button>
  );
};
