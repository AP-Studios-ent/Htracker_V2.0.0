import React, { useMemo, useState } from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  LinearScale,
  LineElement,
  PointElement,
  type ChartOptions,
  type ChartType,
  type Plugin,
  type ScriptableContext,
} from 'chart.js';
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import type { Giorno, UserSettings } from '../types/htracker';
import {
  calcExtra,
  fmtEur,
  fmtEurShort,
  fmtHours,
  getTrasfertaVal,
  isGiornoFestivo,
  MONTHS_IT,
  MONTHS_SHORT_IT,
  pad,
  ricavoExtra,
  toLocalISO,
} from '../utils/calculations';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  LineElement,
  PointElement,
  Filler
);

// ─── Shared look ───
// The colours are those of the CSS theme (index.css). They are read once per theme: when it changes,
// LazyCharts mounts the charts again.
const readColors = () => {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string) => css.getPropertyValue(`--color-${name}`).trim();
  return {
    ordinarie: token('ord-mark'),
    extra: token('extra-mark'),
    ferie: token('ferie-mark'),
    guadagno: token('money-mark'),
    trasferte: token('trasferta-mark'),
    precedente: token('ord-mark'),
    surface: token('surface'), // draws the gap between stacked segments
    grid: token('line'),
    tick: token('muted'),
    text: token('ink'),
    refLine: token('faint'),
    today: token('brand'),
  };
};

let cached: { theme?: string; colors: ReturnType<typeof readColors> } | null = null;

function palette() {
  const { theme } = document.documentElement.dataset;
  if (!cached || cached.theme !== theme) cached = { theme, colors: readColors() };
  return cached.colors;
}

/** Same colour, more transparent (`alpha` from 0 to 1). The tokens used here are #rrggbb. */
const fade = (hex: string, alpha: number) =>
  `${hex}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`;

const FONT = 'Inter, sans-serif';
const MAX_BAR = 24;

const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const ANIMATION = REDUCED_MOTION ? (false as const) : { duration: 450 };

/**
 * After a tap the browser can send a fake `mouseout`, which would drop the selection at once.
 * Touch screens therefore listen to touches only; a tap outside the chart clears the selection.
 */
const TOUCH_ONLY =
  typeof window !== 'undefined' && window.matchMedia?.('(hover: none)').matches;
const EVENTS: ChartOptions['events'] = TOUCH_ONLY
  ? ['touchstart', 'touchmove', 'click']
  : ['mousemove', 'mouseout', 'click', 'touchstart', 'touchmove'];

const fmtTickEur = (v: number | string) => `€ ${fmtEurShort(Number(v))}`;
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ─── Plugins ───
// react-chartjs-2 reads `plugins` only when the chart is created, so a plugin must never
// close over data: it would keep drawing the first values. Data goes through the options.
declare module 'chart.js' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface PluginOptionsByType<TType extends ChartType> {
    refLine?: { value: number };
    restDays?: { indices: number[] };
    barLabels?: { labels: string[] };
  }
}

/** Dashed horizontal line for a threshold, an average or a goal. */
const refLinePlugin: Plugin = {
  id: 'refLine',
  afterDatasetsDraw(chart, _args, opts: { value?: number }) {
    const { ctx, chartArea, scales } = chart;
    const value = opts.value ?? 0;
    if (!chartArea || !scales.y || value <= 0) return;
    const y = scales.y.getPixelForValue(value);
    if (y < chartArea.top || y > chartArea.bottom) return;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = palette().refLine;
    ctx.lineWidth = 1.5;
    ctx.moveTo(chartArea.left, y);
    ctx.lineTo(chartArea.right, y);
    ctx.stroke();
    ctx.restore();
  },
};

/** Faint background behind Saturdays, Sundays and public holidays. */
const restDaysPlugin: Plugin = {
  id: 'restDays',
  beforeDatasetsDraw(chart, _args, opts: { indices?: number[] }) {
    const { ctx, chartArea, scales } = chart;
    const count = chart.data.labels?.length ?? 0;
    if (!chartArea || !scales.x || count === 0) return;
    const slot = chartArea.width / count;
    ctx.save();
    ctx.fillStyle = fade(palette().tick, 0.09);
    (opts.indices ?? []).forEach((i) => {
      ctx.fillRect(chartArea.left + i * slot, chartArea.top, slot, chartArea.height);
    });
    ctx.restore();
  },
};

/** One value on top of each column; an empty string draws nothing. */
const barLabelsPlugin: Plugin = {
  id: 'barLabels',
  afterDatasetsDraw(chart, _args, opts: { labels?: string[] }) {
    const { ctx, chartArea } = chart;
    if (!chartArea) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = palette().text;
    ctx.font = `600 11px ${FONT}`;
    (opts.labels ?? []).forEach((label, i) => {
      if (!label) return;
      const bars = chart
        .getSortedVisibleDatasetMetas()
        .map((m) => m.data[i])
        .filter(Boolean);
      if (bars.length === 0) return;
      // Keep the label of the first and last column inside the plot
      const half = ctx.measureText(label).width / 2;
      const x = Math.min(Math.max(bars[0].x, chartArea.left + half), chartArea.right - half);
      ctx.fillText(label, x, Math.min(...bars.map((b) => b.y)) - 7);
    });
    ctx.restore();
  },
};

