import type { BenchmarkStats, Giorno, MonthStats, RatePeriod, UserSettings } from '../types/htracker';
import { RATE_KEYS } from '../types/htracker';

export const APP_VERSION = 'v2.0.0 Cloud';

export const MONTHS_IT = [
  'Gennaio',
  'Febbraio',
  'Marzo',
  'Aprile',
  'Maggio',
  'Giugno',
  'Luglio',
  'Agosto',
  'Settembre',
  'Ottobre',
  'Novembre',
  'Dicembre',
];

export const MONTHS_SHORT_IT = [
  'Gen',
  'Feb',
  'Mar',
  'Apr',
  'Mag',
  'Giu',
  'Lug',
  'Ago',
  'Set',
  'Ott',
  'Nov',
  'Dic',
];

export const DAYS_SHORT = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];

export const FESTIVI_IT = [
  '01-01', // Capodanno
  '01-06', // Epifania
  '04-25', // Liberazione
  '05-01', // Festa del Lavoro
  '06-02', // Festa della Repubblica
  '08-15', // Ferragosto
  '11-01', // Ognissanti
  '12-08', // Immacolata
  '12-25', // Natale
  '12-26', // Santo Stefano
];

export const DEFAULT_SETTINGS: UserSettings = {
  nome_utente: 'Utente',
  full_nome: '',
  cognome_utente: '',
  email_report: '',
  ore_ordinarie: 8,
  ore_ordinarie_sabato: 0,
  tariffa_straordinario: 12,
  trasferta_italia: 15,
  trasferta_europa: 25,
  trasferta_extra_ue: 35,
};

export const DEFAULT_OBIETTIVI: number[] = [
  120, 120, 120, 120, 120, 120, 120, 120, 120, 120, 120, 120,
];

export function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

/**
 * Formats a Date into local YYYY-MM-DD without UTC timezone drift.
 */
export function toLocalISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function getTodayISO(): string {
  return toLocalISO(new Date());
}

export function getMonday(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  return d;
}

export function formatItalianDate(iso: string): string {
  if (!iso || iso.length < 10) return iso;
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

// Butcher's algorithm for Easter Sunday
export function getEaster(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day, 12, 0, 0);
}

export function isFestivo(iso: string): boolean {
  if (!iso || iso.length < 10) return false;
  const cleanIso = iso.slice(0, 10);
  const mmdd = cleanIso.slice(5, 10);
  if (FESTIVI_IT.includes(mmdd)) return true;

  const year = parseInt(cleanIso.slice(0, 4), 10);
  if (Number.isNaN(year)) return false;

  const easter = getEaster(year);
  if (cleanIso === toLocalISO(easter)) return true;

  const pasquetta = new Date(easter);
  pasquetta.setDate(easter.getDate() + 1);
  return cleanIso === toLocalISO(pasquetta);
}

/**
 * Settings with the rates that were valid on `iso`, taken from the rate history.
 * Without history (or without a date) the current settings are returned unchanged.
 */
export function settingsForDate(settings: UserSettings, iso?: string): UserSettings {
  const storico = settings.tariffe_storico;
  if (!iso || !storico || storico.length === 0) return settings;
  const day = iso.slice(0, 10);
  let period: RatePeriod = storico[0];
  for (const p of storico) {
    if (p.dal <= day) period = p;
    else break;
  }
  const out: UserSettings = { ...settings };
  for (const k of RATE_KEYS) out[k] = Number(period[k]);
  return out;
}

/** Sundays and Italian public holidays: every hour worked counts as overtime. */
export function isGiornoFestivo(iso?: string): boolean {
  if (!iso || iso.length < 10) return false;
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return d.getDay() === 0 || isFestivo(iso);
}

/** A day off that uses up vacation. On Saturday it is only a note on the calendar: 0 hours, 0 days. */
export function isFerieConteggiata(g: Pick<Giorno, 'is_ferie' | 'is_sabato'>): boolean {
  return g.is_ferie && !g.is_sabato;
}

