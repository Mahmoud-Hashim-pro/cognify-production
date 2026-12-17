import { useState } from 'react';
import { UserProfile } from '../types';
import { Menu, LifeBuoy, ChevronDown, Mail, MessageSquare, Accessibility, Globe, Activity, ShieldCheck, ArrowLeft } from 'lucide-react';
import { localize, isArabicLocale } from '../lib/translations';

interface SupportCenterProps {
  profile: UserProfile;
  onMenuClick?: () => void;
  onNavigateBack?: () => void;
  /**
   * True when this page is rendered inside another page (the settings Support tab).
   * Then it must not add its own page inset and height again: that doubled the
   * 16px inset and made every card here 326 wide instead of 358 (Esraa, 17 Dec).
   */
  embedded?: boolean;
}

// Support goes to the core team.
const SUPPORT_EMAILS = [
  'pro.mahmoud.h@gmail.com',
  'its.alkhateeb@gmail.com',
  'esraahosni8@gmail.com',
];
const SUPPORT_MAILTO = `mailto:${SUPPORT_EMAILS.join(',')}`;

export default function SupportCenter({ profile, onMenuClick, onNavigateBack, embedded = false }: SupportCenterProps) {
  const isAr = isArabicLocale(profile.language);
  const t = (en: string, ar: string) => localize(profile.language, en, ar);
  const [open, setOpen] = useState<number | null>(0);

  const faqs: { icon: any; q: string; a: string }[] = [
    {
      icon: Activity,
      q: t('What is the Health Score / Academic Operating System?', 'إيه درجة الصحة / نظام التشغيل الأكاديمي؟'),
      a: t('A 0–100 score built from your grades, attendance, task completion, consistency, and engagement. It is calculated by formulas (not the AI) and is explainable — tap "Why these scores?" to see the factors. With little data it shows "Calibrating" instead of a fake number.',
           'درجة من 100 بتتحسب من درجاتك وحضورك وإنجاز المهام والانتظام والتفاعل. بتتحسب بمعادلات (مش الـ AI) وقابلة للشرح — دوس "ليه الدرجات دي؟" تشوف العوامل. لو الداتا قليلة بتعرض "جاري المعايرة" بدل رقم مزيّف.'),
    },
    {
      icon: Globe,
      q: t('How do I change the language?', 'أغيّر اللغة إزاي؟'),
      a: t('Use the language dropdown in the sidebar footer (or in your Profile). Your choice is saved to your account. The AI chat also replies in whatever language you type.',
           'من قائمة اللغة في أسفل الشريط الجانبي (أو في صفحة البروفايل). اختيارك بيتحفظ في حسابك. والشات بيرد بأي لغة بتكتب بيها.'),
    },
    {
      icon: Accessibility,
      q: t('What are the accessibility modes?', 'إيه أوضاع الإتاحة؟'),
      a: t('Open "Accessibility" from the sidebar. Choose a profile — Speech (voice + read-aloud) or Visual (for blind users). The interface adapts automatically.',
           'افتح "الإتاحة" من الشريط الجانبي واختار وضع — Speech (صوت + قراءة) أو Visual (للمكفوفين). الواجهة بتتأقلم تلقائيًا.'),
    },
    {
      icon: MessageSquare,
      q: t('The AI said it is busy or overloaded — what do I do?', 'الـ AI قال إنه مشغول/زحمة — أعمل إيه؟'),
      a: t('Just try again in a moment. Rafiqi automatically falls back across multiple AI providers, so it keeps working even when one is rate-limited.',
           'جرّب تاني بعد لحظات. رفيقي بيبدّل تلقائيًا بين أكتر من مزوّد ذكاء اصطناعي، فبيفضل شغّال حتى لو واحد زحمة.'),
    },
    {
      icon: ShieldCheck,
      q: t('Is my data private?', 'بياناتي خاصة؟'),
      a: t('Yes. Your data is tied to your own account. You stay in control of your profile, chats, and academic data.',
           'أيوه. بياناتك مربوطة بحسابك إنت. إنت المتحكّم في بروفايلك ومحادثاتك وبياناتك الأكاديمية.'),
    },
  ];

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className={`rf-field-page tool-auto flex-1 text-white relative selection:bg-rafiqi-focus/30 selection:text-rafiqi-focus overflow-x-hidden font-sans flex flex-col custom-scrollbar gap-6 ${
      embedded ? 'py-[16px]' : 'h-screen overflow-y-auto px-[16px] py-[16px]'
    }`}>
      {/* Ambient Lighting Orbs */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden -z-10">
        <div className="absolute -top-40 -left-40 w-[600px] h-[600px] bg-indigo-500/10 rounded-full blur-[140px]" />
        <div className="absolute top-1/2 -right-40 w-[600px] h-[600px] bg-rafiqi-surface-elevated/30 rounded-full blur-[140px]" />
        <div className="absolute -bottom-40 left-1/3 w-[600px] h-[600px] bg-purple-500/10 rounded-full blur-[140px]" />
      </div>

      <header className="flex items-start gap-4">
        {/* Back lives in the single app bar now (Esraa, Dec 2026). */}
        {onMenuClick && (
          <button onClick={onMenuClick} aria-label={t('Open menu', 'افتح القائمة')} title={t('Open Menu', 'فتح القائمة')} className="p-2.5 mt-1 text-slate-300 hover:text-white bg-rafiqi-bg-dark/95 shadow-md border border-rafiqi-border-dark/60 hover:border-rafiqi-border-dark/50 hover:bg-rafiqi-surface-dark rounded-2xl active:scale-95 shrink-0 transition-all">
            <Menu className="w-5 h-5" />
          </button>
        )}
        <div>
          <h1 className="font-display text-[22px] leading-[32px] font-bold text-white flex items-center gap-3">
            <span className="p-2 rounded-2xl bg-rafiqi-surface-elevated/30 border border-rafiqi-focus/20 text-rafiqi-focus">
              <LifeBuoy className="w-6 h-6" />
            </span>
            {t('Support Center', 'مركز الدعم')}
          </h1>
          <p className="text-sm text-slate-400 mt-1 font-medium">{t('Answers to common questions, and how to reach us.', 'إجابات للأسئلة الشائعة، وإزاي توصلنا.')}</p>
        </div>
      </header>

      <div className="max-w-3xl w-full space-y-6 pb-10">
        {/* One line, on the same card surface as the rest of the page (Esraa, 17 Dec):
            the filled #1769AA block read as an ad planted in a settings page. */}
        <div className="card flex items-center gap-3">
          <LifeBuoy className="w-5 h-5 shrink-0 text-[#7FB2E8]" aria-hidden="true" />
          <p className="flex-1 min-w-0 text-sm text-[#E2E8F0]">
            {t('Need a hand? Email our team and we’ll get back to you.', 'محتاج مساعدة؟ ابعتلنا إيميل وهنرد عليك.')}
          </p>
          <a
            href={SUPPORT_MAILTO}
            className="shrink-0 inline-flex items-center gap-2 min-h-[36px] px-3 rounded-xl border border-[#24476F] text-[#7FB2E8] hover:text-white hover:border-[#1769AA] btn-label transition-colors"
          >
            <Mail className="w-4 h-4" aria-hidden="true" /> {t('Email us', 'ابعتلنا إيميل')}
          </a>
        </div>

        {/* FAQ */}
        <div className="card">
          <h2 className="section-title mb-[12px]">{t('Frequently asked', 'الأسئلة الشائعة')}</h2>
          {faqs.map((f, i) => {
            const isOpen = open === i;
            return (
              <div key={i} className="border-b border-rafiqi-border-dark/50 last:border-b-0 transition-colors">
                <button
                  onClick={() => setOpen(isOpen ? null : i)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center gap-3.5 px-6 py-4.5 text-start hover:bg-slate-800/30 transition-all"
                >
                  <span className="w-9 h-9 rounded-xl bg-white border border-slate-300 shadow-sm dark:bg-rafiqi-surface-elevated/30 dark:border-rafiqi-focus/20 text-rafiqi-focus flex items-center justify-center shrink-0">
                    <f.icon className="w-4 h-4" />
                  </span>
                  <span className="flex-1 text-sm font-semibold text-slate-200">{f.q}</span>
                  <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform duration-200 shrink-0 ${isOpen ? 'rotate-180 text-rafiqi-focus' : ''}`} />
                </button>
                {isOpen && (
                  <div className="px-6 pb-4 ps-16 pt-1 text-[13.5px] leading-relaxed text-slate-400 animate-in fade-in duration-200">
                    {f.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Trust & Transparency card removed: it showed hardcoded test, threat, audit and retention claims that were not generated from real data. */}

        <p className="text-start text-xs text-slate-500 font-medium">
          {t('Still stuck?', 'لسه محتاج مساعدة؟')} <a href={SUPPORT_MAILTO} className="text-sky-700 hover:text-sky-900 dark:text-rafiqi-focus dark:hover:text-rafiqi-focus font-semibold underline underline-offset-4 transition-colors">{t('Email the admin team', 'ابعت لفريق الأدمن')}</a>
        </p>
      </div>
    </div>
  );
}
