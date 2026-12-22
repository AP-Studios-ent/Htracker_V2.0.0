import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Share2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { HoursInput } from './HoursInput';
import type { RateChangeScope } from '../firebase/useHTrackerData';
import type {
  Giorno,
  GiornoInput,
  Pagamento,
  PagamentoInput,
  ParsedImportResult,
  TariffaTrasferta,
  UserSettings,
} from '../types/htracker';
import {
  calcExtra,
  getTrasfertaVal,
  fmtEur,
  fmtHours,
  formatItalianDate,
  getTodayISO,
  ricavoExtra,
} from '../utils/calculations';
import {
  buildCsvBlob,
  buildJsonBackupBlob,
  buildPdfBlob,
  filterGiorniByPeriod,
  shareOrDownloadReport,
  type ExportFormat,
  type ExportPeriod,
} from '../utils/exporter';
import { parseImportFileContent } from '../utils/importer';

// ─── Reusable Modal Shell ───
interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({ open, onClose, title, children }) => {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-md sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md sheet-safe overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-surface border-t sm:border border-line px-6 pt-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1 rounded-full bg-white/20 mx-auto mb-4" />
        <div className="flex items-center justify-between mb-5">
          <h3 className="font-display text-xl font-bold text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi finestra"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

// ─── Confirm Dialog ───
interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Conferma',
  danger = true,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 backdrop-blur-md p-overlay"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-surface border border-line p-6 shadow-2xl text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-display text-lg font-bold text-white mb-2">{title}</h3>
        <p className="text-sm text-slate-400 leading-relaxed mb-6">{message}</p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 min-h-[44px] rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-sm font-semibold text-slate-200 transition-colors cursor-pointer"
          >
            Annulla
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`flex-1 min-h-[44px] rounded-xl text-sm font-semibold text-white transition-colors cursor-pointer ${
              danger
                ? 'bg-red-600 hover:bg-red-500'
                : 'bg-blue-600 hover:bg-blue-500'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── Edit Day Modal ───
interface EditDayModalProps {
  giorno: Giorno | null;
  settings: UserSettings;
  onClose: () => void;
  onSave: (input: GiornoInput, previousDateIso: string) => Promise<void>;
  onDelete: (dateIso: string) => void;
}

export const EditDayModal: React.FC<EditDayModalProps> = ({
  giorno,
  settings,
  onClose,
  onSave,
  onDelete,
}) => {
  const [data, setData] = useState('');
  const [ore, setOre] = useState('8');
  const [isFerie, setIsFerie] = useState(false);
  const [isTrasferta, setIsTrasferta] = useState(false);
  const [tariffa, setTariffa] = useState<TariffaTrasferta>('italia');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!giorno) return;
    setData(giorno.data);
    setOre(String(giorno.ore_totali));
    setIsFerie(giorno.is_ferie);
    setIsTrasferta(giorno.is_trasferta);
    setTariffa(giorno.tariffa_trasferta || 'italia');
    setNote(giorno.note || '');
  }, [giorno]);

  if (!giorno) return null;

  const parsedOre = parseFloat(ore) || 0;
  const isSabato = data ? new Date(`${data}T12:00:00`).getDay() === 6 : false;
  const calc = calcExtra(isFerie ? settings.ore_ordinarie : parsedOre, isSabato, isFerie, settings, data);
  const trasfPay =
    !isFerie && isTrasferta
      ? getTrasfertaVal(
          { is_trasferta: true, is_ferie: false, tariffa_trasferta: tariffa, data },
          settings
        )
      : 0;
  const estPay = ricavoExtra(calc.straordinarie, settings, data) + trasfPay;

  const handleSave = async () => {
    if (!data) return;
    setSaving(true);
    try {
      await onSave(
        {
          data,
          ore_totali: isFerie ? settings.ore_ordinarie : parsedOre,
          is_ferie: isFerie,
          is_trasferta: isFerie ? false : isTrasferta,
          tariffa_trasferta: isFerie || !isTrasferta ? '' : tariffa || 'italia',
          note,
        },
        giorno.data
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell open={Boolean(giorno)} onClose={onClose} title="Gestione Giorno">
      <div className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Data</label>
          <input
            type="date"
            value={data}
            onChange={(e) => setData(e.target.value)}
            className="w-full min-h-[46px] rounded-xl bg-app border border-line px-3.5 text-sm text-white focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between py-2 border-b border-line">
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
                setOre(String(settings.ore_ordinarie));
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
          <>
            <HoursInput id="edit-hours-input" value={ore} onChange={setOre} />

            <div className="flex items-center justify-between py-2 border-b border-line">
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

            {isTrasferta && (
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">
                  Destinazione Trasferta
                </label>
                <select
                  value={tariffa || 'italia'}
                  onChange={(e) => setTariffa(e.target.value as TariffaTrasferta)}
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
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Note</label>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Es. cantiere, lavoro da remoto…"
            className="w-full rounded-xl bg-app border border-line p-3.5 text-sm text-white focus:border-blue-500 focus:outline-none resize-none"
          />
        </div>

        {/* Live calculation summary */}
        <div className="rounded-xl bg-app border border-line px-4 py-3 flex items-center justify-between text-xs">
          <span className="text-slate-400">
            Ord. <strong className="font-num text-blue-400">{fmtHours(calc.ordinarie)}h</strong> · Extra{' '}
            <strong className="font-num text-amber-400">{fmtHours(calc.straordinarie)}h</strong>
          </span>
          <span className="font-num font-bold text-emerald-400">€ {fmtEur(estPay)}</span>
        </div>

        <div className="flex gap-2.5 pt-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="flex-[2] min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Salvataggio…' : 'Salva Modifiche'}
          </button>
          <button
            type="button"
            onClick={() => onDelete(giorno.data)}
            aria-label="Elimina giorno"
            className="min-h-[46px] px-4 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-400 flex items-center justify-center transition-colors cursor-pointer"
          >
            <Trash2 className="h-5 w-5" />
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

// ─── Payment Modal (new payment, or edit when `pagamento` is given) ───
interface PaymentModalProps {
  open: boolean;
  pagamento?: Pagamento | null;
  onClose: () => void;
  onSubmit: (p: PagamentoInput) => Promise<void>;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
  open,
  pagamento = null,
  onClose,
  onSubmit,
}) => {
  const isEdit = Boolean(pagamento);
  const [data, setData] = useState(getTodayISO());
  const [importo, setImporto] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setData(pagamento ? pagamento.data.slice(0, 10) : getTodayISO());
      setImporto(pagamento ? String(pagamento.importo) : '');
      setNote(pagamento ? pagamento.note : '');
    }
  }, [open, pagamento]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(importo.replace(',', '.'));
    if (!data || Number.isNaN(val) || val <= 0) return;
    setSaving(true);
    try {
      await onSubmit({ data, importo: val, note });
      onClose();
    } catch {
      // The caller already showed the error: keep the form open with what was typed
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell open={open} onClose={onClose} title={isEdit ? 'Modifica Pagamento' : 'Registra Pagamento'}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Data Pagamento</label>
          <input
            type="date"
            required
            value={data}
            onChange={(e) => setData(e.target.value)}
            className="w-full min-h-[46px] rounded-xl bg-app border border-line px-3.5 text-sm text-white focus:border-blue-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Importo (€)</label>
          <input
            type="number"
            step="0.01"
            min="0.01"
            required
            placeholder="150.00"
            value={importo}
            onChange={(e) => setImporto(e.target.value)}
            className="w-full min-h-[46px] rounded-xl bg-app border border-line px-3.5 text-base font-num text-white focus:border-blue-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Note</label>
          <input
            type="text"
            maxLength={300}
            placeholder="Es. bonifico luglio"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full min-h-[46px] rounded-xl bg-app border border-line px-3.5 text-sm text-white focus:border-blue-500 focus:outline-none"
          />
        </div>
        <div className="flex gap-2.5 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60"
          >
            {isEdit
              ? saving
                ? 'Salvataggio…'
                : 'Salva Modifiche'
              : saving
                ? 'Registrazione…'
                : 'Aggiungi Pagamento'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[46px] rounded-xl bg-surface-2 hover:bg-surface-3 text-slate-200 font-semibold text-sm transition-colors cursor-pointer"
          >
            Annulla
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

// ─── Export Modal (PDF / Excel CSV / Full JSON Backup) ───
interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  giorni: Giorno[];
  pagamenti: Pagamento[];
  settings: UserSettings;
  obiettivi: number[];
  curYear: number;
  curMonth: number;
  onToast: (msg: string, isErr?: boolean) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  giorni,
  pagamenti,
  settings,
  obiettivi,
  curYear,
  curMonth,
  onToast,
}) => {
  const [periodo, setPeriodo] = useState<ExportPeriod>('current');
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [busy, setBusy] = useState(false);

  const canWebShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleExport = async (preferShare: boolean) => {
    setBusy(true);
    try {
      let blob: Blob;
      let fileName: string;
      let title = 'Report hTracker';

      if (format === 'json') {
        const res = buildJsonBackupBlob(giorni, pagamenti, settings, obiettivi);
        blob = res.blob;
        fileName = res.fileName;
        title = 'Backup Completo hTracker';
      } else {
        const { targetDays, labelPeriodo } = filterGiorniByPeriod(
          giorni,
          periodo,
          curYear,
          curMonth
        );
        title = `Report hTracker — ${labelPeriodo}`;
        if (format === 'pdf') {
          const res = await buildPdfBlob(targetDays, settings, labelPeriodo);
          blob = res.blob;
          fileName = res.fileName;
        } else {
          const res = buildCsvBlob(targetDays, settings, labelPeriodo);
          blob = res.blob;
          fileName = res.fileName;
        }
      }

      const mode = await shareOrDownloadReport(
        blob,
        fileName,
        title,
        `In allegato il file ${fileName} generato con hTracker.`,
        preferShare
      );
      onToast(mode === 'shared' ? 'Report pronto per la condivisione' : `Scaricato ${fileName}`);
      onClose();
    } catch {
      onToast('Errore durante la generazione del report', true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell open={open} onClose={onClose} title="Esporta Report e Backup">
      <div className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Formato file</label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'pdf', label: 'PDF', sub: 'Stampa', icon: FileText },
                { id: 'csv', label: 'CSV', sub: 'Excel', icon: FileSpreadsheet },
                { id: 'json', label: 'Backup', sub: 'Tutto JSON', icon: FileJson },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = format === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFormat(opt.id)}
                  className={`min-h-[64px] flex flex-col items-center justify-center gap-1 rounded-xl border p-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-600/20 border-blue-500 text-white'
                      : 'bg-app border-line text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{opt.label}</span>
                  <span className="text-[10px] font-normal opacity-75">{opt.sub}</span>
                </button>
              );
            })}
          </div>
        </div>

        {format !== 'json' && (
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              Periodo da includere
            </label>
            <select
              value={periodo}
              onChange={(e) => setPeriodo(e.target.value as ExportPeriod)}
              className="w-full min-h-[46px] rounded-xl bg-app border border-line px-3.5 text-sm text-white focus:border-blue-500 focus:outline-none"
            >
              <option value="current">Mese visualizzato</option>
              <option value="last">Mese precedente</option>
              <option value="year">Tutto l&apos;anno ({curYear})</option>
              <option value="all">Storico completo ({giorni.length} giorni)</option>
            </select>
          </div>
        )}

        {format === 'json' && (
          <p className="text-xs text-slate-400 bg-app border border-line rounded-xl p-3.5 leading-relaxed">
            Il backup JSON include tutti i <strong className="text-white">{giorni.length} giorni</strong>,{' '}
            <strong className="text-white">{pagamenti.length} pagamenti</strong>, tariffe e obiettivi
            mensili, pronto per essere re-importato in qualsiasi momento.
          </p>
        )}

        <div className="space-y-2.5 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleExport(false)}
            className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            <span>{busy ? 'Generazione…' : 'Genera e Scarica'}</span>
          </button>

          {canWebShare && (
            <button
              type="button"
              disabled={busy}
              onClick={() => handleExport(true)}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-slate-200 font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              <Share2 className="h-4 w-4 text-blue-400" />
              <span>Condividi / Invia via Email</span>
            </button>
          )}
        </div>
      </div>
    </ModalShell>
  );
};

