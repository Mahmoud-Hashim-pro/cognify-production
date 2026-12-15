import { useState, useMemo } from "react";
import { frOf, isFrenchActive } from '../../lib/translations';
import { toast } from "../Toast";
import {
  Loader2, Search, Trash2, Copy, Filter, Layers, Globe, Terminal,
  Sliders, ShieldAlert, ShieldCheck, Lock, X, Users
} from "lucide-react";
import { SecurityAuditRecord } from "../../lib/securityTracker";

export interface AdminSecurityTabProps {
  isArabic?: boolean;
  securityAudits: SecurityAuditRecord[];
  isInspectOwner: boolean;
  auditLimit: number;
  setAuditLimit: (limit: number) => void;
  onClearAllAudits: () => Promise<void>;
  isClearingAudits: boolean;
  copyToClipboard: (text: string, label?: string) => Promise<void>;
}

export default function AdminSecurityTab({
  isArabic = false,
  securityAudits,
  isInspectOwner,
  auditLimit,
  setAuditLimit,
  onClearAllAudits,
  isClearingAudits,
  copyToClipboard,
}: AdminSecurityTabProps) {
  const t = (en: string, ar: string, fr?: string) => (isArabic ? ar : isFrenchActive() ? (fr || frOf(en)) : en);
  const [securitySearchTerm, setSecuritySearchTerm] = useState<string>("");
  const [securityUserFilter, setSecurityUserFilter] = useState<string>("all");
  const [securityTriggerFilter, setSecurityTriggerFilter] = useState<string>("all");

  const formatDate = (isoString?: string) => {
    if (!isoString) return "Never";
    const d = new Date(isoString);
    return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  // Unique users with security audits
  const uniqueAuditUsers = useMemo(() => {
    const map = new Map<string, { key: string; name: string; email: string; uid: string; count: number }>();
    securityAudits.forEach((a) => {
      const key = a.uid || a.email || 'anonymous';
      const existing = map.get(key);
      if (existing) {
        existing.count++;
      } else {
        map.set(key, {
          key,
          name: a.name || a.email || 'Anonymous User',
          email: a.email || '',
          uid: a.uid || '',
          count: 1,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [securityAudits]);

  // Read-only summary of the audit records that are already loaded (no extra reads, no writes).
  const securitySummary = useMemo(() => {
    const TYPE_LABELS: Record<string, string> = isArabic ? {
      devtools_inspect_shortcut: 'اختصار الفحص (F12)',
      devtools_opened: 'تم فتح أدوات المطور',
      contextmenu_inspect: 'فحص بزر الفأرة الأيمن',
      debugger_probe: 'محاولة تتبع (Debugger)',
    } : {
      devtools_inspect_shortcut: 'Inspect shortcut (F12, Ctrl+Shift+I)',
      devtools_opened: 'Developer tools opened',
      contextmenu_inspect: 'Right-click inspect',
      debugger_probe: 'Debugger probe',
    };
    const byType = new Map<string, number>();
    const byIp = new Map<string, { ip: string; count: number; times: number[]; who: Set<string> }>();
    securityAudits.forEach((a) => {
      byType.set(a.eventType, (byType.get(a.eventType) || 0) + 1);
      const ip = a.ip || 'unknown';
      const row = byIp.get(ip) || { ip, count: 0, times: [], who: new Set<string>() };
      row.count++;
      if (a.timestampMs) row.times.push(a.timestampMs);
      row.who.add(a.email || a.uid || 'anonymous');
      byIp.set(ip, row);
    });
    // Repeated = 3 or more events from one IP inside any 10 minute window.
    const WINDOW = 10 * 60 * 1000;
    const repeated = Array.from(byIp.values())
      .map((r) => {
        const t = r.times.slice().sort((x, y) => x - y);
        let burst = 0;
        for (let i = 0, j = 0; i < t.length; i++) {
          while (t[i] - t[j] > WINDOW) j++;
          burst = Math.max(burst, i - j + 1);
        }
        return { ...r, burst };
      })
      .filter((r) => r.burst >= 3)
      .sort((x, y) => y.burst - x.burst)
      .slice(0, 5);
    const types = Array.from(byType.entries())
      .map(([type, count]) => ({ type, label: TYPE_LABELS[type] || type, count }))
      .sort((x, y) => y.count - x.count);
    return { types, repeated };
  }, [securityAudits]);

  // Filtered security audits
  const filteredAudits = useMemo(() => {
    return securityAudits.filter((record) => {
      // 1. User Filter
      if (securityUserFilter !== 'all') {
        const key = record.uid || record.email || 'anonymous';
        if (key !== securityUserFilter && record.email !== securityUserFilter && record.uid !== securityUserFilter) {
          return false;
        }
      }

      // 2. Trigger Filter
      if (securityTriggerFilter !== 'all') {
        if (record.eventType !== securityTriggerFilter) {
          return false;
        }
      }

      // 3. Search Term
      if (securitySearchTerm.trim()) {
        const q = securitySearchTerm.toLowerCase().trim();
        const matchName = (record.name || '').toLowerCase().includes(q);
        const matchEmail = (record.email || '').toLowerCase().includes(q);
        const matchUid = (record.uid || '').toLowerCase().includes(q);
        const matchIp = (record.ip || '').toLowerCase().includes(q);
        const matchPath = (record.path || '').toLowerCase().includes(q);
        const matchDetails = (record.details || '').toLowerCase().includes(q);
        const matchRole = (record.role || '').toLowerCase().includes(q);
        return matchName || matchEmail || matchUid || matchIp || matchPath || matchDetails || matchRole;
      }

      return true;
    });
  }, [securityAudits, securityUserFilter, securityTriggerFilter, securitySearchTerm]);

  const handleShowAllActivities = () => {
    setSecuritySearchTerm("");
    setSecurityUserFilter("all");
    setSecurityTriggerFilter("all");
    setAuditLimit(500);
    toast.success(t('Showing all recorded activities (500 limit)', 'عرض كل الأنشطة المسجلة (حد 500)'), t('All Activities Loaded', 'تم تحميل كل الأنشطة'));
  };

  const handleResetSecurityFilters = () => {
    setSecuritySearchTerm("");
    setSecurityUserFilter("all");
    setSecurityTriggerFilter("all");
  };

  if (!isInspectOwner) {
    return (
      <div className="backdrop-blur-xl bg-[#0C0C0F]/70 border border-[#C43D4D] rounded-[16px] p-12 text-center max-w-xl mx-auto space-y-4">
        <div className="w-16 h-16 rounded-[16px] bg-[#C43D4D] border border-[#C43D4D] flex items-center justify-center mx-auto text-[#E58F99]">
          <Lock className="w-8 h-8" />
        </div>
        <h3 className="text-xl font-black text-white uppercase tracking-tight">{t('Security Tracker Restricted Access', 'متتبع الأمان — وصول مقيّد')}</h3>
        <p className="text-sm text-[#A7A7AD] leading-relaxed">
          {t('The DevTools Inspect Telemetry & Security Audit stream is strictly restricted to modyhashim2006@gmail.com.', 'سجل مراقبة أدوات المطور والتدقيق الأمني مقيّد حصرياً على modyhashim2006@gmail.com.')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Security Metrics Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="backdrop-blur-xl bg-[#0C0C0F]/70 border border-[#C43D4D] shadow-2xl rounded-[16px] p-5 flex items-center gap-4">
          <div className="p-3 rounded-[16px] bg-[#C43D4D] text-[#E58F99] border border-[#C43D4D]">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div>
            <div className="text-3xl font-black text-white leading-none font-mono">
              {filteredAudits.length !== securityAudits.length ? `${filteredAudits.length} / ${securityAudits.length}` : securityAudits.length}
            </div>
            <div className="text-xs font-bold text-[#A7A7AD] uppercase tracking-widest mt-1.5">
              {filteredAudits.length !== securityAudits.length ? t('Filtered / Total', 'المفلتر / الإجمالي') : t('Inspects Logged', 'عمليات فحص مسجلة')}
            </div>
          </div>
        </div>

        <div className="backdrop-blur-xl bg-[#0C0C0F]/70 border border-[#1A1A1F]/60 shadow-2xl rounded-[16px] p-5 flex items-center gap-4">
          <div className="p-3 rounded-[16px] bg-[#1A1A1F]/40 text-[#E4C766] border border-[#E4C766]/30">
            <Globe className="w-6 h-6" />
          </div>
          <div>
            <div className="text-3xl font-black text-white leading-none font-mono">
              {new Set(securityAudits.map(s => s.ip)).size}
            </div>
            <div className="text-xs font-bold text-[#A7A7AD] uppercase tracking-widest mt-1.5">{t('Unique IP Addresses', 'عناوين IP فريدة')}</div>
          </div>
        </div>

        <div className="backdrop-blur-xl bg-[#0C0C0F]/70 border border-[#1A1A1F]/60 shadow-2xl rounded-[16px] p-5 flex items-center gap-4">
          <div className="p-3 rounded-[16px] bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40">
            <Terminal className="w-6 h-6" />
          </div>
          <div>
            <div className="text-3xl font-black text-white leading-none font-mono">
              {securityAudits.filter(s => s.eventType === 'devtools_inspect_shortcut').length}
            </div>
            <div className="text-xs font-bold text-[#A7A7AD] uppercase tracking-widest mt-1.5">{t('Shortcut Probes (F12)', 'محاولات الاختصار (F12)')}</div>
          </div>
        </div>

        <div className="backdrop-blur-xl bg-[#0C0C0F]/70 border border-[#1A1A1F]/60 shadow-2xl rounded-[16px] p-5 flex items-center gap-4">
          <div className="p-3 rounded-[16px] bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40">
            <Sliders className="w-6 h-6" />
          </div>
          <div>
            <div className="text-3xl font-black text-white leading-none font-mono">
              {securityAudits.filter(s => s.eventType === 'contextmenu_inspect').length}
            </div>
            <div className="text-xs font-bold text-[#A7A7AD] uppercase tracking-widest mt-1.5">{t('Right-Click Inspects', 'فحص بزر الفأرة الأيمن')}</div>
          </div>
        </div>
      </section>

      {/* Recent security events: read-only summary of the loaded audit records */}
      <section className="backdrop-blur-xl bg-[#0C0C0F]/70 border border-[#1A1A1F]/60 shadow-2xl rounded-[16px] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-[#E58F99]" />
          <h3 className="text-sm font-black text-white uppercase tracking-tight">{t('Recent security events', 'أحدث الأحداث الأمنية')}</h3>
        </div>
        <p className="text-xs text-[#A7A7AD] leading-relaxed">
          {t('These are page-inspection signals recorded by the app (developer tools, inspect shortcuts, right-click inspect). They are not proof of an attack: a student pressing F12 looks the same. Server-side events such as blocked requests or rate-limit hits are not recorded here.', 'دي إشارات فحص صفحات بيسجلها التطبيق (أدوات المطور، اختصارات الفحص، زر الفأرة الأيمن). مش دليل هجوم: طالب ضاغط F12 بيبقى شكله نفس الشي. الأحداث من السيرفر زي الطلبات المرفوضة مش مسجلة هنا.')}
        </p>
        {securityAudits.length === 0 ? (
          <p className="text-xs font-bold text-[#D6D3CB]">{t('No security events recorded yet.', 'لا توجد أحداث أمنية مسجلة بعد.')}</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2 min-w-0">
              <div className="text-xs font-bold uppercase tracking-wider text-[#A7A7AD]">{t('By type', 'حسب النوع')}</div>
              {securitySummary.types.map((row) => (
                <div key={row.type} className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-[#D6D3CB] min-w-0">{t(row.label, row.label)}</span>
                  <span className="font-mono font-bold text-[#D6D3CB] shrink-0">{row.count}</span>
                </div>
              ))}
            </div>
            <div className="space-y-2 min-w-0">
              <div className="text-xs font-bold uppercase tracking-wider text-[#A7A7AD]">{t('Repeated from one IP (3+ in 10 minutes)', 'متكرر من نفس IP (3+ خلال 10 دقائق)')}</div>
              {securitySummary.repeated.length === 0 ? (
                <p className="text-xs text-[#D6D3CB]">{t('None in the loaded records.', 'لا يوجد في السجلات المحمّلة.')}</p>
              ) : (
                securitySummary.repeated.map((r) => (
                  <div key={r.ip} className="flex items-start justify-between gap-3 text-xs">
                    <span className="text-[#D6D3CB] font-mono min-w-0 break-all">{r.ip}</span>
                    <span className="text-[#E58F99] font-bold shrink-0">{r.burst} {isFrenchActive() ? t(r.burst === 1 ? 'event' : 'events', 'حدث') : t('events', 'حدث')}، {r.who.size} {r.who.size === 1 ? t('account', 'حساب') : t('accounts', 'حساب')}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
        <p className="text-xs text-[#6E6E75]">{isFrenchActive() ? `D'après les ${securityAudits.length} enregistrements les plus récents chargés (limite ${auditLimit})` : <>{t('Based on the', 'بناءً على آخر')} {securityAudits.length} {t('most recent records loaded (limit', 'سجل محمّل (حد')} {auditLimit}</>}.</p>
      </section>

      {/* Stream Controls: Live Beacon + Action Buttons */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#C43D4D] opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#C43D4D]" />
            </span>
            <span className="text-xs font-black uppercase tracking-widest text-[#D6D3CB]">
              {t('Live Telemetry Stream (Active Detection)', 'البث المباشر للمراقبة (رصد نشط)')}
            </span>
          </div>

          <span className="px-2.5 py-1 rounded-[12px] text-xs font-mono font-bold bg-[#141419] text-[#D6D3CB] border border-[#1A1A1F]/50">
            {filteredAudits.length} {filteredAudits.length === securityAudits.length ? t('activities', 'نشاط') : `${t('of', 'من')} ${securityAudits.length} ${t('activities', 'نشاط')}`}
          </span>

          {auditLimit > 50 && (
            <span className="px-2.5 py-1 rounded-[12px] text-xs font-mono font-bold bg-[#1A1A1F]/60 text-[#E4C766] border border-[#E4C766]/40">
              {t('All Records Loaded (500 max)', 'كل السجلات محمّلة (500 كحد أقصى)')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={handleShowAllActivities}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-black uppercase tracking-widest rounded-[12px] transition-all shadow-md active:scale-95 ${
              auditLimit > 50 && !securitySearchTerm && securityUserFilter === 'all' && securityTriggerFilter === 'all'
                ? 'bg-[#C9A227] text-white shadow-[#E4C766]/20 ring-2 ring-[#E4C766] font-extrabold'
                : 'bg-[#141419] hover:bg-[#1A1A1F] text-[#E4C766] border border-[#E4C766]/30'
            }`}
            title={t('Reset all filters and load all activities from database', 'إعادة تعيين الفلاتر وتحميل كل الأنشطة')}
          >
            <Layers className="w-3.5 h-3.5" />
            {t('Show All Activities', 'عرض كل الأنشطة')}
          </button>

          <button
            onClick={onClearAllAudits}
            disabled={isClearingAudits || securityAudits.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#C43D4D] hover:bg-[#C43D4D] text-[#E58F99] border border-[#C43D4D] text-xs font-black uppercase tracking-widest rounded-[12px] transition-all shadow-md active:scale-95 disabled:opacity-50"
          >
            {isClearingAudits ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            {t('Clear Security Logs', 'مسح السجلات الأمنية')}
          </button>
        </div>
      </div>

      {/* Filter and Search Bar for Users and Activities */}
      <div className="backdrop-blur-xl bg-[#141419]/70 border border-[#1A1A1F]/70 shadow-xl rounded-[16px] p-3 sm:p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        {/* Search Input */}
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6E6E75]" />
          <input
            type="text"
            placeholder={t('Search users, emails, UIDs, IPs, routes, or details...', 'ابحثي في المستخدمين أو الإيميلات أو UID أو IP أو المسارات...')}
            value={securitySearchTerm}
            onChange={(e) => setSecuritySearchTerm(e.target.value)}
            className="min-h-[48px] w-full pl-10 pr-9 py-2.5 bg-[#0C0C0F] border border-[#1A1A1F]/60 rounded-[12px] text-sm text-white placeholder-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:border-[#E4C766] focus:ring-1 focus:ring-[#E4C766]/30 transition-all font-mono px-4 py-2.5"
          />
          {securitySearchTerm && (
            <button
              onClick={() => setSecuritySearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6E6E75] hover:text-white p-0.5 rounded-full"
              title={t('Clear search', 'مسح البحث')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Filter by User Dropdown */}
        <div className="flex items-center gap-2 min-w-[200px]">
          <Users className="w-4 h-4 text-[#6E6E75] shrink-0" />
          <select
            value={securityUserFilter}
            onChange={(e) => setSecurityUserFilter(e.target.value)}
            className="w-full px-3 py-2.5 bg-[#0C0C0F] border border-[#1A1A1F]/60 rounded-[12px] text-xs text-[#D6D3CB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:border-[#E4C766] focus:ring-1 focus:ring-[#E4C766]/30 transition-all cursor-pointer font-bold"
          >
            <option value="all">{t('All Users', 'كل المستخدمين')} ({uniqueAuditUsers.length})</option>
            {uniqueAuditUsers.map((u) => (
              <option key={u.key} value={u.key}>
                {u.name} ({u.count} {u.count === 1 ? t('event', 'حدث') : t('events', 'حدث')})
              </option>
            ))}
          </select>
        </div>

        {/* Filter by Trigger Dropdown */}
        <div className="flex items-center gap-2 min-w-[180px]">
          <Filter className="w-4 h-4 text-[#6E6E75] shrink-0" />
          <select
            value={securityTriggerFilter}
            onChange={(e) => setSecurityTriggerFilter(e.target.value)}
            className="w-full px-3 py-2.5 bg-[#0C0C0F] border border-[#1A1A1F]/60 rounded-[12px] text-xs text-[#D6D3CB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:border-[#E4C766] focus:ring-1 focus:ring-[#E4C766]/30 transition-all cursor-pointer font-bold"
          >
            <option value="all">{t('All Triggers', 'كل المشغّلات')} ({securityAudits.length})</option>
            <option value="devtools_inspect_shortcut">
              F12 / Shortcut ({securityAudits.filter(s => s.eventType === 'devtools_inspect_shortcut').length})
            </option>
            <option value="contextmenu_inspect">
              {t('Right-Click Inspect', 'فحص بزر الفأرة الأيمن')} ({securityAudits.filter(s => s.eventType === 'contextmenu_inspect').length})
            </option>
            <option value="devtools_opened">
              {t('DevTools Opened', 'أدوات المطور مفتوحة')} ({securityAudits.filter(s => s.eventType === 'devtools_opened').length})
            </option>
            <option value="debugger_probe">
              {t('Debugger Probe', 'محاولة تتبع')} ({securityAudits.filter(s => s.eventType === 'debugger_probe').length})
            </option>
          </select>
        </div>

        {/* Reset Filters button if any active */}
        {(securitySearchTerm || securityUserFilter !== 'all' || securityTriggerFilter !== 'all') && (
          <button
            onClick={handleResetSecurityFilters}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-[#C43D4D] hover:bg-[#C43D4D] text-[#E58F99] border border-[#C43D4D] rounded-[12px] text-xs font-bold transition-all shrink-0"
            title={t('Reset all active filters', 'إعادة تعيين الفلاتر النشطة')}
          >
            <X className="w-3.5 h-3.5" />
            {t('Reset Filters', 'إعادة الفلاتر')}
          </button>
        )}
      </div>

      {/* Inspect Audit Incidents Table */}
      <div className="backdrop-blur-xl bg-[#0C0C0F]/70 border border-[#1A1A1F]/60 shadow-2xl rounded-[16px] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#0C0C0F]/95 text-xs uppercase font-black tracking-widest text-[#A7A7AD] border-b border-[#1A1A1F]/60">
                <th className="p-4">{t('User / Perpetrator', 'المستخدم')}</th>
                <th className="p-4">{t('Client Public IP', 'عنوان IP العام')}</th>
                <th className="p-4">{t('Inspect Trigger', 'نوع الفحص')}</th>
                <th className="p-4">{t('Route Path', 'المسار')}</th>
                <th className="p-4">{t('Timestamp', 'التوقيت')}</th>
                <th className="p-4">{t('Details', 'التفاصيل')}</th>
              </tr>
            </thead>
            <tbody className="text-sm font-medium text-[#D6D3CB] divide-y border-[#232327]">
              {filteredAudits.length > 0 ? filteredAudits.map((record) => {
                const badgeColor =
                  record.eventType === 'devtools_inspect_shortcut'
                    ? 'bg-[#C43D4D] text-[#E58F99] border-[#C43D4D]'
                    : record.eventType === 'contextmenu_inspect'
                    ? 'bg-[#C9A227] text-[#E4C766] border-[#C9A227]/40'
                    : record.eventType === 'devtools_opened'
                    ? 'bg-[#1A1A1F]/60 text-[#E4C766] border-[#E4C766]/40'
                    : 'bg-[#C9A227] text-[#E4C766] border-[#C9A227]/40';

                return (
                  <tr key={record.id} className="hover:bg-[#141419] transition-colors">
                    <td className="p-4">
                      <div className="font-bold text-white flex items-center gap-2">
                        <div className="w-8 h-8 rounded-[12px] bg-[#C43D4D] text-[#E58F99] font-black text-xs flex items-center justify-center">
                          {(record.name || record.email || '?').charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div>{record.name || t('Unnamed User', 'مستخدم بلا اسم')}</div>
                          <div className="text-xs text-[#A7A7AD]">{record.email}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="font-mono text-xs text-[#6E6E75]">UID: {record.uid}</span>
                        <button
                          onClick={() => setSecurityUserFilter(record.uid || record.email || 'anonymous')}
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#E4C766] hover:text-[#E4C766] transition-colors"
                          title={isArabic ? `عرض كل أنشطة ${record.name || record.email}` : isFrenchActive() ? `Filtrer toutes les activités de ${record.name || record.email}` : `Filter all activities for ${record.name || record.email}`}
                        >
                          <Filter className="w-2.5 h-2.5" /> {t('Filter User', 'فلترة المستخدم')}
                        </button>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-black bg-[#0C0C0F] border border-[#1A1A1F]/60 px-2.5 py-1 rounded-[12px] text-[#E4C766]">
                        {record.ip}
                        <button
                          onClick={() => copyToClipboard(record.ip, isArabic ? `تم نسخ IP ${record.ip}` : isFrenchActive() ? `IP ${record.ip} copiée` : `IP ${record.ip} copied`)}
                          className="text-[#6E6E75] hover:text-white transition-colors"
                          title={t('Copy IP', 'نسخ IP')}
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => setSecuritySearchTerm(record.ip)}
                          className="text-[#6E6E75] hover:text-[#E4C766] transition-colors"
                          title={t('Filter by this IP address', 'فلترة بهذا العنوان')}
                        >
                          <Search className="w-3 h-3" />
                        </button>
                      </span>
                    </td>
                    <td className="p-4">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-[12px] text-xs font-black uppercase tracking-wider border ${badgeColor}`}>
                        {isArabic ? ({ devtools_inspect_shortcut: 'F12 / اختصار', contextmenu_inspect: 'زر أيمن', devtools_opened: 'أدوات المطور', debugger_probe: 'تتبع' }[record.eventType] || record.eventType) : (
                         record.eventType === 'devtools_inspect_shortcut' ? t('F12 / Shortcut', 'F12 / اختصار') :
                         record.eventType === 'contextmenu_inspect' ? t('Right Click Inspect', 'زر أيمن') :
                         record.eventType === 'devtools_opened' ? t('DevTools Docked', 'أدوات المطور') :
                         record.eventType)}
                      </span>
                    </td>
                    <td className="p-4 font-mono text-xs text-[#D6D3CB]">{record.path}</td>
                    <td className="p-4 text-xs text-[#A7A7AD] whitespace-nowrap">
                      <div>{formatDate(record.timestamp)}</div>
                      <div className="text-xs text-[#6E6E75] font-mono">
                        {isArabic ? `منذ ${Math.round((Date.now() - record.timestampMs) / 1000)} ث` : isFrenchActive() ? `il y a ${Math.round((Date.now() - record.timestampMs) / 1000)} s` : `${Math.round((Date.now() - record.timestampMs) / 1000)}s ago`}
                      </div>
                    </td>
                    <td className="p-4 text-xs text-[#A7A7AD] max-w-xs truncate" title={record.details || record.userAgent}>
                      {record.details || record.userAgent}
                    </td>
                  </tr>
                );
              }) : (
                <tr>
                  <td colSpan={6} className="p-16 text-center text-[#6E6E75] font-medium">
                    {securityAudits.length > 0 ? (
                      <div className="space-y-3">
                        <Filter className="w-10 h-10 text-[#E4C766]/50 mx-auto" />
                        <p className="text-white font-bold text-sm">{t('No security activities match your filter.', 'لا توجد أنشطة مطابقة للفلتر.')}</p>
                        <p className="text-xs text-[#A7A7AD]">{t('Try adjusting your search query, selected user, or trigger type.', 'جرّبي تعديل البحث أو المستخدم أو نوع المشغّل.')}</p>
                        <button
                          onClick={handleShowAllActivities}
                          className="inline-flex items-center gap-2 px-4 py-2 bg-[#C9A227] text-white rounded-[12px] text-xs font-black uppercase tracking-wider transition-all shadow-md active:scale-95"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          {t('Show All Activities', 'عرض كل الأنشطة')}
                        </button>
                      </div>
                    ) : (
                      <div>
                        <ShieldCheck className="w-10 h-10 text-[#E4C766]/50 mx-auto mb-2" />
                        {t('No element inspect attempts logged yet. Real-time telemetry is actively listening.', 'لا توجد محاولات فحص مسجلة بعد. المراقبة اللحظية شغالة.')}
                      </div>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
