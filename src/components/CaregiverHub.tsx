import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Shield,
  Heart,
  Users,
  Download,
  Upload,
  CheckCircle2,
  Phone,
  MessageCircle,
  ArrowLeft,
  Settings,
  Activity,
  Eye,
  Mic,
  Brain,
  FileJson,
  Flame,
  Smile,
  Frown,
  Meh,
  Clock,
  Sparkles,
  Lightbulb,
  TrendingUp,
  BarChart2,
  Printer,
  ShieldCheck,
  Pencil
} from 'lucide-react';
import { UserProfile, SensoryEmotionLog } from '../types';
import { EmergencyContact } from '../lib/contacts';
import { decryptVisionMemory } from '../lib/userCryptoEngine';
import { loadContacts, saveContacts, syncContactsToCloud, restoreContactsFromCloud, sendWhatsAppMessage, isValidContactPhone } from '../lib/contacts';
import {
  listenPendingCaregiverRequests,
  approveCaregiverLinkRequest,
  rejectCaregiverLinkRequest,
  revokeSpecificCaregiverAccess,
  CaregiverLinkRequest,
} from '../lib/caregiverLinking';
import {
  getRecentSensoryLogs,
  loadVisualSchedule,
  analyzeSensoryPatterns,
  VisualScheduleItem,
  SensoryPatternAnalysis,
} from '../lib/neurodiversityEngine';
import { isArabicLocale, L } from '../lib/translations';
import { toast } from './Toast';

interface CaregiverHubProps {
  profile: UserProfile;
  onNavigateBack?: () => void;
  setProfile?: (profile: UserProfile) => void;
  onOpenPassport?: () => void;
  isDarkMode?: boolean;
}

