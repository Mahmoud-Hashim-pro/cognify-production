import React from 'react';
import { Home, LayoutGrid, MessageCircle, Settings } from 'lucide-react';

export type BottomNavId = 'home' | 'tools' | 'chat' | 'settings';

interface Props {
  active: BottomNavId;
  isArabic: boolean;
  onNavigate: (id: BottomNavId) => void;
}

/**
 * Bottom quick-navigation bar (Esraa, Dec 2026).
 * Four destinations that already exist in the app; it is an addition to the
 * sidebar, never a replacement. Fixed on purpose — she asked for the one
 * exception to the "nothing stays fixed" rule.
 */
export default function BottomNav({ active, isArabic, onNavigate }: Props) {
  const items: { id: BottomNavId; ar: string; en: string; Icon: any }[] = [
    { id: 'home', ar: 'الرئيسية', en: 'Home', Icon: Home },
    { id: 'tools', ar: 'الأدوات', en: 'Tools', Icon: LayoutGrid },
    { id: 'chat', ar: 'المحادثة', en: 'Chat', Icon: MessageCircle },
    { id: 'settings', ar: 'الإعدادات', en: 'Settings', Icon: Settings },
  ];

  return (
    <nav
      aria-label={isArabic ? 'التنقل السريع' : 'Quick navigation'}
      dir={isArabic ? 'rtl' : 'ltr'}
      className="bottom-nav lg:hidden fixed inset-x-0 bottom-0 z-40 bg-white dark:bg-[#0A2342] dark:bg-gradient-to-b dark:from-[#0E2745] dark:to-[#0A2342] border-t border-slate-200 dark:border-[#24476F] shadow-[0_-1px_3px_rgba(15,23,42,0.08)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] flex items-stretch justify-around px-1 min-h-[56px]"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {items.map(({ id, ar, en, Icon }) => {
        const isActive = active === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            aria-current={isActive ? 'page' : undefined}
            aria-label={isArabic ? ar : en}
            className={`flex-1 min-h-[56px] min-w-[64px] flex flex-col items-center justify-center gap-[2px] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#7DD3FC] transition-colors motion-reduce:transition-none`}
          >
            <span
              className={`flex items-center justify-center gap-1.5 px-3 py-1 rounded-full transition-all duration-300 ease-out motion-reduce:transition-none motion-reduce:duration-0 ${
                isActive ? 'bg-[#1769AA] text-white' : 'bg-transparent text-slate-600 dark:text-[#94A3B8]'
              }`}
            >
              <Icon
                className={`w-[20px] h-[20px] shrink-0 ${isActive ? 'drop-shadow-[0_0_6px_rgba(23,105,170,0.4)]' : ''}`}
                aria-hidden="true"
                strokeWidth={1.5}
                strokeLinecap="round"
                {...(isActive ? { fill: 'currentColor' } : {})}
              />
              <span className={`text-[11px] font-bold leading-[16px] ${isActive ? '' : 'text-slate-600 dark:text-[#94A3B8]'}`}>
                {isArabic ? ar : en}
              </span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
