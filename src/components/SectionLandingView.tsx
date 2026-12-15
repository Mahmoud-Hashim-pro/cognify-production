/**
 * Rafiqi (رفيقي) — Premium Six Product Section Experiences (UI Phase 4)
 *
 * Implements the shared section landing page pattern across all six official product sections:
 * 1. See & Understand (الرؤية والفهم)
 * 2. Read & Learn (القراءة والتعلّم)
 * 3. Work & Create (العمل والإبداع)
 * 4. Move & Explore (الحركة والاستكشاف)
 * 5. Communicate (التواصل والتعبير) - including Hear & Express
 * 6. Personalize (التخصيص والإعدادات)
 *
 * Core Invariants:
 * - Exactly six product sections preserved.
 * - Dynamic breadcrumb (Home > Section {num}: {Title}).
 * - Order badge (Section {num} of 6).
 * - Dominant primary action button.
 * - Organized feature groups (distinct logical clusters per domain).
 * - Section-specific highlight banners (Fidelity guarantee, Safety notice, ESL boundary, Universal access).
 * - Real recent activity with honest, actionable empty states (zero fabricated data).
 * - Full WCAG 2.1 AA keyboard navigation and screen reader support.
 */

import React, { useState, useEffect } from 'react';
import {
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  CheckCircle2,
  Info,
  HelpCircle,
  ShieldCheck,
  AlertTriangle,
  Shield,
  BookOpen,
  Eye,
  Briefcase,
  Compass,
  MessageSquare,
  Settings,
  Mic,
  Headphones,
  Volume2,
  FileText,
  Upload,
  Play,
  Clock,
  Layers,
  Sparkle,
  Ear,
  ScanLine,
  Navigation,
} from 'lucide-react';
import { UserProfile } from '../types';
import { isArabicLocale, L } from '../lib/translations';
import {
  ProductSectionId,
  getProductSection,
  getSectionIconComponent,
  SectionFeatureItem,
} from '../lib/sections';
import { FEATURE_SHORT_NAMES, GROUP_SHORT_NAMES } from '../lib/sectionShortNames';

export interface SectionLandingViewProps {
  sectionId: ProductSectionId;
  profile: UserProfile;
  onNavigateBack: () => void;
  onSelectFeature: (feature: SectionFeatureItem) => void;
  isDarkMode?: boolean;
}

interface FeatureGroupDefinition {
  id: string;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
  icon: React.ComponentType<{ className?: string }>;
  featureIds: string[];
}

