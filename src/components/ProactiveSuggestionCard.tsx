/**
 * Proactive Suggestion & Grounded Insight Card (Rafiqi 2.0)
 * Milestones 6, 7 & 8: Obsidian glassmorphic banner for proactive opportunities and insights.
 *
 * Adheres to:
 * - Obsidian glassmorphic palette (#08080A canvas, #08080A card, slate borders, luminous ambient glow).
 * - Full Student Agency: [Start Action], [Not Now (Snooze)], [Dismiss], and [Settings Toggle].
 * - Bilingual RTL/LTR support (Arabic & English).
 * - Grounded Triad display for Learning Insights: Evidence + Interpretation + Action.
 */

import React, { useState } from 'react';
import {
  Sparkles,
  RotateCcw,
  AlertTriangle,
  TrendingUp,
  Brain,
  Zap,
  Clock,
  CheckCircle2,
  X,
  BellOff,
  Settings,
  ChevronRight,
  ChevronLeft,
  ArrowRight,
  ArrowLeft,
  SlidersHorizontal,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { localize, isArabicLocale, L } from '../lib/translations';
import type { ProactiveOpportunity } from '../lib/proactiveAssistantEngine';
import type { LearningInsight } from '../lib/learningInsightsEngine';
import {
  dismissOpportunity,
  snoozeOpportunity,
  toggleProactiveSuggestions,
  isProactiveEnabled,
} from '../lib/proactiveAssistantEngine';

export interface ProactiveSuggestionCardProps {
  opportunity?: ProactiveOpportunity;
  insight?: LearningInsight;
  language?: string;
  onAccept: (promptToInject: string, targetConceptId?: string) => void;
  onDismiss?: (id: string) => void;
  onSnooze?: (id: string) => void;
  onSettingsToggle?: (enabled: boolean) => void;
  className?: string;
}

export default function ProactiveSuggestionCard({
  opportunity,
  insight,
  language = 'English',
  onAccept,
  onDismiss,
  onSnooze,
  onSettingsToggle,
  className = '',
}: ProactiveSuggestionCardProps) {
  const isAr = isArabicLocale(language);
  const [showSettings, setShowSettings] = useState(false);
  const [proactiveEnabled, setProactiveEnabled] = useState(isProactiveEnabled());
  const [isDismissedLocally, setIsDismissedLocally] = useState(false);

  if (isDismissedLocally || (!opportunity && !insight)) {
    return null;
  }

  const itemId = opportunity?.id || insight?.id || '';

  // Handle Accept
  const handleAcceptClick = () => {
    if (opportunity) {
      const prompt =
        opportunity.metadata?.promptToInject ||
        (isAr
          ? `أريد البدء في ${opportunity.recommendedAction} لمفهوم (${opportunity.conceptNameAr}).`
          : `I want to start ${opportunity.recommendedAction} for ${opportunity.conceptNameEn}.`);
      onAccept(prompt, opportunity.conceptId);
    } else if (insight) {
      onAccept(insight.action.promptToInject, insight.action.conceptId);
    }
  };

  // Handle Snooze (30 min)
  const handleSnoozeClick = () => {
    snoozeOpportunity(itemId, 30);
    setIsDismissedLocally(true);
    if (onSnooze) onSnooze(itemId);
  };

  // Handle Dismiss
  const handleDismissClick = () => {
    dismissOpportunity(itemId, 'opportunity');
    setIsDismissedLocally(true);
    if (onDismiss) onDismiss(itemId);
  };

  // Handle Global Toggle
  const handleToggleGlobal = () => {
    const nextState = !proactiveEnabled;
    toggleProactiveSuggestions(nextState);
    setProactiveEnabled(nextState);
    if (onSettingsToggle) onSettingsToggle(nextState);
    if (!nextState) {
      setIsDismissedLocally(true);
    }
  };

  // Visual Theme mapping based on category/type
  const typeKey = opportunity?.type || insight?.category;

  let themeStyles = {
    cardBg: 'from-[#C9A227] via-[#08080A]/95 to-[#C9A227]',
    border: 'border-[#C9A227]/40 hover:border-[#C9A227]/40',
    glow: 'bg-[#C9A227]',
    badgeBg: 'bg-[#C9A227] border-[#C9A227]/40 text-[#E4C766]',
    badgeText: isAr ? 'مراجعة تثبيت' : L('Retention Review'),
    icon: RotateCcw,
    iconColor: 'text-[#E4C766]',
    actionBtn: 'from-[#C9A227] to-[#C9A227] hover:from-[#B08F1F] hover:to-[#B08F1F] text-white shadow-[#C9A227]',
  };

  if (typeKey === 'repeated_struggle' || typeKey === 'cognitive_strain' || typeKey === 'prerequisite_link') {
    themeStyles = {
      cardBg: 'from-[#C43D4D] via-[#08080A]/95 to-[#C43D4D]',
      border: 'border-[#C43D4D] hover:border-[#C43D4D]',
      glow: 'bg-[#C43D4D]',
      badgeBg: 'bg-[#C43D4D] border-[#C43D4D] text-[#E58F99]',
      badgeText: isAr ? 'مساعدة مستهدفة' : L('Targeted Support'),
      icon: AlertTriangle,
      iconColor: 'text-[#E58F99]',
      actionBtn: 'from-[#C43D4D] to-[#C43D4D] hover:from-[#C43D4D] hover:to-[#C43D4D] text-white shadow-[#C43D4D]',
    };
  } else if (typeKey === 'growth_challenge' || typeKey === 'breakthrough') {
    themeStyles = {
      cardBg: 'from-[#C9A227] via-[#08080A]/95 to-[#C9A227]',
      border: 'border-[#C9A227]/40 hover:border-[#C9A227]/40',
      glow: 'bg-[#C9A227]',
      badgeBg: 'bg-[#C9A227] border-[#C9A227]/40 text-[#E4C766]',
      badgeText: isAr ? 'تحدٍ معرفي متقدم' : L('Growth Challenge'),
      icon: Sparkles,
      iconColor: 'text-[#E4C766]',
      actionBtn: 'from-[#C9A227] to-[#C9A227] hover:from-[#C9A227] hover:to-[#C9A227] text-white shadow-[#C9A227]',
    };
  } else if (typeKey === 'strategy_optimization') {
    themeStyles = {
      cardBg: 'from-[#C9A227] via-[#08080A]/95 to-[#C9A227]',
      border: 'border-[#E4C766]/30 hover:border-[#E4C766]/50',
      glow: 'bg-[#2A1216]/30',
      badgeBg: 'bg-[#2A1216]/40 border-[#E4C766]/30 text-[#E4C766]',
      badgeText: isAr ? 'استراتيجية عالية الفاعلية' : L('Optimal Strategy'),
      icon: Zap,
      iconColor: 'text-[#E4C766]',
      actionBtn: 'from-[#C9A227] to-[#C9A227] hover:from-[#B08F1F] hover:to-[#B08F1F] text-white shadow-[#E4C766]/20',
    };
  }

  const IconComponent = themeStyles.icon;
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;

  return (
    <motion.div
      initial={{ opacity: 0, y: -10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10, scale: 0.98 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className={`relative overflow-hidden rounded-[16px] bg-gradient-to-r ${themeStyles.cardBg} border ${themeStyles.border} backdrop-blur-2xl shadow-2xl p-5 sm:p-6 transition-all group ${className}`}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* Luminous Ambient Background Glow */}
      <div className={`absolute -right-16 -top-16 w-56 h-56 ${themeStyles.glow} rounded-full blur-3xl pointer-events-none`} />

      {/* Top Header Row */}
      <div className="flex items-center justify-between gap-3 mb-3.5 relative z-10">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="w-8 h-8 rounded-[12px] bg-[#08080A]/90 border border-[#2A1216]/50 flex items-center justify-center shrink-0">
            <IconComponent className={`w-4 h-4 ${themeStyles.iconColor}`} />
          </div>
          <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider border ${themeStyles.badgeBg}`}>
            {themeStyles.badgeText}
          </span>
          {(opportunity?.metadata?.daysOverdue || insight?.metricDelta) && (
            <span className="text-xs font-medium text-[#A7A7AD] bg-[#08080A]/70 px-2 py-0.5 rounded-[12px] border border-[#2A1216]/60">
              {insight?.metricDelta || `${opportunity?.metadata?.daysOverdue}d overdue`}
            </span>
          )}
        </div>

        {/* Agency Controls Menu */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setShowSettings(!showSettings)}
            aria-label={localize(language, 'Proactive Settings', 'إعدادات الاقتراحات')}
            title={localize(language, 'Proactive Settings', 'إعدادات الاقتراحات')}
            className="p-1.5 text-[#A7A7AD] hover:text-[#D6D3CB] rounded-[12px] hover:bg-[#08080A]/70 transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleDismissClick}
            aria-label={localize(language, 'Dismiss', 'تجاهل')}
            title={localize(language, 'Dismiss', 'تجاهل')}
            className="p-1.5 text-[#A7A7AD] hover:text-[#D6D3CB] rounded-[12px] hover:bg-[#08080A]/70 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Settings Flyout Bar */}
      <AnimatePresence>
        {showSettings && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="mb-4 p-3 rounded-[16px] bg-[#08080A]/90 border border-[#2A1216]/60 text-xs flex items-center justify-between gap-3 overflow-hidden"
          >
            <div className="flex items-center gap-2 text-[#D6D3CB]">
              <BellOff className="w-4 h-4 text-[#A7A7AD]" />
              <span>{localize(language, 'Proactive Learning Assistant Suggestions', 'اقتراحات المساعد التعليمي الاستباقي')}</span>
            </div>
            <button
              onClick={handleToggleGlobal}
              className={`px-3 py-1 rounded-[12px] font-semibold text-xs transition-all border ${
                proactiveEnabled
                  ? 'bg-[#C9A227] text-[#E4C766] border-[#C9A227]/40 hover:bg-[#C9A227]'
                  : 'bg-[#C43D4D] text-[#E58F99] border-[#C43D4D] hover:bg-[#C43D4D]'
              }`}
            >
              {proactiveEnabled
                ? localize(language, 'Enabled (Click to pause)', 'مفعل (اضغط للتعطيل)')
                : localize(language, 'Paused (Click to resume)', 'معطل (اضغط للتفعيل)')}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Content Area */}
      <div className="space-y-3 relative z-10">
        {/* If rendering a ProactiveOpportunity */}
        {opportunity && (
          <div>
            <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
              {isAr ? opportunity.titleAr : L(opportunity.titleEn)}
            </h3>
            <p className="text-xs sm:text-sm text-[#D6D3CB] mt-1 leading-relaxed">
              {isAr ? opportunity.messageAr : L(opportunity.messageEn)}
            </p>
          </div>
        )}

        {/* If rendering a LearningInsight (Grounded Triad: Evidence + Interpretation + Action) */}
        {insight && (
          <div className="space-y-3">
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
                {isAr ? insight.headlineAr : L(insight.headlineEn)}
              </h3>
            </div>

            {/* Triad Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {/* Pillar 1: Evidence */}
              <div className="p-3 rounded-[16px] bg-[#08080A]/70 border border-[#2A1216]/60 space-y-1">
                <div className="text-xs font-bold text-[#A7A7AD] uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E4C766]" />
                  {localize(language, '1. Empirical Evidence', '١. الدليل التجريبي')}
                </div>
                <p className="text-xs text-[#D6D3CB] leading-relaxed font-medium">
                  {isAr ? insight.evidenceAr : L(insight.evidenceEn)}
                </p>
              </div>

              {/* Pillar 2: Interpretation */}
              <div className="p-3 rounded-[16px] bg-[#08080A]/70 border border-[#2A1216]/60 space-y-1">
                <div className="text-xs font-bold text-[#A7A7AD] uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#C9A227]" />
                  {localize(language, '2. Pedagogical Meaning', '٢. التفسير التربوي')}
                </div>
                <p className="text-xs text-[#D6D3CB] leading-relaxed">
                  {isAr ? insight.interpretationAr : L(insight.interpretationEn)}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Action Agency Bar (Accept / Snooze / Dismiss) */}
      <div className="mt-5 pt-3.5 border-t border-[#2A1216]/50 flex flex-wrap items-center justify-between gap-3 relative z-10">
        <div className="flex items-center gap-2">
          {/* Primary Action Button */}
          <button
            onClick={handleAcceptClick}
            className={`flex items-center gap-2 px-4 py-2 rounded-[12px] bg-gradient-to-r ${themeStyles.actionBtn} text-xs font-bold shadow-lg transition-all active:scale-95 cursor-pointer`}
          >
            <span>
              {opportunity
                ? opportunity.recommendedAction
                : isAr
                ? insight?.action.labelAr
                : insight?.action.labelEn}
            </span>
            <ArrowIcon className="w-3.5 h-3.5" />
          </button>

          {/* Secondary "Not Now" Snooze Button */}
          <button
            onClick={handleSnoozeClick}
            className="flex items-center gap-1.5 px-3 py-2 rounded-[12px] bg-[#08080A]/90 hover:bg-[#141419] text-[#D6D3CB] hover:text-white border border-[#2A1216]/60 hover:border-[#2A1216]/50 text-xs font-semibold transition-all active:scale-95 cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5 text-[#A7A7AD]" />
            <span>{localize(language, 'Not Now', 'ليس الآن')}</span>
          </button>
        </div>

        {/* Tertiary "Dismiss" Button */}
        <button
          onClick={handleDismissClick}
          className="text-xs font-medium text-[#A7A7AD] hover:text-[#D6D3CB] transition-colors px-2 py-1 cursor-pointer"
        >
          {localize(language, 'Dismiss', 'تجاهل')}
        </button>
      </div>
    </motion.div>
  );
}
