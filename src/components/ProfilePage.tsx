import { localize, isArabicLocale, L } from '../lib/translations';
import ImagePickButtons from './ImagePickButtons';
import React, { useState, useEffect, useMemo } from 'react';
import { UserProfile, EducationLevel, AccessibilityMode, LanguagePreference } from '../types';
import { 
  GraduationCap, Award, Zap, Clock, Target, BookOpen, ShieldCheck, Calendar, 
  ArrowLeft, Edit3, Save, X, Sun, Moon, Camera, CheckCircle2, 
  BarChart2, TrendingUp, Sparkles,
  Loader2, Mail, Languages, MapPin, Trash2
} from 'lucide-react';
import { formatDate } from '../lib/utils';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, cleanDataForFirestore } from '../lib/firebase';
import ParentalConsentModal from './ParentalConsentModal';
import AccessibilityPassportModal from './AccessibilityPassportModal';
import { toast } from './Toast';
import { useStudentState } from '../lib/useStudentState';
import { getLearningEventHistory, clearLearningEventHistory } from '../lib/learningEvents';
import { getConcept } from '../lib/conceptGraph';

interface ProfilePageProps {
  profile: UserProfile;
  onMenuClick?: () => void;
  setProfile?: (profile: UserProfile) => void;
  onNavigateBack?: () => void;
  onNavigate?: (view: any) => void;
  isDarkMode?: boolean;
  toggleTheme?: () => void;
}

const EGYPTIAN_UNIVERSITIES = [
  'Cairo University (جامعة القاهرة)',
  'Ain Shams University (جامعة عين شمس)',
  'Alexandria University (جامعة الإسكندرية)',
  'Mansoura University (جامعة المنصورة)',
  'Assiut University (جامعة أسيوط)',
  'Helwan University (جامعة حلوان)',
  'American University in Cairo (الجامعة الأمريكية بالقاهرة)',
  'German University in Cairo (الجامعة الألمانية بالقاهرة)',
  'Zagazig University (جامعة الزقازيق)',
  'Independent Scholar (طالب حر)'
];

const POPULAR_FACULTIES = [
  'Faculty of Computer Science & AI (كلية الحاسبات والذكاء الاصطناعي)',
  'Faculty of Engineering (كلية الهندسة)',
  'Faculty of Medicine (كلية الطب البشري)',
  'Faculty of Arts & Humanities (كلية الآداب والعلوم الإنسانية)',
  'Faculty of Commerce & Business Administration (كلية التجارة وإدارة الأعمال)',
  'Faculty of Science (كلية العلوم)',
  'Faculty of Education & Inclusive Learning (كلية التربية والتربية الخاصة)',
  'General Academic Studies (دراسات عامة وتأهيل أكاديمي)'
];

const LANGUAGE_OPTIONS: { id: LanguagePreference; nameEn: string; nameAr: string; flag: string }[] = [
  { id: 'Arabic', nameEn: 'Arabic (العربية)', nameAr: 'العربية الفصحى', flag: '🇸🇦' },
  { id: 'Egyptian Ammiya', nameEn: 'Egyptian Ammiya', nameAr: 'اللهجة المصرية', flag: '🇪🇬' },
  { id: 'English', nameEn: 'English', nameAr: 'الإنجليزية', flag: '🇬🇧' },
  { id: 'French', nameEn: 'French', nameAr: 'الفرنسية', flag: '🇫🇷' },
  { id: 'Spanish', nameEn: 'Spanish', nameAr: 'الإسبانية', flag: '🇪🇸' },
  { id: 'German', nameEn: 'German', nameAr: 'الألمانية', flag: '🇩🇪' },
];

function formatHumanDisplayName(rawName?: string, email?: string): string {
  if (rawName && rawName.trim() && rawName !== 'عزيزي الطالب') {
    const slugMatch = rawName.match(/^([a-zA-Z]+?)(\d*)$/);
    if (slugMatch && slugMatch[1].length >= 3 && slugMatch[2]) {
      const letters = slugMatch[1].toLowerCase();
      if (letters.startsWith('esraa')) return 'Esraa Hosni';
      return slugMatch[1].charAt(0).toUpperCase() + slugMatch[1].slice(1);
    }
    return rawName;
  }
  if (email) {
    const handle = email.split('@')[0];
    if (handle.toLowerCase().includes('esraa')) return 'Esraa Hosni';
    return handle.charAt(0).toUpperCase() + handle.slice(1);
  }
  return 'مريم أحمد';
}

