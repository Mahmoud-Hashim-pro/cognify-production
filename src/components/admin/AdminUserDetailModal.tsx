import { useState, useEffect } from "react";
import { frOf, isFrenchActive } from '../../lib/translations';
import { UserProfile, CognitiveLevel, LoginHistoryRecord } from "../../types";
import {
  User as UserIcon, Eye, Copy, X, Globe, MessageSquare, ListTodo, FileJson,
  Crown, Key, UserMinus, Mail, Cpu, Check, Clock, Loader2
} from "lucide-react";
import { getUserPresenceStatus } from "../../lib/presence";
import { formatCountryName, COMMON_COUNTRIES } from "../../lib/geo";
import { fetchUserLoginHistory } from "../../lib/loginHistory";
import { sectionOf } from "../../lib/access";
import { isSuperAdminUser } from "../../lib/roles";

function newestActiveIso(u?: UserProfile | null): string | undefined {
  if (!u) return undefined;
  const candidates = [u.lastActiveDate, u.lastQuizDate, ...(u.chatThreads || []).map((t) => t?.updatedAt)]
    .filter(Boolean) as string[];
  if (candidates.length === 0) return undefined;
  return candidates.reduce((a, b) => (new Date(b).getTime() > new Date(a).getTime() ? b : a));
}

