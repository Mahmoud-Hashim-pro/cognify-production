import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import {
  ShieldCheck,
  Lock,
  Camera,
  Mic,
  Eye,
  Sparkles,
  CheckCircle2,
  X,
} from 'lucide-react';
import { UserProfile, ParentalConsentRecord } from '../types';
import { doc, setDoc } from 'firebase/firestore';
import { db, cleanDataForFirestore } from '../lib/firebase';
import { isArabicLocale, L } from '../lib/translations';
import { toast } from './Toast';

interface ParentalConsentModalProps {
  isOpen: boolean;
  profile: UserProfile;
  requiredScope?: 'camera' | 'microphone' | 'eye_tracking' | 'all';
  onConsentGranted: (consent: ParentalConsentRecord) => void;
  onCancel: () => void;
}

export default function ParentalConsentModal({
  isOpen,
  profile,
  requiredScope: _requiredScope = 'all',
  onConsentGranted,
  onCancel,
}: ParentalConsentModalProps) {
  const isAr = isArabicLocale(profile.language);

  const [parentName, setParentName] = useState('');
  const [parentEmail, setParentEmail] = useState(profile.parentEmail || '');
  const [relationship, setRelationship] = useState<'parent' | 'legal_guardian' | 'specialist'>('parent');

  const [allowCamera, setAllowCamera] = useState(true);
  const [allowMic, setAllowMic] = useState(true);
  const [allowGaze, setAllowGaze] = useState(true);
  const [allowAi, setAllowAi] = useState(true);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);
  const previousActiveElementRef = useRef<HTMLElement | null>(null);

  // Focus trap, Escape key, and focus restoration
  useEffect(() => {
    if (!isOpen) {
      if (previousActiveElementRef.current) {
        previousActiveElementRef.current.focus();
        previousActiveElementRef.current = null;
      }
      return;
    }

    previousActiveElementRef.current = document.activeElement as HTMLElement | null;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }

      if (e.key === 'Tab' && modalRef.current) {
        const focusables = modalRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    const timer = setTimeout(() => {
      if (modalRef.current) {
        const firstFocusable = modalRef.current.querySelector<HTMLElement>('input, button');
        firstFocusable?.focus();
      }
    }, 50);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      clearTimeout(timer);
    };
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!parentName.trim()) {
      toast.error(isAr ? 'يرجى كتابة اسم ولي الأمر بالكامل' : L('Please enter parent/guardian full name'));
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(parentEmail.trim())) {
      toast.error(isAr ? 'يرجى إدخال بريد إلكتروني صالح لولي الأمر' : L('Please provide a valid parent email address'));
      return;
    }

    if (!agreedToTerms) {
      toast.error(isAr ? 'يجب تأكيد الإقرار بالموافقة على الشروط' : L('You must acknowledge the consent terms'));
      return;
    }

    const grantedScopes: ('camera' | 'microphone' | 'eye_tracking' | 'facial_gestures' | 'ai_tutoring')[] = [];
    if (allowCamera) {
      grantedScopes.push('camera');
      grantedScopes.push('facial_gestures');
    }
    if (allowMic) grantedScopes.push('microphone');
    if (allowGaze) grantedScopes.push('eye_tracking');
    if (allowAi) grantedScopes.push('ai_tutoring');

    const consentRecord: ParentalConsentRecord = {
      verified: true,
      verifiedAt: new Date().toISOString(),
      parentEmail: parentEmail.trim().toLowerCase(),
      parentName: parentName.trim(),
      relationship,
      grantedScopes,
      method: 'guardian_signature',
    };

    setIsSubmitting(true);
    try {
      if (profile.uid) {
        await setDoc(
          doc(db, `users/${profile.uid}`),
          cleanDataForFirestore({
            parentalConsent: consentRecord,
            parentEmail: consentRecord.parentEmail,
          }),
          { merge: true }
        );
      }

      toast.success(
        isAr
          ? '✅ تم توثيق موافقة ولي الأمر بنجاح وتفعيل الحساسات'
          : L('Parental consent verified and recorded successfully')
      );
      onConsentGranted(consentRecord);
    } catch (err) {
      console.error('[ParentalConsent] Error persisting consent:', err);
      toast.error(isAr ? 'تعذر حفظ وثيقة الموافقة، حاول مجدداً' : L('Failed to record consent in database'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="consent-title"
    >
      <motion.div
        ref={modalRef}
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 15 }}
        transition={{ duration: 0.2 }}
        className="w-full max-w-xl rounded-[16px] bg-[#08080A] border border-[#2A1216] p-5 sm:p-7 shadow-2xl relative text-start text-white my-auto max-h-[90vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#2A1216]/60 pb-4 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-[16px] bg-[#C9A227] border border-[#C9A227]/40 flex items-center justify-center text-[#E4C766] shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 id="consent-title" className="text-base sm:text-lg font-black text-white">
                  {isAr ? 'بوابة موافقة ولي الأمر الرسمية' : L('Parental & Guardian Consent Gate')}
                </h2>
                <span className="text-xs font-mono uppercase px-2 py-0.5 rounded-full bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40">
                  COPPA / GDPR-K
                </span>
              </div>
              <p className="text-xs text-[#A7A7AD] mt-0.5">
                {isAr
                  ? 'حماية بيانات الأطفال والتحقق من موافقة ولي الأمر قبل تفعيل المستشعرات'
                  : L('Verifiable parental consent required before activating sensors or cameras')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={isAr ? 'إغلاق نافذة موافقة ولي الأمر' : L('Close parental consent modal')}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 rounded-[12px] hover:bg-white/5 text-[#A7A7AD] hover:text-white transition-colors focus-visible:ring-3 focus-visible:ring-[#E4C766] focus:outline-none cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Security / Privacy Assurance Notice */}
        <div className="p-3.5 rounded-[16px] bg-[#08080A] border border-[#C9A227]/40 mb-4 flex items-start gap-3">
          <Lock className="w-5 h-5 text-[#E4C766] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs text-[#D6D3CB] leading-relaxed space-y-1">
            <p className="font-bold text-[#E4C766]">
              {isAr ? 'خصوصية فائقة بدون تخزين للصور أو الفيديو' : L('Zero-Storage On-Device Processing')}
            </p>
            <p>
              {isAr
                ? 'تتم معالجة ملامح الوجه وتتبع حركة العين والصوت بنسبة 100% داخل جهاز الطفل محلياً (Edge Computing). لا يتم إرسال أو تسجيل أي فيديو أو صور على أي خادم خارجي نهائياً.'
                : L('All facial landmark mesh tracking, eye-gaze coordinates, and vocal triggers are computed 100% on the local device. Raw video and camera streams are NEVER uploaded or stored on any server.')}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Guardian Identity Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="parent-full-name" className="block text-xs font-semibold text-[#D6D3CB] mb-1">
                {isAr ? 'اسم ولي الأمر / الوصي الكامل *' : L('Parent / Guardian Full Name *')}
              </label>
              <input
                id="parent-full-name"
                type="text"
                required
                value={parentName}
                onChange={(e) => setParentName(e.target.value)}
                placeholder={isAr ? 'مثال: أحمد محمد' : L('e.g., John Doe')}
                className="min-h-[48px] w-full px-4 py-2.5 rounded-[12px] bg-[#08080A] border border-[#2A1216] text-white focus:outline-none focus:border-[#C9A227]/40 text-sm focus-visible:ring-2 focus-visible:ring-[#C9A227]/40"
              />
            </div>
            <div>
              <label htmlFor="parent-verified-email" className="block text-xs font-semibold text-[#D6D3CB] mb-1">
                {isAr ? 'البريد الإلكتروني لولي الأمر *' : L('Parent Verified Email *')}
              </label>
              <input
                id="parent-verified-email"
                type="email"
                required
                value={parentEmail}
                onChange={(e) => setParentEmail(e.target.value)}
                placeholder={isAr ? 'parent@example.com' : L('parent@example.com')}
                className="min-h-[48px] w-full px-4 py-2.5 rounded-[12px] bg-[#08080A] border border-[#2A1216] text-white focus:outline-none focus:border-[#C9A227]/40 text-sm focus-visible:ring-2 focus-visible:ring-[#C9A227]/40"
              />
            </div>
          </div>

          <div>
            <span id="relationship-group-label" className="block text-xs font-semibold text-[#D6D3CB] mb-1">
              {isAr ? 'الصفة القانونية / صلة القرابة' : L('Legal Relationship')}
            </span>
            <div role="radiogroup" aria-labelledby="relationship-group-label" className="grid grid-cols-3 gap-2">
              {[
                { id: 'parent', labelAr: 'أب / أم', labelEn: 'Parent' },
                { id: 'legal_guardian', labelAr: 'وصي قانوني', labelEn: 'Guardian' },
                { id: 'specialist', labelAr: 'أخصائي معتمد', labelEn: 'Specialist' },
              ].map((item) => (
                <button
                  type="button"
                  role="radio"
                  aria-checked={relationship === item.id}
                  key={item.id}
                  onClick={() => setRelationship(item.id as any)}
                  className={`py-2 px-2.5 rounded-[12px] border text-center transition-all focus-visible:ring-2 focus-visible:ring-[#C9A227]/40 focus:outline-none ${
                    relationship === item.id
                      ? 'border-[#C9A227]/40 bg-[#C9A227] text-[#E4C766] font-bold'
                      : 'border-[#2A1216]/60 bg-[#08080A] text-[#A7A7AD] hover:text-white'
                  }`}
                >
                  {isAr ? item.labelAr : L(item.labelEn)}
                </button>
              ))}
            </div>
          </div>

          {/* Scopes Selection */}
          <div>
            <label className="block text-xs font-semibold text-[#D6D3CB] mb-2">
              {isAr ? 'صلاحيات الحساسات المعتمدة من ولي الأمر:' : L('Authorized Sensor Permissions:')}
            </label>
            <div className="space-y-2">
              <label className="flex items-center gap-2.5 p-2 rounded-[12px] bg-[#08080A] border border-[#2A1216]/60 cursor-pointer hover:border-[#C9A227]/40">
                <input
                  type="checkbox"
                  aria-label={isAr ? 'الكاميرا ومعالم الوجه' : L('Camera and facial landmarks')}
                  checked={allowCamera}
                  onChange={(e) => setAllowCamera(e.target.checked)}
                  className="rounded-[10px] text-[#E4C766] focus:ring-0 bg-[#08080A] border-[#2A1216]"
                />
                <Camera className="w-4 h-4 text-[#E4C766] shrink-0" />
                <span className="text-[#D6D3CB]">
                  {isAr
                    ? 'الكاميرا ومعالم الوجه (تتبع الإيماءات والرمش محلياً)'
                    : L('Camera & facial landmarks (on-device gesture tracking)')}
                </span>
              </label>

              <label className="flex items-center gap-2.5 p-2 rounded-[12px] bg-[#08080A] border border-[#2A1216]/60 cursor-pointer hover:border-[#C9A227]/40">
                <input
                  type="checkbox"
                  aria-label={isAr ? 'الميكروفون' : L('Microphone')}
                  checked={allowMic}
                  onChange={(e) => setAllowMic(e.target.checked)}
                  className="rounded-[10px] text-[#E4C766] focus:ring-0 bg-[#08080A] border-[#2A1216]"
                />
                <Mic className="w-4 h-4 text-[#E4C766] shrink-0" />
                <span className="text-[#D6D3CB]">
                  {isAr
                    ? 'الميكروفون (تحليل الترددات الصوتية والأصوات التكيفية)'
                    : L('Microphone (adaptive vocal sound frequency analysis)')}
                </span>
              </label>

              <label className="flex items-center gap-2.5 p-2 rounded-[12px] bg-[#08080A] border border-[#2A1216]/60 cursor-pointer hover:border-[#C9A227]/40">
                <input
                  type="checkbox"
                  aria-label={isAr ? 'تتبع حركة بؤبؤ العين والتثبيت' : L('Gaze tracking and dwell calibration')}
                  checked={allowGaze}
                  onChange={(e) => setAllowGaze(e.target.checked)}
                  className="rounded-[10px] text-[#E4C766] focus:ring-0 bg-[#08080A] border-[#2A1216]"
                />
                <Eye className="w-4 h-4 text-[#E4C766] shrink-0" />
                <span className="text-[#D6D3CB]">
                  {isAr
                    ? 'تتبع حركة بؤبؤ العين والتثبيت (Eye-Gaze Navigation)'
                    : L('Gaze tracking & dwell calibration (Eye-Gaze Navigation)')}
                </span>
              </label>

              <label className="flex items-center gap-2.5 p-2 rounded-[12px] bg-[#08080A] border border-[#2A1216]/60 cursor-pointer hover:border-[#C9A227]/40">
                <input
                  type="checkbox"
                  aria-label={isAr ? 'المساعد التعليمي التكيفي بالذكاء الاصطناعي' : L('Adaptive educational tutoring with AI models')}
                  checked={allowAi}
                  onChange={(e) => setAllowAi(e.target.checked)}
                  className="rounded-[10px] text-[#E4C766] focus:ring-0 bg-[#08080A] border-[#2A1216]"
                />
                <Sparkles className="w-4 h-4 text-[#E4C766] shrink-0" />
                <span className="text-[#D6D3CB]">
                  {isAr
                    ? 'المساعد التعليمي التكيفي بالذكاء الاصطناعي'
                    : L('Adaptive educational tutoring with AI models')}
                </span>
              </label>
            </div>
          </div>

          {/* Legal Acknowledgement Checkbox */}
          <div className="pt-2">
            <label className="flex items-start gap-2.5 p-3 rounded-[12px] bg-[#C9A227] border border-[#C9A227]/40 cursor-pointer">
              <input
                type="checkbox"
                required
                aria-label={isAr ? 'الموافقة على شروط معالجة البيانات وسياسة الخصوصية' : L('Agreement to data processing terms and privacy policy')}
                checked={agreedToTerms}
                onChange={(e) => setAgreedToTerms(e.target.checked)}
                className="mt-0.5 rounded-[10px] text-[#E4C766] focus:ring-0 bg-[#08080A] border-[#2A1216]"
              />
              <span className="text-xs text-[#E4C766]/90 leading-relaxed">
                {isAr
                  ? 'أقر بصفتي ولي الأمر/الوصي القانوني بموافقتي الصريحة والمستنيرة على استخدام الطالب للأدوات المحددة، وعلمي بأن البيانات الحيوية لا تُخزن ولا تُشارك مع أي طرف خارجي.'
                  : L('I confirm that as parent/guardian, I provide informed verifiable consent for the child to use the authorized assistive tools, understanding that biometric sensor data remains strictly local.')}
              </span>
            </label>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#2A1216]/60">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[48px] px-4 py-2.5 rounded-[12px] border border-[#2A1216] text-[#D6D3CB] hover:bg-white/5 font-semibold transition-all text-sm focus-visible:ring-2 focus-visible:ring-[#C9A227]/40 focus:outline-none"
            >
              {isAr ? 'إلغاء' : L('Cancel')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !agreedToTerms}
              className="min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white font-black text-sm flex items-center gap-2 shadow-lg shadow-[#C9A227] disabled:opacity-50 disabled:cursor-not-allowed transition-all focus-visible:ring-2 focus-visible:ring-[#C9A227]/40 focus:outline-none"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>
                {isSubmitting
                  ? (isAr ? 'جاري التوثيق...' : L('Recording...'))
                  : (isAr ? 'تأكيد الموافقة وتفعيل الأدوات' : L('Authorize & Unlock'))}
              </span>
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
