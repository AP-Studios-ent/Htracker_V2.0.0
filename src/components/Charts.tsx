import React, { useMemo } from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
  type ChartOptions,
  type Plugin,
  type ScriptableContext,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import type { Giorno, UserSettings } from '../types/htracker';
import {
  calcExtra,
  fmtEur,
  fmtHours,
  getTrasfertaVal,
  MONTHS_SHORT_IT,
  pad,
  ricavoExtra,
  toLocalISO,
} from '../utils/calculations';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend);

function makeVerticalGradient(
  ctx: CanvasRenderingContext2D,
  chartArea: { top: number; bottom: number } | undefined,
  topColor: string,
  bottomColor: string
): string | CanvasGradient {
  if (!chartArea) return topColor;
  const g = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
  g.addColorStop(0, topColor);
  g.addColorStop(1, bottomColor);
  return g;
}

const TOOLTIP_THEME = {
  backgroundColor: 'rgba(11, 15, 26, 0.96)',
  titleColor: '#f8fafc',
  bodyColor: '#cbd5e1',
  footerColor: '#34d399',
  borderColor: '#293b5e',
  borderWidth: 1,
  cornerRadius: 12,
  padding: 10,
  displayColors: true,
  boxPadding: 5,
  titleFont: { family: "Inter, sans-serif", size: 12, weight: 'bold' as const },
  bodyFont: { family: "Inter, sans-serif", size: 11 },
  footerFont: { family: "Inter, sans-serif", size: 11, weight: 'bold' as const },
};

// ─── 1. Recent 5 Days Stacked Bar Chart ───
interface RecentDaysChartProps {
  giorniByDate: Map<string, Giorno>;
  settings: UserSettings;
}

