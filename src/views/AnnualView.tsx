import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Giorno, Pagamento, UserSettings } from '../types/htracker';
import {
  calcExtra,
  ricavoExtra,
  fmtEur,
  fmtHours,
  formatItalianDate,
  getTrasfertaVal,
  isFerieConteggiata,
} from '../utils/calculations';
import { AnnualEarningsChart } from '../components/LazyCharts';
import { SegmentedToggle } from '../components/SegmentedToggle';
import { DayRow } from '../components/DayRow';

interface AnnualViewProps {
  giorni: Giorno[];
  pagamenti: Pagamento[];
  settings: UserSettings;
  annualYear: number;
  onChangeYear: (delta: number) => void;
  onOpenPayModal: () => void;
  onOpenEditPayment: (p: Pagamento) => void;
  onAskDeletePayment: (p: Pagamento) => void;
  onOpenEditDay: (g: Giorno) => void;
}

export const AnnualView: React.FC<AnnualViewProps> = ({
  giorni,
  pagamenti,
  settings,
  annualYear,
  onChangeYear,
  onOpenPayModal,
  onOpenEditPayment,
  onAskDeletePayment,
  onOpenEditDay,
}) => {
  const [chartMode, setChartMode] = useState<'mensile' | 'cumulato'>('mensile');

  const stats = useMemo(() => {
    const ggAnno = giorni.filter((g) => g.anno === annualYear);

    const ggPrec = giorni.filter((g) => g.anno === annualYear - 1);

    let totRicavi = 0;
    let hExtra = 0;
    let totTrasferta = 0;
    let totFerie = 0;

    ggAnno.forEach((g) => {
      if (g.is_ferie) {
        if (isFerieConteggiata(g)) totFerie++;
      } else {
        const c = calcExtra(g.ore_totali, g.is_sabato, false, settings, g.data);
        totRicavi += ricavoExtra(c.straordinarie, settings, g.data);
        hExtra += c.straordinarie;
        if (g.is_trasferta) totTrasferta += getTrasfertaVal(g, settings);
      }
    });

    const totGenerale = totRicavi + totTrasferta;
    const pagAnno = pagamenti
      .filter((p) => parseInt((p.data || '').slice(0, 4), 10) === annualYear)
      .sort((a, b) => b.data.localeCompare(a.data));
    const totPag = pagAnno.reduce((s, p) => s + Number(p.importo || 0), 0);
    const saldo = Math.max(0, totGenerale - totPag);
    const pct = totGenerale > 0 ? Math.min(100, Math.round((totPag / totGenerale) * 100)) : 0;

    const recentMovements = ggAnno
      .slice()
      .sort((a, b) => b.data.localeCompare(a.data))
      .slice(0, 8);

    return {
      ggAnno,
      ggPrec,
      totRicavi,
      totTrasferta,
      totGenerale,
      hExtra,
      totFerie,
      pagAnno,
      totPag,
      saldo,
      pct,
      recentMovements,
    };
  }, [giorni, pagamenti, settings, annualYear]);

  return (
    <div className="space-y-5">
      {/* Header + Year Switcher */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-ink">
            Riepilogo
          </h1>
          <p className="text-xs text-muted mt-1">
            Bilancio straordinari, trasferte e pagamenti ricevuti
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Anno precedente"
            onClick={() => onChangeYear(-1)}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-surface hover:bg-surface-2 border border-line text-ink-2 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-display text-lg font-extrabold text-ink min-w-[54px] text-center">
            {annualYear}
          </span>
          <button
            type="button"
            aria-label="Anno successivo"
            onClick={() => onChangeYear(1)}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-surface hover:bg-surface-2 border border-line text-ink-2 cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Hero + Incassato Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-7 rounded-2xl bg-surface border border-line p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-muted">
              Guadagni Totali {annualYear}
            </div>
            <div className="font-num text-3xl sm:text-4xl font-bold text-ink mt-2">
              € {fmtEur(stats.totGenerale)}
            </div>
            <div className="mt-2 text-xs text-ink-2 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                Straordinari{' '}
                <strong className="font-num text-ink">€ {fmtEur(stats.totRicavi)}</strong>
              </span>
              <span aria-hidden="true" className="text-faint">
                ·
              </span>
              <span>
                Trasferte{' '}
                <strong className="font-num text-ink">€ {fmtEur(stats.totTrasferta)}</strong>
              </span>
            </div>
          </div>

          <div className="mt-5 flex justify-between gap-3 whitespace-nowrap pt-4 border-t border-line">
            <div>
              <div className="text-[11px] text-muted">Ore Extra</div>
              <div className="font-num text-base font-bold text-extra mt-0.5">
                {fmtHours(stats.hExtra)}h
              </div>
            </div>
            <div>
              <div className="text-[11px] text-muted">Giorni</div>
              <div className="font-num text-base font-bold text-ink mt-0.5">
                {stats.ggAnno.length}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-muted">Ferie</div>
              <div className="font-num text-base font-bold text-ferie mt-0.5">
                {stats.totFerie} gg
              </div>
            </div>
            <div>
              <div className="text-[11px] text-muted">Saldo Rim.</div>
              <div className="font-num text-base font-bold text-ink mt-0.5">
                € {fmtEur(stats.saldo)}
              </div>
            </div>
          </div>
        </div>

        {/* Payments Progress & CTA */}
        <div className="lg:col-span-5 rounded-2xl bg-surface border border-line p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-muted">Percentuale incassata</span>
              <span className="font-num font-bold text-money">{stats.pct}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-app overflow-hidden">
              <div
                className="h-full rounded-full bg-money-mark transition-all duration-500"
                style={{ width: `${stats.pct}%` }}
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-app border border-line p-3">
                <div className="text-muted">Già incassato</div>
                <div className="font-num text-base font-bold text-money mt-0.5">
                  € {fmtEur(stats.totPag)}
                </div>
              </div>
              <div className="rounded-xl bg-app border border-line p-3">
                <div className="text-muted">Da incassare</div>
                <div className="font-num text-base font-bold text-ink mt-0.5">
                  € {fmtEur(stats.saldo)}
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenPayModal}
            className="mt-4 w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-brand-fill hover:bg-brand-fill-hover text-on-fill font-semibold text-sm transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Aggiungi Pagamento Ricevuto</span>
          </button>
        </div>
      </div>

      {/* Annual Chart */}
      <div className="rounded-2xl bg-surface border border-line p-5">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="text-sm font-semibold text-ink">Guadagni {annualYear}</h2>
          <SegmentedToggle
            label="Tipo di grafico annuale"
            value={chartMode}
            onChange={setChartMode}
            options={[
              { value: 'mensile', label: 'Mensile' },
              { value: 'cumulato', label: 'Cumulato' },
            ]}
          />
        </div>
        {/* The key drops the selected month when the year changes */}
        <AnnualEarningsChart
          key={annualYear}
          year={annualYear}
          mode={chartMode}
          yearGiorni={stats.ggAnno}
          prevYearGiorni={stats.ggPrec}
          settings={settings}
        />
      </div>

      {/* Bottom 2-Column Split: Payments + Recent Movements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-surface border border-line p-5">
          <h2 className="font-display text-base font-bold text-ink mb-3">
            Pagamenti ricevuti ({stats.pagAnno.length})
          </h2>
          {stats.pagAnno.length > 0 ? (
            <div className="divide-y divide-line">
              {stats.pagAnno.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="font-num text-sm font-bold text-money">
                      + € {fmtEur(p.importo)}
                    </div>
                    <div className="text-xs text-muted truncate mt-0.5">
                      {formatItalianDate(p.data)}
                      {p.note ? ` · ${p.note}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      aria-label="Modifica pagamento"
                      onClick={() => onOpenEditPayment(p)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-surface-2 hover:bg-surface-3 text-ink-2 transition-colors cursor-pointer"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Elimina pagamento"
                      onClick={() => onAskDeletePayment(p)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-danger/10 hover:bg-danger/20 text-danger transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-muted">
              Nessun pagamento registrato nel {annualYear}.
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-surface border border-line p-5">
          <h2 className="font-display text-base font-bold text-ink mb-3">
            Ultimi movimenti {annualYear}
          </h2>
          {stats.recentMovements.length > 0 ? (
            <div>
              {stats.recentMovements.map((g) => (
                <DayRow key={g.id} giorno={g} settings={settings} onClick={onOpenEditDay} />
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-muted">
              Nessuna giornata registrata nel {annualYear}.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
