import React from 'react';
import { Sheet } from './Sheet';
import type { DayConflict } from '../firebase/offlineStore';
import { fmtHours, formatItalianDate } from '../utils/calculations';

interface DayConflictModalProps {
  conflicts: DayConflict[];
  onResolve: (keep: 'dispositivo' | 'cloud') => void;
}

const MAX_ROWS = 5;

function describe(day: DayConflict['cloud']): string {
  if (!day) return 'non presente';
  if (day.is_ferie) return 'ferie';
  return [`${fmtHours(day.ore_totali)}h`, day.is_trasferta ? 'trasferta' : '', day.note]
    .filter(Boolean)
    .join(' · ');
}

/** No way to dismiss it without choosing: closing by mistake would drop one of the two versions. */
export const DayConflictModal: React.FC<DayConflictModalProps> = ({ conflicts, onResolve }) => {
  const many = conflicts.length > 1;
  return (
    <Sheet
      open={conflicts.length > 0}
      title={many ? 'Giornate diverse nel cloud' : 'Giornata diversa nel cloud'}
      dialog
    >
      <p className="text-sm text-muted leading-relaxed mb-4">
        {many
          ? 'Queste giornate inserite su questo dispositivo non coincidono con quelle nel cloud. Quali vuoi tenere?'
          : 'La giornata inserita su questo dispositivo non coincide con quella nel cloud. Quale vuoi tenere?'}
      </p>
      <ul className="divide-y divide-line mb-5 text-sm">
        {conflicts.slice(0, MAX_ROWS).map(({ pending, cloud }) => (
          <li key={pending.token} className="py-2.5">
            <div className="font-semibold text-ink">{formatItalianDate(pending.fields.data)}</div>
            <div className="text-ink-2 break-words">Dispositivo: {describe(pending.fields)}</div>
            <div className="text-ink-2 break-words">Cloud: {describe(cloud)}</div>
          </li>
        ))}
        {conflicts.length > MAX_ROWS && (
          <li className="py-2.5 text-muted">e altre {conflicts.length - MAX_ROWS}</li>
        )}
      </ul>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => onResolve('cloud')}
          className="flex-1 min-h-[44px] rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-sm font-semibold text-ink-2 transition-colors cursor-pointer"
        >
          Tieni il cloud
        </button>
        <button
          type="button"
          onClick={() => onResolve('dispositivo')}
          className="flex-1 min-h-[44px] rounded-xl bg-brand-fill hover:bg-brand-fill-hover text-sm font-semibold text-on-fill transition-colors cursor-pointer"
        >
          Tieni il dispositivo
        </button>
      </div>
    </Sheet>
  );
};
