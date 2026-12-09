import { UserProfile } from "../../types";
import { frOf, isFrenchActive } from '../../lib/translations';
import { Key, X, Crown, User as UserIcon, Lock, Loader2 } from "lucide-react";
import { isSuperAdminUser } from "../../lib/roles";

const formatDate = (isoString?: string) => {
  if (!isoString) return "Never";
  const d = new Date(isoString);
  return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

export interface AdminPasswordResetModalProps {
  user: UserProfile;
  isSending: boolean;
  onClose: () => void;
  onSendReset: (user: UserProfile) => Promise<void>;
  isArabic?: boolean;
}

export default function AdminPasswordResetModal({
  user,
  isSending,
  onClose,
  onSendReset,
  isArabic = false,
}: AdminPasswordResetModalProps) {
  const t = (en: string, ar: string, fr?: string) => (isArabic ? ar : isFrenchActive() ? (fr || frOf(en)) : en);
  return (
    <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="password-reset-title"
        className="bg-[#0D2542] border border-sky-400/70 rounded-[28px] shadow-2xl shadow-sky-500/10 w-full max-w-lg overflow-hidden animate-in fade-in zoom-in duration-200"
      >
        {/* Header */}
        <div className="p-6 border-b border-[#16395E]/60 flex items-center justify-between bg-[#0A2342]/70">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-sky-500/20 text-sky-400 border border-sky-400/70 rounded-2xl shadow-inner">
              <Key className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 id="password-reset-title" className="text-base font-black text-white uppercase tracking-tight">{t('Change / Reset Password', 'تغيير / إعادة تعيين كلمة المرور')}</h3>
              <p className="text-xs text-slate-400">{t('Super Admin Authentication Management', 'إدارة دخول المشرفين العامين')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSending}
            aria-label={t('Close password reset modal', 'إغلاق نافذة إعادة التعيين')}
            className="min-h-[48px] p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-full transition-colors disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-sky-400 focus:outline-none px-4 py-2.5"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5">
          {/* Target user card */}
          <div className="p-4 bg-[#0A2342]/80 border border-[#16395E]/60 rounded-2xl flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-[#1769AA]/20 text-sky-300 font-black text-lg flex items-center justify-center border border-sky-400/70 shrink-0 shadow-inner">
              {(user.name || user.email || '?').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-bold text-white text-sm truncate">{user.name || t('Unnamed User', 'مستخدم بلا اسم')}</div>
              <div className="text-xs text-slate-400 truncate">{user.email}</div>
              <div className="flex items-center gap-2 mt-1">
                {isSuperAdminUser(user) ? (
                  <span className="inline-flex items-center gap-1 text-xs font-black uppercase tracking-wider text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded border border-sky-400/70">
                    <Crown className="w-2.5 h-2.5" /> {t('Super Admin User', 'مشرف عام')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-black uppercase tracking-wider text-slate-300 bg-slate-800 px-2 py-0.5 rounded border border-[#16395E]/50">
                    <UserIcon className="w-2.5 h-2.5" /> {t('User', 'مستخدم')}
                  </span>
                )}
                <span className="text-xs font-mono text-slate-500">UID: {user.uid.slice(0, 8)}…</span>
              </div>
            </div>
          </div>

          {/* Informative notice */}
          <div className="p-4 bg-[#0A2342]/50 border border-sky-400/70 rounded-2xl space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-sky-300">
              <Lock className="w-4 h-4 text-sky-400 shrink-0" />
              <span>{t('Official Firebase Password Reset Protocol', 'بروتوكول Firebase الرسمي لإعادة تعيين كلمة المرور')}</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {t('Triggering this action sends an official, secure Firebase password reset email to', 'هذا الإجراء يرسل بريد إعادة تعيين كلمة مرور رسمي وآمن من Firebase إلى')}{' '}
              <span className="text-white font-bold">{user.email}</span>.
              {t('The user can click the verified link to securely update their password.', 'ويقدر المستخدم يضغط الرابط الموثّق لتحديث كلمة المرور بأمان.')}
            </p>
            {user.passwordResetRequestedAt && (
              <p className="text-xs text-slate-400 font-mono pt-1.5 border-t border-[#16395E]/60">
                {t('Last reset requested:', 'آخر طلب إعادة تعيين:')} {formatDate(user.passwordResetRequestedAt)}
              </p>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              onClick={onClose}
              disabled={isSending}
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 transition-colors disabled:opacity-50"
            >
              {t('Cancel', 'إلغاء')}
            </button>
            <button
              onClick={() => onSendReset(user)}
              disabled={isSending}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg shadow-sky-500/20 disabled:opacity-50 active:scale-95"
            >
              {isSending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> {t('Sending Reset Link...', 'جاري إرسال الرابط...')}
                </>
              ) : (
                <>
                  <Key className="w-4 h-4" /> {t('Send Password Reset Email', 'إرسال بريد إعادة التعيين')}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