export default function CaregiverHub({ profile, onNavigateBack, setProfile, onOpenPassport, isDarkMode = true }: CaregiverHubProps) {
  const lang = profile.language || 'Arabic';
  const isAr = isArabicLocale(lang);
  const isFr = lang === 'French';

  const [contacts, setContacts] = useState<EmergencyContact[]>(loadContacts);
  // Caregiver number editing + third-party consent: a caregiver's phone is
  // THEIR personal data, so saving a number requires the user to confirm the
  // caregiver agreed to receive the number and the emergency location.
  const [editingContact, setEditingContact] = useState<EmergencyContact | null>(null);
  const [editingPhone, setEditingPhone] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);

  const openEditContact = (c: EmergencyContact) => {
    setEditingContact(c);
    setEditingPhone(c.phone || '');
    setConsentChecked(Boolean(c.consentConfirmedAt));
  };

  const handleSaveContactPhone = async () => {
    if (!editingContact) return;
    const phone = editingPhone.trim();
    if (phone && !isValidContactPhone(phone)) {
      toast.error(t('Please enter a valid phone number with country code', 'اكتب الرقم صحيح بكود الدولة'));
      return;
    }
    // Public emergency lines (like 123 ambulance) need no consent; personal
    // numbers always do.
    const isPublicLine = /^\d{3}$/.test(phone);
    if (phone && !isPublicLine && !consentChecked) {
      toast.warning(t('Please confirm the caregiver agreed to share their number', 'لازم تتأكد إن المرافق موافق على تسجيل رقمه'));
      return;
    }
    const updated = contacts.map((c) =>
      c.id === editingContact.id
        ? {
            ...c,
            phone,
            consentConfirmedAt: phone && !isPublicLine ? new Date().toISOString() : undefined,
          }
        : c
    );
    setContacts(updated);
    saveContacts(updated);
    if (profile.uid) void syncContactsToCloud(profile.uid, updated);
    setEditingContact(null);
    toast.success(
      phone
        ? t('Number saved. You can remove it anytime from here.', 'الرقم اتسجل. تقدر تمسحه من هنا في أي وقت.')
        : t('Number removed.', 'الرقم اتمسح.')
    );
  };
  const [sensoryLogs, setSensoryLogs] = useState<SensoryEmotionLog[]>([]);
  const [schedule, setSchedule] = useState<VisualScheduleItem[]>([]);

  useEffect(() => {
    if (!profile.uid) return;
    restoreContactsFromCloud(profile.uid).then(setContacts);
    getRecentSensoryLogs(profile.uid, 50).then(setSensoryLogs);
    loadVisualSchedule(profile.uid).then(setSchedule);
  }, [profile.uid]);

  // Compute Clinical ABA & OT Sensory Pattern Analytics
  const patternAnalysis: SensoryPatternAnalysis = useMemo(
    () => analyzeSensoryPatterns(sensoryLogs, schedule),
    [sensoryLogs, schedule]
  );

  // Pending "someone wants to link as your parent/caregiver" requests
  const [pendingLinkRequests, setPendingLinkRequests] = useState<CaregiverLinkRequest[]>([]);
  useEffect(() => {
    if (!profile.uid) return;
    const unsubscribe = listenPendingCaregiverRequests(profile.uid, setPendingLinkRequests);
    return unsubscribe;
  }, [profile.uid]);

  const linkedCaregivers = profile.linkedCaregivers || [];

  const handleApproveLink = async (req: CaregiverLinkRequest) => {
    if (!profile.uid) return;
    try {
      await approveCaregiverLinkRequest(profile.uid, req.parentUid, req.parentName, req.parentEmail);
      if (setProfile) {
        const already = linkedCaregivers.some((c) => c.uid === req.parentUid);
        setProfile({
          ...profile,
          linkedParentUid: profile.linkedParentUid || req.parentUid,
          authorizedParentUids: [...(profile.authorizedParentUids || []), req.parentUid],
          linkedCaregivers: already
            ? linkedCaregivers
            : [...linkedCaregivers, { uid: req.parentUid, name: req.parentName, email: req.parentEmail, linkedAt: Date.now() }],
        });
      }
      toast.success(isAr ? 'تم قبول الطلب' : isFr ? 'Demande approuvée' : 'Request approved');
    } catch {
      toast.error(isAr ? 'حصل خطأ، حاول تاني' : isFr ? 'Une erreur est survenue' : 'Something went wrong');
    }
  };

  const handleRejectLink = async (parentUid: string) => {
    if (!profile.uid) return;
    try {
      await rejectCaregiverLinkRequest(profile.uid, parentUid);
    } catch {
      toast.error(isAr ? 'حصل خطأ، حاول تاني' : isFr ? 'Une erreur est survenue' : 'Something went wrong');
    }
  };

  const handleRevokeCaregiver = async (caregiverUid: string) => {
    if (!profile.uid) return;
    try {
      await revokeSpecificCaregiverAccess(profile.uid, caregiverUid, linkedCaregivers);
      if (setProfile) {
        const remaining = linkedCaregivers.filter((c) => c.uid !== caregiverUid);
        setProfile({
          ...profile,
          linkedParentUid: profile.linkedParentUid === caregiverUid ? (remaining[0]?.uid || '') : profile.linkedParentUid,
          authorizedParentUids: (profile.authorizedParentUids || []).filter((u) => u !== caregiverUid),
          linkedCaregivers: remaining,
        });
      }
      toast.success(isAr ? 'تم إلغاء الربط' : isFr ? 'Accès révoqué' : 'Access revoked');
    } catch {
      toast.error(isAr ? 'حصل خطأ، حاول تاني' : isFr ? 'Une erreur est survenue' : 'Something went wrong');
    }
  };
  const t = (en: string, ar: string, fr?: string) => {
    if (isAr) return ar;
    if (isFr && fr) return fr;
    return en;
  };

  // Export Accessibility Profile JSON
  const handleExportConfig = async () => {
    // Vision memories may be stored AES-GCM encrypted; export them readable.
    let exportableMemories = profile.visionMemories;
    try {
      if (profile.visionMemories?.length) {
        exportableMemories = (
          await Promise.all(profile.visionMemories.map((m) => decryptVisionMemory(m, profile.uid)))
        ).filter((m): m is NonNullable<typeof m> => !!m);
      }
    } catch (err) {
      console.error('Failed to decrypt vision memories for export:', err);
    }
    const backup = {
      uid: profile.uid,
      name: profile.name,
      language: profile.language,
      accessibilityMode: profile.accessibilityMode,
      accessibilityPassport: profile.accessibilityPassport,
      visionMemories: exportableMemories,
      contacts: loadContacts(),
      sensoryLogs: sensoryLogs,
      exportedAt: new Date().toISOString(),
      version: 'Rafiqi-Access-2.0',
    };

    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rafiqi-access-profile-${profile.name || 'user'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(t('Profile exported successfully', 'تم تصدير ملف الإعدادات بنجاح'));
  };


  // Print / Export Weekly Clinical Summary for ABA & Speech Therapists
  const handlePrintWeeklyClinicalReport = () => {
    const printWindow = window.open('', '_blank', 'width=900,height=800');
    if (!printWindow) {
      toast.error(t('Please allow popups to open the clinical report', 'يرجى السماح بالنوافذ المنبثقة لفتح التقرير السريري'));
      return;
    }

    const reportDate = new Date().toLocaleDateString(isAr ? 'ar-EG' : 'en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const studentName = profile.name || (isAr ? 'الطالب' : L('Student'));
    const totalEpisodes = patternAnalysis.totalMeltdowns;
    const topTriggerText = patternAnalysis.topTriggers.length > 0
      ? patternAnalysis.topTriggers.map((tr) => `${tr.trigger} (${tr.count}x - ${tr.percentage}%)`).join(', ')
      : (isAr ? 'لا توجد مثيرات متكررة مسجلة' : L('No recurring triggers logged'));

    const recommendation = isAr
      ? patternAnalysis.scheduleCorrelation?.clinicalRecommendation || 'الاستمرار في مراقبة الروتين اليومي وتقديم فترات استراحة منتظمة.'
      : patternAnalysis.scheduleCorrelation?.clinicalRecommendationEn || 'Maintain daily predictability routine and proactive sensory breaks.';

    const tableRows = sensoryLogs.slice(0, 20).map((l) => `
      <tr style="border-bottom: 1px solid #E4C766;">
        <td style="padding: 8px 12px; font-family: monospace;">${new Date(l.timestamp).toLocaleString(isAr ? 'ar-EG' : 'en-US')}</td>
        <td style="padding: 8px 12px; font-weight: bold; color: ${l.intensity >= 4 ? '#e11d48' : '#232327'};">${l.intensity}/5 (${l.level})</td>
        <td style="padding: 8px 12px;">${l.sensoryTrigger || (isAr ? 'غير محدد' : L('Not specified'))}</td>
        <td style="padding: 8px 12px;">${l.comfortActivityUsed || (isAr ? 'لم يُطلب' : L('None'))}</td>
      </tr>
    `).join('');

    const htmlContent = `
      <!DOCTYPE html>
      <html dir="${isAr ? 'rtl' : 'ltr'}" lang="${isAr ? 'ar' : 'en'}">
      <head>
        <meta charset="utf-8" />
        <title>Rafiqi Clinical ABA & Sensory Report - ${studentName}</title>
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            color: #1A1A1F;
            background: #ffffff;
            margin: 0;
            padding: 24px;
            font-size: 13px;
            line-height: 1.5;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 2px solid #E4C766;
            padding-bottom: 16px;
            margin-bottom: 20px;
          }
          .badge {
            background: #E4C766;
            color: #B08F1F;
            border: 1px solid #E4C766;
            padding: 4px 8px;
            border-radius: 6px;
            font-size: 11px;
            font-weight: bold;
          }
          .metric-card {
            background: #F4F1EA;
            border: 1px solid #E4C766;
            border-radius: 8px;
            padding: 12px;
            margin-bottom: 16px;
          }
          .grid {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 12px;
            margin-bottom: 16px;
          }
          .stat-box {
            background: #E4C766;
            border-radius: 8px;
            padding: 10px;
            text-align: center;
          }
          .stat-box .num {
            font-size: 20px;
            font-weight: 800;
            color: #232327;
          }
          .stat-box .lbl {
            font-size: 11px;
            color: #6E6E75;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 12px;
            font-size: 12px;
          }
          th {
            background: #E4C766;
            padding: 8px 12px;
            text-align: ${isAr ? 'right' : 'left'};
            border-bottom: 2px solid #D6D3CB;
            font-weight: bold;
          }
          .recommendation-box {
            background: #E4C766;
            border-${isAr ? 'right' : 'left'}: 4px solid #E4C766;
            padding: 12px;
            border-radius: 6px;
            margin-bottom: 20px;
          }
          .footer-sign {
            margin-top: 36px;
            padding-top: 16px;
            border-top: 1px dashed #D6D3CB;
            display: flex;
            justify-content: space-between;
          }
          .sign-field {
            border-bottom: 1px solid #6E6E75;
            height: 40px;
            margin-top: 8px;
          }
          @media print {
            body { padding: 0; }
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 style="margin: 0; font-size: 20px; color: #1A1A1F;">Rafiqi Assistive Platform • Clinical ABA & Sensory Progress Report</h1>
            <p style="margin: 4px 0 0 0; color: #6E6E75; font-size: 12px;">
              ${isAr ? 'تقرير تحليلي سريري لجلسات التكامل الحسي والتواصل البديل والمعزز (AAC)' : L('Clinical ABA, SLP & Occupational Therapy Progress Summary')}
            </p>
          </div>
          <div style="text-align: ${isAr ? 'left' : 'right'};">
            <span class="badge">Rafiqi Protocol v2.4</span>
            <div style="font-size: 11px; color: #6E6E75; margin-top: 4px;">${reportDate}</div>
          </div>
        </div>

        <div class="metric-card">
          <table style="margin: 0;">
            <tr>
              <td><strong>${isAr ? 'اسم الطالب:' : L('Student Name:')}</strong> ${studentName}</td>
              <td><strong>${isAr ? 'معرف الملف:' : L('Profile UID:')}</strong> ${profile.uid ? profile.uid.substring(0, 12) + '...' : 'Local'}</td>
              <td><strong>${isAr ? 'إجمالي السجلات:' : L('Total Logs:')}</strong> ${sensoryLogs.length}</td>
            </tr>
          </table>
        </div>

        <div class="grid">
          <div class="stat-box">
            <div class="num">${totalEpisodes}</div>
            <div class="lbl">${isAr ? 'نوبات الضغط الشديد / Meltdowns' : L('High Overload / Meltdowns')}</div>
          </div>
          <div class="stat-box">
            <div class="num">${patternAnalysis.timeOfDayDistribution.morning}</div>
            <div class="lbl">${isAr ? 'فترة الصباح (06:00 - 12:00)' : L('Morning Window')}</div>
          </div>
          <div class="stat-box">
            <div class="num">${patternAnalysis.timeOfDayDistribution.afternoon}</div>
            <div class="lbl">${isAr ? 'بعد الظهر (12:00 - 17:00)' : L('Afternoon Window')}</div>
          </div>
          <div class="stat-box">
            <div class="num">${patternAnalysis.timeOfDayDistribution.evening + patternAnalysis.timeOfDayDistribution.night}</div>
            <div class="lbl">${isAr ? 'المساء والليل' : L('Evening & Night')}</div>
          </div>
        </div>

        <div class="recommendation-box">
          <h4 style="margin: 0 0 6px 0; color: #1A1A1F; font-size: 13px;">
            ${isAr ? 'توصيات التحليل السلوكي التطبيقي (ABA) والتكامل الحسي (OT):' : L('ABA & Sensory Diet Clinical Recommendations:')}
          </h4>
          <p style="margin: 0; color: #1A1A1F; font-size: 12px; line-height: 1.6;">
            ${recommendation}
          </p>
          <p style="margin: 6px 0 0 0; font-size: 11px; color: #B08F1F;">
            <strong>${isAr ? 'أبرز المثيرات المسجلة:' : L('Top Recurring Triggers:')}</strong> ${topTriggerText}
          </p>
        </div>

        <h4 style="margin: 16px 0 8px 0; font-size: 13px; color: #1A1A1F;">
          ${isAr ? 'سجل الرصد الحسي الحديث (آخر 20 رصد):' : L('Recent Sensory Baseline Records (Last 20 Logs):')}
        </h4>
        <table>
          <thead>
            <tr>
              <th>${isAr ? 'التاريخ والوقت' : L('Date / Time')}</th>
              <th>${isAr ? 'المستوى والشدة' : L('Level & Intensity')}</th>
              <th>${isAr ? 'المثير الحسي المرصود' : L('Observed Sensory Trigger')}</th>
              <th>${isAr ? 'تدخل التهدئة المستخدم' : L('Intervention Applied')}</th>
            </tr>
          </thead>
          <tbody>
            ${tableRows || `<tr><td colspan="4" style="text-align: center; padding: 12px; color: #A7A7AD;">${isAr ? 'لا توجد سجلات مسجلة' : L('No records logged')}</td></tr>`}
          </tbody>
        </table>

        <div class="footer-sign">
          <div style="width: 48%;">
            <div style="font-size: 11px; color: #6E6E75;">${isAr ? 'اعتماد أخصائي التخاطب / التحليل السلوكي (SLP / BCBA):' : L('Therapist / BCBA Sign-off:')}</div>
            <div class="sign-field"></div>
            <div style="font-size: 10px; color: #A7A7AD; margin-top: 4px;">${isAr ? 'التوقيع والتاريخ' : L('Signature & Date')}</div>
          </div>
          <div style="width: 48%;">
            <div style="font-size: 11px; color: #6E6E75;">${isAr ? 'ملاحظات الجلسة القادمة:' : L('Notes for Next Session:')}</div>
            <div class="sign-field"></div>
            <div style="font-size: 10px; color: #A7A7AD; margin-top: 4px;">${isAr ? 'ملاحظات إضافية' : L('Additional Observations')}</div>
          </div>
        </div>

        <div class="no-print" style="margin-top: 24px; text-align: center;">
          <button onclick="window.print()" style="background: #E4C766; color: white; border: none; padding: 10px 24px; font-size: 13px; font-weight: bold; border-radius: 8px; cursor: pointer;">
            ${isAr ? '🖨️ طباعة التقرير أو حفظ كملف PDF' : L('🖨️ Print Report or Save as PDF')}
          </button>
        </div>
      </body>
      </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 450);
  };

  const latestSensory = sensoryLogs[0];

  return (
    <div className={`rf-field-page flex-1 flex flex-col h-full overflow-y-auto p-4 sm:p-6 transition-colors duration-300 text-white`} dir={isAr ? 'rtl' : 'ltr'}>
      {/* Header */}
      <header className={`pb-4 border-b flex items-center justify-between gap-3 mb-6 flex-wrap transition-colors duration-300 ${
        isDarkMode ? 'border-[#2A1216]/60' : 'border-[#C9A227]/40'
      }`}>
        <div className="flex items-center gap-2.5">
          {onNavigateBack && (
            <button
              onClick={onNavigateBack}
              aria-label={t('Back', 'رجوع', 'Retour')}
              className={`min-w-[44px] min-h-[44px] p-2.5 rounded-[12px] border transition-all flex items-center justify-center cursor-pointer ${
                isDarkMode
                  ? 'bg-[#08080A] hover:bg-[#141419] text-[#D6D3CB] hover:text-white border-[#2A1216]/50'
                  : 'bg-[#C9A227]/10 hover:bg-[#C9A227]/10 text-[#3A3A40] hover:text-[#08080A] border-[#C9A227]/40'
              }`}
            >
              <ArrowLeft className={`w-5 h-5 ${isAr ? 'rotate-180' : ''}`} />
            </button>
          )}
          <div className="flex items-center gap-2">
            <div className={`w-10 h-10 rounded-[16px] border flex items-center justify-center shadow-lg ${
              isDarkMode
                ? 'bg-[#C9A227] border-[#C9A227]/40 text-[#E4C766] shadow-[#C9A227]'
                : 'bg-[#C9A227]/10 border-[#C9A227]/40 text-[#C9A227] shadow-[#C9A227]'
            }`}>
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h1 className={`font-black text-sm sm:text-base leading-tight ${isDarkMode ? 'text-white' : 'text-[#08080A]'}`}>
                {t('Caregiver & Specialist Command Hub', 'لوحة تحكم المرافق والمختص الطبي', 'Centre Accompagnant & Spécialiste')}
              </h1>
              <p className={`hidden sm:block text-xs ${isDarkMode ? 'text-[#A7A7AD]' : 'text-[#6E6E75]'}`}>
                {t('Telemetry, safety controls, sensory pattern analytics and clinical insights', 'متابعة المؤشرات الحيوية، التحليل السريري للأنماط الحسية وجواز الوصول')}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onOpenPassport && (
            <button
              onClick={onOpenPassport}
              className="min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-[#C9A227] active:scale-95 transition-all cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-white" />
              <span>{t('Accessibility Passport', 'جواز السفر الميسر', 'Passeport Accessibilité')}</span>
            </button>
          )}
          <button
            onClick={() => {
              window.location.hash = '#parent';
            }}
            className="min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#2A1216]/60 hover:bg-[#831843]/60 text-[#E4C766] border border-[#E4C766]/40 font-bold text-xs flex items-center gap-2 shadow-lg shadow-[#2D0B16]/50 active:scale-95 transition-all cursor-pointer"
          >
            <Heart className="w-4 h-4 text-[#E4C766]" />
            <span>{t('Parent Intelligence & Growth', 'بوابة ولي الأمر والنمو الإدراكي', 'Portail Parental & Croissance')}</span>
          </button>
        </div>
      </header>

      {/* Main Grid Content */}
      <div className="max-w-5xl mx-auto w-full space-y-6">
        {/* Pending Caregiver Link Requests */}
        {pendingLinkRequests.length > 0 && (
          <div className="p-4 rounded-[16px] bg-[#C9A227] border border-[#C9A227]/40 shadow-lg space-y-3">
            <div className="flex items-center gap-2 text-[#E4C766] font-bold text-sm">
              <Shield className="w-5 h-5" />
              <span>
                {t('Caregiver access requests', 'طلبات ربط مرافق/ولي أمر', "Demandes de liaison d'accompagnant")}
              </span>
            </div>
            {pendingLinkRequests.map((req) => (
              <div
                key={req.parentUid}
                className="p-3.5 rounded-[16px] bg-[#08080A] border border-[#2A1216]/50 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-bold text-sm text-white truncate">{req.parentName}</div>
                  <div className="text-xs text-[#A7A7AD] truncate">
                    {t(
                      'wants to view your progress and accessibility settings',
                      'عايز يشوف تقدمك وإعدادات الوصول الميسر بتاعتك',
                      'souhaite voir vos progrès et vos réglages d\'accessibilité'
                    )}
                    {req.parentEmail ? ` · ${req.parentEmail}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleRejectLink(req.parentUid)}
                    className="min-h-[40px] px-3.5 py-2 rounded-[12px] bg-[#141419] hover:bg-[#C43D4D] text-[#D6D3CB] hover:text-[#E58F99] text-xs font-bold transition-colors cursor-pointer"
                  >
                    {t('Decline', 'رفض', 'Refuser')}
                  </button>
                  <button
                    onClick={() => handleApproveLink(req)}
                    className="min-h-[40px] px-3.5 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#C9A227] text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    {t('Approve', 'موافقة', 'Approuver')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Linked Caregivers */}
        {linkedCaregivers.length > 0 && (
          <div className="p-4 rounded-[16px] bg-[#08080A] border border-[#2A1216]/50 shadow-lg space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#D6D3CB] font-bold text-sm">
                <Users className="w-5 h-5 text-[#E4C766]" />
                <span>
                  {t('Linked caregivers & specialists', 'المرافقين والمختصين المرتبطين', 'Accompagnants et spécialistes liés')}
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-black bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40">
                {linkedCaregivers.length}
              </span>
            </div>
            {linkedCaregivers.map((c) => (
              <div
                key={c.uid}
                className="p-3.5 rounded-[16px] bg-[#0C0C0F] border border-[#2A1216]/60 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-bold text-sm text-white truncate">{c.name}</div>
                  <div className="text-xs text-[#A7A7AD] truncate">
                    {c.email}
                    {c.uid === profile.linkedParentUid ? ` · ${t('Primary', 'أساسي', 'Principal')}` : ''}
                  </div>
                </div>
                <button
                  onClick={() => handleRevokeCaregiver(c.uid)}
                  className="min-h-[40px] px-3.5 py-2 rounded-[12px] bg-[#141419] hover:bg-[#C43D4D] text-[#D6D3CB] hover:text-[#E58F99] text-xs font-bold transition-colors shrink-0 cursor-pointer"
                >
                  {t('Remove access', 'إلغاء الوصول', 'Retirer')}
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Status Telemetry Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5">
          {/* Vision Telemetry */}
          <div className="p-4 rounded-[16px] bg-[#08080A] border border-[#2A1216]/50 flex items-center gap-3.5 shadow-lg">
            <div className="w-11 h-11 rounded-[16px] bg-[#C9A227] border border-[#C9A227]/40 flex items-center justify-center text-[#E4C766] shrink-0">
              <Eye className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs text-[#A7A7AD] font-bold uppercase">{t('Visual Memories', 'ذاكرة الأشخاص والأشياء')}</div>
              <div className="text-xl font-black text-white">{profile.visionMemories?.length || 0} {t('Items', 'عنصر')}</div>
            </div>
          </div>

          {/* Sensory Regulation Telemetry */}
          <div className="p-4 rounded-[16px] bg-[#08080A] border border-[#2A1216]/50 flex items-center gap-3.5 shadow-lg">
            <div className="w-11 h-11 rounded-[16px] bg-[#C9A227] border border-[#C9A227]/40 flex items-center justify-center text-[#E4C766] shrink-0">
              <Activity className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs text-[#A7A7AD] font-bold uppercase">{t('Sensory State', 'الحالة والضغط الحسي')}</div>
              <div className="text-base font-black text-white flex items-center gap-1.5">
                <span>{latestSensory ? `${latestSensory.intensity}/5` : 'هادئ'}</span>
                <span className="text-xs text-[#E4C766] font-normal truncate">
                  ({latestSensory ? latestSensory.level : 'Calm'})
                </span>
              </div>
            </div>
          </div>

          {/* Contacts Telemetry */}
          <div className="p-4 rounded-[16px] bg-[#08080A] border border-[#2A1216]/50 flex items-center gap-3.5 shadow-lg">
            <div className="w-11 h-11 rounded-[16px] bg-[#C43D4D] border border-[#C43D4D] flex items-center justify-center text-[#E58F99] shrink-0">
              <Phone className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs text-[#A7A7AD] font-bold uppercase">{t('Emergency Contacts', 'أرقام الطوارئ')}</div>
              <div className="text-xl font-black text-white">{contacts.length} {t('Saved', 'مسجل')}</div>
            </div>
          </div>
        </div>

        {/* ── CLINICAL ABA & OT SENSORY PATTERN ANALYTICS ── */}
        <div className="p-5 sm:p-6 rounded-[16px] bg-[#08080A] border border-[#2A1216]/50 space-y-5 shadow-2xl">
          <div className="flex items-center justify-between flex-wrap gap-2 border-b border-[#2A1216]/60 pb-3">
            <div className="flex items-center gap-2">
              <div className="w-10 h-10 rounded-[16px] bg-[#C9A227] border border-[#C9A227]/40 flex items-center justify-center text-[#E4C766] shadow-md">
                <BarChart2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-base text-white flex items-center gap-2">
                  <span>{t('Clinical Sensory & Meltdown Analytics (ABA / OT)', 'التحليل السريري للأنماط ونوبات الضغط الحسي (ABA / OT)')}</span>
                  <span className="text-xs px-2.5 py-1 rounded-full bg-[#141419] border border-[#C9A227]/40 text-[#E4C766] font-normal">
                    {patternAnalysis.totalMeltdowns} {t('Episodes Tracked', 'نوبة مرصودة')}
                  </span>
                </h3>
                <p className="text-xs text-[#A7A7AD]">
                  {t('Pattern detection to guide speech-language & behavioral therapy adaptations', 'اكتشاف الأنماط المتكررة لمساعدة أخصائي السلوك والتخاطب في ضبط خطة التدخل')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs font-mono text-[#A7A7AD] flex-wrap">
              <div className="flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#E4C766]" />
                <span>{t('Peak Overload Window:', 'ذروة نوبات الضغط:')} <strong className="text-[#E4C766] font-bold">{isAr ? patternAnalysis.peakTimeWindow : L(patternAnalysis.peakTimeWindowEn)}</strong></span>
              </div>
              <button
                onClick={handlePrintWeeklyClinicalReport}
                className="min-h-[40px] px-3.5 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#C9A227] text-[#E4C766] hover:text-white border border-[#C9A227]/40 text-xs font-bold flex items-center gap-1.5 transition-all shadow-md active:scale-95 cursor-pointer"
                title={t('Print Clinical Summary for SLP / ABA Therapist', 'طباعة التقرير السريري لأخصائي التخاطب والسلوك')}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t('Print Clinical Report', 'طباعة تقرير الجلسة (ABA / SLP)')}</span>
              </button>
            </div>
          </div>

          {/* ABA Routine Correlation Alert Banner */}
          {patternAnalysis.scheduleCorrelation && (
            <div className="p-4 rounded-[16px] bg-[#C9A227]/15 border border-[#C9A227]/40 space-y-1.5 shadow-lg">
              <div className="flex items-center gap-2 text-[#E4C766] font-bold text-xs">
                <Lightbulb className="w-4 h-4 text-[#E4C766]" />
                <span>{t('Actionable Clinical Insight & Routine Correlation:', 'اكتشاف ارتباط سريري بالروتين اليومي (ABA Insight):')}</span>
              </div>
              <p className="text-xs text-[#D6D3CB] leading-relaxed font-medium">
                {isAr ? patternAnalysis.scheduleCorrelation.clinicalRecommendation : L(patternAnalysis.scheduleCorrelation.clinicalRecommendationEn)}
              </p>
            </div>
          )}

          {/* Distribution & Triggers Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Time of Day Distribution */}
            <div className="p-4 rounded-[16px] bg-[#0C0C0F] border border-[#2A1216]/60 space-y-3">
              <h4 className="font-bold text-xs text-[#D6D3CB] flex items-center justify-between">
                <span>{t('Meltdown Time-of-Day Distribution:', 'توزيع النوبات خلال ساعات اليوم:')}</span>
                <span className="text-xs text-[#A7A7AD] font-normal">{patternAnalysis.totalMeltdowns} {t('Total', 'إجمالي')}</span>
              </h4>

              <div className="space-y-2 text-xs">
                {[
                  { label: t('Morning (06:00 - 12:00)', 'الصباح (06:00 - 12:00)'), count: patternAnalysis.timeOfDayDistribution.morning, color: 'bg-[#C9A227]' },
                  { label: t('Afternoon (12:00 - 17:00)', 'بعد الظهر (12:00 - 17:00)'), count: patternAnalysis.timeOfDayDistribution.afternoon, color: 'bg-[#C43D4D]' },
                  { label: t('Evening (17:00 - 22:00)', 'المساء (17:00 - 22:00)'), count: patternAnalysis.timeOfDayDistribution.evening, color: 'bg-[#C9A227]' },
                  { label: t('Night (22:00 - 06:00)', 'الليل (22:00 - 06:00)'), count: patternAnalysis.timeOfDayDistribution.night, color: 'bg-[#C9A227]' },
                ].map((item, idx) => {
                  const pct = patternAnalysis.totalMeltdowns > 0 ? Math.round((item.count / patternAnalysis.totalMeltdowns) * 100) : 0;
                  return (
                    <div key={idx} className="space-y-1">
                      <div className="flex justify-between text-xs text-[#A7A7AD]">
                        <span>{item.label}</span>
                        <span className="font-mono font-bold text-[#D6D3CB]">{item.count} ({pct}%)</span>
                      </div>
                      <div className="h-2 w-full bg-[#08080A] rounded-full overflow-hidden">
                        <div className={`h-full ${item.color} rounded-full transition-all duration-500`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Top Triggers */}
            <div className="p-4 rounded-[16px] bg-[#0C0C0F] border border-[#2A1216]/60 space-y-3">
              <h4 className="font-bold text-xs text-[#D6D3CB] flex items-center justify-between">
                <span>{t('Most Frequent Sensory Triggers:', 'أبرز المثيرات الحسية المتكررة:')}</span>
                <span className="text-xs text-[#A7A7AD] font-normal">{patternAnalysis.topTriggers.length} {t('Identified', 'محددة')}</span>
              </h4>

              {patternAnalysis.topTriggers.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#6E6E75]">
                  {t('No high-intensity sensory triggers recorded yet.', 'لا توجد مثيرات حسية مرتفعة مسجلة حتى الآن.')}
                </div>
              ) : (
                <div className="space-y-2 text-xs">
                  {patternAnalysis.topTriggers.map((tr, idx) => (
                    <div key={idx} className="space-y-1">
                      <div className="flex justify-between text-xs text-[#D6D3CB]">
                        <span className="truncate">{tr.trigger}</span>
                        <span className="font-mono font-bold text-[#E58F99] shrink-0">{tr.count}x ({tr.percentage}%)</span>
                      </div>
                      <div className="h-2 w-full bg-[#08080A] rounded-full overflow-hidden">
                        <div className="h-full bg-[#C43D4D] rounded-full transition-all duration-500" style={{ width: `${tr.percentage}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Registered Emergency Contacts */}
        <div className="p-5 rounded-[16px] bg-[#08080A] border border-[#2A1216]/50 space-y-4 shadow-xl">
          <div>
            <h3 className="font-black text-base flex items-center gap-2 text-white">
              <Phone className="w-5 h-5 text-[#E58F99]" />
              <span>{t('Emergency Contacts', 'أرقام الطوارئ')}</span>
            </h3>
            <p className="text-xs text-[#A7A7AD] mt-0.5">
              {t('The people Rafiqi alerts when a meltdown or an urgent state is logged.', 'الأشخاص اللي رفيقي ينبههم لما تتسجل حالة انفجار حسي أو حالة عاجلة.')}
            </p>
          </div>

          <p className="text-xs leading-relaxed text-[#A7A7AD] bg-[#0C0C0F] border border-[#2A1216]/40 rounded-[12px] p-3">
            {t(
              'A caregiver\'s number is their personal data: in an emergency, their number and your location are sent to them. Only save a number after the person agrees, and you can delete it anytime.',
              'رقم المرافق بيانات شخصية بتاعته: وقت الطوارئ رقمه وموقعك بيتبعتوا له. سجّل الرقم بس بعد ما يوافق، وتقدر تمسحه في أي وقت.'
            )}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 pt-2">
            {contacts.map((c) => (
              <div key={c.id} className="p-3.5 rounded-[16px] bg-[#0C0C0F] border border-[#2A1216]/60 flex items-center justify-between">
                <div>
                  <div className="font-bold text-xs text-white flex items-center gap-1.5">
                    <span>{isAr ? (c.nameAr || c.nameEn) : L(c.nameEn)}</span>
                    {c.isPrimaryEmergency && <span className="text-xs px-1.5 py-0.5 rounded-full bg-[#C43D4D] text-[#E58F99] font-bold">{t('Primary', 'أساسي')}</span>}
                  </div>
                  <div className="text-xs text-[#A7A7AD] font-mono mt-0.5">{c.phone || t('No number', 'بدون رقم')}</div>
                </div>
                <div className="flex items-center gap-1.5">
                <button
                  onClick={() => openEditContact(c)}
                  className="min-w-[40px] min-h-[40px] p-2.5 rounded-[12px] bg-[#1A1A1F] text-[#D6D3CB] hover:bg-[#1A1A1F] transition-all flex items-center justify-center cursor-pointer"
                  title={t('Edit number', 'تعديل الرقم')}
                  aria-label={t('Edit number for', 'تعديل رقم') + ' ' + (isAr ? (c.nameAr || c.nameEn) : L(c.nameEn))}
                >
                  <Pencil className="w-4 h-4" />
                </button>
                {c.phone && (
                  <button
                    onClick={() => sendWhatsAppMessage(c.phone, t('Test message from Rafiqi Caregiver Hub', 'رسالة تجربة من لوحة مرافق Rafiqi'))}
                    className="min-w-[40px] min-h-[40px] p-2.5 rounded-[12px] bg-[#C9A227] text-[#E4C766] hover:bg-[#C9A227] transition-all flex items-center justify-center cursor-pointer"
                    title="WhatsApp"
                    aria-label="WhatsApp"
                  >
                    <MessageCircle className="w-4 h-4" />
                  </button>
                )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Configuration Backup & Migration */}
        <div className="p-5 rounded-[16px] bg-[#08080A] border border-[#2A1216]/50 space-y-4 shadow-xl">
          <div>
            <h3 className="font-black text-base flex items-center gap-2 text-white">
              <FileJson className="w-5 h-5 text-[#E4C766]" />
              <span>{t('Configuration Backup & Clinical Export', 'النسخ الاحتياطي وتصدير التقرير للمختص')}</span>
            </h3>
            <p className="text-xs text-[#A7A7AD] mt-0.5">
              {t('Save all user tunings, eye calibrations, and phrase banks as a portable JSON file.', 'احفظ كل الإعدادات ومعايرة تتبع العين والكلمات كملف يمكن نقله أو استرجاعه في أي وقت.')}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              onClick={handleExportConfig}
              className="min-h-[48px] px-5 py-2.5 rounded-[12px] bg-[#C9A227] hover:bg-[#C9A227] text-white font-bold text-xs flex items-center gap-2 shadow-lg active:scale-95 transition-all cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{t('Download JSON Backup', 'تحميل نسخة احتياطية (JSON)')}</span>
            </button>
            <button
              onClick={handlePrintWeeklyClinicalReport}
              className="min-h-[48px] px-5 py-2.5 rounded-[12px] bg-[#C9A227] hover:bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40 font-bold text-xs flex items-center gap-2 shadow-lg active:scale-95 transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{t('Print Weekly Clinical Report (ABA/SLP)', 'طباعة التقرير السريري الأسبوعي (ABA/SLP)')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Caregiver number edit + third-party consent modal */}
      {editingContact && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="caregiver-consent-title"
          className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/70 p-4"
        >
          <div className="w-full max-w-md rounded-[16px] bg-[#08080A] border border-[#2A1216] p-6 space-y-4 shadow-2xl">
            <h3 id="caregiver-consent-title" className="font-black text-base text-white">
              {t('Edit contact number', 'تعديل رقم جهة الاتصال')}: {isAr ? (editingContact.nameAr || editingContact.nameEn) : L(editingContact.nameEn)}
            </h3>
            <label className="block text-xs text-[#A7A7AD] font-bold">
              {t('Phone number with country code', 'رقم التليفون بكود الدولة')}
              <input
                type="tel"
                dir="ltr"
                value={editingPhone}
                onChange={(e) => setEditingPhone(e.target.value)}
                placeholder="+2010XXXXXXXX"
                className="mt-1.5 w-full min-h-[48px] rounded-[12px] bg-[#0C0C0F] border border-[#2A1216]/60 px-4 py-2.5 text-white font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:border-[#C43D4D]"
              />
            </label>
            <p className="text-xs leading-relaxed text-[#A7A7AD]">
              {t(
                'In an emergency, Rafiqi sends this number an alert with your location. Their number is their personal data, so only save it if they agreed. You can delete it anytime.',
                'وقت الطوارئ، رفيقي بيبعت للرقم ده تنبيه فيه موقعك. الرقم ده بيانات شخصية بتاعته، فمتسجلوش غير لو هو موافق. وتقدر تمسحه في أي وقت.'
              )}
            </p>
            <label className="flex items-start gap-3 cursor-pointer min-h-[48px]">
              <input
                type="checkbox"
                aria-label={t('I confirm this person agreed to store their number and receive emergency alerts', 'أؤكد إن الشخص موافق على تسجيل رقمه واستقبال تنبيهات الطوارئ')}
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-1 w-5 h-5 accent-[#C43D4D]"
              />
              <span className="text-xs text-[#D6D3CB] font-bold leading-relaxed">
                {t(
                  'I confirm this person agreed that Rafiqi stores their number and sends it alerts with my location in an emergency.',
                  'أؤكد إن الشخص ده موافق إن رفيقي يسجّل رقمه ويبعت له تنبيهات فيها موقعي وقت الطوارئ.'
                )}
              </span>
            </label>
            <div className="flex gap-2.5 pt-1">
              <button
                onClick={handleSaveContactPhone}
                className="flex-1 min-h-[48px] rounded-[12px] bg-[#C43D4D] hover:bg-[#C43D4D] text-white font-black text-sm active:scale-95 transition-all cursor-pointer"
              >
                {editingPhone.trim() ? t('Save number', 'حفظ الرقم') : t('Remove number', 'مسح الرقم')}
              </button>
              <button
                onClick={() => setEditingContact(null)}
                className="min-h-[48px] px-5 rounded-[12px] bg-[#1A1A1F] text-[#D6D3CB] font-bold text-sm active:scale-95 transition-all cursor-pointer"
              >
                {t('Cancel', 'إلغاء')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
