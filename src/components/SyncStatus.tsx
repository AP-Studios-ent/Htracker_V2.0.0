import React from 'react';
import { CloudCheck, CloudUpload } from 'lucide-react';

interface SyncStatusProps {
  /** null while the state is still being checked */
  hasPending: boolean | null;
}

export const SyncStatus: React.FC<SyncStatusProps> = ({ hasPending }) => {
  if (hasPending === null) return null;
  const Icon = hasPending ? CloudUpload : CloudCheck;
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap ${
        hasPending ? 'text-amber-300' : 'text-emerald-400'
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {hasPending ? 'Da sincronizzare' : 'Salvato nel cloud'}
    </span>
  );
};