export function calcExtra(
  oreTot: number,
  isSabato: boolean,
  isFerie: boolean,
  settings: UserSettings,
  iso?: string
): { ordinarie: number; straordinarie: number } {
  const s = settingsForDate(settings, iso);
  const ordBase = Number(s.ore_ordinarie ?? 8);
  const ordSabato = Number(s.ore_ordinarie_sabato ?? 0);
  if (isFerie) {
    return { ordinarie: isSabato ? 0 : ordBase, straordinarie: 0 };
  }
  const threshold = isGiornoFestivo(iso) ? 0 : isSabato ? ordSabato : ordBase;
  const safeOre = Math.max(0, Number(oreTot || 0));
  return {
    ordinarie: Math.min(safeOre, threshold),
    straordinarie: Math.max(0, safeOre - threshold),
  };
}

export function ricavoExtra(extraHours: number, settings: UserSettings, iso?: string): number {
  return extraHours * Number(settingsForDate(settings, iso).tariffa_straordinario ?? 12);
}

export function getTrasfertaVal(
  g: Pick<Giorno, 'is_trasferta' | 'is_ferie' | 'tariffa_trasferta'> & { data?: string },
  settings: UserSettings
): number {
  if (!g.is_trasferta || g.is_ferie) return 0;
  const s = settingsForDate(settings, g.data);
  switch (g.tariffa_trasferta) {
    case 'europa':
      return Number(s.trasferta_europa ?? 25);
    case 'extra_ue':
      return Number(s.trasferta_extra_ue ?? 35);
    case 'italia':
    default:
      return Number(s.trasferta_italia ?? 15);
  }
}

export function getMonthGiorni(giorni: Giorno[], y: number, m: number): Giorno[] {
  return giorni.filter((g) => g.anno === y && g.mese === m);
}

/** Totals of a month, or of its first `upToDay` days. */
export function computeMonth(
  giorni: Giorno[],
  y: number,
  m: number,
  settings: UserSettings,
  upToDay = 31
): MonthStats {
  const gg = getMonthGiorni(giorni, y, m).filter(
    (g) => Number(g.data.slice(8, 10)) <= upToDay
  );
  let totOrd = 0;
  let totExtra = 0;
  let totRicavi = 0;
  let totTrasferta = 0;
  let totFerie = 0;
  let totGiorni = 0;

  for (const g of gg) {
    if (g.is_ferie && !isFerieConteggiata(g)) continue;
    totGiorni++;
    if (g.is_ferie) {
      totFerie++;
      totOrd += calcExtra(0, g.is_sabato, true, settings, g.data).ordinarie;
    } else {
      const c = calcExtra(g.ore_totali, g.is_sabato, false, settings, g.data);
      totOrd += c.ordinarie;
      totExtra += c.straordinarie;
      totRicavi += ricavoExtra(c.straordinarie, settings, g.data);
      if (g.is_trasferta) {
        totTrasferta += getTrasfertaVal(g, settings);
      }
    }
  }

  return {
    gg,
    ord: totOrd,
    extra: totExtra,
    ricavi: totRicavi,
    trasferta: totTrasferta,
    totale: totRicavi + totTrasferta,
    ferie: totFerie,
    giorniContati: totGiorni,
  };
}

/**
 * Last day to count when a month is compared with others, so that a month still open is never
 * set against whole ones. Every comparison in the app uses this same day.
 */
export function comparisonDay(giorni: Giorno[], y: number, m: number, settings: UserSettings): number {
  const now = new Date();
  if (now.getFullYear() !== y || now.getMonth() + 1 !== m) return 31;
  return getMonthGiorni(giorni, y, m)
    .filter((g) => computeMonth([g], y, m, settings).totale > 0)
    .reduce((last, g) => Math.max(last, Number(g.data.slice(8, 10))), now.getDate());
}