/** Highlights the touched column and reports its index. */
function createSelectionPlugin(onSelect: (index: number | null) => void): Plugin {
  let onDocumentClick: ((e: MouseEvent) => void) | null = null;
  return {
    id: 'selection',
    // start/stop, not install: they always come in pairs, also when StrictMode mounts twice
    start(chart) {
      onDocumentClick = (e) => {
        if (e.target === chart.canvas || chart.getActiveElements().length === 0) return;
        chart.setActiveElements([]);
        chart.render();
        onSelect(null);
      };
      document.addEventListener('click', onDocumentClick);
    },
    stop() {
      if (onDocumentClick) document.removeEventListener('click', onDocumentClick);
      onDocumentClick = null;
    },
    afterEvent(chart) {
      onSelect(chart.getActiveElements()[0]?.index ?? null);
    },
    beforeDatasetsDraw(chart) {
      const active = chart.getActiveElements()[0];
      const { ctx, chartArea } = chart;
      if (!active || !chartArea) return;
      const { x } = active.element;
      const isBar = (chart.config as { type?: ChartType }).type === 'bar';
      const width = isBar ? chartArea.width / (chart.data.labels?.length || 1) : 1;
      ctx.save();
      ctx.fillStyle = fade(palette().tick, isBar ? 0.18 : 0.5);
      ctx.fillRect(x - width / 2, chartArea.top, width, chartArea.height);
      ctx.restore();
    },
  };
}

/** Index under the finger or the mouse, plus the plugins every bar/line chart uses. */
function useSelection(): [number | null, Plugin[]] {
  const [active, setActive] = useState<number | null>(null);
  const [plugins] = useState<Plugin[]>(() => [
    restDaysPlugin,
    createSelectionPlugin(setActive),
    refLinePlugin,
    barLabelsPlugin,
  ]);
  return [active, plugins];
}

// ─── Building blocks ───
interface Reading {
  title: string;
  value: string;
  lines?: string[];
}

/**
 * Values of the selected column, above the plot. It replaces the floating tooltip,
 * which on a phone sits right under the finger. Fixed height: the chart never jumps.
 */
const Readout: React.FC<{ reading: Reading }> = ({ reading }) => (
  <div className="flex items-end justify-between gap-3 h-11 mb-3">
    <div className="min-w-0">
      <div className="text-[11px] text-muted truncate">{reading.title}</div>
      <div className="text-xl font-bold text-ink leading-tight tracking-tight whitespace-nowrap">
        {reading.value}
      </div>
    </div>
    <div className="font-num text-[11px] leading-[1.45] text-ink-2 text-right min-w-0">
      {(reading.lines ?? []).map((line) => (
        <div key={line} className="truncate">
          {line}
        </div>
      ))}
    </div>
  </div>
);

interface LegendItem {
  label: string;
  color?: string;
  kind?: 'dot' | 'line' | 'dash';
}

const ChartLegend: React.FC<{ items: LegendItem[] }> = ({ items }) => (
  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted">
    {items.map(({ label, color, kind = 'dot' }) => (
      <span key={label} className="inline-flex items-center gap-1.5">
        {kind === 'dot' && (
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
        )}
        {kind === 'line' && (
          <span className="h-0.5 w-3.5 rounded-full" style={{ backgroundColor: color }} />
        )}
        {kind === 'dash' && <span className="w-3.5 border-t-2 border-dashed border-ink-2/60" />}
        {label}
      </span>
    ))}
  </div>
);

/** pan-y: a horizontal drag moves across the columns, a vertical one still scrolls the page. */
const Plot: React.FC<{ height: string; children: React.ReactNode }> = ({ height, children }) => (
  <div className={`${height} w-full touch-pan-y select-none`}>{children}</div>
);

const baseOptions = {
  responsive: true,
  maintainAspectRatio: false,
  animation: ANIMATION,
  events: EVENTS,
  interaction: { mode: 'index' as const, intersect: false },
};

const yAxis = (callback: (v: number | string) => string) => ({
  beginAtZero: true,
  border: { display: false },
  grid: { color: palette().grid, drawTicks: false },
  ticks: {
    color: palette().tick,
    font: { family: FONT, size: 10 },
    padding: 6,
    maxTicksLimit: 5,
    callback,
  },
});

