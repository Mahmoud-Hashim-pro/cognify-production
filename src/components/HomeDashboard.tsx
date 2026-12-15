import React, { useEffect, useMemo, useRef, useState } from 'react';
import { scoreFeature } from '../lib/featureSearch';
import { UserProfile, ChatThread } from '../types';
import {
  PRODUCT_SECTIONS,
  ProductSectionId,
  getSectionIconComponent,
} from '../lib/sections';
import { isArabicLocale, L, isFrenchActive } from '../lib/translations';
import { sectionToolButtons } from './SectionToolBar';
import { FEATURE_SHORT_NAMES } from '../lib/sectionShortNames';
import {
  toArabicIndic,
  arabicDateLabel,
  arabicRecentLabel,
} from '../lib/arabicNumerals';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  MessageSquare,
  Search,
  X,
} from 'lucide-react';

export interface HomeDashboardProps {
  profile: UserProfile;
  onSelectSection: (sectionId: ProductSectionId) => void;
  onSelectTab: (tab: any) => void;
  onNavigate?: (view: string, tab?: string) => void;
  /**
   * Opens one saved conversation. The sidebar keeps the full conversation list
   * (that is how she reopens a chat); the home page carries one row only, so the
   * same conversation is never offered twice on one screen.
   */
  onOpenThread?: (threadId: string) => void;
  onSignOut?: () => void;
  isDarkMode: boolean;
}

interface SearchHit {
  key: string;
  kind: 'section' | 'feature';
  sectionId: ProductSectionId;
  sectionTitle: string;
  title: string;
  detail: string;
  iconName: string;
  targetView?: string;
  targetTab?: string;
}

/**
 * Home page — direction «فهرس هادئ» (approved Dec 2026).
 *
 * Reading order is the page's job here: the six sections appear exactly once,
 * as cards. There is no breadcrumb, no top-bar sections menu and no second
 * search field on this page (GlobalHeader hides all three while home is open),
 * so a screen reader hears each section once instead of three times.
 */