export default function SectionLandingView({
  sectionId,
  profile,
  onNavigateBack,
  onSelectFeature,
  isDarkMode = true,
}: SectionLandingViewProps) {
  const isAr = isArabicLocale(profile.language);
  const section = getProductSection(sectionId);

  // Keyboard navigation focus state
  const [activeHelpModal, setActiveHelpModal] = useState(false);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);

  // Real recent activity loaded from local storage (no fabricated data)
  const [recentItems, setRecentItems] = useState<Array<{ id: string; label: string; timestamp: string; featureId?: string }>>([]);

  // Screen-reader and keyboard users: opening a section must land them on the
  // new page's heading, not leave focus on the body with no announcement.
  useEffect(() => {
    const el = document.getElementById('section-hero-title');
    if (el) {
      el.setAttribute('tabindex', '-1');
      el.focus({ preventScroll: true });
    }
  }, [sectionId]);

  useEffect(() => {
    try {
      const storageKey = `rafiqi_recent_activity_${sectionId}`;
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRecentItems(parsed.slice(0, 4));
        } else {
          setRecentItems([]);
        }
      } else {
        setRecentItems([]);
      }
    } catch {
      setRecentItems([]);
    }
  }, [sectionId]);

  if (!section) {
    return (
      <div className={`p-8 text-center space-y-4 ${isDarkMode ? 'bg-[#0C0C0F] text-[#F4F1EA]' : 'bg-[#F4F1EA] text-[#08080A]'}`}>
        <p className="text-sm text-[#A7A7AD]">
          {isAr ? 'القسم المطلوب غير موجود.' : L('Section not found.')}
        </p>
        <button
          type="button"
          onClick={onNavigateBack}
          className="px-5 py-2.5 bg-rafiqi-primary hover:bg-rafiqi-primary-dark text-white rounded-[12px] text-xs font-bold transition-all shadow-md"
        >
          {isAr ? 'الرجوع إلى لوحة التحكم' : L('Return to Dashboard Hub')}
        </button>
      </div>
    );
  }

  const SectionIcon = getSectionIconComponent(section.iconName);
  const primaryFeature = section.features.find((f) => f.isPrimaryAction) || section.features[0];

  // Groupings specific to each section for logical clustering
  const getFeatureGroups = (): FeatureGroupDefinition[] => {
    switch (sectionId) {
      case 'see_understand':
        return [
          {
            id: 'grp_live_camera',
            titleEn: 'Live Camera & Scene Understanding',
            titleAr: 'الكاميرا الحية ووصف المشاهد',
            descEn: 'Continuous real-time scene descriptions, obstacle proximity, and direction guidance.',
            descAr: 'وصف مباشر ومستمر للمشاهد، رصد العوائق، والتوجيه بنظام ساعة الاتجاهات.',
            icon: Eye,
            featureIds: ['feat_visual_assistant', 'feat_text_reader'],
          },
          {
            id: 'grp_objects_currency',
            titleEn: 'Object & Currency Verification',
            titleAr: 'كشف المقتنيات وقراءة العملات',
            descEn: 'Find everyday essentials and verify banknotes with honest certainty disclosure.',
            descAr: 'البحث عن المفاتيح والنظارات وقراءة فئات النقود مع بيان مستوى التيقن.',
            icon: ScanLine,
            featureIds: ['feat_object_finder', 'feat_currency_reader'],
          },
          {
            id: 'grp_products_labels',
            titleEn: 'Products, Labels & Expiration',
            titleAr: 'المنتجات والملصقات وتواريخ الصلاحية',
            descEn: 'Barcode scanning, packaging details, and verification of production/expiry dates.',
            descAr: 'مسح الباركود، قراءة بطاقات العبوات، وفحص تواريخ الإنتاج والصلاحية بدقة.',
            icon: CheckCircle2,
            featureIds: ['feat_product_scanner'],
          },
          {
            id: 'grp_people_apparel',
            titleEn: 'People & Apparel Matching',
            titleAr: 'التعرف على الأشخاص وتنسيق الألوان',
            descEn: 'Enrolled face recognition and color harmony analysis for garments and items.',
            descAr: 'التعرف على الوجوه المسجلة مسبقاً وتنسيق ألوان الملابس والمقتنيات.',
            icon: Sparkles,
            featureIds: ['feat_color_matcher', 'feat_person_recognition'],
          },
        ];

      case 'read_learn':
        return [
          {
            id: 'grp_audio_lectures',
            titleEn: 'Audio Lecture Transcription & Intelligence',
            titleAr: 'تفريغ المحاضرات الصوتية والذكاء التعليمي',
            descEn: 'Speech-to-text lecture processing, timestamps, chapters, and grounded question answering.',
            descAr: 'تفريغ تسجيلات المحاضرات، علامات التوقف الزمنية، والأسئلة المدعومة بالمحتوى الأصلي.',
            icon: Headphones,
            featureIds: ['feat_audio_doc_intelligence'],
          },
          {
            id: 'grp_digital_books',
            titleEn: 'Digital Books & Study Companions',
            titleAr: 'الكتب الرقمية والمساعد الأكاديمي',
            descEn: 'Curriculum textbook conversion into accessible digital formats with step-by-step tutoring.',
            descAr: 'تحويل المناهج إلى كتب رقمية مهيأة لقارئات الشاشة مع شروحات أكاديمية واضحة.',
            icon: BookOpen,
            featureIds: ['feat_book_studio', 'feat_accessible_tutor'],
          },
          {
            id: 'grp_math_braille',
            titleEn: 'Accessible Math, Tables & Braille Transcription',
            titleAr: 'الرياضيات والجداول الميسرة ونصوص برايل',
            descEn: 'Cell-by-cell table traversal, spoken LaTeX formulas, and Unicode Braille with .BRF export.',
            descAr: 'تصفح الجداول خلية بخلية، نطق معادلات LaTeX لفظياً، وتصدير ملفات برايل BRF الحقيقية.',
            icon: Layers,
            featureIds: ['feat_math_table_reader', 'feat_braille_transcriber'],
          },
        ];

      case 'work_create':
        return [
          {
            id: 'grp_formatting_studio',
            titleEn: 'Word Book Formatting Studio & Voice Dictation',
            titleAr: 'استوديو تنسيق الكتب والمستندات والإملاء الصوتي',
            descEn: 'Professional document formatting preserving source text verbatim, and hands-free voice drafting.',
            descAr: 'تنسيق الكتب والمستندات مع أمانة النقل الحرفي دون تعديل المعنى، والإملاء الصوتي الذكي.',
            icon: FileText,
            featureIds: ['feat_productivity_workspace', 'feat_voice_doc_creation'],
          },
          {
            id: 'grp_office_assistants',
            titleEn: 'Office & Communication Drafting Assistants',
            titleAr: 'مساعدات العمل المكتبي وصياغة المراسلات',
            descEn: 'Formal & dialectal email drafting, accessible PowerPoint presentations, and safe formula auditing.',
            descAr: 'صياغة الرسائل، عروض PowerPoint التقديمية الميسرة، وفحص معادلات إكسل بأمان.',
            icon: Briefcase,
            featureIds: ['feat_writing_email_assistant', 'feat_powerpoint_creator', 'feat_excel_assistant'],
          },
          {
            id: 'grp_visual_data_forms',
            titleEn: 'Visual Data Analysis & Smart Form Filling',
            titleAr: 'تحليل البيانات البصرية وتعبئة الاستمارات',
            descEn: 'Full text equivalents for graphs and step-by-step guided form entry with zero guessing.',
            descAr: 'بدائل نصية كاملة للرسوم البيانية وتعبئة الاستمارات خطوة بخطوة مع مراجعة الحقول الإلزامية.',
            icon: Sparkles,
            featureIds: ['feat_chart_describer', 'feat_smart_form_filler'],
          },
          // Removed (Esraa, Dec 2026): grp_executive_tracking card - its only remaining feature was the deleted الصالة المعرفية. Re-add with real screens.
        ];

      case 'move_explore':
        return [
          {
            id: 'grp_spatial_orientation',
            titleEn: 'Spatial Orientation & Landmark Exploration',
            titleAr: 'التوجه المكاني واستكشاف المعالم',
            descEn: 'Qualitative clock-face directions for rooms, counters, and doors without metric hallucination.',
            descAr: 'توجيهات اتجاهية بساعة الاتجاهات للمداخل والأروقة دون افتعال مسافات رقمية وهمية.',
            icon: Compass,
            featureIds: ['feat_place_description', 'feat_entrance_door_assistant'],
          },
          {
            id: 'grp_signs_indoor',
            titleEn: 'Sign Reader',
            titleAr: 'قراءة اللافتات',
            descEn: 'Read a sign from a photo and keep the exact text separate from any suggested direction.',
            descAr: 'قراءة لافتة من صورة مع الفصل بين النص الحرفي وأي اتجاه مقترح.',
            icon: Eye,
            featureIds: ['feat_sign_direction_reader', 'feat_indoor_navigation_boundary'],
          },
          {
            id: 'grp_transit_maps',
            titleEn: 'Transit Identification & Verified Accessible Places',
            titleAr: 'وسائل النقل العام ودليل الأماكن الميسرة',
            descEn: 'Bus route reader with uncertainty warnings, verified directory, and official GPS integration.',
            descAr: 'قراءة أرقام الحافلات، دليل المنشآت الميسرة الموثقة، وتكامل الخرائط المعتمدة بتصريح مسبق.',
            icon: Navigation,
            featureIds: ['feat_public_transit_assistant', 'feat_navigation_gps_integration'],
          },
          // Removed (Esraa, Dec 2026): this group promised haptic obstacle
          // detection and an ambient sound radar. Neither exists anywhere in the
          // app, and the group had no features behind it, so it advertised an
          // empty door. Removed rather than reworded: there is nothing to open.
        ];

      case 'communicate':
        return [
          {
            id: 'grp_notes_prescriptions',
            titleEn: 'Social Messaging',
            titleAr: 'وصف الصور والردود',
            descEn: 'Social image descriptions with draft review.',
            descAr: 'وصف صور المحادثات مع مراجعة الردود.',
            icon: FileText,
            // handwriting/voice-notes cards removed as duplicate doors (Esraa, Dec 2026);
            // form/payment ids never had features.
            featureIds: [
              // The section's main workspace had no card here, so the landing showed a
              // single tile and the communication workspace was unreachable from it
              // (found in the Dec 15 pass).
              'feat_accessible_communication_workspace',
              'feat_social_message_describer',
            ],
          },
        ];

      case 'personalize':
        return [
          {
            id: 'grp_passport_system',
            titleEn: 'Accessibility Passport & Speech Configuration',
            titleAr: 'جواز التيسير وتخصيص الصوت والنطق',
            descEn: 'Universal accessibility profile, speech rate/pitch tuning, and description verbosity.',
            descAr: 'جواز التيسير الشامل، ضبط سرعة ونبرة الصوت، وتحديد عمق الشرح البصري والعملة.',
            icon: ShieldCheck,
            featureIds: [
              'feat_accessibility_passport',
              'feat_voice_audio_preferences',
              'feat_description_reading_preferences',
            ],
          },
          {
            id: 'grp_navigation_history',
            titleEn: 'Keyboards, Bookmarks & Learning Records',
            titleAr: 'مصفوفة الاختصارات وسجل القراءة والتقدم',
            descEn: 'Conflict-free keyboard navigation, reading bookmark resume, and study identity passport.',
            descAr: 'اختصارات لوحة المفاتيح دون تعارض، استئناف الكتب والمحاضرات، وسجل الإنجاز التعليمي.',
            icon: Clock,
            featureIds: [
              'feat_shortcuts_commands',
              'feat_reading_history_manager',
              'feat_student_profile',
            ],
          },
          {
            id: 'grp_privacy_offline',
            titleEn: 'Privacy Controls, Assistant Memory & Offline Status',
            titleAr: 'الخصوصية وأمان البيانات وذاكرة المساعد وحالة الاتصال',
            descEn: 'Strict opt-in assistant memory, zero-knowledge encryption, and genuine offline capability matrix.',
            descAr: 'ذاكرة باشتراك صريح، إدارة الأذونات، وتوضيح صادق للأدوات التي تعمل دون إنترنت.',
            icon: Shield,
            featureIds: [
              'feat_assistant_memory_privacy',
              'feat_offline_connectivity_status',
              'feat_privacy_security',
              'feat_caregiver_support',
            ],
          },
        ];

      default:
        return [];
    }
  };

  const featureGroups = getFeatureGroups();
  // Big sections (more than 8 tools in 2+ groups) show one group at a time as tabs
  const tabGroups = featureGroups
    .map((g) => ({
      id: g.id,
      titleEn: g.titleEn,
      titleAr: g.titleAr,
      icon: g.icon,
      count: section ? section.features.filter((f) => g.featureIds.includes(f.id)).length : 0,
    }))
    .filter((g) => g.count > 0);
  // Tabs replaced by a plain icon grid (kept in code, switched off).
  const useTabs = false as boolean;
  const hideGroupHeaders = !!section && section.features.length <= 7;
  const currentGroupId =
    activeGroupId && tabGroups.some((g) => g.id === activeGroupId) ? activeGroupId : tabGroups[0]?.id ?? null;

  return (
    <div
      className={`rf-field-page min-h-full flex flex-col p-3 sm:p-4 lg:p-5 space-y-3 sm:space-y-4 select-none transition-colors duration-200 text-white`}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* ── BREADCRUMB NAVIGATION & ACTIONS ── */}
      <nav
        aria-label={isAr ? 'مسار التنقل التفصيلي' : L('Breadcrumb navigation')}
        className="hidden"
      >
        <div className="flex items-center gap-2 text-[#A7A7AD] font-medium">
          <button
            type="button"
            onClick={onNavigateBack}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-[12px] transition-colors cursor-pointer ${
              isDarkMode
                ? 'hover:text-white hover:bg-[#1A1A1F]'
                : 'hover:text-[#08080A] hover:bg-[#E6E1D6]'
            }`}
          >
            {isAr ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
            <span>{isAr ? 'الرئيسية' : L('Home')}</span>
          </button>

          <span className="text-[#6E6E75]">/</span>

          <span className="font-bold text-rafiqi-primary dark:text-[#E4C766] flex items-center gap-1">
            <span>
              {isAr
                ? `القسم ${section.numericOrder}: ${section.titleAr}`
                : `Section ${section.numericOrder}: ${section.titleEn}`}
            </span>
          </span>
        </div>

        {/* Accessible Keyboard Help Trigger */}
        <button
          type="button"
          onClick={() => setActiveHelpModal(!activeHelpModal)}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-[12px] text-xs font-semibold border transition-all ${
            isDarkMode
              ? 'bg-[#1A1A1F] border-[#232327] text-[#D6D3CB] hover:text-white hover:border-rafiqi-primary'
              : 'bg-white border-[#232327] text-[#3A3A40] hover:text-[#08080A] hover:border-rafiqi-primary'
          }`}
          aria-expanded={activeHelpModal}
          aria-label={isAr ? 'عرض إرشادات لوحة المفاتيح والإتاحة' : L('Toggle accessibility & keyboard tips')}
        >
          <HelpCircle className="w-3.5 h-3.5 text-rafiqi-primary" />
          <span>{isAr ? 'إرشادات الاستخدام الميسر' : L('Accessibility Tips')}</span>
        </button>
      </nav>

      {/* ── 1. SECTION HERO & DOMINANT PRIMARY ACTION ── */}
      <section
        aria-labelledby="section-hero-title"
        className="relative" data-testid="section-header"
      >
        <div className="flex items-center gap-3 relative z-10">
          <button
            type="button"
            onClick={onNavigateBack}
            data-testid="section-back"
            aria-label={isAr ? 'رجوع' : L('Back')}
            className={`w-11 h-11 shrink-0 rounded-[12px] border flex items-center justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-rafiqi-primary ${
              isDarkMode ? 'bg-[#1A1A1F] border-[#232327] text-white' : 'bg-white border-[#232327] text-[#1A1A1F]'
            }`}
          >
            {isAr ? <ArrowRight className="w-5 h-5" /> : <ArrowLeft className="w-5 h-5" />}
          </button>
          <div className="space-y-1 flex-1 min-w-0 text-start">
            {/* Top Order Badge */}
            <div className="hidden items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-black tracking-wide bg-rafiqi-primary/15 text-rafiqi-primary dark:text-[#E4C766] border border-rafiqi-primary/30">
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {isAr
                    ? `القسم ${section.numericOrder} من 6`
                    : `Section ${section.numericOrder} of 6`}
                </span>
              </span>
            </div>

            {/* Title */}
            <h1
              id="section-hero-title"
              className={`text-xl sm:text-2xl font-black tracking-tight flex items-center gap-3 ${
                isDarkMode ? 'text-white' : 'text-[#08080A]'
              }`}
            >
              <div className="w-10 h-10 rounded-[12px] bg-rafiqi-primary/20 border border-rafiqi-primary/30 flex items-center justify-center text-rafiqi-primary dark:text-[#E4C766] shrink-0 shadow-sm">
                <SectionIcon className="w-6 h-6" />
              </div>
              <span>{isAr ? section.titleAr : L(section.titleEn)}</span>
            </h1>

            {/* Short Explanation */}
            <p className={`hidden text-sm sm:text-base leading-snug font-medium ${isDarkMode ? 'text-[#D6D3CB]' : 'text-[#3A3A40]'}`}>
              {isAr ? section.shortExplanationAr : L(section.shortExplanationEn)}
            </p>

            {/* Detailed Purpose */}
            <p className={`hidden text-xs leading-relaxed max-w-2xl line-clamp-2 ${isDarkMode ? 'text-[#D6D3CB]' : 'text-[#3A3A40]'}`}>
              {isAr ? section.detailedPurposeAr : L(section.detailedPurposeEn)}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setActiveHelpModal(!activeHelpModal)}
            data-testid="section-info-button"
            aria-expanded={activeHelpModal}
            aria-label={isAr ? 'معلومات وإرشادات عن هذا القسم' : L('Notes and tips about this section')}
            className={`w-11 h-11 shrink-0 rounded-full border flex items-center justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-rafiqi-primary text-rafiqi-primary ${
              isDarkMode ? 'bg-[#1A1A1F] border-[#232327]' : 'bg-white border-[#232327]'
            }`}
          >
            <Info className="w-5 h-5" />
          </button>

          {/* Primary Quick Start Action (now the blue first card in the grid) */}
          {primaryFeature && (
            <div className="hidden w-full lg:w-72 xl:w-80 max-w-full min-w-0 lg:shrink-0 flex flex-col items-stretch gap-1.5">
              <button
                type="button"
                onClick={() => onSelectFeature(primaryFeature)}
                aria-label={`${isAr ? 'تشغيل الميزة الأساسية للقسم:' : L('Launch primary feature:')} ${
                  isAr ? primaryFeature.titleAr : L(primaryFeature.titleEn)
                }`}
                className="w-full max-w-full min-h-[52px] px-4 py-2.5 rounded-[12px] bg-rafiqi-primary hover:bg-rafiqi-primary-dark active:scale-[0.98] text-white font-black text-sm shadow-lg shadow-rafiqi-primary/30 flex items-center justify-between gap-3 cursor-pointer transition-all duration-150 focus-visible:ring-4 focus-visible:ring-rafiqi-primary/50"
              >
                <div className="text-start min-w-0">
                  <div className="text-xs font-medium text-[#E4C766] uppercase tracking-wider">
                    {isAr ? 'الميزة الأساسية' : L('Primary Quick Start')}
                  </div>
                  <div className="text-sm font-bold line-clamp-2 break-words">
                    {isAr ? primaryFeature.titleAr : L(primaryFeature.titleEn)}
                  </div>
                </div>
                <div className="w-8 h-8 rounded-[12px] bg-white/20 flex items-center justify-center shrink-0">
                  {isAr ? (
                    <ArrowLeft className="w-5 h-5 text-white" />
                  ) : (
                    <ArrowRight className="w-5 h-5 text-white" />
                  )}
                </div>
              </button>

              <p className="hidden lg:block text-xs text-center text-[#A7A7AD]">
                {isAr ? 'اضغط Enter أو المس لتشغيل الأداة فوراً' : L('Press Enter or click to launch instantly')}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* ── SECTION NOTICES: collapsed behind the (i) button ── */}
      <div className={activeHelpModal ? 'space-y-3' : 'hidden'} data-testid="section-info-panel">
      {sectionId === 'see_understand' && (
        <section
          aria-label={isAr ? 'تنبيه إرشادات الكاميرا الحية' : L('Live Camera Guidance')}
          className={`p-3 rounded-[12px] border flex items-start gap-3 ${
            isDarkMode
              ? 'bg-[#141419] border-[#C9A227]/40 text-[#E4C766]'
              : 'bg-[#C9A227]/10 border-[#C9A227]/40 text-[#C9A227]'
          }`}
        >
          <div className="p-2 rounded-[12px] bg-rafiqi-primary/20 text-rafiqi-primary dark:text-[#E4C766] shrink-0">
            <Eye className="w-5 h-5" />
          </div>
          <div className="space-y-1 text-start">
            <h2 className="text-xs sm:text-sm font-bold">
              {isAr ? 'المساعد البصري الذكي: توجيه فوري للمشهد بدون هلوسة' : L('AI Visual Companion: Real-Time Hallucination-Free Vision')}
            </h2>
            <p className="text-xs leading-snug opacity-90 line-clamp-2">
              {isAr
                ? 'يعتمد النظام على تحليل الإطارات الحية للكاميرا بنظام ساعة الاتجاهات لتحديد العوائق والمقتنيات بدقة وأمانة، مع الاعتراف الفوري عند عدم وضوح الرؤية.'
                : L('Operates on live camera frame analysis with directional clock coordinates. Unambiguously reports optical ambiguity and low certainty without fabricating surroundings.')}
            </p>
          </div>
        </section>
      )}

      {sectionId === 'read_learn' && (
        <section
          aria-label={isAr ? 'إجراءات التعلم السريعة' : L('Quick Learning Actions')}
          className={`p-3 rounded-[12px] border ${
            isDarkMode ? 'bg-[#1A1A1F] border-[#232327]' : 'bg-white border-[#232327]'
          }`}
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                const bookFeat = section.features.find((f) => f.id === 'feat_book_studio') || primaryFeature;
                onSelectFeature(bookFeat);
              }}
              className={`min-h-[48px] p-2.5 rounded-[12px] border flex items-center gap-3 text-start transition-all ${
                isDarkMode
                  ? 'bg-[#1A1A1F] border-[#232327] hover:border-rafiqi-primary text-white'
                  : 'bg-[#F4F1EA] border-[#232327] hover:border-rafiqi-primary text-[#08080A]'
              }`}
            >
              <div className="w-9 h-9 rounded-[12px] bg-[#C9A227] text-[#E4C766] flex items-center justify-center shrink-0">
                <Play className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold">{isAr ? 'استئناف القراءة' : L('Resume Reading')}</div>
                <div className="text-xs text-[#A7A7AD]">{isAr ? 'متابعة الكتاب الحالي' : L('Continue current book')}</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                const lectureFeat = section.features.find((f) => f.id === 'feat_audio_doc_intelligence') || primaryFeature;
                onSelectFeature(lectureFeat);
              }}
              className={`min-h-[48px] p-2.5 rounded-[12px] border flex items-center gap-3 text-start transition-all ${
                isDarkMode
                  ? 'bg-[#1A1A1F] border-[#232327] hover:border-rafiqi-primary text-white'
                  : 'bg-[#F4F1EA] border-[#232327] hover:border-rafiqi-primary text-[#08080A]'
              }`}
            >
              <div className="w-9 h-9 rounded-[12px] bg-[#C9A227] text-[#E4C766] flex items-center justify-center shrink-0">
                <Upload className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold">{isAr ? 'رفع محاضرة صوتية' : L('Upload Lecture')}</div>
                <div className="text-xs text-[#A7A7AD]">{isAr ? 'تفريغ وتلخيص ذكي' : L('Transcribe & summarize')}</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                const tutorFeat = section.features.find((f) => f.id === 'feat_accessible_tutor') || primaryFeature;
                onSelectFeature(tutorFeat);
              }}
              className={`min-h-[48px] p-2.5 rounded-[12px] border flex items-center gap-3 text-start transition-all ${
                isDarkMode
                  ? 'bg-[#1A1A1F] border-[#232327] hover:border-rafiqi-primary text-white'
                  : 'bg-[#F4F1EA] border-[#232327] hover:border-rafiqi-primary text-[#08080A]'
              }`}
            >
              <div className="w-9 h-9 rounded-[12px] bg-[#C9A227] text-[#E4C766] flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold">{isAr ? 'مواصلة التعلّم' : L('Continue Learning')}</div>
                <div className="text-xs text-[#A7A7AD]">{isAr ? 'معلم الذكاء الاصطناعي' : L('Adaptive AI tutor')}</div>
              </div>
            </button>
          </div>
        </section>
      )}

      {sectionId === 'work_create' && (
        <section
          aria-label={isAr ? 'ضمان أمانة النص الأصلي' : L('Verbatim Source Text Preservation Guarantee')}
          className={`p-3 rounded-[12px] border flex items-start gap-3 ${
            isDarkMode
              ? 'bg-[#0C0C0F] border-[#C9A227]/40 text-[#E4C766]'
              : 'bg-[#C9A227]/10 border-[#C9A227]/40 text-[#C9A227]'
          }`}
        >
          <div className="p-2 rounded-[12px] bg-[#C9A227] text-[#E4C766] shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1 text-start">
            <h2 className="text-sm font-bold">
              {isAr ? 'ضمان أمانة النص الأصلي والتنسيق الحرفي' : L('Source Text Preservation Guarantee')}
            </h2>
            <p className="text-xs leading-snug opacity-90 line-clamp-2">
              {isAr
                ? 'في استوديو تنسيق الكتب والمستندات: عند طلب التنسيق فقط، يلتزم رفيقي بالحفاظ على النص الأصلي حرفياً دون أي تعديل أو إعادة صياغة أو حذف.'
                : L('In Word Book Formatting Studio: when formatting only is requested, Rafiqi guarantees the exact source text is preserved verbatim without alteration or omission.')}
            </p>
          </div>
        </section>
      )}

      {sectionId === 'move_explore' && (
        <section
          aria-label={isAr ? 'تنبيه أمان الحركة والملاحة' : L('Critical Mobility and Road Safety Notice')}
          className={`p-3 rounded-[12px] border flex items-start gap-3 ${
            isDarkMode
              ? 'bg-[#141419] border-[#C9A227]/40 text-[#E4C766]'
              : 'bg-[#C9A227]/10 border-[#C9A227]/40 text-[#C9A227]'
          }`}
        >
          <div className="p-2 rounded-[12px] bg-[#C9A227] text-[#E4C766] shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1 text-start">
            <h2 className="text-sm font-bold">
              {isAr ? 'تنبيه أمان وإخلاء مسؤولية الحركة في الطرقات' : L('Road Safety Notice: Does Not Replace Mobility Aids')}
            </h2>
            <p className="text-xs leading-snug opacity-90 line-clamp-2">
              {isAr
                ? 'أدوات الاستكشاف تقدم توجيهاً نوعياً للمحيط والمداخل والمعالم، ولكنها لا تضمن السلامة المطلقة في الطرقات ولا تحل بديلاً عن العصا البيضاء أو كلب الإرشاد أو الانتباه الشخصي.'
                : L('Rafiqi orientation tools provide qualitative spatial cues and entrance descriptions, but never guarantee road safety or replace a white cane, guide dog, or physical mobility aids.')}
            </p>
          </div>
        </section>
      )}

      {sectionId === 'personalize' && (
        <section
          aria-label={isAr ? 'إتاحة شاملة دون شروط إفصاح' : L('Universal Accessibility Guarantee')}
          className={`p-3 rounded-[12px] border flex items-start gap-3 ${
            isDarkMode
              ? 'bg-[#141419] border-rafiqi-primary/40 text-[#E4C766]'
              : 'bg-[#C9A227]/10 border-[#C9A227]/40 text-[#C9A227]'
          }`}
        >
          <div className="p-2 rounded-[12px] bg-rafiqi-primary/20 text-rafiqi-primary dark:text-[#E4C766] shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div className="space-y-1 text-start">
            <h2 className="text-sm font-bold">
              {isAr ? 'إتاحة شاملة ومفتوحة لجميع المستخدمين بدون إفصاح طبي' : L('Universal Accessibility: No Disability Disclosure Required')}
            </h2>
            <p className="text-xs leading-snug opacity-90 line-clamp-2">
              {isAr
                ? 'جميع أدوات التيسير وجواز الإتاحة متاحة لك بحرية تامة دون اشتراط تقديم أي تقارير طبية أو تصنيف إعاقة مسبق.'
                : L('All accessibility tools and customization features are freely accessible to every user without requiring any medical disclosure or disability categorization.')}
            </p>
          </div>
        </section>
      )}

      </div>

      {/* ── 2. FEATURE GROUPS WITH DISTINCTIVE CLUSTERS ── */}
      <section className="space-y-3" aria-label={isAr ? 'مجموعات ميزات القسم' : L('Feature Groups')}>
        {useTabs && (
          <div
            role="tablist"
            aria-label={isAr ? 'مجموعات الأدوات' : L('Tool groups')}
            data-testid="section-group-tabs"
            className="flex flex-wrap gap-2"
          >
            {tabGroups.map((g) => {
              const selected = g.id === currentGroupId;
              const TabIcon = g.icon;
              return (
                <button
                  key={g.id}
                  type="button"
                  role="tab"
                  id={`section-group-tab-${g.id}`}
                  aria-controls={`section-group-panel-${g.id}`}
                  aria-selected={selected}
                  onClick={() => setActiveGroupId(g.id)}
                  className={`min-h-[48px] px-3.5 rounded-[12px] border text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-rafiqi-primary text-start ${
                    selected
                      ? 'bg-rafiqi-primary text-white border-rafiqi-primary'
                      : isDarkMode
                      ? 'bg-[#1A1A1F] border-[#232327] text-[#D6D3CB] hover:border-rafiqi-primary'
                      : 'bg-white border-[#232327] text-[#1A1A1F] hover:border-rafiqi-primary'
                  }`}
                >
                  <TabIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="line-clamp-2 break-words">{isAr ? g.titleAr : L(g.titleEn)}</span>
                  <span className="opacity-70 text-xs shrink-0">{g.count}</span>
                </button>
              );
            })}
          </div>
        )}
        {featureGroups.map((group) => {
          const GroupIcon = group.icon;
          const groupFeatures = section.features.filter((f) => group.featureIds.includes(f.id));

          if (groupFeatures.length === 0) return null;
          if (useTabs && group.id !== currentGroupId) return null;

          return (
            <div
              key={group.id}
              role={useTabs ? 'tabpanel' : undefined}
              id={useTabs ? `section-group-panel-${group.id}` : undefined}
              aria-labelledby={useTabs ? `section-group-tab-${group.id}` : undefined}
              className="space-y-2"
            >
              {/* Group Header */}
              <div className={`${useTabs || hideGroupHeaders ? 'hidden ' : ''}flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-2 border-[#232327] dark:border-[#232327]`}>
                <div className="flex items-center gap-3">
                  <div className="w-7 h-7 rounded-[12px] bg-rafiqi-primary/15 text-rafiqi-primary dark:text-[#E4C766] flex items-center justify-center shrink-0">
                    <GroupIcon className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-[#08080A]'}`}>
                      {isAr ? (GROUP_SHORT_NAMES[group.id]?.[1] ?? group.titleAr) : L(GROUP_SHORT_NAMES[group.id]?.[0] ?? group.titleEn)}
                    </h2>
                    <p className={`hidden text-xs ${isDarkMode ? 'text-[#A7A7AD]' : 'text-[#6E6E75]'}`}>
                      {isAr ? group.descAr : L(group.descEn)}
                    </p>
                  </div>
                </div>

                <span className="hidden text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#E6E1D6] dark:bg-[#1A1A1F] text-[#6E6E75] dark:text-[#A7A7AD] self-center">
                  {isAr ? `${groupFeatures.length} أدوات` : `${groupFeatures.length} features`}
                </span>
              </div>

              {/* Group Features Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3">
                {groupFeatures.map((feature) => {
                  const FeatIcon = getSectionIconComponent(feature.iconName);
                  const isReady = feature.status === 'ready';

                  return (
                    <div
                      key={feature.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectFeature(feature)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectFeature(feature);
                        }
                      }}
                      aria-label={`${isAr ? feature.titleAr : L(feature.titleEn)} — ${
                        isAr ? feature.statusLabelAr : L(feature.statusLabelEn)
                      }`}
                      className={`group relative flex flex-col items-center justify-center text-center min-h-[96px] p-3 rounded-[12px] border min-w-0 transition-all duration-200 cursor-pointer shadow-sm hover:shadow-md outline-none focus-visible:ring-2 focus-visible:ring-rafiqi-primary ${
                        feature.id === primaryFeature?.id
                          ? 'bg-rafiqi-primary border-rafiqi-primary text-white hover:bg-rafiqi-primary-dark'
                          : isDarkMode
                          ? 'bg-[#1A1A1F] border-[#232327] hover:border-rafiqi-primary hover:bg-[#1A1A1F]'
                          : 'bg-white border-[#232327] hover:border-rafiqi-primary hover:bg-[#F4F1EA]'
                      }`}
                    >
                      <div className="flex flex-col items-center gap-2 min-w-0">
                        {/* Top: Icon + Status Badge */}
                        <div className="flex items-center justify-center">
                          <div
                            className={`w-9 h-9 rounded-[12px] border flex items-center justify-center transition-all duration-200 shadow-xs ${
                              isDarkMode
                                ? 'bg-[#1A1A1F] border-[#232327] text-[#E4C766] group-hover:bg-rafiqi-primary group-hover:text-white'
                                : 'bg-[#F4F1EA] border-[#232327] text-rafiqi-primary group-hover:bg-rafiqi-primary group-hover:text-white'
                            }`}
                          >
                            <FeatIcon className="w-4 h-4 transition-transform group-hover:scale-110" />
                          </div>

                          {/* Status Badge */}
                          <span
                            className={`hidden items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                              isReady
                                ? 'bg-[#C9A227] text-[#E4C766] dark:text-[#E4C766] border border-[#C9A227]/40'
                                : 'bg-[#C9A227] text-[#C9A227] dark:text-[#E4C766] border border-[#C9A227]/40'
                            }`}
                          >
                            {isReady && <CheckCircle2 className="w-3 h-3" />}
                            <span>{isAr ? feature.statusLabelAr : L(feature.statusLabelEn)}</span>
                          </span>
                        </div>

                        {/* Title */}
                        <h3
                          className={`text-sm font-bold transition-colors leading-snug line-clamp-2 break-words ${
                            feature.id === primaryFeature?.id
                              ? '!text-white'
                              : isDarkMode
                              ? 'text-white group-hover:text-[#E4C766]'
                              : 'text-[#08080A] group-hover:text-rafiqi-primary'
                          }`}
                        >
                          {isAr ? (FEATURE_SHORT_NAMES[feature.id]?.[1] ?? feature.titleAr) : L(FEATURE_SHORT_NAMES[feature.id]?.[0] ?? feature.titleEn)}
                        </h3>

                        {/* Description */}
                        <p
                          className={`hidden text-xs leading-snug ${
                            isDarkMode ? 'text-[#A7A7AD]' : 'text-[#6E6E75]'
                          }`}
                        >
                          {isAr ? feature.descAr : L(feature.descEn)}
                        </p>

                        {/* Tags */}
                        <div className="hidden flex-wrap gap-1.5 pt-0.5">
                          {(isAr ? feature.tagsAr : feature.tagsEn).map((tag, tIdx) => (
                            <span
                              key={tIdx}
                              className={`px-2 py-0.5 rounded-[12px] text-xs border ${
                                isDarkMode
                                  ? 'bg-[#1A1A1F] text-[#A7A7AD] border-[#232327]'
                                  : 'bg-[#F4F1EA] text-[#6E6E75] border-[#232327]'
                              }`}
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Bottom Action Hint */}
                      <div className="hidden pt-4 mt-4 border-t border-[#232327] dark:border-[#232327] items-center justify-between text-xs font-bold text-rafiqi-primary dark:text-[#E4C766]">
                        <span>{isAr ? 'فتح الأداة مباشرة' : L('Launch Feature')}</span>
                        <ChevronRight
                          className={`w-4 h-4 transition-transform ${
                            isAr ? 'rotate-180 group-hover:-translate-x-1' : 'group-hover:translate-x-1'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>

      {/* ── 3. REAL RECENT ACTIVITY & HONEST EMPTY STATE ── */}
      <section
        aria-labelledby="recent-activity-heading"
        className={`hidden p-3 rounded-[12px] border ${
          isDarkMode ? 'bg-[#1A1A1F] border-[#232327]' : 'bg-white border-[#232327]'
        }`}
      >
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-rafiqi-primary dark:text-[#E4C766]" />
            <h2 id="recent-activity-heading" className="text-sm font-bold">
              {isAr ? 'النشاط الأخير في هذا القسم' : L('Recent Section Activity')}
            </h2>
          </div>
          <span className="text-xs text-[#A7A7AD]">
            {recentItems.length > 0
              ? isAr
                ? `${recentItems.length} سجلات نشطة`
                : `${recentItems.length} recorded items`
              : isAr
              ? 'سجل نظيف'
              : L('No activity recorded')}
          </span>
        </div>

        {recentItems.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {recentItems.map((item, idx) => (
              <div
                key={item.id || idx}
                className={`p-3 rounded-[12px] border flex flex-col justify-between text-start ${
                  isDarkMode ? 'bg-[#1A1A1F] border-[#232327]' : 'bg-[#F4F1EA] border-[#232327]'
                }`}
              >
                <div className="text-xs font-bold truncate mb-1">{item.label}</div>
                <div className="text-xs text-[#A7A7AD]">{item.timestamp}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-2 px-4 space-y-2">
            <p className="text-xs text-[#A7A7AD] max-w-md mx-auto">
              {sectionId === 'see_understand' &&
                (isAr
                  ? 'لا توجد عمليات فحص بصري سابقة. ابدأ بتوجيه الكاميرا نحو أي مشهد أو مستند للبدء.'
                  : L('No visual scans yet. Point your camera at any object or printed text to get started.'))}
              {sectionId === 'read_learn' &&
                (isAr
                  ? 'لا توجد كتب أو تسجيلات مفتوحة حالياً. ارفع محاضرة صوتية أو اختر كتاباً رقمياً للبدء.'
                  : L('No active documents. Upload an audio lecture or open an educational textbook to begin.'))}
              {sectionId === 'work_create' &&
                (isAr
                  ? 'لا توجد مستندات جاري العمل عليها. ابدأ بإملاء مستند جديد أو فحص تنسيق ملف وورد.'
                  : L('No working documents. Start voice dictation or inspect Word book formatting now.'))}
              {sectionId === 'move_explore' &&
                (isAr
                  ? 'لا توجد أماكن أو معالم مسجلة مؤخراً. استكشف دليل الأماكن الميسرة أو ابدأ استكشاف المحيط.'
                  : L('No recent places explored. Browse verified accessible amenities or start room orientation.'))}
              {sectionId === 'communicate' &&
                (isAr
                  ? 'لا توجد محادثات نشطة. ابدأ جلسة تفريغ فوري أو استخدم لوحة التواصل الرمزي AAC.'
                  : L('No recent messages. Start a live caption session or open an AAC symbol board.'))}
              {sectionId === 'personalize' &&
                (isAr
                  ? 'إعدادات التيسير وجواز الوصول محدثة وتعمل بكفاءة. يمكنك تخصيص نبرة الصوت والخط في أي وقت.'
                  : L('Preferences are up to date. You can fine-tune speech rate, contrast, and shortcuts anytime.'))}
            </p>
            {primaryFeature && (
              <button
                type="button"
                onClick={() => onSelectFeature(primaryFeature)}
                className="px-4 py-2 bg-rafiqi-primary/15 hover:bg-rafiqi-primary/25 text-rafiqi-primary dark:text-[#E4C766] rounded-[12px] text-xs font-bold border border-rafiqi-primary/30 transition-all cursor-pointer"
              >
                {isAr ? 'بدء النشاط الأول الآن' : L('Start First Session')}
              </button>
            )}
          </div>
        )}
      </section>

      {/* ── 4. ACCESSIBLE KEYBOARD & NAVIGATION GUIDE ── */}
      {activeHelpModal && (
      <section
        data-testid="section-quick-tips"
        aria-label={isAr ? 'إرشادات الوصول السريع والتنقل' : L('Accessibility and Keyboard Tips')}
        className={`p-5 rounded-[16px] border space-y-2.5 transition-all ${
          isDarkMode ? 'bg-[#1A1A1F] border-[#232327]' : 'bg-white border-[#232327]'
        }`}
      >
        <div className="flex items-center gap-2 text-rafiqi-primary dark:text-[#E4C766]">
          <Info className="w-4 h-4 shrink-0" />
          <h3 className={`text-xs font-bold ${isDarkMode ? 'text-white' : 'text-[#08080A]'}`}>
            {isAr ? 'إرشادات الوصول السريع والتنقل الميسر' : L('Accessibility & Keyboard Shortcuts')}
          </h3>
        </div>

        <p className={`text-xs leading-relaxed ${isDarkMode ? 'text-[#D6D3CB]' : 'text-[#3A3A40]'}`}>
          {isAr
            ? 'يمكنك التنقل بين هذه الأدوات باستخدام لوحة المفاتيح عبر زر Tab والتنقل العكسي بـ Shift+Tab والضغط على Enter لتشغيل الأداة مباشرة. تدعم جميع الأدوات التوجيه الصوتي وتكبير الخط وقارئات الشاشة (NVDA / TalkBack / VoiceOver).'
            : L('Navigate between features using Tab, reverse with Shift+Tab, and press Enter to launch. All tools support screen readers (NVDA, TalkBack, VoiceOver), spoken prompts, high-contrast themes, and dynamic font scaling.')}
        </p>
      </section>
      )}
    </div>
  );
}
