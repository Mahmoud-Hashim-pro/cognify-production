import React from 'react';
import { 
  Compass, Globe, Github, FileText, FolderGit2, ExternalLink, 
  Sparkles, CheckCircle2, ChevronRight, X, ArrowUpRight, BookOpen
} from 'lucide-react';
import { UserProfile } from '../../types';
import { StudentState } from '../../lib/studentStateEngine';
import { localize } from '../../lib/translations';

export interface ContextSource {
  id: string;
  name: string;
  type: 'google' | 'github' | 'arxiv' | 'course';
  description: string;
  tag: string;
}

interface ChatContextPanelProps {
  profile: UserProfile;
  studentState?: StudentState;
  isOpen: boolean;
  onClose?: () => void;
  onCiteSource: (source: ContextSource) => void;
  messageCount?: number;
}

const CITATION_SOURCES: ContextSource[] = [
  {
    id: 'src-google',
    name: 'Google AI Research Blog',
    type: 'google',
    description: 'Frontier foundation models, Gemini architecture papers, multimodal reasoning & benchmark evaluations.',
    tag: 'Research',
  },
  {
    id: 'src-github',
    name: 'OpenSource Repositories',
    type: 'github',
    description: 'Verified PyTorch, TensorFlow, and HuggingFace algorithmic implementations, benchmarks & code repositories.',
    tag: 'GitHub',
  },
  {
    id: 'src-arxiv',
    name: 'Academic Papers & ArXiv',
    type: 'arxiv',
    description: 'Peer-reviewed scientific literature, arXiv preprints, mathematical proofs & formal specifications.',
    tag: 'Academic',
  },
  {
    id: 'src-course',
    name: 'Course Notes & Syllabi',
    type: 'course',
    description: 'Undergraduate and graduate course syllabi, prerequisite concept maps & lecture problem sets.',
    tag: 'Curriculum',
  },
];

