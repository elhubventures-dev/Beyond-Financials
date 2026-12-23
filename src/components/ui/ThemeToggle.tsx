/**
 * Beyond Financials - Accessible Dark / Light Mode Toggle
 */

import React from 'react';
import { Moon, Sun, Monitor } from 'lucide-react';
import { ThemePreference, useTheme } from '../../providers/ThemeProvider';

interface ThemeToggleProps {
  variant?: 'surface' | 'dark-bar' | 'segmented';
  className?: string;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  variant = 'surface',
  className = '',
}) => {
  const { theme, isDark, setTheme, toggleTheme } = useTheme();

  if (variant === 'segmented') {
    const options: ReadonlyArray<{ id: ThemePreference; label: string; icon: React.ReactNode }> = [
      { id: 'light', label: 'Light', icon: <Sun className="w-3.5 h-3.5" /> },
      { id: 'dark', label: 'Dark', icon: <Moon className="w-3.5 h-3.5" /> },
      { id: 'system', label: 'Auto', icon: <Monitor className="w-3.5 h-3.5" /> },
    ];

    return (
      <div
        role="group"
        aria-label="Appearance theme"
        className={`inline-flex items-center rounded-xl p-1 bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 ${className}`}
      >
        {options.map((opt) => {
          const active = theme === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setTheme(opt.id)}
              aria-pressed={active}
              className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                active
                  ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white'
              }`}
            >
              {opt.icon}
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  const isDarkBar = variant === 'dark-bar';
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center w-9 h-9 rounded-xl transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
        isDarkBar
          ? 'bg-white/10 hover:bg-white/15 text-blue-100 hover:text-white border border-white/10'
          : 'bg-slate-100/90 hover:bg-slate-200/80 text-slate-700 border border-slate-200/90 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-amber-300 dark:border-slate-700'
      } ${className}`}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-amber-300" aria-hidden="true" />
      ) : (
        <Moon className="w-4 h-4" aria-hidden="true" />
      )}
    </button>
  );
};