export function calculateBenchmark(
  giorni: Giorno[],
  curYear: number,
  curMonth: number,
  settings: UserSettings,
  upToDay = 31,
  monthsBack = 12
): BenchmarkStats {
  let tot = 0;
  let totToDay = 0;
  let cnt = 0;
  const base = new Date(curYear, curMonth - 1, 1, 12, 0, 0);
  for (let i = 1; i <= monthsBack; i++) {
    const c = new Date(base);
    c.setMonth(base.getMonth() - i);
    const data = computeMonth(giorni, c.getFullYear(), c.getMonth() + 1, settings);
    if (data.totale > 0) {
      tot += data.totale;
      totToDay += computeMonth(giorni, c.getFullYear(), c.getMonth() + 1, settings, upToDay).totale;
      cnt++;
    }
  }
  return {
    avgRicavi: cnt > 0 ? tot / cnt : 0,
    avgToDay: cnt > 0 ? totToDay / cnt : 0,
    count: cnt,
  };
}

const EUR_FORMAT = new Intl.NumberFormat('it-IT', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  // 'always' shows 1.250,00 instead of 1250,00 (it-IT groups only from 5 digits by default)
  useGrouping: 'always' as unknown as boolean,
});

export function fmtEur(n: number): string {
  return EUR_FORMAT.format(Number(n || 0));
}

const EUR_SHORT_FORMAT = new Intl.NumberFormat('it-IT', {
  maximumFractionDigits: 0,
  useGrouping: 'always' as unknown as boolean,
});

/** Whole euros, for chart scales and labels. */
export function fmtEurShort(n: number): string {
  return EUR_SHORT_FORMAT.format(Number(n || 0));
}

