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
  isDarkMode,
}) => {
  const isAr = isArabicLocale(profile.language);
  const t = (en: string, ar: string) => (isAr ? ar : L(en));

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

  // Light surfaces stay light; the navy tokens keep the page readable if the
  // theme toggle is on (a full dark pass for this page comes separately).
  const cardSurface = isDarkMode
    ? 'bg-[#112C4F] border-[#24476F]'
    : 'bg-white border-[#DCE7F3]';
  const titleColor = isDarkMode ? 'text-white' : 'text-[#0E1726]';
  const bodyColor = isDarkMode ? 'text-[#94A3B8]' : 'text-[#4B5C74]';
  const rowDivider = isDarkMode ? 'border-[#24476F]' : 'border-[#E3EBF4]';
  const accentText = isDarkMode ? 'text-[#8CC6F2]' : 'text-[#1769AA]';
  const focusRing =
    'outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus-visible:ring-offset-2 focus-visible:ring-offset-white';

  const Chevron = isAr ? ChevronLeft : ChevronRight;

  return (
    // pb-40 clears the fixed chrome at the bottom of the phone: the voice dock sits
    // 12px + safe area off the floor and is ~56px tall, so 96px (pb-24) let the last
    // card slide under it (Esraa, Dec 2026). The two section headings carry
    // scroll-mt-24 so a jump to them never lands beneath the sticky header.
    <div className="max-w-6xl mx-auto pb-40 space-y-7 sm:space-y-9 text-start">

      {/* ── A. WELCOME ───────────────────────────────────────────────── */}
      <section aria-label={t('Personal welcome', 'الترحيب الشخصي')} className="space-y-2">
        <p className={`flex items-center gap-2 text-xs sm:text-sm font-semibold ${bodyColor}`}>
          <span className="w-1.5 h-1.5 rounded-full bg-[#4B9FE1] shrink-0" aria-hidden="true" />
          <span>{todayLabel}</span>
        </p>
        <h1 className={`text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight leading-tight ${titleColor}`}>
          {greeting}
        </h1>
        <p className={`text-sm sm:text-base leading-relaxed max-w-2xl ${bodyColor}`}>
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
            className={`flex items-center gap-2 rounded-2xl border bg-white ps-4 pe-2 min-h-[60px] transition-colors ${
              isDarkMode ? 'border-[#24476F] bg-[#0E2745]' : 'border-[#6E8299]'
            }`}
          >
            <Search className="w-5 h-5 shrink-0 text-[#1769AA]" aria-hidden="true" />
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
                isDarkMode ? 'text-white placeholder-slate-400' : 'text-[#0E1726] placeholder-[#5A6B82]'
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
                className={`min-h-[48px] min-w-[48px] grid place-items-center rounded-xl cursor-pointer ${focusRing} ${
                  isDarkMode ? 'text-slate-300 hover:bg-slate-800' : 'text-[#4B5C74] hover:bg-slate-100'
                }`}
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
            <kbd
              className={`hidden sm:inline-block px-2 py-1 rounded-md text-[11px] font-mono border ${
                isDarkMode ? 'border-[#24476F] text-slate-300' : 'border-[#C9D8E6] text-[#4B5C74]'
              }`}
              aria-hidden="true"
            >
              Ctrl K
            </kbd>
            <button
              type="submit"
              className="min-h-[48px] px-4 rounded-xl bg-[#0D4778] hover:bg-[#09355B] text-white text-sm font-bold cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus-visible:ring-offset-2"
            >
              {t('Search', 'ابحث')}
            </button>
          </div>
        </form>

        <p id="home-search-status" role="status" aria-live="polite" className={`text-xs font-semibold ${bodyColor}`}>
          {searchQuery.trim()
            ? searchHits.length > 0
              ? isAr
                ? `${toArabicIndic(searchHits.length)} نتيجة`
                : `${searchHits.length} results`
              : t('No tool matches your search.', 'لا توجد أداة تطابق بحثك.')
            : ''}
        </p>

        {searchQuery.trim() && searchHits.length > 0 && (
          <div className={`rounded-2xl border overflow-hidden ${cardSurface}`}>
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
                        isDarkMode ? 'hover:bg-[#17355C]' : 'hover:bg-[#F5F9FD]'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <HitIcon className="w-4 h-4 shrink-0 text-[#1769AA]" aria-hidden="true" />
                        <span className="min-w-0">
                          <span className={`block text-sm font-bold truncate ${titleColor}`}>{hit.title}</span>
                          <span className={`block text-xs truncate ${bodyColor}`}>{hit.detail}</span>
                        </span>
                      </span>
                      <span className={`shrink-0 text-xs font-bold px-2 py-1 rounded-full ${
                        isDarkMode ? 'bg-[#1769AA]/25 text-[#8CC6F2]' : 'bg-[#EAF4FC] text-[#0D4778]'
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
        <div className={`flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b pb-2 ${rowDivider}`}>
          <h2 id="home-sections-heading" className={`text-xl sm:text-2xl font-black tracking-tight ${titleColor}`}>
            {t('The six Rafiqi sections', 'أقسام رفيقي الستة')}
          </h2>
          <p className={`text-xs sm:text-sm font-semibold ${bodyColor}`}>
            {isAr
              ? `${toArabicIndic(totalTools)} أداة في ستة أقسام`
              : `${totalTools} tools in six sections`}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
          {PRODUCT_SECTIONS.map((sec, index) => {
            const SecIcon = getSectionIconComponent(sec.iconName);
            const title = isAr ? sec.titleAr : L(sec.titleEn);
            const description = isAr ? sec.shortExplanationAr : L(sec.shortExplanationEn);
            const rows = sectionToolButtons(sec.id);
            const isFeatured = index === 0;
            const isWide = sec.id === 'personalize';
            const featuredCta = isFeatured && rows.length === 1 ? rows[0] : null;

            // Desktop composition (Esraa, Dec 2026: «المقاسات زي الزفت»). The featured card
            // is a full-width band whose text and action sit side by side, so it is never a
            // tall block with a hole in the middle; every other card stretches to its row
            // and pins its tool rows to the bottom, so the baselines line up across the
            // grid. The phone keeps the stacked card it already had.
            //
            // One decision for surface and text: .home-featured-surface is what keeps this
            // card navy. The app's light-theme adapter rewrites bg-[#0A2342] to #F8FAFC with
            // !important, which once turned this card white underneath its white text.
            const cardClass = isFeatured
              ? 'sm:col-span-2 lg:col-span-3 rounded-[20px] border overflow-hidden flex flex-col home-featured-surface'
              : `rounded-[20px] border overflow-hidden flex flex-col ${cardSurface} ${
                  isWide ? 'sm:col-span-2 lg:col-span-2' : ''
                }`;

            const cardTitleColor = isFeatured ? 'text-white' : titleColor;
            const cardBodyColor = isFeatured ? 'text-[#C7DBEE]' : bodyColor;

            const toolLabel = (f: (typeof rows)[number]) => {
              const short = FEATURE_SHORT_NAMES[f.id];
              return short ? (isAr ? short[1] : L(short[0])) : isAr ? f.titleAr : L(f.titleEn);
            };

            return (
              <article key={sec.id} id={`section-card-${sec.id}`} className={cardClass}>
                <div
                  className={`p-4 sm:p-5 flex-1 flex flex-col ${
                    isFeatured ? 'lg:flex-row lg:items-center lg:gap-6' : ''
                  }`}
                >
                  <div className="min-w-0 lg:flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-base sm:text-lg font-black leading-tight">
                          <button
                            type="button"
                            onClick={() => onSelectSection(sec.id)}
                            className={`min-h-[48px] w-full text-start rounded-lg cursor-pointer ${focusRing} ${cardTitleColor} hover:underline`}
                          >
                            {title}
                          </button>
                        </h3>
                        <p className={`text-xs font-semibold ${isFeatured ? 'text-[#A8CDF0]' : bodyColor}`}>
                          {toolsWord(toolsInSection(sec))}
                        </p>
                      </div>
                      <span
                        className={`w-10 h-10 rounded-xl grid place-items-center shrink-0 ${
                          isFeatured
                            ? 'bg-white/10 text-white'
                            : isDarkMode
                              ? 'bg-[#1769AA]/25 text-[#8CC6F2]'
                              : 'bg-[#EAF4FC] text-[#1769AA]'
                        }`}
                        aria-hidden="true"
                      >
                        <SecIcon className="w-5 h-5" />
                      </span>
                    </div>
                    <p
                      className={`mt-2.5 text-sm leading-relaxed lg:line-clamp-2 lg:min-h-[3.25em] ${cardBodyColor}`}
                    >
                      {description}
                    </p>
                  </div>

                  {/* The featured section's one tool is the band's action: full width on the
                      phone, a fixed pill beside the text from lg up. One button, one link —
                      never a second copy for the wide layout. */}
                  {featuredCta && (
                    <div className="mt-4 lg:mt-0 lg:shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate?.(
                            featuredCta.targetView === 'communicate'
                              ? 'communication'
                              : featuredCta.targetView,
                            featuredCta.targetTab
                          )
                        }
                        className={`w-full lg:w-auto lg:min-w-[280px] min-h-[56px] px-5 rounded-xl flex items-center justify-between gap-3 text-start cursor-pointer transition-colors bg-white text-[#0A2342] hover:bg-[#EAF4FC] ${focusRing}`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span aria-hidden="true" className="shrink-0 text-[#1769AA]">
                            {React.createElement(getSectionIconComponent(featuredCta.iconName), {
                              className: 'w-4 h-4',
                            })}
                          </span>
                          <span className="text-sm font-black truncate">{toolLabel(featuredCta)}</span>
                        </span>
                        <Chevron className="w-4 h-4 shrink-0 text-[#0D4778]" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                {rows.length > 0 && !featuredCta && (
                  <ul
                    className={`mt-auto border-t ${isFeatured ? 'border-white/15' : rowDivider} ${
                      rows.length >= 4 ? 'sm:grid sm:grid-cols-2' : ''
                    }`}
                  >
                    {rows.map((f) => {
                      const FIcon = getSectionIconComponent(f.iconName);
                      return (
                        <li
                          key={f.id}
                          className={`border-b last:border-b-0 ${isFeatured ? 'border-white/15' : rowDivider}`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate?.(
                                f.targetView === 'communicate' ? 'communication' : f.targetView,
                                f.targetTab
                              )
                            }
                            className={`w-full min-h-[52px] px-4 py-2 flex items-center justify-between gap-3 text-start cursor-pointer transition-colors ${focusRing} ${
                              isFeatured
                                ? 'text-white hover:bg-white/10'
                                : isDarkMode
                                  ? 'hover:bg-[#17355C]'
                                  : 'hover:bg-[#F5F9FD]'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <FIcon
                                className={`w-4 h-4 shrink-0 ${isFeatured ? 'text-[#A8CDF0]' : 'text-[#1769AA]'}`}
                                aria-hidden="true"
                              />
                              <span className={`text-sm font-bold truncate ${cardTitleColor}`}>
                                {toolLabel(f)}
                              </span>
                            </span>
                            <Chevron
                              className={`w-4 h-4 shrink-0 ${isFeatured ? 'text-[#C7DBEE]' : accentText}`}
                              aria-hidden="true"
                            />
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
        <div className={`flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b pb-2 ${rowDivider}`}>
          <h2 id="home-last-chat-heading" className={`text-xl sm:text-2xl font-black tracking-tight ${titleColor}`}>
            {t('Last conversation', 'آخر محادثة')}
          </h2>
          <p className={`text-xs sm:text-sm font-semibold ${bodyColor}`}>
            {t('Every conversation stays in the sidebar', 'كل محادثاتك محفوظة في القائمة الجانبية')}
          </p>
        </div>

        {lastThread ? (
          <div className={`rounded-[20px] border overflow-hidden ${cardSurface}`}>
            <button
              type="button"
              onClick={openLastThread}
              className={`w-full min-h-[72px] px-4 py-3 flex items-center justify-between gap-3 text-start cursor-pointer transition-colors ${focusRing} ${
                isDarkMode ? 'hover:bg-[#17355C]' : 'hover:bg-[#F5F9FD]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-10 h-10 rounded-full grid place-items-center shrink-0 ${
                    isDarkMode ? 'bg-[#1769AA]/25 text-[#8CC6F2]' : 'bg-[#EAF4FC] text-[#1769AA]'
                  }`}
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
          <div className={`rounded-[20px] border p-4 sm:p-5 text-center space-y-2 ${cardSurface}`}>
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
              className={`min-h-[48px] px-4 rounded-xl bg-[#0D4778] hover:bg-[#09355B] text-white text-xs font-bold cursor-pointer transition-colors ${focusRing}`}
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
