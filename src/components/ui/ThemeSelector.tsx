import React from 'react';

/**
 * Nocturne (Dec 2026): the product ships one theme — the near-black field.
 *
 * The light/dark selector is retired. This component stays as a no-op so the
 * three call sites (GlobalHeader, Login, Onboarding) keep compiling without a
 * wider edit; there is nothing for a person to choose here any more.
 */
export type ThemeMode = 'light' | 'dark' | 'system';

export interface ThemeSelectorProps {
  currentTheme?: ThemeMode;
  onChange?: (mode: ThemeMode) => void;
  language?: string;
  variant?: 'segmented' | 'dropdown' | 'compact';
  className?: string;
}

export const ThemeSelector: React.FC<ThemeSelectorProps> = () => null;

export default ThemeSelector;
