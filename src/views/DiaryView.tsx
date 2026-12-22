import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCcw, Search } from 'lucide-react';
import type { Giorno, UserSettings } from '../types/htracker';
import {
  calcExtra,
  fmtEur,
  fmtHours,
  getTrasfertaVal,
  MONTHS_SHORT_IT,
  ricavoExtra,
} from '../utils/calculations';
import { DayRow } from '../components/DayRow';

type DiaryTypeFilter = 'all' | 'ferie' | 'ordinario' | 'extra' | 'trasferta';

interface DiaryViewProps {
  giorni: Giorno[];
  settings: UserSettings;
  onOpenEdit: (g: Giorno) => void;
}

const ITEMS_PER_PAGE = 25;

export const DiaryView: React.FC<DiaryViewProps> = ({ giorni, settings, onOpenEdit }) => {
  const [typeFilter, setTypeFilter] = useState<DiaryTypeFilter>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const availableMonths = useMemo(() => {
    const map = new Map<string, { y: number; m: number }>();
    giorni.forEach((g) => {
      const k = `${g.anno}-${g.mese < 10 ? '0' : ''}${g.mese}`;
      map.set(k, { y: g.anno, m: g.mese });
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([key, val]) => ({ key, ...val }));
  }, [giorni]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return giorni
      .filter((g) => {
        if (typeFilter === 'ferie' && !g.is_ferie) return false;
        if (typeFilter === 'ordinario') {
          if (g.is_ferie) return false;
          if (calcExtra(g.ore_totali, g.is_sabato, false, settings, g.data).straordinarie > 0) return false;
        }
        if (typeFilter === 'extra') {
          if (g.is_ferie) return false;
          if (calcExtra(g.ore_totali, g.is_sabato, false, settings, g.data).straordinarie <= 0) return false;
        }
        if (typeFilter === 'trasferta' && (!g.is_trasferta || g.is_ferie)) return false;

        if (monthFilter !== 'all') {
          const [fy, fm] = monthFilter.split('-').map(Number);
          if (g.anno !== fy || g.mese !== fm) return false;
        }

        if (q) {
          const matchNote = (g.note || '').toLowerCase().includes(q);
          const matchDate = g.data.includes(q);
          if (!matchNote && !matchDate) return false;
        }
        return true;
      })
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [giorni, typeFilter, monthFilter, search, settings]);

  const filteredSummary = useMemo(() => {
    let totalHours = 0;
    let totalExtra = 0;
    let totalEur = 0;
    for (const g of filteredList) {
      const c = calcExtra(g.ore_totali, g.is_sabato, g.is_ferie, settings, g.data);
      totalHours += g.is_ferie ? c.ordinarie : g.ore_totali;
      totalExtra += c.straordinarie;
      totalEur += ricavoExtra(c.straordinarie, settings, g.data) + getTrasfertaVal(g, settings);
    }
    return { totalHours, totalExtra, totalEur };
  }, [filteredList, settings]);

  const activeFiltersCount =
    (typeFilter !== 'all' ? 1 : 0) +
    (monthFilter !== 'all' ? 1 : 0) +
    (search.trim().length > 0 ? 1 : 0);

  const totalPages = Math.max(1, Math.ceil(filteredList.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredList.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  );

  const resetFilters = () => {
    setTypeFilter('all');
    setMonthFilter('all');
    setSearch('');
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-ink">
            Diario presenze
          </h1>
          <p className="text-xs text-muted mt-1">
            Cerca, filtra e modifica qualsiasi giornata registrata
          </p>
        </div>

        {activeFiltersCount > 0 && (
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-brand/15 hover:bg-brand/25 border border-brand/30 text-brand text-xs font-semibold px-3 py-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset ({activeFiltersCount})</span>
          </button>
        )}
      </div>

      {/* Filter Controls */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {(
            [
              { id: 'all', label: 'Tutti' },
              { id: 'ferie', label: 'Ferie' },
              { id: 'ordinario', label: 'Ordinari' },
              { id: 'extra', label: 'Extra' },
              { id: 'trasferta', label: 'Trasferte' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setTypeFilter(f.id);
                setPage(1);
              }}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                typeFilter === f.id
                  ? 'bg-brand-fill border-brand text-on-fill'
                  : 'bg-surface border-line text-ink-2 hover:text-ink'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => {
              setMonthFilter('all');
              setPage(1);
            }}
            className={`min-h-[34px] px-3 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
              monthFilter === 'all'
                ? 'bg-surface-2 border-brand/50 text-brand'
                : 'bg-surface border-line text-muted hover:text-ink-2'
            }`}
          >
            Tutti i Mesi
          </button>
          {availableMonths.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => {
                setMonthFilter(m.key);
                setPage(1);
              }}
              className={`min-h-[34px] px-3 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                monthFilter === m.key
                  ? 'bg-surface-2 border-brand/50 text-brand'
                  : 'bg-surface border-line text-muted hover:text-ink-2'
              }`}
            >
              {MONTHS_SHORT_IT[m.m - 1]} {m.y}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="h-4 w-4 text-faint absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Cerca per nota o data (es. 2026-06)…"
            className="w-full min-h-[44px] rounded-xl bg-surface border border-line pl-10 pr-4 text-sm text-ink placeholder:text-faint focus:border-brand focus:outline-none"
          />
        </div>
      </div>

      {/* Live Filtered Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted">
        <div>
          <strong className="font-num text-ink">{filteredList.length}</strong>{' '}
          {filteredList.length === 1 ? 'giorno' : 'giorni'} trovati
        </div>
        <div className="flex items-center gap-2 font-num">
          <span>{fmtHours(filteredSummary.totalHours)}h tot.</span>
          <span aria-hidden="true" className="text-faint">
            ·
          </span>
          <span className="text-extra">+{fmtHours(filteredSummary.totalExtra)}h extra</span>
          <span aria-hidden="true" className="text-faint">
            ·
          </span>
          <span className="text-money font-bold">€ {fmtEur(filteredSummary.totalEur)}</span>
        </div>
      </div>

      {/* List Card */}
      <div className="rounded-2xl bg-surface border border-line px-4 py-2">
        {pageItems.length > 0 ? (
          pageItems.map((g) => (
            <DayRow key={g.id} giorno={g} settings={settings} onClick={onOpenEdit} />
          ))
        ) : (
          <div className="py-12 text-center text-sm text-muted">
            Nessuna giornata trovata con i filtri selezionati.
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage(safePage - 1)}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-surface border border-line text-ink-2 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-xs font-num text-ink-2 px-2">
            Pagina {safePage} di {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage(safePage + 1)}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-surface border border-line text-ink-2 disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
};
