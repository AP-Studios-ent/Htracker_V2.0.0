import React, { useLayoutEffect, useRef } from 'react';
import { prefersReducedMotion } from '../hooks/useMediaQuery';

const DURATION_MS = 550;

interface AnimatedNumberProps {
  value: number;
  format: (n: number) => string;
}

/** Counts from the previous value to the new one, so a change is seen and not only read. */
export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({ value, format }) => {
  const ref = useRef<HTMLSpanElement | null>(null);
  const shownRef = useRef(value);
  const formatRef = useRef(format);

  useLayoutEffect(() => {
    formatRef.current = format;
  });

  useLayoutEffect(() => {
    const el = ref.current;
    const from = shownRef.current;
    if (!el || from === value) return;
    const write = (n: number) => {
      shownRef.current = n;
      el.textContent = formatRef.current(n);
    };
    if (prefersReducedMotion()) {
      write(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, now - start) / DURATION_MS);
      write(t === 1 ? value : from + (value - from) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    write(from);
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <span ref={ref}>{format(value)}</span>;
};
