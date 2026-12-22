import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarPlus,
  Download,
  Info,
  LayoutDashboard,
  Upload,
  UserRound,
  WifiOff,
} from 'lucide-react';
import { useHTrackerData, type RateChangeScope } from './firebase/useHTrackerData';
import { hasUnsyncedWrites, type SaveOutcome } from './firebase/offlineStore';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import type {
  AppTab,
  Giorno,
  GiornoInput,
  Pagamento,
  PagamentoInput,
  ParsedImportResult,
  UserSettings,
} from './types/htracker';
import { APP_VERSION, formatItalianDate, getInitials, getTodayISO } from './utils/calculations';
import { BrandLogo } from './components/BrandLogo';
import { DayConflictModal } from './components/DayConflictModal';
import { LoadErrorScreen } from './components/LoadErrorScreen';
import { LoginScreen } from './components/LoginScreen';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SyncStatus } from './components/SyncStatus';
import {
  PaymentModal,
  ConfirmModal,
  EditDayModal,
  ExportModal,
  ImportModal,
} from './components/Modals';
import { DashboardView } from './views/DashboardView';
import { AddDayView } from './views/AddDayView';
import { DiaryView } from './views/DiaryView';
import { AnnualView } from './views/AnnualView';
import { SettingsView } from './views/SettingsView';
import {
  hasMigrationPayload,
  consumeMigrationPayload,
  clearMigrationPayload,
  decodeMigrationPayload,
  migrationPayloadToParsed,
} from './utils/importer';
interface ToastState {
  id: number;
  msg: string;
  kind: 'ok' | 'info' | 'err';
}

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  onConfirm: () => void;
}

/** Adds to a confirmation that the change is on the device but not in the cloud yet. */
function withOutcome(msg: string, outcome: SaveOutcome | undefined): string {
  return outcome === 'locale' ? `${msg}, da sincronizzare` : msg;
}

const CONFETTI_COLORS = ['--color-brand-mark', '--color-money-mark', '--color-extra-mark', '--color-ferie-mark', '--color-trasferta-mark'];

const NAV_ITEMS: { id: AppTab; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dash', icon: LayoutDashboard },
  { id: 'add', label: 'Aggiungi', shortLabel: 'Aggiungi', icon: CalendarPlus },
  { id: 'diary', label: 'Diario Ore', shortLabel: 'Diario', icon: BookOpen },
  { id: 'annual', label: 'Annuale', shortLabel: 'Annuale', icon: BarChart3 },
  { id: 'settings', label: 'Profilo', shortLabel: 'Profilo', icon: UserRound },
];