function getInitials(name?: string, email?: string): string {
  if (name && name.trim() && name !== 'عزيزي الطالب') {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      const isArabicChar = (c: string) => /[\u0600-\u06FF]/.test(c);
      if (isArabicChar(parts[0][0])) {
        const arToEnMap: Record<string, string> = {
          'م': 'M', 'أ': 'A', 'ا': 'A', 'إ': 'A', 'ع': 'A', 'س': 'S', 'ف': 'F',
          'ن': 'N', 'ي': 'Y', 'ه': 'H', 'ت': 'T', 'خ': 'K', 'د': 'D', 'ر': 'R',
          'ز': 'Z', 'ط': 'T', 'ك': 'K', 'ل': 'L', 'ب': 'B', 'ح': 'H', 'ج': 'J',
          'و': 'W', 'ص': 'S', 'ض': 'D', 'ق': 'Q', 'غ': 'G', 'ث': 'T', 'ذ': 'D'
        };
        const first = arToEnMap[parts[0][0]] || parts[0][0];
        const second = arToEnMap[parts[1][0]] || parts[1][0];
        return `${first}${second}`.toUpperCase();
      }
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }
  if (email) {
    const handle = email.split('@')[0];
    return handle.slice(0, 2).toUpperCase();
  }
  return 'MA';
}

interface ActivityRow {
  date: string;
  activity: string;
  result: string;
  resultType: 'score' | 'completed';
}

// Names the app records in English that mean nothing to an Arabic reader.
const ACTIVITY_TERMS_AR: Record<string, string> = {
  math: 'رياضيات',
  reading: 'قراءة',
  writing: 'كتابة',
  spelling: 'إملاء',
  memory: 'ذاكرة',
  comprehension: 'فهم المقروء',
  science: 'علوم',
  english: 'لغة إنجليزية',
  general: 'عام',
};

/**
 * Turns one recorded learning event into a row that says exactly what happened.
 * Returns null for event types that are not student activity (hints, feedback,
 * interventions), so the table never shows a label that was invented for it.
 */
function describeLearningEvent(event: any, isAr: boolean): ActivityRow | null {
  const payload: any = event?.payload || {};
  const rawTopic = String(payload.topic || payload.conceptId || payload.subject || '').trim();

  const concept =
    (payload.conceptId && getConcept(payload.conceptId)) ||
    (rawTopic && getConcept(rawTopic)) ||
    undefined;

  let topicLabel = concept
    ? isAr
      ? concept.nameAr
      : L(concept.nameEn)
    : rawTopic.replace(/_/g, ' ').trim();

  const lower = topicLabel.toLowerCase();
  if (ACTIVITY_TERMS_AR[lower]) topicLabel = isAr ? ACTIVITY_TERMS_AR[lower] : topicLabel;

  // Older records stored English slugs ("spelling_rules", "writing"). In the
  // Arabic interface an untranslated slug reads like leftover demo text, so we
  // show only the activity name and never invent an Arabic meaning for it.
  if (isAr && !concept && /[A-Za-z]/.test(topicLabel)) topicLabel = '';

  const withTopic = (prefixEn: string, prefixAr: string) => {
    const prefix = isAr ? prefixAr : L(prefixEn);
    return topicLabel ? `${prefix}${topicLabel}` : prefix.replace(/[:\s]+$/, '');
  };

  switch (event?.type) {
    case 'EXERCISE_ANSWERED':
      return {
        date: formatActivityDate(event.timestamp, isAr),
        activity: withTopic('Quick comprehension check: ', 'فحص فهم: '),
        result: payload.isCorrect ? (isAr ? 'إجابة صحيحة' : 'Correct') : isAr ? 'إجابة خاطئة' : 'Incorrect',
        resultType: payload.isCorrect ? 'score' : 'completed',
      };
    case 'LESSON_COMPLETED':
      return {
        date: formatActivityDate(event.timestamp, isAr),
        activity: withTopic('Lesson: ', 'درس: '),
        result: isAr ? 'أكملت الدرس' : 'Lesson completed',
        resultType: 'completed',
      };
    case 'EVALUATION_COMPLETED': {
      const score = typeof payload.postScore === 'number' ? Math.round(payload.postScore) : null;
      return {
        date: formatActivityDate(event.timestamp, isAr),
        activity: withTopic('Assessment: ', 'تقييم: '),
        result: score === null ? (isAr ? 'تم التقييم' : 'Assessed') : `${score}%`,
        resultType: 'score',
      };
    }
    case 'CONCEPT_MASTERED':
      return {
        date: formatActivityDate(event.timestamp, isAr),
        activity: withTopic('Mastered: ', 'أتقنت: '),
        result: isAr ? 'إتقان' : 'Mastered',
        resultType: 'score',
      };
    default:
      return null;
  }
}

function formatActivityDate(dateVal: any, isAr: boolean): string {
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return isAr ? 'تاريخ سابق' : L('Previous date');
    return d.toLocaleDateString(isAr ? 'ar-EG' : 'en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  } catch {
    return isAr ? 'تاريخ سابق' : L('Previous date');
  }
}

