import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Check,
  Download,
  Pencil,
  Plane,
  Plus,
  Upload,
  Zap,
} from 'lucide-react';
import type { Giorno, GiornoInput, TariffaTrasferta, UserSettings } from '../types/htracker';
import {
  calcExtra,
  calculateBenchmark,
  comparisonDay,
  computeMonth,
  DAYS_SHORT,
  fmtEur,
  fmtEurShort,
  fmtHours,
  getMonday,
  getMonthGiorni,
  getMoodMessage,
  getTrasfertaVal,
  ricavoExtra,
  getTodayISO,
  isFestivo,
  MONTHS_IT,
  MONTHS_SHORT_IT,
  pad,
  toLocalISO,
} from '../utils/calculations';
import {
  DistributionDonutChart,
  MonthlyBarChart,
  MonthlyEarningsChart,
  RecentDaysChart,
} from '../components/LazyCharts';
import { AnimatedNumber } from '../components/AnimatedNumber';
import { Disclosure } from '../components/Disclosure';
import { SegmentedToggle } from '../components/SegmentedToggle';
import { Sheet } from '../components/Sheet';
import { dayMarkClass } from '../utils/dayMark';

interface DashboardViewProps {
  giorni: Giorno[];
  giorniByDate: Map<string, Giorno>;
  settings: UserSettings;
  obiettivi: number[];
  curYear: number;
  curMonth: number;
  onChangeMonth: (delta: number) => void;
  onJumpTodayMonth: () => void;
  onSaveGoal: (month1Based: number, val: number) => void;
  onOpenEdit: (g: Giorno) => void;
  onGoAddDate: (iso: string) => void;
  onQuickLogToday: (input: GiornoInput) => Promise<void>;
  onOpenExport: () => void;
  onOpenImport: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  giorni,
  giorniByDate,
  settings,
  obiettivi,
  curYear,
  curMonth,
  onChangeMonth,
  onJumpTodayMonth,
  onSaveGoal,
  onOpenEdit,
  onGoAddDate,
  onQuickLogToday,
  onOpenExport,
  onOpenImport,
}) => {
  const todayIso = getTodayISO();
  const todayDate = useMemo(() => new Date(), []);
  const isCurrentCalendarMonth =
    todayDate.getFullYear() === curYear && todayDate.getMonth() + 1 === curMonth;

  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(new Date()));
  const [goalDraft, setGoalDraft] = useState<string>(String(obiettivi[curMonth - 1] ?? 120));
  const [planTrasferta, setPlanTrasferta] = useState(false);
  const [planTrasGiorni, setPlanTrasGiorni] = useState('1');
  const [planTrasTipo, setPlanTrasTipo] = useState<Exclude<TariffaTrasferta, ''>>('italia');
  const [planSabato, setPlanSabato] = useState(false);
  const [planSabNum, setPlanSabNum] = useState('1');
  const [quickBusy, setQuickBusy] = useState<number | null>(null);

  const [monthChart, setMonthChart] = useState<'ore' | 'guadagno' | 'settimana'>('ore');
  const [goalOpen, setGoalOpen] = useState(false);

  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    setGoalDraft(String(obiettivi[curMonth - 1] ?? 120));
  }, [curMonth, obiettivi]);

  const handleGoalChange = (raw: string) => {
    setGoalDraft(raw);
    const val = parseFloat(raw) || 0;
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      onSaveGoal(curMonth, val);
    }, 700);
  };

  const cur = useMemo(
    () => computeMonth(giorni, curYear, curMonth, settings),
    [giorni, curYear, curMonth, settings]
  );

  // Every comparison below stops at this same day, in this month and in the others
  const upToDay = useMemo(
    () => comparisonDay(giorni, curYear, curMonth, settings),
    [giorni, curYear, curMonth, settings]
  );
  const curToDay = useMemo(
    () => computeMonth(giorni, curYear, curMonth, settings, upToDay),
    [giorni, curYear, curMonth, settings, upToDay]
  );

  const prevYear = curMonth === 1 ? curYear - 1 : curYear;
  const prevMonth = curMonth === 1 ? 12 : curMonth - 1;
  /** Previous month up to the same day. */
  const pm = useMemo(
    () => computeMonth(giorni, prevYear, prevMonth, settings, upToDay),
    [giorni, prevYear, prevMonth, settings, upToDay]
  );
  const prevGiorni = useMemo(
    () => getMonthGiorni(giorni, prevYear, prevMonth),
    [giorni, prevYear, prevMonth]
  );
  const prevMonthDays = new Date(prevYear, prevMonth, 0).getDate();
  const comparedDays =
    upToDay < prevMonthDays ? (upToDay === 1 ? '1 ' : `1–${upToDay} `) : '';
  const prevLabel = `${comparedDays}${MONTHS_IT[prevMonth - 1].toLowerCase()}`;
  const prevLabelShort = `${comparedDays}${MONTHS_SHORT_IT[prevMonth - 1].toLowerCase()}`;

  const bench = useMemo(
    () => calculateBenchmark(giorni, curYear, curMonth, settings, upToDay),
    [giorni, curYear, curMonth, settings, upToDay]
  );

  const mood = useMemo(
    () => getMoodMessage(cur, pm, bench, curYear, curMonth),
    [cur, pm, bench, curYear, curMonth]
  );

  const benchDiff = cur.totale - bench.avgToDay;
  const benchBarWidth =
    bench.avgRicavi > 0 ? Math.min(100, Math.round((cur.totale / bench.avgRicavi) * 100)) : 0;

  const diffRicavi = cur.totale - pm.totale;
  const diffExtra = curToDay.extra - pm.extra;
  const diffOrd = curToDay.ord - pm.ord;

  // Same rule as computeMonth, so a day off on Saturday does not eat into the worked hours
  const ferieHours = cur.gg
    .filter((g) => g.is_ferie)
    .reduce((s, g) => s + calcExtra(0, g.is_sabato, true, settings, g.data).ordinarie, 0);
  const ordWorkHours = Math.max(0, cur.ord - ferieHours);

  const prevHours = pm.ord + pm.extra;
  const prevExtraPct = prevHours > 0 ? Math.round((pm.extra / prevHours) * 100) : null;

  // Today card
  const todayIsSunday = todayDate.getDay() === 0;
  const todayRecord = giorniByDate.get(todayIso) ?? null;
  const todayExtra = todayRecord
    ? calcExtra(todayRecord.ore_totali, todayRecord.is_sabato, todayRecord.is_ferie, settings, todayRecord.data)
        .straordinarie
    : 0;

  const goalValue = parseFloat(goalDraft) || 0;
  const goalPct = goalValue > 0 ? Math.round((cur.totale / goalValue) * 100) : 0;

  const trasferte = cur.gg.filter((g) => g.is_trasferta && !g.is_ferie).length;
  const goalMissing = goalValue - cur.totale;
  const isPastMonth = new Date(curYear, curMonth, 0, 23, 59) < todayDate;
  let goalText = 'Nessun obiettivo per questo mese';
  if (goalValue > 0) {
    if (goalMissing > 0) {
      goalText = `${isPastMonth ? 'Mancavano' : 'Mancano'} € ${fmtEur(goalMissing)}`;
    } else {
      goalText = goalMissing < 0 ? `Raggiunto, € ${fmtEur(-goalMissing)} in più` : 'Raggiunto';
    }
  }

  const signed = (n: number, fmt: (v: number) => string) => `${n >= 0 ? '+' : '−'}${fmt(Math.abs(n))}`;
  const kpis: { label: string; value: string; sub: string; dot?: string }[] = [
    {
      label: 'Ore ordinarie',
      value: `${fmtHours(cur.ord)}h`,
      sub: `${signed(diffOrd, fmtHours)}h vs ${prevLabelShort}`,
      dot: 'bg-ord-mark',
    },
    {
      label: 'Ore extra',
      value: `${fmtHours(cur.extra)}h`,
      sub: `${signed(diffExtra, fmtHours)}h vs ${prevLabelShort}`,
      dot: 'bg-extra-mark',
    },
    {
      label: 'Straordinari',
      value: `€ ${fmtEur(cur.ricavi)}`,
      sub: `€ ${fmtEur(settings.tariffa_straordinario)}/ora`,
      dot: 'bg-money-mark',
    },
    {
      label: 'Trasferte',
      value: `€ ${fmtEur(cur.trasferta)}`,
      sub: trasferte === 1 ? '1 giorno' : `${trasferte} giorni`,
      dot: 'bg-trasferta-mark',
    },
    {
      label: 'Giorni registrati',
      value: String(cur.giorniContati),
      sub: cur.ferie > 0 ? `di cui ${cur.ferie} di ferie` : 'Nessuna ferie',
    },
    {
      label: 'Media extra / giorno',
      value: cur.giorniContati > 0 ? `${fmtHours(cur.extra / cur.giorniContati)}h` : '—',
      sub: 'sui giorni registrati',
    },
  ];

  const handleQuickHour = async (h: number) => {
    setQuickBusy(h);
    try {
      await onQuickLogToday({
        data: todayIso,
        ore_totali: h,
        note: '',
        is_trasferta: false,
        tariffa_trasferta: '',
        is_ferie: false,
      });
    } finally {
      setQuickBusy(null);
    }
  };

  // Week strip dates
  const weekDays = useMemo(() => {
    const arr: Date[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(
        weekStart.getFullYear(),
        weekStart.getMonth(),
        weekStart.getDate() + i,
        12,
        0,
        0
      );
      arr.push(d);
    }
    return arr;
  }, [weekStart]);

  const weekStats = useMemo(() => {
    let ore = 0;
    let extra = 0;
    let euro = 0;
    for (const d of weekDays) {
      const rec = giorniByDate.get(toLocalISO(d));
      if (!rec || rec.is_ferie) continue;
      const c = calcExtra(rec.ore_totali, rec.is_sabato, false, settings, rec.data);
      ore += rec.ore_totali;
      extra += c.straordinarie;
      euro += ricavoExtra(c.straordinarie, settings, rec.data);
      if (rec.is_trasferta) euro += getTrasfertaVal(rec, settings);
    }
    return { ore, extra, euro };
  }, [weekDays, giorniByDate, settings]);

  const weekMonthLabel = useMemo(() => {
    const m1 = MONTHS_IT[weekDays[0].getMonth()];
    const m2 = MONTHS_IT[weekDays[6].getMonth()];
    return m1 === m2 ? `${m1} ${weekDays[0].getFullYear()}` : `${m1.slice(0, 3)} / ${m2.slice(0, 3)} ${weekDays[6].getFullYear()}`;
  }, [weekDays]);

  // Smart Planner Calculation (accurate for past, current, and future months!)
  const planResult = useMemo(() => {
    const goalVal = parseFloat(goalDraft) || 0;
    const tariffaExtra = Number(settings.tariffa_straordinario || 12);
    let entrateFisse = 0;
    const riepilogoFisse: string[] = [];

    if (planTrasferta) {
      const ggTr = Math.max(0, parseInt(planTrasGiorni, 10) || 0);
      const rate =
        planTrasTipo === 'europa'
          ? settings.trasferta_europa
          : planTrasTipo === 'extra_ue'
            ? settings.trasferta_extra_ue
            : settings.trasferta_italia;
      const totTr = ggTr * rate;
      entrateFisse += totTr;
      if (totTr > 0) riepilogoFisse.push(`${ggTr}gg trasferta (€${fmtEur(totTr)})`);
    }

    if (planSabato) {
      const numSab = Math.max(0, parseInt(planSabNum, 10) || 0);
      const oreSabExtra = Math.max(0, 8 - Number(settings.ore_ordinarie_sabato || 0));
      const totSab = numSab * oreSabExtra * tariffaExtra;
      entrateFisse += totSab;
      if (totSab > 0) riepilogoFisse.push(`${numSab} sabati (€${fmtEur(totSab)})`);
    }

    const goalRimanente = Math.round((goalVal - cur.totale - entrateFisse) * 100) / 100;

    // Count remaining weekdays based on whether viewing past, current, or future month
    const nowY = todayDate.getFullYear();
    const nowM = todayDate.getMonth() + 1;
    const lastDayOfMonth = new Date(curYear, curMonth, 0).getDate();
    let startDay = 1;
    if (curYear < nowY || (curYear === nowY && curMonth < nowM)) {
      startDay = lastDayOfMonth + 1; // Past month: 0 remaining days
    } else if (curYear === nowY && curMonth === nowM) {
      startDay = todayDate.getDate() + 1;
    }

    let giorniRimanenti = 0;
    for (let d = startDay; d <= lastDayOfMonth; d++) {
      const checkDate = new Date(curYear, curMonth - 1, d, 12, 0, 0);
      const iso = `${curYear}-${pad(curMonth)}-${pad(d)}`;
      const existing = giorniByDate.get(iso);
      const isFerie = Boolean(existing?.is_ferie);
      if (checkDate.getDay() !== 0 && checkDate.getDay() !== 6 && !isFestivo(iso) && !isFerie) {
        giorniRimanenti++;
      }
    }

    if (goalRimanente <= 0) {
      const surplus = Math.abs(goalRimanente);
      const bonus = giorniRimanenti > 0 ? giorniRimanenti * 0.5 * tariffaExtra : 0;
      return {
        reached: true,
        headline: 'Obiettivo raggiunto!',
        detail: `Con i ricavi attuali${riepilogoFisse.length ? ` e ${riepilogoFisse.join(' + ')}` : ''} arrivi a € ${fmtEur(goalVal + surplus)}.`,
        extraTip:
          giorniRimanenti > 0
            ? `Facendo 0,5h extra nei ${giorniRimanenti} giorni utili rimanenti aggiungi altri € ${fmtEur(bonus)}.`
            : null,
      };
    }

    const rawHours = tariffaExtra > 0 ? goalRimanente / tariffaExtra : 0;
    let oreNecessarie = Math.ceil((Math.round(rawHours * 100) / 100) * 2) / 2;
    if (oreNecessarie < 0.5) oreNecessarie = 0.5;
    const totaleFinale = cur.totale + entrateFisse + oreNecessarie * tariffaExtra;

    let schema = '';
    if (giorniRimanenti > 0) {
      const oreAlGiorno = oreNecessarie / giorniRimanenti;
      const baseOre = Math.floor((oreAlGiorno + 0.001) * 2) / 2;
      const oreResidue = Math.round((oreNecessarie - baseOre * giorniRimanenti) * 10) / 10;
      const giorniConPiuOre = Math.round(oreResidue / 0.5);

      if (baseOre === 0) {
        const ggNorm = giorniRimanenti - giorniConPiuOre;
        schema = `Ti basta fare ${giorniConPiuOre} ${giorniConPiuOre === 1 ? 'giorno' : 'giorni'} da +0,5h extra${ggNorm > 0 ? ` (e i restanti ${ggNorm}gg in orario standard).` : '.'}`;
      } else if (giorniConPiuOre > 0) {
        const ggNorm = giorniRimanenti - giorniConPiuOre;
        schema = `Fai ${giorniConPiuOre}gg da +${fmtHours(baseOre + 0.5)}h${ggNorm > 0 ? ` e ${ggNorm}gg da +${fmtHours(baseOre)}h.` : '.'}`;
      } else {
        schema = `Fai +${fmtHours(baseOre)}h extra in ciascuno dei ${giorniRimanenti} giorni lavorativi rimanenti.`;
      }
    } else {
      schema = 'Non restano giorni feriali utili in questo mese per distribuire nuove ore.';
    }

    return {
      reached: false,
      headline: `Mancano ${fmtHours(oreNecessarie)}h straordinarie (€ ${fmtEur(goalRimanente)}).`,
      detail: `${schema} Totale stimato: € ${fmtEur(totaleFinale)}.`,
      extraTip:
        giorniRimanenti > 0 ? `Giorni lavorativi utili rimanenti: ${giorniRimanenti}` : null,
    };
  }, [
    goalDraft,
    settings,
    planTrasferta,
    planTrasGiorni,
    planTrasTipo,
    planSabato,
    planSabNum,
    cur,
    curYear,
    curMonth,
    todayDate,
    giorniByDate,
  ]);

  return (
    <div className="space-y-5">
      {/* First-time onboarding banner if no data yet */}
      {giorni.length === 0 && (
        <div className="rounded-2xl bg-brand/10 border border-brand/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-ink">
              Vieni dalla vecchia app hTracker?
            </h2>
            <p className="text-xs text-ink-2 mt-1">
              Carica <strong className="text-ink">hTracker_migrazione.csv</strong> per
              importare insieme giorni, pagamenti, tariffe e obiettivi mensili in un click.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenImport}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-brand-fill hover:bg-brand-fill-hover text-on-fill text-xs font-semibold px-4 py-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="h-4 w-4" />
              Importa Migrazione
            </button>
            <button
              type="button"
              onClick={() => onGoAddDate(todayIso)}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-ink-2 text-xs font-semibold px-4 py-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Registra Oggi
            </button>
          </div>
        </div>
      )}

      {/* Header: greeting + month navigation + actions */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-muted capitalize">
            {todayDate.toLocaleDateString('it-IT', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </div>
          <h1 className="font-display text-2xl font-bold text-ink truncate">
            Ciao, {settings.nome_utente || 'Utente'}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex flex-1 sm:flex-none items-center rounded-xl bg-surface border border-line p-1">
            <button
              type="button"
              onClick={() => onChangeMonth(-1)}
              aria-label="Mese precedente"
              className="h-9 w-9 flex items-center justify-center rounded-lg text-ink-2 hover:bg-surface-2 hover:text-ink transition-colors cursor-pointer shrink-0"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex-1 sm:flex-none sm:min-w-[150px] text-center text-sm font-semibold text-ink truncate px-2">
              {MONTHS_IT[curMonth - 1]} {curYear}
            </div>
            <button
              type="button"
              onClick={() => onChangeMonth(1)}
              aria-label="Mese successivo"
              className="h-9 w-9 flex items-center justify-center rounded-lg text-ink-2 hover:bg-surface-2 hover:text-ink transition-colors cursor-pointer shrink-0"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          {!isCurrentCalendarMonth && (
            <button
              type="button"
              onClick={onJumpTodayMonth}
              className="h-11 px-3.5 rounded-xl bg-surface border border-line text-ink-2 hover:bg-surface-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              Oggi
            </button>
          )}
          <button
            type="button"
            onClick={onOpenExport}
            aria-label="Esporta"
            className="h-11 inline-flex items-center justify-center gap-1.5 rounded-xl bg-surface border border-line text-ink-2 hover:bg-surface-2 text-xs font-semibold px-3.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Esporta</span>
          </button>
        </div>
      </div>

      {/* The month in one card, then the day to register */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <section
          aria-label={`Guadagno extra di ${MONTHS_IT[curMonth - 1]}`}
          className="hero-card lg:col-span-8 rounded-3xl border border-line p-6 sm:p-7 flex flex-col justify-between gap-6"
        >
          <div>
            <div className="text-sm font-medium text-muted">
              Guadagno extra · {MONTHS_IT[curMonth - 1]}
            </div>
            <div className="font-num text-[2.75rem] sm:text-6xl leading-none font-bold text-ink mt-2.5 whitespace-nowrap">
              <AnimatedNumber value={cur.totale} format={(n) => `€ ${fmtEur(n)}`} />
            </div>
            {prevGiorni.length > 0 && (
              <div className="mt-3 flex items-center gap-2 text-xs text-muted">
                <span
                  className={`inline-flex items-center gap-1 font-num font-semibold rounded-full px-2.5 py-1 ${
                    diffRicavi >= 0 ? 'text-money bg-money/12' : 'text-danger bg-danger/12'
                  }`}
                >
                  {signed(diffRicavi, (v) => `€ ${fmtEur(v)}`)}
                </span>
                <span>vs {prevLabel}</span>
              </div>
            )}
          </div>

          <div>
            <div className="flex items-end justify-between gap-3">
              <span className="font-num text-base font-semibold text-ink">{goalText}</span>
              <button
                type="button"
                onClick={() => setGoalOpen(true)}
                aria-label="Modifica l'obiettivo del mese"
                className="-my-3 min-h-[44px] inline-flex items-center gap-1.5 font-num text-sm font-semibold text-brand whitespace-nowrap cursor-pointer"
              >
                {goalValue > 0 ? `${goalPct}% di € ${fmtEurShort(goalValue)}` : 'Imposta'}
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-3 h-3 rounded-full bg-surface-3 overflow-hidden">
              <div
                className="h-full rounded-full bg-money-mark transition-[width] duration-700 ease-out"
                style={{ width: `${Math.min(100, goalPct)}%` }}
              />
            </div>
            <p className="mt-4 text-xs text-muted leading-relaxed flex items-start gap-2">
              <span aria-hidden="true" className="leading-none mt-0.5">{mood.icon}</span>
              <span>{mood.text}</span>
            </p>
          </div>
        </section>

        {/* Today card */}
        <div className="lg:col-span-4 rounded-3xl bg-surface border border-line p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Zap className="h-4 w-4 text-brand shrink-0" />
              Oggi · {todayDate.getDate()} {MONTHS_IT[todayDate.getMonth()].slice(0, 3)}
            </div>
            {todayRecord && (
              <span className="pop-in inline-flex items-center gap-1 text-[11px] font-semibold text-brand bg-brand/12 rounded-full px-2 py-0.5">
                <Check className="h-3 w-3" aria-hidden="true" />
                Registrato
              </span>
            )}
          </div>

          {todayRecord ? (
            <div className="mt-4 flex-1 flex flex-col justify-between gap-4">
              <div>
                <div className="font-num text-3xl font-bold text-ink">
                  {todayRecord.is_ferie ? 'Ferie' : `${fmtHours(todayRecord.ore_totali)}h`}
                </div>
                {!todayRecord.is_ferie && (
                  <div className="text-xs text-muted mt-1">
                    {todayExtra > 0 ? (
                      <span className="text-extra font-semibold">+{fmtHours(todayExtra)}h straordinario</span>
                    ) : (
                      'Nessuno straordinario'
                    )}
                    {todayRecord.is_trasferta && ' · in trasferta'}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => onOpenEdit(todayRecord)}
                className="h-11 rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-sm font-semibold text-ink-2 transition-colors cursor-pointer"
              >
                Modifica giornata
              </button>
            </div>
          ) : (
            <div className="mt-4 flex-1 flex flex-col justify-between gap-3">
              <p className="text-xs text-muted">
                {todayIsSunday || isFestivo(todayIso)
                  ? 'Oggi è festivo. Se hai lavorato, registra le ore.'
                  : 'Quante ore hai lavorato? Un tocco e sei a posto.'}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {[8, 8.5, 9, 9.5, 10].map((h) => (
                  <button
                    key={h}
                    type="button"
                    disabled={quickBusy !== null}
                    onClick={() => handleQuickHour(h)}
                    className="h-11 rounded-xl bg-surface-2 hover:bg-brand-fill border border-line hover:border-brand text-sm font-num font-semibold text-ink hover:text-on-fill active:scale-95 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {quickBusy === h ? '…' : `${fmtHours(h).replace(',0', '')}h`}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onGoAddDate(todayIso)}
                  className="h-11 rounded-xl bg-brand-fill hover:bg-brand-fill-hover text-sm font-semibold text-on-fill transition-colors cursor-pointer"
                >
                  Altro…
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* This week and the trend of the month */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Weekly Strip */}
        <div className="lg:col-span-6 rounded-2xl bg-surface border border-line p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="font-display text-base font-bold text-ink">Settimana</h2>
                <div className="text-xs text-muted capitalize">{weekMonthLabel}</div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setWeekStart(getMonday(new Date()))}
                  className="min-h-[36px] px-2.5 rounded-lg bg-surface-2 hover:bg-surface-3 text-xs font-medium text-ink-2 transition-colors cursor-pointer"
                >
                  Oggi
                </button>
                <button
                  type="button"
                  aria-label="Settimana precedente"
                  onClick={() =>
                    setWeekStart(
                      new Date(
                        weekStart.getFullYear(),
                        weekStart.getMonth(),
                        weekStart.getDate() - 7,
                        12,
                        0,
                        0
                      )
                    )
                  }
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-surface-2 hover:bg-surface-3 border border-line text-ink-2 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Settimana successiva"
                  onClick={() =>
                    setWeekStart(
                      new Date(
                        weekStart.getFullYear(),
                        weekStart.getMonth(),
                        weekStart.getDate() + 7,
                        12,
                        0,
                        0
                      )
                    )
                  }
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-surface-2 hover:bg-surface-3 border border-line text-ink-2 cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
              {weekDays.map((d) => {
                const iso = toLocalISO(d);
                const isToday = iso === todayIso;
                const isFuture = iso > todayIso;
                const rec = giorniByDate.get(iso);

                const dotClass = dayMarkClass(iso, rec, settings);

                // Sundays and holidays can be logged too: those hours count as overtime
                const clickable = !isFuture;

                return (
                  <button
                    key={iso}
                    type="button"
                    disabled={!clickable}
                    onClick={() => (rec ? onOpenEdit(rec) : onGoAddDate(iso))}
                    className={`min-h-[88px] lg:min-h-[148px] flex flex-col items-center justify-center gap-1 rounded-xl border transition-all p-1.5 ${
                      isToday
                        ? 'border-brand bg-brand/15'
                        : 'border-line bg-app/70'
                    } ${
                      clickable
                        ? 'hover:border-brand/60 hover:bg-surface-2 cursor-pointer'
                        : 'opacity-40 cursor-not-allowed'
                    }`}
                  >
                    <span className="text-[10px] font-semibold text-muted">
                      {DAYS_SHORT[d.getDay()]}
                    </span>
                    <div className="relative flex items-center justify-center">
                      <span
                        className="font-num text-base font-bold text-ink"
                      >
                        {d.getDate()}
                      </span>
                      {rec?.is_trasferta && !rec.is_ferie && (
                        <Plane className="h-2.5 w-2.5 text-trasferta absolute -top-1 -right-3" />
                      )}
                    </div>
                    <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
                    <span className="font-num text-[10px] font-semibold text-muted h-3 leading-3">
                      {rec ? (rec.is_ferie ? 'Ferie' : `${fmtHours(rec.ore_totali)}h`) : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1 font-num text-xs text-muted">
            <span>
              <strong className="text-sm font-semibold text-ink">{fmtHours(weekStats.ore)}h</strong> lavorate
            </span>
            <span>
              <strong className="text-sm font-semibold text-extra">{fmtHours(weekStats.extra)}h</strong> extra
            </span>
            <span>
              <strong className="text-sm font-semibold text-money">€ {fmtEur(weekStats.euro)}</strong> guadagno
            </span>
          </div>

          <div className="mt-4 pt-3.5 border-t border-line flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted">
            {[
              { label: 'Ordinarie', dot: 'bg-ord-mark' },
              { label: 'Extra', dot: 'bg-extra-mark' },
              { label: 'Ferie', dot: 'bg-ferie-mark' },
              { label: 'Festivo', dot: 'border border-muted' },
            ].map((l) => (
              <span key={l.label} className="inline-flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${l.dot}`} /> {l.label}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <Plane className="h-3 w-3 text-trasferta" aria-hidden="true" /> Trasferta
            </span>
          </div>
        </div>

        <div className="lg:col-span-6 min-w-0 rounded-2xl bg-surface border border-line p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold text-ink">Andamento</h2>
            <SegmentedToggle
              label="Dato da mostrare nel grafico"
              value={monthChart}
              onChange={setMonthChart}
              options={[
                { value: 'ore', label: 'Ore' },
                { value: 'guadagno', label: 'Guadagno' },
                { value: 'settimana', label: '7 giorni' },
              ]}
            />
          </div>
          {/* The key drops the selected day when the month changes */}
          {monthChart === 'ore' && (
            <MonthlyBarChart
              key={`${curYear}-${curMonth}`}
              year={curYear}
              month={curMonth}
              monthGiorni={cur.gg}
              settings={settings}
            />
          )}
          {monthChart === 'guadagno' && (
            <MonthlyEarningsChart
              key={`${curYear}-${curMonth}`}
              year={curYear}
              month={curMonth}
              monthGiorni={cur.gg}
              prevGiorni={prevGiorni}
              goal={goalValue}
              settings={settings}
            />
          )}
          {monthChart === 'settimana' && (
            <RecentDaysChart giorniByDate={giorniByDate} settings={settings} />
          )}
        </div>
      </div>

      {/* Details: closed on phones, open on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <Disclosure
          id="dettagli_mese"
          title={`Dettagli di ${MONTHS_IT[curMonth - 1].toLowerCase()}`}
          summary={
            <span className="font-num">
              {fmtHours(cur.ord)}h ordinarie · {fmtHours(cur.extra)}h extra · {cur.giorniContati} giorni
            </span>
          }
          className="lg:col-span-6 min-w-0"
        >
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-5">
            {kpis.map((k) => (
              <div key={k.label} className="min-w-0">
                <dt className="flex items-center gap-1.5 text-xs text-muted">
                  {k.dot && <span className={`h-2 w-2 rounded-full shrink-0 ${k.dot}`} />}
                  {k.label}
                </dt>
                <dd className="font-num text-lg font-bold text-ink mt-1">{k.value}</dd>
                <dd className="font-num text-[11px] text-muted mt-0.5">{k.sub}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-5 pt-5 border-t border-line">
            <h3 className="text-xs font-semibold text-muted mb-4">Distribuzione ore</h3>
            <DistributionDonutChart
              ordWork={ordWorkHours}
              extra={cur.extra}
              ferieHours={ferieHours}
              prevExtraPct={prevExtraPct}
              prevLabel={prevLabel}
            />
          </div>
        </Disclosure>

        <Disclosure
          id="piano_obiettivo"
          title="Piano per l'obiettivo"
          summary={planResult.headline}
          className="lg:col-span-6 min-w-0"
        >
          {/* Smart Planner */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <label
                  htmlFor="smart-goal-input"
                  className="block text-xs text-muted"
                >
                  Obiettivo {MONTHS_IT[curMonth - 1]}
                </label>
                <div className="flex items-baseline gap-1.5 mt-1">
                  <span className="font-num text-xl font-bold text-muted">€</span>
                  <input
                    id="smart-goal-input"
                    type="number"
                    step="10"
                    min="0"
                    max="100000"
                    value={goalDraft}
                    onChange={(e) => handleGoalChange(e.target.value)}
                    className="w-28 bg-transparent border-b-2 border-brand/40 focus:border-brand font-num text-2xl font-bold text-ink outline-none pb-0.5"
                  />
                </div>
              </div>
            </div>

            {/* Simulators */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-app border border-line p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-ink-2">Simula Trasf.</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={planTrasferta}
                    onClick={() => setPlanTrasferta(!planTrasferta)}
                    className={`relative inline-flex h-6 w-10 items-center rounded-full transition-colors cursor-pointer ${
                      planTrasferta ? 'bg-trasferta-fill' : 'bg-track'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        planTrasferta ? 'translate-x-5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
                {planTrasferta && (
                  <div className="mt-2.5 flex gap-1.5">
                    <input
                      type="number"
                      min="0"
                      value={planTrasGiorni}
                      onChange={(e) => setPlanTrasGiorni(e.target.value)}
                      placeholder="Gg"
                      className="w-14 min-h-[34px] rounded-lg bg-surface border border-line text-center text-xs font-num text-ink"
                    />
                    <select
                      value={planTrasTipo}
                      onChange={(e) =>
                        setPlanTrasTipo(e.target.value as Exclude<TariffaTrasferta, ''>)
                      }
                      className="flex-1 min-h-[34px] rounded-lg bg-surface border border-line px-2 text-xs text-ink"
                    >
                      <option value="italia">ITA (€{settings.trasferta_italia})</option>
                      <option value="europa">EU (€{settings.trasferta_europa})</option>
                      <option value="extra_ue">Extra (€{settings.trasferta_extra_ue})</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="rounded-xl bg-app border border-line p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-ink-2">Simula Sabati</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={planSabato}
                    onClick={() => setPlanSabato(!planSabato)}
                    className={`relative inline-flex h-6 w-10 items-center rounded-full transition-colors cursor-pointer ${
                      planSabato ? 'bg-brand-fill' : 'bg-track'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        planSabato ? 'translate-x-5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
                {planSabato && (
                  <div className="mt-2.5 flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      value={planSabNum}
                      onChange={(e) => setPlanSabNum(e.target.value)}
                      className="w-full min-h-[34px] rounded-lg bg-surface border border-line text-center text-xs font-num text-ink"
                    />
                    <span className="text-[11px] text-muted shrink-0">sabati</span>
                  </div>
                )}
              </div>
            </div>

            {/* Smart Advice Output */}
            <div
              className={`rounded-xl border p-3.5 text-xs leading-relaxed ${
                planResult.reached
                  ? 'bg-money/10 border-money/30'
                  : 'bg-app border-line'
              }`}
            >
              <div className="font-semibold text-ink">{planResult.headline}</div>
              <div className="mt-1 text-ink-2">{planResult.detail}</div>
              {planResult.extraTip && (
                <div className="mt-1.5 text-[11px] text-muted">{planResult.extraTip}</div>
              )}
            </div>
          </div>

          {/* Benchmark bar */}
          <div className="mt-5 pt-5 border-t border-line">
            <div className="flex items-end justify-between gap-4">
              <div>
                <div className="text-xs text-muted">Media dei 12 mesi precedenti</div>
                <div className="font-num text-xl font-bold text-ink mt-0.5">
                  € {fmtEur(bench.avgRicavi)}
                </div>
              </div>
              <div className="text-right">
                <div
                  className={`text-xs font-semibold ${
                    benchDiff >= 0 ? 'text-money' : 'text-muted'
                  }`}
                >
                  {bench.avgRicavi > 0
                    ? benchDiff >= 0
                      ? 'Sopra media'
                      : 'Sotto media'
                    : 'Dati in raccolta'}
                </div>
                {bench.avgRicavi > 0 && (
                  <div className="font-num text-xs text-ink-2 mt-0.5">
                    {signed(benchDiff, (v) => `€ ${fmtEur(v)}`)}
                    {upToDay < 31 && ` al giorno ${upToDay}`}
                  </div>
                )}
              </div>
            </div>
            <div className="mt-3 h-1.5 rounded-full bg-app overflow-hidden">
              <div
                className="h-full rounded-full bg-money-mark transition-all duration-500"
                style={{ width: `${benchBarWidth}%` }}
              />
            </div>
          </div>
        </Disclosure>
      </div>

      <Sheet
        open={goalOpen}
        onClose={() => setGoalOpen(false)}
        title={`Obiettivo di ${MONTHS_IT[curMonth - 1].toLowerCase()}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setGoalOpen(false);
          }}
        >
          <label htmlFor="goal-sheet-input" className="block text-xs font-medium text-muted mb-1.5">
            Quanto vuoi guadagnare di extra (€)
          </label>
          <input
            id="goal-sheet-input"
            type="number"
            inputMode="decimal"
            step="10"
            min="0"
            max="100000"
            value={goalDraft}
            onChange={(e) => handleGoalChange(e.target.value)}
            className="w-full h-14 rounded-xl bg-app border border-line px-4 font-num text-2xl font-bold text-ink focus:border-brand focus:outline-none"
          />
          <button
            type="submit"
            className="mt-4 w-full min-h-[48px] rounded-xl bg-brand-fill hover:bg-brand-fill-hover text-on-fill font-semibold text-sm transition-colors cursor-pointer"
          >
            Fatto
          </button>
        </form>
      </Sheet>
    </div>
  );
};
