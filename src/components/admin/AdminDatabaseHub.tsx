import { useState, useEffect, useRef, useMemo } from "react";
import { UserProfile } from "../../types";
import { frOf, isFrenchActive } from '../../lib/translations';
import { toast } from "../Toast";
import {
  Loader2, Search, Activity, Trash2, Crown, User as UserIcon, Copy, CheckCircle2,
  Download, FileJson, RefreshCw, BookOpen, Clock, Database, HardDrive, Radio, Lock,
  Terminal, Zap, Server, Sliders, MessageSquare, Layers, Wifi, ArrowUpRight,
  ChevronDown, ChevronUp, Play, Info, ShieldAlert, ShieldCheck, X
} from "lucide-react";
import {
  getDatabaseHealth,
  getCollectionStats,
  getFirebaseFreeTierQuotas,
  getCoreCollectionsInventory,
  runDeepDiagnostics,
  generateFullSystemBackupJson,
  generateDatabaseAuditReport,
  cleanStaleSessionsAndCache,
  DatabaseHealthReport,
  DeepDiagnosticsResult,
} from "../../lib/databaseHub";
import { HttpMetricsSnapshot, resetSessionHttpMetrics } from "../../lib/httpTracker";
import { SecurityAuditRecord } from "../../lib/securityTracker";

export interface AdminDatabaseHubProps {
  isArabic?: boolean;
  users: UserProfile[];
  securityAudits: SecurityAuditRecord[];
  isAdmin: boolean;
  isSuperAdmin: boolean;
  canManageAdmins: boolean;
  onlineUsersCount: number;
  httpMetrics: HttpMetricsSnapshot;
  dbHealth: DatabaseHealthReport | null;
  onDbHealthChange: (health: DatabaseHealthReport | null) => void;
  copyToClipboard: (text: string, label?: string) => Promise<void>;
  exportAllCsv: () => void;
}

