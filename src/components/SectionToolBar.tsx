import React from 'react';
import { L } from '../lib/translations';
import { ProductSectionId, SectionFeatureItem, getProductSection, getSectionIconComponent } from '../lib/sections';
import { FEATURE_SHORT_NAMES } from '../lib/sectionShortNames';

/** One row of buttons with every tool of a section. Shown above any tool page that belongs to a section. */
export function featureKey(f: SectionFeatureItem): string {
  // Tools that live inside one page (for example the Work assistant tabs) share a key:
  // that page already has its own tool row.
  const view = f.targetView === 'communication' ? 'communicate' : f.targetView;
  return `${view}|${f.targetView === 'disability' ? f.targetTab || '' : ''}`;
}

export function sectionToolButtons(sectionId: ProductSectionId): SectionFeatureItem[] {
  const section = getProductSection(sectionId);
  if (!section) return [];
  const seen = new Set<string>();
  return section.features.filter((f) => {
    // These views have no screen yet (they would land on Home). Keep them out of the switcher.
    if (['planner', 'goals', 'analytics'].includes(f.targetView)) return false;
    const k = featureKey(f);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

interface Props {
  sectionId: ProductSectionId;
  isAr: boolean;
  isDarkMode: boolean;
  isActive: (f: SectionFeatureItem) => boolean;
  onSelect: (f: SectionFeatureItem) => void;
  /** Views already reachable from the page's own tabs/cards - the switcher must not repeat them (one-door rule). */
  excludeViews?: string[];
}

export default function SectionToolBar({ sectionId, isAr, isDarkMode, isActive, onSelect, excludeViews }: Props) {
  const section = getProductSection(sectionId);
  const allButtons = sectionToolButtons(sectionId);
  const excluded = new Set(excludeViews || []);
  const buttons = allButtons.filter((f) => !excluded.has(f.targetView) && !(f.targetView === 'communication' && excluded.has('communicate')));
  if (!section || buttons.length < 2) return null;
  // Design rule (Esraa, Dec 2026): no hidden ⌄ dropdown - sibling pages are always
  // visible as a button row on the section page, so nobody gets lost.
  return (
    <nav
      aria-label={isAr ? section.titleAr : L(section.titleEn)}
      data-testid="section-tool-bar"
      className={`shrink-0 w-full border-b px-3 py-2 ${isDarkMode ? 'bg-transparent border-[#3A3A40]' : 'bg-[#F4F1EA] border-[#232327]'}`}
    >
      {/* A row of links to the section's other pages, not tabs: there is no panel
          for a tablist to control, and claiming one made every button a lie. */}
      <div className="flex flex-wrap gap-2" role="group" aria-label={isAr ? section.titleAr : L(section.titleEn)}>
        {buttons.map((f) => {
          const Icon = getSectionIconComponent(f.iconName);
          const short = FEATURE_SHORT_NAMES[f.id];
          const label = short ? (isAr ? short[1] : L(short[0])) : (isAr ? f.titleAr : L(f.titleEn));
          const active = isActive(f);
          return (
            <button
              key={f.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              aria-label={isAr ? f.titleAr : L(f.titleEn)}
              onClick={() => onSelect(f)}
              className={`min-w-0 max-w-full min-h-[48px] px-3.5 rounded-[12px] border text-xs font-bold flex items-center gap-2 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] transition-colors ${
                active
                  ? 'bg-[#C9A227] border-[#C9A227] text-white'
                  : isDarkMode
                    ? 'bg-[#141419] border-[#3A3A40] text-[#D6D3CB] hover:border-[#C9A227]'
                    : 'bg-white border-[#232327] text-[#3A3A40] hover:border-[#C9A227]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
