export type TariffaTrasferta = '' | 'italia' | 'europa' | 'extra_ue';

export type AppTab = 'dashboard' | 'add' | 'diary' | 'annual' | 'settings';

export interface UserSettings {
  nome_utente: string;
  full_nome: string;
  cognome_utente: string;
  email_report: string;
  ore_ordinarie: number;
  ore_ordinarie_sabato: number;
  tariffa_straordinario: number;
  trasferta_italia: number;
  trasferta_europa: number;
  trasferta_extra_ue: number;
  /** Rate history, oldest first. Empty = the rates above apply to every date. */
  tariffe_storico?: RatePeriod[];
}

/** Rate fields that can change over time (kept in the rate history). */
export const RATE_KEYS = [
  'ore_ordinarie',
  'ore_ordinarie_sabato',
  'tariffa_straordinario',
  'trasferta_italia',
  'trasferta_europa',
  'trasferta_extra_ue',
] as const;

export type RateKey = (typeof RATE_KEYS)[number];

/** Rates valid from `dal` (YYYY-MM-DD) until the next period starts. */
export type RatePeriod = { dal: string } & Pick<UserSettings, RateKey>;

export interface UserProfileDoc extends UserSettings {
  userId: string;
  obiettivi: number[];
}

export interface Giorno {
  id: string; // Deterministic YYYY-MM-DD
  userId: string;
  data: string; // YYYY-MM-DD
  anno: number;
  mese: number;
  giorno: number;
  ore_totali: number;
  is_sabato: boolean;
  note: string;
  is_trasferta: boolean;
  tariffa_trasferta: TariffaTrasferta;
  is_ferie: boolean;
}

export interface GiornoInput {
  data: string;
  ore_totali: number;
  note: string;
  is_trasferta: boolean;
  tariffa_trasferta: TariffaTrasferta;
  is_ferie: boolean;
}

export interface Pagamento {
  id: string;
  userId: string;
  data: string; // YYYY-MM-DD
  importo: number;
  note: string;
}

export interface PagamentoInput {
  data: string;
  importo: number;
  note: string;
}

export interface MonthStats {
  gg: Giorno[];
  ord: number;
  extra: number;
  ricavi: number;
  trasferta: number;
  totale: number;
  ferie: number;
  /** Logged days that enter the totals: every day in `gg` except vacation on Saturday. */
  giorniContati: number;
}

export interface BenchmarkStats {
  /** Average of whole months. */
  avgRicavi: number;
  /** Average of the same months, each stopped at the day being compared. */
  avgToDay: number;
  count: number;
}

export interface ParsedImportResult {
  kind: 'migrazione_csv' | 'giorni_csv' | 'pagamenti_csv' | 'json_backup';
  giorni: GiornoInput[];
  pagamenti: PagamentoInput[];
  settings?: Partial<UserSettings>;
  obiettivi?: number[];
  rawRowCount: number;
  duplicatesMerged: number;
  skippedRows: number;
  warnings: string[];
  dateRange?: { min: string; max: string };
}
