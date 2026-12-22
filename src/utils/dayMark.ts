import type { Giorno, UserSettings } from '../types/htracker';
import { calcExtra, isGiornoFestivo } from './calculations';

/** Dot of a day in the week strip, the calendar and the lists: one look for each kind of day. */
export function dayMarkClass(iso: string, day: Giorno | undefined, settings: UserSettings): string {
  if (!day) return isGiornoFestivo(iso) ? 'border border-muted' : 'bg-transparent';
  if (day.is_ferie) return 'bg-ferie-mark';
  const { straordinarie } = calcExtra(day.ore_totali, day.is_sabato, false, settings, day.data);
  return straordinarie > 0 ? 'bg-extra-mark' : 'bg-ord-mark';
}