export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  profile,
  onSelectSection,
  onSelectTab,
  onNavigate,
  onOpenThread,
  onSignOut,
  isDarkMode,
}) => {
  const isAr = isArabicLocale(profile.language);
  const t = (en: string, ar: string) => (isAr ? ar : L(en));

  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const firstResultRef = useRef<HTMLButtonElement>(null);

  // ── Numerals: Arabic-Indic everywhere on this page ──
  const toolsWord = (n: number) =>
    isAr ? `${toArabicIndic(n)} أدوات` : isFrenchActive() ? `${n} outils` : `${n} tools`;

  // ── Greeting ──
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    const name = profile.name || profile.email?.split('@')[0] || (isAr ? 'صديقي' : isFrenchActive() ? 'ami' : 'Friend');
    if (hour < 12) {
      return isAr ? `صباح الخير، ${name}` : isFrenchActive() ? `Bonjour, ${name}` : `Good morning, ${name}`;
    }
    if (hour < 18) {
      return isAr ? `مساء الخير، ${name}` : isFrenchActive() ? `Bon après-midi, ${name}` : `Good afternoon, ${name}`;
    }
    return isAr ? `مساء الخير، ${name}` : isFrenchActive() ? `Bonsoir, ${name}` : `Good evening, ${name}`;
  }, [profile.name, profile.email, isAr]);

  const todayLabel = useMemo(() => {
    const today = new Date();
    if (!isAr) {
      return today.toLocaleDateString(isFrenchActive() ? 'fr-FR' : 'en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      });
    }
    const date = arabicDateLabel(today);
    return profile.city ? `${date} · ${profile.city}` : date;
  }, [isAr, profile.city]);

  // ── Search: every tool in every section, plus the sections themselves ──
  const searchHits = useMemo<SearchHit[]>(() => {
    const q = searchQuery.trim();
    if (!q) return [];

    const hits: Array<SearchHit & { score: number }> = [];

    PRODUCT_SECTIONS.forEach((sec) => {
      const sectionTitle = isAr ? sec.titleAr : L(sec.titleEn);
      const sectionText = [sec.titleEn, sec.titleAr, sec.shortExplanationEn, sec.shortExplanationAr]
        .join(' ')
        .toLowerCase();
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      if (words.length > 0 && words.every((w) => sectionText.includes(w))) {
        hits.push({
          key: `section-${sec.id}`,
          kind: 'section',
          sectionId: sec.id,
          sectionTitle,
          title: sectionTitle,
          detail: isAr ? sec.shortExplanationAr : L(sec.shortExplanationEn),
          iconName: sec.iconName,
          score: 6,
        });
      }

      sec.features.forEach((feature) => {
        const score = scoreFeature(feature, q);
        if (score <= 0) return;
        const short = FEATURE_SHORT_NAMES[feature.id];
        hits.push({
          key: `feature-${feature.id}`,
          kind: 'feature',
          sectionId: sec.id,
          sectionTitle,
          title: isAr ? feature.titleAr : L(feature.titleEn),
          detail: short ? (isAr ? short[1] : L(short[0])) : isAr ? feature.descAr : L(feature.descEn),
          iconName: feature.iconName,
          targetView: feature.targetView,
          targetTab: feature.targetTab,
          score,
        });
      });
    });

    return hits
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map(({ score, ...hit }) => hit);
  }, [searchQuery, isAr]);

  const openSearchHit = (hit: SearchHit) => {
    setSearchQuery('');
    if (hit.kind === 'section') {
      onSelectSection(hit.sectionId);
      return;
    }
    if (hit.targetView === 'disability') {
      if (hit.targetTab) onSelectTab(hit.targetTab);
      else onSelectSection(hit.sectionId);
      return;
    }
    if (hit.targetView && onNavigate) {
      onNavigate(hit.targetView === 'communicate' ? 'communication' : hit.targetView, hit.targetTab);
      return;
    }
    if (hit.targetTab) {
      onSelectTab(hit.targetTab);
      return;
    }
    onSelectSection(hit.sectionId);
  };

  // Ctrl/⌘ + K focuses the page search. The header's own shortcut is off on home.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchHits.length > 0) openSearchHit(searchHits[0]);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && searchHits.length > 0) {
      e.preventDefault();
      firstResultRef.current?.focus();
    }
    if (e.key === 'Escape') {
      setSearchQuery('');
    }
  };

  // ── One recent conversation, the most recent one ──
  const lastThread: ChatThread | undefined = useMemo(() => {
    const threads = profile.chatThreads || [];
    if (threads.length === 0) return undefined;
    return [...threads].sort(
      (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
    )[0];
  }, [profile.chatThreads]);

  const openLastThread = () => {
    if (lastThread && onOpenThread) {
      onOpenThread(lastThread.id);
      return;
    }
    onNavigate?.('chat');
  };

  // A section's badge counts the tools that ship. Some sections list their own
  // door card as one more entry, and that entry is not a tool (dead controls,
  // Dec 2026: «٧ أدوات» on a card that opens six is the padding she objects to).
  const toolsInSection = (sec: (typeof PRODUCT_SECTIONS)[number]) => sec.toolCount ?? sec.features.length;
  const totalTools = PRODUCT_SECTIONS.reduce((sum, sec) => sum + toolsInSection(sec), 0);

  // Surfaces, following her reference (Esraa, Dec 2026: «بص الابيض هنا حلو ازاي»).
  // Light: pure white cards on the app's tinted page, separated by a soft drop
  // shadow and a large radius instead of a drawn border — the hairline below is
  // barely there and exists only to keep the edge crisp on cheap phone screens.
  // Dark: the shadow goes and a real border carries the same hierarchy.
  // Sky blue is the accent on interactive things only, and never as text colour on
  // white: #232327 is 4.0:1 (icons and chevrons, where 3:1 is the floor) and the
  // filled primary uses #232327 at 5.9:1 so its white label still passes 4.5:1.
  // Home-only gradient/glass variant (Esraa, Dec 2026). The panel is near-opaque
  // white so every character sits on a solid surface; only the wash behind the
  // page and the accent gradient carry colour.
  const cardSurface = '';
  const titleColor = isDarkMode ? 'text-white' : 'text-[#08080A]';
  // Light secondary darkened from #B08F1F so it still clears 4.5:1 on the
  // strongest part of the page field (the violet bloom sits behind the greeting).
  const bodyColor = isDarkMode ? 'text-[#A7A7AD]' : 'text-[#232327]';
  const rowDivider = isDarkMode ? 'border-[#232327]' : 'border-[#E4C766]';
  const accentText = isDarkMode ? 'text-[#D9BE5C]' : 'text-[#232327]';
  // Glyph ramp: white on #E4C766..#E4C766 stays above the 3:1 icon floor.
  // Same accent as the Search button: one accent for every action on the page.
  const iconTile = 'rf-accent-solid';
  const focusRing =
    'outline-none focus-visible:ring-2 focus-visible:ring-[#232327] focus-visible:ring-offset-2 focus-visible:ring-offset-white';

  const Chevron = isAr ? ChevronLeft : ChevronRight;

  return (
    // pb-40 clears the fixed chrome at the bottom of the phone: the voice dock sits
    // 12px + safe area off the floor and is ~56px tall, so 96px (pb-24) let the last
    // card slide under it (Esraa, Dec 2026). The two section headings carry
    // scroll-mt-24 so a jump to them never lands beneath the sticky header.
    <div className="max-w-6xl mx-auto pb-40 space-y-7 sm:space-y-9 text-start">

      {/* ── A. WELCOME ───────────────────────────────────────────────── */}
      <section aria-label={t('Personal welcome', 'الترحيب الشخصي')} className="space-y-2">
        <p className="flex items-center gap-2.5 text-[11px] uppercase tracking-[0.18em] font-medium text-white/60">
          <div className="relative shrink-0" ref={accountRef}>
            <button
              type="button"
              onClick={() => setAccountOpen((v) => !v)}
              aria-expanded={accountOpen}
              aria-haspopup="menu"
              aria-label={t('Account menu', 'قائمة الحساب')}
              className="grid place-items-center w-11 h-11 -ms-2 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#E4C766] rounded-full"
            >
              <svg width="13" height="18" viewBox="0 0 13 18" fill="none" aria-hidden="true">
                <path d="M2 1.2h10M2 1.2v15.6M2 9h7.5M2 16.8h10" stroke="#E4C766" strokeWidth="1.5" strokeLinecap="square" />
              </svg>
            </button>
            {accountOpen && (
              <div
                role="menu"
                className="absolute start-0 top-full mt-1 z-50 w-44 rounded-[16px] border border-white/10 bg-[#08080A] p-1 shadow-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setAccountOpen(false); onNavigate?.('profile'); }}
                  className="w-full text-start px-3 py-3 rounded-[12px] text-sm text-white hover:bg-white/5 cursor-pointer"
                >
                  {t('Profile', 'الملف الشخصي')}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setAccountOpen(false); onSignOut?.(); }}
                  className="w-full text-start px-3 py-3 rounded-[12px] text-sm text-white/80 hover:bg-white/5 cursor-pointer"
                >
                  {t('Sign out', 'تسجيل الخروج')}
                </button>
              </div>
            )}
          </div>
          <span className="w-1.5 h-1.5 rounded-full bg-[#C9A227] shrink-0" aria-hidden="true" />
          <span>{todayLabel}</span>
        </p>
        <h1 className="font-serif-ar text-[34px] leading-[1.25] text-white sm:text-5xl">
          {greeting}
        </h1>
        <p className="text-sm sm:text-base leading-relaxed max-w-2xl text-white">
          {t(
            'Your companion at every step toward full independence in learning, communication, and daily life.',
            'رفيقك في كل خطوة نحو استقلالية كاملة في التعليم، والتواصل، والحياة اليومية.'
          )}
        </p>
      </section>

      {/* ── B. ONE SEARCH FIELD (it really searches) ─────────────────── */}
      <section aria-label={t('Search tools', 'البحث في الأدوات')} className="space-y-2">
        <form role="search" onSubmit={handleSearchSubmit} className="relative">
          <div
            className="flex items-center gap-2 border-b border-white/15 min-h-[52px] transition-colors"
          >
            <Search className={`w-5 h-5 shrink-0 ${accentText}`} aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder={t(
                'Search any tool, for example: the visual assistant',
                'ابحث عن أي أداة، مثل: المساعد البصري'
              )}
              aria-label={t('Search every tool in Rafiqi', 'البحث في كل أدوات رفيقي')}
              aria-describedby="home-search-status"
              className={`flex-1 min-w-0 min-h-[56px] bg-transparent text-sm sm:text-base font-medium outline-none ${
                isDarkMode ? 'text-white placeholder-slate-400' : 'text-[#141419] placeholder-[#B08F1F]'
              }`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label={t('Clear search', 'مسح البحث')}
                className={`min-h-[48px] min-w-[48px] grid place-items-center rounded-[12px] cursor-pointer ${focusRing} ${
                  isDarkMode ? 'text-[#D6D3CB] hover:bg-[#141419]' : 'text-[#232327] hover:bg-[#F4F1EA]'
                }`}
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
            <kbd
              className={`hidden sm:inline-block px-2 py-1 rounded-[12px] text-[11px] font-mono border ${
                isDarkMode ? 'border-[#232327] text-[#D6D3CB]' : 'border-[#E4C766] text-[#232327]'
              }`}
              aria-hidden="true"
            >
              Ctrl K
            </kbd>
            <button
              type="submit"
              className="min-h-[44px] px-2 text-sm font-medium text-[#C9A227] cursor-pointer outline-none"
            >
              {t('Search', 'ابحث')}
            </button>
          </div>
        </form>

        <p id="home-search-status" role="status" aria-live="polite" className="text-xs font-semibold text-white">
          {searchQuery.trim()
            ? searchHits.length > 0
              ? isAr
                ? `${toArabicIndic(searchHits.length)} نتيجة`
                : `${searchHits.length} results`
              : t('No tool matches your search.', 'لا توجد أداة تطابق بحثك.')
            : ''}
        </p>

        {searchQuery.trim() && searchHits.length > 0 && (
          <div className={`overflow-hidden ${cardSurface}`}>
            <ul>
              {searchHits.map((hit, index) => {
                const HitIcon = getSectionIconComponent(hit.iconName);
                return (
                  <li key={hit.key} className={`border-b last:border-b-0 ${rowDivider}`}>
                    <button
                      ref={index === 0 ? firstResultRef : undefined}
                      type="button"
                      onClick={() => openSearchHit(hit)}
                      className={`w-full min-h-[56px] px-4 py-2 flex items-center justify-between gap-3 text-start cursor-pointer transition-colors ${focusRing} ${
                        isDarkMode ? 'hover:bg-[#1A1A1F]' : 'hover:bg-[#E4C766]'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <HitIcon className={`w-4 h-4 shrink-0 ${accentText}`} aria-hidden="true" />
                        <span className="min-w-0">
                          <span className={`block text-sm font-bold truncate ${titleColor}`}>{hit.title}</span>
                          <span className={`block text-xs truncate ${bodyColor}`}>{hit.detail}</span>
                        </span>
                      </span>
                      <span className={`shrink-0 text-xs font-bold px-2 py-1 rounded-full ${
                        isDarkMode ? 'bg-[#E4C766]/15 text-[#D9BE5C]' : 'bg-[#E4C766] text-[#232327]'
                      }`}>
                        {hit.sectionTitle}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {/* ── C. THE SIX SECTIONS (the only place they are named on this page) ── */}
      <section aria-labelledby="home-sections-heading" className="space-y-3 scroll-mt-24">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-white/15 pb-3">
          <h2 id="home-sections-heading" className="font-serif-ar text-[26px] leading-tight text-white">
            {t('The six Rafiqi sections', 'أقسام رفيقي الستة')}
          </h2>
          <p className="text-xs sm:text-sm font-semibold text-white">
            {isAr
              ? `${toArabicIndic(totalTools)} أداة في ستة أقسام`
              : `${totalTools} tools in six sections`}
          </p>
        </div>

        <div className="home-rows grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:auto-rows-fr">
          {PRODUCT_SECTIONS.map((sec) => {
            const SecIcon = getSectionIconComponent(sec.iconName);
            const title = isAr ? sec.titleAr : L(sec.titleEn);
            const description = isAr ? sec.shortExplanationAr : L(sec.shortExplanationEn);
            const rows = sectionToolButtons(sec.id);

            // Six identical cards (Esraa, Dec 2026: «مش حلو خليهم قد بعض», then
            // «الرؤية والفهم لونهم بايظ في الفاتح والغامق»). No section gets its own
            // palette any more: same surface, same border, same text colours, same icon
            // tile and the same sky-blue accent, in both themes. Section 1 is told apart
            // by its icon and its name, nothing else.
            //
            // sm:auto-rows-fr makes every grid row the height of the tallest one and each
            // card stretches to its row, so the six read as a regular 3x2 at lg and 2x3 at
            // sm. Tool rows are pinned to the bottom (mt-auto) so they line up across the
            // grid. The phone keeps one column at each card's natural height.
            const toolLabel = (f: (typeof rows)[number]) => {
              const short = FEATURE_SHORT_NAMES[f.id];
              return short ? (isAr ? short[1] : L(short[0])) : isAr ? f.titleAr : L(f.titleEn);
            };

            return (
              <article
                key={sec.id}
                id={`section-card-${sec.id}`}
                className={`overflow-hidden flex flex-col ${cardSurface}`}
              >
                <div className="p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base sm:text-lg font-black leading-tight">
                        <button
                          type="button"
                          onClick={() => onSelectSection(sec.id)}
                          className={`min-h-[48px] w-full text-start rounded-[12px] cursor-pointer ${focusRing} ${titleColor} hover:underline`}
                        >
                          {title}
                        </button>
                      </h3>
                      <p className={`text-xs font-semibold ${bodyColor}`}>{toolsWord(toolsInSection(sec))}</p>
                    </div>                    <span
                      className="w-6 h-6 grid place-items-center shrink-0 text-white"
                      aria-hidden="true"
                    >
                      <SecIcon className="w-5 h-5" />
                    </span>
                  </div>
                  <p
                    className={`mt-2.5 text-sm leading-relaxed sm:line-clamp-2 sm:min-h-[3.25em] ${bodyColor}`}
                  >
                    {description}
                  </p>                </div>

                {rows.length > 0 && (
                  <ul
                    className={`mt-auto ${rows.length >= 4 ? 'sm:grid sm:grid-cols-2' : ''}`}
                  >
                    {rows.map((f) => {
                      const FIcon = getSectionIconComponent(f.iconName);
                      return (
                        <li key={f.id}>
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate?.(
                                f.targetView === 'communicate' ? 'communication' : f.targetView,
                                f.targetTab
                              )
                            }
                            className={`w-full min-h-[52px] px-4 py-2 flex items-center justify-between gap-3 text-start cursor-pointer transition-colors ${focusRing} ${
                              isDarkMode ? 'hover:bg-[#1A1A1F]' : 'hover:bg-[#E4C766]'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <FIcon className={`w-4 h-4 shrink-0 ${accentText}`} aria-hidden="true" />
                              <span className={`text-sm font-bold truncate ${titleColor}`}>
                                {toolLabel(f)}
                              </span>
                            </span>
                            <Chevron className={`w-4 h-4 shrink-0 ${accentText}`} aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* ── D. ONE RECENT CONVERSATION ──────────────────────────────── */}
      <section aria-labelledby="home-last-chat-heading" className="space-y-3 scroll-mt-24">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-white/25 pb-2">
          <h2 id="home-last-chat-heading" className="font-serif-ar text-[26px] leading-tight text-white">
            {t('Last conversation', 'آخر محادثة')}
          </h2>
          <p className="text-xs sm:text-sm font-semibold text-white">
            {t('Every conversation stays in the sidebar', 'كل محادثاتك محفوظة في القائمة الجانبية')}
          </p>
        </div>

        {lastThread ? (
          <div className={`overflow-hidden ${cardSurface}`}>
            <button
              type="button"
              onClick={openLastThread}
              className={`w-full min-h-[72px] px-4 py-3 flex items-center justify-between gap-3 text-start cursor-pointer transition-colors ${focusRing} ${
                isDarkMode ? 'hover:bg-[#1A1A1F]' : 'hover:bg-[#E4C766]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-10 h-10 rounded-full grid place-items-center shrink-0 ${iconTile}`}
                  aria-hidden="true"
                >
                  <MessageSquare className="w-5 h-5" />
                </span>
                <span className="min-w-0">
                  <span className={`block text-sm font-black truncate ${titleColor}`}>
                    {lastThread.title === 'New Chat' || lastThread.title === 'محادثة جديدة'
                      ? t('New chat', 'محادثة جديدة')
                      : lastThread.title}
                  </span>
                  <span className={`block text-xs truncate ${bodyColor}`}>
                    {lastThread.lastMessageSnippet || t('No messages yet', 'لا توجد رسائل بعد')}
                  </span>
                  <span className={`block text-xs mt-0.5 ${bodyColor}`}>
                    {isAr
                      ? arabicRecentLabel(new Date(lastThread.updatedAt || Date.now()))
                      : new Date(lastThread.updatedAt || Date.now()).toLocaleString()}
                  </span>
                </span>
              </span>
              <span className={`shrink-0 inline-flex items-center gap-1 text-xs font-black ${accentText}`}>
                {t('Open conversation', 'فتح المحادثة')}
                <Chevron className="w-4 h-4" aria-hidden="true" />
              </span>
            </button>
          </div>
        ) : (
          <div className="py-6 text-center space-y-2">
            <Clock className={`w-5 h-5 mx-auto ${bodyColor}`} aria-hidden="true" />
            <h3 className={`text-sm font-bold ${titleColor}`}>
              {t('No conversations yet', 'لا توجد محادثات مسجلة بعد')}
            </h3>
            <p className={`text-xs max-w-md mx-auto ${bodyColor}`}>
              {t(
                'Start a conversation and it will appear here, and in the sidebar.',
                'ابدأ محادثة وستظهر هنا وفي القائمة الجانبية.'
              )}
            </p>
            <button
              type="button"
              onClick={() => onNavigate?.('chat')}
              className={`min-h-[40px] px-0 text-xs font-medium text-white/70 cursor-pointer ${focusRing}`}
            >
              {t('Start a conversation', 'ابدأ محادثة')}
            </button>
          </div>
        )}
      </section>
    </div>
  );
};

export default HomeDashboard;
