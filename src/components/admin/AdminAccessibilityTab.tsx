import { useState } from "react";
import { frOf, isFrenchActive } from '../../lib/translations';
import { UserProfile, AccessibilityMode } from "../../types";
import { toast } from "../Toast";
import {
  Accessibility, Activity, CheckCircle2, AlertTriangle, Mail, Eye,
  User as UserIcon, Brain, Search, Copy, Download, Printer
} from "lucide-react";
import { sectionOf, isAccessibilityUser } from "../../lib/access";

// Visual identity for disability types (Accessibility Center)
const DISABILITY_META: Record<string, { label: string; Icon: typeof Eye; bar: string }> = {
  'Visual Impairment': { label: 'Visual', Icon: Eye, bar: 'bg-[#C9A227]' },
  'Cognitive/Learning Disability': { label: 'Cognitive', Icon: Brain, bar: 'bg-[#C9A227]' },
  'Other': { label: 'Other', Icon: UserIcon, bar: 'bg-[#A7A7AD]' },
};

// Visual identity for active accessibility mode
const MODE_META: Record<AccessibilityMode, { label: string; cls: string }> = {
  'Visual': { label: 'Visual', cls: 'bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40' },
  'Speech': { label: 'Speech', cls: 'bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40' },
  'Vocal-Deaf': { label: 'Vocal-Deaf', cls: 'bg-[#C43D4D] text-[#E58F99] border border-[#C43D4D]' },
  'Sign-Only': { label: 'Sign-Only', cls: 'bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40' },
  'None': { label: 'Standard', cls: 'bg-[#141419] text-[#A7A7AD] border border-[#1A1A1F]/50' },
};

function daysSinceActive(u?: UserProfile | null): number {
  if (!u) return Infinity;
  const candidates = [u.lastActiveDate, u.lastQuizDate, ...(u.chatThreads || []).map((t) => t?.updatedAt)]
    .filter(Boolean)
    .map((d) => new Date(d as string).getTime())
    .filter((t) => !isNaN(t));
  if (candidates.length === 0) return Infinity;
  return (Date.now() - Math.max(...candidates)) / 86400000;
}

function newestActiveIso(u?: UserProfile | null): string | undefined {
  if (!u) return undefined;
  const candidates = [u.lastActiveDate, u.lastQuizDate, ...(u.chatThreads || []).map((t) => t?.updatedAt)]
    .filter(Boolean) as string[];
  if (candidates.length === 0) return undefined;
  return candidates.reduce((a, b) => (new Date(b).getTime() > new Date(a).getTime() ? b : a));
}

const sanitizeCsvCell = (val: unknown): string => {
  let str = val === null || val === undefined ? '' : String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  return `"${str.replace(/"/g, '""')}"`;
};

