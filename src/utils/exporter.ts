import type { Giorno, Pagamento, UserSettings } from '../types/htracker';
import {
  calcExtra,
  cleanNote,
  fmtEur,
  fmtHours,
  formatItalianDate,
  getTrasfertaVal,
  isFerieConteggiata,
  MONTHS_IT,
  ricavoExtra,
} from './calculations';

export type ExportPeriod = 'current' | 'last' | 'year' | 'all';
export type ExportFormat = 'pdf' | 'csv' | 'json';

export function filterGiorniByPeriod(
  giorni: Giorno[],
  periodo: ExportPeriod,
  refYear: number,
  refMonth: number
): { targetDays: Giorno[]; labelPeriodo: string } {
  let labelPeriodo = '';
  let targetDays: Giorno[] = [];

  if (periodo === 'current') {
    labelPeriodo = `${MONTHS_IT[refMonth - 1].toUpperCase()} ${refYear}`;
    targetDays = giorni.filter((g) => g.anno === refYear && g.mese === refMonth);
  } else if (periodo === 'last') {
    const prevM = refMonth === 1 ? 12 : refMonth - 1;
    const prevY = refMonth === 1 ? refYear - 1 : refYear;
    labelPeriodo = `${MONTHS_IT[prevM - 1].toUpperCase()} ${prevY}`;
    targetDays = giorni.filter((g) => g.anno === prevY && g.mese === prevM);
  } else if (periodo === 'year') {
    labelPeriodo = `ANNO ${refYear}`;
    targetDays = giorni.filter((g) => g.anno === refYear);
  } else {
    labelPeriodo = 'STORICO COMPLETO';
    targetDays = giorni.slice();
  }

  targetDays.sort((a, b) => b.data.localeCompare(a.data));
  return { targetDays, labelPeriodo };
}

