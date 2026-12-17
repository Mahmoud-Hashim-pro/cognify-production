import { useMemo } from "react";
import { frOf, isFrenchActive } from '../../lib/translations';
import { UserProfile, CognitiveLevel, AccountPath } from "../../types";
import { Users, Sparkles, Activity, Heart, Brain, GraduationCap, BookOpen } from "lucide-react";
import { sectionOf, isAccessibilityUser } from "../../lib/access";

function daysSinceActive(u?: UserProfile | null): number {
  if (!u) return Infinity;
  const candidates = [u.lastActiveDate, u.lastQuizDate, ...(u.chatThreads || []).map((t) => t?.updatedAt)]
    .filter(Boolean)
    .map((d) => new Date(d as string).getTime())
    .filter((t) => !isNaN(t));
  if (candidates.length === 0) return Infinity;
  return (Date.now() - Math.max(...candidates)) / 86400000;
}

const SECTION_META: Record<AccountPath, { label: string; Icon: typeof Brain; cls: string }> = {
  'Normal': { label: 'Normal', Icon: Brain, cls: 'bg-indigo-500/15 text-indigo-400 border border-indigo-500/30' },
  'Special Needs': { label: 'Special Needs', Icon: Heart, cls: 'bg-rose-500/15 text-rose-400 border border-rose-500/30' },
  'Graduation Project': { label: 'Graduation', Icon: GraduationCap, cls: 'bg-sky-500/15 text-sky-400 border border-sky-400/70' },
};

export interface AdminAnalyticsTabProps {
  users: UserProfile[];
  isArabic?: boolean;
}

const SECTION_LABEL_AR: Record<string, string> = { 'Normal': 'عادي', 'Special Needs': 'احتياجات خاصة', 'Graduation Project': 'مشروع تخرج' };
const LEVEL_AR: Record<string, string> = { 'Basic': 'مبتدئ', 'Intermediate': 'متوسط', 'Advanced': 'متقدم', 'Not set': 'غير محدد' };
const LANG_AR: Record<string, string> = { 'Egyptian Ammiya': 'عامية مصرية', 'Arabic': 'العربية', 'English': 'الإنجليزية', 'French': 'الفرنسية', 'Spanish': 'الإسبانية', 'Not set': 'غير محددة' };

export default function AdminAnalyticsTab({ users, isArabic = false }: AdminAnalyticsTabProps) {
  const t = (en: string, ar: string, fr?: string) => (isArabic ? ar : isFrenchActive() ? (fr || frOf(en)) : en);
  const a11yCount = useMemo(() => users.filter(isAccessibilityUser).length, [users]);

  const sectionCounts = useMemo(() => {
    const counts: Record<AccountPath, number> = { 'Normal': 0, 'Special Needs': 0, 'Graduation Project': 0 };
    users.forEach(u => {
      const sec = sectionOf(u);
      counts[sec] = (counts[sec] || 0) + 1;
    });
    return counts;
  }, [users]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: t('Total Registered Users', 'إجمالي المستخدمين المسجلين'), value: users.length, Icon: Users, cls: 'bg-[#16395E]/40 text-[#4B9FE1] border border-[#4B9FE1]/30' },
          { label: t('Active in Last 24h', 'نشط خلال 24 ساعة'), value: users.filter(u => daysSinceActive(u) <= 1).length, Icon: Sparkles, cls: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' },
          { label: t('Active in Last 7 Days', 'نشط خلال 7 أيام'), value: users.filter(u => daysSinceActive(u) <= 7).length, Icon: Activity, cls: 'bg-indigo-500/15 text-indigo-400 border border-indigo-500/30' },
          { label: t('Accessibility Users', 'مستخدمو إمكانية الوصول'), value: a11yCount, Icon: Heart, cls: 'bg-rose-500/15 text-rose-400 border border-rose-500/30' },
        ].map(({ label, value, Icon, cls }) => (
          <div key={label} className="backdrop-blur-xl bg-[#082344]/70 border border-[#16395E]/60 shadow-2xl rounded-3xl p-5 flex items-center gap-4 min-w-0">
            <div className={`p-3 rounded-2xl ${cls}`}>
              <Icon className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="text-3xl font-black text-white leading-none">{value}</div>
              <div className="text-[11px] sm:text-xs font-bold text-slate-400 uppercase tracking-wide mt-1.5 [overflow-wrap:normal] [word-break:normal]">{label}</div>
            </div>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Cognitive Stage Breakdown */}
        <div className="backdrop-blur-xl bg-[#082344]/70 border border-[#16395E]/60 shadow-2xl rounded-3xl p-6">
          <h3 className="text-sm font-black text-white uppercase tracking-tight mb-4 flex items-center gap-2">
            <Brain className="w-4 h-4 text-[#4B9FE1]" /> {t('Cognitive Stages', 'المستويات الدراسية')}
          </h3>
          <div className="space-y-3.5">
            {(['Basic', 'Intermediate', 'Advanced', 'Not set'] as (CognitiveLevel | 'Not set')[]).map(lvl => {
              // Display only: a missing level is shown as 'Not set', not counted as Intermediate.
              const count = users.filter(u => (u.level || 'Not set') === lvl).length;
              const pct = users.length ? Math.round((count / users.length) * 100) : 0;
              return (
                <div key={lvl} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="text-slate-200">{isArabic ? (LEVEL_AR[lvl] || lvl) : t(lvl, lvl)}</span>
                    <span className="text-slate-400 font-mono">{count} ({pct}%)</span>
                  </div>
                  <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full bg-[#1769AA] rounded-full transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Language Preferences */}
        <div className="backdrop-blur-xl bg-[#082344]/70 border border-[#16395E]/60 shadow-2xl rounded-3xl p-6">
          <h3 className="text-sm font-black text-white uppercase tracking-tight mb-4 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-emerald-400" /> {t('Language Preferences', 'تفضيلات اللغة')}
          </h3>
          <div className="space-y-3.5">
            {['Egyptian Ammiya', 'Arabic', 'English', 'French', 'Spanish', 'Not set'].map(lang => {
              const count = users.filter(u => (u.language || 'Not set') === lang).length;
              const pct = users.length ? Math.round((count / users.length) * 100) : 0;
              return (
                <div key={lang} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="text-slate-200">{isArabic ? (LANG_AR[lang] || lang) : lang}</span>
                    <span className="text-slate-400 font-mono">{count} ({pct}%)</span>
                  </div>
                  <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
