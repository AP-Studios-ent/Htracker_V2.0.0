import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { InstallGuide } from './InstallGuide';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'full';
  /** On phones shows only the icon, to leave room for what sits next to it. */
  iconOnlyOnPhone?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  iconOnlyOnPhone = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const labelClass = iconOnlyOnPhone ? 'max-sm:sr-only' : '';

  if (isInstalled) {
    if (variant === 'full') {
      return (
        <div className="flex items-center justify-between rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-4 py-3 text-sm text-emerald-400">
          <span className="flex items-center gap-2 font-medium">
            <Smartphone className="h-4 w-4 shrink-0" />
            App installata sulla schermata Home
          </span>
          <span className="text-xs font-semibold text-emerald-300">Attiva</span>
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
            ? 'w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm px-4 py-3 transition-colors cursor-pointer whitespace-nowrap'
            : 'min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/30 text-blue-400 text-xs font-semibold px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0'
        }
      >
        <Download className="h-4 w-4 shrink-0" />
        <span className={labelClass}>Installa App</span>
      </button>
    );
  }

  if (isIOS || variant === 'full') {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={
            variant === 'full'
              ? 'w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-slate-200 font-semibold text-sm px-4 py-3 transition-colors cursor-pointer whitespace-nowrap'
              : 'min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-slate-200 text-xs font-semibold px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0'
          }
        >
          <Smartphone className="h-4 w-4 shrink-0 text-blue-400" />
          <span className={labelClass}>{isIOS ? 'Aggiungi a Home' : 'Guida Installazione'}</span>
        </button>

        {/* Portal: inside the header it would stack below the bottom navigation */}
        {showGuide && createPortal(
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-md p-overlay"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full max-w-md max-h-full overflow-y-auto rounded-3xl bg-surface border border-line p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display text-lg font-bold text-white">
                  Installa hTracker
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Chiudi guida"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <InstallGuide compact />
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm transition-colors cursor-pointer"
              >
                Ho capito
              </button>
            </div>
          </div>,
          document.body
        )}
      </>
    );
  }

  return null;
};
