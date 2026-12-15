import React from 'react';
import { ZoomIn, ZoomOut, SunMedium, Moon, Search, Bookmark, Eye } from 'lucide-react';
import { isArabicLocale, localize } from '../../lib/translations';

export type FontScale = 'sm' | 'base' | 'lg' | 'xl';

export interface ChatErgonomicsBarProps {
  fontScale: FontScale;
  onChangeFontScale: (scale: FontScale) => void;
  isEyeComfort: boolean;
  onToggleEyeComfort: () => void;
  onOpenSearch: () => void;
  bookmarksCount: number;
  onOpenBookmarks: () => void;
  language?: string;
}

const SCALE_ORDER: FontScale[] = ['sm', 'base', 'lg', 'xl'];

export default function ChatErgonomicsBar({
  fontScale,
  onChangeFontScale,
  isEyeComfort,
  onToggleEyeComfort,
  onOpenSearch,
  bookmarksCount,
  onOpenBookmarks,
  language = 'Arabic',
}: ChatErgonomicsBarProps) {
  const isAr = isArabicLocale(language);

  const currentIndex = SCALE_ORDER.indexOf(fontScale);

  const handleDecreaseFont = () => {
    if (currentIndex > 0) {
      onChangeFontScale(SCALE_ORDER[currentIndex - 1]);
    }
  };

  const handleIncreaseFont = () => {
    if (currentIndex < SCALE_ORDER.length - 1) {
      onChangeFontScale(SCALE_ORDER[currentIndex + 1]);
    }
  };

  const scaleLabels: Record<FontScale, { en: string; ar: string }> = {
    sm: { en: 'Small (14px)', ar: 'صغير (14px)' },
    base: { en: 'Normal (16px)', ar: 'عادي (16px)' },
    lg: { en: 'Comfort (18px)', ar: 'مريح (18px)' },
    xl: { en: 'Large (20px)', ar: 'كبير (20px)' },
  };

  return (
    <div className="flex items-center gap-1.5 p-1 rounded-[16px] bg-[#141419] border border-[#232327] shadow-md backdrop-blur-md">
      {/* Font Scaler Controls */}
      <div className="flex items-center bg-[#0C0C0F] border border-[#232327] rounded-[12px] p-0.5">
        <button
          type="button"
          onClick={handleDecreaseFont}
          disabled={currentIndex === 0}
          className="p-1 rounded-[12px] text-[#A7A7AD] hover:text-[#E4C766] disabled:opacity-30 disabled:hover:text-[#A7A7AD] transition-colors"
          title={localize(language, 'Decrease font size (A-)', 'تصغير حجم الخط (A-)')}
          aria-label={localize(language, 'Decrease font size', 'تصغير حجم الخط')}
        >
          <span className="text-xs font-black leading-none px-1">A-</span>
        </button>

        <span
          className="px-1.5 text-xs font-bold text-[#E4C766] font-mono select-none"
          title={localize(language, scaleLabels[fontScale].en, scaleLabels[fontScale].ar)}
        >
          {fontScale === 'sm' ? '85%' : fontScale === 'base' ? '100%' : fontScale === 'lg' ? '115%' : '130%'}
        </span>

        <button
          type="button"
          onClick={handleIncreaseFont}
          disabled={currentIndex === SCALE_ORDER.length - 1}
          className="p-1 rounded-[12px] text-[#A7A7AD] hover:text-[#E4C766] disabled:opacity-30 disabled:hover:text-[#A7A7AD] transition-colors"
          title={localize(language, 'Increase font size (A+)', 'تكبير حجم الخط (A+)')}
          aria-label={localize(language, 'Increase font size', 'تكبير حجم الخط')}
        >
          <span className="text-xs font-black leading-none px-1">A+</span>
        </button>
      </div>

      {/* Eye-Comfort Warm Sepia Mode Toggle */}
      <button
        type="button"
        onClick={onToggleEyeComfort}
        className={`flex items-center gap-1 px-2 py-1 rounded-[12px] text-xs font-bold transition-all border ${
          isEyeComfort
            ? 'bg-[#1A1A1F]/60 border-[#E4C766]/60 text-[#E4C766] shadow-md shadow-[#1A1A1F]/20'
            : 'bg-[#1A1A1F] border-[#232327]/50 text-[#A7A7AD] hover:text-[#E4C766] hover:border-[#E4C766]/40'
        }`}
        title={localize(
          language,
          isEyeComfort ? 'Disable Warm Reading Mode' : 'Enable Eye-Comfort Warm Reading Mode (Anti-Blue Light)',
          isEyeComfort ? 'تعطيل وضع القراءة الدافئ' : 'تفعيل وضع القراءة الدافئ المريح للعين (تقليل الضوء الأزرق)'
        )}
      >
        <Eye className={`w-3.5 h-3.5 ${isEyeComfort ? 'text-[#E4C766] fill-[#E4C766]/20' : 'text-[#A7A7AD]'}`} />
        <span className="hidden md:inline text-xs">
          {isEyeComfort
            ? localize(language, 'Warm Hue', 'قراءة دافئة')
            : localize(language, 'Comfort', 'راحة العين')}
        </span>
      </button>

      {/* In-Session Quick Search */}
      <button
        type="button"
        onClick={onOpenSearch}
        className="p-1.5 rounded-[12px] bg-[#1A1A1F] border border-[#232327]/50 text-[#A7A7AD] hover:text-[#E4C766] hover:border-[#E4C766]/40 transition-colors"
        title={localize(language, 'Search within this chat session', 'بحث داخل هذه المحادثة')}
        aria-label={localize(language, 'Search within chat', 'بحث داخل المحادثة')}
      >
        <Search className="w-3.5 h-3.5" />
      </button>

      {/* Bookmarks Drawer Trigger */}
      <button
        type="button"
        onClick={onOpenBookmarks}
        className={`flex items-center gap-1 px-2 py-1 rounded-[12px] text-xs font-bold transition-all border ${
          bookmarksCount > 0
            ? 'bg-[#1A1A1F]/40 border-[#E4C766]/40 text-[#E4C766] hover:bg-[#1A1A1F]/60'
            : 'bg-[#1A1A1F] border-[#232327]/50 text-[#A7A7AD] hover:text-[#E4C766]'
        }`}
        title={localize(language, 'Open saved key takeaways', 'فتح بنك الأفكار والإجابات المحفوظة')}
      >
        <Bookmark className={`w-3.5 h-3.5 ${bookmarksCount > 0 ? 'fill-[#E4C766] text-[#E4C766]' : 'text-[#A7A7AD]'}`} />
        {bookmarksCount > 0 && (
          <span className="text-xs font-mono px-1 py-0.2 rounded-full bg-[#E4C766]/20 text-[#E4C766]">
            {bookmarksCount}
          </span>
        )}
      </button>
    </div>
  );
}