// ─── Import Data Modal (Unified hTracker_migrazione.csv, Google Sheets CSV & JSON Backup) ───
interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  welcomeMode?: boolean;
  onSkipWelcome?: () => void;
  onImport: (
    parsed: ParsedImportResult,
    onProgress: (done: number, total: number) => void
  ) => Promise<void>;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  open,
  onClose,
  welcomeMode = false,
  onSkipWelcome,
  onImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pasteMode, setPasteMode] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<ParsedImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const reset = () => {
    setPasteMode(false);
    setDragging(false);
    setRawText('');
    setFileName('');
    setParsed(null);
    setError(null);
    setImporting(false);
    setProgress(null);
  };

  useEffect(() => {
    if (!open) reset();
  }, [open]);

  const analyzeContent = (text: string, label: string) => {
    setError(null);
    try {
      const res = parseImportFileContent(text);
      setParsed(res);
      setFileName(label);
    } catch (err) {
      setParsed(null);
      setError(err instanceof Error ? err.message : 'Formato file non riconosciuto.');
    }
  };

  const readFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      analyzeContent(content, file.name);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    readFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) readFile(file);
  };

  const handleConfirmImport = async () => {
    if (!parsed) return;
    setImporting(true);
    setError(null);
    try {
      await onImport(parsed, (done, total) => setProgress({ done, total }));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore durante la sincronizzazione cloud.');
    } finally {
      setImporting(false);
    }
  };

  const settingsCount = parsed?.settings ? Object.keys(parsed.settings).length : 0;
  const hasGoals = Boolean(parsed?.obiettivi && parsed.obiettivi.length === 12);

  return (
    <ModalShell
      open={open}
      onClose={welcomeMode && onSkipWelcome ? onSkipWelcome : onClose}
      title={welcomeMode ? 'Benvenuto nel nuovo hTracker' : 'Importa Dati Esistenti'}
    >
      <div className="space-y-4">
        {welcomeMode ? (
          <div className="rounded-2xl bg-gradient-to-br from-blue-600/15 to-emerald-500/10 border border-blue-500/25 p-3.5 text-xs text-slate-300 leading-relaxed">
            Hai scaricato <code className="text-emerald-300 font-semibold">hTracker_migrazione.csv</code>{' '}
            dalla vecchia app? Selezionalo qui sotto per trasferire in un attimo{' '}
            <strong className="text-white">giorni, pagamenti, tariffe e obiettivi mensili</strong> nel
            tuo account cloud.
          </div>
        ) : (
          <p className="text-xs text-slate-400 leading-relaxed">
            Carica <code className="text-emerald-400 font-semibold">hTracker_migrazione.csv</code>{' '}
            (migrazione completa dalla vecchia app), un CSV di Google Sheets (
            <code className="text-blue-400">giorni</code> o{' '}
            <code className="text-blue-400">pagamenti</code>) oppure un backup{' '}
            <strong className="text-slate-200">.JSON</strong>.
          </p>
        )}

        {/* Mode toggle */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-app border border-line">
          <button
            type="button"
            onClick={() => setPasteMode(false)}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              !pasteMode ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Carica File
          </button>
          <button
            type="button"
            onClick={() => setPasteMode(true)}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              pasteMode ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Incolla CSV / JSON
          </button>
        </div>

        {!pasteMode ? (
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,.json,text/csv,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={`w-full min-h-[120px] rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-2 p-4 text-center transition-colors cursor-pointer ${
                dragging
                  ? 'border-emerald-400 bg-emerald-500/10'
                  : 'border-line hover:border-blue-500/60 bg-app/60'
              }`}
            >
              <div className="h-10 w-10 rounded-xl bg-blue-500/15 text-blue-400 flex items-center justify-center">
                <Upload className="h-5 w-5" />
              </div>
              <span className="text-sm font-semibold text-white">
                {fileName || 'Seleziona hTracker_migrazione.csv'}
              </span>
              <span className="text-[11px] text-slate-400">
                Tocca per scegliere il file o trascinalo qui (CSV / JSON)
              </span>
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Incolla qui il contenuto di hTracker_migrazione.csv o di un backup JSON…"
              className="w-full rounded-xl bg-app border border-line p-3 text-xs font-num text-slate-200 focus:border-blue-500 focus:outline-none resize-none"
            />
            <button
              type="button"
              onClick={() => analyzeContent(rawText, 'Testo incollato')}
              disabled={!rawText.trim()}
              className="w-full min-h-[42px] rounded-xl bg-surface-2 hover:bg-surface-3 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              Analizza Dati
            </button>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl bg-red-500/10 border border-red-500/30 p-3.5 text-xs text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {parsed && (
          <div className="rounded-2xl bg-app border border-emerald-500/35 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  {parsed.kind === 'migrazione_csv'
                    ? 'Pacchetto migrazione riconosciuto'
                    : 'Anteprima pronta per il Cloud'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              {parsed.giorni.length > 0 && (
                <div className="rounded-xl bg-surface border border-line p-2.5">
                  <div className="text-slate-400">Giorni</div>
                  <div className="font-num text-base font-bold text-white mt-0.5">
                    {parsed.giorni.length}
                  </div>
                </div>
              )}
              {parsed.pagamenti.length > 0 && (
                <div className="rounded-xl bg-surface border border-line p-2.5">
                  <div className="text-slate-400">Pagamenti</div>
                  <div className="font-num text-base font-bold text-emerald-400 mt-0.5">
                    {parsed.pagamenti.length}
                  </div>
                </div>
              )}
              {settingsCount > 0 && (
                <div className="rounded-xl bg-surface border border-line p-2.5">
                  <div className="text-slate-400">Impostazioni</div>
                  <div className="text-xs font-semibold text-blue-400 mt-1">
                    {settingsCount} parametri
                  </div>
                </div>
              )}
              {hasGoals && (
                <div className="rounded-xl bg-surface border border-line p-2.5">
                  <div className="text-slate-400">Obiettivi</div>
                  <div className="text-xs font-semibold text-amber-400 mt-1">
                    12 mesi inclusi
                  </div>
                </div>
              )}
              {parsed.dateRange && (
                <div className="col-span-2 pt-1">
                  <div className="text-slate-400">Periodo coperto</div>
                  <div className="font-num text-xs font-semibold text-slate-200 mt-0.5">
                    {formatItalianDate(parsed.dateRange.min)} →{' '}
                    {formatItalianDate(parsed.dateRange.max)}
                  </div>
                </div>
              )}
            </div>

            {parsed.warnings.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-line">
                {parsed.warnings.map((w, i) => (
                  <p key={i} className="text-[11px] text-amber-300/90 leading-relaxed">
                    • {w}
                  </p>
                ))}
              </div>
            )}

            {progress && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-[11px] text-slate-300 font-num">
                  <span>Sincronizzazione Firestore…</span>
                  <span>
                    {progress.done}/{progress.total}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-surface-2 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-200"
                    style={{
                      width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={importing}
              onClick={handleConfirmImport}
              className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              {importing
                ? 'Trasferimento dati nel Cloud…'
                : parsed.kind === 'migrazione_csv' || parsed.kind === 'json_backup'
                  ? 'Importa tutto nel Cloud'
                  : `Importa ${parsed.giorni.length || parsed.pagamenti.length} record nel Cloud`}
            </button>
          </div>
        )}

        {welcomeMode && onSkipWelcome && !importing && (
          <button
            type="button"
            onClick={onSkipWelcome}
            className="w-full min-h-[42px] rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer"
          >
            Inizia da zero (potrai sempre importare dalle Impostazioni)
          </button>
        )}
      </div>
    </ModalShell>
  );
};


// ─── Rate change scope: retroactive or from a date ───
interface RateScopeModalProps {
  open: boolean;
  changes: { label: string; from: string; to: string }[];
  onCancel: () => void;
  onConfirm: (scope: RateChangeScope) => void;
}

export const RateScopeModal: React.FC<RateScopeModalProps> = ({
  open,
  changes,
  onCancel,
  onConfirm,
}) => {
  const [mode, setMode] = useState<'dal' | 'retroattivo'>('dal');
  const [dal, setDal] = useState(() => getTodayISO().slice(0, 8) + '01');

  useEffect(() => {
    if (open) {
      setMode('dal');
      setDal(getTodayISO().slice(0, 8) + '01');
    }
  }, [open]);

  const options = [
    {
      id: 'dal' as const,
      title: 'Da una data in poi',
      desc: 'I giorni precedenti restano calcolati con le tariffe vecchie.',
    },
    {
      id: 'retroattivo' as const,
      title: 'Retroattivo su tutto lo storico',
      desc: 'Ricalcola anche tutti i mesi passati con le nuove tariffe.',
    },
  ];

  return (
    <ModalShell open={open} onClose={onCancel} title="Applica le nuove tariffe">
      <div className="space-y-4">
        <ul className="rounded-xl bg-app border border-line divide-y divide-line text-sm">
          {changes.map((c) => (
            <li key={c.label} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <span className="text-slate-300">{c.label}</span>
              <span className="font-num text-slate-400">
                {c.from} <span className="text-slate-600">→</span>{' '}
                <strong className="text-white">{c.to}</strong>
              </span>
            </li>
          ))}
        </ul>

        <div role="radiogroup" aria-label="Da quando applicare" className="space-y-2">
          {options.map((o) => {
            const active = mode === o.id;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setMode(o.id)}
                className={`w-full text-left rounded-xl border px-4 py-3 transition-colors cursor-pointer ${
                  active ? 'border-blue-500 bg-blue-500/10' : 'border-line bg-app hover:border-line-strong'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`h-4 w-4 rounded-full border-2 shrink-0 ${
                      active ? 'border-blue-500 bg-blue-500 shadow-[inset_0_0_0_2px_var(--color-app)]' : 'border-slate-500'
                    }`}
                  />
                  <span className="text-sm font-semibold text-white">{o.title}</span>
                </div>
                <p className="text-xs text-slate-400 mt-1 ml-6.5">{o.desc}</p>
              </button>
            );
          })}
        </div>

        {mode === 'dal' && (
          <div>
            <label htmlFor="rate-from-date" className="block text-xs font-medium text-slate-400 mb-1.5">
              Valide dal
            </label>
            <input
              id="rate-from-date"
              type="date"
              value={dal}
              onChange={(e) => setDal(e.target.value)}
              className="w-full h-12 rounded-xl bg-app border border-line px-3.5 text-sm text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
        )}

        <div className="flex gap-3 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 h-12 rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-sm font-semibold text-slate-200 transition-colors cursor-pointer"
          >
            Annulla
          </button>
          <button
            type="button"
            disabled={mode === 'dal' && dal.length !== 10}
            onClick={() => onConfirm(mode === 'dal' ? { mode: 'dal', dal } : { mode: 'retroattivo' })}
            className="flex-1 h-12 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            Salva
          </button>
        </div>
      </div>
    </ModalShell>
  );
};