export default function App() {
  const {
    user,
    authReady,
    dataLoading,
    loadError,
    retryLoad,
    authError,
    settings,
    obiettivi,
    getObiettiviAnno,
    giorni,
    giorniByDate,
    pagamenti,
    loginWithGoogle,
    logout,
    upsertGiorno,
    upsertGiorniBatch,
    deleteGiorno,
    addPagamento,
    addPagamentiBatch,
    updatePagamento,
    deletePagamento,
    saveSettings,
    saveObiettivoMese,
    restoreSettingsAndGoals,
    hasPending,
    storageProtected,
    lateRejections,
    dayConflicts,
    resolveDayConflicts,
  } = useHTrackerData();

  const isOnline = useOnlineStatus();

  const now = useMemo(() => new Date(), []);
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [pageFrom, setPageFrom] = useState('0px');
  const [curYear, setCurYear] = useState(now.getFullYear());
  const [curMonth, setCurMonth] = useState(now.getMonth() + 1);
  const [annualYear, setAnnualYear] = useState(now.getFullYear());
  const [addInitialDate, setAddInitialDate] = useState(getTodayISO());

  // Modals
  const [editingDay, setEditingDay] = useState<Giorno | null>(null);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<Pagamento | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importWelcomeMode, setImportWelcomeMode] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);
  const onboardingCheckedUidRef = useRef<string | null>(null);

  // Toast & payment confetti
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [confettiPieces, setConfettiPieces] = useState<
    { id: number; left: number; delay: number; color: string; size: number }[]
  >([]);

  const showToast = useCallback((msg: string, isErr = false, isInfo = false) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    const id = Date.now();
    setToast({ id, msg, kind: isErr ? 'err' : isInfo ? 'info' : 'ok' });
    // A light tap where the device supports it (Android)
    if (!isErr && !isInfo) navigator.vibrate?.(12);
    toastTimerRef.current = setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Automatically offer migration wizard on first opening (or when opened with ?migrate=1 / #migrate)
  useEffect(() => {
    if (!authReady || !user || dataLoading) return;
    if (onboardingCheckedUidRef.current === user.uid) return;
    onboardingCheckedUidRef.current = user.uid;

    if (hasMigrationPayload()) return;
    const params = new URLSearchParams(window.location.search);
    const forcedByUrl =
      params.get('migrate') === '1' ||
      params.get('import') === '1' ||
      window.location.hash.toLowerCase().includes('migrate');

    if (forcedByUrl) {
      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {
        // ignore history errors in sandboxed iframes
      }
      setImportWelcomeMode(true);
      setImportModalOpen(true);
      return;
    }

    if (giorni.length === 0 && pagamenti.length === 0) {
      let alreadyDismissed = false;
      try {
        alreadyDismissed = window.localStorage.getItem(`htracker_onboarded_${user.uid}`) === '1';
      } catch {
        alreadyDismissed = false;
      }
      if (!alreadyDismissed) {
        setImportWelcomeMode(true);
        setImportModalOpen(true);
      }
    }
  }, [authReady, user, dataLoading, giorni.length, pagamenti.length]);

  const markOnboardingSeen = useCallback(() => {
    if (!user) return;
    try {
      window.localStorage.setItem(`htracker_onboarded_${user.uid}`, '1');
    } catch {
      // ignore storage errors
    }
  }, [user]);

  const openManualImport = useCallback(() => {
    setImportWelcomeMode(false);
    setImportModalOpen(true);
  }, []);

  const handleCloseImport = useCallback(() => {
    if (importWelcomeMode) markOnboardingSeen();
    setImportModalOpen(false);
    setImportWelcomeMode(false);
  }, [importWelcomeMode, markOnboardingSeen]);

  const triggerConfetti = useCallback(() => {
    const pieces = Array.from({ length: 28 }, (_, i) => ({
      id: Date.now() + i,
      left: 5 + Math.random() * 90,
      delay: Math.random() * 0.45,
      color: `var(${CONFETTI_COLORS[i % CONFETTI_COLORS.length]})`,
      size: 6 + Math.floor(Math.random() * 6),
    }));
    setConfettiPieces(pieces);
    setTimeout(() => setConfettiPieces([]), 2800);
  }, []);

  const openConfirm = useCallback(
    (
      title: string,
      message: string,
      confirmLabel: string,
      danger: boolean,
      onConfirm: () => void
    ) => {
      setConfirmState({ title, message, confirmLabel, danger, onConfirm });
    },
    []
  );

  const handleChangeMonth = useCallback((delta: number) => {
    setCurMonth((prevMonth) => {
      const next = prevMonth + delta;
      if (next > 12) {
        setCurYear((y) => y + 1);
        return 1;
      }
      if (next < 1) {
        setCurYear((y) => y - 1);
        return 12;
      }
      return next;
    });
  }, []);

  const handleJumpTodayMonth = useCallback(() => {
    const d = new Date();
    setCurYear(d.getFullYear());
    setCurMonth(d.getMonth() + 1);
  }, []);

  const handleSwitchTab = useCallback(
    (tab: AppTab) => {
      if (tab === activeTab) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      // The new page comes in from the side where its tab is
      const order = (id: AppTab) => NAV_ITEMS.findIndex((item) => item.id === id);
      setPageFrom(order(tab) > order(activeTab) ? '28px' : '-28px');
      setActiveTab(tab);
      window.scrollTo({ top: 0, behavior: 'instant' });
    },
    [activeTab]
  );

  const handleGoAddDate = useCallback(
    (iso: string) => {
      setAddInitialDate(iso);
      handleSwitchTab('add');
    },
    [handleSwitchTab]
  );

  // CRUD wrappers with clean user feedback
  const handleQuickLogToday = useCallback(
    async (input: GiornoInput) => {
      try {
        const outcome = await upsertGiorno(input);
        showToast(
          withOutcome(
            input.is_ferie
              ? 'Ferie registrate per oggi'
              : `Registrate ${input.ore_totali}h per oggi`,
            outcome
          )
        );
      } catch {
        showToast('Errore durante il salvataggio rapido', true);
      }
    },
    [upsertGiorno, showToast]
  );

  const handleSaveDay = useCallback(
    async (input: GiornoInput) => {
      const existed = giorniByDate.has(input.data);
      try {
        const outcome = await upsertGiorno(input);
        showToast(withOutcome(existed ? 'Giornata aggiornata' : 'Giornata salvata', outcome));
      } catch {
        showToast('Errore durante il salvataggio della giornata', true);
        throw new Error('save-failed');
      }
    },
    [giorniByDate, upsertGiorno, showToast]
  );

  const handleSaveEditedDay = useCallback(
    async (input: GiornoInput, previousDateIso: string) => {
      try {
        const outcome = await upsertGiorno(input, previousDateIso);
        showToast(withOutcome('Modifiche salvate', outcome));
      } catch {
        showToast('Errore durante il salvataggio', true);
        throw new Error('edit-failed');
      }
    },
    [upsertGiorno, showToast]
  );

  const handleSaveBatch = useCallback(
    async (inputs: GiornoInput[]) => {
      try {
        const outcome = await upsertGiorniBatch(inputs);
        showToast(withOutcome(`Salvati ${inputs.length} giorni`, outcome));
      } catch {
        showToast('Errore durante il salvataggio multiplo', true);
        throw new Error('batch-failed');
      }
    },
    [upsertGiorniBatch, showToast]
  );

  const handleAskDeleteDay = useCallback(
    (dateIso: string) => {
      openConfirm(
        'Elimina Giornata',
        `Vuoi eliminare definitivamente la registrazione del ${formatItalianDate(dateIso)}?`,
        'Elimina',
        true,
        async () => {
          setConfirmState(null);
          try {
            const outcome = await deleteGiorno(dateIso);
            setEditingDay(null);
            showToast(withOutcome('Giornata eliminata', outcome));
          } catch {
            showToast('Impossibile eliminare la giornata', true);
          }
        }
      );
    },
    [openConfirm, deleteGiorno, showToast]
  );

  const handleAddPayment = useCallback(
    async (p: PagamentoInput) => {
      try {
        const outcome = await addPagamento(p);
        triggerConfetti();
        showToast(
          withOutcome(`Pagamento di € ${p.importo.toFixed(2).replace('.', ',')} registrato`, outcome)
        );
      } catch {
        showToast('Errore durante la registrazione del pagamento', true);
        throw new Error('pay-failed');
      }
    },
    [addPagamento, triggerConfetti, showToast]
  );

  const handleSaveEditedPayment = useCallback(
    async (p: PagamentoInput) => {
      if (!editingPayment) return;
      try {
        const outcome = await updatePagamento(editingPayment.id, p);
        // The annual list only shows one year: say where the payment went if the year changed
        const newYear = p.data.slice(0, 4);
        showToast(
          withOutcome(
            newYear === editingPayment.data.slice(0, 4)
              ? 'Pagamento aggiornato'
              : `Pagamento aggiornato e spostato nel ${newYear}`,
            outcome
          )
        );
      } catch {
        showToast('Impossibile modificare il pagamento', true);
        throw new Error('pay-update-failed');
      }
    },
    [editingPayment, updatePagamento, showToast]
  );

  const handleAskDeletePayment = useCallback(
    (p: Pagamento) => {
      openConfirm(
        'Elimina Pagamento',
        `Vuoi rimuovere il pagamento di € ${Number(p.importo).toFixed(2).replace('.', ',')} del ${formatItalianDate(p.data)}?`,
        'Elimina',
        true,
        async () => {
          setConfirmState(null);
          try {
            const outcome = await deletePagamento(p.id);
            showToast(withOutcome('Pagamento eliminato', outcome));
          } catch {
            showToast('Impossibile eliminare il pagamento', true);
          }
        }
      );
    },
    [openConfirm, deletePagamento, showToast]
  );

  const handleSaveSettings = useCallback(
    async (next: UserSettings, scope?: RateChangeScope) => {
      try {
        const outcome = await saveSettings(next, scope);
        showToast(withOutcome('Profilo aggiornato', outcome));
      } catch {
        showToast('Errore durante il salvataggio delle impostazioni', true);
        throw new Error('settings-failed');
      }
    },
    [saveSettings, showToast]
  );

  const handleSaveGoal = useCallback(
    async (month1Based: number, val: number) => {
      try {
        await saveObiettivoMese(curYear, month1Based, val);
      } catch {
        showToast('Errore nel salvataggio obiettivo mensile', true);
      }
    },
    [saveObiettivoMese, curYear, showToast]
  );

  const handleImportData = useCallback(
    async (parsed: ParsedImportResult, onProgress: (done: number, total: number) => void) => {
      const parts: string[] = [];

      if (parsed.giorni.length > 0) {
        await upsertGiorniBatch(parsed.giorni, onProgress);
        parts.push(`${parsed.giorni.length} giorni`);
      }
      if (parsed.pagamenti.length > 0) {
        const addedCount = await addPagamentiBatch(parsed.pagamenti);
        if (addedCount > 0) {
          parts.push(`${addedCount} pagamenti`);
        }
      }
      if (parsed.settings || parsed.obiettivi) {
        await restoreSettingsAndGoals(parsed.settings, parsed.obiettivi);
        if (parsed.settings && parsed.obiettivi) {
          parts.push('impostazioni e obiettivi');
        } else if (parsed.settings) {
          parts.push('impostazioni');
        } else {
          parts.push('obiettivi');
        }
      }

      markOnboardingSeen();

      // If imported giorni cover a month, jump Dashboard to the most recent imported month when current month is empty
      if (parsed.dateRange?.max) {
        const hasCurrentMonth = giorni.some((g) => g.anno === curYear && g.mese === curMonth);
        const importedCurrentMonth = parsed.giorni.some(
          (g) =>
            parseInt(g.data.slice(0, 4), 10) === curYear &&
            parseInt(g.data.slice(5, 7), 10) === curMonth
        );
        if (!hasCurrentMonth && !importedCurrentMonth) {
          const maxY = parseInt(parsed.dateRange.max.slice(0, 4), 10);
          const maxM = parseInt(parsed.dateRange.max.slice(5, 7), 10);
          if (Number.isFinite(maxY) && Number.isFinite(maxM)) {
            setCurYear(maxY);
            setCurMonth(maxM);
            setAnnualYear(maxY);
          }
        }
      }

      if (parsed.kind === 'migrazione_csv') {
        triggerConfetti();
      }

      showToast(
        parts.length > 0
          ? `Importati con successo: ${parts.join(', ')}`
          : 'Dati già aggiornati'
      );
    },
    [
      upsertGiorniBatch,
      addPagamentiBatch,
      restoreSettingsAndGoals,
      markOnboardingSeen,
      giorni,
      curYear,
      curMonth,
      triggerConfetti,
      showToast,
    ]
  );

    const autoMigrationRanRef = useRef(false);
  useEffect(() => {
    if (!authReady || !user || dataLoading || autoMigrationRanRef.current) return;
    const raw = consumeMigrationPayload();
    if (!raw) return;
    autoMigrationRanRef.current = true;

    (async () => {
      try {
        const obj = await decodeMigrationPayload(raw);
        const parsed = migrationPayloadToParsed(obj);
        await handleImportData(parsed, () => {});
        clearMigrationPayload();
      } catch (e) {
        console.error(e);
        showToast('Errore importazione dal vecchio hTracker', true);
      }
    })();
  }, [authReady, user, dataLoading, handleImportData, showToast]);

  useEffect(() => {
    if (lateRejections > 0) {
      showToast('Il cloud non ha accettato una modifica fatta offline: controlla i dati', true);
    }
  }, [lateRejections, showToast]);

  const handleResolveConflicts = useCallback(
    async (keep: 'dispositivo' | 'cloud') => {
      try {
        await resolveDayConflicts(keep);
        showToast(keep === 'cloud' ? 'Tenuta la versione nel cloud' : 'Tenuta la versione del dispositivo');
      } catch {
        showToast('Errore durante il salvataggio, riprova', true);
      }
    },
    [resolveDayConflicts, showToast]
  );

  const handleLogoutAsk = useCallback(async () => {
    const unsynced = await hasUnsyncedWrites();
    openConfirm(
      unsynced ? 'Modifiche non sincronizzate' : 'Disconnetti Account',
      unsynced
        ? 'Alcune modifiche sono solo su questo dispositivo. Se esci ora, arriveranno nel cloud solo quando rientrerai da qui con lo stesso account. Meglio aspettare la scritta "Salvato nel cloud".'
        : 'Vuoi uscire dal tuo account Google su questo dispositivo?',
      unsynced ? 'Esci comunque' : 'Esci',
      unsynced,
      async () => {
        setConfirmState(null);
        await logout();
      }
    );
  }, [openConfirm, logout]);

  // 0. First load failed: explain why and offer a retry instead of an endless splash
  if (user && dataLoading && loadError) {
    return <LoadErrorScreen message={loadError} onRetry={retryLoad} onLogout={logout} />;
  }

  // 1. Initial auth / data splash screen
  if (!authReady || (user && dataLoading)) {
    return (
      <div className="min-h-dvh bg-app text-ink flex flex-col items-center justify-center p-6">
        <div className="rounded-[24px] p-3 bg-surface border border-line shadow-2xl mb-4">
          <BrandLogo size={68} />
        </div>
        <div className="font-display text-2xl font-extrabold tracking-tight text-ink">
          h<span className="text-brand">Tracker</span>
        </div>
        <div className="mt-4 h-1.5 w-36 rounded-full bg-surface-2 overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-brand-fill animate-pulse" />
        </div>
        <p className="mt-3 text-xs text-muted">
          {!authReady ? 'Verifica sessione Google…' : 'Sincronizzazione dati cloud…'}
        </p>
      </div>
    );
  }

  // 2. Unauthenticated login screen
  if (!user) {
    return <LoginScreen onLogin={loginWithGoogle} authError={authError} />;
  }

  const initials = getInitials(settings);

  // 3. Authenticated multi-user app shell
  return (
    <div className="min-h-dvh bg-app text-ink flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:w-64 bg-panel border-r border-line z-30 pt-safe">
        <div className="flex items-center gap-3 px-5 h-16 border-b border-line">
          <BrandLogo size={34} />
          <div>
            <div className="font-display text-lg font-extrabold tracking-tight text-ink leading-none">
              h<span className="text-brand">Tracker</span>
            </div>
            <div className="text-[10px] font-num text-faint mt-0.5">{APP_VERSION}</div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Navigazione principale">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSwitchTab(item.id)}
                className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-brand/15 text-brand border border-brand/30'
                    : 'text-muted hover:text-ink hover:bg-ink/[0.04] border border-transparent'
                }`}
              >
                <Icon className="h-4.5 w-4.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-line space-y-1.5">
            <div className="px-3 text-[10px] font-semibold uppercase tracking-wider text-faint mb-1">
              Strumenti Dati
            </div>
            <button
              type="button"
              onClick={openManualImport}
              className="w-full min-h-[40px] flex items-center gap-3 px-3.5 rounded-xl text-xs font-medium text-ink-2 hover:text-ink hover:bg-ink/[0.04] transition-colors cursor-pointer"
            >
              <Upload className="h-4 w-4 text-brand shrink-0" />
              <span>Importa CSV / JSON</span>
            </button>
            <button
              type="button"
              onClick={() => setExportModalOpen(true)}
              className="w-full min-h-[40px] flex items-center gap-3 px-3.5 rounded-xl text-xs font-medium text-ink-2 hover:text-ink hover:bg-ink/[0.04] transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4 text-brand shrink-0" />
              <span>Esporta PDF / Backup</span>
            </button>
          </div>
        </nav>

        <div className="p-3 border-t border-line space-y-2.5">
          <div className="px-2">
            <SyncStatus hasPending={hasPending} />
          </div>
          <PWAInstallButton variant="compact" />
          <button
            type="button"
            onClick={() => handleSwitchTab('settings')}
            className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-ink/[0.04] transition-colors text-left cursor-pointer"
          >
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={settings.nome_utente}
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-full object-cover border border-line shrink-0"
              />
            ) : (
              <div className="h-9 w-9 rounded-full bg-gradient-to-br from-brand-mark to-brand-fill flex items-center justify-center font-display text-xs font-extrabold text-on-fill shrink-0">
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-ink truncate">
                {settings.nome_utente || user.displayName || 'Utente'}
              </div>
              <div className="text-[11px] text-muted truncate">{user.email}</div>
            </div>
          </button>
        </div>
      </aside>

      {/* Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        {/* Solid backing for the system status bar (Dynamic Island, notch) */}
        <div className="status-bar-strip lg:hidden z-[31]" aria-hidden="true" />

        {/* Top area: opaque, and below the status bar thanks to the wrapper's safe-area padding */}
        <div className="app-bar sticky top-0 z-30 bg-app pt-safe px-safe">
          <header className="lg:hidden h-14 border-b border-line px-4 flex items-center justify-between">
            <button
              type="button"
              onClick={() => handleSwitchTab('dashboard')}
              className="flex items-center gap-2.5 cursor-pointer"
            >
              <BrandLogo size={30} />
              <span className="font-display text-lg font-extrabold tracking-tight text-ink">
                h<span className="text-brand">Tracker</span>
              </span>
            </button>

            <div className="flex items-center gap-2">
              <SyncStatus hasPending={hasPending} />
              <PWAInstallButton variant="compact" iconOnlyOnPhone />
              <button
                type="button"
                onClick={() => handleSwitchTab('settings')}
                aria-label="Profilo"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full cursor-pointer"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={settings.nome_utente}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 rounded-full object-cover border border-line"
                  />
                ) : (
                  <div className="h-8 w-8 rounded-full bg-gradient-to-br from-brand-mark to-brand-fill flex items-center justify-center font-display text-xs font-extrabold text-on-fill">
                    {initials}
                  </div>
                )}
              </button>
            </div>
          </header>

          {!isOnline && (
            <div className="bg-surface-3 border-b border-line-strong px-4 py-2 text-xs text-ink flex items-center justify-center gap-2">
              <WifiOff className="h-3.5 w-3.5 shrink-0" />
              <span>Sei offline. Le modifiche restano su questo dispositivo fino al ritorno della rete.</span>
            </div>
          )}

          {isOnline && loadError && (
            <div
              role="alert"
              className="bg-danger/15 border-b border-danger/30 px-4 py-1 text-xs text-danger flex items-center justify-center gap-3"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>I dati mostrati potrebbero non essere aggiornati. {loadError}</span>
              <button
                type="button"
                onClick={retryLoad}
                className="min-h-[44px] px-2 shrink-0 font-semibold text-ink underline underline-offset-2 cursor-pointer"
              >
                Riprova
              </button>
            </div>
          )}
        </div>

        {/* Active View */}
        <main className="flex-1 w-full px-safe pb-nav overflow-x-clip">
          <div
            key={activeTab}
            className="page-in w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-5"
            style={{ '--page-from': pageFrom } as React.CSSProperties}
          >
          {activeTab === 'dashboard' && (
            <DashboardView
              giorni={giorni}
              giorniByDate={giorniByDate}
              settings={settings}
              obiettivi={getObiettiviAnno(curYear)}
              curYear={curYear}
              curMonth={curMonth}
              onChangeMonth={handleChangeMonth}
              onJumpTodayMonth={handleJumpTodayMonth}
              onSaveGoal={handleSaveGoal}
              onOpenEdit={setEditingDay}
              onGoAddDate={handleGoAddDate}
              onQuickLogToday={handleQuickLogToday}
              onOpenExport={() => setExportModalOpen(true)}
              onOpenImport={openManualImport}
            />
          )}

          {activeTab === 'add' && (
            <AddDayView
              giorni={giorni}
              giorniByDate={giorniByDate}
              settings={settings}
              initialDate={addInitialDate}
              onSaveDay={handleSaveDay}
              onSaveBatch={handleSaveBatch}
              onAskDeleteDay={handleAskDeleteDay}
              onAskConfirm={openConfirm}
              onToast={showToast}
            />
          )}

          {activeTab === 'diary' && (
            <DiaryView
              giorni={giorni}
              settings={settings}
              onOpenEdit={setEditingDay}
            />
          )}

          {activeTab === 'annual' && (
            <AnnualView
              giorni={giorni}
              pagamenti={pagamenti}
              settings={settings}
              annualYear={annualYear}
              onChangeYear={(delta) => setAnnualYear((y) => y + delta)}
              onOpenPayModal={() => setPayModalOpen(true)}
              onOpenEditPayment={setEditingPayment}
              onAskDeletePayment={handleAskDeletePayment}
              onOpenEditDay={setEditingDay}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              user={user}
              settings={settings}
              giorniCount={giorni.length}
              pagamentiCount={pagamenti.length}
              hasPending={hasPending}
              storageProtected={storageProtected}
              onSaveSettings={handleSaveSettings}
              onLogout={handleLogoutAsk}
              onOpenImport={openManualImport}
              onOpenExport={() => setExportModalOpen(true)}
            />
          )}
          </div>
        </main>

        {/* Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Navigazione mobile"
          className="app-bar lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-app border-t border-line pb-safe px-safe"
        >
          <div className="relative grid grid-cols-5 h-16 max-w-lg mx-auto">
            {/* Slides under the icon of the open tab */}
            <span
              aria-hidden="true"
              className="absolute left-0 top-2 w-1/5 h-8 flex justify-center transition-transform duration-300 ease-[cubic-bezier(0.2,0.9,0.25,1)] motion-reduce:transition-none"
              style={{ transform: `translateX(${NAV_ITEMS.findIndex((i) => i.id === activeTab) * 100}%)` }}
            >
              <span className="h-8 w-14 rounded-full bg-brand/15" />
            </span>
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSwitchTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex flex-col items-center justify-center gap-1.5 min-h-[44px] transition-colors cursor-pointer ${
                    active ? 'text-brand' : 'text-muted hover:text-ink-2'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Modals */}
      <EditDayModal
        giorno={editingDay}
        settings={settings}
        onClose={() => setEditingDay(null)}
        onSave={handleSaveEditedDay}
        onDelete={handleAskDeleteDay}
      />

      <PaymentModal
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        onSubmit={handleAddPayment}
      />

      <PaymentModal
        open={Boolean(editingPayment)}
        pagamento={editingPayment}
        onClose={() => setEditingPayment(null)}
        onSubmit={handleSaveEditedPayment}
      />

      <ExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        giorni={giorni}
        pagamenti={pagamenti}
        settings={settings}
        obiettivi={obiettivi}
        curYear={curYear}
        curMonth={curMonth}
        onToast={showToast}
      />

      <ImportModal
        open={importModalOpen}
        onClose={handleCloseImport}
        welcomeMode={importWelcomeMode}
        onSkipWelcome={handleCloseImport}
        onImport={handleImportData}
      />

      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        onConfirm={() => confirmState?.onConfirm()}
        onCancel={() => setConfirmState(null)}
      />

      <DayConflictModal conflicts={dayConflicts} onResolve={handleResolveConflicts} />

      {/* Toast Notification */}
      {toast && (
        <div className="top-toast pointer-events-none fixed inset-x-0 z-[70] flex justify-center px-4">
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            className={`toast-in flex items-center gap-2.5 rounded-2xl border bg-surface py-2.5 pl-3 pr-4 text-sm font-semibold text-ink shadow-xl ${
              toast.kind === 'err' ? 'border-danger/50' : 'border-line-strong'
            }`}
          >
            {toast.kind === 'ok' && (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-fill text-on-fill">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
                  <path
                    d="M5 12.5l4.5 4.5L19 7.5"
                    pathLength={1}
                    className="draw-check"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            )}
            {toast.kind === 'err' && <AlertTriangle className="h-5 w-5 shrink-0 text-danger" aria-hidden="true" />}
            {toast.kind === 'info' && <Info className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />}
            <span>{toast.msg}</span>
          </div>
        </div>
      )}

      {/* Payment Celebration Confetti */}
      {confettiPieces.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-[80] overflow-hidden" aria-hidden="true">
          {confettiPieces.map((p) => (
            <span
              key={p.id}
              className="animate-confetti absolute -top-3 rounded-sm"
              style={{
                left: `${p.left}%`,
                width: `${p.size}px`,
                height: `${p.size * 1.4}px`,
                backgroundColor: p.color,
                animationDelay: `${p.delay}s`,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
