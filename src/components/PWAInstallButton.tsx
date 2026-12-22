import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { InstallGuide } from './InstallGuide';
import { Sheet } from './Sheet';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'full';
  /** On phones shows only the icon, to leave room for what sits next to it. */
  iconOnlyOnPhone?: boolean;
  /** Where the guide is already on screen: no button that opens it. */
  withoutGuide?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  iconOnlyOnPhone = false,
  withoutGuide = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const labelClass = iconOnlyOnPhone ? 'max-sm:sr-only' : '';

  if (isInstalled) {
    if (variant === 'full') {
      return (
        <div className="flex items-center justify-between rounded-xl bg-brand/10 border border-brand/25 px-4 py-3 text-sm text-brand">
          <span className="flex items-center gap-2 font-medium">
            <Smartphone className="h-4 w-4 shrink-0" />
            App installata sulla schermata Home
          </span>
          <span className="text-xs font-semibold text-brand">Attiva</span>
        </div>
      );
    }
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'full'
            ? 'w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-brand-fill hover:bg-brand-fill-hover text-on-fill font-semibold text-sm px-4 py-3 transition-colors cursor-pointer whitespace-nowrap'
            : 'min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-brand/15 hover:bg-brand/25 border border-brand/30 text-brand text-xs font-semibold px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0'
        }
      >
        <Download className="h-4 w-4 shrink-0" />
        <span className={labelClass}>Installa App</span>
      </button>
    );
  }

  if (!withoutGuide && (isIOS || variant === 'full')) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={
            variant === 'full'
              ? 'w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-ink-2 font-semibold text-sm px-4 py-3 transition-colors cursor-pointer whitespace-nowrap'
              : 'min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-ink-2 text-xs font-semibold px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0'
          }
        >
          <Smartphone className="h-4 w-4 shrink-0 text-brand" />
          <span className={labelClass}>{isIOS ? 'Aggiungi a Home' : 'Guida Installazione'}</span>
        </button>

        <Sheet open={showGuide} onClose={() => setShowGuide(false)} title="Installa hTracker">
          <InstallGuide compact />
          <button
            type="button"
            onClick={() => setShowGuide(false)}
            className="mt-5 w-full min-h-[48px] rounded-xl bg-brand-fill hover:bg-brand-fill-hover text-on-fill font-semibold text-sm transition-colors cursor-pointer"
          >
            Ho capito
          </button>
        </Sheet>
      </>
    );
  }

  return null;
};
