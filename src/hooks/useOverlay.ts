import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from './useMediaQuery';

/** Same length as the closing animations in index.css. */
const EXIT_MS = 220;

/** Open overlays, last one on top. */
const stack: { onEscape: () => void }[] = [];
let overflowBefore = '';

/**
 * Behaviour shared by every panel and full-screen page: the page behind does not scroll, Escape
 * closes only the top one, and the overlay stays mounted while its closing animation runs.
 */
export function useOverlay(open: boolean, onClose?: () => void) {
  const [mounted, setMounted] = useState(open);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  if (open && !mounted) setMounted(true);

  useEffect(() => {
    if (open) return;
    const timer = setTimeout(() => setMounted(false), prefersReducedMotion() ? 0 : EXIT_MS);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const entry = { onEscape: () => onCloseRef.current?.() };
    const focusBefore = document.activeElement;
    if (stack.length === 0) {
      overflowBefore = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    stack.push(entry);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || stack[stack.length - 1] !== entry) return;
      e.stopImmediatePropagation();
      entry.onEscape();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      stack.splice(stack.indexOf(entry), 1);
      if (stack.length === 0) document.body.style.overflow = overflowBefore;
      if (focusBefore instanceof HTMLElement) focusBefore.focus({ preventScroll: true });
    };
  }, [open]);

  return { mounted, closing: mounted && !open };
}