/** Two stacked series with a gap between them; only the top of the column is rounded. */
function stackedDatasets(
  bottom: { label: string; data: number[]; color: string | string[] },
  top: { label: string; data: number[]; color: string },
  radius: number,
  barPercentage: number
) {
  const shared = {
    barPercentage,
    categoryPercentage: 1,
    maxBarThickness: MAX_BAR,
    borderSkipped: false as const,
  };
  return [
    {
      ...shared,
      label: bottom.label,
      data: bottom.data,
      backgroundColor: bottom.color,
      hoverBackgroundColor: bottom.color,
      borderRadius: (c: ScriptableContext<'bar'>) => {
        const r = top.data[c.dataIndex] > 0 ? 0 : radius;
        return { topLeft: r, topRight: r, bottomLeft: 0, bottomRight: 0 };
      },
    },
    {
      ...shared,
      label: top.label,
      data: top.data,
      backgroundColor: top.color,
      hoverBackgroundColor: top.color,
      borderColor: palette().surface,
      borderWidth: (c: ScriptableContext<'bar'>) => ({
        top: 0,
        left: 0,
        right: 0,
        bottom: bottom.data[c.dataIndex] > 0 && top.data[c.dataIndex] > 0 ? 2 : 0,
      }),
      borderRadius: { topLeft: radius, topRight: radius, bottomLeft: 0, bottomRight: 0 },
    },
  ];
}

// ─── Day helpers ───
const dateOf = (iso: string) => new Date(`${iso}T12:00:00`);
const isRestDay = (iso: string) => dateOf(iso).getDay() === 6 || isGiornoFestivo(iso);

function splitDay(g: Giorno | undefined, settings: UserSettings) {
  return g
    ? calcExtra(g.ore_totali, g.is_sabato, g.is_ferie, settings, g.data)
    : { ordinarie: 0, straordinarie: 0 };
}

function dayEarnings(g: Giorno, settings: UserSettings): number {
  return (
    ricavoExtra(splitDay(g, settings).straordinarie, settings, g.data) +
    getTrasfertaVal(g, settings)
  );
}

function readDay(iso: string, g: Giorno | undefined, settings: UserSettings): Reading {
  const title = capitalize(
    dateOf(iso).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })
  );
  if (!g) return { title, value: '—', lines: ['Nessuna ora registrata'] };
  if (g.is_ferie) return { title, value: 'Ferie' };
  const { ordinarie, straordinarie } = splitDay(g, settings);
  const euro = dayEarnings(g, settings);
  const lines = [`${fmtHours(ordinarie)}h ord. + ${fmtHours(straordinarie)}h extra`];
  if (euro > 0) lines.push(`+€ ${fmtEur(euro)}${g.is_trasferta ? ' con trasferta' : ''}`);
  return { title, value: `${fmtHours(g.ore_totali)}h`, lines };
}

function hoursLegend(settings: UserSettings, hasFerie: boolean): LegendItem[] {
  return [
    { label: 'Ordinarie', color: palette().ordinarie },
    { label: 'Extra', color: palette().extra },
    ...(hasFerie ? [{ label: 'Ferie', color: palette().ferie }] : []),
    { label: `Soglia ${fmtHours(settings.ore_ordinarie)}h`, kind: 'dash' as const },
  ];
}

// ─── 1. Last 7 days ───
interface RecentDaysChartProps {
  giorniByDate: Map<string, Giorno>;
  settings: UserSettings;
}

export const RecentDaysChart: React.FC<RecentDaysChartProps> = ({ giorniByDate, settings }) => {
  const [active, plugins] = useSelection();
  const todayIso = toLocalISO(new Date());

  const { data, options, dates, summary, hasFerie } = useMemo(() => {
    const today = dateOf(todayIso);
    const isoList = Array.from({ length: 7 }, (_, i) =>
      toLocalISO(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + i, 12))
    );
    const days = isoList.map((iso) => giorniByDate.get(iso));
    const split = days.map((g) => splitDay(g, settings));
    const ord = split.map((s) => s.ordinarie);
    const extra = split.map((s) => s.straordinarie);
    const worked = days.reduce((sum, g) => sum + (g && !g.is_ferie ? g.ore_totali : 0), 0);
    const totExtra = extra.reduce((a, b) => a + b, 0);
    const threshold = Number(settings.ore_ordinarie);

    const opts: ChartOptions<'bar'> = {
      ...baseOptions,
      layout: { padding: { top: 20 } },
      plugins: {
        refLine: { value: threshold },
        barLabels: {
          labels: split.map((s) => {
            const tot = s.ordinarie + s.straordinarie;
            return tot > 0 ? fmtHours(tot) : '';
          }),
        },
      },
      scales: {
        x: {
          stacked: true,
          grid: { display: false },
          border: { color: palette().grid },
          ticks: {
            color: (c) => (c.index === 6 ? palette().today : palette().tick),
            font: (c) => ({ family: FONT, size: 11, weight: c.index === 6 ? 'bold' : 'normal' }),
            maxRotation: 0,
            autoSkip: false,
          },
        },
        // Every column carries its value, so the scale would only repeat it
        y: { stacked: true, beginAtZero: true, display: false, suggestedMax: threshold },
      },
    };

    return {
      dates: isoList,
      hasFerie: days.some((g) => g?.is_ferie),
      summary: {
        title: 'Totale 7 giorni',
        value: `${fmtHours(worked)}h`,
        lines: [`di cui ${fmtHours(totExtra)}h extra`],
      },
      data: {
        labels: isoList.map((iso, i) => {
          const d = dateOf(iso);
          const wd = capitalize(d.toLocaleDateString('it-IT', { weekday: 'short' }).slice(0, 3));
          return i === 6 ? ['Oggi', String(d.getDate())] : [wd, String(d.getDate())];
        }),
        datasets: stackedDatasets(
          {
            label: 'Ordinarie',
            data: ord,
            color: days.map((g) => (g?.is_ferie ? palette().ferie : palette().ordinarie)),
          },
          { label: 'Extra', data: extra, color: palette().extra },
          4,
          0.62
        ),
      },
      options: opts,
    };
  }, [giorniByDate, settings, todayIso]);

  const reading =
    active === null ? summary : readDay(dates[active], giorniByDate.get(dates[active]), settings);

  return (
    <div>
      <Readout reading={reading} />
      <Plot height="h-[200px]">
        <Bar
          data={data}
          options={options}
          plugins={plugins}
          aria-label={`Ore degli ultimi 7 giorni: ${summary.value}, ${summary.lines[0]}`}
        />
      </Plot>
      <ChartLegend items={hoursLegend(settings, hasFerie)} />
    </div>
  );
};

