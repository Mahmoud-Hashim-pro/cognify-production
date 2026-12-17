import React, { useState, useRef, useEffect, useMemo } from 'react';
import { scoreFeature } from '../lib/featureSearch';
import { 
  Menu, 
  ArrowLeft,
  Search, 
  Sun, 
  Moon, 
  User, 
  LogOut, 
  ChevronDown, 
  Home, 
  ChevronRight,
  X,
  Volume2,
  CheckCircle2,
  Eye
} from 'lucide-react';
import { UserProfile } from '../types';
import { ProductSectionId, getProductSection, PRODUCT_SECTIONS } from '../lib/sections';
import { isArabicLocale, localize, L } from '../lib/translations';
import { ThemeSelector, ThemeMode } from './ui/ThemeSelector';
import { logout } from '../lib/firebase';

export interface GlobalHeaderProps {
  profile: UserProfile;
  currentView: string;
  currentSection?: ProductSectionId | null;
  activeTab?: string;
  onMenuClick?: () => void;
  /** Whether the drawer this button opens is currently open. */
  isMenuOpen?: boolean;
  onNavigate?: (view: string, tab?: string) => void;
  onSelectSection?: (section: ProductSectionId) => void;
  onSearch?: (query: string) => void;
  isDarkMode: boolean;
  toggleTheme: () => void;
  setProfile: (p: UserProfile) => void;
  /** Saves the chosen UI language on the account, so it survives a reload. */
  onLanguageChange?: (lang: string) => void;
  onLogout?: () => void;
}

