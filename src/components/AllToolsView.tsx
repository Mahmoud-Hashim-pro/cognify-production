import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { UserProfile } from '../types';
import { PRODUCT_SECTIONS, SectionFeatureItem, getSectionIconComponent } from '../lib/sections';
import { localize, isArabicLocale } from '../lib/translations';

interface Props {
  profile: UserProfile | null;
  onOpenFeature: (feature: SectionFeatureItem) => void;
  onMenuClick?: () => void;
}

/**
 * كل الأدوات — Every tool that actually exists in the app, grouped under the
 * six official sections, with instant search. The Tools tab in the bottom bar
 * opens this screen (Esraa, Dec 2026). Names come from PRODUCT_SECTIONS, the
 * single source of truth, so nothing here invents a tool or a label.
 */
export default function AllToolsView({ profile, onOpenFeature }: Props) {
  const isAr = isArabicLocale(profile?.language);
  const [query, setQuery] = useState('');

  const normalized = query.trim().toLowerCase();

  const sections = useMemo(() => {
    return PRODUCT_SECTIONS.map((section) => {
      const features = section.features.filter((f) => {
        if (!normalized) return true;
        return (
          f.titleAr.toLowerCase().includes(normalized) ||
          f.titleEn.toLowerCase().includes(normalized)
        );
      });
      return { section, features };
    }).filter((entry) => entry.features.length > 0);
  }, [normalized]);

  const resultCount = sections.reduce((total, entry) => total + entry.features.length, 0);

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#0A2342] text-slate-100">
      {/* Title bar: same surface as the Audio & documents page. */}
      <div className="flex items-center gap-2 px-3 sm:px-4 py-2.5 min-h-[44px] border-b border-[#1769AA]/30 bg-[#0D2542] shadow-md">
        <h1 className="flex-1 min-w-0 truncate text-base font-bold text-white">
          {localize(profile?.language, 'Tools', 'الأدوات')}
        </h1>
      </div>

      <main className="flex-1 p-3 sm:p-4 max-w-6xl mx-auto w-full space-y-4 pb-6">
        {/* Instant search. The label is real, and the result count is announced. */}
        <div className="space-y-2">
          <label htmlFor="all-tools-search" className="sr-only">
            {localize(profile?.language, 'Global Tool Search', 'البحث في الأدوات والخدمات')}
          </label>
          <div className="flex items-center gap-2 rounded-xl bg-[#112C4F] px-3 py-2.5">
            <Search className="w-4 h-4 shrink-0 text-[#94A3B8]" aria-hidden="true" />
            <input
              id="all-tools-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={localize(profile?.language, 'Global Tool Search', 'البحث في الأدوات والخدمات')}
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-sm text-[#F8FAFC] placeholder:text-slate-500 dark:placeholder:text-[#94A3B8] outline-none focus-visible:ring-2 focus-visible:ring-[#7DD3FC] rounded-lg"
            />
          </div>
          <p aria-live="polite" className="text-xs text-[#94A3B8] px-1">
            {resultCount} {isAr ? 'أدوات' : 'tools'}
          </p>
        </div>

        {sections.length === 0 ? (
          <p className="text-sm text-[#94A3B8] px-1">
            {localize(
              profile?.language,
              'No tools matching your search.',
              'لم يتم العثور على نتائج تطابق بحثك.'
            )}
          </p>
        ) : (
          sections.map(({ section, features }) => {
            const SectionIcon = getSectionIconComponent(section.iconName);
            return (
              <section key={section.id} aria-labelledby={`all-tools-${section.id}`} className="space-y-2">
                <h2
                  id={`all-tools-${section.id}`}
                  className="section-title flex items-center gap-2 px-1"
                >
                  <SectionIcon className="w-4 h-4 text-[#1769AA] dark:text-[#4B9FE1]" aria-hidden="true" />
                  <span>{isAr ? section.titleAr : section.titleEn}</span>
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {features.map((feature) => {
                    const ToolIcon = getSectionIconComponent(feature.iconName);
                    const name = isAr ? feature.titleAr : feature.titleEn;
                    const sectionName = isAr ? section.titleAr : section.titleEn;
                    return (
                      <button
                        key={feature.id}
                        type="button"
                        onClick={() => onOpenFeature(feature)}
                        aria-label={`${name} — ${sectionName}`}
                        className="min-h-[48px] w-full p-3.5 rounded-3xl bg-[#112C4F] text-start flex items-center gap-3 cursor-pointer outline-none transition-colors hover:bg-[#16395E] focus-visible:ring-2 focus-visible:ring-[#7DD3FC]"
                      >
                        <span className="w-9 h-9 shrink-0 rounded-xl bg-[#1769AA]/15 text-[#4B9FE1] flex items-center justify-center">
                          <ToolIcon className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 text-xs font-bold leading-normal text-[#F8FAFC] break-words">
                          {name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })
        )}
      </main>
    </div>
  );
}
