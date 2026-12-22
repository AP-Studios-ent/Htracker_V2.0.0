import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useOverlay } from '../hooks/useOverlay';

/** Dragged further than this, or flicked faster than this, the panel closes. */
const CLOSE_DISTANCE = 110;
const CLOSE_SPEED = 0.6; // px per ms

interface SheetProps {
  open: boolean;
  /** Without it the panel can only be closed by one of its own buttons. */
  onClose?: () => void;
  title: string;
  /** Short question with its buttons: no close icon, above every other panel. */
  dialog?: boolean;
  children: React.ReactNode;
}

/** Panel that slides up from the bottom on phones and appears in the centre on larger screens. */
export const Sheet: React.FC<SheetProps> = ({ open, onClose, title, dialog = false, children }) => {
  const { mounted, closing } = useOverlay(open, onClose);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ startY: number; lastY: number; lastT: number; speed: number } | null>(null);

  // What the panel showed while open: it must not go blank or change text on its way out
  const shownRef = useRef({ title, children });
  useEffect(() => {
    if (open) shownRef.current = { title, children };
  });

  useEffect(() => {
    if (!open || !panelRef.current) return;
    panelRef.current.style.translate = '';
    panelRef.current.focus({ preventScroll: true });
  }, [open, mounted]);

  if (!mounted) return null;
  const shown = open ? { title, children } : shownRef.current;

  const onPointerDown = (e: React.PointerEvent) => {
    const isPhone = window.matchMedia('(max-width: 639px)').matches;
    if (!onClose || !isPhone || (e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startY: e.clientY, lastY: e.clientY, lastT: e.timeStamp, speed: 0 };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !panelRef.current) return;
    drag.speed = (e.clientY - drag.lastY) / Math.max(1, e.timeStamp - drag.lastT);
    drag.lastY = e.clientY;
    drag.lastT = e.timeStamp;
    panelRef.current.style.translate = `0 ${Math.max(0, e.clientY - drag.startY)}px`;
  };

  const onPointerEnd = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    const panel = panelRef.current;
    dragRef.current = null;
    if (!drag || !panel) return;
    const distance = drag.lastY - drag.startY;
    // The closing animation starts from where the finger left the panel
    if (e.type === 'pointerup' && (distance > CLOSE_DISTANCE || (distance > 20 && drag.speed > CLOSE_SPEED))) {
      onClose?.();
      return;
    }
    panel.style.transition = 'translate 200ms ease-out';
    panel.style.translate = '0 0';
    setTimeout(() => {
      panel.style.transition = '';
    }, 200);
  };

  return createPortal(
    <div
      className={`sheet-backdrop fixed inset-0 ${dialog ? 'z-[60]' : 'z-50'} flex items-end sm:items-center justify-center bg-scrim sm:p-4`}
      data-closing={closing || undefined}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role={dialog ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-label={shown.title}
        tabIndex={-1}
        className={`sheet-panel w-full ${dialog ? 'sm:max-w-sm' : 'sm:max-w-md'} sheet-safe overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl bg-surface border-t sm:border border-line px-6 shadow-2xl outline-none`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="sticky top-0 z-10 -mx-6 px-6 pt-3 sm:pt-6 pb-3 bg-surface max-sm:touch-none"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        >
          {onClose && <div className="sm:hidden w-10 h-1 rounded-full bg-line-strong mx-auto mb-3" />}
          <div className="flex items-center justify-between gap-3 min-h-[40px]">
            <h3 className="font-display text-xl font-bold text-ink">{shown.title}</h3>
            {onClose && !dialog && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Chiudi finestra"
                className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-ink/5 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>
        {shown.children}
      </div>
    </div>,
    document.body
  );
};
