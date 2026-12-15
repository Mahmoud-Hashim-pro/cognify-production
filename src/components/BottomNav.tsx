import React from 'react';
import { Home, Sparkles, Briefcase, ShieldCheck } from 'lucide-react';
import type { AppView } from '../lib/access';

/**
 * Nocturne bottom nav (Dec 2026).
 *
 * The reference puts the app's four places at the bottom of the screen with a
 * champagne dot under the active one, so a thumb can reach them without
 * travelling to a header. Phones only: from md up the rail and the header carry
 * navigation, exactly as before.
 */
interface BottomNavProps {
  currentView: AppView;
  isArabic: boolean;
  onNavigate: (view: AppView) => void;
}

const ITEMS: Array<{
  view: AppView;
  also?: AppView[];
  ar: string;
  en: string;
  icon: React.ElementType;
}> = [
  { view: 'disability', also: ['blind_home'], ar: 'الرئيسية', en: 'Home', icon: Home },
  { view: 'chat', ar: 'المعلم', en: 'Tutor', icon: Sparkles },
  { view: 'productivity', ar: 'العمل', en: 'Work', icon: Briefcase },
  { view: 'privacy_security', ar: 'الخصوصية', en: 'Privacy', icon: ShieldCheck },
];

export default function BottomNav({ currentView, isArabic, onNavigate }: BottomNavProps) {
  return (
    <nav
      aria-label={isArabic ? 'التنقل الرئيسي' : 'Main navigation'}
      className="noc-bottom-nav md:hidden"
      dir={isArabic ? 'rtl' : 'ltr'}
    >
      {ITEMS.map((item) => {
        const active = currentView === item.view || (item.also?.includes(currentView) ?? false);
        const Icon = item.icon;
        return (
          <button
            key={item.view}
            type="button"
            onClick={() => onNavigate(item.view)}
            aria-current={active ? 'page' : undefined}
            className={`noc-nav-item ${active ? 'is-active' : ''}`}
          >
            <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
            <span className="noc-nav-label-wrap">
              {active && <span className="noc-nav-dot" aria-hidden="true" />}
              <span className="noc-nav-label">{isArabic ? item.ar : item.en}</span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
