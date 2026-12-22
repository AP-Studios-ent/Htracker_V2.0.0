import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface LoadErrorScreenProps {
  message: string;
  onRetry: () => void;
  onLogout: () => void;
}

export const LoadErrorScreen: React.FC<LoadErrorScreenProps> = ({ message, onRetry, onLogout }) => (
  <div className="min-h-dvh bg-app text-ink flex items-center justify-center p-6">
    <div
      role="alert"
      className="w-full max-w-md rounded-2xl bg-surface border border-line p-7 text-center"
    >
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-danger/15 text-danger">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h1 className="font-display text-xl font-bold text-ink mb-2">
        Impossibile caricare i dati
      </h1>
      <p className="text-sm text-muted leading-relaxed mb-6">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-brand-fill px-5 py-2.5 text-sm font-semibold text-on-fill hover:bg-brand-fill-hover transition-colors cursor-pointer"
      >
        <RotateCcw className="h-4 w-4" />
        Riprova
      </button>
      <button
        type="button"
        onClick={onLogout}
        className="mt-2 w-full min-h-[44px] rounded-xl px-5 text-sm font-medium text-muted hover:text-ink transition-colors cursor-pointer"
      >
        Esci dall’account
      </button>
    </div>
  </div>
);
