import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface LoadErrorScreenProps {
  message: string;
  onRetry: () => void;
  onLogout: () => void;
}

export const LoadErrorScreen: React.FC<LoadErrorScreenProps> = ({ message, onRetry, onLogout }) => (
  <div className="min-h-dvh bg-app text-slate-100 flex items-center justify-center p-6">
    <div
      role="alert"
      className="w-full max-w-md rounded-2xl bg-surface border border-line p-7 text-center"
    >
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h1 className="font-display text-xl font-bold text-white mb-2">
        Impossibile caricare i dati
      </h1>
      <p className="text-sm text-slate-400 leading-relaxed mb-6">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 transition-colors cursor-pointer"
      >
        <RotateCcw className="h-4 w-4" />
        Riprova
      </button>
      <button
        type="button"
        onClick={onLogout}
        className="mt-2 w-full min-h-[44px] rounded-xl px-5 text-sm font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
      >
        Esci dall’account
      </button>
    </div>
  </div>
);
