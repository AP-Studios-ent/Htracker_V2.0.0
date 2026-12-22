import React from 'react';
import { Moon, Smartphone, Sun } from 'lucide-react';
import { setThemePreference, useThemePreference, type ThemePreference } from '../theme';

const OPTIONS: { id: ThemePreference; label: string; icon: typeof Sun }[] = [
  { id: 'dispositivo', label: 'Dispositivo', icon: Smartphone },
  { id: 'chiaro', label: 'Chiaro', icon: Sun },
  { id: 'scuro', label: 'Scuro', icon: Moon },
];

const HINTS: Record<ThemePreference, string> = {
  dispositivo: 'Segue il tema del dispositivo e cambia insieme a lui.',
  chiaro: 'Sempre chiaro, anche se il dispositivo è in tema scuro.',
  scuro: 'Sempre scuro, anche se il dispositivo è in tema chiaro.',
};

/** The choice belongs to this device and is not synchronised with the others. */
export const ThemePicker: React.FC = () => {
  const preference = useThemePreference();
  return (
    <div className="p-4">
      <div role="radiogroup" aria-label="Tema dell'app" className="grid grid-cols-3 gap-2">
        {OPTIONS.map(({ id, label, icon: Icon }) => {
          const active = preference === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setThemePreference(id)}
              className={`min-h-[72px] flex flex-col items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'border-brand bg-brand/12 text-brand'
                  : 'border-line bg-app text-ink-2 hover:border-line-strong'
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted mt-3" aria-live="polite">
        {HINTS[preference]}
      </p>
    </div>
  );
};
