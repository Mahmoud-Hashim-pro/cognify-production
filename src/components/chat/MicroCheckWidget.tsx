/**
 * Interactive Formative Micro-Check Widget (Rafiqi 2.0 - Pillar 2)
 * 
 * Embedded directly in chat when the AI explains a substantive concept.
 * Allows 1-click comprehension verification, calculates latency, updates
 * student state, and triggers prerequisite diagnosis upon incorrect answers.
 */
import { L } from '../../lib/translations';
import { conceptBadgeText } from '../../lib/userFacingText';

import React, { useState, useMemo } from 'react';
import { CheckCircle2, XCircle, AlertCircle, ArrowRight, ArrowLeft, Sparkles, Brain } from 'lucide-react';
import { localize, isArabicLocale } from '../../lib/translations';
import { diagnosePrerequisiteGap, getConcept } from '../../lib/conceptGraph';
import { useStudentState } from '../../lib/useStudentState';
import { eventBus } from '../../lib/learningEvents';

export interface MicroCheckData {
  question: string;
  conceptId: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface MicroCheckWidgetProps {
  data: MicroCheckData;
  language?: string;
  uid?: string;
  onPrerequisiteClick?: (conceptId: string, conceptName: string) => void;
}

export default function MicroCheckWidget({
  data,
  language = 'English',
  uid,
  onPrerequisiteClick,
}: MicroCheckWidgetProps) {
  const isAr = isArabicLocale(language);
  const isFr = language === 'French' || (language as any) === 'fr';

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [startTime] = useState<number>(() => Date.now());

  const { studentState, recordAnswer } = useStudentState(uid);

  const isCorrect = selectedIndex === data.correctIndex;

  // If student misses, check concept graph for missing prerequisite
  const prerequisiteGap = useMemo(() => {
    if (!submitted || isCorrect || !data.conceptId) return null;
    const diagnosis = diagnosePrerequisiteGap(data.conceptId, studentState?.conceptMastery || {});
    if (diagnosis.hasPrerequisiteGap && diagnosis.rootGapConcept) {
      return diagnosis.rootGapConcept;
    }
    // Fall back to first declared prerequisite if known
    const node = getConcept(data.conceptId);
    if (node && node.prerequisites.length > 0) {
      return getConcept(node.prerequisites[0]);
    }
    return null;
  }, [submitted, isCorrect, data.conceptId, studentState]);

  const handleSelect = (idx: number) => {
    if (submitted) return;
    const latency = Math.max(500, Date.now() - startTime);
    setSelectedIndex(idx);
    setSubmitted(true);

    const correct = idx === data.correctIndex;

    // Record answer in Student State Engine
    if (data.conceptId) {
      recordAnswer(data.conceptId, correct, latency, correct ? undefined : 'concept_misunderstanding');
      
      // Dispatch learning event
      eventBus.emit('EXERCISE_ANSWERED', uid || 'guest', {
        subject: 'General',
        topic: data.conceptId,
        conceptId: data.conceptId,
        isCorrect: correct,
        responseTimeMs: latency,
        difficulty: 'medium',
      });
    }
  };

  const badgeText = conceptBadgeText(data.conceptId, isAr, isFr);

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="my-5 p-5 rounded-[16px] bg-[#0C0C0F]/95 border border-[#141419]/70 ring-1 ring-[#C9A227]/10 shadow-2xl backdrop-blur-xl relative overflow-hidden transition-all text-[#F4F1EA]"
    >
      {/* Decorative ambient gradient */}
      <div className="absolute top-0 right-0 w-32 h-32 bg-[#141419]/30 rounded-full blur-2xl pointer-events-none -z-0" />

      {/* Header */}
      <div className="flex items-center justify-between gap-3 mb-3 border-b border-[#141419]/50 pb-3 relative z-10">
        <div className="flex items-center gap-2 text-[#C9A227]">
          <Brain className="w-4 h-4 text-[#C9A227] animate-pulse" />
          <span className="text-xs font-black uppercase tracking-wider">
            {isAr ? 'فحص سريع للفهم (1-Click Check)' : isFr ? 'Vérification Rapide (1-Clic)' : 'Quick Comprehension Check (1-Click)'}
          </span>
        </div>
        {badgeText && (
          <span className="text-xs font-semibold px-2.5 py-1 rounded-[12px] bg-[#141419]/40 border border-[#C9A227]/30 text-[#C9A227]">
            {badgeText}
          </span>
        )}
      </div>

      {/* Question */}
      <p className="text-sm font-bold text-white mb-4 leading-relaxed relative z-10">
        {data.question}
      </p>

      {/* Interactive Options */}
      <div className="space-y-2 relative z-10">
        {data.options.map((opt, idx) => {
          const isThisSelected = selectedIndex === idx;
          const isThisCorrect = idx === data.correctIndex;

          let btnStyles = 'bg-[#08080A] border-[#141419]/60 text-[#D6D3CB] hover:border-[#C9A227]/50 hover:bg-[#0C0C0F]';
          if (submitted) {
            if (isThisCorrect) {
              btnStyles = 'bg-[#C9A227] border-[#C9A227]/40 text-[#E4C766] font-bold shadow-lg shadow-[#C9A227]';
            } else if (isThisSelected) {
              btnStyles = 'bg-[#C43D4D] border-[#C43D4D] text-[#E58F99] font-bold';
            } else {
              btnStyles = 'bg-[#08080A]/40 border-[#141419]/40 text-[#6E6E75] opacity-60';
            }
          }

          return (
            <button
              key={idx}
              disabled={submitted}
              onClick={() => handleSelect(idx)}
              className={`w-full p-3.5 rounded-[16px] border text-xs sm:text-sm font-medium transition-all text-start flex items-center justify-between gap-3 ${btnStyles}`}
            >
              <span>{opt}</span>
              {submitted && isThisCorrect && (
                <CheckCircle2 className="w-4 h-4 text-[#E4C766] shrink-0" />
              )}
              {submitted && isThisSelected && !isThisCorrect && (
                <XCircle className="w-4 h-4 text-[#E58F99] shrink-0" />
              )}
            </button>
          );
        })}
      </div>

      {/* Post-submission Feedback & Prerequisite Gap */}
      {submitted && (
        <div className="mt-4 pt-3 border-t border-[#141419]/50 space-y-3 text-xs leading-relaxed relative z-10 animate-fade-in">
          <div className="flex items-start gap-2">
            {isCorrect ? (
              <Sparkles className="w-4 h-4 text-[#E4C766] shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-[#E4C766] shrink-0 mt-0.5" />
            )}
            <p className={isCorrect ? 'text-[#E4C766]' : 'text-[#D6D3CB]'}>
              {data.explanation}
            </p>
          </div>

          {/* Prerequisite Interleaving Button if missed */}
          {!isCorrect && prerequisiteGap && (
            <div className="p-3 rounded-[16px] bg-[#C9A227] border border-[#C9A227]/40 text-[#E4C766] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
              <div className="text-xs leading-snug">
                <strong className="block text-[#E4C766] font-bold mb-0.5">
                  {isAr ? 'فجوة في المتطلب السابق الموصى به:' : isFr ? 'Prérequis Recommandé Manquant :' : 'Prerequisite Gap Detected:'}
                </strong>
                <span>
                  {isAr
                    ? `صعوبتك هنا قد ترجع لعدم تثبيت متطلب "${prerequisiteGap.nameAr}".`
                    : isFr
                    ? `Votre difficulté peut provenir du prérequis "${prerequisiteGap.nameEn}".`
                    : `Your difficulty here may stem from the prerequisite "${prerequisiteGap.nameEn}".`}
                </span>
              </div>
              {onPrerequisiteClick && (
                <button
                  onClick={() =>
                    onPrerequisiteClick(
                      prerequisiteGap.id,
                      isAr ? prerequisiteGap.nameAr : L(prerequisiteGap.nameEn)
                    )
                  }
                  className="px-3 py-1.5 rounded-[12px] bg-[#C9A227] hover:bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40 text-xs font-bold shrink-0 flex items-center gap-1.5 transition-all shadow-md active:scale-95"
                >
                  <span>{isAr ? 'مراجعة المتطلب أولاً' : isFr ? 'Réviser d’abord' : 'Review Prerequisite First'}</span>
                  {isAr ? <ArrowLeft className="w-3 h-3" /> : <ArrowRight className="w-3 h-3" />}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