export default function ChatContextPanel({
  profile,
  studentState,
  isOpen,
  onClose,
  onCiteSource,
  messageCount = 0,
}: ChatContextPanelProps) {
  if (!isOpen) return null;

  // Real Dynamic Knowledge Map metrics
  const totalConcepts = Object.keys(studentState?.conceptMastery || {}).length;
  const masteredConcepts = Object.values(studentState?.conceptMastery || {}).filter(
    c => (c.accuracy ?? 0) >= 0.7 || (c.confidence ?? 0) >= 0.7
  ).length;

  const curriculumMastery = totalConcepts > 0 
    ? Math.round((masteredConcepts / totalConcepts) * 100)
    : (profile.questionScore ? Math.round(profile.questionScore * 10) : 0);

  const schedules = Object.values(studentState?.retentionSchedules || {});
  const retentionRate = schedules.length > 0
    ? Math.round((schedules.filter(s => s.repetitions > 0 || s.status === 'retained').length / schedules.length) * 100)
    : (masteredConcepts > 0 ? 100 : 0);

  const getSourceIcon = (type: ContextSource['type']) => {
    switch (type) {
      case 'google':
        return (
          <div className="w-5 h-5 rounded-[12px] bg-[#C9A227] border border-[#C9A227]/40 flex items-center justify-center text-[#E4C766] font-black text-xs">
            G
          </div>
        );
      case 'github':
        return (
          <div className="w-5 h-5 rounded-[12px] bg-[#C9A227] border border-[#C9A227]/40 flex items-center justify-center text-[#E4C766]">
            <Github className="w-3 h-3" />
          </div>
        );
      case 'arxiv':
        return (
          <div className="w-5 h-5 rounded-[12px] bg-[#1A1A1F]/40 border border-[#C9A227]/30 flex items-center justify-center text-[#C9A227]">
            <FileText className="w-3 h-3" />
          </div>
        );
      case 'course':
        return (
          <div className="w-5 h-5 rounded-[12px] bg-[#C9A227] border border-[#C9A227]/40 flex items-center justify-center text-[#E4C766]">
            <FolderGit2 className="w-3 h-3" />
          </div>
        );
    }
  };

  return (
    <aside 
      aria-label={localize(profile.language, 'Context & Research Citations', 'السياق والاستشهادات البحثية')}
      className="w-72 lg:w-80 shrink-0 h-full bg-[#141419] border-l border-[rgba(72,139,190,0.22)] backdrop-blur-2xl flex flex-col justify-between p-4 z-20 transition-all select-none overflow-y-auto custom-scrollbar relative"
    >
      {/* Collapsible Edge Arrow Button Pinned to Border */}
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={localize(profile.language, 'Collapse Context', 'طي لوحة المصادر')}
          title={localize(profile.language, 'Collapse Context Panel', 'طي لوحة المصادر')}
          className="hidden xl:flex absolute -start-3.5 top-1/2 -translate-y-1/2 z-30 w-7 h-12 bg-[#0C0C0F] border border-[#1A1A1F]/70 hover:border-[#C9A227]/50 rounded-s-[12px] items-center justify-center text-[#A7A7AD] hover:text-[#C9A227] shadow-xl transition-all active:scale-95 group cursor-pointer"
        >
          <ChevronRight className="w-4 h-4 rtl:rotate-180 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition-transform" />
        </button>
      )}

      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between pb-2 border-b border-[#1A1A1F]/50">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-[12px] bg-[#1A1A1F]/40 border border-[#C9A227]/40 text-[#C9A227] shadow-sm">
              <Compass className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-[#F4F1EA] flex items-center gap-1.5">
                {localize(profile.language, 'Context & Citations', 'السياق والمصادر')}
              </h3>
              <p className="text-xs text-[#C9A227]/80 font-semibold">
                {localize(profile.language, 'Live Grounding Sources', 'مصادر التوثيق الحية')}
              </p>
            </div>
          </div>
          {onClose && (
            <button
              onClick={onClose}
              aria-label={localize(profile.language, 'Close Context', 'إغلاق لوحة المصادر')}
              title={localize(profile.language, 'Collapse Context Panel', 'طي لوحة المصادر')}
              className="p-1.5 text-[#A7A7AD] hover:text-[#C9A227] hover:bg-[#1A1A1F]/30 rounded-[12px] transition-all"
            >
              <ChevronRight className="w-4 h-4 rtl:rotate-180" />
            </button>
          )}
        </div>

        {/* Citation Source Cards */}
        <div className="space-y-2">
          <div className="text-xs font-black uppercase tracking-wider text-[#C9A227] px-1">
            {localize(profile.language, 'Grounding & Evidence', 'المراجع والأدلة')}
          </div>

          {CITATION_SOURCES.map((source) => (
            <div
              key={source.id}
              onClick={() => onCiteSource(source)}
              title={localize(profile.language, 'Click to ground explanation with this source', 'اضغط لتوثيق الشرح من هذا المصدر')}
              className="p-3 rounded-[12px] bg-[#0C0C0F]/90 border border-[#1A1A1F]/50 hover:border-[#C9A227]/50 hover:bg-[#141419] transition-all cursor-pointer group shadow-sm"
            >
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-2">
                  {getSourceIcon(source.type)}
                  <span className="text-xs font-bold text-[#D6D3CB] group-hover:text-[#C9A227] transition-colors">
                    {source.name}
                  </span>
                </div>
                <span className="text-xs font-black uppercase px-2 py-0.5 rounded-full bg-[#2D0B16] border border-[#1A1A1F]/60 text-[#C9A227] shrink-0">
                  {source.tag}
                </span>
              </div>
              <p className="text-xs text-[#A7A7AD] leading-snug line-clamp-2 ps-7">
                {source.description}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Knowledge Map Progress Card */}
      <div className="mt-4 pt-4 border-t border-[#1A1A1F]/50">
        <div className="bg-[#0C0C0F]/90 border border-[#1A1A1F]/60 rounded-[16px] p-3.5 shadow-xl backdrop-blur-xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-[#D6D3CB] flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-[#C9A227]" />
              {localize(profile.language, 'Knowledge Map Progress', 'تقدم خارطة المعرفة')}
            </span>
            <span className="text-xs font-mono font-black text-[#C9A227]">
              {masteredConcepts > 0 ? `+${masteredConcepts} Mastered` : 'Live Grounding'}
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-[#A7A7AD]">
              <span>{localize(profile.language, 'Curriculum Mastery', 'إتقان المنهج')}</span>
              <span className="font-mono text-[#C9A227] font-bold">{curriculumMastery}%</span>
            </div>
            <div className="w-full bg-[#141419] rounded-full h-2 overflow-hidden border border-[#1A1A1F]/50">
              <div 
                className="h-full bg-gradient-to-r from-[#1A1A1F] via-[#C9A227] to-[#C9A227] rounded-full transition-all duration-500"
                style={{ width: `${Math.max(curriculumMastery, 2)}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <div className="flex items-center gap-2 p-2 bg-[#141419] border border-[#1A1A1F]/50 rounded-[12px]">
              <div className="w-2 h-2 rounded-full bg-[#C9A227] animate-pulse" />
              <div className="text-xs text-[#D6D3CB] font-semibold truncate">
                {totalConcepts > 0 ? `${masteredConcepts}/${totalConcepts} Mastered` : `${masteredConcepts} Mastered`}
              </div>
            </div>
            <div className="flex items-center gap-2 p-2 bg-[#141419] border border-[#1A1A1F]/50 rounded-[12px]">
              <div className="w-2 h-2 rounded-full bg-[#C9A227]" />
              <div className="text-xs text-[#D6D3CB] font-semibold truncate">
                {retentionRate > 0 ? `${retentionRate}% Retention` : '4 Verified Sources'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