export const GlobalHeader: React.FC<GlobalHeaderProps> = ({
  profile,
  currentView,
  currentSection,
  activeTab,
  onMenuClick,
  isMenuOpen = false,
  onNavigate,
  onSelectSection,
  onSearch,
  isDarkMode,
  toggleTheme,
  setProfile,
  onLanguageChange,
  onLogout,
}) => {
  const isAr = isArabicLocale(profile.language);
  const isFr = profile.language === 'French';
  const t = (en: string, ar: string) => (isAr ? ar : L(en));

  // The home page owns its own search field, and its six section cards ARE the
  // section index (Esraa, Dec 2026). While home is open the header drops its
  // breadcrumb, its sections menu and its search box, so the six sections and
  // the search field are not announced twice on one screen.
  const isHome = currentView === 'disability' && !currentSection && (activeTab === 'hub' || !activeTab);

  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isSectionsOpen, setIsSectionsOpen] = useState(false);
  const sectionsRef = useRef<HTMLDivElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  // Real global search over every section feature (title + tags, AR & EN)
  const searchResults = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    const out: Array<{ id: string; title: string; section: string; targetView: string; targetTab?: string; score: number }> = [];
    for (const section of PRODUCT_SECTIONS) {
      for (const f of section.features) {
        const score = scoreFeature(f, q);
        if (score > 0) {
          out.push({
            id: f.id,
            title: isAr ? f.titleAr : L(f.titleEn),
            section: isAr ? section.titleAr : L(section.titleEn),
            targetView: f.targetView,
            targetTab: f.targetTab || f.targetTool,
            score,
          });
        }
      }
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 8);
  }, [searchQuery, isAr]);

  const handlePickResult = (r: { targetView: string; targetTab?: string }) => {
    setIsSearchOpen(false);
    setMobileSearchOpen(false);
    setSearchQuery('');
    if (onNavigate) onNavigate(r.targetView, r.targetTab);
  };

  // Cmd/Ctrl+K focuses the search box
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    if (isHome) return;
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isHome]);

  // Close the results dropdown on outside click / escape
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setIsSearchOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSearchOpen(false);
        setMobileSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onEsc);
    };
  }, []);
  
  const profileMenuRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click or escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setIsProfileMenuOpen(false);
      }
      if (sectionsRef.current && !sectionsRef.current.contains(e.target as Node)) {
        setIsSectionsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSectionsOpen(false);
        setIsProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Compute Dynamic Breadcrumbs / Title
  const getBreadcrumbTitle = () => {
    if (currentSection) {
      const secDef = getProductSection(currentSection);
      if (secDef) {
        return {
          sectionTitle: isAr ? `${secDef.numericOrder}. ${secDef.titleAr}` : `${secDef.numericOrder}. ${L(secDef.titleEn)}`,
          subTab: null,
        };
      }
    }

    if (currentView === 'disability') {
      if (activeTab === 'vision') {
        return {
          sectionTitle: t('1. See & Understand', '1. الرؤية والفهم'),
          subTab: t('Visual Assistant', 'المساعد البصري'),
        };
      }
      if (activeTab === 'deaf') {
        return {
          sectionTitle: t('5. Communicate', '5. التواصل والتعبير'),
          subTab: t('Live Captions', 'التفريغ المباشر'),
        };
      }
      if (activeTab === 'chat') {
        return {
          sectionTitle: t('Assistive Tutor', 'المعلم الميسر الذكي'),
          subTab: null,
        };
      }
      if (activeTab === 'settings') {
        return {
          sectionTitle: t('6. Personalize', '6. التخصيص والإعدادات'),
          subTab: t('Settings', 'الإعدادات'),
        };
      }
      if (activeTab === 'progress') {
        return {
          sectionTitle: t('My Progress', 'تقدمي'),
          subTab: null,
        };
      }
      return {
        sectionTitle: t('Home Dashboard', 'الرئيسية'),
        subTab: null,
      };
    }

    if (currentView === 'chat') {
      return {
        sectionTitle: t('Assistive Tutor', 'المعلم الميسر الذكي'),
        subTab: null,
      };
    }
    if (currentView === 'settings') {
      return {
        sectionTitle: t('6. Personalize', '6. التخصيص والإعدادات'),
        subTab: t('Settings', 'الإعدادات'),
      };
    }
    if (currentView === 'profile') {
      return {
        sectionTitle: t('My Progress & Profile', 'الملف الشخصي وتقدمي'),
        subTab: null,
      };
    }
    if (currentView === 'admin') {
      return {
        sectionTitle: t('Administration', 'لوحة الإدارة'),
        subTab: t('Users & Database', 'المستخدمين وقاعدة البيانات'),
      };
    }

    // Each workspace names itself (Esraa, 17 Dec): these five used to fall through to
    // "الرئيسية", so the header said Home on الإنتاجية and الحركة.
    if (currentView === 'productivity') {
      return { sectionTitle: t('Productivity', 'الإنتاجية'), subTab: null };
    }
    if (currentView === 'mobility') {
      return { sectionTitle: t('Mobility & Places', 'الحركة والأماكن'), subTab: null };
    }
    if (currentView === 'communication' || currentView === 'communicate') {
      return { sectionTitle: t('Communication', 'التواصل'), subTab: null };
    }
    if (currentView === 'book_studio') {
      return { sectionTitle: t('Book Studio', 'استوديو الكتب'), subTab: null };
    }
    if (currentView === 'chat') {
      return { sectionTitle: t('Conversation', 'المحادثة'), subTab: null };
    }
    if (currentView === 'audio_document_intelligence') {
      return { sectionTitle: t('Audio & Documents', 'الصوت والمستندات'), subTab: null };
    }

    return {
      sectionTitle: t('Home Dashboard', 'الرئيسية'),
      subTab: null,
    };
  };

  const breadcrumbs = getBreadcrumbTitle();
  const userInitial = (profile.name || profile.email || 'U').trim().charAt(0).toUpperCase();

  // Her saved access mode in words, not a raw English token; "not set" stays honest.
  const accessModeLabel = (() => {
    const mode = profile.accessibilityMode;
    if (!mode) return t('Access mode not set', 'نمط الوصول غير محدد');
    const labels: Record<string, [string, string]> = {
      Visual: ['Visual', 'بصري'],
      Hearing: ['Hearing', 'سمعي'],
      Motor: ['Motor', 'حركي'],
      Cognitive: ['Cognitive', 'إدراكي'],
      Speech: ['Speech', 'نطق'],
      Multiple: ['Multiple', 'متعدد'],
      None: ['General Access', 'وصول شامل'],
    };
    const pair = labels[mode];
    return pair ? t(pair[0], pair[1]) : mode;
  })();

  // Removed (Esraa, Dec 2026): the header bell and its panel. It carried two notices
  // derived from this same profile (passport active, onboarding unfinished) that the
  // page already tells her, and it opened over half the screen to do it. Nothing else
  // fed that list: it was computed inline from profile state, with no store behind it.
  // The unfinished-onboarding nudge now has no home; the setup flow itself is unchanged.

  const handleLanguageChange = (newLang: string) => {
    // Through the app when it can save the choice; local state alone was lost on reload.
    if (onLanguageChange) onLanguageChange(newLang);
    else setProfile({ ...profile, language: newLang as any });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchResults.length > 0) {
      handlePickResult(searchResults[0]);
    } else if (onSearch) {
      onSearch(searchQuery);
    } else if (onNavigate) {
      // Default to section search
      onNavigate('disability', 'hub');
    }
  };

  return (
    <header 
      aria-label={t('Global Application Header', 'شريط العنوان والتحكم الرئيسي')}
      className={`rf-chrome rf-chrome-glass sticky top-0 ${mobileSearchOpen ? 'h-auto flex-wrap py-2 md:h-[56px] md:flex-nowrap md:py-0' : 'h-[56px]'} w-full shrink-0 border-b ${
        isDarkMode 
          ? 'bg-[#0E2745]/95 border-[#1E2E44] text-slate-100' 
          : 'bg-white/95 border-[#D6E1EC] text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
      } backdrop-blur-md px-4 lg:px-6 flex items-center justify-between gap-1 sm:gap-3 z-30 transition-colors select-none`}
    >
      {/* ── LEFT ZONE: HAMBURGER (Mobile) + BRAND IDENTITY + BREADCRUMBS ── */}
      <div className="flex items-center gap-1 shrink-0">
        {/* The drawer's only opener (Esraa, 17 Dec): the merge left the menu with no
            button to open it, so the control was dead. This one is it. */}
        {onMenuClick && (
          <button
            type="button"
            onClick={onMenuClick}
            aria-label={t('Open main menu', 'فتح القائمة الرئيسية')}
            aria-haspopup="dialog"
            aria-expanded={isMenuOpen}
            title={t('Main menu', 'القائمة الرئيسية')}
            className="lg:hidden shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
          >
            <Menu className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
          </button>
        )}
        {/* Back: a bare chevron, no box. Hidden on the hub (home). */}
        {currentView !== 'disability' && currentView !== 'hub' && (
          <button
            type="button"
            onClick={() => onNavigate?.('disability', 'hub')}
            aria-label={t('Back', 'رجوع')}
            title={t('Back', 'رجوع')}
            className="shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
          >
            <ChevronRight className="w-5 h-5 rtl:rotate-180 text-[#94A3B8]" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true" />
          </button>
        )}
        {/* Brand Mark and Name */}
        <button
          type="button"
          onClick={() => onNavigate?.('disability', 'hub')}
          className="max-[399px]:hidden flex items-center gap-2 shrink-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] rounded-xl p-1 -m-1 transition-transform active:scale-95 text-start"
          title={t('Rafiqi Home', 'رئيسية رفيقي')}
          aria-label={t('Rafiqi Home', 'رئيسية رفيقي')}
        >
          <div className="w-8 h-8 max-sm:w-7 max-sm:h-7 rounded-xl bg-gradient-to-tr from-[#0D4778] to-[#1769AA] flex items-center justify-center text-white shadow-xs shrink-0">
            <span className="font-black text-sm tracking-tighter">R</span>
          </div>
          <div className="hidden sm:flex items-center gap-2">
            <span className="text-base font-black tracking-tight text-slate-900 dark:text-white leading-normal">
              Rafiqi
            </span>
            <span className="px-1.5 py-0.5 rounded-md text-xs font-extrabold bg-[#1769AA]/15 text-[#1769AA] dark:text-[#4B9FE1] border border-[#1769AA]/30 uppercase">
              A11y
            </span>
          </div>
        </button>

        {/* Separator */}
        <div className="hidden sm:block h-5 w-[1px] bg-slate-200 dark:bg-[#1E2E44] shrink-0" aria-hidden="true" />

        {/* Dynamic Breadcrumbs — not on the home page: it would repeat the section
            name the cards already carry. */}
        {!isHome && (
        <nav aria-label={t('Breadcrumbs', 'مسار الصفحة')} className="max-sm:hidden flex items-center gap-2 text-xs sm:text-sm font-bold min-w-0 overflow-hidden">
          <button
            type="button"
            onClick={() => onNavigate?.('disability', 'hub')}
            className={`flex items-center gap-1 px-1.5 py-1 rounded-xl text-slate-500 dark:text-slate-400 hover:text-[#1769AA] dark:hover:text-[#4B9FE1] transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]`}
            title={t('Return to Home Dashboard', 'الرجوع للرئيسية')}
          >
            <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">{t('Home', 'الرئيسية')}</span>
          </button>

          <ChevronRight className={`w-3.5 h-3.5 text-slate-400 shrink-0 ${isAr ? 'rotate-180' : ''}`} aria-hidden="true" />

          <span className="text-slate-900 dark:text-white text-lg sm:text-xl font-black truncate min-w-0 max-w-[52vw] sm:max-w-none" title={breadcrumbs.sectionTitle}>
            {breadcrumbs.sectionTitle}
          </span>

          {breadcrumbs.subTab && (
            <>
              <ChevronRight className={`w-3.5 h-3.5 text-slate-400 shrink-0 ${isAr ? 'rotate-180' : ''}`} aria-hidden="true" />
              <span className="text-[#1769AA] dark:text-[#4B9FE1] font-bold truncate min-w-0 max-w-[26vw]" title={breadcrumbs.subTab}>
                {breadcrumbs.subTab}
              </span>
            </>
          )}
        </nav>
        )}
      </div>

      {/* ── SECTIONS MENU (desktop): the six sections in one place.
             Not on the home page, where the cards are the only index. ── */}
      {!isHome && (
      <div className="hidden lg:block relative shrink-0" ref={sectionsRef}>
        <button
          type="button"
          onClick={() => setIsSectionsOpen((v) => !v)}
          aria-expanded={isSectionsOpen}
          aria-haspopup="true"
          data-testid="header-sections-menu"
          className={`min-h-[48px] px-3 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] ${
            isDarkMode ? 'border-[#24476F] text-slate-200 hover:bg-slate-800' : 'border-slate-200 text-slate-800 hover:bg-slate-100'
          }`}
        >
          <span>{t('Sections', 'الأقسام')}</span>
          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        {isSectionsOpen && (
          <div
            role="menu"
            aria-label={t('Sections', 'الأقسام')}
            className={`absolute top-full mt-2 start-0 w-64 p-1.5 rounded-2xl border shadow-xl z-50 ${
              isDarkMode ? 'bg-[#112C4F] border-[#24476F] text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            {PRODUCT_SECTIONS.map((sec) => (
              <button
                key={sec.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsSectionsOpen(false);
                  onSelectSection?.(sec.id);
                }}
                className={`w-full min-h-[48px] px-3 rounded-xl text-start text-sm font-semibold flex items-center justify-between gap-2 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] ${
                  currentSection === sec.id
                    ? 'bg-[#1769AA]/15 text-[#1769AA] dark:text-[#4B9FE1]'
                    : isDarkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                }`}
              >
                <span className="truncate">{sec.numericOrder}. {isAr ? sec.titleAr : L(sec.titleEn)}</span>
                <span className="text-xs opacity-60 shrink-0">{sec.features.length}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      )}

      {/* ── CENTER ZONE: SEARCH INPUT — hidden on home, which has its own ── */}
      {!isHome && (
      <div
        className={`${
          mobileSearchOpen
            ? 'flex order-last basis-full w-full pb-2 md:order-none md:basis-auto md:w-auto md:pb-0'
            : 'hidden md:flex'
        } flex-1 max-w-md mx-2 max-md:max-w-none max-md:mx-0`}
        ref={searchBoxRef}
        data-testid="header-search-box"
      >
        <form onSubmit={handleSearchSubmit} className="relative w-full">
          <div className="absolute top-0 h-11 md:h-full start-0 ps-3 flex items-center pointer-events-none text-slate-400">
            <Search className="w-4 h-4" aria-hidden="true" />
          </div>
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setIsSearchOpen(true);
            }}
            onFocus={() => setIsSearchOpen(true)}
            role="combobox"
            aria-expanded={isSearchOpen && searchQuery.trim().length > 0}
            aria-controls="global-search-results"
            aria-autocomplete="list"
            placeholder={t('Search tools, features, sign dictionary...', 'ابحث في الأدوات، الميزات، وقاموس الإشارة...')}
            className={`w-full min-h-[48px] md:min-h-[40px] text-sm md:text-xs font-medium ps-9 pe-12 py-2 rounded-xl border ${
              isDarkMode 
                ? 'bg-[#112C4F] border-[#24476F] text-white placeholder-slate-400 focus:border-[#1769AA]' 
                : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:border-[#1769AA]'
            } transition-all outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:ring-2 focus:ring-[#1769AA]/30`}
            aria-label={t('Global search', 'البحث العام في رفيقي')}
          />
          <div className="absolute top-0 h-11 md:h-full end-0 pe-2.5 flex items-center pointer-events-none">
            <kbd className="hidden lg:inline px-1.5 py-0.5 text-xs font-mono text-slate-400 bg-slate-200 dark:bg-slate-800 rounded border border-slate-300 dark:border-slate-700">
              ⌘K
            </kbd>
          </div>

          {/* Live results dropdown */}
          {isSearchOpen && searchQuery.trim().length > 0 && (
            <div
              id="global-search-results"
              role="listbox"
              aria-label={t('Search results', 'نتائج البحث')}
              className={`max-md:static md:absolute md:top-full mt-2 start-0 end-0 rounded-2xl border shadow-xl z-50 overflow-hidden ${
                isDarkMode ? 'bg-[#112C4F] border-[#24476F] text-white' : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              {searchResults.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4 px-3">
                  {t('No tools match your search.', 'مفيش أدوات مطابقة لبحثك.')}
                </p>
              ) : (
                searchResults.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    role="option"
                    aria-selected="false"
                    onClick={() => handlePickResult(r)}
                    className={`w-full text-start px-3.5 py-2.5 flex flex-col gap-0.5 cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1769AA] ${
                      isDarkMode ? 'hover:bg-[#17355C]' : 'hover:bg-slate-100'
                    }`}
                  >
                    <span className="text-xs font-bold leading-normal">{r.title}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{r.section}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </form>
      </div>
      )}

      {/* ── RIGHT ZONE: LANGUAGE, THEME, NOTIFICATIONS & PROFILE MENU ── */}
      <div className="flex items-center gap-0.5 sm:gap-3 shrink-0">
        {/* Phone: search icon opens the search box (the home page has its own field) */}
        {!isHome && (
        <button
          type="button"
          onClick={() => {
            const next = !mobileSearchOpen;
            setMobileSearchOpen(next);
            if (next) setTimeout(() => searchInputRef.current?.focus(), 50);
          }}
          data-testid="header-search-toggle"
          aria-expanded={mobileSearchOpen}
          aria-label={t('Search tools', 'ابحث عن أداة')}
          className={`md:hidden min-h-[44px] min-w-[44px] rounded-full border flex items-center justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] ${
            isDarkMode ? 'border-[#24476F] text-slate-200 hover:bg-slate-800' : 'border-slate-200 text-slate-800 hover:bg-slate-100'
          }`}
        >
          <Search className="w-5 h-5" aria-hidden="true" />
        </button>
        )}

        {/* Removed (Esraa, Dec 2026): the header eye was a fifth door to the vision camera and
            collided with the floating accessibility-panel eye. The camera stays reachable from the
            See & Understand section, the home quick action, and the voice button. */}

        {/* Language Switcher */}
        <div
          role="group"
          aria-label={t('Language Selector', 'اختيار اللغة')}
          className="hidden sm:flex items-center gap-0.5 p-0.5 bg-transparent rounded-full"
        >
          <button
            type="button"
            onClick={() => handleLanguageChange('Arabic')}
            aria-pressed={isAr}
            lang="ar"
            className={`px-2.5 py-1 min-h-[44px] rounded-full text-xs font-bold transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] ${
              isAr
                ? 'bg-[#1769AA] text-white shadow-xs'
                : 'text-white/80 hover:text-white'
            }`}
          >
            عربي
          </button>
          <button
            type="button"
            onClick={() => handleLanguageChange('English')}
            aria-pressed={!isAr && !isFr}
            lang="en"
            className={`px-2.5 py-1 min-h-[44px] rounded-full text-xs font-bold transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] ${
              !isAr && !isFr
                ? 'bg-[#1769AA] text-white shadow-xs'
                : 'text-white/80 hover:text-white'
            }`}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => handleLanguageChange('French')}
            aria-pressed={isFr}
            lang="fr"
            className={`px-2.5 py-1 min-h-[44px] rounded-full text-xs font-bold transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] ${
              isFr
                ? 'bg-[#1769AA] text-white shadow-xs'
                : 'text-white/80 hover:text-white'
            }`}
          >
            FR
          </button>
        </div>

        {/* Theme Selector (Light, Dark, System) */}
        <ThemeSelector
          variant="compact"
          language={isAr ? 'Arabic' : 'English'}
          className="shadow-xs hidden lg:inline-flex"
        />
        {/* Phones: one compact theme square showing the current mode (Esraa, Dec 2026). */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDarkMode ? t('Switch to light mode', 'التبديل للوضع النهاري') : t('Switch to dark mode', 'التبديل للوضع الليلي')}
          title={isDarkMode ? t('Light mode', 'الوضع النهاري') : t('Dark mode', 'الوضع الليلي')}
          className="lg:hidden shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
        >
          {isDarkMode
            ? <Moon className="w-5 h-5 text-[#94A3B8]" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true" />
            : <Sun className="w-5 h-5 text-[#94A3B8]" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true" />}
        </button>

        {/* User Profile Menu Dropdown */}
        <div className="relative" ref={profileMenuRef}>
          <button
            type="button"
            onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
            aria-expanded={isProfileMenuOpen}
            aria-haspopup="true"
            aria-label={t('Open user profile menu', 'فتح قائمة المستخدم')}
            /* The control is box-less; its glass comes from the chrome, so the ink
               has to come from the theme too: dark on the light glass, light on
               the dark one. The ring follows the same rule, or it disappears. */
            className="rf-account-control flex items-center gap-2 p-1.5 min-h-[48px] rounded-xl bg-transparent border-0 text-[#0B1220] dark:text-white cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] dark:focus-visible:ring-white/70 hover:bg-white/10 transition-all" 
          >
            <div className="w-7 h-7 rounded-xl bg-transparent text-[#0B1220] dark:text-white text-xs font-bold flex items-center justify-center shrink-0">
              {profile.photoURL ? (
                <img src={profile.photoURL} alt="" className="w-full h-full object-cover rounded-xl" />
              ) : (
                userInitial
              )}
            </div>
            <span className="text-xs font-bold hidden sm:inline max-w-[100px] truncate text-slate-800 dark:text-slate-200">
              {profile.name || profile.email?.split('@')[0] || 'User'}
            </span>
            <ChevronDown className={`max-sm:hidden w-3.5 h-3.5 text-slate-400 transition-transform ${isProfileMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          {isProfileMenuOpen && (
            <div 
              role="menu"
              aria-label={t('User options', 'خيارات الحساب')}
              className={`absolute end-0 mt-2 w-64 rounded-2xl border ${
                isDarkMode ? 'bg-[#112C4F] border-[#24476F] text-white' : 'bg-white border-slate-200 text-slate-900'
              } shadow-xl p-2 z-50 text-start space-y-1 animate-in fade-in duration-150`}
            >
              {/* User info chip: only what her account really has. The access-mode pill
                  is gone (Esraa, Dec 15): she asked for that label under her name to be
                  deleted, not reworded, and it was the same label in another place. */}
              <div className="p-2.5 pb-2 border-b border-slate-200 dark:border-[#24476F] mb-1">
                {profile.name && <p className="text-xs font-black truncate">{profile.name}</p>}
                {profile.email && <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{profile.email}</p>}
              </div>

              {/* Language (phone: the header switcher is hidden) */}
              <div role="group" aria-label={t('Language Selector', 'اختيار اللغة')} className="sm:hidden flex items-center gap-1 px-2 pb-2 border-b border-slate-200 dark:border-[#24476F] mb-1">
                {([['Arabic', 'عربي'], ['English', 'EN'], ['French', 'FR']] as const).map(([code, label]) => {
                  const active = code === 'Arabic' ? isAr : code === 'French' ? isFr : !isAr && !isFr;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => { handleLanguageChange(code); setIsProfileMenuOpen(false); }}
                      aria-pressed={active}
                      lang={code === 'Arabic' ? 'ar' : code === 'French' ? 'fr' : 'en'}
                      className={`flex-1 min-h-[44px] rounded-xl text-xs font-bold cursor-pointer ${active ? 'bg-[#1769AA] text-white' : 'text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#24476F]'}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* Menu items */}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  onNavigate?.('profile');
                }}
                className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer ${
                  isDarkMode ? 'hover:bg-slate-800 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                }`}
              >
                <User className="w-4 h-4 text-[#1769AA] dark:text-[#4B9FE1]" />
                <span>{t('Profile & Passport', 'الملف الشخصي وجواز التيسير')}</span>
              </button>

              <div className="pt-1 border-t border-slate-200 dark:border-[#24476F]">
                <button
                  type="button"
                  role="menuitem"
                  onClick={async () => {
                    setIsProfileMenuOpen(false);
                    if (onLogout) {
                      onLogout();
                    } else {
                      await logout();
                    }
                  }}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{t('Sign Out', 'تسجيل الخروج')}</span>
                </button>
              </div>
            </div>
          )}
        </div>

      </div>
    </header>
  );
};

export default GlobalHeader;