const formatDate = (isoString?: string) => {
  if (!isoString) return "Never";
  const d = new Date(isoString);
  return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

export interface AdminAccessibilityTabProps {
  users: UserProfile[];
  copyToClipboard: (text: string, label?: string) => Promise<void>;
  isArabic?: boolean;
}

export default function AdminAccessibilityTab({
  users,
  copyToClipboard,
  isArabic = false,
}: AdminAccessibilityTabProps) {
  const t = (en: string, ar: string, fr?: string) => (isArabic ? ar : isFrenchActive() ? (fr || frOf(en)) : en);
  const [searchTerm, setSearchTerm] = useState("");

  const a11yAll = users.filter(isAccessibilityUser);
  const a11yActive7 = a11yAll.filter(u => daysSinceActive(u) <= 7).length;
  const a11yNew30 = a11yAll.filter(u => daysSinceActive(u) <= 30).length;

  // Display only (owner decision): Rafiqi is a blind-first site, so every accessibility user
  // is shown as Visual in both breakdowns. Stored disabilityType / accessibilityMode values are
  // not read or changed here, and the total stays equal to the number of accessibility users.
  const disabilityCounts = [{ key: 'Visual Impairment', count: a11yAll.length }];
  const maxDisability = Math.max(1, ...disabilityCounts.map(d => d.count));

  const modeCounts: { mode: AccessibilityMode; label: string; cls: string; count: number }[] = [
    { mode: 'Visual', label: MODE_META['Visual'].label, cls: MODE_META['Visual'].cls, count: a11yAll.length },
  ];

  const copyA11yEmails = async () => {
    const emails = a11yAll.map(u => u.email).filter(Boolean).join(', ');
    await copyToClipboard(emails, isArabic
      ? `تم نسخ ${a11yAll.length} بريد إلكتروني.`
      : isFrenchActive()
        ? `${a11yAll.length} e-mail${a11yAll.length === 1 ? '' : 's'} copié${a11yAll.length === 1 ? '' : 's'} dans le presse-papiers.`
        : `${a11yAll.length} email(s) copied to clipboard.`);
  };

  const seenIdle = new Set<string>();
  const idleUsers = a11yAll
    .filter(u => { const d = daysSinceActive(u); return d >= 14 && d !== Infinity; })
    .sort((a, b) => daysSinceActive(b) - daysSinceActive(a))
    .filter((u) => {
      const key = (u.email || u.uid || '').toLowerCase().trim();
      if (seenIdle.has(key)) return false;
      seenIdle.add(key);
      return true;
    });

  const weeklyActivity = (() => {
    const buckets = Array.from({ length: 8 }, (_, i) => ({
      label: i === 7 ? 'This wk' : `-${7 - i}w`,
      count: 0,
    }));
    const now = Date.now();
    a11yAll.forEach((u) => {
      const events: (string | undefined)[] = [
        u.lastActiveDate, u.lastQuizDate,
        ...(u.chatThreads || []).map(t => t.updatedAt),
      ];
      events.forEach((iso) => {
        if (!iso) return;
        const weeksAgo = Math.floor((now - new Date(iso).getTime()) / (7 * 86400000));
        if (weeksAgo >= 0 && weeksAgo < 8) buckets[7 - weeksAgo].count++;
      });
    });
    return buckets;
  })();
  const maxWeekly = Math.max(1, ...weeklyActivity.map(w => w.count));

  const exportA11yCsv = () => {
    const rows = [
      ['Name', 'Email', 'Section', 'Disability Type', 'Active Mode', 'Last Active', 'Status'],
      ...a11yAll.map((u) => {
        const d = daysSinceActive(u);
        return [
          u.name || 'Unnamed', u.email || '', sectionOf(u), u.disabilityType || 'Other',
          u.accessibilityMode || 'None',
          formatDate(newestActiveIso(u)),
          d <= 7 ? 'Active' : d === Infinity ? 'Never' : `${Math.floor(d)}d idle`,
        ];
      }),
    ];
    const csv = '\uFEFF' + rows.map(r => r.map(c => sanitizeCsvCell(c)).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `rafiqi-accessibility-users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast.success(isArabic ? `تم تصدير ${a11yAll.length} مستخدم.` : `${a11yAll.length} user(s) exported.`, t('CSV downloaded', 'تم تنزيل CSV'));
  };

  const openMonthlyReport = () => {
    const win = window.open('', '_blank');
    if (!win) { toast.error(t('Popup blocked — allow popups to print the report.', 'النوافذ المنبثقة محظورة — اسمحي بها لطباعة التقرير.'), t('Report', 'التقرير')); return; }
    const esc = (s: string) => String(s || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]!));
    const monthName = new Date().toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' });
    const kpi = (label: string, value: number | string) =>
      `<div class="kpi"><div class="v">${value}</div><div class="l">${label}</div></div>`;
    const disRows = disabilityCounts.map(({ key, count }) =>
      `<tr><td>${esc(DISABILITY_META[key].label)}</td><td class="c">${count}</td></tr>`).join('');
    const modeRows = modeCounts.map(({ label, count }) =>
      `<tr><td>${esc(label)}</td><td class="c">${count}</td></tr>`).join('');
    const weekCells = weeklyActivity.map(w =>
      `<td class="c"><div class="bar" style="height:${Math.round((w.count / maxWeekly) * 60) + 4}px"></div><div class="wl">${w.label}</div><div class="wc">${w.count}</div></td>`).join('');
    const idleRows = idleUsers.length
      ? idleUsers.map(u => `<tr><td>${esc(u.name || 'Unnamed')}</td><td>${esc(u.email || '')}</td><td class="c">${Math.floor(daysSinceActive(u))} يوم</td></tr>`).join('')
      : '<tr><td colspan="3" class="c">لا يوجد مستخدمون خاملون 🎉</td></tr>';
    const userRows = a11yAll.map(u => {
      const d = daysSinceActive(u);
      return `<tr><td>${esc(u.name || 'Unnamed')}</td><td>${esc(u.disabilityType || 'Other')}</td><td>${esc(u.accessibilityMode || 'None')}</td><td class="c">${d <= 7 ? 'نشط' : d === Infinity ? 'لم يبدأ' : Math.floor(d) + ' يوم خمول'}</td></tr>`;
    }).join('');
    win.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>تقرير رفيقي الشهري — قسم ذوي الهمم</title><style>
      body{font-family:'Segoe UI',Tahoma,sans-serif;color:#141419;margin:32px;line-height:1.6}
      h1{font-size:24px;margin:0 0 2px} .sub{color:#B08F1F;font-size:13px;margin:0 0 24px}
      h2{font-size:15px;margin:26px 0 8px;border-bottom:2px solid #B08F1F;padding-bottom:4px;color:#B08F1F}
      .kpis{display:flex;gap:12px} .kpi{flex:1;border:1px solid #E4C766;border-radius:10px;padding:12px;text-align:center}
      .kpi .v{font-size:26px;font-weight:800} .kpi .l{font-size:11px;color:#B08F1F;font-weight:700}
      table{width:100%;border-collapse:collapse;font-size:12.5px} td,th{border:1px solid #E4C766;padding:6px 10px;text-align:right}
      th{background:#E4C766;font-size:11px} .c{text-align:center}
      .chart td{border:0;vertical-align:bottom} .bar{width:26px;background:#B08F1F;border-radius:4px 4px 0 0;margin:0 auto}
      .wl{font-size:10px;color:#B08F1F;margin-top:4px}.wc{font-size:11px;font-weight:800}
      .foot{margin-top:28px;color:#E4C766;font-size:11px;border-top:1px solid #E4C766;padding-top:10px}
      @media print{ .noprint{display:none} }
    </style></head><body>
      <button class="noprint" onclick="window.print()" style="padding:8px 18px;font-weight:700;margin-bottom:16px">🖨️ طباعة / حفظ PDF</button>
      <h1>تقرير رفيقي الشهري — قسم ذوي الهمم</h1>
      <p class="sub">${monthName} · أُنشئ في ${new Date().toLocaleDateString('ar-EG')} · إعداد فريق رفيقي</p>
      <div class="kpis">
        ${kpi('إجمالي المستخدمين', a11yAll.length)}
        ${kpi('نشطون آخر 7 أيام', a11yActive7)}
        ${kpi('خاملون +14 يوم', idleUsers.length)}
      </div>
      <h2>النشاط الأسبوعي (آخر 8 أسابيع)</h2>
      <table class="chart"><tr>${weekCells}</tr></table>
      <h2>التوزيع حسب نوع الإعاقة</h2><table><tr><th>النوع</th><th class="c">العدد</th></tr>${disRows}</table>
      <h2>التوزيع حسب الوضع المفعّل</h2><table><tr><th>الوضع</th><th class="c">العدد</th></tr>${modeRows}</table>
      <h2>مستخدمون يحتاجون متابعة (خمول +14 يوم)</h2><table><tr><th>الاسم</th><th>البريد</th><th class="c">مدة الخمول</th></tr>${idleRows}</table>
      <h2>كل المستخدمين</h2><table><tr><th>الاسم</th><th>نوع الإعاقة</th><th>الوضع</th><th class="c">الحالة</th></tr>${userRows}</table>
      <p class="foot">رفيقي — نسخة إمكانية الوصول · تقرير آلي من لوحة الإدارة</p>
    </body></html>`);
    win.document.close();
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { label: t('Accessibility Users', 'مستخدمو إمكانية الوصول'), value: a11yAll.length, Icon: Accessibility, cls: 'bg-[#C43D4D] text-[#E58F99] border border-[#C43D4D]' },
          { label: t('Active in Last 7 Days', 'نشط خلال 7 أيام'), value: a11yActive7, Icon: Activity, cls: 'bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40' },
          { label: t('Active in Last 30 Days', 'نشط خلال 30 يوم'), value: a11yNew30, Icon: CheckCircle2, cls: 'bg-[#1A1A1F]/40 text-[#E4C766] border border-[#E4C766]/30' },
        ].map(({ label, value, Icon, cls }) => (
          <div key={label} className="backdrop-blur-xl bg-[#0C0C0F]/70 border border-[#1A1A1F]/60 shadow-2xl rounded-[16px] p-5 flex items-center gap-4">
            <div className={`p-3 rounded-[16px] ${cls}`}>
              <Icon className="w-6 h-6" />
            </div>
            <div>
              <div className="text-3xl font-black text-white leading-none">{value}</div>
              <div className="text-xs font-bold text-[#A7A7AD] uppercase tracking-widest mt-1.5">{label}</div>
            </div>
          </div>
        ))}
      </section>

      {idleUsers.length > 0 && (
        <section className="bg-[#C9A227] border border-[#C9A227]/40 rounded-[16px] p-6 backdrop-blur-xl">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2.5 bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40 rounded-[16px]">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-white uppercase tracking-tight">{t('Requires Follow-up', 'يحتاجون متابعة')}</h3>
              <p className="text-xs font-medium text-[#A7A7AD]">
                {isArabic ? `${idleUsers.length} مستخدم غير نشط منذ أكثر من 14 يوم. تواصلي معهم للاطمئنان على وسائل الوصول.` : isFrenchActive()
                  ? `${idleUsers.length} utilisateur${idleUsers.length === 1 ? '' : 's'} inactif${idleUsers.length === 1 ? '' : 's'} depuis plus de 14 jours. Contactez-les pour vérifier les aménagements d'accessibilité.`
                  : `${idleUsers.length} user${idleUsers.length === 1 ? '' : 's'} inactive for 14+ days. Reach out to verify accessibility accommodations.`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {idleUsers.slice(0, 8).map((u) => (
              <a
                key={u.uid}
                href={`mailto:${u.email}?subject=Rafiqi Accessibility Check-in`}
                className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#0C0C0F]/95 border border-[#C9A227]/40 rounded-[12px] text-xs font-bold text-[#D6D3CB] hover:border-[#C9A227]/40 transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-[#E4C766]" />
                {u.name || u.email?.split('@')[0]}
                <span className="text-xs font-black text-[#E4C766] font-mono">{Math.floor(daysSinceActive(u))}d</span>
              </a>
            ))}
            {idleUsers.length > 8 && (
              <span className="inline-flex items-center px-3 py-1.5 text-xs font-bold text-[#A7A7AD]">
                +{idleUsers.length - 8} {t('more…', 'آخرين…')}
              </span>
            )}
          </div>
        </section>
      )}

      {/* Weekly Activity & Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="backdrop-blur-xl bg-[#0C0C0F]/70 border border-[#1A1A1F]/60 shadow-2xl rounded-[16px] p-6">
          <h3 className="text-sm font-black text-white uppercase tracking-tight mb-4">{t('By Registered Disability', 'حسب نوع الإعاقة المسجل')}</h3>
          <div className="space-y-3.5">
            {disabilityCounts.map(({ key, count }) => {
              const meta = DISABILITY_META[key];
              return (
                <div key={key} className="flex items-center gap-3">
                  <meta.Icon className="w-4 h-4 text-[#A7A7AD] shrink-0" />
                  <span className="w-28 text-xs font-bold text-[#D6D3CB] shrink-0">{isArabic ? 'بصري' : t(meta.label, 'بصري')}</span>
                  <div className="flex-1 h-2.5 bg-[#141419] rounded-full overflow-hidden">
                    <div className={`h-full ${meta.bar} rounded-full transition-all`} style={{ width: `${(count / maxDisability) * 100}%` }} />
                  </div>
                  <span className="w-8 text-right text-xs font-black text-white font-mono">{count}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="backdrop-blur-xl bg-[#0C0C0F]/70 border border-[#1A1A1F]/60 shadow-2xl rounded-[16px] p-6">
          <h3 className="text-sm font-black text-white uppercase tracking-tight mb-4">{t('By Active Operational Mode', 'حسب وضع التشغيل المفعّل')}</h3>
          <div className="flex flex-wrap gap-2.5">
            {modeCounts.map(({ mode, label, cls, count }) => (
              <span key={mode} className={`inline-flex items-center gap-2 px-3 py-2 rounded-[12px] text-xs font-black ${cls}`}>
                {isArabic ? 'بصري' : t(label, 'بصري')}
                <span className="bg-[#0C0C0F]/60 px-2 py-0.5 rounded-[12px] font-mono text-white">{count}</span>
              </span>
            ))}
          </div>
          <p className="text-xs text-[#A7A7AD] font-medium mt-5 leading-relaxed">
            {t('The active operational mode represents how the learner interacts with Rafiqi in real-time (for example screen-reader and voice-first mode).', 'وضع التشغيل المفعّل يوضح إزاي المتعلم بيتفاعل مع رفيقى فعلياً (مثل قارئ الشاشة والوضع الصوتي الأول).')}
          </p>
        </section>
      </div>

      {/* Outreach Controls & Table */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative w-full max-w-md">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6E6E75]" />
          <input
            type="text"
            placeholder={t('Search accessibility users...', 'ابحثي في مستخدمي إمكانية الوصول...')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="min-h-[48px] w-full pl-11 pr-4 py-2.5 bg-[#0C0C0F]/90 border border-[#1A1A1F]/60 rounded-[16px] text-sm font-medium text-white placeholder:text-[#6E6E75] focus:ring-2 focus:border-[#C43D4D] outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] px-4 py-2.5"
          />
        </div>
        <button
          onClick={copyA11yEmails}
          className="inline-flex items-center justify-center gap-2 px-4 py-3 bg-[#141419] hover:bg-[#141419] text-white text-xs font-black uppercase tracking-widest rounded-[16px] border border-[#1A1A1F]/50 transition-colors shrink-0"
        >
          <Copy className="w-4 h-4" /> {t('Copy All Emails', 'نسخ كل الإيميلات')}
        </button>
        <button
          onClick={exportA11yCsv}
          className="inline-flex items-center justify-center gap-2 px-4 py-3 bg-[#C9A227] hover:bg-[#C9A227] text-white text-xs font-black uppercase tracking-widest rounded-[16px] transition-colors shrink-0"
        >
          <Download className="w-4 h-4" /> {t('Export CSV', 'تصدير CSV')}
        </button>
        <button
          onClick={openMonthlyReport}
          className="inline-flex items-center justify-center gap-2 px-4 py-3 bg-[#C43D4D] hover:bg-[#C43D4D] text-white text-xs font-black uppercase tracking-widest rounded-[16px] transition-colors shrink-0"
        >
          <Printer className="w-4 h-4" /> {t('Print Monthly Report', 'طباعة التقرير الشهري')}
        </button>
      </div>
    </div>
  );
}
