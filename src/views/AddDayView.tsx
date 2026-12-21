import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { HoursInput } from '../components/HoursInput';
import type { Giorno, GiornoInput, TariffaTrasferta, UserSettings } from '../types/htracker';
import {
  calcExtra,
  getTrasfertaVal,
  computeMonth,
  fmtEur,
  fmtHours,
  formatItalianDate,
  getTodayISO,
  isFestivo,
  MONTHS_IT,
  pad,
  ricavoExtra,
  toLocalISO,
} from '../utils/calculations';

interface AddDayViewProps {
  giorni: Giorno[];
  giorniByDate: Map<string, Giorno>;
  settings: UserSettings;
  initialDate: string;
  onSaveDay: (input: GiornoInput) => Promise<void>;
  onSaveBatch: (inputs: GiornoInput[]) => Promise<void>;
  onAskDeleteDay: (dateIso: string) => void;
  onAskConfirm: (
    title: string,
    message: string,
    confirmLabel: string,
    danger: boolean,
    onConfirm: () => void
  ) => void;
  onToast: (msg: string, isErr?: boolean) => void;
}

export const AddDayView: React.FC<AddDayViewProps> = ({
  giorni,
  giorniByDate,
  settings,
  initialDate,
  onSaveDay,
  onSaveBatch,
  onAskDeleteDay,
  onAskConfirm,
  onToast,
}) => {
  const todayIso = getTodayISO();
  const [selectedDate, setSelectedDate] = useState(initialDate || todayIso);
  const [calYear, setCalYear] = useState(() => parseInt((initialDate || todayIso).slice(0, 4), 10));
  const [calMonth, setCalMonth] = useState(() => parseInt((initialDate || todayIso).slice(5, 7), 10));

  // Single-day form state
  const [isFerie, setIsFerie] = useState(false);
  const [ore, setOre] = useState('');
  const [isTrasferta, setIsTrasferta] = useState(false);
  const [tariffa, setTariffa] = useState<Exclude<TariffaTrasferta, ''>>('italia');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  // Multi-select range state
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [rangeStart, setRangeStart] = useState<string | null>(null);
  const [rangeEnd, setRangeEnd] = useState<string | null>(null);
  const [showRangeHoursPicker, setShowRangeHoursPicker] = useState(false);
  const [rangeCustomHours, setRangeCustomHours] = useState(String(settings.ore_ordinarie || 8));

  // Rapid fill state
  const [rapidExpanded, setRapidExpanded] = useState(false);
  const [rapidOreTot, setRapidOreTot] = useState('');
  const [rapidInclSab, setRapidInclSab] = useState(false);
  const [rapidNumSab, setRapidNumSab] = useState('0');
  const [rapidOreSab, setRapidOreSab] = useState('4');

  // Sync external initialDate jumps (e.g. from Dashboard week strip)
  useEffect(() => {
    if (!initialDate) return;
    setSelectedDate(initialDate);
    setCalYear(parseInt(initialDate.slice(0, 4), 10));
    setCalMonth(parseInt(initialDate.slice(5, 7), 10));
  }, [initialDate]);

  const existingDay = giorniByDate.get(selectedDate);

  // Load selected date into form whenever date or stored record changes
  useEffect(() => {
    if (existingDay) {
      setIsFerie(existingDay.is_ferie);
      setOre(String(existingDay.ore_totali));
      setIsTrasferta(existingDay.is_trasferta);
      setTariffa((existingDay.tariffa_trasferta || 'italia') as Exclude<TariffaTrasferta, ''>);
      setNote(existingDay.note || '');
    } else {
      const isFuture = selectedDate > todayIso;
      setIsFerie(isFuture);
      setOre(isFuture ? String(settings.ore_ordinarie || 8) : '');
      setIsTrasferta(false);
      setTariffa('italia');
      setNote('');
    }
  }, [selectedDate, existingDay, todayIso, settings.ore_ordinarie]);

  const changeCalMonth = (delta: number) => {
    let m = calMonth + delta;
    let y = calYear;
    if (m > 12) {
      m = 1;
      y++;
    }
    if (m < 1) {
      m = 12;
      y--;
    }
    setCalMonth(m);
    setCalYear(y);
  };

  const monthSummary = useMemo(
    () => computeMonth(giorni, calYear, calMonth, settings),
    [giorni, calYear, calMonth, settings]
  );

  const calendarCells = useMemo(() => {
    const firstDay = new Date(calYear, calMonth - 1, 1, 12, 0, 0);
    const daysInMonth = new Date(calYear, calMonth, 0).getDate();
    const startDow = firstDay.getDay();
    const offset = startDow === 0 ? 6 : startDow - 1;
    const cells: Array<{ empty?: boolean; day?: number; iso?: string }> = [];
    for (let i = 0; i < offset; i++) cells.push({ empty: true });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, iso: `${calYear}-${pad(calMonth)}-${pad(d)}` });
    }
    return cells;
  }, [calYear, calMonth]);

  // Range summary helper
  const getRangeSummary = (startIso: string, endIso: string, excludeFuture: boolean) => {
    const curr = new Date(`${startIso}T12:00:00`);
    const end = new Date(`${endIso}T12:00:00`);
    let valid = 0;
    let excluded = 0;
    let future = 0;
    while (curr <= end) {
      const iso = toLocalISO(curr);
      if (curr.getDay() === 0 || isFestivo(iso)) {
        excluded++;
      } else if (excludeFuture && iso > todayIso) {
        future++;
      } else {
        valid++;
      }
      curr.setDate(curr.getDate() + 1);
    }
    return { valid, excluded, future };
  };

  const rangeSummary = useMemo(() => {
    if (!rangeStart || !rangeEnd) return null;
    return getRangeSummary(rangeStart, rangeEnd, false);
  }, [rangeStart, rangeEnd, todayIso]);

  const handleCalendarTap = (iso: string) => {
    if (multiSelectMode) {
      if (rangeStart === iso && !rangeEnd) {
        setRangeStart(null);
        setRangeEnd(null);
        setShowRangeHoursPicker(false);
        return;
      }
      if (!rangeStart || (rangeStart && rangeEnd)) {
        setRangeStart(iso);
        setRangeEnd(null);
        setShowRangeHoursPicker(false);
      } else {
        if (iso < rangeStart) {
          setRangeEnd(rangeStart);
          setRangeStart(iso);
        } else {
          setRangeEnd(iso);
        }
        setShowRangeHoursPicker(false);
      }
      return;
    }

    setRangeStart(null);
    setRangeEnd(null);
    setSelectedDate(iso);
  };

  const applyRangeAction = (type: 'ferie' | 'lavoro', oreCustom?: number) => {
    if (!rangeStart || !rangeEnd) return;
    const sum = getRangeSummary(rangeStart, rangeEnd, type === 'lavoro');
    if (sum.valid === 0) {
      onToast('Nessun giorno valido in questo intervallo', true);
      return;
    }

    const label =
      type === 'ferie' ? 'Ferie' : `Lavoro (${oreCustom ?? settings.ore_ordinarie}h/giorno)`;
    let msg = `${sum.valid} ${sum.valid === 1 ? 'giorno verrà segnato' : 'giorni verranno segnati'} come "${label}".`;
    if (sum.excluded > 0) msg += ` ${sum.excluded} domeniche/festivi esclusi automaticamente.`;
    if (type === 'lavoro' && sum.future > 0) msg += ` ${sum.future} giorni futuri ignorati.`;

    onAskConfirm('Conferma Intervallo', msg, 'Applica', false, async () => {
      const batch: GiornoInput[] = [];
      const curr = new Date(`${rangeStart}T12:00:00`);
      const end = new Date(`${rangeEnd}T12:00:00`);
      while (curr <= end) {
        const iso = toLocalISO(curr);
        if (curr.getDay() !== 0 && !isFestivo(iso)) {
          if (type === 'ferie') {
            batch.push({
              data: iso,
              ore_totali: settings.ore_ordinarie || 8,
              is_ferie: true,
              is_trasferta: false,
              tariffa_trasferta: '',
              note: 'Ferie',
            });
          } else if (iso <= todayIso) {
            batch.push({
              data: iso,
              ore_totali: oreCustom ?? (settings.ore_ordinarie || 8),
              is_ferie: false,
              is_trasferta: false,
              tariffa_trasferta: '',
              note: 'Lavoro ordinario',
            });
          }
        }
        curr.setDate(curr.getDate() + 1);
      }
      if (batch.length === 0) return;
      await onSaveBatch(batch);
      setRangeStart(null);
      setRangeEnd(null);
      setShowRangeHoursPicker(false);
    });
  };

  // Single day save
  const handleSaveSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDate) {
      onToast('Seleziona una data', true);
      return;
    }
    if (!isFerie && selectedDate > todayIso) {
      onToast('Non puoi registrare ore lavorative nel futuro (usa Ferie per pianificare)', true);
      return;
    }
    const oreNum = isFerie ? settings.ore_ordinarie || 8 : parseFloat(ore);
    if (!isFerie && (Number.isNaN(oreNum) || oreNum < 0 || oreNum > 24)) {
      onToast('Inserisci un numero di ore valido (0–24)', true);
      return;
    }

    setSaving(true);
    try {
      await onSaveDay({
        data: selectedDate,
        ore_totali: oreNum,
        is_ferie: isFerie,
        is_trasferta: isFerie ? false : isTrasferta,
        tariffa_trasferta: isFerie || !isTrasferta ? '' : tariffa,
        note,
      });
    } finally {
      setSaving(false);
    }
  };

  // Live preview for single day
  const singlePreview = useMemo(() => {
    const oreNum = isFerie ? settings.ore_ordinarie || 8 : parseFloat(ore);
    if (!selectedDate || Number.isNaN(oreNum)) return null;
    const isSab = new Date(`${selectedDate}T12:00:00`).getDay() === 6;
    const c = calcExtra(oreNum, isSab, isFerie, settings, selectedDate);
    const extraPay = ricavoExtra(c.straordinarie, settings, selectedDate);
    const trasfPay =
      !isFerie && isTrasferta
        ? getTrasfertaVal(
            { is_trasferta: true, is_ferie: false, tariffa_trasferta: tariffa, data: selectedDate },
            settings
          )
        : 0;
    return {
      ord: c.ordinarie,
      extra: c.straordinarie,
      trasfPay,
      totalPay: extraPay + trasfPay,
    };
  }, [selectedDate, ore, isFerie, isTrasferta, tariffa, settings]);

  // Rapid fill preview computation
  const rapidPlan = useMemo(() => {
    const oreStraordRichieste = parseFloat(rapidOreTot) || 0;
    if (oreStraordRichieste <= 0) return null;

    const numSabRichiesti = Math.max(0, parseInt(rapidNumSab, 10) || 0);
    const oreTotaliSabato = Math.round((parseFloat(rapidOreSab) || 0) * 2) / 2;
    const baseFeriale = Number(settings.ore_ordinarie || 8);
    const baseSabato = Number(settings.ore_ordinarie_sabato || 0);

    const now = new Date();
    const curMStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const selMStart = new Date(calYear, calMonth - 1, 1).getTime();

    if (selMStart > curMStart) {
      return { error: 'Mese futuro non compilabile con il completamento rapido.' };
    }

    const limitDay =
      selMStart === curMStart ? now.getDate() : new Date(calYear, calMonth, 0).getDate();

    const ferialiNormali: Array<{ iso: string; currentOre: number; rec?: Giorno }> = [];
    const ferialiGiaExtra: Array<{ iso: string; currentOre: number; rec: Giorno }> = [];
    const sabatiDisponibili: Array<{ iso: string }> = [];

    for (let d = 1; d <= limitDay; d++) {
      const iso = `${calYear}-${pad(calMonth)}-${pad(d)}`;
      const dow = new Date(`${iso}T12:00:00`).getDay();
      if (dow === 0 || isFestivo(iso)) continue;
      const rec = giorniByDate.get(iso);
      if (rec?.is_ferie) continue; // Never overwrite Ferie with rapid fill

      if (dow === 6) {
        if (!rec) sabatiDisponibili.push({ iso });
      } else {
        if (!rec) {
          ferialiNormali.push({ iso, currentOre: baseFeriale });
        } else if (rec.ore_totali <= baseFeriale) {
          ferialiNormali.push({ iso, currentOre: rec.ore_totali, rec });
        } else {
          ferialiGiaExtra.push({ iso, currentOre: rec.ore_totali, rec });
        }
      }
    }

    const sabatiTarget = rapidInclSab ? sabatiDisponibili.slice(0, numSabRichiesti) : [];
    const extraDaiSabati = sabatiTarget.length * Math.max(0, oreTotaliSabato - baseSabato);
    const extraPerFeriali = oreStraordRichieste - extraDaiSabati;

    if (extraPerFeriali < 0) {
      return { error: 'Le ore assegnate ai sabati superano il totale straordinari richiesto.' };
    }

    const targetFeriali = ferialiNormali.length > 0 ? ferialiNormali : ferialiGiaExtra;
    const isOverwriting = ferialiNormali.length === 0 && ferialiGiaExtra.length > 0;

    if (targetFeriali.length === 0 && sabatiTarget.length === 0) {
      return { error: 'Nessun giorno feriale disponibile in questo mese.' };
    }

    const totalUnits = Math.floor(extraPerFeriali / 0.5);
    const unitsPerDay =
      targetFeriali.length > 0 ? Math.floor(totalUnits / targetFeriali.length) : 0;
    const remainderUnits = targetFeriali.length > 0 ? totalUnits % targetFeriali.length : 0;

    const batch: GiornoInput[] = [];
    sabatiTarget.forEach((s) => {
      batch.push({
        data: s.iso,
        ore_totali: oreTotaliSabato,
        is_ferie: false,
        is_trasferta: false,
        tariffa_trasferta: '',
        note: 'Rapido: Sabato',
      });
    });

    targetFeriali.forEach((f, idx) => {
      const extraAdd = (idx < remainderUnits ? unitsPerDay + 1 : unitsPerDay) * 0.5;
      batch.push({
        data: f.iso,
        ore_totali: Math.min(24, Math.round((f.currentOre + extraAdd) * 10) / 10),
        is_ferie: false,
        is_trasferta: f.rec?.is_trasferta ?? false,
        tariffa_trasferta: f.rec?.tariffa_trasferta ?? '',
        note: f.rec?.note || (isOverwriting ? 'Rapido: Somma' : 'Rapido: Feriale'),
      });
    });

    const h1 = unitsPerDay * 0.5;
    const h2 = (unitsPerDay + 1) * 0.5;
    const countH2 = remainderUnits;
    const countH1 = targetFeriali.length - remainderUnits;
    const totExtraEffettivi = countH1 * h1 + countH2 * h2 + extraDaiSabati;

    return {
      batch,
      isOverwriting,
      hasExistingExtraSkipped: !isOverwriting && ferialiGiaExtra.length > 0,
      h1,
      h2,
      countH1,
      countH2,
      sabatiCount: sabatiTarget.length,
      oreTotaliSabato,
      totExtraEffettivi,
      totGiorni: batch.length,
    };
  }, [
    rapidOreTot,
    rapidInclSab,
    rapidNumSab,
    rapidOreSab,
    settings,
    calYear,
    calMonth,
    giorniByDate,
  ]);

  const executeRapidFill = () => {
    if (!rapidPlan || 'error' in rapidPlan || !rapidPlan.batch.length) {
      onToast('Nessun dato valido da distribuire', true);
      return;
    }
    const title = rapidPlan.isOverwriting ? 'Somma su giorni esistenti' : 'Conferma Inserimento Rapido';
    const msg = rapidPlan.isOverwriting
      ? `Tutti i giorni feriali di ${MONTHS_IT[calMonth - 1]} hanno già straordinari. Sommare ${fmtHours(rapidPlan.totExtraEffettivi)}h su ${rapidPlan.totGiorni} giorni?`
      : `Verranno creati o aggiornati ${rapidPlan.totGiorni} giorni con +${fmtHours(rapidPlan.totExtraEffettivi)}h straordinarie.`;

    onAskConfirm(title, msg, 'Conferma', false, async () => {
      await onSaveBatch(rapidPlan.batch);
      setRapidOreTot('');
      setRapidExpanded(false);
    });
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-white">
          Aggiungi <span className="text-blue-500">Giorno</span>
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Tocca una data sul calendario per registrare o modificare ore, ferie e trasferte
        </p>
      </div>

      {/* Desktop 2-column layout: Calendar Left, Form + Rapid Fill Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: Calendar + Month Summary + Range Banner */}
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl bg-surface border border-line p-5">
            {/* Multi-select mode switch */}
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-line">
              <span className="flex items-center gap-2 text-xs font-semibold text-blue-400">
                <Layers className="h-4 w-4" />
                Selezione Multipla (Intervallo)
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={multiSelectMode}
                onClick={() => {
                  const next = !multiSelectMode;
                  setMultiSelectMode(next);
                  if (!next) {
                    setRangeStart(null);
                    setRangeEnd(null);
                    setShowRangeHoursPicker(false);
                  } else {
                    onToast('Tocca due date sul calendario per selezionare un intervallo');
                  }
                }}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                  multiSelectMode ? 'bg-cyan-500' : 'bg-surface-2 border border-line'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    multiSelectMode ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Month Navigator */}
            <div className="flex items-center justify-between mb-4">
              <button
                type="button"
                aria-label="Mese precedente"
                onClick={() => changeCalMonth(-1)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-slate-200 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-2">
                <span className="font-display text-base font-bold text-blue-300">
                  {MONTHS_IT[calMonth - 1]} {calYear}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCalYear(now.getFullYear());
                    setCalMonth(now.getMonth() + 1);
                    setSelectedDate(todayIso);
                  }}
                  className="px-2 py-1 rounded-lg bg-surface-2 hover:bg-surface-3 text-[11px] font-medium text-slate-300 cursor-pointer"
                >
                  Oggi
                </button>
              </div>

              <button
                type="button"
                aria-label="Mese successivo"
                onClick={() => changeCalMonth(1)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-slate-200 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Weekday header */}
            <div className="grid grid-cols-7 gap-1.5 mb-2 text-center text-[11px] font-semibold text-slate-500">
              {['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            {/* Day grid */}
            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell, idx) => {
                if (cell.empty || !cell.iso) {
                  return <div key={`empty-${idx}`} className="aspect-square" />;
                }

                const iso = cell.iso;
                const isFuture = iso > todayIso;
                const isHol = isFestivo(iso);
                const rec = giorniByDate.get(iso);

                const inRange = Boolean(
                  rangeStart && rangeEnd && iso >= rangeStart && iso <= rangeEnd
                );
                const isRangeEdge = iso === rangeStart || iso === rangeEnd;
                const isSelected = !rangeStart && iso === selectedDate;

                let dotColor = 'bg-transparent';
                if (rec) {
                  if (rec.is_ferie) dotColor = 'bg-cyan-400';
                  else {
                    const c = calcExtra(rec.ore_totali, rec.is_sabato, false, settings, rec.data);
                    dotColor = c.straordinarie > 0 ? 'bg-amber-400' : 'bg-blue-500';
                  }
                } else if (isHol) {
                  dotColor = 'bg-purple-500';
                }

                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => handleCalendarTap(iso)}
                    className={`aspect-square min-h-[42px] flex flex-col items-center justify-center gap-1 rounded-xl border text-xs transition-all cursor-pointer ${
                      isRangeEdge
                        ? 'bg-cyan-500 border-cyan-400 text-slate-950 font-extrabold'
                        : inRange
                          ? 'bg-cyan-500/20 border-cyan-500/60 text-white'
                          : isSelected
                            ? 'bg-blue-600/25 border-blue-500 text-white shadow-sm shadow-blue-500/20'
                            : 'bg-app/70 border-line text-slate-200 hover:border-blue-500/50'
                    } ${isFuture && !isRangeEdge && !inRange ? 'opacity-50' : ''}`}
                  >
                    <span className="font-num font-bold leading-none">{cell.day}</span>
                    <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
                  </button>
                );
              })}
            </div>

            {/* Range Selection Action Banner */}
            {multiSelectMode && rangeStart && (
              <div className="mt-4 rounded-xl bg-cyan-500/10 border border-cyan-500/40 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-cyan-300">
                      {rangeEnd
                        ? `Intervallo: ${formatItalianDate(rangeStart)} → ${formatItalianDate(rangeEnd)}`
                        : `Data iniziale: ${formatItalianDate(rangeStart)}`}
                    </div>
                    <div className="text-[11px] text-slate-300 mt-0.5">
                      {rangeSummary
                        ? `${rangeSummary.valid} giorni selezionabili${rangeSummary.excluded > 0 ? ` · ${rangeSummary.excluded} domeniche/festivi esclusi` : ''}`
                        : "Tocca una seconda data per chiudere l'intervallo."}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Annulla intervallo"
                    onClick={() => {
                      setRangeStart(null);
                      setRangeEnd(null);
                      setShowRangeHoursPicker(false);
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {rangeEnd && !showRangeHoursPicker && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => applyRangeAction('ferie')}
                      className="flex-1 min-h-[40px] rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Segna Ferie
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRangeCustomHours(String(settings.ore_ordinarie || 8));
                        setShowRangeHoursPicker(true);
                      }}
                      className="flex-1 min-h-[40px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Segna Lavoro
                    </button>
                  </div>
                )}

                {rangeEnd && showRangeHoursPicker && (
                  <div className="space-y-2.5 pt-2 border-t border-cyan-500/20">
                    <div className="text-[11px] text-slate-300 font-medium">
                      Ore per ciascun giorno selezionato:
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {[8, 8.5, 9, 9.5, 10].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setRangeCustomHours(String(v))}
                          className={`min-h-[36px] rounded-lg text-xs font-num font-bold border cursor-pointer ${
                            parseFloat(rangeCustomHours) === v
                              ? 'bg-blue-600 border-blue-500 text-white'
                              : 'bg-app border-line text-slate-300'
                          }`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="24"
                        value={rangeCustomHours}
                        onChange={(e) => setRangeCustomHours(e.target.value)}
                        className="flex-1 min-h-[40px] rounded-xl bg-app border border-line px-3 text-sm font-num text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const v = parseFloat(rangeCustomHours);
                          if (Number.isNaN(v) || v < 0 || v > 24) {
                            onToast('Inserisci ore valide (0–24)', true);
                            return;
                          }
                          applyRangeAction('lavoro', v);
                        }}
                        className="px-4 min-h-[40px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        Applica
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Month Summary Strip */}
          <div className="rounded-2xl bg-surface border border-line p-4">
            <div className="text-xs text-slate-400 mb-3">
              Riepilogo <strong className="text-blue-400">{MONTHS_IT[calMonth - 1]} {calYear}</strong>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center">
              <div>
                <div className="text-[11px] text-slate-400">Giorni</div>
                <div className="font-num text-lg font-bold text-white mt-0.5">
                  {monthSummary.gg.length}
                </div>
              </div>
              <div className="border-l border-line">
                <div className="text-[11px] text-slate-400">Ordinarie</div>
                <div className="font-num text-lg font-bold text-blue-400 mt-0.5">
                  {fmtHours(monthSummary.ord)}h
                </div>
              </div>
              <div className="border-l border-line">
                <div className="text-[11px] text-slate-400">Extra</div>
                <div className="font-num text-lg font-bold text-amber-400 mt-0.5">
                  {fmtHours(monthSummary.extra)}h
                </div>
              </div>
              <div className="border-l border-line">
                <div className="text-[11px] text-slate-400">Ferie</div>
                <div className="font-num text-lg font-bold text-cyan-400 mt-0.5">
                  {monthSummary.ferie}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: Single-day Form + Rapid Fill */}
        <div className="lg:col-span-6 space-y-4">
          <form
            onSubmit={handleSaveSingle}
            className={`rounded-2xl border p-5 space-y-4 transition-colors ${
              existingDay
                ? 'bg-emerald-950/20 border-emerald-500/40'
                : 'bg-surface border-line'
            }`}
          >
            {existingDay && (
              <div className="flex items-center gap-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                  <Check className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-emerald-400">Giorno già registrato</div>
                  <div className="text-[11px] text-slate-300">
                    Salvando aggiornerai il record esistente senza creare duplicati.
                  </div>
                </div>
              </div>
            )}

            <div>
              <label htmlFor="add-date-input" className="block text-xs font-medium text-slate-400 mb-1.5">
                Data
              </label>
              <input
                id="add-date-input"
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedDate(val);
                  if (val.length === 10) {
                    setCalYear(parseInt(val.slice(0, 4), 10));
                    setCalMonth(parseInt(val.slice(5, 7), 10));
                  }
                }}
                className="w-full min-h-[46px] rounded-xl bg-app border border-line px-3.5 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="divide-y divide-line">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-sm font-medium text-slate-200">Giorno di Ferie</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isFerie}
                  onClick={() => {
                    const next = !isFerie;
                    setIsFerie(next);
                    if (next) {
                      setIsTrasferta(false);
                      setOre(String(settings.ore_ordinarie || 8));
                    }
                  }}
                  className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors cursor-pointer ${
                    isFerie ? 'bg-cyan-500' : 'bg-surface-2 border border-line'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                      isFerie ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {!isFerie && (
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-sm font-medium text-slate-200">Trasferta</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isTrasferta}
                    onClick={() => setIsTrasferta(!isTrasferta)}
                    className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors cursor-pointer ${
                      isTrasferta ? 'bg-blue-600' : 'bg-surface-2 border border-line'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                        isTrasferta ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              )}
            </div>

            {!isFerie && (
              <>
                <HoursInput id="add-hours-input" value={ore} onChange={setOre} />

                {isTrasferta && (
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1.5">
                      Destinazione Trasferta
                    </label>
                    <select
                      value={tariffa}
                      onChange={(e) =>
                        setTariffa(e.target.value as Exclude<TariffaTrasferta, ''>)
                      }
                      className="w-full min-h-[46px] rounded-xl bg-app border border-line px-3.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                    >
                      <option value="italia">Italia (€{settings.trasferta_italia})</option>
                      <option value="europa">Europa (€{settings.trasferta_europa})</option>
                      <option value="extra_ue">Extra UE (€{settings.trasferta_extra_ue})</option>
                    </select>
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Note (opzionale)
              </label>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Es. cantiere, lavoro da remoto…"
                className="w-full rounded-xl bg-app border border-line p-3.5 text-sm text-white focus:border-blue-500 focus:outline-none resize-none"
              />
            </div>

            {singlePreview && (
              <div className="rounded-xl bg-app border border-line p-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Ore ordinarie</span>
                  <span className="font-num font-bold text-blue-400">
                    {fmtHours(singlePreview.ord)}h
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Ore straordinarie</span>
                  <span className="font-num font-bold text-amber-400">
                    {fmtHours(singlePreview.extra)}h
                  </span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-line">
                  <span className="text-slate-300 font-medium">Ricavo stimato</span>
                  <span className="font-num font-bold text-emerald-400">
                    € {fmtEur(singlePreview.totalPay)}
                    {singlePreview.trasfPay > 0
                      ? ` (incl. € ${fmtEur(singlePreview.trasfPay)} trasf.)`
                      : ''}
                  </span>
                </div>
              </div>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="submit"
                disabled={saving}
                className={`flex-1 min-h-[46px] rounded-xl font-semibold text-sm text-white transition-colors cursor-pointer disabled:opacity-60 ${
                  existingDay
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-blue-600 hover:bg-blue-500'
                }`}
              >
                {saving
                  ? 'Salvataggio…'
                  : existingDay
                    ? 'Applica Modifiche'
                    : 'Salva Giorno'}
              </button>

              {existingDay && (
                <button
                  type="button"
                  onClick={() => onAskDeleteDay(selectedDate)}
                  aria-label="Elimina giorno"
                  className="min-h-[46px] px-4 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-400 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              )}
            </div>
          </form>

          {/* Expandable Rapid Fill Card */}
          <div
            className={`rounded-2xl border transition-colors ${
              rapidExpanded
                ? 'bg-blue-950/20 border-blue-500/50'
                : 'bg-surface border-line'
            }`}
          >
            <button
              type="button"
              onClick={() => setRapidExpanded(!rapidExpanded)}
              className="w-full min-h-[56px] px-5 py-4 flex items-center justify-between text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Zap className="h-4.5 w-4.5 text-amber-400 shrink-0" />
                <span className="font-display text-sm font-bold text-white">
                  Completamento ore veloce
                </span>
              </div>
              <ChevronDown
                className={`h-4 w-4 text-slate-400 transition-transform ${
                  rapidExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>

            {rapidExpanded && (
              <div className="px-5 pb-5 space-y-4 border-t border-line pt-4">
                <div className="flex items-center justify-between rounded-xl bg-blue-500/10 border border-blue-500/25 px-3 py-2">
                  <button
                    type="button"
                    onClick={() => changeCalMonth(-1)}
                    className="p-1.5 text-blue-400 hover:text-white cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="text-xs font-bold text-blue-300">
                    Mese target: {MONTHS_IT[calMonth - 1]} {calYear}
                  </span>
                  <button
                    type="button"
                    onClick={() => changeCalMonth(1)}
                    className="p-1.5 text-blue-400 hover:text-white cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">
                  Distribuisce automaticamente le ore straordinarie sui giorni feriali del mese
                  (escluse domeniche, festivi e ferie), dando priorità ai giorni senza straordinari.
                </p>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">
                    Ore straordinarie totali da distribuire
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    placeholder="es. 25"
                    value={rapidOreTot}
                    onChange={(e) => setRapidOreTot(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-app border border-line px-3.5 text-sm font-num text-white"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rapidInclSab}
                    onChange={(e) => setRapidInclSab(e.target.checked)}
                    className="h-4 w-4 accent-blue-500 rounded"
                  />
                  <span>Includi anche i Sabati</span>
                </label>

                {rapidInclSab && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">N° Sabati</label>
                      <input
                        type="number"
                        min="0"
                        value={rapidNumSab}
                        onChange={(e) => setRapidNumSab(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl bg-app border border-line px-3 text-sm font-num text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Ore per Sabato</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="24"
                        value={rapidOreSab}
                        onChange={(e) => setRapidOreSab(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl bg-app border border-line px-3 text-sm font-num text-white"
                      />
                    </div>
                  </div>
                )}

                {rapidPlan && 'error' in rapidPlan && (
                  <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300">
                    {rapidPlan.error}
                  </div>
                )}

                {rapidPlan && !('error' in rapidPlan) && (
                  <div className="rounded-xl bg-app border border-line p-4 space-y-2.5 text-xs">
                    <div className="font-semibold text-blue-400">Piano di distribuzione</div>
                    {rapidPlan.isOverwriting && (
                      <div className="rounded-lg bg-amber-500/10 border border-amber-500/25 p-2.5 text-[11px] text-amber-300">
                        Nessun giorno base libero: le ore verranno sommate ai record esistenti.
                      </div>
                    )}
                    {rapidPlan.hasExistingExtraSkipped && (
                      <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 p-2.5 text-[11px] text-emerald-300">
                        Priorità applicata ai giorni senza straordinari.
                      </div>
                    )}
                    <div className="space-y-1 text-slate-300">
                      {rapidPlan.countH2 > 0 && (
                        <div>
                          • <strong className="text-white">{rapidPlan.countH2}</strong> giorni: +
                          <span className="font-num text-white">{fmtHours(rapidPlan.h2)}h</span> extra
                        </div>
                      )}
                      {rapidPlan.countH1 > 0 && (
                        <div>
                          • <strong className="text-white">{rapidPlan.countH1}</strong> giorni: +
                          <span className="font-num text-white">{fmtHours(rapidPlan.h1)}h</span> extra
                        </div>
                      )}
                      {rapidPlan.sabatiCount > 0 && (
                        <div>
                          • <strong className="text-white">{rapidPlan.sabatiCount}</strong> sabati da{' '}
                          <span className="font-num text-white">
                            {fmtHours(rapidPlan.oreTotaliSabato)}h
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="pt-2 border-t border-line flex justify-between font-num">
                      <span className="text-blue-400 font-bold">
                        +{fmtHours(rapidPlan.totExtraEffettivi)}h extra
                      </span>
                      <span className="text-white font-bold">{rapidPlan.totGiorni} giorni</span>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={executeRapidFill}
                  disabled={!rapidPlan || 'error' in rapidPlan}
                  className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm transition-colors cursor-pointer disabled:opacity-40"
                >
                  Genera e Salva nel Cloud
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
