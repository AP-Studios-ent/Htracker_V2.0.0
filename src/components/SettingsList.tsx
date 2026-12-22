import React from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';

interface SettingsGroupProps {
  title: string;
  /** Short note under the group, for what the rows cannot say on their own. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/** A titled card holding rows that belong together. */
export const SettingsGroup: React.FC<SettingsGroupProps> = ({ title, footer, children }) => (
  <section>
    <h2 className="px-1 mb-2 text-sm font-semibold text-muted">{title}</h2>
    <div className="rounded-2xl bg-surface border border-line divide-y divide-line overflow-hidden">
      {children}
    </div>
    {footer && <p className="px-1 mt-2 text-xs text-muted leading-relaxed">{footer}</p>}
  </section>
);

interface SettingsRowProps {
  icon: LucideIcon;
  label: string;
  /** Current value, readable without opening the row. */
  value?: string;
  onClick: () => void;
}

export const SettingsRow: React.FC<SettingsRowProps> = ({ icon: Icon, label, value, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full min-h-[60px] flex items-center gap-3 px-4 py-2.5 text-left hover:bg-ink/[0.03] active:bg-ink/[0.06] transition-colors cursor-pointer"
  >
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-ink-2">
      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
    </span>
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-medium text-ink">{label}</span>
      {value && <span className="block font-num text-xs text-muted truncate mt-0.5">{value}</span>}
    </span>
    <ChevronRight className="h-4 w-4 shrink-0 text-faint" aria-hidden="true" />
  </button>
);