export const RecentDaysChart: React.FC<RecentDaysChartProps> = ({ giorniByDate, settings }) => {
  const { data, options, plugins } = useMemo(() => {
    const today = new Date();
    const todayIso = toLocalISO(today);
    const dates: string[] = [];
    for (let i = 4; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i, 12, 0, 0);
      dates.push(toLocalISO(d));
    }

    const labels: string[] = [];
    const datOrd: number[] = [];
    const datExtra: number[] = [];
    const totals: number[] = [];
    const isFerieArr: boolean[] = [];
    const isTodayArr: boolean[] = [];

    dates.forEach((iso) => {
      const isToday = iso === todayIso;
      const d = new Date(`${iso}T12:00:00`);
      const wd = d.toLocaleDateString('it-IT', { weekday: 'short' });
      labels.push(isToday ? 'Oggi' : `${wd.charAt(0).toUpperCase()}${wd.slice(1, 3)} ${d.getDate()}`);
      isTodayArr.push(isToday);

      const g = giorniByDate.get(iso);
      if (g) {
        if (g.is_ferie) {
          datOrd.push(settings.ore_ordinarie);
          datExtra.push(0);
          totals.push(settings.ore_ordinarie);
          isFerieArr.push(true);
        } else {
          const c = calcExtra(g.ore_totali, g.is_sabato, false, settings);
          datOrd.push(c.ordinarie);
          datExtra.push(c.straordinarie);
          totals.push(g.ore_totali);
          isFerieArr.push(false);
        }
      } else {
        datOrd.push(0);
        datExtra.push(0);
        totals.push(0);
        isFerieArr.push(false);
      }
    });

    const threshold = Number(settings.ore_ordinarie || 8);
    const adaptiveMax = Math.ceil(Math.max(...totals, threshold) + 1.5);

    const recentOverlayPlugin: Plugin<'bar'> = {
      id: 'recentDaysOverlay',
      afterDatasetsDraw(chart) {
        const { ctx, chartArea, scales } = chart;
        if (!chartArea || !scales.y) return;

        // 1. Subtle dashed threshold line for ordinary hours
        if (threshold > 0 && threshold <= adaptiveMax) {
          const yPos = scales.y.getPixelForValue(threshold);
          ctx.save();
          ctx.beginPath();
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
          ctx.lineWidth = 1;
          ctx.moveTo(chartArea.left, yPos);
          ctx.lineTo(chartArea.right, yPos);
          ctx.stroke();

          ctx.fillStyle = 'rgba(148, 163, 184, 0.7)';
          ctx.font = "600 9px Inter, sans-serif";
          ctx.textAlign = 'right';
          ctx.fillText(`${fmtHours(threshold)}h`, chartArea.right - 2, yPos - 4);
          ctx.restore();
        }

        // 2. Crisp total hour labels on top of each bar
        const meta0 = chart.getDatasetMeta(0);
        const meta1 = chart.getDatasetMeta(1);
        ctx.save();
        ctx.textAlign = 'center';
        totals.forEach((tot, i) => {
          if (tot <= 0) return;
          const topEl = datExtra[i] > 0 ? meta1.data[i] : meta0.data[i];
          if (!topEl) return;
          ctx.fillStyle = isFerieArr[i]
            ? '#22d3ee'
            : datExtra[i] > 0
              ? '#fbbf24'
              : isTodayArr[i]
                ? '#f8fafc'
                : '#cbd5e1';
          ctx.font = "600 10px Inter, sans-serif";
          ctx.fillText(`${fmtHours(tot)}h`, topEl.x, topEl.y - 6);
        });
        ctx.restore();
      },
    };

    const opts: ChartOptions<'bar'> = {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...TOOLTIP_THEME,
          callbacks: {
            title(items) {
              const idx = items[0]?.dataIndex ?? 0;
              const iso = dates[idx];
              const d = new Date(`${iso}T12:00:00`);
              return d.toLocaleDateString('it-IT', {
                weekday: 'long',
                day: 'numeric',
                month: 'short',
              });
            },
            label(ctx) {
              const idx = ctx.dataIndex;
              const g = giorniByDate.get(dates[idx]);
              if (g && g.is_ferie) {
                return ctx.datasetIndex === 0 ? ` Ferie: ${fmtHours(settings.ore_ordinarie)}h` : '';
              }
              if (Number(ctx.raw) === 0) return '';
              return ` ${ctx.dataset.label}: ${fmtHours(Number(ctx.raw))}h`;
            },
            footer(items) {
              const idx = items[0]?.dataIndex ?? 0;
              const g = giorniByDate.get(dates[idx]);
              if (!g || g.is_ferie) return '';
              const extra = datExtra[idx];
              const pay = ricavoExtra(extra, settings) + getTrasfertaVal(g, settings);
              return pay > 0 ? `Guadagno extra: € ${fmtEur(pay)}` : '';
            },
          },
        },
      },
      scales: {
        x: {
          stacked: true,
          grid: { display: false },
          border: { display: false },
          ticks: {
            color: (ctx) => (isTodayArr[ctx.index] ? '#60a5fa' : '#94a3b8'),
            font: (ctx) => ({
              family: "Inter, sans-serif",
              size: 11,
              weight: isTodayArr[ctx.index] ? 'bold' : 'normal',
            }),
          },
        },
        y: {
          stacked: true,
          beginAtZero: true,
          max: adaptiveMax,
          border: { display: false },
          grid: { color: 'rgba(148, 163, 184, 0.06)' },
          ticks: {
            color: '#64748b',
            font: { family: "Inter, sans-serif", size: 10 },
            stepSize: 2,
            callback: (v) => `${v}h`,
          },
        },
      },
    };

    return {
      data: {
        labels,
        datasets: [
          {
            label: 'Ordinarie',
            data: datOrd,
            barPercentage: 0.68,
            categoryPercentage: 0.78,
            backgroundColor: (ctx: ScriptableContext<'bar'>) => {
              const idx = ctx.dataIndex;
              const { chart } = ctx;
              if (isFerieArr[idx]) {
                return makeVerticalGradient(chart.ctx, chart.chartArea, '#22d3ee', '#0891b2');
              }
              return isTodayArr[idx]
                ? makeVerticalGradient(chart.ctx, chart.chartArea, '#60a5fa', '#2563eb')
                : makeVerticalGradient(chart.ctx, chart.chartArea, 'rgba(59,130,246,0.9)', 'rgba(37,99,235,0.45)');
            },
            borderRadius: { topLeft: 6, topRight: 6, bottomLeft: 4, bottomRight: 4 },
            borderSkipped: false as const,
          },
          {
            label: 'Straordinarie',
            data: datExtra,
            barPercentage: 0.68,
            categoryPercentage: 0.78,
            backgroundColor: (ctx: ScriptableContext<'bar'>) => {
              const idx = ctx.dataIndex;
              const { chart } = ctx;
              return isTodayArr[idx]
                ? makeVerticalGradient(chart.ctx, chart.chartArea, '#fcd34d', '#d97706')
                : makeVerticalGradient(chart.ctx, chart.chartArea, '#fbbf24', '#b45309');
            },
            borderRadius: { topLeft: 6, topRight: 6, bottomLeft: 0, bottomRight: 0 },
            borderSkipped: false as const,
          },
        ],
      },
      options: opts,
      plugins: [recentOverlayPlugin],
    };
  }, [giorniByDate, settings]);

  return (
    <div className="h-[195px] w-full">
      <Bar data={data} options={options} plugins={plugins} />
    </div>
  );
};