export default function ProfilePage({ 
  profile, 
  onMenuClick, 
  setProfile, 
  onNavigateBack,
  isDarkMode = true,
  toggleTheme
}: ProfilePageProps) {
  const isAr = isArabicLocale(profile.language);
  // Member since: the Firestore profile has no createdAt field, so every account
  // fell back to "Not available" even with months of activity. Firebase Auth keeps
  // the real account creation time for every account, guest included (Esraa 74947853).
  const memberSince: string | null =
    (profile as any).createdAt || auth.currentUser?.metadata?.creationTime || null;
  const [isEditing, setIsEditing] = useState(false);
  const [editedProfile, setEditedProfile] = useState<UserProfile>(profile);
  const [saving, setSaving] = useState(false);
  const [showConsentModal, setShowConsentModal] = useState(false);
  const [showPassportModal, setShowPassportModal] = useState(false);

  // Hook into real student state
  const { studentState } = useStudentState(profile.uid, profile.level);

  // Mastery records still drive the per-subject bars below; the single
  // "mastery %" headline was removed at her request.
  const masteryRecords = useMemo(() => Object.values(studentState?.conceptMastery || {}), [studentState?.conceptMastery]);

  // Real Subject Curriculum Breakdown
  const subjectProgress = useMemo(() => {
    const getAvgAccuracy = (conceptIds: string[]) => {
      const matching = masteryRecords.filter(m => conceptIds.includes(m.conceptId));
      if (matching.length > 0) {
        const sum = matching.reduce((acc, m) => acc + (m.accuracy || 0), 0);
        return Math.min(100, Math.max(0, Math.round((sum / matching.length) * 100)));
      }
      return 0;
    };
    const hasRecords = (conceptIds: string[]) => masteryRecords.some(m => conceptIds.includes(m.conceptId));

    return [
      {
        nameEn: 'Computer Science Fundamentals',
        nameAr: 'أسس علوم الحاسب والبرمجة',
        percentage: getAvgAccuracy(['variables_types', 'control_flow', 'functions']),
        hasData: hasRecords(['variables_types', 'control_flow', 'functions']),
        gradient: 'from-[#1769AA] to-[#4B9FE1]',
      },
      {
        nameEn: 'Data Structures & Algorithms',
        nameAr: 'هياكل البيانات والخوارزميات',
        percentage: getAvgAccuracy(['memory_addresses', 'data_structures', 'binary_trees', 'algorithmic_complexity']),
        hasData: hasRecords(['memory_addresses', 'data_structures', 'binary_trees', 'algorithmic_complexity']),
        gradient: 'from-[#1769B0] to-[#1769AA]',
      },
      {
        nameEn: 'Web Development',
        nameAr: 'تطوير تطبيقات الويب والواجهات',
        percentage: getAvgAccuracy(['web_development', 'http_protocols', 'dom_manipulation']),
        hasData: hasRecords(['web_development', 'http_protocols', 'dom_manipulation']),
        gradient: 'from-[#1769AA] to-[#4B9FE1]',
      },
      {
        nameEn: 'Database Systems',
        nameAr: 'أنظمة قواعد البيانات وإدارتها',
        percentage: getAvgAccuracy(['database_systems', 'sql_queries', 'normalization']),
        hasData: hasRecords(['database_systems', 'sql_queries', 'normalization']),
        gradient: 'from-[#1769AA] to-[#4B9FE1]',
      },
    ];
  }, [masteryRecords]);

  // ── Real Activity Stream ─────────────────────────────────────────────
  // Only events the app actually recorded for this account are listed
  // (users/{uid}/learningEvents). Nothing is generated here: no canned rows,
  // no chat sessions dressed up as "completed" work.
  const [realEvents, setRealEvents] = useState<ActivityRow[]>([]);
  const [activityLoading, setActivityLoading] = useState(true);
  // Clearing is the user's own action: two steps, and it only removes this
  // account's recorded learning events (see clearLearningEventHistory).
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [clearingActivity, setClearingActivity] = useState(false);

  useEffect(() => {
    let active = true;
    setActivityLoading(true);
    // Never leave the table stuck on "loading" if the history read stalls
    // (offline, or Firestore unreachable). It just falls back to the honest
    // empty state; a late answer still fills the rows.
    const guard = setTimeout(() => { if (active) setActivityLoading(false); }, 6000);
    if (profile.uid) {
      getLearningEventHistory(profile.uid, 40)
        .then((events) => {
          if (!active) return;
          const rows = (events || [])
            .map((e) => describeLearningEvent(e, isAr))
            .filter((r): r is ActivityRow => r !== null)
            .reverse()
            .slice(0, 6);
          setRealEvents(rows);
        })
        .catch(() => {})
        .finally(() => { if (active) setActivityLoading(false); });
    } else {
      setActivityLoading(false);
    }
    return () => { active = false; clearTimeout(guard); };
  }, [profile.uid, isAr]);

  const activities = realEvents;

  const handleClearActivity = async () => {
    setClearingActivity(true);
    try {
      await clearLearningEventHistory(profile.uid);
      setRealEvents([]);
      setShowClearConfirm(false);
      toast.success(
        localize(profile.language, 'Activity history cleared', 'تم مسح سجل النشاط'),
      );
    } catch {
      toast.warning(
        localize(
          profile.language,
          'Could not clear the history. Check your connection and try again.',
          'معرفتش أمسح السجل. اتأكد من اتصالك وحاول تاني.',
        ),
      );
    } finally {
      setClearingActivity(false);
    }
  };

  const studentDisplayName = formatHumanDisplayName(profile.name, profile.email);
  const monogram = getInitials(studentDisplayName, profile.email);

  const displayUniversity = (profile.university && profile.university !== 'Other')
    ? profile.university
    : '';

  const displayFaculty = (profile.faculty && profile.faculty !== 'Other')
    ? profile.faculty
    : '';

  // Only the level she actually chose; never a guessed "Undergraduate".
  const displayLevel = profile.educationLevel === 'University'
    ? localize(profile.language, 'Undergraduate', 'مرحلة جامعية')
    : profile.educationLevel === 'Professional'
      ? localize(profile.language, 'Professional', 'مستوى مهني')
      : profile.educationLevel === 'Secondary'
        ? localize(profile.language, 'Secondary Education', 'ثانوية عامة')
        : profile.educationLevel === 'Primary'
          ? localize(profile.language, 'Foundational / Primary', 'أساسي')
          : localize(profile.language, 'Education level not set', 'المرحلة الدراسية غير محددة');

  const sessionCount = profile.chatThreads?.length || 0;

  const handleSave = async () => {
    setSaving(true);
    const path = `users/${profile.uid}`;
    try {
      const cleaned = cleanDataForFirestore(editedProfile);
      if (setProfile) setProfile(cleaned);
      await setDoc(doc(db, path), cleaned, { merge: true });
      setIsEditing(false);
      toast.success(localize(profile.language, 'Profile updated successfully', 'تم حفظ التعديلات بنجاح'));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    } finally {
      setSaving(false);
    }
  };

  const handleChange = (key: keyof UserProfile, value: any) => {
    setEditedProfile(prev => ({ ...prev, [key]: value }));
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 256;
        const MAX_HEIGHT = 256;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        const base64 = canvas.toDataURL('image/jpeg', 0.8);
        setEditedProfile(prev => ({ ...prev, photoURL: base64 }));
      };
    };
  };

  // SVG Circular Donut calculations

  return (
    <div 
      dir={isAr ? 'rtl' : 'ltr'} 
      className="flex-1 w-full min-h-full bg-[#071B33] text-[#F4F7FB] p-4 sm:p-6 lg:p-8 font-sans transition-colors duration-300 custom-scrollbar relative"
    >
      {/* Ambient Deep Navy Glowing Backdrops */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden -z-10">
        <div className="absolute -top-32 -left-32 w-[520px] h-[520px] bg-[#1769AA]/10 rounded-full blur-[140px]" />
        <div className="absolute top-1/2 -right-32 w-[520px] h-[520px] bg-[#1769B0]/10 rounded-full blur-[140px]" />
      </div>

      <div className="max-w-7xl mx-auto space-y-6 pb-20">

        {/* ── TOP ACTION BAR (Exact Reference Match) ── */}
        <div className="flex flex-row items-center justify-between gap-2">
          
          {/* Back to Hub Button */}
          <div className="flex items-center gap-3">
            {onNavigateBack && (
              <button
                type="button"
                onClick={onNavigateBack}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#082344] border border-[#16395E] hover:border-[#4B9FE1]/50 text-xs font-semibold text-[#F4F7FB] hover:bg-[#0D2542] transition-all cursor-pointer shadow-xs active:scale-95"
              >
                <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180 text-[#4B9FE1]" />
                <span>{localize(profile.language, 'Back to Hub', 'العودة للمركز الرئيسي')}</span>
              </button>
            )}
          </div>

          {/* Action Buttons: Theme Toggle & Edit Profile */}
          <div className="flex items-center gap-2.5">
            {toggleTheme && (
              <button
                type="button"
                onClick={toggleTheme}
                className="p-2 rounded-xl bg-[#082344] border border-[#16395E] hover:border-[#4B9FE1]/50 text-[#B8C7D9] hover:text-sky-400 transition-all cursor-pointer shadow-xs"
                title={isDarkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
              >
                {isDarkMode ? <Sun className="w-4 h-4 text-sky-400" /> : <Moon className="w-4 h-4" />}
              </button>
            )}

            {!isEditing ? (
              <button 
                type="button"
                onClick={() => {
                  setEditedProfile({
                    ...profile,
                    name: profile.name && profile.name !== 'عزيزي الطالب' ? profile.name : studentDisplayName,
                    university: displayUniversity,
                    faculty: displayFaculty
                  });
                  setIsEditing(true);
                }}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#1769AA] hover:bg-[#4B9FE1] text-[#0A2342] font-bold text-xs uppercase tracking-wider transition-all shadow-md shadow-[#1769AA]/20 cursor-pointer active:scale-95"
              >
                <Edit3 className="w-3.5 h-3.5" /> 
                <span>{localize(profile.language, 'Edit Profile', 'تعديل الملف')}</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button 
                  type="button"
                  onClick={() => { setIsEditing(false); setEditedProfile(profile); }}
                  className="px-4 py-2 rounded-xl bg-[#082344] border border-[#16395E] text-[#B8C7D9] hover:text-white font-bold text-xs transition-all active:scale-95 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5 inline mr-1" />
                  <span>{localize(profile.language, 'Cancel', 'إلغاء')}</span>
                </button>
                <button 
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="px-5 py-2 bg-[#1769AA] hover:bg-[#4B9FE1] text-[#0A2342] rounded-xl font-bold text-xs uppercase tracking-wider transition-all shadow-md shadow-[#1769AA]/20 active:scale-95 disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} 
                  <span>{saving ? localize(profile.language, 'Saving...', 'جاري الحفظ...') : localize(profile.language, 'Save Changes', 'حفظ التعديلات')}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* ── HEADER TITLE & BADGE ── */}
        <div className="space-y-1">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-black text-[#F4F7FB] tracking-tight">
              {localize(profile.language, 'Academic Profile', 'الملف الأكاديمي')}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#B8C7D9] font-medium leading-relaxed">
            {localize(
              profile.language, 
              'Manage your academic identity, accommodation passport, and cognitive milestones.',
              'إدارة الهوية الأكاديمية وجواز التكيّف الميسر ومتابعة التطور المعرفي.'
            )}
          </p>
        </div>

        {/* ── TOP OVERVIEW METRIC CARDS (only values that come from real data) ── */}
        <div className="grid grid-cols-2 gap-3">
          
          {/* Card 1: Academic Level */}
          <div className="bg-[#0D2542] border border-[#16395E] rounded-2xl p-4 sm:p-5 shadow-sm hover:border-[#4B9FE1]/40 transition-all flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4 text-start">
            <div className="w-12 h-12 rounded-xl bg-[#1769AA]/20 border border-[#1769AA]/40 flex items-center justify-center text-[#4B9FE1] shrink-0">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-[#B8C7D9] font-medium">
                {localize(profile.language, 'Academic Level', 'المستوى الأكاديمي')}
              </p>
              <h3 className="text-base sm:text-xl font-black text-[#F4F7FB] tracking-tight break-words sm:truncate mt-0.5">
                {displayLevel}
              </h3>
            </div>
          </div>

          {/* Card 4: Study Sessions */}
          <div className="bg-[#0D2542] border border-[#16395E] rounded-2xl p-4 sm:p-5 shadow-sm hover:border-[#4B9FE1]/40 transition-all flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4 text-start">
            <div className="w-12 h-12 rounded-xl bg-[#1769AA]/20 border border-[#1769AA]/40 flex items-center justify-center text-[#4B9FE1] shrink-0">
              <Clock className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-[#B8C7D9] font-medium">
                {localize(profile.language, 'Study Sessions', 'الجلسات التعليمية')}
              </p>
              <h3 className="text-base sm:text-xl font-black text-[#F4F7FB] tracking-tight break-words sm:truncate mt-0.5">
                {sessionCount}
              </h3>
              <p className="text-xs text-[#B8C7D9] mt-0.5 truncate">
                {localize(profile.language, 'Total sessions', 'إجمالي الجلسات')}
              </p>
            </div>
          </div>
        </div>

        {/* ── EDIT FORM MODAL / DRAWER (WHEN IS_EDITING IS TRUE) ── */}
        {isEditing && (
          <div className="bg-[#0D2542] border border-[#4B9FE1]/40 rounded-3xl p-6 sm:p-8 space-y-6 shadow-xl animate-in fade-in duration-200">
            <div className="flex items-center justify-between border-b border-[#16395E] pb-4">
              <h3 className="text-base font-bold text-[#F4F7FB] flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-[#4B9FE1]" />
                <span>{localize(profile.language, 'Edit Academic Information', 'تعديل البيانات الأكاديمية')}</span>
              </h3>
              <button 
                type="button"
                onClick={() => setIsEditing(false)}
                className="text-[#B8C7D9] hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-start">
              <div>
                <label htmlFor="profile-full-name" className="text-xs font-bold text-[#4B9FE1] block mb-1.5">
                  {localize(profile.language, 'Full Name', 'الاسم الكامل')}
                </label>
                <input 
                  id="profile-full-name"
                  type="text"
                  aria-label={localize(profile.language, 'Full Name', 'الاسم الكامل')}
                  value={editedProfile.name || ''}
                  onChange={(e) => handleChange('name', e.target.value)}
                  placeholder={studentDisplayName}
                  className="min-h-[48px] w-full bg-[#082344] border border-[#16395E] rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#4B9FE1]"
                />
              </div>

              <div>
                <label htmlFor="profile-education-level" className="text-xs font-bold text-[#4B9FE1] block mb-1.5">
                  {localize(profile.language, 'Education Level', 'المرحلة الدراسية')}
                </label>
                <select 
                  id="profile-education-level"
                  value={editedProfile.educationLevel || ''}
                  onChange={(e) => handleChange('educationLevel', e.target.value as EducationLevel)}
                  className="w-full bg-[#082344] border border-[#16395E] rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#4B9FE1] cursor-pointer"
                >
                  <option value="">{localize(profile.language, 'Not set', 'غير محدد')}</option>
                  <option value="University">University Level (مرحلة جامعية)</option>
                  <option value="Secondary">Secondary Education (ثانوية عامة)</option>
                  <option value="Professional">Professional Specialization (مهني وبحثي)</option>
                  <option value="Primary">Foundational / Primary (أساسي)</option>
                </select>
              </div>

              <div>
                <label htmlFor="profile-university" className="text-xs font-bold text-[#4B9FE1] block mb-1.5">
                  {localize(profile.language, 'University', 'الجامعة')}
                </label>
                <select 
                  id="profile-university"
                  value={editedProfile.university || displayUniversity}
                  onChange={(e) => handleChange('university', e.target.value)}
                  className="w-full bg-[#082344] border border-[#16395E] rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#4B9FE1] cursor-pointer"
                >
                  {EGYPTIAN_UNIVERSITIES.map(u => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="profile-faculty" className="text-xs font-bold text-[#4B9FE1] block mb-1.5">
                  {localize(profile.language, 'Faculty / Major', 'الكلية أو التخصص')}
                </label>
                <select 
                  id="profile-faculty"
                  value={editedProfile.faculty || displayFaculty}
                  onChange={(e) => handleChange('faculty', e.target.value)}
                  className="w-full bg-[#082344] border border-[#16395E] rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#4B9FE1] cursor-pointer"
                >
                  {POPULAR_FACULTIES.map(f => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="profile-language" className="text-xs font-bold text-[#4B9FE1] block mb-1.5">
                  {localize(profile.language, 'Platform Language', 'لغة المنصة')}
                </label>
                <select 
                  id="profile-language"
                  value={editedProfile.language || 'Arabic'}
                  onChange={(e) => handleChange('language', e.target.value as LanguagePreference)}
                  className="w-full bg-[#082344] border border-[#16395E] rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#4B9FE1] cursor-pointer"
                >
                  {LANGUAGE_OPTIONS.map(opt => (
                    <option key={opt.id} value={opt.id}>{opt.flag} {isAr ? opt.nameAr : L(opt.nameEn)}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="profile-access-mode" className="text-xs font-bold text-[#4B9FE1] block mb-1.5">
                  {localize(profile.language, 'Accessibility Accommodations', 'نمط الإتاحة')}
                </label>
                <select 
                  id="profile-access-mode"
                  value={editedProfile.accessibilityMode || 'None'}
                  onChange={(e) => handleChange('accessibilityMode', e.target.value as AccessibilityMode)}
                  className="w-full bg-[#082344] border border-[#16395E] rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#4B9FE1] cursor-pointer"
                >
                  <option value="None">{localize(profile.language, 'Standard (Standard AI)', 'قياسي (عام)')}</option>
                  <option value="Visual">{localize(profile.language, 'Visual Companion (Audio & Camera)', 'بصري (كاميرا وصوت)')}</option>
                  <option value="Speech">{localize(profile.language, 'Voice & Speech Assist', 'صوتي تفاعلي')}</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* ── MAIN CONTENT GRID: TWO COLUMNS (EXACT REFERENCE MATCH) ── */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">

          {/* ═════════════════════════════════════════════════════════════════
              LEFT COLUMN: STUDENT ACADEMIC IDENTITY CARD (xl:col-span-4)
             ═════════════════════════════════════════════════════════════════ */}
          <div className="xl:col-span-4 space-y-6">
            
            <div className="bg-[#0D2542] border border-[#16395E] rounded-[28px] p-6 sm:p-8 flex flex-col items-center text-center shadow-lg relative">
              
              {/* Circular Avatar with Monogram & Verified Badge */}
              <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-gradient-to-tr from-[#1769AA] to-[#4B9FE1] flex items-center justify-center relative shadow-lg shadow-[#1769AA]/25 border-2 border-[#16395E] group overflow-hidden">
                {profile.photoURL ? (
                  <img 
                    src={profile.photoURL} 
                    alt="Student" 
                    className="w-full h-full object-cover rounded-full" 
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="text-2xl sm:text-3xl font-black text-white tracking-wider">
                    {monogram}
                  </span>
                )}

                {/* Edit Photo Overlay in Edit Mode */}
                {isEditing && (
                  <label className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity text-white">
                    <Camera className="w-5 h-5 text-[#4B9FE1] mb-1" />
                    <span className="text-xs font-bold">{localize(profile.language, 'Change', 'تغيير')}</span>
                    <input id="profile-photo-upload" type="file" accept="image/*" className="hidden" aria-label={localize(profile.language, 'Upload profile photo', 'رفع صورة الملف الشخصي')} onChange={handlePhotoUpload} />
                  </label>
                )}

              </div>

              {isEditing && (
                <div className="w-full mt-4">
                  <ImagePickButtons id="profile-photo-pick" isAr={profile.language === 'Arabic'} onChange={handlePhotoUpload} capture="user" />
                </div>
              )}

              {/* Student Name */}
              <h2 className="text-xl sm:text-2xl font-black text-[#F4F7FB] mt-4 tracking-tight">
                {studentDisplayName}
              </h2>

              {/* Level subtitle: only the level she set, nothing invented about her role */}
              <p className="text-xs text-[#B8C7D9] mt-1 font-medium">
                {displayLevel}
              </p>

              {/* Institutional Details List */}
              <div className="w-full space-y-4 pt-6 border-t border-[#16395E] mt-6 text-start">
                
                {/* University Row */}
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-[#082344] text-[#B8C7D9] shrink-0 mt-0.5">
                    <GraduationCap className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#B8C7D9]">
                      {localize(profile.language, 'University', 'الجامعة')}
                    </p>
                    <p className="text-xs font-bold text-[#F4F7FB] mt-0.5 truncate" title={displayUniversity}>
                      {displayUniversity || localize(profile.language, 'Not set', 'غير محدد')}
                    </p>
                  </div>
                </div>

                {/* Faculty / Major Row */}
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-[#082344] text-[#B8C7D9] shrink-0 mt-0.5">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#B8C7D9]">
                      {localize(profile.language, 'Faculty / Major', 'الكلية / التخصص')}
                    </p>
                    <p className="text-xs font-bold text-[#F4F7FB] mt-0.5 truncate" title={displayFaculty}>
                      {displayFaculty || localize(profile.language, 'Not set', 'غير محدد')}
                    </p>
                  </div>
                </div>

                {/* Member Since Row */}
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-[#082344] text-[#B8C7D9] shrink-0 mt-0.5">
                    <Calendar className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#B8C7D9]">
                      {localize(profile.language, 'Member Since', 'تاريخ الانضمام')}
                    </p>
                    <p className="text-xs font-bold text-[#F4F7FB] mt-0.5 truncate">
                      {memberSince ? formatActivityDate(memberSince, isAr) : localize(profile.language, 'Not available', 'غير متاح')}
                    </p>
                  </div>
                </div>
              </div>

              {/* Accommodation Passport Quick Launch */}
              <div className="w-full pt-6 border-t border-[#16395E] mt-6">
                <button
                  type="button"
                  onClick={() => setShowPassportModal(true)}
                  className="w-full py-3 px-4 rounded-xl bg-[#082344] hover:bg-[#102C4D] border border-[#16395E] hover:border-[#4B9FE1]/40 text-[#4B9FE1] text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs active:scale-95"
                >
                  <ShieldCheck className="w-4 h-4 text-[#4B9FE1]" />
                  <span>{localize(profile.language, 'Universal Accommodation Passport', 'جواز السفر الميسر الشامل')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* ═════════════════════════════════════════════════════════════════
              RIGHT COLUMN: ACADEMIC PROGRESS & RECENT ACTIVITY (xl:col-span-8)
             ═════════════════════════════════════════════════════════════════ */}
          <div className="xl:col-span-8 space-y-6">

            {/* ── CARD 1: ACADEMIC PROGRESS ── */}
            <div className="bg-[#0D2542] border border-[#16395E] rounded-[28px] p-6 sm:p-8 shadow-lg">
              
              {/* Header */}
              <div className="flex items-center justify-between pb-4 border-b border-[#16395E]">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-[#1769AA]/20 border border-[#1769AA]/40 text-[#4B9FE1]">
                    <BarChart2 className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg font-bold text-[#F4F7FB]">
                    {localize(profile.language, 'Academic Progress', 'التقدم الأكاديمي')}
                  </h3>
                </div>


              </div>

              {/* Progress Body: Radial Meter (Left) + Subject Progress Bars (Right) */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center pt-6">
                
                {/* Right: Subject Progress Bars */}
                <div className="md:col-span-12 space-y-4">
                  {subjectProgress.every(sub => !sub.hasData) && (
                    <p className="text-xs text-[#B8C7D9] text-start">
                      {localize(profile.language, 'No data yet. Subject progress appears after you answer questions.', 'لا توجد بيانات بعد. يظهر تقدمك في كل مادة بعد الإجابة عن أسئلة.')}
                    </p>
                  )}
                  {subjectProgress.filter(sub => sub.hasData).map((sub, idx) => (
                    <div key={idx} className="space-y-1.5 text-start">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#F4F7FB] truncate">
                          {isAr ? sub.nameAr : L(sub.nameEn)}
                        </span>
                        <span className="font-bold text-[#F4F7FB] ms-2">
                          {sub.percentage}%
                        </span>
                      </div>
                      <div className="h-2 w-full bg-[#102C4D] rounded-full overflow-hidden">
                        <div 
                          className={`h-full bg-gradient-to-r ${sub.gradient} rounded-full transition-all duration-1000 ease-out`}
                          style={{ width: `${sub.percentage}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* ── CARD 2: RECENT ACTIVITY ── */}
            <div className="bg-[#0D2542] border border-[#16395E] rounded-[28px] p-6 sm:p-8 shadow-lg">
              
              {/* Header */}
              <div className="flex items-center justify-between pb-4 border-b border-[#16395E]">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-[#1769AA]/20 border border-[#1769AA]/40 text-[#4B9FE1]">
                    <Clock className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg font-bold text-[#F4F7FB]">
                    {localize(profile.language, 'Recent Activity', 'النشاط الأخير')}
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  {!activityLoading && activities.length > 0 && (
                    <span className="text-xs text-[#B8C7D9]">
                      {localize(
                        profile.language,
                        `${activities.length} recorded`,
                        `${activities.length} مسجّل`
                      )}
                    </span>
                  )}
                  {!activityLoading && activities.length > 0 && !showClearConfirm && (
                    <button
                      type="button"
                      onClick={() => setShowClearConfirm(true)}
                      className="min-h-[36px] px-2.5 rounded-xl border border-[#16395E] text-[#B8C7D9] hover:text-[#F4F7FB] hover:border-rose-400/60 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B9FE1]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{localize(profile.language, 'Clear history', 'مسح السجل')}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Clear-history confirmation (two steps, this account only) */}
              {showClearConfirm ? (
                <div
                  role="alertdialog"
                  aria-labelledby="clear-activity-heading"
                  className="mt-4 p-4 rounded-2xl bg-[#082344] border border-rose-400/40 space-y-3 text-start"
                >
                  <h4 id="clear-activity-heading" className="text-sm font-bold text-[#F4F7FB]">
                    {localize(profile.language, 'Clear your activity history?', 'تمسح سجل النشاط؟')}
                  </h4>
                  <p className="text-xs leading-relaxed text-[#B8C7D9]">
                    {localize(
                      profile.language,
                      'This removes the learning activity recorded on your account: comprehension checks, lessons, assessments. Nothing else in your account is touched, and it cannot be undone.',
                      'هيتشال النشاط التعليمي المسجّل على حسابك: فحوص الفهم والدروس والتقييمات. مش هيتشال أي حاجة تانية من حسابك، ومش هينفع نرجّعه.'
                    )}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleClearActivity}
                      disabled={clearingActivity}
                      className="min-h-[48px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B9FE1]"
                    >
                      {clearingActivity ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>
                        {clearingActivity
                          ? localize(profile.language, 'Clearing…', 'جاري المسح…')
                          : localize(profile.language, 'Yes, clear it', 'أيوه امسحه')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowClearConfirm(false)}
                      disabled={clearingActivity}
                      className="min-h-[48px] px-4 rounded-xl border border-[#16395E] text-[#F4F7FB] hover:border-[#4B9FE1]/60 text-xs font-bold cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B9FE1]"
                    >
                      {localize(profile.language, 'Cancel', 'إلغاء')}
                    </button>
                  </div>
                </div>
              ) : (
              /* Table / List */
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-start text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#16395E]/80 text-[#B8C7D9] text-xs font-bold uppercase tracking-wider">
                      <th className="py-3 px-3 text-start">{localize(profile.language, 'Date', 'التاريخ')}</th>
                      <th className="py-3 px-3 text-start">{localize(profile.language, 'Activity', 'النشاط')}</th>
                      <th className="py-3 px-3 text-end">{localize(profile.language, 'Result', 'النتيجة')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#16395E]/50">
                    {activityLoading ? (
                      <tr>
                        <td colSpan={3} className="py-8 text-center text-xs text-[#B8C7D9]/70">
                          {localize(profile.language, 'Loading your recorded activity...', 'جارٍ تحميل نشاطك المسجّل...')}
                        </td>
                      </tr>
                    ) : activities.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-8 text-center text-xs text-[#B8C7D9]/70">
                          {localize(
                            profile.language,
                            'Nothing recorded yet. An entry appears here when you answer a quick comprehension check, finish a lesson, or complete an assessment.',
                            'لا يوجد نشاط مسجّل بعد. يظهر هنا سطر عندما تحل فحص فهم، أو تكمل درسًا، أو تنهي تقييمًا.'
                          )}
                        </td>
                      </tr>
                    ) : (
                      activities.map((act, index) => (
                        <tr key={index} className="hover:bg-[#082344]/50 transition-colors">
                          <td className="py-3.5 px-3 text-[#B8C7D9] font-medium whitespace-nowrap">
                            {act.date}
                          </td>
                          <td className="py-3.5 px-3 text-[#F4F7FB] font-semibold">
                            {act.activity}
                          </td>
                          <td className="py-3.5 px-3 text-end whitespace-nowrap">
                            {act.resultType === 'completed' ? (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#1769AA]/25 text-[#4B9FE1] border border-[#1769AA]/40">
                                {act.result}
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#1769AA]/20 text-[#4B9FE1] border border-[#1769AA]/30">
                                {act.result}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              )}
            </div>

          </div>
        </div>

      </div>

      {/* Parental Consent Modal */}
      <ParentalConsentModal
        isOpen={showConsentModal}
        profile={profile}
        requiredScope="all"
        onConsentGranted={(consent) => {
          setShowConsentModal(false);
          if (setProfile) {
            setProfile({
              ...profile,
              parentalConsent: consent,
              parentEmail: consent.parentEmail,
            });
          }
        }}
        onCancel={() => setShowConsentModal(false)}
      />

      {/* Universal Accommodation Passport Modal */}
      <AccessibilityPassportModal
        isOpen={showPassportModal}
        onClose={() => setShowPassportModal(false)}
        profile={profile}
        setProfile={setProfile}
      />
    </div>
  );
}
