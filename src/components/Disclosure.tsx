import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useMediaQuery } from '../hooks/useMediaQuery';

interface DisclosureProps {
  /** Key under which this device remembers whether the card was left open. */
  id: string;
  title: string;
  /** Always visible, also when closed: the one thing worth knowing without opening. */
  summary: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

function readOpen(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

/** Card whose details open with a tap on phones and tablets. On desktop there is room: always open. */
export const Disclosure: React.FC<DisclosureProps> = ({ id, title, summary, className = '', children }) => {
  const isDesktop = useMediaQuery('(min-width: 64rem)');
  const key = `htracker_open_${id}`;
  const [open, setOpen] = useState(() => readOpen(key));
  const panelId = useId();

  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      window.localStorage.setItem(key, next ? '1' : '0');
    } catch {
      // storage unavailable (private mode): the choice simply isn't remembered
    }
  };

  const shell = `rounded-2xl bg-surface border border-line ${className}`;
  const heading = (
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-semibold text-ink">{title}</span>
      <span className="block text-xs text-muted mt-1">{summary}</span>
    </span>
  );

  if (isDesktop) {
    return (
      <section className={`${shell} p-5`}>
        <h2 className="flex">{heading}</h2>
        <div className="mt-4">{children}</div>
      </section>
    );
  }

  return (
    <section className={shell}>
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={toggle}
          className="w-full flex items-center gap-3 p-5 text-left cursor-pointer"
        >
          {heading}
          <ChevronDown
            aria-hidden="true"
            className={`h-5 w-5 shrink-0 text-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </h2>
      <div id={panelId} className="reveal" data-open={open || undefined} inert={!open}>
        <div className="min-h-0 overflow-hidden">
          <div className="px-5 pb-5">{children}</div>
        </div>
      </div>
    </section>
  );
};