// ─── 2a. Month: hours per day ───
interface MonthlyBarChartProps {
  year: number;
  month: number;
  monthGiorni: Giorno[];
  settings: UserSettings;
}

/** 1, 5, 10… plus today, dropping the round number that would touch it. */
function dayTick(day: number, today: number): string {
  if (day === today) return String(day);
  if (day !== 1 && day % 5 !== 0) return '';
  return Math.abs(day - today) <= 2 ? '' : String(day);
}

function todayInMonth(year: number, month: number): number {
  const now = new Date();
  return now.getFullYear() === year && now.getMonth() + 1 === month ? now.getDate() : -99;
}

function dayAxis(today: number) {
  return {
    grid: { display: false },
    border: { color: palette().grid },
    ticks: {
      color: (c: { index: number }) => (c.index + 1 === today ? palette().today : palette().tick),
      font: (c: { index: number }) => ({
        family: FONT,
        size: 10,
        weight: c.index + 1 === today ? ('bold' as const) : ('normal' as const),
      }),
      maxRotation: 0,
      autoSkip: false,
      callback: (_v: number | string, i: number) => dayTick(i + 1, today),
    },
  };
}

export const MonthlyBarChart: React.FC<MonthlyBarChartProps> = ({
  year,
  month,
  monthGiorni,
  settings,
}) => {
  const [active, plugins] = useSelection();

  const { data, options, dates, byDate, summary, hasFerie } = useMemo(() => {
    const count = new Date(year, month, 0).getDate();
    const isoList = Array.from({ length: count }, (_, i) => `${year}-${pad(month)}-${pad(i + 1)}`);
    const map = new Map(monthGiorni.map((g) => [g.data, g] as const));
    const days = isoList.map((iso) => map.get(iso));
    const split = days.map((g) => splitDay(g, settings));
    const extra = split.map((s) => s.straordinarie);
    const workedDays = monthGiorni.filter((g) => !g.is_ferie);
    const worked = workedDays.reduce((sum, g) => sum + g.ore_totali, 0);
    const threshold = Number(settings.ore_ordinarie);

    const opts: ChartOptions<'bar'> = {
      ...baseOptions,
      plugins: {
        refLine: { value: threshold },
        restDays: { indices: isoList.flatMap((iso, i) => (isRestDay(iso) ? [i] : [])) },
      },
      scales: {
        x: { ...dayAxis(todayInMonth(year, month)), stacked: true },
        y: { ...yAxis((v) => `${v}h`), stacked: true, suggestedMax: threshold + 2 },
      },
    };

    return {
      dates: isoList,
      byDate: map,
      hasFerie: days.some((g) => g?.is_ferie),
      summary: {
        title: 'Ore lavorate nel mese',
        value: `${fmtHours(worked)}h`,
        lines:
          workedDays.length > 0
            ? [
                `di cui ${fmtHours(extra.reduce((a, b) => a + b, 0))}h extra`,
                `media ${fmtHours(worked / workedDays.length)}h al giorno`,
              ]
            : [],
      },
      data: {
        labels: isoList.map((_, i) => String(i + 1)),
        datasets: stackedDatasets(
          {
            label: 'Ordinarie',
            data: split.map((s) => s.ordinarie),
            color: days.map((g) => (g?.is_ferie ? palette().ferie : palette().ordinarie)),
          },
          { label: 'Extra', data: extra, color: palette().extra },
          3,
          0.74
        ),
      },
      options: opts,
    };
  }, [year, month, monthGiorni, settings]);

  const reading =
    active === null ? summary : readDay(dates[active], byDate.get(dates[active]), settings);

  return (
    <div>
      <Readout reading={reading} />
      <Plot height="h-[200px]">
        <Bar
          data={data}
          options={options}
          plugins={plugins}
          aria-label={`Ore per giorno, ${MONTHS_IT[month - 1]} ${year}: ${[summary.value, ...summary.lines].join(', ')}`}
        />
      </Plot>
      <ChartLegend items={hoursLegend(settings, hasFerie)} />
    </div>
  );
};