export function fmtHours(n: number): string {
  return Number(n || 0).toLocaleString('it-IT', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

export function getInitials(settings: UserSettings): string {
  const n = (settings.full_nome || '').trim();
  const c = (settings.cognome_utente || '').trim();
  if (n && c) return `${n[0].toUpperCase()}${c[0].toUpperCase()}`;
  if (n) return n[0].toUpperCase();
  const u = (settings.nome_utente || 'U').trim();
  return u ? u[0].toUpperCase() : 'U';
}

export function cleanNote(txt: string): string {
  if (!txt) return '';
  const placeholders = [
    'Aggiungi dettagli...',
    'Es. cantiere, lavoro da remoto…',
    'Aggiungi Nota',
    'Note (opzionale)',
    'Aggiungi dettagli',
  ];
  return placeholders.includes(txt.trim()) ? '' : txt.trim();
}

/** `pm` and `bench.avgToDay` must stop at the same day as `cur` (see comparisonDay). */
export function getMoodMessage(
  cur: MonthStats,
  pm: MonthStats,
  bench: BenchmarkStats,
  curYear: number,
  curMonth: number
): { icon: string; text: string } {
  const today = new Date();
  const isCurrentMonth =
    today.getFullYear() === curYear && today.getMonth() + 1 === curMonth;
  const dayOfMonth = isCurrentMonth ? today.getDate() : 28;
  const daysInMonth = new Date(curYear, curMonth, 0).getDate();
  const daysLeft = Math.max(0, daysInMonth - dayOfMonth);
  const phase = dayOfMonth <= 10 ? 'early' : dayOfMonth <= 20 ? 'mid' : 'late';

  const vsAvg = bench.avgRicavi > 0 ? cur.totale - bench.avgToDay : null;
  const vsPrev = pm.totale > 0 ? cur.totale - pm.totale : null;
  const isAheadAvg = vsAvg !== null && vsAvg >= 0;
  const isAheadPrev = vsPrev !== null && vsPrev >= 0;
  // The messages talk about the average: the previous month counts only until there is one
  const isPositive = vsAvg !== null ? isAheadAvg : isAheadPrev;

  if (!isCurrentMonth) {
    if (cur.totale === 0 && cur.gg.length === 0) {
      return { icon: '📋', text: 'Nessuna ora registrata per questo mese.' };
    }
    if (isAheadAvg) {
      return { icon: '🏆', text: 'Mese chiuso sopra la media storica. Ottimo lavoro.' };
    }
    return {
      icon: '📊',
      text: 'Mese chiuso sotto la media storica. Ottima base per pianificare il prossimo.',
    };
  }

  if (vsAvg === null && vsPrev === null) {
    return {
      icon: '📋',
      text: 'Inizia a registrare le ore o importa lo storico per attivare il confronto con la media.',
    };
  }

  const msgs = {
    positive: {
      early: [
        { icon: '🚀', text: 'Partenza fulminea! Sei già avanti rispetto alla media e hai tutto il mese davanti.' },
        { icon: '💪', text: `Solo ${dayOfMonth} giorni e già in positivo. Tieni questo ritmo.` },
        { icon: '⚡', text: 'Inizio mese da manuale. Se continui così supererai facilmente la media storica.' },
        { icon: '🌟', text: 'Ottimo slancio iniziale. Stai costruendo un vantaggio importante fin dai primi giorni.' },
        { icon: '🔥', text: 'Hai iniziato con il piede giusto. Questo può diventare uno dei tuoi mesi migliori.' },
      ],
      mid: [
        { icon: '🎯', text: `A metà mese e già sopra la media. ${daysLeft} giorni per allargare il vantaggio.` },
        { icon: '📈', text: `Sei in zona verde. Con ${daysLeft} giorni disponibili puoi chiudere alla grande.` },
        { icon: '💸', text: `Stai battendo la media degli ultimi 12 mesi con ${daysLeft} giorni di margine.` },
        { icon: '🚴', text: 'Stai mantenendo un ritmo costante e vincente. Continua così.' },
        { icon: '🏆', text: 'La media storica è alle tue spalle. Punta a un nuovo record personale.' },
      ],
      late: [
        { icon: '🏅', text: `Ultimi ${daysLeft} giorni e sei già sopra la media. Mese praticamente vinto.` },
        { icon: '🔒', text: `Risultato quasi blindato. Ancora ${daysLeft} giorni per massimizzare.` },
        { icon: '✅', text: `Mese in positivo con ${daysLeft} giorni rimanenti. Ottimo lavoro.` },
        { icon: '💰', text: 'Ottimo impegno questo mese: ogni ora extra si riflette sul saldo finale.' },
        { icon: '💎', text: 'Finale di mese da protagonista. Ogni ora aggiuntiva è puro valore extra.' },
      ],
    },
    negative: {
      early: [
        { icon: '😌', text: `Siamo solo al ${dayOfMonth}° giorno. Hai tutto il mese davanti per costruire il risultato.` },
        { icon: '🎬', text: 'Il mese è appena iniziato. Hai tutto il margine per superare la media.' },
        { icon: '🌱', text: `Inizio mese tranquillo. Ancora ${daysLeft} giorni per cambiare marcia.` },
        { icon: '☕', text: 'Nessuna fretta. I risultati si costruiscono giorno dopo giorno.' },
        { icon: '📅', text: 'Usa il piano per l’obiettivo qui sotto per distribuire gli straordinari senza stress.' },
      ],
      mid: [
        { icon: '⏳', text: `Siamo a metà mese. ${daysLeft} giorni per avvicinarti alla media storica.` },
        { icon: '🔧', text: `Momento giusto per accelerare. Con ${daysLeft} giorni ancora tutto è possibile.` },
        { icon: '📊', text: 'Sotto media per ora, ma un buon finale ti rimette subito in carreggiata.' },
        { icon: '🚦', text: 'C’è ancora spazio per recuperare. Concentrati sulle prossime settimane.' },
        { icon: '💪', text: 'Un paio di giornate produttive possono cambiare completamente il risultato finale.' },
      ],
      late: [
        { icon: '🎯', text: `Ultimi ${daysLeft} giorni. Ogni ora conta per ridurre il gap dalla media.` },
        { icon: '💡', text: `Mese più tranquillo, ma hai ancora ${daysLeft} giorni per recuperare.` },
        { icon: '📊', text: 'Chiudi nel modo migliore possibile e imposta già l’obiettivo del prossimo mese.' },
        { icon: '📅', text: 'Ogni dato raccolto rende più precisa la tua media storica.' },
        { icon: '⏱️', text: `Ancora ${daysLeft} giorni utili prima della chiusura mensile.` },
      ],
    },
  };

  const pool = isPositive ? msgs.positive[phase] : msgs.negative[phase];
  return pool[dayOfMonth % pool.length];
}