// ─── 2. Monthly Daily Bar Chart ───
interface MonthlyBarChartProps {
  year: number;
  month: number;
  monthGiorni: Giorno[];
  settings: UserSettings;
}

export const MonthlyBarChart: React.FC<MonthlyBarChartProps> = ({
  year,
  month,
  monthGiorni,
  settings,
}) => {
  const { data, options, plugins } = useMemo(() => {
    const days = new Date(year, month, 0).getDate();
    const map = new Map<string, Giorno>();
    monthGiorni.forEach((g) => map.set(g.data, g));

    const labels: string[] = [];
    const isoList: string[] = [];
    const datOrd: number[] = [];
    const datExtra: number[] = [];
    const isFerieArr: boolean[] = [];
    let maxDayHours = Number(settings.ore_ordinarie || 8);

    for (let d = 1; d <= days; d++) {
      const iso = `${year}-${pad(month)}-${pad(d)}`;
      isoList.push(iso);
      const g = map.get(iso);
      const isFerie = Boolean(g?.is_ferie);
      const c = g
        ? calcExtra(g.ore_totali, g.is_sabato, g.is_ferie, settings)
        : { ordinarie: 0, straordinarie: 0 };
      labels.push(String(d));
      datOrd.push(c.ordinarie);
      datExtra.push(c.straordinarie);
      isFerieArr.push(isFerie);
      const tot = c.ordinarie + c.straordinarie;
      if (tot > maxDayHours) maxDayHours = tot;
    }

    const threshold = Number(settings.ore_ordinarie || 8);
    const yMax = Math.ceil(maxDayHours + 1);

    const thresholdLinePlugin: Plugin<'bar'> = {
      id: 'monthlyThresholdLine',
      afterDatasetsDraw(chart) {
        const { ctx, chartArea, scales } = chart;
        if (!chartArea || !scales.y || threshold <= 0) return;
        const yPos = scales.y.getPixelForValue(threshold);
        ctx.save();
        ctx.beginPath();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.lineWidth = 1;
        ctx.moveTo(chartArea.left, yPos);
        ctx.lineTo(chartArea.right, yPos);
        ctx.stroke();
        ctx.restore();
      },
    };

    const opts: ChartOptions<'bar'> = {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...TOOLTIP_THEME,
          callbacks: {
            title(items) {
              const idx = items[0]?.dataIndex ?? 0;
              const d = new Date(`${isoList[idx]}T12:00:00`);
              return d.toLocaleDateString('it-IT', {
                weekday: 'short',
                day: 'numeric',
                month: 'long',
              });
            },
            label(ctx) {
              const idx = ctx.dataIndex;
              const val = Number(ctx.raw);
              if (val === 0) return '';
              const isFerie = isFerieArr[idx];
              if (ctx.datasetIndex === 0) {
                return ` ${isFerie ? 'Ferie' : 'Ordinarie'}: ${fmtHours(val)}h`;
              }
              return ` Straordinarie: ${fmtHours(val)}h`;
            },
            footer(items) {
              const idx = items[0]?.dataIndex ?? 0;
              const g = map.get(isoList[idx]);
              if (!g) return 'Nessuna ora registrata';
              if (g.is_ferie) return 'Giorno di ferie';
              const extra = datExtra[idx];
              const trasf = getTrasfertaVal(g, settings);
              const totPay = ricavoExtra(extra, settings) + trasf;
              const totH = fmtHours(g.ore_totali);
              return totPay > 0
                ? `Totale: ${totH}h · +€ ${fmtEur(totPay)}`
                : `Totale: ${totH}h`;
            },
          },
        },
      },
      scales: {
        x: {
          stacked: true,
          border: { display: false },
          ticks: {
            color: '#64748b',
            font: { family: "Inter, sans-serif", size: 9 },
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 11,
          },
          grid: { display: false },
        },
        y: {
          stacked: true,
          beginAtZero: true,
          max: yMax,
          border: { display: false },
          ticks: {
            color: '#64748b',
            font: { family: "Inter, sans-serif", size: 10 },
            stepSize: 2,
            callback: (v) => `${v}h`,
          },
          grid: { color: 'rgba(148, 163, 184, 0.06)' },
        },
      },
    };

    return {
      data: {
        labels,
        datasets: [
          {
            label: 'Ordinarie',
            data: datOrd,
            barPercentage: 0.78,
            categoryPercentage: 0.85,
            backgroundColor: (ctx: ScriptableContext<'bar'>) => {
              const { chart } = ctx;
              if (isFerieArr[ctx.dataIndex]) {
                return makeVerticalGradient(chart.ctx, chart.chartArea, '#22d3ee', '#0891b2');
              }
              return makeVerticalGradient(chart.ctx, chart.chartArea, '#3b82f6', 'rgba(37, 99, 235, 0.45)');
            },
            borderRadius: 4,
            borderSkipped: false as const,
          },
          {
            label: 'Straordinarie',
            data: datExtra,
            barPercentage: 0.78,
            categoryPercentage: 0.85,
            backgroundColor: (ctx: ScriptableContext<'bar'>) => {
              const { chart } = ctx;
              return makeVerticalGradient(chart.ctx, chart.chartArea, '#fbbf24', '#d97706');
            },
            borderRadius: 4,
            borderSkipped: false as const,
          },
        ],
      },
      options: opts,
      plugins: [thresholdLinePlugin],
    };
  }, [year, month, monthGiorni, settings]);

  return (
    <div className="h-[195px] w-full">
      <Bar data={data} options={options} plugins={plugins} />
    </div>
  );
};