export function buildCsvBlob(
  giorni: Giorno[],
  settings: UserSettings,
  labelPeriodo: string
): { blob: Blob; fileName: string } {
  const header = 'Data,Giorno,Tipo,Ore,Extra,Trasferta,Destinazione,Note\n';
  const lines = giorni.map((g) => {
    const d = new Date(`${g.data}T12:00:00`);
    const weekday = d.toLocaleDateString('it-IT', { weekday: 'short' }).toUpperCase();
    const c = calcExtra(g.ore_totali, g.is_sabato, g.is_ferie, settings, g.data);
    const note = cleanNote(g.note).replace(/"/g, '""');
    return [
      g.data,
      weekday,
      g.is_ferie ? 'FERIE' : 'LAVORO',
      g.is_ferie && !isFerieConteggiata(g) ? 0 : g.ore_totali,
      c.straordinarie,
      g.is_trasferta ? 'SI' : 'NO',
      g.is_trasferta ? g.tariffa_trasferta || 'italia' : '',
      `"${note}"`,
    ].join(',');
  });

  // UTF-8 BOM for flawless Excel opening on Windows & macOS
  const csvContent = '\uFEFF' + header + lines.join('\n');
  const fileName = `hTracker_Report_${labelPeriodo.replace(/\s+/g, '_')}.csv`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  return { blob, fileName };
}

export async function buildPdfBlob(
  giorni: Giorno[],
  settings: UserSettings,
  labelPeriodo: string
): Promise<{ blob: Blob; fileName: string }> {
  // jsPDF is ~600 KB: load it only when a PDF is actually requested
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const fullName =
    `${settings.full_nome || ''} ${settings.cognome_utente || ''}`.trim() ||
    settings.nome_utente ||
    'Utente hTracker';

  // Header band
  doc.setFillColor(11, 15, 26);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('hTracker — Report Ore Lavorative', 14, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  doc.text(`Collaboratore: ${fullName.toUpperCase()}`, 14, 23);
  doc.setTextColor(96, 165, 250);
  doc.text(`Periodo: ${labelPeriodo}`, 14, 29);

  let totOre = 0;
  let totExtra = 0;
  let totExtraEur = 0;
  let totTrasfEur = 0;
  let totFerie = 0;

  const rows = giorni.map((g) => {
    const c = calcExtra(g.ore_totali, g.is_sabato, g.is_ferie, settings, g.data);
    const trasfVal = getTrasfertaVal(g, settings);
    if (g.is_ferie) {
      if (isFerieConteggiata(g)) totFerie++;
      totOre += c.ordinarie;
    } else {
      totOre += g.ore_totali;
      totExtra += c.straordinarie;
      totExtraEur += ricavoExtra(c.straordinarie, settings, g.data);
      totTrasfEur += trasfVal;
    }
    return [
      formatItalianDate(g.data),
      g.is_ferie ? 'FERIE' : g.is_sabato ? 'Sabato' : 'Lavoro',
      `${fmtHours(g.is_ferie ? c.ordinarie : g.ore_totali)}h`,
      c.straordinarie > 0 ? `+${fmtHours(c.straordinarie)}h` : '—',
      g.is_trasferta ? `${(g.tariffa_trasferta || 'italia').toUpperCase()} (€${fmtEur(trasfVal)})` : '—',
      cleanNote(g.note) || '—',
    ];
  });

  autoTable(doc, {
    startY: 40,
    head: [['DATA', 'TIPO', 'ORE', 'EXTRA', 'TRASFERTA', 'NOTE']],
    body: rows.length > 0 ? rows : [['—', 'Nessun record nel periodo', '—', '—', '—', '—']],
    theme: 'grid',
    headStyles: {
      fillColor: [30, 45, 71],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 9,
    },
    bodyStyles: {
      fontSize: 9,
      textColor: [30, 41, 59],
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 60;
  const summaryY = Math.min(265, finalY + 10);

  doc.setFillColor(241, 245, 249);
  doc.roundedRect(14, summaryY, 182, 22, 3, 3, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Ore Totali: ${fmtHours(totOre)}h   |   Straordinari: ${fmtHours(totExtra)}h (€ ${fmtEur(totExtraEur)})   |   Ferie: ${totFerie} gg`,
    19,
    summaryY + 9
  );
  doc.setTextColor(16, 185, 129);
  doc.text(
    `Indennità Trasferta: € ${fmtEur(totTrasfEur)}   |   Totale Extra + Trasferte: € ${fmtEur(totExtraEur + totTrasfEur)}`,
    19,
    summaryY + 16
  );

  const fileName = `hTracker_Report_${labelPeriodo.replace(/\s+/g, '_')}.pdf`;
  const blob = doc.output('blob');
  return { blob, fileName };
}

export function buildJsonBackupBlob(
  giorni: Giorno[],
  pagamenti: Pagamento[],
  settings: UserSettings,
  obiettivi: number[]
): { blob: Blob; fileName: string } {
  const payload = {
    app: 'hTracker',
    version: '2.0',
    exportedAt: new Date().toISOString(),
    settings,
    obiettivi,
    giorni: giorni.map((g) => ({
      data: g.data,
      ore_totali: g.ore_totali,
      is_sabato: g.is_sabato,
      note: g.note,
      is_trasferta: g.is_trasferta,
      tariffa_trasferta: g.tariffa_trasferta,
      is_ferie: g.is_ferie,
    })),
    pagamenti: pagamenti.map((p) => ({
      data: p.data,
      importo: p.importo,
      note: p.note,
    })),
  };

  const today = new Date().toISOString().slice(0, 10);
  const fileName = `hTracker_Backup_${today}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  return { blob, fileName };
}

export function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function shareOrDownloadReport(
  blob: Blob,
  fileName: string,
  title: string,
  text: string,
  preferShare: boolean
): Promise<'shared' | 'downloaded'> {
  if (preferShare && typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
    const file = new File([blob], fileName, { type: blob.type });
    try {
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ title, text, files: [file] });
        return 'shared';
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return 'shared';
      }
    }
  }
  triggerBlobDownload(blob, fileName);
  return 'downloaded';
}