// ─── Cumulative line, shared by month and year ───
interface CumulativeChartProps {
  labels: string[];
  current: (number | null)[];
  previous: (number | null)[];
  currentLabel: string;
  previousLabel: string;
  goal?: number;
  xAxis: object;
  height: string;
  ariaLabel: string;
  read: (index: number | null) => Reading;
}

const CumulativeChart: React.FC<CumulativeChartProps> = ({
  labels,
  current,
  previous,
  currentLabel,
  previousLabel,
  goal = 0,
  xAxis,
  height,
  ariaLabel,
  read,
}) => {
  const [active, plugins] = useSelection();
  const hasPrevious = previous.some((v) => Number(v) > 0);

  const { data, options } = useMemo(() => {
    const last = current.reduce<number>((acc, v, i) => (v === null ? acc : i), -1);
    const line = {
      borderWidth: 2,
      borderJoinStyle: 'round' as const,
      borderCapStyle: 'round' as const,
      pointHoverRadius: 5,
      pointBorderColor: palette().surface,
      pointHoverBorderColor: palette().surface,
      pointBorderWidth: 2,
      pointHoverBorderWidth: 2,
    };
    const opts: ChartOptions<'line'> = {
      ...baseOptions,
      layout: { padding: { top: 6, right: 6 } },
      plugins: { refLine: { value: goal } },
      scales: { x: xAxis, y: { ...yAxis(fmtTickEur), suggestedMax: Math.max(goal * 1.15, 50) } },
    };
    return {
      options: opts,
      data: {
        labels,
        datasets: [
          {
            ...line,
            label: currentLabel,
            data: current,
            borderColor: palette().guadagno,
            backgroundColor: fade(palette().guadagno, 0.1),
            fill: 'origin' as const,
            pointBackgroundColor: palette().guadagno,
            pointHoverBackgroundColor: palette().guadagno,
            pointRadius: (c: ScriptableContext<'line'>) => (c.dataIndex === last ? 5 : 0),
          },
          ...(hasPrevious
            ? [
                {
                  ...line,
                  label: previousLabel,
                  data: previous,
                  borderColor: palette().precedente,
                  pointBackgroundColor: palette().precedente,
                  pointHoverBackgroundColor: palette().precedente,
                  pointRadius: 0,
                },
              ]
            : []),
        ],
      },
    };
  }, [labels, current, previous, currentLabel, previousLabel, hasPrevious, goal, xAxis]);

  return (
    <div>
      <Readout reading={read(active)} />
      <Plot height={height}>
        <Line data={data} options={options} plugins={plugins} aria-label={ariaLabel} />
      </Plot>
      <ChartLegend
        items={[
          { label: currentLabel, color: palette().guadagno, kind: 'line' },
          ...(hasPrevious
            ? [{ label: previousLabel, color: palette().precedente, kind: 'line' as const }]
            : []),
          ...(goal > 0 ? [{ label: `Obiettivo € ${fmtEurShort(goal)}`, kind: 'dash' as const }] : []),
        ]}
      />
    </div>
  );
};

/** Running total, cut after `lastIndex` so the line does not run flat into the future. */
function runningTotal(values: number[], lastIndex: number): (number | null)[] {
  let sum = 0;
  return values.map((v, i) => {
    sum += v;
    return i <= lastIndex ? sum : null;
  });
}

const lastIncomeIndex = (values: number[]) =>
  values.reduce((acc, v, i) => (v > 0 ? i : acc), -1);

const vsLine = (diff: number, label: string) =>
  `${diff >= 0 ? '+' : '−'}€ ${fmtEur(Math.abs(diff))} vs ${label}`;

// ─── 2b. Month: earnings so far against the goal and the previous month ───
interface MonthlyEarningsChartProps {
  year: number;
  month: number;
  monthGiorni: Giorno[];
  prevGiorni: Giorno[];
  goal: number;
  settings: UserSettings;
}