// ─── 3. Distribution Donut Chart with Center Total & Percentages ───
interface DistributionDonutChartProps {
  ordWork: number;
  extra: number;
  ferieHours: number;
}

export const DistributionDonutChart: React.FC<DistributionDonutChartProps> = ({
  ordWork,
  extra,
  ferieHours,
}) => {
  const totalHours = ordWork + extra + ferieHours;
  const hasData = totalHours > 0;

  const { data, options, legend } = useMemo(() => {
    const items = [
      { label: 'Ordinarie', val: ordWork, color: '#3b82f6' },
      { label: 'Straordinarie', val: extra, color: '#f59e0b' },
    ];
    if (ferieHours > 0) {
      items.push({ label: 'Ferie', val: ferieHours, color: '#06b6d4' });
    }

    const opts: ChartOptions<'doughnut'> = {
      responsive: true,
      maintainAspectRatio: true,
      cutout: '74%',
      plugins: {
        legend: { display: false },
        tooltip: {
          ...TOOLTIP_THEME,
          callbacks: {
            label(ctx) {
              if (!hasData) return ' Nessun dato';
              const val = Number(ctx.raw);
              const pct = totalHours > 0 ? Math.round((val / totalHours) * 100) : 0;
              return ` ${ctx.label}: ${fmtHours(val)}h (${pct}%)`;
            },
          },
        },
      },
    };

    return {
      data: {
        labels: hasData ? items.map((i) => i.label) : ['Nessun dato'],
        datasets: [
          {
            data: hasData ? items.map((i) => i.val) : [1],
            backgroundColor: hasData ? items.map((i) => i.color) : ['rgba(255,255,255,0.06)'],
            hoverOffset: hasData ? 4 : 0,
            borderWidth: 0,
            borderRadius: hasData ? 6 : 0,
            spacing: hasData ? 3 : 0,
          },
        ],
      },
      options: opts,
      legend: items,
    };
  }, [ordWork, extra, ferieHours, hasData, totalHours]);

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-4 py-1 flex-1 min-w-0">
      <div className="relative h-[126px] w-[126px] shrink-0">
        <Doughnut data={data} options={options} />
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-num text-base font-bold text-white leading-none">
            {fmtHours(totalHours)}h
          </span>
          <span className="text-[10px] text-slate-400 mt-1">Totale</span>
        </div>
      </div>

      <div className="flex-1 basis-[150px] min-w-0 space-y-2.5">
        {legend.map((item) => {
          const pct = totalHours > 0 ? Math.round((item.val / totalHours) * 100) : 0;
          return (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs gap-2">
                <div className="flex items-center gap-2 text-slate-300 min-w-0">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="truncate">{item.label}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 font-num">
                  <span className="font-bold text-white">{fmtHours(item.val)}h</span>
                  <span className="text-[10px] text-slate-400 w-7 text-right">{pct}%</span>
                </div>
              </div>
              <div className="h-1 rounded-full bg-app overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${pct}%`, backgroundColor: item.color }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ─── 4. Annual Stacked Earnings Chart (Straordinari + Trasferte + Media line) ───
interface AnnualEarningsChartProps {
  yearGiorni: Giorno[];
  settings: UserSettings;
}

export const AnnualEarningsChart: React.FC<AnnualEarningsChartProps> = ({
  yearGiorni,
  settings,
}) => {
  const { data, options, plugins, avgActive } = useMemo(() => {
    const monthlyExtra = new Array<number>(12).fill(0);
    const monthlyTrasf = new Array<number>(12).fill(0);
    const tariffa = Number(settings.tariffa_straordinario ?? 12);

    yearGiorni.forEach((g) => {
      const mIdx = g.mese - 1;
      if (mIdx >= 0 && mIdx < 12 && !g.is_ferie) {
        const c = calcExtra(g.ore_totali, g.is_sabato, false, settings);
        const trasf = getTrasfertaVal(g, settings);
        monthlyExtra[mIdx] += c.straordinarie * tariffa;
        monthlyTrasf[mIdx] += trasf;
      }
    });

    const totals = monthlyExtra.map((v, i) => v + monthlyTrasf[i]);
    const activeTotals = totals.filter((v) => v > 0);
    const avg =
      activeTotals.length > 0
        ? activeTotals.reduce((a, b) => a + b, 0) / activeTotals.length
        : 0;

    const averageLinePlugin: Plugin<'bar'> = {
      id: 'annualAvgLine',
      afterDatasetsDraw(chart) {
        const { ctx, chartArea, scales } = chart;
        if (!chartArea || !scales.y || avg <= 0) return;
        const yPos = scales.y.getPixelForValue(avg);
        if (yPos < chartArea.top || yPos > chartArea.bottom) return;

        ctx.save();
        ctx.beginPath();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)';
        ctx.lineWidth = 1.25;
        ctx.moveTo(chartArea.left, yPos);
        ctx.lineTo(chartArea.right, yPos);
        ctx.stroke();

        ctx.fillStyle = '#fbbf24';
        ctx.font = "600 10px Inter, sans-serif";
        ctx.textAlign = 'right';
        ctx.fillText(`Media €${Math.round(avg)}`, chartArea.right - 2, yPos - 5);
        ctx.restore();
      },
    };

    const opts: ChartOptions<'bar'> = {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...TOOLTIP_THEME,
          callbacks: {
            label(ctx) {
              const val = Number(ctx.raw);
              if (val === 0) return '';
              return ` ${ctx.dataset.label}: € ${fmtEur(val)}`;
            },
            footer(items) {
              const idx = items[0]?.dataIndex ?? 0;
              const tot = totals[idx];
              return tot > 0 ? `Totale mese: € ${fmtEur(tot)}` : 'Nessun guadagno registrato';
            },
          },
        },
      },
      scales: {
        y: {
          stacked: true,
          beginAtZero: true,
          border: { display: false },
          grid: { color: 'rgba(148, 163, 184, 0.06)' },
          ticks: {
            color: '#64748b',
            font: { family: "Inter, sans-serif", size: 10 },
            callback: (v) => `€${v}`,
          },
        },
        x: {
          stacked: true,
          border: { display: false },
          grid: { display: false },
          ticks: { color: '#94a3b8', font: { family: "Inter, sans-serif", size: 11 } },
        },
      },
    };

    return {
      data: {
        labels: MONTHS_SHORT_IT,
        datasets: [
          {
            label: 'Straordinari',
            data: monthlyExtra,
            barPercentage: 0.65,
            backgroundColor: (ctx: ScriptableContext<'bar'>) =>
              makeVerticalGradient(ctx.chart.ctx, ctx.chart.chartArea, '#34d399', '#059669'),
            borderRadius: 5,
            borderSkipped: false as const,
          },
          {
            label: 'Trasferte',
            data: monthlyTrasf,
            barPercentage: 0.65,
            backgroundColor: (ctx: ScriptableContext<'bar'>) =>
              makeVerticalGradient(ctx.chart.ctx, ctx.chart.chartArea, '#60a5fa', '#2563eb'),
            borderRadius: 5,
            borderSkipped: false as const,
          },
        ],
      },
      options: opts,
      plugins: [averageLinePlugin],
      avgActive: avg,
    };
  }, [yearGiorni, settings]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex items-center gap-3.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            Straordinari
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
            Trasferte
          </span>
        </div>
        {avgActive > 0 && (
          <span className="font-num text-amber-400">
            Media attiva: € {fmtEur(avgActive)}/mese
          </span>
        )}
      </div>
      <div className="h-[220px] w-full">
        <Bar data={data} options={options} plugins={plugins} />
      </div>
    </div>
  );
};
