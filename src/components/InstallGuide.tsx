import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Monitor,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
} from 'lucide-react';

export type InstallPlatform = 'iphone' | 'android' | 'web';

function detectInitialPlatform(): InstallPlatform {
  if (typeof navigator === 'undefined') return 'web';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'iphone';
  }
  if (/Android/i.test(ua)) {
    return 'android';
  }
  return 'web';
}

interface InstallGuideProps {
  compact?: boolean;
}

export const InstallGuide: React.FC<InstallGuideProps> = ({ compact = false }) => {
  const [platform, setPlatform] = useState<InstallPlatform>(detectInitialPlatform);

  const tabs: { id: InstallPlatform; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'iphone', label: 'iPhone', icon: Smartphone },
    { id: 'android', label: 'Android', icon: Smartphone },
    { id: 'web', label: 'Web / PC', icon: Monitor },
  ];

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {/* Platform Switcher */}
      <div
        role="tablist"
        aria-label="Scegli dispositivo"
        className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-app border border-line"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = platform === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setPlatform(tab.id)}
              className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap px-2 ${
                active
                  ? 'bg-brand-fill text-on-fill shadow-sm'
                  : 'text-muted hover:text-ink hover:bg-ink/[0.03]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Step-by-step Instructions */}
      {platform === 'iphone' && (
        <div className="rounded-xl bg-app border border-line p-4 space-y-3">
          <div className="text-xs font-semibold text-brand">
            iPhone &amp; iPad — tramite Safari
          </div>
          <ol className="space-y-2.5 text-xs sm:text-sm text-ink-2 leading-relaxed">
            <li className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand/15 text-brand font-num font-bold text-[11px] mt-0.5">
                1
              </span>
              <span>
                Apri <strong className="text-ink">hTracker</strong> con il browser{' '}
                <strong className="text-ink">Safari</strong> (richiesto da iOS per installare web app).
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand/15 text-brand font-num font-bold text-[11px] mt-0.5">
                2
              </span>
              <span>
                Tocca il pulsante{' '}
                <strong className="text-ink inline-flex items-center gap-1">
                  Condividi <Share className="h-3.5 w-3.5 inline text-brand" />
                </strong>{' '}
                nella barra in basso di Safari.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand/15 text-brand font-num font-bold text-[11px] mt-0.5">
                3
              </span>
              <span>
                Scorri il menu e seleziona{' '}
                <strong className="text-ink inline-flex items-center gap-1">
                  Aggiungi alla schermata Home <PlusSquare className="h-3.5 w-3.5 inline text-brand" />
                </strong>
                .
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand/15 text-brand font-num font-bold text-[11px] mt-0.5">
                4
              </span>
              <span>
                Tocca <strong className="text-ink">Aggiungi</strong> in alto a destra: troverai l&apos;icona
                hTracker sulla Home a schermo intero.
              </span>
            </li>
          </ol>
        </div>
      )}

      {platform === 'android' && (
        <div className="rounded-xl bg-app border border-line p-4 space-y-3">
          <div className="text-xs font-semibold text-brand">
            Android — tramite Chrome o Edge
          </div>
          <ol className="space-y-2.5 text-xs sm:text-sm text-ink-2 leading-relaxed">
            <li className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand/15 text-brand font-num font-bold text-[11px] mt-0.5">
                1
              </span>
              <span>
                Apri <strong className="text-ink">hTracker</strong> con{' '}
                <strong className="text-ink">Google Chrome</strong> (o Edge / Samsung Internet).
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand/15 text-brand font-num font-bold text-[11px] mt-0.5">
                2
              </span>
              <span>
                Se vedi il pulsante{' '}
                <strong className="text-ink inline-flex items-center gap-1">
                  Installa App <Download className="h-3.5 w-3.5 inline text-brand" />
                </strong>{' '}
                qui sopra, toccalo per installarla subito con un tap.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand/15 text-brand font-num font-bold text-[11px] mt-0.5">
                3
              </span>
              <span>
                In alternativa tocca il menu{' '}
                <strong className="text-ink inline-flex items-center gap-0.5">
                  <MoreVertical className="h-3.5 w-3.5 inline text-brand" /> (tre puntini)
                </strong>{' '}
                in alto a destra.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand/15 text-brand font-num font-bold text-[11px] mt-0.5">
                4
              </span>
              <span>
                Scegli <strong className="text-ink">Installa app</strong> (o{' '}
                <strong className="text-ink">Aggiungi a schermata Home</strong>) e conferma.
              </span>
            </li>
          </ol>
        </div>
      )}

      {platform === 'web' && (
        <div className="rounded-xl bg-app border border-line p-4 space-y-3">
          <div className="text-xs font-semibold text-brand">
            Web Desktop — Windows, Mac e Chromebook
          </div>
          <ol className="space-y-2.5 text-xs sm:text-sm text-ink-2 leading-relaxed">
            <li className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand/15 text-brand font-num font-bold text-[11px] mt-0.5">
                1
              </span>
              <span>
                <strong className="text-ink">Chrome / Edge:</strong> clicca il pulsante{' '}
                <strong className="text-ink">Installa App</strong> qui sopra oppure l&apos;icona{' '}
                <strong className="text-ink inline-flex items-center gap-1">
                  Installa <Download className="h-3.5 w-3.5 inline text-brand" />
                </strong>{' '}
                sul lato destro della barra degli indirizzi.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand/15 text-brand font-num font-bold text-[11px] mt-0.5">
                2
              </span>
              <span>
                <strong className="text-ink">Safari su Mac:</strong> dalla barra superiore seleziona{' '}
                <strong className="text-ink">File → Aggiungi al Dock</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand/15 text-brand font-num font-bold text-[11px] mt-0.5">
                3
              </span>
              <span className="inline-flex items-start gap-1">
                <span>
                  Conferma <strong className="text-ink">Installa</strong>: hTracker si aprirà in una
                  finestra dedicata senza schede del browser, con sincronizzazione cloud istantanea.
                </span>
              </span>
            </li>
          </ol>
          <div className="flex items-center gap-2 pt-1 text-[11px] text-muted">
            <CheckCircle2 className="h-3.5 w-3.5 text-brand shrink-0" />
            <span>Funziona anche da qualsiasi browser senza installazione.</span>
          </div>
        </div>
      )}
    </div>
  );
};