export const MonthlyEarningsChart: React.FC<MonthlyEarningsChartProps> = ({
  year,
  month,
  monthGiorni,
  prevGiorni,
  goal,
  settings,
}) => {
  const monthName = MONTHS_IT[month - 1];
  const prevName = MONTHS_IT[(month + 10) % 12];

  const chart = useMemo(() => {
    const daysCur = new Date(year, month, 0).getDate();
    const daysPrev = new Date(year, month - 1, 0).getDate();
    const byDay = (list: Giorno[], count: number) => {
      const out = new Array<number>(count).fill(0);
      list.forEach((g) => {
        out[Number(g.data.slice(8, 10)) - 1] += dayEarnings(g, settings);
      });
      return out;
    };
    const cur = byDay(monthGiorni, daysCur);
    const now = new Date();
    const today = todayInMonth(year, month);
    const isPast = new Date(year, month, 0, 23, 59) < now;
    const last = isPast ? daysCur - 1 : Math.max(today - 1, lastIncomeIndex(cur));
    const count = Math.max(daysCur, daysPrev);
    const fill = (arr: (number | null)[]) => [
      ...arr,
      ...new Array<null>(count - arr.length).fill(null),
    ];
    return {
      last,
      isPast,
      labels: Array.from({ length: count }, (_, i) => String(i + 1)),
      current: fill(runningTotal(cur, last)),
      previous: fill(runningTotal(byDay(prevGiorni, daysPrev), daysPrev - 1)),
      xAxis: dayAxis(today),
    };
  }, [year, month, monthGiorni, prevGiorni, settings]);

  const read = (index: number | null): Reading => {
    const i = index ?? chart.last;
    // The previous month can be shorter: past its end, compare with its final total
    const prevSoFar = chart.previous.slice(0, i + 1).filter((v) => v !== null);
    const prev = prevSoFar[prevSoFar.length - 1] ?? 0;
    const cur = i >= 0 ? chart.current[i] : null;
    const hasPrev = chart.previous.some((v) => Number(v) > 0);
    if (cur === null) {
      return {
        title: i >= 0 ? `Al giorno ${i + 1}` : monthName,
        value: '—',
        lines: hasPrev && i >= 0 ? [`${prevName}: € ${fmtEur(prev)}`] : [],
      };
    }
    const lines: string[] = [];
    if (goal > 0) {
      lines.push(
        cur >= goal ? 'Obiettivo raggiunto' : `€ ${fmtEur(goal - cur)} all'obiettivo`
      );
    }
    if (hasPrev) lines.push(vsLine(cur - prev, prevName.toLowerCase()));
    const whole = index === null && chart.isPast;
    return {
      title: whole ? 'Guadagno extra del mese' : `Guadagno extra al ${i + 1} ${monthName.toLowerCase()}`,
      value: `€ ${fmtEur(cur)}`,
      lines,
    };
  };

  const summary = read(null);
  return (
    <CumulativeChart
      labels={chart.labels}
      current={chart.current}
      previous={chart.previous}
      currentLabel={monthName}
      previousLabel={prevName}
      goal={goal}
      xAxis={chart.xAxis}
      height="h-[200px]"
      ariaLabel={[summary.title, summary.value, ...(summary.lines ?? [])].join(', ')}
      read={read}
    />
  );
};

// ─── 3. Hours split ───
interface DistributionDonutChartProps {
  ordWork: number;
  extra: number;
  ferieHours: number;
  /** Overtime share of the previous month (0-100), null when it has no hours. */
  prevExtraPct: number | null;
  prevLabel: string;
}

const DONUT_OPTIONS: ChartOptions<'doughnut'> = {
  responsive: true,
  maintainAspectRatio: true,
  cutout: '78%',
  animation: ANIMATION,
  events: [], // every value is already written beside the ring
};

export const DistributionDonutChart: React.FC<DistributionDonutChartProps> = ({
  ordWork,
  extra,
  ferieHours,
  prevExtraPct,
  prevLabel,
}) => {
  const total = ordWork + extra + ferieHours;
  const pct = (v: number) => (total > 0 ? Math.round((v / total) * 100) : 0);

  const items = useMemo(
    () => [
      { label: 'Ordinarie', val: ordWork, color: palette().ordinarie },
      { label: 'Extra', val: extra, color: palette().extra },
      ...(ferieHours > 0 ? [{ label: 'Ferie', val: ferieHours, color: palette().ferie }] : []),
    ],
    [ordWork, extra, ferieHours]
  );

  const data = useMemo(() => {
    const shown = items.filter((i) => i.val > 0);
    const empty = shown.length === 0;
    return {
      labels: empty ? ['Nessun dato'] : shown.map((i) => i.label),
      datasets: [
        {
          data: empty ? [1] : shown.map((i) => i.val),
          backgroundColor: empty ? [fade(palette().tick, 0.15)] : shown.map((i) => i.color),
          borderWidth: 0,
          borderRadius: shown.length > 1 ? 4 : 0,
          spacing: shown.length > 1 ? 2 : 0,
        },
      ],
    };
  }, [items]);

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-5 flex-1 min-w-0">
      <div className="relative h-[124px] w-[124px] shrink-0">
        <Doughnut
          data={data}
          options={DONUT_OPTIONS}
          aria-label={items.map((i) => `${i.label} ${fmtHours(i.val)}h, ${pct(i.val)}%`).join('; ')}
        />
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-bold text-ink leading-none tracking-tight">
            {total > 0 ? `${pct(extra)}%` : '—'}
          </span>
          <span className="text-[11px] text-muted mt-1">extra</span>
        </div>
      </div>

      <div className="flex-1 basis-[150px] min-w-0 lg:max-w-sm text-xs">
        {items.map((item) => (
          <div key={item.label} className="flex items-center gap-2 py-1.5 text-ink-2">
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: item.color }}
            />
            <span className="truncate flex-1">{item.label}</span>
            <span className="font-num font-semibold text-ink">{fmtHours(item.val)}h</span>
            <span className="font-num text-[11px] text-muted w-8 text-right">
              {pct(item.val)}%
            </span>
          </div>
        ))}
        <div className="flex items-center justify-between gap-2 mt-1.5 pt-2.5 border-t border-line text-muted">
          <span>Totale</span>
          <span className="font-num font-semibold text-ink">{fmtHours(total)}h</span>
        </div>
        {prevExtraPct !== null && (
          <div className="flex items-center justify-between gap-2 pt-1.5 text-muted">
            <span>Extra {prevLabel}</span>
            <span className="font-num text-ink-2">{prevExtraPct}%</span>
          </div>
        )}
      </div>
    </div>
  );
};

