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
        className="bg-[#141419] border border-[#C9A227]/40 rounded-[10px]-[28px] shadow-2xl shadow-[#C9A227] w-full max-w-lg overflow-hidden animate-in fade-in zoom-in duration-200"
      >
        {/* Header */}
        <div className="p-6 border-b border-[#1A1A1F]/60 flex items-center justify-between bg-[#0C0C0F]/70">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40 rounded-[16px] shadow-inner">
              <Key className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 id="password-reset-title" className="text-base font-black text-white uppercase tracking-tight">{t('Change / Reset Password', 'تغيير / إعادة تعيين كلمة المرور')}</h3>
              <p className="text-xs text-[#A7A7AD]">{t('Super Admin Authentication Management', 'إدارة دخول المشرفين العامين')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSending}
            aria-label={t('Close password reset modal', 'إغلاق نافذة إعادة التعيين')}
            className="min-h-[48px] p-2 text-[#A7A7AD] hover:text-white bg-[#141419] hover:bg-[#1A1A1F] rounded-full transition-colors disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-[#C9A227]/40 focus:outline-none px-4 py-2.5"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5">
          {/* Target user card */}
          <div className="p-4 bg-[#0C0C0F]/80 border border-[#1A1A1F]/60 rounded-[16px] flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-[12px] bg-[#C9A227]/20 text-[#E4C766] font-black text-lg flex items-center justify-center border border-[#C9A227]/40 shrink-0 shadow-inner">
              {(user.name || user.email || '?').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-bold text-white text-sm truncate">{user.name || t('Unnamed User', 'مستخدم بلا اسم')}</div>
              <div className="text-xs text-[#A7A7AD] truncate">{user.email}</div>
              <div className="flex items-center gap-2 mt-1">
                {isSuperAdminUser(user) ? (
                  <span className="inline-flex items-center gap-1 text-xs font-black uppercase tracking-wider text-[#E4C766] bg-[#C9A227] px-2 py-0.5 rounded-[10px] border border-[#C9A227]/40">
                    <Crown className="w-2.5 h-2.5" /> {t('Super Admin User', 'مشرف عام')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-black uppercase tracking-wider text-[#D6D3CB] bg-[#141419] px-2 py-0.5 rounded-[10px] border border-[#1A1A1F]/50">
                    <UserIcon className="w-2.5 h-2.5" /> {t('User', 'مستخدم')}
                  </span>
                )}
                <span className="text-xs font-mono text-[#6E6E75]">UID: {user.uid.slice(0, 8)}…</span>
              </div>
            </div>
          </div>

          {/* Informative notice */}
          <div className="p-4 bg-[#0C0C0F]/50 border border-[#C9A227]/40 rounded-[16px] space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#E4C766]">
              <Lock className="w-4 h-4 text-[#E4C766] shrink-0" />
              <span>{t('Official Firebase Password Reset Protocol', 'بروتوكول Firebase الرسمي لإعادة تعيين كلمة المرور')}</span>
            </div>
            <p className="text-xs text-[#D6D3CB] leading-relaxed">
              {t('Triggering this action sends an official, secure Firebase password reset email to', 'هذا الإجراء يرسل بريد إعادة تعيين كلمة مرور رسمي وآمن من Firebase إلى')}{' '}
              <span className="text-white font-bold">{user.email}</span>.
              {t('The user can click the verified link to securely update their password.', 'ويقدر المستخدم يضغط الرابط الموثّق لتحديث كلمة المرور بأمان.')}
            </p>
            {user.passwordResetRequestedAt && (
              <p className="text-xs text-[#A7A7AD] font-mono pt-1.5 border-t border-[#1A1A1F]/60">
                {t('Last reset requested:', 'آخر طلب إعادة تعيين:')} {formatDate(user.passwordResetRequestedAt)}
              </p>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              onClick={onClose}
              disabled={isSending}
              className="px-4 py-2.5 rounded-[12px] text-xs font-bold text-[#A7A7AD] hover:text-white bg-[#141419] hover:bg-[#1A1A1F] transition-colors disabled:opacity-50"
            >
              {t('Cancel', 'إلغاء')}
            </button>
            <button
              onClick={() => onSendReset(user)}
              disabled={isSending}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C9A227] hover:bg-[#C9A227] text-[#08080A] font-black text-xs uppercase tracking-wider rounded-[12px] transition-all shadow-lg shadow-[#C9A227] disabled:opacity-50 active:scale-95"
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