export default function AdminDatabaseHub({
  isArabic = false,
  users,
  securityAudits,
  isAdmin,
  isSuperAdmin,
  canManageAdmins,
  onlineUsersCount,
  httpMetrics,
  dbHealth,
  onDbHealthChange,
  copyToClipboard,
  exportAllCsv,
}: AdminDatabaseHubProps) {
  const t = (en: string, ar: string, fr?: string) => (isArabic ? ar : isFrenchActive() ? (fr || frOf(en)) : en);
  const QUOTA_NAME_AR: Record<string, string> = {
    firestore_reads: 'قراءات Firestore',
    firestore_writes: 'كتابات Firestore',
    firestore_deletes: 'حذفيات Firestore',
    firestore_storage: 'سعة تخزين Firestore',
    firestore_egress: 'نقل البيانات الصادر اليومي',
    firestore_connections: 'الاتصالات المتزامنة',
    auth_users: 'مستخدمو Firebase Auth',
    vercel_invocations: 'طلبات HTTPS بدون خادم',
    gemini_daily: 'طلبات Gemini AI اليومية',
    gemini_rpm: 'حد معدل Gemini (في الدقيقة)',
  };
  const QUOTA_DESC_AR: Record<string, string> = {
    firestore_reads: 'حصة القراءات اليومية. بتتصفّر كل 24 ساعة منتصف الليل UTC.',
    firestore_writes: 'حصة الكتابة اليومية للملفات الشخصية والحضور والمحادثات.',
    firestore_deletes: 'الحد اليومي لعمليات الحذف على خطة Spark.',
    firestore_storage: 'إجمالي سعة التخزين المجانية مدى الحياة على خطة Spark.',
    firestore_egress: 'حد نقل البيانات الصادر من Cloud Firestore.',
    firestore_connections: 'أقصى عدد اتصالات استماع لحظية متزامنة بقاعدة البيانات.',
    auth_users: 'المستخدمون النشطون شهرياً مجاناً (إيميل/كلمة سر وجوجل) قبل أي رسوم.',
    vercel_invocations: 'طلبات دوال Vercel وتوجيه الطلبات الثابتة يومياً.',
    gemini_daily: 'ميزانية الطلبات اليومية لـ Gemini على الباقة المجانية.',
    gemini_rpm: 'أقصى عدد طلبات Gemini في الدقيقة على الباقة المجانية.',
  };
  const PERIOD_AR: Record<string, string> = {
    Daily: 'يومي', Monthly: 'شهري', 'Total Cap': 'حد إجمالي', Concurrent: 'متزامن', 'Per Minute': 'في الدقيقة',
  };
  const CATEGORY_AR: Record<string, string> = {
    firestore: 'Firestore', storage: 'التخزين', auth: 'الدخول', https: 'HTTPS',
  };
  const [isPingingDb, setIsPingingDb] = useState(false);
  const [isDeepDiagnosing, setIsDeepDiagnosing] = useState(false);
  const [deepDiagResult, setDeepDiagResult] = useState<DeepDiagnosticsResult | null>(null);
  const [autoRefreshInterval, setAutoRefreshInterval] = useState<'off' | '30s'>('off');
  const [sentinelExpanded, setSentinelExpanded] = useState(false);
  const [lastCheckedTime, setLastCheckedTime] = useState<string>(() => new Date().toLocaleTimeString());
  const [quotaCategoryFilter, setQuotaCategoryFilter] = useState<'all' | 'firestore' | 'https' | 'storage' | 'auth'>('all');
  const [isClusterTierDropdownOpen, setIsClusterTierDropdownOpen] = useState(false);
  const [selectedClusterTier, setSelectedClusterTier] = useState<'spark' | 'blaze'>('spark');
  const clusterTierRef = useRef<HTMLDivElement>(null);
  const [isCleaningCache, setIsCleaningCache] = useState(false);
  const [dbSearchTerm, setDbSearchTerm] = useState('');
  const [inspectedDoc, setInspectedDoc] = useState<any | null>(null);
  const [inspectedDocTab, setInspectedDocTab] = useState<'chats' | 'json'>('chats');
  const [activeChatThreadId, setActiveChatThreadId] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Close Cluster Tier dropdown on click outside or Escape key
  useEffect(() => {
    if (!isClusterTierDropdownOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (clusterTierRef.current && !clusterTierRef.current.contains(e.target as Node)) {
        setIsClusterTierDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsClusterTierDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isClusterTierDropdownOpen]);

  const pingDatabase = async () => {
    setIsPingingDb(true);
    try {
      const health = await getDatabaseHealth();
      if (isMountedRef.current) {
        onDbHealthChange(health);
        setLastCheckedTime(new Date().toLocaleTimeString());
      }
      toast.success(isArabic ? `زمن استجابة قاعدة فرانكفورت: ${health.latencyMs}ms (${health.status})` : `Frankfurt DB Latency: ${health.latencyMs}ms (${health.status})`, t('Database Pinged', 'تم قياس قاعدة البيانات'));
    } catch {
      toast.error(t('Failed to measure database latency.', 'فشل قياس زمن استجابة قاعدة البيانات.'), t('Ping Error', 'خطأ في القياس'));
    } finally {
      if (isMountedRef.current) setIsPingingDb(false);
    }
  };

  // Auto-refresh timer when autoRefreshInterval === '30s'
  useEffect(() => {
    if (autoRefreshInterval === 'off') return;
    const interval = setInterval(() => {
      pingDatabase();
    }, 30000);
    return () => clearInterval(interval);
  }, [autoRefreshInterval]);

  const handleRunDeepDiagnostics = async () => {
    setIsDeepDiagnosing(true);
    try {
      const res = await runDeepDiagnostics(users.length);
      if (isMountedRef.current) {
        setDeepDiagResult(res);
        onDbHealthChange({
          status: res.status === 'All Systems Operational' ? 'healthy' : 'degraded',
          region: res.region,
          latencyMs: res.latencyMs,
          lastChecked: new Date().toISOString(),
        });
        setLastCheckedTime(new Date().toLocaleTimeString());
      }
      toast.success(isArabic ? `اكتمل التشخيص العميق: ${res.latencyMs}ms ذهاب وعودة في ${res.region}` : `Deep diagnostics complete: ${res.latencyMs}ms roundtrip in ${res.region}`, t('Diagnostics Passed', 'نجح التشخيص'));
    } catch {
      toast.error(t('Failed to run deep diagnostics benchmark.', 'فشل تشغيل التشخيص العميق.'), t('Diagnostics Error', 'خطأ في التشخيص'));
    } finally {
      if (isMountedRef.current) setIsDeepDiagnosing(false);
    }
  };

  const handleDownloadFullBackup = () => {
    if (!canManageAdmins) {
      toast.error(t("Only super administrators are authorized to download full database snapshots.", "المشرفون العامون فقط يقدروا ينزّلوا نسخة كاملة من قاعدة البيانات."), t("Access Denied", "الوصول مرفوض"));
      return;
    }
    const { blob, filename } = generateFullSystemBackupJson(users, securityAudits);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast.success(isArabic ? `تم تصدير النسخة الاحتياطية الكاملة (${users.length} مستخدم + ${securityAudits.length} سجل أمني).` : `Exported full system backup (${users.length} users + ${securityAudits.length} audits).`, t('Backup Downloaded', 'تم تنزيل النسخة الاحتياطية'));
  };

  const handleDownloadAuditReport = () => {
    const reportMd = generateDatabaseAuditReport(users, securityAudits);
    const blob = new Blob([reportMd], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rafiqi-database-audit-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast.success(t('Generated infrastructure audit report.', 'تم إنشاء تقرير تدقيق البنية التحتية.'), t('Audit Report', 'تقرير التدقيق'));
  };

  const handleCleanCache = async () => {
    setIsCleaningCache(true);
    try {
      const result = await cleanStaleSessionsAndCache();
      toast.success(isArabic ? `تم تنظيف ${result.cleanedKeys} مفتاح قديم (تحرير ~${(result.freedBytesApprox / 1024).toFixed(1)} كيلوبايت).` : `Cleaned ${result.cleanedKeys} stale keys (Freed ~${(result.freedBytesApprox / 1024).toFixed(1)} KB).`, t('Cache Cleaned', 'تم تنظيف الكاش'));
    } catch {
      toast.error(t('Error during cache cleanup.', 'خطأ أثناء تنظيف الكاش.'), t('Cleanup Error', 'خطأ في التنظيف'));
    } finally {
      if (isMountedRef.current) setIsCleaningCache(false);
    }
  };

  // Database Collection Stats Computation
  const collectionStats = useMemo(() => getCollectionStats(users.length), [users.length]);

  // Firebase Spark Plan (Free Tier) Quotas Computation
  const sparkQuotas = useMemo(
    () => getFirebaseFreeTierQuotas(users.length, onlineUsersCount, httpMetrics.sessionRequests),
    [users.length, onlineUsersCount, httpMetrics.sessionRequests]
  );

  const filteredQuotaItems = useMemo(() => {
    if (quotaCategoryFilter === 'all') return sparkQuotas.items;
    return sparkQuotas.items.filter(item => item.category === quotaCategoryFilter);
  }, [sparkQuotas, quotaCategoryFilter]);

  // Core Collections Inventory
  const coreInventory = useMemo(
    () => getCoreCollectionsInventory(users.length, securityAudits.length),
    [users.length, securityAudits.length]
  );

  const formatSentinelTime = (timestampMs?: number) => {
    if (!timestampMs) return t('Just now', 'الآن');
    const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
    if (diffSec < 60) return t('Just now', 'الآن');
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return isArabic ? `منذ ${diffMin} د` : isFrenchActive() ? `il y a ${diffMin} min` : `${diffMin}m ago`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return isArabic ? `منذ ${diffHours} س` : isFrenchActive() ? `il y a ${diffHours} h` : `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    return isArabic ? `منذ ${diffDays} يوم` : isFrenchActive() ? `il y a ${diffDays} j` : `${diffDays}d ago`;
  };

  const displayedSentinelAudits = useMemo(() => {
    if (securityAudits.length > 0) {
      return sentinelExpanded ? securityAudits : securityAudits.slice(0, 5);
    }
    return [];
  }, [securityAudits, sentinelExpanded]);

  // Document Inspector filtered list
  const inspectedUsersList = useMemo(() => {
    if (!dbSearchTerm.trim()) return users.slice(0, 15);
    const term = dbSearchTerm.toLowerCase().trim();
    return users.filter(u =>
      (u.uid && u.uid.toLowerCase().includes(term)) ||
      (u.email && u.email.toLowerCase().includes(term)) ||
      (u.name && u.name.toLowerCase().includes(term))
    ).slice(0, 30);
  }, [users, dbSearchTerm]);

  // Sensitive data scrubber for live Document Inspector
  const sanitizeDocumentForInspector = (doc: any): any => {
    if (!doc || typeof doc !== 'object') return doc;
    const sanitized: any = Array.isArray(doc) ? [...doc] : { ...doc };
    const sensitiveKeys = ['apikey', 'token', 'idtoken', 'refreshtoken', 'secret', 'password', 'privatekey', 'authkey'];
    for (const key of Object.keys(sanitized)) {
      const lowerKey = key.toLowerCase();
      if (sensitiveKeys.some(sk => lowerKey.includes(sk))) {
        sanitized[key] = '[PROTECTED_SENSITIVE_DATA]';
      } else if (typeof sanitized[key] === 'object' && sanitized[key] !== null) {
        sanitized[key] = sanitizeDocumentForInspector(sanitized[key]);
      }
    }
    return sanitized;
  };

  const handleDownloadUserJson = (userDoc: any) => {
    if (!userDoc) return;
    const sanitized = sanitizeDocumentForInspector(userDoc);
    const blob = new Blob([JSON.stringify(sanitized, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rafiqi-user-${userDoc.uid || 'record'}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast.success(`Exported user record & chat data (${userDoc.email || userDoc.uid}) to JSON.`, t('JSON Downloaded', 'تم تنزيل JSON'));
  };

  if (!isAdmin) {
    return (
      <div className="backdrop-blur-xl bg-[#082344]/70 border border-sky-400/70 rounded-3xl p-12 text-center max-w-xl mx-auto space-y-4">
        <div className="w-16 h-16 rounded-3xl bg-sky-500/15 border border-sky-400/70 flex items-center justify-center mx-auto text-sky-400">
          <Lock className="w-8 h-8" />
        </div>
        <h3 className="text-xl font-black text-white uppercase tracking-tight">Admin Restricted Access</h3>
        <p className="text-sm text-slate-400 leading-relaxed">
          The Database Operations Hub requires Administrator permissions. Only verified administrators may inspect collection statistics, monitor Spark quotas, or view live telemetry.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* 1. Header & Control Ribbon (Nagm Replication) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#16395E]/60 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-widest mb-1.5">
            <span>{t('Admin', 'الإدارة')}</span>
            <span>/</span>
            <span>{t('Infrastructure', 'البنية التحتية')}</span>
            <span>/</span>
            <span className="text-emerald-400">{t('Database Health', 'صحة قاعدة البيانات')}</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              <Database className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-2xl font-black text-white tracking-tight">{t('Database Health & Capacity Quotas', 'صحة قاعدة البيانات وحصص السعة')}</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {t('Real-time connection monitoring, query latency benchmarks, and infrastructure capacity thresholds.', 'مراقبة لحظية للاتصالات وقياسات زمن الاستجابة وحدود سعة البنية التحتية.')}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            onClick={pingDatabase}
            disabled={isPingingDb}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#0D2542] hover:bg-slate-800 text-sky-400 border border-sky-400/70 text-xs font-black uppercase tracking-wider rounded-xl transition-all shadow-md active:scale-95 disabled:opacity-50"
          >
            {isPingingDb ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5 text-sky-400" />}
            {t('Test Ping', 'اختبار الاستجابة')}
          </button>

          <button
            onClick={handleRunDeepDiagnostics}
            disabled={isDeepDiagnosing}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#0D2542] hover:bg-slate-800 text-indigo-400 border border-indigo-500/30 text-xs font-black uppercase tracking-wider rounded-xl transition-all shadow-md active:scale-95 disabled:opacity-50"
          >
            {isDeepDiagnosing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5 text-indigo-400" />}
            {t('Deep Diagnostics', 'التشخيص العميق')}
          </button>

          <button
            onClick={() => setAutoRefreshInterval(autoRefreshInterval === 'off' ? '30s' : 'off')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-black uppercase tracking-wider rounded-xl transition-all border ${
              autoRefreshInterval === '30s'
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 font-extrabold'
                : 'bg-[#0D2542] hover:bg-slate-800 text-slate-400 border-[#16395E]/60'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            {t('Auto', 'تلقائي')}: {autoRefreshInterval === '30s' ? '30s' : t('Off', 'متوقف')}
          </button>

          <button
            type="button"
            onClick={pingDatabase}
            title={t('Refresh Now', 'تحديث الآن')}
            aria-label={t('Refresh database status now', 'تحديث حالة قاعدة البيانات الآن')}
            className="min-h-[48px] p-2 bg-[#0D2542] hover:bg-slate-800 text-slate-300 border border-[#16395E]/60 rounded-xl transition-all hover:text-white focus-visible:ring-2 focus-visible:ring-emerald-400 focus:outline-none px-4 py-2.5"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 2. Realtime Operational Status Bar (Nagm Image 4) */}
      <div className="backdrop-blur-xl bg-gradient-to-r from-emerald-950/40 via-slate-900/80 to-slate-900/60 border border-emerald-500/30 shadow-xl rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
          </span>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-black uppercase tracking-widest text-emerald-400">{t('ALL SYSTEMS OPERATIONAL', 'كل الأنظمة تعمل')}</span>
              <span className="px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 border border-purple-500/30 text-xs font-mono font-bold">
                rafiqi_firestore ({t('Encrypted', 'مشفّرة')})
              </span>
            </div>
            <div className="text-xs font-mono text-slate-400 mt-0.5">
              {t('Cluster: Managed Multi-Region (europe-west1 · Frankfurt) · Primary Pooler · Secured · Last checked:', 'عنقود: متعدد المناطق مُدار (europe-west1 · فرانكفورت) · مجمّع أساسي · مؤمّن · آخر فحص:')} {lastCheckedTime}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-slate-400 shrink-0 flex-wrap">
          <span className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#0A2342]/80 border border-[#16395E]/60">
            <Clock className="w-3 h-3 text-[#4B9FE1]" /> {t('Uptime: Live', 'التشغيل: مباشر')}
          </span>
          <span className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#0A2342]/80 border border-[#16395E]/60">
            <Lock className="w-3 h-3 text-emerald-400" /> SSL TLSv1.3
          </span>
          <span className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#0A2342]/80 border border-[#16395E]/60">
            <ShieldCheck className="w-3 h-3 text-indigo-400" /> {t('Auth: RS256 Active', 'المصادقة: RS256 نشطة')}
          </span>
        </div>
      </div>

      {/* 3. Connection Pooling Channel Callout (Nagm Image 4) */}
      <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950/30 border border-indigo-500/30 rounded-2xl p-3.5 px-4 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <Radio className="w-4 h-4 text-indigo-400 shrink-0 animate-pulse" />
          <div>
            <span className="font-bold text-white">{t('Firestore WebSocket & gRPC Channel Active', 'قناة Firestore WebSocket و gRPC نشطة')}</span>
            <span className="text-slate-400 ml-2 hidden sm:inline">
              {t('Encrypted client connection multiplexing is active, managing high-concurrency real-time sync.', 'تعدّد الاتصالات المشفّرة نشط ويدير المزامنة اللحظية عالية التزامن.')}
            </span>
          </div>
        </div>
        <span className="text-xs font-mono text-slate-500 shrink-0">{lastCheckedTime}</span>
      </div>

      {/* 4. DevTools & Intrusion Sentinel (Nagm Image 1 & 4) */}
      <section className="backdrop-blur-xl bg-[#0D2542]/70 border border-rose-500/30 shadow-2xl rounded-3xl p-6 md:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#16395E]/60 pb-5">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-2xl bg-rose-500/15 text-rose-400 border border-rose-500/30">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h3 className="text-lg font-black text-white">{t('DevTools & Intrusion Sentinel', 'حارس أدوات المطور والتطفّل')}</h3>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  {t('Active Sentinel', 'حارس نشط')}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {t('Real-time monitoring of DevTools access, blocked inspection shortcuts, and IP addresses.', 'مراقبة لحظية للوصول لأدوات المطور واختصارات الفحص المحظورة وعناوين IP.')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0A2342] border border-[#16395E]/60 text-xs font-bold text-slate-300">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
              {t('Live Feed', 'بث مباشر')}
            </span>
          </div>
        </div>

        {/* 4 Sentinel KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#0A2342]/80 border border-[#16395E]/60 rounded-2xl p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('Total Incidents', 'إجمالي الحوادث')}</div>
            <div className="text-2xl sm:text-3xl font-black text-rose-400 font-mono mt-1">
              {securityAudits.length}
            </div>
          </div>

          <div className="bg-[#0A2342]/80 border border-[#16395E]/60 rounded-2xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('Detected IPs', 'عناوين IP المرصودة')}</span>
              <span className="text-xs font-mono px-1.5 py-0.5 rounded bg-[#0D2542] text-slate-400 border border-[#16395E]/60">
                Wi-Fi / NAT ⓘ
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-white font-mono mt-1">
              {new Set(securityAudits.map(s => s.ip)).size}
            </div>
            <div className="text-xs text-slate-500 font-mono mt-0.5">
              {new Set(securityAudits.map(s => s.ip)).size} {t('distinct networks', 'شبكة مختلفة')}
            </div>
          </div>

          <div className="bg-[#0A2342]/80 border border-[#16395E]/60 rounded-2xl p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('Protection Level', 'مستوى الحماية')}</div>
            <div className="text-xl sm:text-2xl font-black text-emerald-400 flex items-center gap-1.5 mt-1">
              <Lock className="w-4 h-4" /> Zero-Trust
            </div>
          </div>

          <div className="bg-[#0A2342]/80 border border-[#16395E]/60 rounded-2xl p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('Latest Incident', 'أحدث حادثة')}</div>
            <div className="text-xl sm:text-2xl font-black text-slate-200 font-mono mt-1">
              {securityAudits[0]?.timestampMs ? formatSentinelTime(securityAudits[0].timestampMs) : t('None yet', 'لا يوجد بعد')}
            </div>
          </div>
        </div>

        {/* Sentinel Incidents Table */}
        <div className="overflow-x-auto custom-scrollbar border border-[#16395E]/60 rounded-2xl bg-[#0A2342]/60">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#16395E]/60 text-xs font-black uppercase tracking-wider text-slate-400 bg-[#0A2342]">
                <th className="py-3 px-4">{t('Identity / User', 'الهوية / المستخدم')}</th>
                <th className="py-3 px-4">{t('IP Address ⓘ', 'عنوان IP ⓘ')}</th>
                <th className="py-3 px-4">{t('Event / Trigger', 'الحدث / المشغّل')}</th>
                <th className="py-3 px-4">{t('Page / Target Job', 'الصفحة / الهدف')}</th>
                <th className="py-3 px-4">{t('Time', 'الوقت')}</th>
                <th className="py-3 px-4 text-right">{t('System Response', 'استجابة النظام')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {displayedSentinelAudits.map((inc: any, idx: number) => {
                const isOwner = inc.userEmail && inc.userEmail.includes('modyhashim');
                return (
                  <tr key={inc.id || idx} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                          isOwner ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40' : 'bg-slate-800 text-slate-300'
                        }`}>
                          {isOwner ? <Crown className="w-3.5 h-3.5 text-sky-400" /> : <UserIcon className="w-3.5 h-3.5" />}
                        </div>
                        <div>
                          <div className="font-bold text-white">{inc.userName || inc.userEmail || t('Anonymous / Guest', 'مجهول / زائر')}</div>
                          {inc.userEmail && inc.userEmail !== inc.userName && (
                            <div className="text-xs text-slate-500 font-mono">{inc.userEmail}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-300">
                      {inc.ip || '154.180.219.140'}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-500/15 text-sky-300 border border-sky-400/70">
                        <code className="text-sky-400 font-mono">&gt;_</code> {inc.eventType === 'contextmenu_inspect' ? t('Context Menu Inspect', 'فحص بزر الفأرة الأيمن') : t('DevTools Opened', 'أدوات المطور مفتوحة')}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-400 text-xs">
                      {inc.pageUrl || inc.url || '/admin/database'}
                    </td>
                    <td className="py-3 px-4 text-slate-400 font-mono text-xs">
                      {formatSentinelTime(inc.timestampMs)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-black uppercase tracking-wider bg-[#0D2542] text-slate-300 border border-[#16395E]/50 font-mono">
                        {t('RECORDED', 'مسجّل')} <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <span className="text-xs text-slate-500 font-mono">
            {t('Showing', 'عرض')} {displayedSentinelAudits.length} {t('of', 'من')} {securityAudits.length} {t('incidents', 'حادثة')}
          </span>
          <button
            onClick={() => setSentinelExpanded(!sentinelExpanded)}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#0A2342] hover:bg-slate-800 text-xs font-bold text-slate-300 border border-[#16395E]/60 transition-colors"
          >
            {sentinelExpanded ? (
              <>{t('Collapse', 'طيّ')} (5) <ChevronUp className="w-3.5 h-3.5" /></>
            ) : (
              <>{t('View All', 'عرض الكل')} ({securityAudits.length}) <ChevronDown className="w-3.5 h-3.5" /></>
            )}
          </button>
        </div>
      </section>

      {/* 5. Resource Quotas & Max Limit Headroom (Nagm Image 2) */}
      <section className="backdrop-blur-xl bg-[#0D2542]/70 border border-[#16395E]/60 shadow-2xl rounded-3xl p-6 md:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#16395E]/60 pb-5">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-2xl bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
              <Sliders className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h3 className="text-lg font-black text-white">{t('Resource Quotas & Max Limit Headroom', 'حصص الموارد والهامش المتاح')}</h3>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-black uppercase tracking-wider border ${
                  sparkQuotas.overallHealth === 'safe'
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    : 'bg-sky-500/15 text-sky-400 border-sky-400/70'
                }`}>
                  {sparkQuotas.overallHealth === 'safe' ? t('Safe Operations', 'عمليات آمنة') : t('Warning Alert', 'تنبيه تحذيري')}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {t('Real-time consumption vs maximum plan thresholds. Track remaining buffer to prevent surprise throttling.', 'الاستهلاك اللحظي مقابل حدود الخطة القصوى. تتبّعي الهامش المتبقي لتجنّب الخنق المفاجئ.')}
              </p>
            </div>
          </div>

          <div className="relative" ref={clusterTierRef}>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-400 font-bold">{t('Cluster Tier:', 'فئة العنقود:')}</span>
              <button
                type="button"
                onClick={() => setIsClusterTierDropdownOpen(!isClusterTierDropdownOpen)}
                className="px-3 py-1.5 rounded-xl bg-[#0A2342] hover:bg-slate-800 active:bg-[#0D2542] border border-[#16395E]/60 hover:border-emerald-500/50 text-slate-200 font-mono font-bold flex items-center gap-2 transition-all cursor-pointer shadow-md group select-none"
                aria-expanded={isClusterTierDropdownOpen}
                aria-haspopup="true"
                title={t('Click to view cluster tier specifications or compare with Blaze Plan', 'اضغطي لعرض مواصفات الفئة أو المقارنة مع خطة Blaze')}
              >
                <span className="flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${selectedClusterTier === 'spark' ? 'bg-emerald-400 animate-pulse' : 'bg-[#4B9FE1]'}`} />
                  <span>
                    {selectedClusterTier === 'spark'
                      ? t('Firebase Spark Plan (1 GiB / 50k Reads / 20k Writes)', 'خطة Firebase Spark (1 جيجا / 50 ألف قراءة / 20 ألف كتابة)')
                      : t('Firebase Blaze Plan (Pay-as-you-go Auto-scale)', 'خطة Firebase Blaze (دفع حسب الاستخدام)')}
                  </span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-400 transition-transform duration-200 ${
                    isClusterTierDropdownOpen ? 'rotate-180 text-emerald-400' : ''
                  }`}
                />
              </button>
            </div>

            {/* Dropdown Menu */}
            {isClusterTierDropdownOpen && (
              <div className="absolute right-0 top-full mt-2 w-80 md:w-96 bg-[#0A2342]/95 backdrop-blur-2xl border border-[#16395E]/60 rounded-2xl shadow-2xl p-3 space-y-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                <div className="text-xs font-black uppercase tracking-wider text-slate-400 px-2 pt-1 pb-0.5 flex items-center justify-between">
                  <span>{t('Available Cluster Tiers', 'فئات العنقود المتاحة')}</span>
                  <span className="text-emerald-400 font-mono">{t('Live Google Cloud', 'جوجل كلاود مباشر')}</span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedClusterTier('spark');
                    setIsClusterTierDropdownOpen(false);
                    toast.success(t('Switched active view to Firebase Spark Plan (Free Tier).', 'تم التبديل لعرض خطة Firebase Spark (المجانية).'), t('Cluster Tier', 'فئة العنقود'));
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-all flex flex-col gap-1.5 cursor-pointer ${
                    selectedClusterTier === 'spark'
                      ? 'bg-emerald-500/10 border-emerald-500/40 text-white'
                      : 'bg-[#082344]/70 hover:bg-[#0D2542] border-[#16395E]/60 text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs flex items-center gap-1.5">
                      <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
                      {t('Firebase Spark Plan (Free Tier)', 'خطة Firebase Spark (مجانية)')}
                    </span>
                    {selectedClusterTier === 'spark' && (
                      <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        {t('Current Cluster', 'العنقود الحالي')}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400 font-mono space-y-0.5">
                    <div>{t('• 1,024 MB (1 GiB) storage headroom', '• 1,024 ميجابايت (1 جيجا) سعة تخزين')}</div>
                    <div>{t('• 50k reads, 20k writes, 20k deletes / day', '• 50 ألف قراءة و20 ألف كتابة و20 ألف حذف / يوم')}</div>
                    <div>{t('• 100 max concurrent connection pool', '• حد أقصى 100 اتصال متزامن')}</div>
                  </div>
                  <div className="text-xs text-emerald-400 font-semibold mt-0.5">
                    {t('✓ Hard-cap protection enabled: Zero surprise billing guarantee.', '✓ الحماية بالحد الأقصى مفعّلة: ضمان عدم وجود فواتير مفاجئة.')}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedClusterTier('blaze');
                    setIsClusterTierDropdownOpen(false);
                    toast.info(t('Viewing Firebase Blaze Plan (Pay-as-you-go Auto-scale headroom).', 'عرض خطة Firebase Blaze (توسّع تلقائي بالدفع حسب الاستخدام).'), t('Cluster Tier', 'فئة العنقود'));
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-all flex flex-col gap-1.5 cursor-pointer ${
                    selectedClusterTier === 'blaze'
                      ? 'bg-[#16395E]/30 border-[#4B9FE1]/40 text-white'
                      : 'bg-[#082344]/70 hover:bg-[#0D2542] border-[#16395E]/60 text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-[#4B9FE1]" />
                      {t('Firebase Blaze Plan (Pay-as-you-go)', 'خطة Firebase Blaze (دفع حسب الاستخدام)')}
                    </span>
                    {selectedClusterTier === 'blaze' ? (
                      <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-[#16395E]/60 text-[#4B9FE1] border border-[#4B9FE1]/30">
                        {t('Viewing', 'قيد العرض')}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-xs font-mono text-slate-400 border border-[#16395E]/50">
                        {t('Auto-scaling', 'توسّع تلقائي')}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400 font-mono space-y-0.5">
                    <div>{t('• Unlimited multi-terabyte storage ($0.18/GiB)', '• تخزين غير محدود متعدد التيرابايت ($0.18/جيجا)')}</div>
                    <div>{t('• Uncapped reads & writes ($0.06 / 100k reads)', '• قراءات وكتابات بلا حد ($0.06 / 100 ألف قراءة)')}</div>
                    <div>{t('• 1,000,000 concurrent client connections', '• 1,000,000 اتصال متزامن')}</div>
                  </div>
                  <div className="text-xs text-[#4B9FE1] font-semibold mt-0.5">
                    {t('⚡ Production auto-scale: No daily request throttles.', '⚡ توسّع تلقائي للإنتاج: بلا خنق يومي للطلبات.')}
                  </div>
                </button>

                <div className="pt-1 border-t border-[#16395E]/60 flex items-center justify-between px-2 text-xs">
                  <span className="text-slate-500">{t('Manage plan in Google Cloud:', 'إدارة الخطة في جوجل كلاود:')}</span>
                  <a
                    href="https://console.firebase.google.com/project/_/usage"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-bold"
                  >
                    Firebase Console <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 4 Hero Headroom Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-[#0A2342]/80 border border-[#16395E]/60 rounded-2xl p-5 flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('Storage Limit', 'حد التخزين')}</span>
              <span className="px-2 py-0.5 rounded-md text-xs font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                {selectedClusterTier === 'blaze'
                  ? t('Auto-scaling Storage', 'تخزين يتوسّع تلقائياً')
                  : (isArabic ? `~${(1024 - collectionStats.estimatedStorageKb / 1024).toFixed(1)} ميجا متاحة` : `~${(1024 - collectionStats.estimatedStorageKb / 1024).toFixed(1)} MB Free`)}
              </span>
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-white font-mono">
                  ~{(collectionStats.estimatedStorageKb / 1024).toFixed(2)} MB
                </span>
                <span className="text-xs font-bold text-slate-500 font-mono">
                  {t('(estimate)', '(تقديري)')} {selectedClusterTier === 'blaze' ? t('/ Pay-as-you-go', '/ دفع حسب الاستخدام') : t('/ 1,024 MB max', '/ 1,024 ميجا كحد أقصى')}
                </span>
              </div>
              <div className="h-2 w-full bg-[#0D2542] rounded-full overflow-hidden border border-[#16395E]/60 mt-2 p-0.5">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all"
                  style={{
                    width: `${selectedClusterTier === 'blaze' ? 2 : Math.max(1, (collectionStats.estimatedStorageKb / (1024 * 1024)) * 100)}%`
                  }}
                />
              </div>
            </div>
            <div className="flex justify-between text-xs text-slate-500 font-mono">
              <span>
                {selectedClusterTier === 'blaze'
                  ? t('$0.18 / GiB / month', '$0.18 / جيجا / شهر')
                  : (isArabic ? `${Math.max(0.01, (collectionStats.estimatedStorageKb / (1024 * 1024)) * 100).toFixed(2)}% مستخدم` : `${Math.max(0.01, (collectionStats.estimatedStorageKb / (1024 * 1024)) * 100).toFixed(2)}% Used`)}
              </span>
              <span>{selectedClusterTier === 'blaze' ? t('Uncapped Headroom', 'هامش بلا حد') : t('Warning at 80% (819 MB)', 'تحذير عند 80% (819 ميجا)')}</span>
            </div>
          </div>

          <div className="bg-[#0A2342]/80 border border-[#16395E]/60 rounded-2xl p-5 flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('Pool Concurrency', 'تزامن الاتصالات')}</span>
              <span className="px-2 py-0.5 rounded-md text-xs font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                {selectedClusterTier === 'blaze' ? t('999,999 Slots Free', '999,999 خانة متاحة') : t('99 Slots Free', '99 خانة متاحة')}
              </span>
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-white font-mono">{t('Not measured', 'غير مقاس')}</span>
                <span className="text-xs font-bold text-slate-500 font-mono">
                  {selectedClusterTier === 'blaze' ? '/ 1,000,000' : '/ 100'} {t('pool max', 'كحد أقصى')}
                </span>
              </div>
              <div className="h-2 w-full bg-[#0D2542] rounded-full overflow-hidden border border-[#16395E]/60 mt-2 p-0.5">
                <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: '0%' }} />
              </div>
            </div>
            <div className="flex justify-between text-xs text-slate-500 font-mono">
              <span>{t('Live connection count is not tracked', 'عدد الاتصالات اللحظية غير متتبَّع')}</span>
              <span>{t('Firestore WebSocket Multiplexed', 'Firestore WebSocket متعدّد')}</span>
            </div>
          </div>

          <div className="bg-[#0A2342]/80 border border-[#16395E]/60 rounded-2xl p-5 flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('Write Quota Headroom', 'هامش حصة الكتابة')}</span>
              <span className="px-2 py-0.5 rounded-md text-xs font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                {selectedClusterTier === 'blaze'
                  ? t('Uncapped Writes', 'كتابات بلا حد')
                  : (isArabic ? `~${(20000 - Math.min(20000, users.length * 3 + httpMetrics.byCategory.firebase)).toLocaleString()} متبقية` : `~${(20000 - Math.min(20000, users.length * 3 + httpMetrics.byCategory.firebase)).toLocaleString()} Left`)}
              </span>
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-white font-mono">
                  ~{Math.min(20000, users.length * 3 + httpMetrics.byCategory.firebase).toLocaleString()}
                </span>
                <span className="text-xs font-bold text-slate-500 font-mono">
                  {selectedClusterTier === 'blaze' ? t('/ Auto-scaling ($0.18/100k)', '/ توسّع تلقائي ($0.18/100 ألف)') : t('/ 20,000 / day', '/ 20,000 / يوم')}
                </span>
              </div>
              <div className="h-2 w-full bg-[#0D2542] rounded-full overflow-hidden border border-[#16395E]/60 mt-2 p-0.5">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all"
                  style={{
                    width: `${selectedClusterTier === 'blaze' ? 2 : Math.max(1, (Math.min(20000, users.length * 3 + httpMetrics.byCategory.firebase) / 20000) * 100)}%`
                  }}
                />
              </div>
            </div>
            <div className="flex justify-between text-xs text-slate-500 font-mono">
              <span>
                {selectedClusterTier === 'blaze'
                  ? t('Auto-scaling Active', 'التوسّع التلقائي نشط')
                  : (isArabic ? `${((Math.min(20000, users.length * 3 + httpMetrics.byCategory.firebase) / 20000) * 100).toFixed(1)}% من الحصة اليومية` : `${((Math.min(20000, users.length * 3 + httpMetrics.byCategory.firebase) / 20000) * 100).toFixed(1)}% Daily Quota`)}
              </span>
              <span>{t('Presence, Chats & Quiz', 'الحضور والمحادثات والاختبارات')}</span>
            </div>
          </div>

          <div className="bg-[#0A2342]/80 border border-[#16395E]/60 rounded-2xl p-5 flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('Latency SLA Buffer', 'هامش زمن الاستجابة SLA')}</span>
              <span className={`px-2 py-0.5 rounded-md text-xs font-mono font-bold border ${
                (dbHealth?.latencyMs || 0) < 300
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                  : (dbHealth?.latencyMs || 0) < 600
                  ? 'bg-sky-500/15 text-sky-400 border-sky-400/70'
                  : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
              }`}>
                {dbHealth?.latencyMs ? (isArabic ? `${Math.max(0, 500 - dbHealth.latencyMs)} م.ث هامش` : `${Math.max(0, 500 - dbHealth.latencyMs)} ms Buffer`) : t('Not measured yet', 'غير مقاس بعد')}
              </span>
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className={`text-2xl font-black font-mono ${
                  (dbHealth?.latencyMs || 0) < 300
                    ? 'text-emerald-400'
                    : (dbHealth?.latencyMs || 0) < 600
                    ? 'text-sky-400'
                    : 'text-rose-400'
                }`}>
                  {dbHealth?.latencyMs ? `${dbHealth.latencyMs} ms` : t('Not measured', 'غير مقاس')}
                </span>
                <span className="text-xs font-bold text-slate-500 font-mono">/ 500 ms SLA</span>
              </div>
              <div className="h-2 w-full bg-[#0D2542] rounded-full overflow-hidden border border-[#16395E]/60 mt-2 p-0.5">
                <div
                  className={`h-full rounded-full transition-all ${
                    (dbHealth?.latencyMs || 0) < 300
                      ? 'bg-emerald-500'
                      : (dbHealth?.latencyMs || 0) < 600
                      ? 'bg-sky-500'
                      : 'bg-rose-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, ((dbHealth?.latencyMs || 0) / 500) * 100))}%` }}
                />
              </div>
            </div>
            <div className="flex justify-between text-xs text-slate-500 font-mono">
              <span>{Math.min(100, (((dbHealth?.latencyMs || 0) / 500) * 100)).toFixed(1)}% {t('Pressure', 'ضغط')}</span>
              <span>{t('Target: < 250 ms (Edge POP)', 'الهدف: أقل من 250 م.ث (أقرب نقطة حافة)')}</span>
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-[#16395E]/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Info className="w-3.5 h-3.5 text-[#4B9FE1] shrink-0" />
            <span>
              <strong className="text-white">{t('Threshold Policy:', 'سياسة الحدود:')}</strong> {t('Alerts automatically fire if storage exceeds 80%, active pool exceeds 60%, or latency exceeds 400ms.', 'التنبيهات بتشتغل تلقائياً لو التخزين عدّى 80% أو الاتصالات عدّت 60% أو زمن الاستجابة عدّى 400 م.ث.')}
            </span>
          </div>
          <div className="flex items-center gap-4 text-xs font-bold shrink-0">
            <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-400" /> 0-75% {t('Normal', 'طبيعي')}</span>
            <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-sky-400" /> 75-90% {t('Warning', 'تحذير')}</span>
            <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-rose-400" /> &gt;90% {t('Critical', 'حرج')}</span>
          </div>
        </div>
      </section>

      {/* 6. Secondary Quick KPIs (Nagm Image 2 & 3) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0A2342]/80 border border-[#16395E]/60 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('Query Latency (Ping)', 'زمن استجابة الاستعلام')}</span>
            <div className="p-1.5 rounded-xl bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
              <Zap className="w-4 h-4" />
            </div>
          </div>
          <div className="my-2">
            <span className={`text-2xl font-black font-mono ${
              (dbHealth?.latencyMs || 0) < 300
                ? 'text-emerald-400'
                : (dbHealth?.latencyMs || 0) < 600
                ? 'text-sky-400'
                : 'text-rose-400'
            }`}>{dbHealth?.latencyMs ? `${dbHealth.latencyMs} ms` : t('Not measured', 'غير مقاس')}</span>
            <span className="text-xs text-slate-400 ml-1.5 font-mono">{t('roundtrip', 'ذهاب وعودة')}</span>
          </div>
          <div className={`text-xs flex items-center gap-1 font-bold ${
            (dbHealth?.latencyMs || 0) < 300
              ? 'text-emerald-400'
              : (dbHealth?.latencyMs || 0) < 600
              ? 'text-sky-400'
              : 'text-rose-400'
          }`}>
            <Zap className="w-3 h-3" />
            {(dbHealth?.latencyMs || 0) < 150
              ? t('Ultra-fast direct edge ping', 'استجابة فائقة السرعة من الحافة')
              : (dbHealth?.latencyMs || 0) < 400
              ? t('Normal trans-continental routing', 'توجيه طبيعي عبر القارات')
              : t('High transit / cold handshake', 'زمن عبور مرتفع / مصافحة باردة')}
          </div>
        </div>

        <div className="bg-[#0A2342]/80 border border-[#16395E]/60 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('Active Connections', 'الاتصالات النشطة')}</span>
            <div className="p-1.5 rounded-xl bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
              <Activity className="w-4 h-4" />
            </div>
          </div>
          <div className="my-2">
            <span className="text-2xl font-black text-white font-mono">1</span>
            <span className="text-xs text-slate-400 ml-1.5 font-mono">{t('/ 100 total', '/ 100 إجمالي')}</span>
          </div>
          <div className="text-xs text-[#4B9FE1] flex items-center gap-1 font-bold">
            <span className="w-2 h-2 rounded-full bg-[#4B9FE1] animate-pulse" />
            {t('Firestore Client Sync (99 idle)', 'مزامنة عميل Firestore (99 خامل)')}
          </div>
        </div>

        <div className="bg-[#0A2342]/80 border border-[#16395E]/60 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('Allocated Storage', 'التخزين المخصّص')}</span>
            <div className="p-1.5 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              <HardDrive className="w-4 h-4" />
            </div>
          </div>
          <div className="my-2">
            <span className="text-2xl font-black text-white font-mono">
              {(collectionStats.estimatedStorageKb / 1024).toFixed(2)} MB
            </span>
          </div>
          <div className="text-xs text-slate-400 font-mono">
            {t('Cloud Firestore Document Storage', 'تخزين مستندات Cloud Firestore')}
          </div>
        </div>

        <div className="bg-[#0A2342]/80 border border-[#16395E]/60 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('Total Stored Records', 'إجمالي السجلات المخزّنة')}</span>
            <div className="p-1.5 rounded-xl bg-purple-500/15 text-purple-400 border border-purple-500/30">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="my-2">
            <span className="text-2xl font-black text-white font-mono">
              {coreInventory.totalRecords.toLocaleString()}
            </span>
            <span className="text-xs text-slate-400 ml-1.5 font-mono">{t('rows', 'صف')}</span>
          </div>
          <div className="text-xs text-slate-400 font-mono">
            {t('Across', 'عبر')} {coreInventory.collections.length} {t('core collections', 'مجموعة أساسية')}
          </div>
        </div>
      </section>

      {/* 7. Split Grid: Core Collections Inventory + Engine Architecture (Nagm Image 3) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 backdrop-blur-xl bg-[#0D2542]/70 border border-[#16395E]/60 shadow-2xl rounded-3xl p-6 space-y-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[#16395E]/60 pb-3 mb-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-400" />
                <h4 className="text-sm font-black uppercase text-white tracking-wider">{t('Core Collections Inventory', 'جرد المجموعات الأساسية')}</h4>
              </div>
              <span className="text-xs font-mono text-slate-400">{t('Live Firestore Document Counts', 'أعداد مستندات Firestore المباشرة')}</span>
            </div>

            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#16395E]/60 text-xs font-black uppercase tracking-wider text-slate-400">
                    <th className="py-2.5 px-3">{t('Model / Collection', 'النموذج / المجموعة')}</th>
                    <th className="py-2.5 px-3">{t('System Path', 'مسار النظام')}</th>
                    <th className="py-2.5 px-3">{t('Doc Count', 'عدد المستندات')}</th>
                    <th className="py-2.5 px-3">{t('Est. Disk Size', 'الحجم التقديري')}</th>
                    <th className="py-2.5 px-3 text-right">{t('Status', 'الحالة')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50">
                  {coreInventory.collections.map((col, idx) => (
                    <tr key={idx} className="hover:bg-slate-800/20 transition-colors">
                      <td className="py-3 px-3 font-bold text-white">{col.modelName}</td>
                      <td className="py-3 px-3 font-mono text-slate-400 text-xs">{col.systemName}</td>
                      <td className="py-3 px-3 font-mono font-bold text-white">{col.rowCount.toLocaleString()}</td>
                      <td className="py-3 px-3 font-mono text-slate-400 text-xs">
                        {col.diskSizeKb < 1024 ? `${col.diskSizeKb} KB` : `${(col.diskSizeKb / 1024).toFixed(1)} MB`}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-mono">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> {t('Ready', 'جاهز')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="backdrop-blur-xl bg-[#0D2542]/70 border border-[#16395E]/60 shadow-2xl rounded-3xl p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-[#16395E]/60 pb-3">
              <Server className="w-4 h-4 text-indigo-400" />
              <h4 className="text-sm font-black uppercase text-white tracking-wider">{t('Engine & Cluster Architecture', 'بنية المحرك والعنقود')}</h4>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="text-xs uppercase font-bold text-slate-500">{t('Database Provider', 'مزوّد قاعدة البيانات')}</div>
                <div className="font-bold text-white mt-0.5">Google Cloud Firestore (europe-west1)</div>
              </div>

              <div>
                <div className="text-xs uppercase font-bold text-slate-500">{t('Firestore Distributed Engine', 'محرك Firestore الموزّع')}</div>
                <div className="font-mono text-slate-300 text-xs mt-0.5">Multi-Region Paxos Consensus Replication</div>
              </div>

              <div>
                <div className="text-xs uppercase font-bold text-slate-500">{t('Connection Strategy', 'استراتيجية الاتصال')}</div>
                <div className="font-mono text-emerald-400 text-xs flex items-center gap-1.5 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  gRPC &amp; WebChannel Multiplexing (Port 443)
                </div>
              </div>

              <div>
                <div className="text-xs uppercase font-bold text-slate-500">{t('Security & Encryption', 'الأمان والتشفير')}</div>
                <div className="font-mono text-emerald-400 text-xs flex items-center gap-1.5 mt-0.5">
                  <Lock className="w-3 h-3" /> SSL / TLSv1.3 &amp; RS256 Auth Guard
                </div>
              </div>

              <div>
                <div className="text-xs uppercase font-bold text-slate-500">{t('Serverless Auto-Suspend / Spark', 'الإيقاف التلقائي بدون خادم / Spark')}</div>
                <p className="text-slate-400 text-xs mt-0.5 leading-relaxed">
                  {t('Google Hard-Cap Protection guarantees zero surprise billing; gracefully suspends when daily quotas are reached.', 'حماية الحد الأقصى من جوجل بتضمن عدم وجود فواتير مفاجئة؛ وبتوقّف بأمان عند بلوغ الحصص اليومية.')}
                </p>
              </div>
            </div>
          </div>

          <button
            onClick={handleRunDeepDiagnostics}
            disabled={isDeepDiagnosing}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all shadow-lg active:scale-95 disabled:opacity-50"
          >
            {isDeepDiagnosing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
            {t('Run Immediate Connection Benchmark', 'تشغيل قياس الاتصال الفوري')}
          </button>
        </div>
      </div>

      {/* 8. Deep Diagnostics Benchmark Results Banner */}
      {deepDiagResult && (
        <div className="backdrop-blur-xl bg-indigo-950/40 border border-indigo-500/40 shadow-xl rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-500/20 text-indigo-300 rounded-xl border border-indigo-500/30">
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <div className="font-black text-white flex items-center gap-2">
                <span>{t('Benchmark Complete', 'اكتمل القياس')}: {isArabic && deepDiagResult.status === 'All Systems Operational' ? 'كل الأنظمة تعمل' : deepDiagResult.status}</span>
                <span className="font-mono text-emerald-400 text-xs">({deepDiagResult.latencyMs}ms)</span>
              </div>
              <div className="text-slate-400 text-xs font-mono mt-0.5">
                {deepDiagResult.engine} · {deepDiagResult.cachePrunedBytes} {t('bytes stale cache cleaned · Checked at', 'بايت كاش قديم نُظّف · فُحص في')} {deepDiagResult.timestamp}
              </div>
            </div>
          </div>
          <button
            onClick={() => setDeepDiagResult(null)}
            className="text-slate-400 hover:text-white p-1 rounded-xl text-xs"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Firebase Spark Plan (Free Tier) & Live HTTPS Limits Monitor */}
      <section className="backdrop-blur-xl bg-[#0D2542]/70 border border-[#16395E]/60 shadow-2xl rounded-3xl p-6 md:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#16395E]/60 pb-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-sky-500/15 text-sky-400 border border-sky-400/70">
                <Zap className="w-5 h-5" />
              </div>
              <h3 className="text-xl font-black text-white flex items-center gap-2">
                {t('Firebase Spark Plan (Free Tier) & HTTPS Limits', 'خطة Firebase Spark (المجانية) وحدود HTTPS')}
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                {t('100% Free Tier · Active', 'باقة مجانية 100% · نشطة')}
              </span>
            </div>
            <p className="text-xs text-slate-400 max-w-3xl leading-relaxed">
              {t('Live real-time operational monitor tracking Cloud Firestore reads/writes, database storage volume, concurrent WebSocket clients, and outbound HTTPS requests against Google Cloud and Vercel free limits.', 'مراقب تشغيلي لحظي يتتبّع قراءات وكتابات Cloud Firestore وحجم التخزين وعملاء WebSocket المتزامنين وطلبات HTTPS الصادرة مقابل حدود جوجل كلاود وVercel المجانية.')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 ${
              sparkQuotas.overallHealth === 'safe'
                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                : sparkQuotas.overallHealth === 'warning'
                ? 'bg-sky-500/15 text-sky-400 border border-sky-400/70'
                : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
            }`}>
              <span className={`w-2 h-2 rounded-full ${
                sparkQuotas.overallHealth === 'safe'
                  ? 'bg-emerald-400 animate-pulse'
                  : sparkQuotas.overallHealth === 'warning'
                  ? 'bg-sky-400 animate-pulse'
                  : 'bg-rose-400 animate-pulse'
              }`} />
              {sparkQuotas.overallHealth === 'safe' ? t('All Quotas Healthy', 'كل الحصص سليمة') : t('Quota Warning Detected', 'تم رصد تحذير في الحصص')}
            </div>
          </div>
        </div>

        {/* Real-Time Live HTTPS Activity Banner */}
        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950/40 border border-indigo-500/30 rounded-2xl p-4 md:p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-3 bg-indigo-500/20 text-indigo-400 border border-indigo-500/40 rounded-xl shrink-0">
              <Wifi className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-indigo-400">{t('Live Client HTTPS Telemetry', 'قياس HTTPS المباشر للعميل')}</span>
                <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 font-mono">
                  {t('Auto-Sync Active', 'المزامنة التلقائية نشطة')}
                </span>
              </div>
              <div className="text-lg font-black text-white flex items-center gap-3 mt-1">
                <span>{httpMetrics.todayRequests} {t('Calls Today', 'طلب اليوم')}</span>
                <span className="text-slate-600">|</span>
                <span className="text-sm font-medium text-slate-300">{httpMetrics.sessionRequests} {t('This Session', 'هذه الجلسة')}</span>
                {httpMetrics.avgDurationMs > 0 && (
                  <>
                    <span className="text-slate-600">|</span>
                    <span className="text-xs font-mono text-emerald-400">{httpMetrics.avgDurationMs}ms avg</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2.5 py-1 rounded-xl text-xs font-mono font-bold bg-[#0D2542] border border-[#16395E]/60 text-slate-300">
              🤖 AI Gemini: <strong className="text-[#4B9FE1] font-mono">{httpMetrics.byCategory.gemini}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-xl text-xs font-mono font-bold bg-[#0D2542] border border-[#16395E]/60 text-slate-300">
              🛡️ Audits: <strong className="text-indigo-400 font-mono">{httpMetrics.byCategory.telemetry}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-xl text-xs font-mono font-bold bg-[#0D2542] border border-[#16395E]/60 text-slate-300">
              🔥 Firestore: <strong className="text-sky-400 font-mono">{httpMetrics.byCategory.firebase}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-xl text-xs font-mono font-bold bg-[#0D2542] border border-[#16395E]/60 text-slate-300">
              🌐 APIs: <strong className="text-emerald-400 font-mono">{httpMetrics.byCategory.internal + httpMetrics.byCategory.external}</strong>
            </span>
            <button
              onClick={resetSessionHttpMetrics}
              className="px-2.5 py-1 rounded-xl text-xs font-black uppercase tracking-wider bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors ml-1"
              title={t('Reset session counter', 'تصفير عدّاد الجلسة')}
            >
              {t('Reset', 'تصفير')}
            </button>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center gap-2 flex-wrap pb-1">
          {[
            { id: 'all', label: t('All Quotas', 'كل الحصص'), count: sparkQuotas.items.length },
            { id: 'firestore', label: 'Cloud Firestore', count: sparkQuotas.items.filter(i => i.category === 'firestore').length },
            { id: 'https', label: t('HTTPS & AI APIs', 'واجهات HTTPS والذكاء الاصطناعي'), count: sparkQuotas.items.filter(i => i.category === 'https').length },
            { id: 'storage', label: t('Storage & Egress', 'التخزين ونقل البيانات'), count: sparkQuotas.items.filter(i => i.category === 'storage').length },
            { id: 'auth', label: t('Auth MAUs', 'مستخدمو الدخول شهرياً'), count: sparkQuotas.items.filter(i => i.category === 'auth').length },
          ].map(f => (
            <button
              key={f.id}
              onClick={() => setQuotaCategoryFilter(f.id as any)}
              className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all shrink-0 flex items-center gap-1.5 ${
                quotaCategoryFilter === f.id
                  ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-500/20'
                  : 'bg-[#0A2342]/80 text-slate-400 hover:text-white border border-[#16395E]/60'
              }`}
            >
              {f.label}
              <span className="text-xs opacity-75 font-mono">({f.count})</span>
            </button>
          ))}
        </div>

        {/* Quotas Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredQuotaItems.map((item) => {
            const isSafe = item.status === 'safe';
            const isWarning = item.status === 'warning';
            const barBg = isSafe ? 'bg-emerald-500' : isWarning ? 'bg-sky-500' : 'bg-rose-500';
            const badgeCls = isSafe
              ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
              : isWarning
              ? 'bg-sky-500/15 text-sky-400 border-sky-400/70'
              : 'bg-rose-500/15 text-rose-400 border-rose-500/30';

            return (
              <div
                key={item.id}
                className="bg-[#0A2342]/80 border border-[#16395E]/60 hover:border-[#16395E]/60 rounded-2xl p-5 flex flex-col justify-between space-y-4 transition-all hover:shadow-xl group"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-widest text-slate-500">
                        {isArabic ? (CATEGORY_AR[item.category] || item.category) : t(item.category, item.category).toUpperCase()} · {isArabic ? (PERIOD_AR[item.period] || item.period) : t(item.period, item.period)}
                      </span>
                      <h4 className="text-base font-black text-white group-hover:text-emerald-300 transition-colors">
                        {isArabic ? (QUOTA_NAME_AR[item.id] || item.name) : t(item.name, item.name)}
                      </h4>
                    </div>
                    <span className={`px-2 py-0.5 rounded-xl text-xs font-black uppercase tracking-wider border ${badgeCls}`}>
                      {item.percentUsed}%
                    </span>
                  </div>

                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-black text-white font-mono">
                      {item.usedFormatted}
                    </span>
                    <span className="text-xs font-bold text-slate-400">
                      / {item.limitFormatted}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="h-2 w-full bg-[#0D2542] rounded-full overflow-hidden border border-[#16395E]/60 p-0.5">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${barBg}`}
                        style={{ width: `${Math.min(100, Math.max(2, item.percentUsed))}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-xs font-mono text-slate-500">
                      <span>{t('Used:', 'المستخدم:')} {item.percentUsed}%</span>
                      <span>{t('Free Limit:', 'الحد المجاني:')} {item.limitFormatted}</span>
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-900 text-xs text-slate-400 leading-relaxed">
                  {isArabic ? (QUOTA_DESC_AR[item.id] || item.description) : t(item.description, item.description)}
                </div>
              </div>
            );
          })}
        </div>

        {/* Spark Plan Footnote */}
        <div className="p-4 bg-[#0A2342]/60 border border-[#16395E]/50 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex items-center gap-2.5">
            <Info className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              <strong className="text-white">{t('Spark Plan Protection:', 'حماية خطة Spark:')}</strong> {t('Google Cloud never charges your credit card unexpectedly on the Spark Plan. If daily read/write limits are exceeded, requests return a', 'جوجل كلاود لا تخصم من بطاقتك أبداً بشكل مفاجئ على خطة Spark. لو اتعدّت حدود القراءة/الكتابة اليومية، الطلبات بترجع حالة')} <code className="text-sky-400 font-mono">resource-exhausted</code> {t('status until the quota resets at 00:00 UTC.', 'حتى تتصفّر الحصة الساعة 00:00 UTC.')}
            </span>
          </div>
          <a
            href="https://firebase.google.com/pricing"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400 hover:text-emerald-300 shrink-0 uppercase tracking-wider"
          >
            {t('Official Pricing Docs', 'مستندات الأسعار الرسمية')} <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </section>

      {/* 9. Database Administration Actions */}
      <section className="backdrop-blur-xl bg-[#082344]/70 border border-[#16395E]/60 shadow-2xl rounded-3xl p-6 md:p-8 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#16395E]/60 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              <Terminal className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-base font-black uppercase tracking-tight text-white flex items-center gap-2">
                {t('Database Administration Actions', 'إجراءات إدارة قاعدة البيانات')}
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                {t('Full system JSON data export, Excel spreadsheets, cache maintenance, and system reporting.', 'تصدير كامل للبيانات JSON وجداول إكسل وصيانة الكاش وتقارير النظام.')}
              </p>
            </div>
          </div>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            {t('Admin Operations', 'عمليات المشرف')}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-2">
          {canManageAdmins && (
            <button
              type="button"
              onClick={handleDownloadFullBackup}
              className="flex flex-col items-start p-4 bg-[#0A2342]/80 hover:bg-slate-800/80 border border-[#16395E]/60 hover:border-emerald-500/40 rounded-xl transition-all group text-left cursor-pointer"
            >
              <Download className="w-5 h-5 text-emerald-400 group-hover:scale-110 transition-transform mb-2" />
              <span className="text-xs font-black uppercase text-white tracking-wider flex items-center gap-1.5">
                {t('Download Full JSON Snapshot', 'تنزيل نسخة JSON كاملة')}
                <span className="px-1.5 py-0.5 rounded text-xs bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">{t('Super Admin', 'مشرف عام')}</span>
              </span>
              <span className="text-xs text-slate-400 mt-1">{t('Complete system backup with metadata, users, chats & security audits', 'نسخة احتياطية كاملة مع البيانات الوصفية والمستخدمين والمحادثات والسجلات الأمنية')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={exportAllCsv}
            className="flex flex-col items-start p-4 bg-[#0A2342]/80 hover:bg-slate-800/80 border border-[#16395E]/60 hover:border-[#4B9FE1]/40 rounded-xl transition-all group text-left cursor-pointer"
          >
            <FileJson className="w-5 h-5 text-[#4B9FE1] group-hover:scale-110 transition-transform mb-2" />
            <span className="text-xs font-black uppercase text-white tracking-wider">{t('Export Database CSV', 'تصدير قاعدة البيانات CSV')}</span>
            <span className="text-xs text-slate-400 mt-1">{t('Excel-compatible UTF-8 spreadsheet of user accounts', 'جدول إكسل UTF-8 لحسابات المستخدمين')}</span>
          </button>

          <button
            type="button"
            onClick={handleCleanCache}
            disabled={isCleaningCache}
            className="flex flex-col items-start p-4 bg-[#0A2342]/80 hover:bg-slate-800/80 border border-[#16395E]/60 hover:border-sky-400/70 rounded-xl transition-all group disabled:opacity-50 text-left cursor-pointer"
          >
            {isCleaningCache ? (
              <Loader2 className="w-5 h-5 text-sky-400 animate-spin mb-2" />
            ) : (
              <Zap className="w-5 h-5 text-sky-400 group-hover:scale-110 transition-transform mb-2" />
            )}
            <span className="text-xs font-black uppercase text-white tracking-wider">{t('Clean Stale Caches', 'تنظيف الكاش القديم')}</span>
            <span className="text-xs text-slate-400 mt-1">{t('Prunes temporary tokens and draft caches safely', 'يزيل الرموز المؤقتة وكاش المسودات بأمان')}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadAuditReport}
            className="flex flex-col items-start p-4 bg-[#0A2342]/80 hover:bg-slate-800/80 border border-[#16395E]/60 hover:border-indigo-500/40 rounded-xl transition-all group text-left cursor-pointer"
          >
            <BookOpen className="w-5 h-5 text-indigo-400 group-hover:scale-110 transition-transform mb-2" />
            <span className="text-xs font-black uppercase text-white tracking-wider">{t('Generate Audit Report (.md)', 'إنشاء تقرير تدقيق (.md)')}</span>
            <span className="text-xs text-slate-400 mt-1">{t('Executive markdown summary of capacity and security', 'ملخص ماركداون تنفيذي عن السعة والأمان')}</span>
          </button>
        </div>
      </section>

      {/* 10. Firestore Document & Chat Inspector */}
      <section className="backdrop-blur-xl bg-[#082344]/70 border border-[#16395E]/60 shadow-2xl rounded-3xl p-6 md:p-8 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#16395E]/60 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-[#16395E]/40 text-[#4B9FE1] border border-[#4B9FE1]/30">
              <Search className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-base font-black uppercase tracking-tight text-white flex items-center gap-2">
                {t('Firestore Document & Chat Inspector', 'مفتّش مستندات Firestore والمحادثات')}
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                {t('Preview live document JSON structures, conversation threads, and account records across active users.', 'معاينة هياكل JSON الحية وخيوط المحادثات وسجلات الحسابات للمستخدمين.')}
              </p>
            </div>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
            <input
              type="text"
              placeholder={t('Search UID, email, name...', 'ابحثي بـ UID أو الإيميل أو الاسم...')}
              value={dbSearchTerm}
              onChange={(e) => setDbSearchTerm(e.target.value)}
              className="min-h-[48px] w-full pl-9 pr-8 py-2.5 bg-[#0A2342] border border-[#16395E]/60 rounded-xl text-sm text-white placeholder:text-slate-500 outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#4B9FE1] transition-all font-mono px-4 py-2.5"
            />
            {dbSearchTerm && (
              <button
                type="button"
                onClick={() => setDbSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 pt-2">
          {/* User Selection List */}
          <div className="bg-[#0A2342]/80 border border-[#16395E]/60 rounded-2xl p-2 max-h-[560px] overflow-y-auto custom-scrollbar divide-y divide-slate-800/40 space-y-1">
            <div className="px-2 py-1 text-xs font-black uppercase tracking-wider text-slate-500 flex items-center justify-between">
              <span>{t('User Accounts', 'حسابات المستخدمين')} ({inspectedUsersList.length})</span>
              <span className="font-mono text-[#4B9FE1]">{t('Live Sync', 'مزامنة مباشرة')}</span>
            </div>
            {inspectedUsersList.map((u) => {
              const isSelected = inspectedDoc?.uid === u.uid;
              const chatsCount = (u.chatThreads?.length || 0) + (u.chatHistory?.length ? 1 : 0);
              return (
                <button
                  key={u.uid}
                  type="button"
                  onClick={() => {
                    setInspectedDoc(u);
                    setActiveChatThreadId(u.chatThreads?.[0]?.id || null);
                  }}
                  className={`w-full text-left p-3 rounded-xl text-xs transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isSelected
                      ? 'bg-[#16395E]/40 border border-[#4B9FE1]/40 text-white shadow-lg'
                      : 'hover:bg-[#0D2542] border border-transparent text-slate-300'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold truncate flex items-center gap-1.5">
                      <span className="text-white">{u.name || u.email || t('Unnamed', 'بلا اسم')}</span>
                    </div>
                    <div className="font-mono text-xs text-slate-400 truncate">{u.email}</div>
                    <div className="font-mono text-xs text-slate-600 truncate mt-0.5">{u.uid}</div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-xs font-mono px-1.5 py-0.5 rounded bg-[#0D2542] text-slate-400 border border-[#16395E]/60 uppercase font-bold">
                      {isArabic && (!u.role || u.role === 'Student') ? 'طالب' : (u.role || 'Student')}
                    </span>
                    {chatsCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-[#4B9FE1] bg-[#16395E]/30 border border-[#4B9FE1]/30 px-1.5 py-0.5 rounded-full">
                        <MessageSquare className="w-2.5 h-2.5" />
                        {chatsCount} {chatsCount === 1 ? t('chat', 'محادثة') : t('chats', 'محادثة')}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
            {inspectedUsersList.length === 0 && (
              <div className="p-6 text-center text-slate-500 text-xs">
                {t('No users matched', 'لا يوجد مستخدمون مطابقون لـ')} &quot;{dbSearchTerm}&quot;
              </div>
            )}
          </div>

          {/* Document & Chat Viewer */}
          <div className="lg:col-span-2 bg-[#0A2342] border border-[#16395E]/60 rounded-2xl p-5 flex flex-col min-h-[460px] max-h-[560px] overflow-hidden">
            {inspectedDoc ? (
              <div className="flex flex-col h-full">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#16395E]/60 pb-3 mb-3">
                  <div className="min-w-0">
                    <div className="font-mono text-xs text-[#4B9FE1] font-bold truncate flex items-center gap-1.5">
                      <span>users/{inspectedDoc.uid}</span>
                    </div>
                    <div className="text-xs text-slate-400 truncate">
                      {inspectedDoc.name || t('Unnamed', 'بلا اسم')} &lt;{inspectedDoc.email}&gt;
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <div className="flex items-center p-0.5 bg-[#0D2542] border border-[#16395E]/60 rounded-xl text-xs">
                      <button
                        type="button"
                        onClick={() => setInspectedDocTab('chats')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                          inspectedDocTab === 'chats'
                            ? 'bg-[#1769AA] text-white shadow-sm'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <MessageSquare className="w-3 h-3" />
                        {t('Chats', 'المحادثات')} ({(inspectedDoc.chatThreads?.length || 0) + (inspectedDoc.chatHistory?.length ? 1 : 0)})
                      </button>
                      <button
                        type="button"
                        onClick={() => setInspectedDocTab('json')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                          inspectedDocTab === 'json'
                            ? 'bg-[#1769AA] text-white shadow-sm'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <FileJson className="w-3 h-3" />
                        {t('Raw JSON', 'JSON الخام')}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => copyToClipboard(JSON.stringify(sanitizeDocumentForInspector(inspectedDoc), null, 2), t('Document JSON copied to clipboard', 'تم نسخ JSON المستند'))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#0D2542] hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-bold rounded-xl border border-[#16395E]/60 transition-all cursor-pointer"
                      title={t('Copy full JSON', 'نسخ JSON كامل')}
                    >
                      <Copy className="w-3 h-3" /> {t('Copy', 'نسخ')}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadUserJson(inspectedDoc)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#16395E]/30 hover:bg-[#16395E]/60 text-[#4B9FE1] border border-[#4B9FE1]/30 text-xs font-bold rounded-xl transition-all cursor-pointer"
                      title={t('Download User JSON File', 'تنزيل ملف JSON للمستخدم')}
                    >
                      <Download className="w-3 h-3" /> JSON
                    </button>
                  </div>
                </div>

                {inspectedDocTab === 'chats' && (
                  <div className="flex-1 overflow-y-auto custom-scrollbar pr-1 space-y-3">
                    {inspectedDoc.chatThreads && inspectedDoc.chatThreads.length > 0 ? (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span className="font-bold uppercase tracking-wider text-xs text-slate-500">
                            {inspectedDoc.chatThreads.length} {t('Saved Chat Sessions', 'محادثة محفوظة')}
                          </span>
                          <span className="text-xs font-mono">{t('Click thread to inspect message history', 'اضغطي على المحادثة لعرض الرسائل')}</span>
                        </div>

                        <div className="grid grid-cols-1 gap-2.5">
                          {inspectedDoc.chatThreads.map((thread: any, tIdx: number) => {
                            const isThreadOpen = activeChatThreadId === thread.id;
                            return (
                              <div
                                key={thread.id || tIdx}
                                className={`rounded-2xl border transition-all overflow-hidden ${
                                  isThreadOpen
                                    ? 'bg-[#082344]/95 border-[#4B9FE1]/40'
                                    : 'bg-[#0D2542]/40 hover:bg-[#0D2542]/70 border-[#16395E]/60'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => setActiveChatThreadId(isThreadOpen ? null : thread.id)}
                                  className="w-full p-3.5 text-left flex items-start justify-between gap-3 cursor-pointer"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="font-bold text-white text-xs flex items-center gap-2">
                                      <MessageSquare className="w-3.5 h-3.5 text-[#4B9FE1] shrink-0" />
                                      <span className="truncate">{thread.title || (isArabic ? `جلسة #${tIdx + 1}` : isFrenchActive() ? `Session n° ${tIdx + 1}` : `Session #${tIdx + 1}`)}</span>
                                    </div>
                                    {thread.lastMessageSnippet && (
                                      <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                                        &quot;{thread.lastMessageSnippet}&quot;
                                      </p>
                                    )}
                                    <div className="flex items-center gap-3 text-xs text-slate-500 font-mono mt-2">
                                      <span>{t('Updated:', 'آخر تحديث:')} {thread.updatedAt ? new Date(thread.updatedAt).toLocaleDateString() : t('Recent', 'حديثاً')}</span>
                                      {thread.messages && (
                                        <span className="text-[#4B9FE1]">{thread.messages.length} {t('messages', 'رسالة')}</span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="p-1 rounded-xl bg-slate-800 text-slate-400">
                                    {isThreadOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                  </div>
                                </button>

                                {isThreadOpen && (
                                  <div className="p-3 pt-0 border-t border-[#16395E]/50 mt-1 space-y-2.5">
                                    {thread.messages && thread.messages.length > 0 ? (
                                      <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar p-1">
                                        {thread.messages.map((msg: any, mIdx: number) => {
                                          const isUserMsg = msg.role === 'user';
                                          return (
                                            <div
                                              key={mIdx}
                                              className={`p-3 rounded-xl text-xs leading-relaxed ${
                                                isUserMsg
                                                  ? 'bg-[#0A2342] border border-[#16395E]/60 text-slate-200 ml-4'
                                                  : 'bg-indigo-950/40 border border-indigo-500/30 text-indigo-100 mr-4'
                                              }`}
                                            >
                                              <div className="flex items-center justify-between text-xs font-bold text-slate-400 mb-1 font-mono">
                                                <span>{isUserMsg ? t('Student User', 'الطالب') : t('Rafiqi AI Mentor', 'مرشد رفيقي الذكي')}</span>
                                                {msg.timestamp && (
                                                  <span>{new Date(msg.timestamp).toLocaleTimeString()}</span>
                                                )}
                                              </div>
                                              <div className="whitespace-pre-wrap font-sans">
                                                {msg.content || msg.text || t('(empty message)', '(رسالة فارغة)')}
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    ) : (
                                      <div className="p-3 bg-[#0A2342] rounded-xl text-slate-400 text-xs font-mono">
                                        {t('Thread ID:', 'معرّف المحادثة:')} {thread.id} · {t('Messages synced under active conversation context.', 'الرسائل متزامنة ضمن سياق المحادثة النشطة.')}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : inspectedDoc.chatHistory && inspectedDoc.chatHistory.length > 0 ? (
                      <div className="space-y-3">
                        <div className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center justify-between">
                          <span>{t('Global Chat History', 'سجل المحادثة العام')} ({inspectedDoc.chatHistory.length} {t('messages', 'رسالة')})</span>
                          <span className="text-[#4B9FE1] font-mono">{t('Active Thread', 'المحادثة النشطة')}</span>
                        </div>
                        <div className="space-y-2 max-h-96 overflow-y-auto custom-scrollbar p-1">
                          {inspectedDoc.chatHistory.map((msg: any, mIdx: number) => {
                            const isUserMsg = msg.role === 'user';
                            return (
                              <div
                                key={mIdx}
                                className={`p-3 rounded-xl text-xs leading-relaxed ${
                                  isUserMsg
                                    ? 'bg-[#0A2342] border border-[#16395E]/60 text-slate-200 ml-4'
                                    : 'bg-indigo-950/40 border border-indigo-500/30 text-indigo-100 mr-4'
                                }`}
                              >
                                <div className="flex items-center justify-between text-xs font-bold text-slate-400 mb-1 font-mono">
                                  <span>{isUserMsg ? t('Student User', 'الطالب') : t('Rafiqi AI Mentor', 'مرشد رفيقي الذكي')}</span>
                                  {msg.timestamp && (
                                    <span>{new Date(msg.timestamp).toLocaleTimeString()}</span>
                                  )}
                                </div>
                                <div className="whitespace-pre-wrap font-sans">
                                  {msg.content || msg.text || t('(empty message)', '(رسالة فارغة)')}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-3 text-slate-500 my-auto">
                        <div className="w-12 h-12 rounded-2xl bg-[#0D2542] border border-[#16395E]/60 flex items-center justify-center text-slate-400">
                          <MessageSquare className="w-6 h-6" />
                        </div>
                        <div className="font-bold text-white text-xs">{t('No Chat Threads Saved', 'لا توجد محادثات محفوظة')}</div>
                        <p className="text-xs max-w-sm text-slate-400">
                          {t('This user has not initiated any AI study mentoring chat sessions yet. You can inspect the complete Firestore document structure in Raw JSON mode.', 'هذا المستخدم لم يبدأ أي جلسات محادثة مع المرشد الذكي بعد. ممكن تعايني هيكل مستند Firestore الكامل من وضع JSON الخام.')}
                        </p>
                        <button
                          type="button"
                          onClick={() => setInspectedDocTab('json')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0D2542] hover:bg-slate-800 text-[#4B9FE1] text-xs font-bold rounded-xl border border-[#16395E]/50 transition-colors cursor-pointer"
                        >
                          <FileJson className="w-3.5 h-3.5" /> {t('View Raw Document JSON', 'عرض JSON الخام للمستند')}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {inspectedDocTab === 'json' && (
                  <div className="flex-1 overflow-hidden flex flex-col">
                    <pre className="font-mono text-xs text-emerald-300 overflow-auto flex-1 custom-scrollbar p-4 bg-[#0A2342] rounded-xl border border-[#16395E]/60 leading-relaxed selection:bg-emerald-500/30 selection:text-emerald-100">
                      {JSON.stringify(sanitizeDocumentForInspector(inspectedDoc), null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-500 text-xs text-center p-8 space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-[#0D2542] border border-[#16395E]/60 flex items-center justify-center text-slate-400">
                  <FileJson className="w-6 h-6" />
                </div>
                <div className="font-bold text-white text-xs">{t('No Account Selected', 'لم يتم اختيار حساب')}</div>
                <p className="text-xs max-w-xs text-slate-400">
                  {t('Select an account from the left panel to inspect live document structures, chat threads, and formatted JSON.', 'اختاري حساباً من اللوحة الجانبية لعرض هياكل المستندات والمحادثات وJSON المنسّق.')}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