// ─── 4. Year: earnings per month, or running total against the previous year ───
interface AnnualEarningsChartProps {
  year: number;
  mode: 'mensile' | 'cumulato';
  yearGiorni: Giorno[];
  prevYearGiorni: Giorno[];
  settings: UserSettings;
}

function byMonth(list: Giorno[], settings: UserSettings) {
  const straordinari = new Array<number>(12).fill(0);
  const trasferte = new Array<number>(12).fill(0);
  const oreExtra = new Array<number>(12).fill(0);
  list.forEach((g) => {
    const m = g.mese - 1;
    if (m < 0 || m > 11 || g.is_ferie) return;
    const h = splitDay(g, settings).straordinarie;
    oreExtra[m] += h;
    straordinari[m] += ricavoExtra(h, settings, g.data);
    trasferte[m] += getTrasfertaVal(g, settings);
  });
  return {
    straordinari,
    trasferte,
    oreExtra,
    totali: straordinari.map((v, i) => v + trasferte[i]),
  };
}

type MonthTotals = ReturnType<typeof byMonth>;

function monthAxis(currentMonth: number) {
  return {
    grid: { display: false },
    border: { color: palette().grid },
    ticks: {
      color: (c: { index: number }) => (c.index === currentMonth ? palette().today : palette().tick),
      font: (c: { index: number }) => ({
        family: FONT,
        size: 10,
        weight: c.index === currentMonth ? ('bold' as const) : ('normal' as const),
      }),
      maxRotation: 0,
      autoSkip: false,
    },
  };
}

const ANNUAL_HEIGHT = 'h-[230px] sm:h-[260px]';

export const AnnualEarningsChart: React.FC<AnnualEarningsChartProps> = ({
  year,
  mode,
  yearGiorni,
  prevYearGiorni,
  settings,
}) => {
  const cur = useMemo(() => byMonth(yearGiorni, settings), [yearGiorni, settings]);
  const prev = useMemo(() => byMonth(prevYearGiorni, settings), [prevYearGiorni, settings]);
  // For the year in progress, last year counts only up to today's date
  const prevToDate = useMemo(() => {
    const today = toLocalISO(new Date());
    if (Number(today.slice(0, 4)) !== year) return null;
    return prevYearGiorni
      .filter((g) => g.data.slice(5) <= today.slice(5))
      .reduce((sum, g) => sum + dayEarnings(g, settings), 0);
  }, [year, prevYearGiorni, settings]);

  return mode === 'mensile' ? (
    <AnnualMonthlyBars year={year} cur={cur} prev={prev} />
  ) : (
    <AnnualCumulative year={year} cur={cur} prev={prev} prevToDate={prevToDate} />
  );
};

interface AnnualPartProps {
  year: number;
  cur: MonthTotals;
  prev: MonthTotals;
}

const currentMonthIn = (year: number) => {
  const now = new Date();
  return now.getFullYear() === year ? now.getMonth() : -1;
};