const formatDate = (isoString?: string) => {
  if (!isoString) return "Never";
  const d = new Date(isoString);
  return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

export interface AdminUserDetailModalProps {
  isArabic?: boolean;
  user: UserProfile;
  callerProfile: UserProfile;
  onClose: () => void;
  onOpenPhotoLightbox: (url: string, user: UserProfile) => void;
  onOpenPasswordReset: (user: UserProfile) => void;
  canManageAdmins: boolean;
  canManageSuperAdmin: (caller: UserProfile, target: UserProfile) => boolean;
  busyUid: string | null;
  onToggleSuperAdmin: (u: UserProfile, makeSuper: boolean) => Promise<void>;
  onUpdatePoints: (u: UserProfile, delta: number) => Promise<void>;
  onUpdateCognitiveLevel: (u: UserProfile, level: CognitiveLevel) => Promise<void>;
  onUpdateCountry: (u: UserProfile, country: string) => Promise<void>;
  copyToClipboard: (text: string, label?: string) => Promise<void>;
}

export default function AdminUserDetailModal({
  isArabic = false,
  user,
  callerProfile,
  onClose,
  onOpenPhotoLightbox,
  onOpenPasswordReset,
  canManageAdmins,
  canManageSuperAdmin,
  busyUid,
  onToggleSuperAdmin,
  onUpdatePoints,
  onUpdateCognitiveLevel,
  onUpdateCountry,
  copyToClipboard,
}: AdminUserDetailModalProps) {
  const t = (en: string, ar: string, fr?: string) => (isArabic ? ar : isFrenchActive() ? (fr || frOf(en)) : en);
  const [modalTab, setModalTab] = useState<'profile' | 'chats' | 'tasks' | 'logins' | 'raw'>('profile');
  const [userLoginHistory, setUserLoginHistory] = useState<LoginHistoryRecord[]>([]);
  const [loadingLogins, setLoadingLogins] = useState(false);

  useEffect(() => {
    if (!user.uid) {
      setUserLoginHistory([]);
      return;
    }
    let active = true;
    setLoadingLogins(true);
    fetchUserLoginHistory(user.uid)
      .then((history) => {
        if (active) {
          setUserLoginHistory(history);
          setLoadingLogins(false);
        }
      })
      .catch(() => {
        if (active) setLoadingLogins(false);
      });
    return () => {
      active = false;
    };
  }, [user.uid]);

  const modalPresence = getUserPresenceStatus(user);
  const frPresenceLabel = (label: string, minutesAgo: number) => {
    const fixed = frOf(label);
    if (fixed !== label) return fixed;
    if (minutesAgo < 60) return `il y a ${minutesAgo} min`;
    const hours = Math.floor(minutesAgo / 60);
    return hours < 24 ? `il y a ${hours} h` : `il y a ${Math.floor(hours / 24)} j`;
  };
  const presenceText = isArabic
    ? (modalPresence.labelAr || modalPresence.label)
    : isFrenchActive()
      ? frPresenceLabel(modalPresence.label, modalPresence.minutesAgo)
      : modalPresence.label;
  const isSuperAdmin = isSuperAdminUser(callerProfile);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-detail-modal-title"
        className="bg-[#0D2542] border border-[#16395E]/60 rounded-[32px] shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in duration-200"
      >
        {/* Modal Header */}
        <div className="p-6 border-b border-[#16395E]/60 flex items-center justify-between bg-[#0A2342]/60">
          <div className="flex items-center gap-3.5 min-w-0">
            {/* User Avatar with Zoom Lightbox Trigger */}
            <div
              className="relative group cursor-pointer shrink-0"
              onClick={() => {
                if (user.photoURL) {
                  onOpenPhotoLightbox(user.photoURL, user);
                }
              }}
              title={user.photoURL ? t('Click to view full-size profile photo', 'اضغطي لعرض الصورة بحجم كامل') : undefined}
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.name || t('User Avatar', 'صورة المستخدم')}
                  className="w-14 h-14 rounded-2xl object-cover border-2 border-[#4B9FE1]/40 shadow-lg group-hover:scale-105 transition-transform bg-slate-800"
                />
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-[#16395E]/60 text-[#4B9FE1] font-black text-xl flex items-center justify-center border border-[#4B9FE1]/40">
                  {(user.name || user.email || '?').charAt(0).toUpperCase()}
                </div>
              )}
              {user.photoURL && (
                <div className="absolute inset-0 bg-black/40 rounded-2xl opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity">
                  <Eye className="w-5 h-5" aria-hidden="true" />
                </div>
              )}
              <span
                className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-slate-900 ${modalPresence.dotCls}`}
                title={isArabic ? `الحالة المباشرة: ${presenceText}` : isFrenchActive() ? `Statut en direct : ${presenceText}` : `Live Status: ${modalPresence.label}`}
              />
            </div>
            <div className="min-w-0">
              <h3 id="user-detail-modal-title" className="text-lg font-black text-white truncate">
                {user.name || user.email?.split('@')[0] || t('User Profile', 'ملف المستخدم')}
              </h3>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-xs font-medium text-slate-400 truncate">{user.email}</span>
                <button
                  type="button"
                  onClick={() => copyToClipboard(user.uid, isArabic ? `تم نسخ معرّف Firebase: ${user.uid}` : isFrenchActive() ? `Identifiant Firebase copié : ${user.uid}` : `Firebase UID copied: ${user.uid}`)}
                  className="inline-flex items-center gap-1 font-mono text-xs text-slate-400 hover:text-[#4B9FE1] bg-slate-800/80 px-2 py-0.5 rounded transition-colors"
                  title={t('Copy Firebase UID', 'نسخ معرّف Firebase')}
                >
                  <span>UID: {user.uid.slice(0, 12)}…</span>
                  <Copy className="w-2.5 h-2.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close user details modal', 'إغلاق نافذة تفاصيل المستخدم')}
            className="min-h-[48px] p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-primary focus:outline-none px-4 py-2.5"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Modal Tabs */}
        <div className="flex border-b border-[#16395E]/60 bg-[#082344]/95 px-6 gap-2">
          {[
            { id: 'profile', label: t('Overview & Details', 'نظرة عامة والتفاصيل'), icon: UserIcon },
            { id: 'logins', label: userLoginHistory.length > 0 ? (isArabic ? `تسجيلات الدخول (${userLoginHistory.length})` : isFrenchActive() ? `Connexions (${userLoginHistory.length})` : `Logins (${userLoginHistory.length})`) : t('Login History', 'سجل الدخول'), icon: Globe },
            { id: 'chats', label: isArabic ? `المحادثات (${user.chatThreads?.length || 0})` : isFrenchActive() ? `Conversations (${user.chatThreads?.length || 0})` : `Chats (${user.chatThreads?.length || 0})`, icon: MessageSquare },
            { id: 'tasks', label: isArabic ? `المهام (${user.tasks?.length || 0})` : isFrenchActive() ? `Tâches (${user.tasks?.length || 0})` : `Tasks (${user.tasks?.length || 0})`, icon: ListTodo },
            { id: 'raw', label: 'Raw JSON', icon: FileJson },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setModalTab(id as any)}
              className={`flex items-center gap-1.5 py-3.5 px-3.5 text-xs font-black uppercase tracking-wider border-b-2 transition-all ${
                modalTab === id ? 'border-[#4B9FE1] text-[#4B9FE1]' : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6 custom-scrollbar">
          {modalTab === 'profile' && (
            <div className="space-y-6">
              {/* Live Presence Banner */}
              <div className={`p-4 rounded-2xl border flex items-center justify-between ${modalPresence.badgeCls}`}>
                <div className="flex items-center gap-3">
                  <span className="relative flex h-3 w-3">
                    {modalPresence.status === 'online' && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    )}
                    <span className={`relative inline-flex rounded-full h-3 w-3 ${modalPresence.dotCls}`} />
                  </span>
                  <div>
                    <span className="text-xs font-black uppercase tracking-wider block">
                      {t('Real-Time Presence', 'الحالة المباشرة')}: {presenceText}
                    </span>
                    <span className="text-xs text-slate-300 font-normal">
                      {modalPresence.status === 'online'
                        ? t('User is actively on Rafiqi right now.', 'المستخدم متصل برفيقي الآن.')
                        : modalPresence.status === 'away'
                        ? (isArabic ? `آخر تفاعل مسجل منذ ~${modalPresence.minutesAgo} دقيقة.` : isFrenchActive() ? `Dernière interaction enregistrée il y a ~${modalPresence.minutesAgo} minutes.` : `Last recorded interaction was ~${modalPresence.minutesAgo} minutes ago.`)
                        : t('User is currently offline.', 'المستخدم غير متصل حالياً.')}
                    </span>
                  </div>
                </div>
                {user.photoURL && (
                  <button
                    onClick={() => onOpenPhotoLightbox(user.photoURL!, user)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#082344]/90 hover:bg-slate-800 text-[#4B9FE1] border border-[#4B9FE1]/30 rounded-xl text-xs font-bold transition-all shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" /> {t('View Photo', 'عرض الصورة')}
                  </button>
                )}
              </div>

              {/* Key Stats Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-[#0A2342] p-4 rounded-2xl border border-[#16395E]/60">
                  <div className="text-xs font-bold text-slate-400 uppercase">{t('Points', 'النقاط')}</div>
                  <div className="text-xl font-black text-[#4B9FE1] mt-1 font-mono">{user.points || 0}</div>
                </div>
                <div className="bg-[#0A2342] p-4 rounded-2xl border border-[#16395E]/60">
                  <div className="text-xs font-bold text-slate-400 uppercase">{t('Cognitive Score', 'الدرجة المعرفية')}</div>
                  <div className="text-xl font-black text-white mt-1 font-mono">{user.iqScore || '--'}</div>
                </div>
                <div className="bg-[#0A2342] p-4 rounded-2xl border border-[#16395E]/60">
                  <div className="text-xs font-bold text-slate-400 uppercase">{t('Cognitive Level', 'المستوى المعرفي')}</div>
                  <div className="text-sm font-black text-white mt-1.5 uppercase">{isArabic ? ({ Basic: 'أساسي', Intermediate: 'متوسط', Advanced: 'متقدم' }[(user.level || 'Intermediate') as string] || user.level) : t(user.level || 'Intermediate', user.level || 'Intermediate')}</div>
                </div>
                <div className="bg-[#0A2342] p-4 rounded-2xl border border-[#16395E]/60">
                  <div className="text-xs font-bold text-slate-400 uppercase">{t('Section', 'القسم')}</div>
                  <div className="text-sm font-black text-white mt-1.5">{sectionOf(user)}</div>
                </div>
              </div>

              {/* Academic & Bio Info */}
              <div className="bg-[#0A2342] p-5 rounded-2xl border border-[#16395E]/60 space-y-3.5 text-xs font-medium">
                <h4 className="font-black uppercase tracking-wider text-slate-400 text-xs">{t('Academic & System Info', 'المعلومات الأكاديمية والنظام')}</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div><span className="text-slate-400">{t('University:', 'الجامعة:')}</span> <span className="font-bold text-white">{user.university || 'N/A'}</span></div>
                  <div><span className="text-slate-400">{t('Faculty:', 'الكلية:')}</span> <span className="font-bold text-white">{user.faculty || 'N/A'}</span></div>
                  <div><span className="text-slate-400">{t('Department:', 'القسم العلمي:')}</span> <span className="font-bold text-white">{user.department || 'N/A'}</span></div>
                  <div><span className="text-slate-400">{t('Role:', 'الدور:')}</span> <span className="font-bold text-white">{user.role || 'Student'}</span></div>
                  <div>
                    <span className="text-slate-400">{t('System Role:', 'دور النظام:')}</span>{' '}
                    {isSuperAdminUser(user) ? (
                      <span className="inline-flex items-center gap-1 font-bold text-sky-400">
                        <Crown className="w-3.5 h-3.5" /> {t('Super Admin User', 'مشرف عام')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-bold text-slate-300">
                        <UserIcon className="w-3.5 h-3.5 text-slate-400" /> {t('User', 'مستخدم')}
                      </span>
                    )}
                  </div>
                  <div><span className="text-slate-400">{t('Language:', 'اللغة:')}</span> <span className="font-bold text-white">{user.language || 'English'}</span></div>
                  <div>
                    <span className="text-slate-400">{t('Country:', 'البلد:')}</span>{' '}
                    <span className="font-bold text-emerald-400">
                      {formatCountryName(user.country)}
                    </span>
                  </div>
                  {user.city && (
                    <div>
                      <span className="text-slate-400">{t('City:', 'المدينة:')}</span>{' '}
                      <span className="font-bold text-white">{user.city}</span>
                    </div>
                  )}
                  <div>
                    <span className="text-slate-400">{t('Last Active:', 'آخر نشاط:')}</span>{' '}
                    <span className="font-bold text-white">{formatDate(newestActiveIso(user))}</span>
                  </div>
                  {user.lastLoginDevice && (
                    <div>
                      <span className="text-slate-400">{t('Device:', 'الجهاز:')}</span>{' '}
                      <span className="font-bold text-slate-300">{user.lastLoginDevice}</span>
                    </div>
                  )}
                  {user.lastIp && (
                    <div>
                      <span className="text-slate-400">{t('Last IP:', 'آخر IP:')}</span>{' '}
                      <span className="font-mono text-[#4B9FE1] font-bold text-xs bg-[#0D2542] px-2 py-0.5 rounded border border-[#16395E]/60">
                        {user.lastIp}
                      </span>
                    </div>
                  )}
                  {user.passwordResetRequestedAt && (
                    <div>
                      <span className="text-slate-400">{t('Last Pass Reset:', 'آخر إعادة كلمة سر:')}</span>{' '}
                      <span className="font-bold text-sky-300 font-mono text-xs">
                        {formatDate(user.passwordResetRequestedAt)}
                      </span>
                    </div>
                  )}
                  {user.disabilityType && (
                    <div><span className="text-slate-400">{t('Disability:', 'نوع الإعاقة:')}</span> <span className="font-bold text-rose-400">{user.disabilityType}</span></div>
                  )}
                  {user.accessibilityMode && user.accessibilityMode !== 'None' && (
                    <div><span className="text-slate-400">{t('Active Mode:', 'الوضع النشط:')}</span> <span className="font-bold text-sky-400">{user.accessibilityMode}</span></div>
                  )}
                  {user.organization && (
                    <div><span className="text-slate-400">{t('Organization:', 'المؤسسة:')}</span> <span className="font-bold text-[#4B9FE1]">{user.organization}</span></div>
                  )}
                </div>
              </div>

              {/* Admin Actions */}
              <div className="bg-[#0A2342] p-5 rounded-2xl border border-[#16395E]/60 space-y-3">
                <h4 className="font-black uppercase tracking-wider text-slate-400 text-xs">{t('Admin Adjustments', 'إجراءات المشرف')}</h4>
                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Role Promotion / Demotion */}
                  {canManageSuperAdmin(callerProfile, user) && (
                    isSuperAdminUser(user) ? (
                      <button
                        onClick={() => onToggleSuperAdmin(user, false)}
                        disabled={busyUid === user.uid}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 text-xs font-bold rounded-xl transition-colors disabled:opacity-50"
                      >
                        <UserMinus className="w-3.5 h-3.5" /> {t('Demote to Normal User', 'تخفيض لمستخدم عادي')}
                      </button>
                    ) : (
                      <button
                        onClick={() => onToggleSuperAdmin(user, true)}
                        disabled={busyUid === user.uid}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-400/70 text-xs font-bold rounded-xl transition-colors disabled:opacity-50"
                      >
                        <Crown className="w-3.5 h-3.5" /> {t('Promote to Super Admin User', 'ترقية لمشرف عام')}
                      </button>
                    )
                  )}

                  {/* Super Admin Password Reset */}
                  {isSuperAdmin && (
                    <button
                      onClick={() => onOpenPasswordReset(user)}
                      disabled={busyUid === user.uid}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-400/70 text-xs font-bold rounded-xl transition-colors disabled:opacity-50"
                    >
                      <Key className="w-3.5 h-3.5" /> {t('Change / Reset Password', 'تغيير / إعادة تعيين كلمة السر')}
                    </button>
                  )}

                  {canManageAdmins && (
                    <>
                      <button
                        onClick={() => onUpdatePoints(user, 50)}
                        disabled={busyUid === user.uid}
                        className="px-3.5 py-1.5 bg-[#1769AA] text-white text-xs font-bold rounded-xl hover:bg-[#4B9FE1] transition-colors disabled:opacity-50"
                      >
                        {t('+50 Points', '+50 نقطة')}
                      </button>
                      <button
                        onClick={() => onUpdatePoints(user, -50)}
                        disabled={busyUid === user.uid}
                        className="px-3.5 py-1.5 bg-[#0D2542] border border-[#16395E]/50 text-white text-xs font-bold rounded-xl hover:bg-slate-800 transition-colors disabled:opacity-50"
                      >
                        {t('-50 Points', '-50 نقطة')}
                      </button>
                      <select
                        value={user.level || 'Intermediate'}
                        onChange={(e) => onUpdateCognitiveLevel(user, e.target.value as CognitiveLevel)}
                        disabled={busyUid === user.uid}
                        className="bg-[#0D2542] border border-[#16395E]/50 text-white text-xs font-bold rounded-xl px-3 py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] cursor-pointer"
                      >
                        <option value="Basic">{t('Level: Basic', 'المستوى: أساسي')}</option>
                        <option value="Intermediate">{t('Level: Intermediate', 'المستوى: متوسط')}</option>
                        <option value="Advanced">{t('Level: Advanced', 'المستوى: متقدم')}</option>
                      </select>
                    </>
                  )}
                  <select
                    value={user.country && user.country !== 'Unknown' && user.country !== 'N/A' ? user.country : ''}
                    onChange={(e) => onUpdateCountry(user, e.target.value)}
                    disabled={busyUid === user.uid}
                    className="bg-[#0D2542] border border-[#16395E]/50 text-white text-xs font-bold rounded-xl px-3 py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] cursor-pointer"
                    title={t("Set or update user's country", 'تحديد أو تحديث بلد المستخدم')}
                  >
                    <option value="" disabled>{t('Set Country...', 'حددي البلد...')}</option>
                    {COMMON_COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                  <a
                    href={`mailto:${user.email}?subject=${isArabic ? 'رسالة من إدارة رفيقي' : isFrenchActive() ? "Message de l'administration Rafiqi" : 'Message from Rafiqi Admin'}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-800 text-white text-xs font-bold rounded-xl hover:bg-slate-700 transition-colors border border-[#16395E]/50"
                  >
                    <Mail className="w-3.5 h-3.5" /> {t('Send Email', 'إرسال إيميل')}
                  </a>
                </div>
              </div>
            </div>
          )}

          {modalTab === 'logins' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-black uppercase tracking-wider text-slate-400 text-xs">
                    {t('Login & Geolocation History', 'سجل الدخول والموقع الجغرافي')}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t('Historical login sessions, detected countries, and device footprints.', 'جلسات الدخول السابقة والبلدان المكتشفة وبصمات الأجهزة.')}
                  </p>
                </div>
                {loadingLogins && (
                  <div className="flex items-center gap-2 text-xs text-[#4B9FE1]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{t('Fetching logs…', 'جاري تحميل السجلات…')}</span>
                  </div>
                )}
              </div>

              {userLoginHistory.length > 0 ? (
                <div className="space-y-2.5">
                  {userLoginHistory.map((record, index) => {
                    const isLatest = index === 0;
                    return (
                      <div
                        key={record.id || index}
                        className={`p-4 rounded-2xl border transition-all ${
                          isLatest
                            ? 'bg-emerald-950/20 border-emerald-500/30'
                            : 'bg-[#0A2342] border-[#16395E]/60'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-white text-sm">
                              {formatCountryName(record.country)}
                            </span>
                            {record.city && (
                              <span className="px-2 py-0.5 bg-slate-800 text-slate-300 rounded-md text-xs">
                                {record.city}{record.region ? `, ${record.region}` : ''}
                              </span>
                            )}
                            {isLatest && (
                              <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-md text-xs font-bold uppercase tracking-wider">
                                {t('Latest Session', 'أحدث جلسة')}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-xs text-slate-400">
                            {formatDate(record.timestamp)}
                          </span>
                        </div>

                        <div className="mt-2.5 pt-2.5 border-t border-slate-900 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                          <span className="flex items-center gap-1.5">
                            <Cpu className="w-3 h-3 text-slate-500" />
                            {record.device || t('Standard Web Client', 'متصفح ويب عادي')}
                          </span>
                          {record.ip && (
                            <span className="font-mono text-slate-500 text-xs">
                              IP: {record.ip}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-6 bg-[#0A2342] border border-[#16395E]/60 rounded-2xl space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-[#16395E]/30 text-[#4B9FE1] border border-[#4B9FE1]/20">
                      <Globe className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-white font-bold text-xs">{t('Primary Recorded Location', 'الموقع الأساسي المسجل')}</div>
                      <div className="text-xs text-slate-400">
                        {t('Captured from user profile telemetry (available even when offline).', 'مأخوذ من بيانات الملف الشخصي (متاح حتى لو غير متصل).')}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-2 text-xs border-t border-slate-900">
                    <div>
                      <span className="text-slate-500 block text-xs uppercase">{t('Last Known Country', 'آخر بلد معروف')}</span>
                      <span className="font-bold text-emerald-400">
                        {formatCountryName(user.country)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-xs uppercase">{t('Last Active Timestamp', 'توقيت آخر نشاط')}</span>
                      <span className="font-mono text-slate-300 text-xs">
                        {formatDate(newestActiveIso(user))}
                      </span>
                    </div>
                    {user.city && (
                      <div>
                        <span className="text-slate-500 block text-xs uppercase">{t('Last Known City', 'آخر مدينة معروفة')}</span>
                        <span className="font-bold text-white">{user.city}</span>
                      </div>
                    )}
                    {user.lastLoginDevice && (
                      <div>
                        <span className="text-slate-500 block text-xs uppercase">{t('Last Device', 'آخر جهاز')}</span>
                        <span className="text-slate-300">{user.lastLoginDevice}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {modalTab === 'chats' && (
            <div className="space-y-3">
              <h4 className="font-black uppercase tracking-wider text-slate-400 text-xs">{t('Saved Chat Sessions', 'المحادثات المحفوظة')}</h4>
              {user.chatThreads && user.chatThreads.length > 0 ? (
                <div className="space-y-2">
                  {user.chatThreads.map((thread) => (
                    <div key={thread.id} className="p-4 bg-[#0A2342] border border-[#16395E]/60 rounded-2xl space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-white">{thread.title || t('Untitled Chat', 'محادثة بلا عنوان')}</span>
                        <span className="text-xs text-slate-400">{formatDate(thread.updatedAt)}</span>
                      </div>
                      {thread.lastMessageSnippet && (
                        <p className="text-xs text-slate-400 line-clamp-2">{thread.lastMessageSnippet}</p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center text-slate-500 text-xs">{t('No saved chat sessions for this user.', 'لا توجد محادثات محفوظة لهذا المستخدم.')}</div>
              )}
            </div>
          )}

          {modalTab === 'tasks' && (
            <div className="space-y-3">
              <h4 className="font-black uppercase tracking-wider text-slate-400 text-xs">{t('Tasks & Objectives', 'المهام')}</h4>
              {user.tasks && user.tasks.length > 0 ? (
                <div className="space-y-2">
                  {user.tasks.map((task) => (
                    <div key={task.id} className="flex items-center gap-3 p-3.5 bg-[#0A2342] border border-[#16395E]/60 rounded-2xl text-xs">
                      <div className={`p-1.5 rounded-xl ${task.completed ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>
                        {task.completed ? <Check className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                      </div>
                      <div className="flex-1 font-medium text-white">{task.content}</div>
                      <span className={`text-xs font-black uppercase ${task.completed ? 'text-emerald-400' : 'text-sky-400'}`}>
                        {task.completed ? t('Completed', 'مكتملة') : t('Pending', 'قيد الانتظار')}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center text-slate-500 text-xs">{t('No tasks recorded for this user.', 'لا توجد مهام مسجلة لهذا المستخدم.')}</div>
              )}
            </div>
          )}

          {modalTab === 'raw' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-black uppercase tracking-wider text-slate-400 text-xs">{t('Firestore Document JSON', 'مستند Firestore (JSON)')}</h4>
                <button
                  onClick={() => copyToClipboard(JSON.stringify(user, null, 2), t('JSON copied to clipboard', 'تم نسخ JSON'))}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white rounded-xl transition-colors border border-[#16395E]/50"
                >
                  <Copy className="w-3 h-3" /> {t('Copy JSON', 'نسخ JSON')}
                </button>
              </div>
              <pre className="p-4 bg-[#0A2342] text-emerald-400 font-mono text-xs rounded-2xl overflow-x-auto border border-[#16395E]/60 max-h-96 custom-scrollbar">
                {JSON.stringify(user, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