const AnnualMonthlyBars: React.FC<AnnualPartProps> = ({ year, cur, prev }) => {
  const [active, plugins] = useSelection();

  const { data, options, avg, best } = useMemo(() => {
    const earning = cur.totali.filter((v) => v > 0);
    const mean = earning.length > 0 ? earning.reduce((a, b) => a + b, 0) / earning.length : 0;
    const top = earning.length > 0 ? cur.totali.indexOf(Math.max(...earning)) : -1;
    const opts: ChartOptions<'bar'> = {
      ...baseOptions,
      layout: { padding: { top: 20 } },
      plugins: {
        refLine: { value: mean },
        barLabels: {
          labels: cur.totali.map((v, i) => (i === top ? `€ ${fmtEurShort(v)}` : '')),
        },
      },
      scales: {
        x: { ...monthAxis(currentMonthIn(year)), stacked: true },
        y: { ...yAxis(fmtTickEur), stacked: true, suggestedMax: 50 },
      },
    };
    return {
      avg: mean,
      best: top,
      options: opts,
      data: {
        labels: MONTHS_SHORT_IT,
        datasets: stackedDatasets(
          { label: 'Straordinari', data: cur.straordinari, color: palette().guadagno },
          { label: 'Trasferte', data: cur.trasferte, color: palette().trasferte },
          4,
          0.66
        ),
      },
    };
  }, [cur, year]);

  let reading: Reading;
  if (active === null) {
    reading = {
      title: 'Media nei mesi con guadagni',
      value: avg > 0 ? `€ ${fmtEur(avg)}` : '—',
      lines: best >= 0 ? ['Mese migliore', `${MONTHS_IT[best]} · € ${fmtEur(cur.totali[best])}`] : [],
    };
  } else {
    const tot = cur.totali[active];
    const inProgress = active === currentMonthIn(year);
    const parts = [`${fmtHours(cur.oreExtra[active])}h extra`];
    if (cur.trasferte[active] > 0) parts.push(`trasf. € ${fmtEurShort(cur.trasferte[active])}`);
    reading = {
      title: `${MONTHS_IT[active]} ${year}`,
      value: tot > 0 ? `€ ${fmtEur(tot)}` : '—',
      lines:
        tot > 0
          ? [
              parts.join(' · '),
              // A month still open would always look worse than the same month a year ago
              ...(inProgress ? ['Mese in corso'] : []),
              ...(!inProgress && prev.totali[active] > 0
                ? [vsLine(tot - prev.totali[active], `${MONTHS_SHORT_IT[active].toLowerCase()} ${year - 1}`)]
                : []),
            ]
          : ['Nessun guadagno registrato'],
    };
  }

  return (
    <div>
      <Readout reading={reading} />
      <Plot height={ANNUAL_HEIGHT}>
        <Bar
          data={data}
          options={options}
          plugins={plugins}
          aria-label={`Guadagni per mese ${year}: ${MONTHS_IT.map((m, i) => `${m} € ${fmtEur(cur.totali[i])}`).join(', ')}`}
        />
      </Plot>
      <ChartLegend
        items={[
          { label: 'Straordinari', color: palette().guadagno },
          { label: 'Trasferte', color: palette().trasferte },
          ...(avg > 0 ? [{ label: `Media € ${fmtEurShort(avg)}`, kind: 'dash' as const }] : []),
        ]}
      />
    </div>
  );
};

const AnnualCumulative: React.FC<AnnualPartProps & { prevToDate: number | null }> = ({
  year,
  cur,
  prev,
  prevToDate,
}) => {
  const chart = useMemo(() => {
    const thisYear = new Date().getFullYear();
    const month = currentMonthIn(year);
    const last = year < thisYear ? 11 : Math.max(month, lastIncomeIndex(cur.totali));
    return {
      last,
      current: runningTotal(cur.totali, last),
      previous: runningTotal(prev.totali, 11),
      xAxis: monthAxis(month),
    };
  }, [cur, prev, year]);

  const read = (index: number | null): Reading => {
    const i = index ?? chart.last;
    const value = i >= 0 ? chart.current[i] : null;
    const before = i >= 0 ? Number(chart.previous[i]) : 0;
    const hasPrev = Number(chart.previous[11]) > 0;
    if (value === null) {
      return {
        title: i >= 0 ? `Fino a ${MONTHS_IT[i].toLowerCase()}` : String(year),
        value: '—',
        lines: hasPrev && i >= 0 ? [`${year - 1}: € ${fmtEur(before)}`] : [],
      };
    }
    if (prevToDate !== null && i === currentMonthIn(year)) {
      return {
        title: 'Da gennaio a oggi',
        value: `€ ${fmtEur(value)}`,
        lines: hasPrev
          ? [`stessa data ${year - 1}: € ${fmtEur(prevToDate)}`, vsLine(value - prevToDate, String(year - 1))]
          : [],
      };
    }
    return {
      title: `Da gennaio a ${MONTHS_IT[i].toLowerCase()} ${year}`,
      value: `€ ${fmtEur(value)}`,
      lines: hasPrev
        ? [`${year - 1}: € ${fmtEur(before)}`, vsLine(value - before, String(year - 1))]
        : [],
    };
  };

  const summary = read(null);
  return (
    <CumulativeChart
      labels={MONTHS_SHORT_IT}
      current={chart.current}
      previous={chart.previous}
      currentLabel={String(year)}
      previousLabel={String(year - 1)}
      xAxis={chart.xAxis}
      height={ANNUAL_HEIGHT}
      ariaLabel={[summary.title, summary.value, ...(summary.lines ?? [])].join(', ')}
      read={read}
    />
  );
};
