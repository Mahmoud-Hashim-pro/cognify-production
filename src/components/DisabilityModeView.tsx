import { localize, L } from '../lib/translations';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { 
  AriaButton, 
  Button, 
  IconButton, 
  Card, 
  CardHeader, 
  CardTitle, 
  CardDescription, 
  CardContent, 
  CardFooter, 
  Badge, 
  EmptyState, 
  StatusIndicator, 
  FeatureIcon, 
  BrandLogo
} from './ui';
import { UserProfile, AccessibilityMode, Message, LanguagePreference } from '../types';
import { 
  Eye, Accessibility, Menu, Sparkles, User, Ear, Mic, Flame,
  ArrowLeft, ArrowRight, MessageSquare, Globe, Check, Brain,
  Building2, Zap, Radio, Shield, ListFilter, Layers, 
  SlidersHorizontal, CheckCircle2, ChevronRight, ChevronDown, Grid, List, BookOpen, ShieldCheck,
  Sun, Moon, Home, Compass,
  ScanLine, Banknote, Palette, Users, FileText, FileCheck, Volume2, Headphones,
  GraduationCap, History, Clock, Trash2, Play, FileUp, Download, ExternalLink,
  RotateCcw, Search, X, Database, LogOut
} from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { doc, setDoc } from 'firebase/firestore';
import { db, cleanDataForFirestore, logout } from '../lib/firebase';
import { toast } from './Toast';
import type { ChatInterfaceRef } from './ChatInterface';
import { speak } from '../lib/tts';
import {
  PRODUCT_SECTIONS,
  ProductSectionId,
  SectionFeatureItem,
  getProductSection,
  getSectionIconComponent,
} from '../lib/sections';
import SectionLandingView from './SectionLandingView';
import HomeDashboard from './HomeDashboard';

import { parseRoute } from '../lib/navigation';
import type { VisualToolId } from './VisionCompanionView';
const VisionCompanionView = React.lazy(() => import('./VisionCompanionView'));
const ChatInterface = React.lazy(() => import('./ChatInterface'));
const OrgDashboard = React.lazy(() => import('./OrgDashboard'));
const CaregiverHub = React.lazy(() => import('./CaregiverHub'));
const AccessibilityPassportModal = React.lazy(() => import('./AccessibilityPassportModal'));
const ProfilePage = React.lazy(() => import('./ProfilePage'));
const StudentSettingsView = React.lazy(() => import('./StudentSettingsView'));
const AdminDashboard = React.lazy(() => import('./AdminDashboard'));
import { isAdminUser } from '../lib/roles';
import { isAccessibilityUser } from '../lib/access';
import { getTranslation, isArabicLocale } from '../lib/translations';

export type DisabilityTab =
  | 'hub'
  | 'chat'
  | 'settings'
  | 'video'
  | 'studio'
  | 'bridge'
  | 'org'
  | 'vision'
  | 'radar'
  | 'caregiver'
  | 'deaf'
  | 'progress'
  | 'admin';

// Tabs kept in the type for old links only: they no longer have a screen.
// An old hash like #disability/video lands on the hub instead of a blank page.
const LEGACY_TABS_WITHOUT_SCREEN: DisabilityTab[] = ['video', 'studio', 'bridge', 'radar', 'deaf'];
const normalizeDisabilityTab = (tab?: DisabilityTab): DisabilityTab | undefined =>
  tab && LEGACY_TABS_WITHOUT_SCREEN.includes(tab) ? 'hub' : tab;

export type DashboardCategory =
  | 'all'
  | 'vision'
  | 'reading'
  | 'hearing'
  | 'study'
  | 'saved_recent'
  | 'see_understand'
  | 'read_scan'
  | 'listen_transcribe'
  | 'learn_study'
  | 'create_format'
  | 'accessibility_settings';

export type ModuleCategory = DashboardCategory | 'vision' | 'hearing';

interface DisabilityModeViewProps {
  profile: UserProfile;
  onMenuClick: () => void;
  onNavigate?: (view: any, tab?: any) => void;
  onQuestionEvaluated?: (score: number, lastMessageSnippet?: string) => void;
  syncMessages?: (updatedHistory: Message[]) => void;
  externalMessage?: string;
  onStreamingUpdate?: (text: string) => void;
  onSTTStateChange?: (active: boolean) => void;
  currentTab?: DisabilityTab;
  /** Deep-linked settings sub-tab (#settings/<tab>). */
  initialSettingsTab?: import('./StudentSettingsView').SettingsTabId;
  onTabChange?: (tab: DisabilityTab) => void;
  setProfile?: (profile: UserProfile) => void;
  isDarkMode?: boolean;
  toggleTheme?: () => void;
  onLogout?: () => void;
  initialTool?: VisualToolId;
  initialSection?: ProductSectionId | null;
  onSectionChange?: (section: ProductSectionId | null) => void;
  /** When set, picking a section opens its first tool directly instead of the section grid page. */
  onOpenSectionTool?: (section: ProductSectionId) => void;
}

/**
 * Returns default tab for disability mode.
 * Defaults to 'hub' (the Accessibility Dashboard) as the primary home showcase.
 */
function detectDirectDisabilityTab(_profile: UserProfile): DisabilityTab {
  try {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('rafiqi_default_disability_tab') : null;
    if (saved === 'chat' || saved === 'vision' || saved === 'hub') {
      return saved as DisabilityTab;
    }
  } catch {}

  return 'hub';
}

export const DASHBOARD_CATEGORIES: {
  id: DashboardCategory;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'all',
    titleEn: 'All Tools',
    titleAr: 'كافة الأدوات',
    descEn: 'Full view of all assistive and adaptation suites',
    descAr: 'عرض شامل لجميع أدوات ومنظومات إمكانية الوصول والتكيف',
    icon: Sparkles,
  },
  {
    id: 'vision',
    titleEn: 'Vision',
    titleAr: 'الرؤية',
    descEn: 'Conversational visual assistant, cash and text reading, scene and spatial guidance',
    descAr: 'المساعد البصري الذكي، وصف المشاهد، قراءة العملات، والتوجيه المكاني',
    icon: Eye,
  },
  {
    id: 'reading',
    titleEn: 'Reading & Scanning',
    titleAr: 'القراءة والمسح',
    descEn: 'Multi-page camera scanner, printed text OCR, and PDF evidence assistant',
    descAr: 'المسح الضوئي بالكاميرا، قراءة النصوص المطبوعة، ومساعد مستندات PDF',
    icon: ScanLine,
  },
  {
    id: 'hearing',
    titleEn: 'Hearing & Audio',
    titleAr: 'السمع والصوت',
    descEn: 'Live speech captions, audio tools, and adaptive communication',
    descAr: 'التفريغ الفوري للكلام، أدوات الصوت، وتفريغ المحاضرات',
    icon: Ear,
  },
  {
    id: 'study',
    titleEn: 'Learning & Study',
    titleAr: 'التعلم والدراسة',
    descEn: 'Adaptive pedagogical AI tutor, exam builder, and concept practice',
    descAr: 'المرشد التعليمي التكيفي، إنشاء الاختبارات، وتثبيت المفاهيم والمراجعة',
    icon: GraduationCap,
  },
  {
    id: 'saved_recent',
    titleEn: 'Saved & Recent',
    titleAr: 'المحفوظ والنشاط الأخير',
    descEn: 'Formatted textbooks, scanned pages, OCR transcripts, and spatial items',
    descAr: 'الوصول للكتب والمستندات المنشأة، الصفحات الممسوحة، والذاكرة المكانية',
    icon: History,
  },
];

// Backwards compatibility alias for CATEGORIES
export const CATEGORIES = DASHBOARD_CATEGORIES;

interface FeatureCardItem {
  id: string;
  category: DashboardCategory;
  legacyCategory?: string;
  categoryLabelEn: string;
  categoryLabelAr: string;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
  tagsEn: string[];
  tagsAr: string[];
  Icon: React.ComponentType<{ className?: string }>;
  isFeatured?: boolean;
  action: (helpers: {
    handleSelectTab: (tab: DisabilityTab) => void;
    onNavigate?: (view: any, tab?: any) => void;
    setShowPassportModal: (show: boolean) => void;
    openVisualTool?: (tool: VisualToolId) => void;
  }) => void;
}

const DisabilityModeView = React.forwardRef<ChatInterfaceRef, DisabilityModeViewProps>(function DisabilityModeView({
  profile,
  onMenuClick,
  onNavigate,
  onQuestionEvaluated,
  syncMessages,
  externalMessage,
  onStreamingUpdate,
  onSTTStateChange,
  currentTab,
  initialSettingsTab,
  onTabChange,
  setProfile,
  isDarkMode = true,
  toggleTheme,
  onLogout,
  initialTool = 'scene',
  initialSection = null,
  onSectionChange,
  onOpenSectionTool,
}, ref) {
  const reduceMotion = useReducedMotion();
  const [selectedVisualTool, setSelectedVisualTool] = useState<VisualToolId>(() => {
    // Blind-first flows (BlindHomeView, global voice commands) ask for a specific
    // vision tool through sessionStorage before navigating here.
    try {
      const requested = sessionStorage.getItem('rafiqi_vision_autostart_tool');
      if (requested) {
        sessionStorage.removeItem('rafiqi_vision_autostart_tool');
        const valid: VisualToolId[] = ['scene', 'currency', 'read', 'color', 'object', 'face', 'product'];
        if (valid.includes(requested as VisualToolId)) return requested as VisualToolId;
      }
    } catch { /* sessionStorage unavailable */ }
    return initialTool;
  });

  const [activeTab, setActiveTab] = useState<DisabilityTab>(() => {
    const directTab = currentTab || detectDirectDisabilityTab(profile);
    return normalizeDisabilityTab(directTab) || 'hub';
  });
  const [showPassportModal, setShowPassportModal] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<DashboardCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllToolsInAllView, setShowAllToolsInAllView] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  
  const [selectedSectionLanding, setSelectedSectionLanding] = useState<ProductSectionId | null>(() => {
    if (initialSection) return initialSection;
    if (typeof window !== 'undefined') {
      const parsed = parseRoute(window.location.hash);
      if (parsed.section || parsed.params?.section) {
        return (parsed.section || parsed.params?.section) as ProductSectionId;
      }
    }
    return null;
  });

  useEffect(() => {
    if (initialSection !== undefined) {
      setSelectedSectionLanding(initialSection);
    }
  }, [initialSection]);

  useEffect(() => {
    const handleSyncHash = () => {
      const hash = window.location.hash;
      const parsed = parseRoute(hash);
      if (parsed.tab === 'vision' && parsed.params?.tool) {
        setSelectedVisualTool(parsed.params.tool as VisualToolId);
        setActiveTab('vision');
        setSelectedSectionLanding(null);
      } else if (parsed.section || parsed.params?.section) {
        setSelectedSectionLanding((parsed.section || parsed.params?.section) as ProductSectionId);
        setActiveTab('hub');
      } else if (parsed.tab === 'hub') {
        setSelectedSectionLanding(null);
      }
    };
    window.addEventListener('hashchange', handleSyncHash);
    window.addEventListener('popstate', handleSyncHash);
    return () => {
      window.removeEventListener('hashchange', handleSyncHash);
      window.removeEventListener('popstate', handleSyncHash);
    };
  }, []);

  const lastOpenedSectionRef = useRef<ProductSectionId | null>(null);

  const handleSelectSection = useCallback((sectionId: ProductSectionId | null) => {
    // Coming back from a section returns focus to the card she opened, so a
    // screen reader continues from where she left instead of the top of the page.
    if (sectionId) {
      lastOpenedSectionRef.current = sectionId;
    } else if (lastOpenedSectionRef.current) {
      const previous = lastOpenedSectionRef.current;
      // The hub re-renders first; retry briefly until the card is in the DOM.
      const focusCard = (tries: number) => {
        const el = document.getElementById(`section-card-${previous}`);
        if (el) {
          el.focus({ preventScroll: true });
          return;
        }
        if (tries < 12) window.setTimeout(() => focusCard(tries + 1), 60);
      };
      window.setTimeout(() => focusCard(0), 60);
    }
    if (sectionId && onOpenSectionTool) {
      onOpenSectionTool(sectionId);
      return;
    }
    setSelectedSectionLanding(sectionId);
    if (activeTab !== 'hub') {
      setActiveTab('hub');
      if (onTabChange) onTabChange('hub');
    }
    const newHash = sectionId ? `#${sectionId}` : '#disability/hub';
    if (window.location.hash !== newHash) {
      window.history.pushState({ view: 'disability', tab: 'hub', section: sectionId }, '', newHash);
    }
    if (onSectionChange) onSectionChange(sectionId);
  }, [activeTab, onTabChange, onSectionChange, onOpenSectionTool]);
  
  const isOrgStaff = !!profile?.isOrgManager && !!(profile?.organization || '').trim();
  const isAdmin = isAdminUser(profile);




  // Sync activeTab whenever parent updates currentTab
  useEffect(() => {
    if (currentTab && currentTab !== activeTab) {
      setActiveTab(normalizeDisabilityTab(currentTab) || 'hub');
    }
  }, [currentTab, activeTab]);

  // Tab changes are dispatched on user interaction in handleSelectTab

  const lastProfileModeRef = useRef<string>(profile?.accessibilityMode || '');
  useEffect(() => {
    const currentMode = profile?.accessibilityMode || '';
    if (currentMode && currentMode !== lastProfileModeRef.current) {
      lastProfileModeRef.current = currentMode;
      const directTab = currentTab || detectDirectDisabilityTab(profile);
      setActiveTab(normalizeDisabilityTab(directTab) || 'hub');
    }
  }, [profile?.accessibilityMode, profile?.disabilityType, currentTab]);

  // Set default suite persistently when user chooses a suite
  const handleSelectTab = React.useCallback((tab: DisabilityTab) => {
    const targetTab = tab;
    setActiveTab(targetTab);
    onTabChange?.(targetTab);
    if (targetTab === 'vision' || targetTab === 'chat' || targetTab === 'hub') {
      try {
        localStorage.setItem('rafiqi_default_disability_tab', targetTab);
      } catch {}
      let newMode: AccessibilityMode | null = null;
      let newType: string | null = null;
      if (targetTab === 'vision') { newMode = 'Visual'; newType = 'Visual Impairment'; }

      if (newMode) {
        lastProfileModeRef.current = newMode;
        if (profile?.uid && setProfile) {
          setProfile({ ...profile, accessibilityMode: newMode, disabilityType: newType || profile.disabilityType });
          setDoc(doc(db, `users/${profile.uid}`), cleanDataForFirestore({ accessibilityMode: newMode, disabilityType: newType }), { merge: true }).catch(() => {});
        }
      }
    }
  }, [profile, setProfile, onTabChange]);

  const openVisualTool = React.useCallback((toolId: VisualToolId) => {
    setSelectedVisualTool(toolId);
    handleSelectTab('vision');
  }, [handleSelectTab]);

  const handleNavigateBack = React.useCallback(() => {
    if (activeTab !== 'hub') {
      handleSelectTab('hub');
      try {
        localStorage.setItem('rafiqi_default_disability_tab', 'hub');
        window.history.pushState({ view: 'disability', tab: 'hub' }, '', '#disability/hub');
      } catch {}
    } else {
      onMenuClick();
    }
  }, [activeTab, handleSelectTab, onMenuClick]);

  const SUPPORTED_LANGUAGES: { id: LanguagePreference; label: string; flag: string; nativeName: string }[] = [
    { id: 'French', label: 'French', flag: '🇫🇷', nativeName: 'Français' },
    { id: 'English', label: 'English', flag: '🇬🇧', nativeName: 'English' },
    { id: 'Arabic', label: 'Arabic', flag: '🇸🇦', nativeName: 'العربية' },
    { id: 'Egyptian Ammiya', label: 'Egyptian Ammiya', flag: '🇪🇬', nativeName: 'مصري' },
    { id: 'Spanish', label: 'Spanish', flag: '🇪🇸', nativeName: 'Español' },
    { id: 'German', label: 'German', flag: '🇩🇪', nativeName: 'Deutsch' },
    { id: 'Italian', label: 'Italian', flag: '🇮🇹', nativeName: 'Italiano' },
    { id: 'Portuguese', label: 'Portuguese', flag: '🇵🇹', nativeName: 'Português' },
    { id: 'Russian', label: 'Russian', flag: 'Русский', nativeName: 'Русский' },
    { id: 'Chinese', label: 'Chinese', flag: '🇨🇳', nativeName: '中文' },
    { id: 'Japanese', label: 'Japanese', flag: '🇯🇵', nativeName: '日本語' },
  ];

  const updateLanguage = async (newLang: LanguagePreference) => {
    if (!profile?.uid) return;
    const previousLang = profile.language;
    if (setProfile) setProfile({ ...profile, language: newLang });
    const path = `users/${profile.uid}`;
    try {
      await setDoc(doc(db, path), cleanDataForFirestore({ language: newLang }), { merge: true });
      toast.success(
        localize(newLang, `Language set to: ${newLang}`, `تم تغيير اللغة إلى: ${newLang}`),
        localize(newLang, 'Language Updated', 'تم تحديث اللغة')
      );
    } catch (err) {
      console.error('Failed to update language:', err);
      if (setProfile) setProfile({ ...profile, language: previousLang });
      toast.error(
        localize(profile.language, 'Failed to update language.', 'فشل تحديث اللغة.'),
        localize(profile.language, 'Update Error', 'خطأ في التحديث')
      );
    }
  };


  // Comprehensive Assistive Feature Cards organized across categories
  const FEATURE_CARDS: FeatureCardItem[] = useMemo(() => [
    // ═══════════════════════════════════════════════════════════════════════
    // The 8 Primary Featured Tools shown in the approved reference image
    // ═══════════════════════════════════════════════════════════════════════
    {
      id: 'visual_assistant',
      category: 'vision',
      legacyCategory: 'see_understand',
      categoryLabelEn: 'Vision',
      categoryLabelAr: 'الرؤية',
      titleEn: 'Visual Assistant',
      titleAr: 'المساعد البصري',
      descEn: 'Provides audio descriptions of your surroundings and reads text aloud.',
      descAr: 'يقدم وصفاً صوتياً فورياً للمحيط، ويكشف العوائق ويقرأ النصوص بصوت مسموع.',
      tagsEn: ['Scene Vision', 'Obstacle Alert', 'Spoken Guidance'],
      tagsAr: ['وصف المشهد', 'تنبيه العوائق', 'توجيه صوتي'],
      Icon: Eye,
      isFeatured: true,
      action: ({ openVisualTool, handleSelectTab }) => {
        if (openVisualTool) openVisualTool('scene');
        else handleSelectTab('vision');
      },
    },
    {
      id: 'currency_reader',
      category: 'vision',
      legacyCategory: 'see_understand',
      categoryLabelEn: 'Vision',
      categoryLabelAr: 'الرؤية',
      titleEn: 'Cash & Currency Reader',
      titleAr: 'قارئ العملات والنقود',
      descEn: 'Identifies banknotes and coins with high accuracy.',
      descAr: 'يتعرف على فئات العملات النقدية الورقية وينطق قيمتها فوراً بدقة عالية.',
      tagsEn: ['EGP / USD / EUR / SAR', 'Spoken Denomination', 'Instant Audit'],
      tagsAr: ['جنيه / دولار / يورو / ريال', 'نطق القيمة', 'فحص فوري'],
      Icon: Banknote,
      isFeatured: true,
      action: ({ openVisualTool, handleSelectTab }) => {
        if (openVisualTool) openVisualTool('currency');
        else handleSelectTab('vision');
      },
    },
    {
      id: 'color_matcher',
      category: 'vision',
      legacyCategory: 'see_understand',
      categoryLabelEn: 'Vision',
      categoryLabelAr: 'الرؤية',
      titleEn: 'Color & Outfit Matcher',
      titleAr: 'فحص وتنسيق الألوان',
      descEn: 'Helps you choose complementary colors for clothing and objects.',
      descAr: 'يساعدك على اختيار وتنسيق درجات الألوان المتناسقة للملابس والمقتنيات.',
      tagsEn: ['Garment Color', 'Contrast Check', 'Lighting Quality'],
      tagsAr: ['لون الملابس', 'فحص التباين', 'جودة الإضاءة'],
      Icon: Palette,
      isFeatured: true,
      action: ({ openVisualTool, handleSelectTab }) => {
        if (openVisualTool) openVisualTool('color');
        else handleSelectTab('vision');
      },
    },
    {
      id: 'camera_scanner',
      category: 'reading',
      legacyCategory: 'read_scan',
      categoryLabelEn: 'Reading & Scanning',
      categoryLabelAr: 'القراءة والمسح',
      titleEn: 'Read & Scan',
      titleAr: 'القراءة والمسح الضوئي',
      descEn: 'Scans printed text and reads it aloud with highlighting.',
      descAr: 'يمسح أوراق الكتب والمذكرات بالكاميرا ويقرأها صوتياً مع تظليل الكلمات.',
      tagsEn: ['Edge Detection', 'Perspective Flattening', 'PDF Compilation'],
      tagsAr: ['كشف الحواف', 'تعديل المنظور', 'تصدير PDF'],
      Icon: ScanLine,
      isFeatured: true,
      action: ({ onNavigate, handleSelectTab }) => {
        if (openVisualTool) openVisualTool('read');
        else handleSelectTab('vision');
      },
    },
    {
      id: 'lecture_audio_transcriber',
      category: 'hearing',
      legacyCategory: 'listen_transcribe',
      categoryLabelEn: 'Hearing & Audio',
      categoryLabelAr: 'السمع والصوت',
      titleEn: 'Listen & Transcribe',
      titleAr: 'الاستماع والتفريغ الصوتي',
      descEn: 'Transcribes audio recordings and provides smart summaries.',
      descAr: 'يفرغ التسجيلات الصوتية والمحاضرات لنصوص دقيقة ويستخرج ملخصات ذكية.',
      tagsEn: ['Audio to Text', 'Study Summaries', 'Timestamps'],
      tagsAr: ['صوت إلى نص', 'ملخص دراسي', 'توقيتات زمنية'],
      Icon: Volume2,
      isFeatured: true,
      action: ({ onNavigate, handleSelectTab }) => {
        if (onNavigate) (onNavigate as any)('audio_document_intelligence');
        else handleSelectTab('hub');
      },
    },
    {
      id: 'audio_document_intelligence',
      category: 'reading',
      legacyCategory: 'read_scan',
      categoryLabelEn: 'Audio & Document Intelligence',
      categoryLabelAr: 'ذكاء الصوت والمستندات',
      titleEn: 'Audio & Document Intelligence',
      titleAr: 'ذكاء الصوت والمستندات التعليمية',
      descEn: 'Transcribe lectures, read PDFs/EPUBs, ask questions, generate quizzes, and explore math & Braille.',
      descAr: 'تفريغ المحاضرات وقراءة الكتب والملفات وتوليد الاختبارات وشرح المعادلات الرياضية وطريقة برايل.',
      tagsEn: ['EPUB & PDF', 'Lecture Transcriber', 'Quiz Generator', 'Math & Braille'],
      tagsAr: ['كتب ومستندات', 'تفريغ محاضرات', 'اختبارات ذكية', 'رياضيات وبرايل'],
      Icon: Headphones,
      isFeatured: true,
      action: ({ onNavigate, handleSelectTab }) => {
        if (onNavigate) (onNavigate as any)('audio_document_intelligence');
        else handleSelectTab('hub');
      },
    },
    {
      id: 'memory_study',
      category: 'study',
      legacyCategory: 'learn_study',
      categoryLabelEn: 'Learning & Study',
      categoryLabelAr: 'التعلم والدراسة',
      titleEn: 'Memory & Study',
      titleAr: 'الذاكرة والمذاكرة',
      descEn: 'Generates flashcards and study aids to reinforce learning.',
      descAr: 'ينشئ بطاقات استذكار وأدوات تعليمية مساعدة لترسيخ المفاهيم والاستيعاب.',
      tagsEn: ['Flashcards', 'Worked Examples', 'Concept Practice'],
      tagsAr: ['بطاقات تعليمية', 'أمثلة توضيحية', 'تثبيت المفاهيم'],
      Icon: GraduationCap,
      isFeatured: true,
      action: ({ handleSelectTab }) => handleSelectTab('chat'),
    },
    {
      id: 'cognitive_tutor',
      category: 'study',
      legacyCategory: 'learn_study',
      categoryLabelEn: 'Learning & Study',
      categoryLabelAr: 'التعلم والدراسة',
      titleEn: 'Personal Assistant',
      titleAr: 'المساعد الشخصي',
      descEn: 'An adaptive AI tutor tailored to your unique learning style.',
      descAr: 'مرشد تعليمي تكيفي ذكي يشرح خطوة بخطوة ويتوافق مع وتيرة فهمك الفردية.',
      tagsEn: ['Adaptive Pace', 'Step-by-Step', 'Screen Reader Ready'],
      tagsAr: ['وتيرة متكيفة', 'خطوة بخطوة', 'قارئ الشاشة'],
      Icon: Brain,
      isFeatured: true,
      action: ({ handleSelectTab }) => handleSelectTab('chat'),
    },

    // ═══════════════════════════════════════════════════════════════════════
    // Additional Full Assistive Suite Tools
    // ═══════════════════════════════════════════════════════════════════════
    {
      id: 'spatial_locator',
      category: 'vision',
      legacyCategory: 'see_understand',
      categoryLabelEn: 'Vision',
      categoryLabelAr: 'الرؤية',
      titleEn: 'Spatial Memory & Item Finder',
      titleAr: 'الذاكرة المكانية والبحث عن الأشياء',
      descEn: 'Remembers physical locations of keys, wallets, phones, and glasses with spatial direction hints.',
      descAr: 'يتذكر أماكن المفاتيح والنظارات والمحفظة داخل الغرف مع توجيه مكاني ونبضات لمسية.',
      tagsEn: ['Item Recall', 'Room Landmarks', 'Directional Hints'],
      tagsAr: ['استرجاع المقتنيات', 'معالم الغرفة', 'توجيه مكاني'],
      Icon: Compass,
      isFeatured: false,
      action: ({ openVisualTool, handleSelectTab }) => {
        if (openVisualTool) openVisualTool('object');
        else handleSelectTab('vision');
      },
    },
    {
      id: 'person_recognition',
      category: 'vision',
      legacyCategory: 'see_understand',
      categoryLabelEn: 'Vision',
      categoryLabelAr: 'الرؤية',
      titleEn: 'Person & Face Recognition',
      titleAr: 'التعرف على الأشخاص والوجوه',
      descEn: 'Recognizes enrolled friends, family members, teachers, and peers entering your camera frame.',
      descAr: 'التعرف على الوجوه المسجلة للأصدقاء والمعلمين وأفراد العائلة عند ظهورهم في مجال الرؤية.',
      tagsEn: ['Enrolled Contacts', 'Proximity Alert', 'Name Announcement'],
      tagsAr: ['جهات مسجلة', 'تنبيه القرب', 'نطق الاسم'],
      Icon: Users,
      isFeatured: false,
      action: ({ openVisualTool, handleSelectTab }) => {
        if (openVisualTool) openVisualTool('face');
        else handleSelectTab('vision');
      },
    },
    {
      id: 'ocr_sign_reader',
      category: 'reading',
      legacyCategory: 'read_scan',
      categoryLabelEn: 'Reading & Scanning',
      categoryLabelAr: 'القراءة والمسح',
      titleEn: 'Printed Text & Sign OCR Reader',
      titleAr: 'قارئ النصوص المطبوعة واللافتات (OCR)',
      descEn: 'Instant printed text recognition from signs, classroom whiteboards, medicine boxes, and handouts.',
      descAr: 'استخراج وقراءة النصوص من اللافتات والسبورة وعبوات الأدوية والمطبوعات مع القراءة الصوتية الفورية.',
      tagsEn: ['Arabic & English', 'Signboards', 'Audio Playback'],
      tagsAr: ['عربي وإنجليزي', 'لافتات وشاشات', 'تشغيل صوتي'],
      Icon: FileCheck,
      isFeatured: false,
      action: ({ openVisualTool, handleSelectTab }) => {
        if (openVisualTool) openVisualTool('read');
        else handleSelectTab('vision');
      },
    },
    {
      id: 'pdf_evidence_assistant',
      category: 'reading',
      legacyCategory: 'read_scan',
      categoryLabelEn: 'Reading & Scanning',
      categoryLabelAr: 'القراءة والمسح',
      titleEn: 'Accessible PDF Evidence Assistant',
      titleAr: 'مساعد مستندات PDF والاستشهاد بالأدلة',
      descEn: 'Upload PDFs, ask questions, receive cited answers with exact page numbers, and listen to summaries.',
      descAr: 'تصفح مستندات PDF المرفوعة، البحث الدقيق، استخراج النقاط الأساسية، والاستشهاد برقم الصفحة.',
      tagsEn: ['Page Quotes', 'Executive Summary', 'Direct Answers'],
      tagsAr: ['اقتباس الصفحة', 'ملخص تنفيذي', 'إجابات مباشرة'],
      Icon: FileText,
      isFeatured: false,
      action: ({ onNavigate, handleSelectTab }) => {
        if (onNavigate) (onNavigate as any)('audio_document_intelligence');
        else handleSelectTab('hub');
      },
    },
    {
      id: 'media_sticker_explainer',
      category: 'reading',
      legacyCategory: 'read_scan',
      categoryLabelEn: 'Reading & Scanning',
      categoryLabelAr: 'القراءة والمسح',
      titleEn: 'AI Media & Sticker Explainer',
      titleAr: 'شارح الصور وملصقات واتساب',
      descEn: 'Deeply explains photos, complex educational diagrams, memes, and WhatsApp stickers with cultural nuance.',
      descAr: 'شرح تفصيلي للصور والرسوم البيانية التوضيحية والملصقات التعبيرية مع بيان السياق والمغزى.',
      tagsEn: ['Sticker Humor', 'Cultural Context', 'Diagrams'],
      tagsAr: ['مغزى الملصق', 'سياق ثقافي', 'شرح الرسوم'],
      Icon: Sparkles,
      isFeatured: false,
      action: ({ openVisualTool, handleSelectTab }) => {
        if (openVisualTool) openVisualTool('product');
        else handleSelectTab('vision');
      },
    },
    {
      id: 'book_studio',
      category: 'reading',
      legacyCategory: 'create_format',
      categoryLabelEn: 'Reading & Scanning',
      categoryLabelAr: 'القراءة والمسح',
      titleEn: 'Accessible Book & Document Studio',
      titleAr: 'استوديو الكتب والمناهج الميسرة',
      descEn: 'Transform drafts into publisher-grade Word (.docx) and PDF books with automated TOC and chapter styling.',
      descAr: 'تحويل المسودات والمذكرات إلى كتب تعليمية منسقة بملفات Word DOCX وPDF مع فهرس وغلاف رسمي.',
      tagsEn: ['Word DOCX', 'Auto TOC', 'Screen-Reader Structure'],
      tagsAr: ['ملفات Word', 'فهرس تلقائي', 'هيكلية قارئ الشاشة'],
      Icon: BookOpen,
      isFeatured: false,
      action: ({ onNavigate, handleSelectTab }) => {
        if (onNavigate) (onNavigate as any)('book_studio');
        else handleSelectTab('hub');
      },
    },
    {
      id: 'exam_builder',
      category: 'study',
      legacyCategory: 'learn_study',
      categoryLabelEn: 'Learning & Study',
      categoryLabelAr: 'التعلم والدراسة',
      titleEn: 'Exam & Assessment Generator',
      titleAr: 'منشئ الامتحانات وبنوك الأسئلة',
      descEn: 'Generate accessible multiple-choice, true/false, and short-answer exams with auto-sized answer boxes.',
      descAr: 'إنشاء اختبارات ونماذج تقييم ميسرة مع مساحات إجابة نقطية ونماذج إجابة للمعلم.',
      tagsEn: ['MCQ / Essay', 'Answer Boxes', 'Teacher Key'],
      tagsAr: ['اختيار / مقالي', 'مساحات إجابة', 'نموذج الإجابة'],
      Icon: GraduationCap,
      isFeatured: false,
      action: ({ onNavigate, handleSelectTab }) => {
        if (onNavigate) (onNavigate as any)('book_studio');
        else handleSelectTab('hub');
      },
    },
    {
      id: 'passport_modal',
      category: 'study',
      legacyCategory: 'accessibility_settings',
      categoryLabelEn: 'Settings & A11y',
      categoryLabelAr: 'التسهيلات',
      titleEn: 'Universal Accommodation Passport',
      titleAr: 'جواز السفر الميسر الشامل',
      descEn: 'Manage your personalized accommodations: font scaling, high contrast palette, and reduced motion.',
      descAr: 'إدارة تسهيلاتك الفردية المخصصة: تكبير الخط، تباين الألوان العالي، تقليل الحركة، وضبط التنبيهات الحسية.',
      tagsEn: ['Font Scaling', 'High Contrast', 'Reduced Motion'],
      tagsAr: ['حجم الخط', 'تباين عالي', 'تقليل الحركة'],
      Icon: ShieldCheck,
      isFeatured: false,
      action: ({ setShowPassportModal }) => setShowPassportModal(true),
    },
    {
      id: 'languages_settings',
      category: 'study',
      legacyCategory: 'accessibility_settings',
      categoryLabelEn: 'Settings & A11y',
      categoryLabelAr: 'التسهيلات',
      titleEn: 'Language & Regional Dialects',
      titleAr: 'اللغات واللهجات الإقليمية',
      descEn: 'Choose your primary language from 11 options, including Egyptian Ammiya, Modern Standard Arabic, and English.',
      descAr: 'اختيار لغة النظام والتواصل من بين 11 لغة ولهجة تشمل العامية المصرية والفصحى والإنجليزية.',
      tagsEn: ['Egyptian Ammiya', 'Modern Arabic', 'Instant Switch'],
      tagsAr: ['مصري عامي', 'عربي فصيح', 'تبديل فوري'],
      Icon: Globe,
      isFeatured: false,
      action: ({ handleSelectTab }) => handleSelectTab('settings'),
    },
    {
      id: 'caregiver_hub',
      category: 'study',
      legacyCategory: 'accessibility_settings',
      categoryLabelEn: 'Support',
      categoryLabelAr: 'الدعم',
      titleEn: 'Caregiver & Family Support Hub',
      titleAr: 'بوابة المرافق ودائرة الدعم الأسري',
      descEn: 'Coordinate with trusted caregivers, configure emergency contacts, and safely synchronize accommodation profiles.',
      descAr: 'التنسيق مع المرافقين وأفراد العائلة، ضبط جهات اتصال الطوارئ، ومزامنة إعدادات الوصول بأمان.',
      tagsEn: ['Trusted Caregiver', 'Emergency Setup', 'Profile Sync'],
      tagsAr: ['مرافق موثوق', 'طوارئ', 'مزامنة التسهيلات'],
      Icon: User,
      isFeatured: false,
      action: ({ handleSelectTab }) => handleSelectTab('caregiver'),
    },
    ...(isOrgStaff ? [{
      id: 'org_hub',
      category: 'study' as const,
      legacyCategory: 'accessibility_settings',
      categoryLabelEn: 'Organization',
      categoryLabelAr: 'المؤسسة',
      titleEn: 'My Organization Hub',
      titleAr: 'لوحة تحكم الجمعية / المؤسسة',
      descEn: 'Cohort analytics, enrolled special-needs learners, and accessibility adoption reports.',
      descAr: 'متابعة وإدارة طلاب الجمعية المسجلين، إحصائيات مستويات الاستيعاب المعرفي، وتقارير تبني أدوات الوصول.',
      tagsEn: ['Cohort Analytics', 'Special Needs Support', 'Adoption Metrics'],
      tagsAr: ['إحصائيات الطلاب', 'دعم ذوي الإعاقة', 'تقارير التبني'],
      Icon: Building2,
      isFeatured: false,
      action: ({ handleSelectTab }: { handleSelectTab: (tab: DisabilityTab) => void }) => handleSelectTab('org'),
    }] : []),
    ...(isAdmin ? [{
      id: 'users_database_hub',
      category: 'study' as const,
      legacyCategory: 'accessibility_settings',
      categoryLabelEn: 'Administration',
      categoryLabelAr: 'الإدارة والنظام',
      titleEn: 'Users & Database Hub',
      titleAr: 'إدارة المستخدمين وقاعدة البيانات',
      descEn: 'Inspect registered users, manage roles, monitor database health, and view user analytics.',
      descAr: 'عرض سجل المستخدمين المسجلين، إدارة الصلاحيات والأدوار، ومراقبة صحة ونسخ قاعدة البيانات فيرستور.',
      tagsEn: ['User Directory', 'Firestore DB', 'Roles & Permissions', 'Live Presence'],
      tagsAr: ['دليل المستخدمين', 'قاعدة بيانات فيرستور', 'الأدوار والصلاحيات', 'المستخدمون النشطون'],
      Icon: Database,
      isFeatured: true,
      action: ({ handleSelectTab }: { handleSelectTab: (tab: DisabilityTab) => void }) => handleSelectTab('admin'),
    }] : []),
  ], [isOrgStaff, isAdmin]);


  const isAr = profile.language === 'Arabic' || profile.language === 'Egyptian Ammiya';


  // Every tab of this screen sits on the page field (Esraa: «طبق نفس الكلام فكل
  // الفاتح»), so its root paints no page colour at all and the fixed gradient is
  // the page. The text that lands on it is white via .rf-field-page in index.css;
  // cards, panels and controls keep their own surfaces and their own text.
  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className={`flex flex-col h-full w-full min-h-screen font-sans antialiased overflow-hidden selection:bg-[#C9A227]/40 selection:text-white transition-colors ${isDarkMode ? 'rf-field-page text-white' : 'tool-light rf-field-page text-white'}`}>
      
      {/* ── TOP HEADER (Suppressed when running inside App.tsx shell with onMenuClick) ── */}
      {!onMenuClick && (
      <header className="relative z-30 h-16 shrink-0 flex items-center justify-between border-b border-[#232327] dark:border-[#232327] bg-white/95 dark:bg-[#1A1A1F]/95 backdrop-blur-xl px-4 sm:px-6 transition-colors">
        {/* Left Header Group: Logo & Mobile Toggle */}
        <div className="flex items-center gap-3">
          {/* Mobile Sidebar Toggle Button */}
          <button
            type="button"
            onClick={() => {
              if (onMenuClick) {
                onMenuClick();
              } else {
                setIsMobileSidebarOpen(true);
              }
            }}
            aria-label={localize(profile.language, 'Open navigation menu', 'فتح القائمة الرئيسية')}
            className="lg:hidden p-2 rounded-[12px] text-[#6E6E75] dark:text-[#A7A7AD] hover:text-white bg-[#F4F1EA] dark:bg-[#1A1A1F] border border-[#232327] dark:border-[#232327] hover:border-[#C9A227]/50 transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Rafiqi Brand Logo Anchor */}
          <div 
            onClick={() => {
              handleSelectSection(null);
            }}
            className="flex items-center gap-2.5 cursor-pointer group"
          >
            <div className="w-9 h-9 rounded-[12px] bg-gradient-to-tr from-[#B08F1F] to-[#C9A227] flex items-center justify-center text-white shadow-md shadow-[#C9A227]/25 group-hover:scale-105 transition-transform duration-200">
              <Brain className="w-5 h-5 text-white" />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-black tracking-tight text-[#08080A] dark:text-[#F4F1EA] leading-none group-hover:text-[#C9A227] group-hover:dark:text-[#E4C766] transition-colors">
                Rafiqi
              </span>
              <span className="px-1.5 py-0.5 rounded-[12px] text-xs font-extrabold bg-[#C9A227]/30 text-[#C9A227] dark:text-[#E4C766] border border-[#C9A227]/50 uppercase tracking-wider">
                A11y
              </span>
            </div>
          </div>
        </div>

        {/* Center: Suite Switcher Tabs */}
        <div className="hidden md:flex items-center gap-1.5 p-1 rounded-[16px] bg-[#F4F1EA] dark:bg-[#1A1A1F] border border-[#232327] dark:border-[#232327]">
          {[
            { id: 'hub' as const, labelEn: 'All Tools', labelAr: 'جميع الأدوات', Icon: Grid },
            { id: 'vision' as const, labelEn: 'Visual Assistant', labelAr: 'المساعد البصري', Icon: Eye },
            // Removed (Esraa, Dec 2026): 'study' suite button filtered nothing after the legacy catalog
            // was removed - it only highlighted itself. DASHBOARD_CATEGORIES entry kept for tests.

            { id: 'chat' as const, labelEn: 'AI Tutor', labelAr: 'الذكاء الاصطناعي', Icon: Brain },
          ].map((suite) => {
            const isSelected = activeTab === suite.id;

            return (
              <button
                key={suite.id}
                type="button"
                onClick={() => {
                  if (suite.id === 'hub') {
                    handleSelectSection(null);
                  } else {
                    handleSelectSection(null);
                    handleSelectTab(suite.id);
                  }
                }}
                className={`px-3 py-1.5 rounded-[12px] text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] ${
                  isSelected
                    ? 'bg-[#C9A227] text-white shadow-md font-black'
                    : 'text-[#6E6E75] dark:text-[#A7A7AD] hover:text-white hover:bg-white hover:dark:bg-[#1A1A1F]'
                }`}
              >
                <suite.Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{localize(profile.language, suite.labelEn, suite.labelAr)}</span>
              </button>
            );
          })}
        </div>

        {/* Right Header Controls: Theme Toggle, Language Switch, User Profile */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Theme Toggle Button */}
          {toggleTheme && (
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 min-h-[36px] min-w-[38px] rounded-[12px] border border-[#232327] dark:border-[#232327] bg-[#F4F1EA] dark:bg-[#1A1A1F] text-[#6E6E75] dark:text-[#A7A7AD] hover:text-[#E4C766] hover:border-[#C9A227]/50 transition-all flex items-center justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
              title={isDarkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
              aria-label={L('Toggle light or dark theme')}
            >
              {isDarkMode ? <Sun className="w-4 h-4 text-[#E4C766]" /> : <Moon className="w-4 h-4 text-[#6E6E75] dark:text-[#A7A7AD]" />}
            </button>
          )}

          {/* Language Switcher Pill (EN | AR) */}
          <div className="flex items-center rounded-[12px] border border-[#232327] dark:border-[#232327] bg-[#F4F1EA] dark:bg-[#1A1A1F] p-0.5">
            <button
              type="button"
              onClick={() => updateLanguage('English')}
              className={`px-2.5 py-1 rounded-[12px] text-xs font-bold transition-all cursor-pointer ${
                !isAr ? 'bg-[#C9A227] text-white font-black shadow-xs' : 'text-[#6E6E75] dark:text-[#A7A7AD] hover:text-white'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => updateLanguage('Arabic')}
              className={`px-2.5 py-1 rounded-[12px] text-xs font-bold transition-all cursor-pointer ${
                isAr ? 'bg-[#C9A227] text-white font-black shadow-xs' : 'text-[#6E6E75] dark:text-[#A7A7AD] hover:text-white'
              }`}
            >
              AR
            </button>
          </div>

          {/* User Profile Pill Indicator */}
          <button
            type="button"
            onClick={() => {
              if (onNavigate) (onNavigate as any)('profile');
              else setShowPassportModal(true);
            }}
            className="flex items-center gap-2 px-3 py-1.5 min-h-[36px] rounded-full border border-[#232327] dark:border-[#232327] bg-[#F4F1EA] dark:bg-[#1A1A1F] hover:bg-white hover:dark:bg-[#1A1A1F] hover:border-[#C9A227]/50 transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
            aria-label={localize(profile.language, 'Open user profile', 'فتح الملف الشخصي')}
          >
            <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-[#B08F1F] to-[#C9A227] flex items-center justify-center text-xs font-bold text-white shadow-xs">
              {profile.name ? profile.name.charAt(0).toUpperCase() : <User className="w-3.5 h-3.5" />}
            </div>
            <span className="text-xs font-medium text-[#08080A] dark:text-[#F4F1EA] max-w-[120px] truncate hidden md:inline">
              {localize(profile.language, `Welcome, ${profile.name || 'User'}`, `مرحباً، ${profile.name || 'المستخدم'}`)}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-[#6E6E75] dark:text-[#A7A7AD]" />
          </button>
        </div>
      </header>
      )}

      {/* ── BODY SHELL: DESKTOP SIDEBAR + MAIN CONTENT ── */}
      <div className="flex flex-1 min-h-0 overflow-hidden relative">

        {/* ── DESKTOP LEFT SIDEBAR (Fallback when onMenuClick is not provided) ── */}
        {!onMenuClick && (
        <aside className="hidden lg:flex flex-col justify-between w-64 shrink-0 bg-white dark:bg-[#1A1A1F] border-e border-[#232327] dark:border-[#232327] p-4 overflow-y-auto custom-scrollbar">
          {/* Main Sidebar Navigation Links */}
          <div className="space-y-1">
            {/* Home */}
            <button
              type="button"
              onClick={() => handleSelectSection(null)}
              aria-current={activeTab === 'hub' && !selectedSectionLanding ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[12px] text-xs transition-all cursor-pointer text-start ${
                activeTab === 'hub' && !selectedSectionLanding
                  ? 'font-bold bg-[#C9A227] text-white shadow-md shadow-[#C9A227]/30 border border-[#C9A227]/40'
                  : 'font-semibold text-[#6E6E75] dark:text-[#A7A7AD] hover:text-[#08080A] hover:dark:text-[#F4F1EA] hover:bg-[#F4F1EA] hover:dark:bg-[#1A1A1F]'
              }`}
            >
              <Home className="w-4 h-4 text-[#C9A227] dark:text-[#E4C766]" />
              <span>{localize(profile.language, 'Home', 'الرئيسية')}</span>
            </button>

            {/* Visual Assistant Shortcut */}
            <button
              type="button"
              onClick={() => {
                setSelectedSectionLanding(null);
                handleSelectTab('vision');
              }}
              aria-current={activeTab === 'vision' ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[12px] text-xs transition-all cursor-pointer text-start ${
                activeTab === 'vision'
                  ? 'font-bold bg-[#C9A227] text-white shadow-md shadow-[#C9A227]/30 border border-[#C9A227]/40'
                  : 'font-semibold text-[#6E6E75] dark:text-[#A7A7AD] hover:text-[#08080A] hover:dark:text-[#F4F1EA] hover:bg-[#F4F1EA] hover:dark:bg-[#1A1A1F]'
              }`}
            >
              <Eye className="w-4 h-4 text-[#C9A227] dark:text-[#E4C766]" />
              <span>{localize(profile.language, 'Visual Assistant', 'المساعد البصري')}</span>
            </button>

            {/* The Six Official Product Sections */}
            <div className="pt-3 pb-1 px-3">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#C9A227] dark:text-[#E4C766]">
                {isAr ? 'الأقسام الرسمية (٦)' : L('Official Sections (6)')}
              </p>
            </div>

            {PRODUCT_SECTIONS.map((sec) => {
              const SecIcon = getSectionIconComponent(sec.iconName);
              const isSecActive = activeTab === 'hub' && selectedSectionLanding === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => handleSelectSection(sec.id)}
                  aria-current={isSecActive ? 'page' : undefined}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-[12px] text-xs transition-all cursor-pointer text-start ${
                    isSecActive
                      ? 'font-bold bg-[#C9A227] text-white shadow-md shadow-[#C9A227]/30 border border-[#C9A227]/40'
                      : 'font-semibold text-[#6E6E75] dark:text-[#A7A7AD] hover:text-[#08080A] hover:dark:text-[#F4F1EA] hover:bg-[#F4F1EA] hover:dark:bg-[#1A1A1F]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <SecIcon className="w-4 h-4 shrink-0 text-[#C9A227] dark:text-[#E4C766]" />
                    <span className="truncate">
                      {isAr ? `${sec.numericOrder}. ${sec.titleAr}` : `${sec.numericOrder}. ${sec.titleEn}`}
                    </span>
                  </div>
                  {isSecActive && (
                    <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" aria-hidden="true" />
                  )}
                </button>
              );
            })}

            {/* Essential Tools & Settings */}
            <div className="pt-3 pb-1 px-3">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#6E6E75]/70 dark:text-[#A7A7AD]/70">
                {isAr ? 'أدوات وإعدادات' : L('Tools & Settings')}
              </p>
            </div>

            {/* Users & Database (Admin Only) */}
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setSelectedSectionLanding(null);
                  handleSelectTab('admin');
                }}
                aria-current={activeTab === 'admin' ? 'page' : undefined}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-[12px] text-xs transition-all cursor-pointer text-start ${
                  activeTab === 'admin'
                    ? 'font-bold bg-[#C9A227] text-white shadow-md shadow-[#C9A227]/30 border border-[#C9A227]/40'
                    : 'font-semibold text-[#C9A227] dark:text-[#E4C766] hover:text-[#08080A] hover:dark:text-[#F4F1EA] hover:bg-[#F4F1EA] hover:dark:bg-[#1A1A1F] border border-[#C9A227]/20 bg-[#C9A227]/10'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Database className="w-4 h-4" />
                  <span>{localize(profile.language, 'Users & Database', 'إدارة المستخدمين وقاعدة البيانات')}</span>
                </div>
                <span className={`text-xs px-1.5 py-0.5 rounded-[12px] font-bold uppercase tracking-wider ${
                  activeTab === 'admin' ? 'bg-[#F4F1EA] dark:bg-[#0C0C0F] text-[#C9A227] dark:text-[#E4C766]' : 'bg-[#C9A227]/20 text-[#C9A227] dark:text-[#E4C766]'
                }`}>
                  {localize(profile.language, 'Admin', 'مشرف')}
                </span>
              </button>
            )}
          </div>

          {/* Bottom Sidebar Accessibility Reassurance Badge */}
          <div className="p-4 rounded-[16px] bg-[#F4F1EA] dark:bg-[#1A1A1F] border border-[#232327] dark:border-[#232327] space-y-2 mt-auto text-start shadow-sm">
            <div className="flex items-center gap-2 text-[#C9A227] dark:text-[#E4C766]">
              <div className="w-8 h-8 rounded-[12px] bg-[#C9A227]/20 flex items-center justify-center text-[#C9A227] dark:text-[#E4C766] shrink-0">
                <Accessibility className="w-4 h-4" />
              </div>
              <h4 className="text-xs font-bold text-[#08080A] dark:text-[#F4F1EA]">
                {localize(profile.language, 'Accessibility First', 'الإتاحة أولاً')}
              </h4>
            </div>
            <p className="text-xs text-[#6E6E75] dark:text-[#A7A7AD] leading-relaxed">
              {localize(
                profile.language,
                'Rafiqi supports comprehensive assistive technologies with full accessibility for all.',
                'تدعم تقنيات المساعدة والوصول الشامل مع مراعاة إمكانية الوصول للجميع.'
              )}
            </p>
          </div>

          {/* Desktop Sidebar Bottom Footer: User Info & Log Out */}
          <div className="pt-3 mt-3 border-t border-[#232327] dark:border-[#232327] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-[12px] bg-gradient-to-tr from-[#B08F1F] to-[#C9A227] flex items-center justify-center text-xs font-bold text-white shrink-0">
                {profile.name ? profile.name.charAt(0).toUpperCase() : <User className="w-4 h-4" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[#08080A] dark:text-[#F4F1EA] truncate">{profile.name || 'User'}</p>
                <p className="text-xs text-[#6E6E75] dark:text-[#A7A7AD] truncate">{profile.email || ''}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (onLogout) onLogout();
                else await logout();
              }}
              className="p-2 rounded-[12px] text-[#E58F99] hover:text-white bg-[#C43D4D] hover:bg-[#C43D4D] border border-[#C43D4D] transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:border-[#C43D4D] shrink-0"
              title={localize(profile.language, 'Log Out', 'تسجيل الخروج')}
              aria-label={localize(profile.language, 'Log Out', 'تسجيل الخروج')}
            >
              <LogOut className="w-4 h-4 rtl:rotate-180" />
            </button>
          </div>
        </aside>
        )}

        {/* ── MOBILE SLIDE-IN DRAWER SIDEBAR (Fallback when onMenuClick is not provided) ── */}
        {!onMenuClick && (
        <AnimatePresence>
          {isMobileSidebarOpen && (
            <>
              <motion.div
                initial={reduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setIsMobileSidebarOpen(false)}
                className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 lg:hidden"
              />
              <motion.aside
                initial={{ x: isAr ? '100%' : '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: isAr ? '100%' : '-100%' }}
                transition={{ type: 'spring', damping: 25, stiffness: 250 }}
                className={`fixed top-0 bottom-0 ${isAr ? 'right-0' : 'left-0'} w-72 bg-white dark:bg-[#1A1A1F] border-[#232327] dark:border-[#232327] z-50 p-5 flex flex-col justify-between shadow-2xl lg:hidden`}
              >
                <div className="space-y-4">
                  {/* Drawer Header */}
                  <div className="flex items-center justify-between pb-3 border-b border-[#232327] dark:border-[#232327]">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-[12px] bg-[#C9A227] flex items-center justify-center text-white">
                        <Brain className="w-4 h-4" />
                      </div>
                      <span className="font-bold text-[#08080A] dark:text-[#F4F1EA] text-base">Rafiqi</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsMobileSidebarOpen(false)}
                      className="p-2 rounded-[12px] text-[#6E6E75] dark:text-[#A7A7AD] hover:text-white"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Navigation Links */}
                  <div className="space-y-1">
                    {/* Home */}
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileSidebarOpen(false);
                        handleSelectSection(null);
                      }}
                      aria-current={activeTab === 'hub' && !selectedSectionLanding ? 'page' : undefined}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[12px] text-xs transition-all cursor-pointer text-start ${
                        activeTab === 'hub' && !selectedSectionLanding
                          ? 'font-bold bg-[#C9A227] text-white shadow-md shadow-[#C9A227]/30 border border-[#C9A227]/40'
                          : 'font-semibold text-[#6E6E75] dark:text-[#A7A7AD] hover:text-[#08080A] hover:dark:text-[#F4F1EA] hover:bg-[#F4F1EA] hover:dark:bg-[#1A1A1F]'
                      }`}
                    >
                      <Home className="w-4 h-4 text-[#C9A227] dark:text-[#E4C766]" />
                      <span>{localize(profile.language, 'Home', 'الرئيسية')}</span>
                    </button>

                    {/* Visual Assistant Shortcut */}
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileSidebarOpen(false);
                        setSelectedSectionLanding(null);
                        handleSelectTab('vision');
                      }}
                      aria-current={activeTab === 'vision' ? 'page' : undefined}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[12px] text-xs transition-all cursor-pointer text-start ${
                        activeTab === 'vision'
                          ? 'font-bold bg-[#C9A227] text-white shadow-md shadow-[#C9A227]/30 border border-[#C9A227]/40'
                          : 'font-semibold text-[#6E6E75] dark:text-[#A7A7AD] hover:text-[#08080A] hover:dark:text-[#F4F1EA] hover:bg-[#F4F1EA] hover:dark:bg-[#1A1A1F]'
                      }`}
                    >
                      <Eye className="w-4 h-4 text-[#C9A227] dark:text-[#E4C766]" />
                      <span>{localize(profile.language, 'Visual Assistant', 'المساعد البصري')}</span>
                    </button>

                    {/* The Six Official Product Sections */}
                    <div className="pt-3 pb-1 px-3">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-[#C9A227] dark:text-[#E4C766]">
                        {isAr ? 'الأقسام الرسمية (٦)' : L('Official Sections (6)')}
                      </p>
                    </div>

                    {PRODUCT_SECTIONS.map((sec) => {
                      const SecIcon = getSectionIconComponent(sec.iconName);
                      const isSecActive = activeTab === 'hub' && selectedSectionLanding === sec.id;
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => {
                            setIsMobileSidebarOpen(false);
                            handleSelectSection(sec.id);
                          }}
                          aria-current={isSecActive ? 'page' : undefined}
                          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-[12px] text-xs transition-all cursor-pointer text-start ${
                            isSecActive
                              ? 'font-bold bg-[#C9A227] text-white shadow-md shadow-[#C9A227]/30 border border-[#C9A227]/40'
                              : 'font-semibold text-[#6E6E75] dark:text-[#A7A7AD] hover:text-[#08080A] hover:dark:text-[#F4F1EA] hover:bg-[#F4F1EA] hover:dark:bg-[#1A1A1F]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <SecIcon className="w-4 h-4 shrink-0 text-[#C9A227] dark:text-[#E4C766]" />
                            <span className="truncate">
                              {isAr ? `${sec.numericOrder}. ${sec.titleAr}` : `${sec.numericOrder}. ${sec.titleEn}`}
                            </span>
                          </div>
                          {isSecActive && (
                            <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}

                    {/* Essential Tools & Settings */}
                    <div className="pt-3 pb-1 px-3">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-[#6E6E75]/70 dark:text-[#A7A7AD]/70">
                        {isAr ? 'أدوات وإعدادات' : L('Tools & Settings')}
                      </p>
                    </div>

                    {/* Users & Database (Admin Only) */}
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileSidebarOpen(false);
                          setSelectedSectionLanding(null);
                          handleSelectTab('admin');
                        }}
                        aria-current={activeTab === 'admin' ? 'page' : undefined}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-[12px] text-xs transition-all cursor-pointer text-start ${
                          activeTab === 'admin'
                            ? 'font-bold bg-[#C9A227] text-white shadow-md shadow-[#C9A227]/30 border border-[#C9A227]/40'
                            : 'font-semibold text-[#C9A227] dark:text-[#E4C766] hover:text-[#08080A] hover:dark:text-[#F4F1EA] hover:bg-[#F4F1EA] hover:dark:bg-[#1A1A1F] border border-[#C9A227]/20 bg-[#C9A227]/10'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <Database className="w-4 h-4" />
                          <span>{localize(profile.language, 'Users & Database', 'إدارة المستخدمين وقاعدة البيانات')}</span>
                        </div>
                        <span className={`text-xs px-1.5 py-0.5 rounded-[12px] font-bold uppercase tracking-wider ${
                          activeTab === 'admin' ? 'bg-[#F4F1EA] dark:bg-[#0C0C0F] text-[#C9A227] dark:text-[#E4C766]' : 'bg-[#C9A227]/20 text-[#C9A227] dark:text-[#E4C766]'
                        }`}>
                          {localize(profile.language, 'Admin', 'مشرف')}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Bottom Badge */}
                <div className="p-4 rounded-[16px] bg-[#F4F1EA] dark:bg-[#1A1A1F] border border-[#232327] dark:border-[#232327] space-y-1.5 text-start">
                  <div className="flex items-center gap-2 text-[#C9A227] dark:text-[#E4C766]">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <h4 className="text-xs font-bold text-[#08080A] dark:text-[#F4F1EA]">
                      {localize(profile.language, 'Accessibility First', 'الإتاحة أولاً')}
                    </h4>
                  </div>
                  <p className="text-xs text-[#6E6E75] dark:text-[#A7A7AD] leading-relaxed">
                    {localize(
                      profile.language,
                      'Designed for every learner with high contrast and assistive navigation.',
                      'مصممة لكل متعلم مع تباين عالي وملاحة تيسيرية متوافقة.'
                    )}
                  </p>
                </div>

                {/* Mobile Drawer Bottom User & Log Out */}
                <div className="pt-4 border-t border-[#232327] dark:border-[#232327] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-[12px] bg-gradient-to-tr from-[#B08F1F] to-[#C9A227] flex items-center justify-center text-xs font-bold text-white shrink-0">
                      {profile.name ? profile.name.charAt(0).toUpperCase() : <User className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#08080A] dark:text-[#F4F1EA] truncate">{profile.name || 'User'}</p>
                      <p className="text-xs text-[#6E6E75] dark:text-[#A7A7AD] truncate">{profile.email || ''}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setIsMobileSidebarOpen(false);
                      if (onLogout) onLogout();
                      else await logout();
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-[12px] text-[#E58F99] hover:text-white bg-[#C43D4D] hover:bg-[#C43D4D] border border-[#C43D4D] transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:border-[#C43D4D] shrink-0"
                    title={localize(profile.language, 'Log Out', 'تسجيل الخروج')}
                    aria-label={localize(profile.language, 'Log Out', 'تسجيل الخروج')}
                  >
                    <LogOut className="w-4 h-4 rtl:rotate-180" />
                    <span className="text-xs font-bold">{localize(profile.language, 'Log Out', 'خروج')}</span>
                  </button>
                </div>
              </motion.aside>
            </>
          )}
        </AnimatePresence>
        )}

        {/* ── MAIN CONTENT CONTAINER ──
            A plain container, not a second <main>: this screen renders inside the
            app shell's <main id="main-content">, and two nested landmarks with no
            names are worse than one. */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden relative pb-16 md:pb-0">
          <AnimatePresence mode="wait">

            {/* ═════════════════════════════════════════════════════════════════════
                VIEW: ACCESSIBLE DASHBOARD HUB (APPROVED BLUE-NAVY UI)
               ═════════════════════════════════════════════════════════════════════ */}
            {activeTab === 'hub' && (
              <motion.div
                key={selectedSectionLanding ? `section-landing-${selectedSectionLanding}` : 'hub-features-view'}
                initial={false}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="flex-1 w-full h-full overflow-y-auto custom-scrollbar px-4 pb-4 pt-6 sm:px-6 sm:pb-6 sm:pt-8 lg:px-8 lg:pb-8 lg:pt-10"
              >
                {selectedSectionLanding ? (
                  <SectionLandingView
                    sectionId={selectedSectionLanding}
                    profile={profile}
                    onNavigateBack={() => handleSelectSection(null)}
                    onSelectFeature={(feat) => {
                      if (feat.targetView === 'disability') {
                        if (feat.targetTab === 'vision' && feat.targetTool) {
                          openVisualTool(feat.targetTool as VisualToolId);
                        } else if (feat.targetTab) {
                          handleSelectTab(feat.targetTab as DisabilityTab);
                        }
                      } else if (feat.targetView) {
                        if (onNavigate) {
                          (onNavigate as any)(feat.targetView, feat.targetTab);
                        } else if (feat.targetTab) {
                          handleSelectTab(feat.targetTab as DisabilityTab);
                        }
                      } else if (feat.targetTool) {
                        openVisualTool(feat.targetTool as VisualToolId);
                      } else if (feat.targetTab) {
                        handleSelectTab(feat.targetTab as DisabilityTab);
                      }
                    }}
                    isDarkMode={isDarkMode}
                  />
                ) : (
                  <>
                    <HomeDashboard
                      profile={profile}
                      onSelectSection={handleSelectSection}
                      onSelectTab={handleSelectTab}
                      onNavigate={onNavigate}
                      onSignOut={() => {
                        if (onLogout) onLogout();
                        else void logout();
                      }}
                      onOpenThread={(threadId) => {
                        // Home carries one row only; it opens that saved conversation.
                        if (setProfile) setProfile({ ...profile, activeThreadId: threadId });
                        if (onNavigate) onNavigate('chat');
                      }}
                      isDarkMode={isDarkMode}
                    />

            </>
          )}
        </motion.div>
      )}

            {/* ═════════════════════════════════════════════════════════════════════
                SUB-VIEWS: PRESERVE REAL WORKING FUNCTIONALITY
               ═════════════════════════════════════════════════════════════════════ */}
            {activeTab === 'vision' && (
              <motion.div
                key="vision-view"
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="w-full h-full min-h-0"
              >
                <React.Suspense fallback={
                  <div className="flex-1 flex items-center justify-center p-8 text-[#6E6E75] dark:text-[#A7A7AD]">
                    <div className="w-8 h-8 border-2 border-[#C9A227] border-t-transparent rounded-full animate-spin" />
                  </div>
                }>
                  <VisionCompanionView
                    profile={profile}
                    setProfile={setProfile}
                    onNavigateBack={handleNavigateBack}
                    initialTool={selectedVisualTool}
                    onToolChange={setSelectedVisualTool}
                  />
                </React.Suspense>
              </motion.div>
            )}

            {activeTab === 'caregiver' && (
              <motion.div
                key="caregiver-view"
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="w-full h-full min-h-0"
              >
                <React.Suspense fallback={
                  <div className="flex-1 flex items-center justify-center p-8 text-[#6E6E75] dark:text-[#A7A7AD]">
                    <div className="w-8 h-8 border-2 border-[#C9A227] border-t-transparent rounded-full animate-spin" />
                  </div>
                }>
                  <CaregiverHub
                    profile={profile}
                    onNavigateBack={handleNavigateBack}
                    setProfile={setProfile}
                    onOpenPassport={() => setShowPassportModal(true)}
                  />
                </React.Suspense>
              </motion.div>
            )}

            {activeTab === 'org' && (
              <motion.div
                key="org-view"
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="w-full h-full min-h-0"
              >
                <React.Suspense fallback={
                  <div className="flex-1 flex items-center justify-center p-8 text-[#6E6E75] dark:text-[#A7A7AD]">
                    <div className="w-8 h-8 border-2 border-[#C9A227] border-t-transparent rounded-full animate-spin" />
                  </div>
                }>
                  <OrgDashboard profile={profile} onNavigateBack={handleNavigateBack} />
                </React.Suspense>
              </motion.div>
            )}

            {activeTab === 'chat' && (
              <motion.div
                key="chat-view"
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="w-full h-full min-h-0 flex flex-col p-2 sm:p-4 pb-0"
              >
                <div className="flex-1 min-h-0 bg-[#0C0C0F] rounded-[16px] shadow-xl border border-[rgba(72,139,190,0.22)] overflow-hidden relative flex flex-col">
                  <React.Suspense fallback={
                    <div className="flex-1 flex items-center justify-center p-8 text-[#6E6E75] dark:text-[#A7A7AD]">
                      <div className="w-8 h-8 border-2 border-[#C9A227] border-t-transparent rounded-full animate-spin" />
                    </div>
                  }>
                    <ChatInterface
                      ref={ref}
                      profile={profile}
                      onQuestionEvaluated={onQuestionEvaluated || (() => {})}
                      syncMessages={syncMessages || (() => {})}
                      onMenuClick={onMenuClick}
                      externalMessage={externalMessage}
                      onStreamingUpdate={onStreamingUpdate}
                      onSTTStateChange={onSTTStateChange}
                      isEmbedded={false}
                      setProfile={setProfile}
                      onNavigateBack={handleNavigateBack}
                    />
                  </React.Suspense>
                </div>
              </motion.div>
            )}

            {activeTab === 'progress' && (
              <motion.div
                key="progress-profile-view"
                initial={reduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="w-full h-full min-h-0 overflow-y-auto custom-scrollbar"
              >
                <React.Suspense fallback={
                  <div className="flex-1 flex items-center justify-center p-8 text-[#6E6E75] dark:text-[#A7A7AD]">
                    <div className="w-8 h-8 border-2 border-[#C9A227] border-t-transparent rounded-full animate-spin" />
                  </div>
                }>
                  <ProfilePage
                    profile={profile}
                    onMenuClick={onMenuClick}
                    setProfile={setProfile}
                    onNavigateBack={handleNavigateBack}
                    onNavigate={onNavigate}
                    isDarkMode={isDarkMode}
                    toggleTheme={toggleTheme}
                  />
                </React.Suspense>
              </motion.div>
            )}

            {activeTab === 'settings' && (
              <motion.div
                key="settings-view"
                initial={reduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="w-full h-full min-h-0 overflow-y-auto custom-scrollbar"
              >
                <React.Suspense fallback={
                  <div className="flex-1 flex items-center justify-center p-8 text-[#6E6E75] dark:text-[#A7A7AD]">
                    <div className="w-8 h-8 border-2 border-[#C9A227] border-t-transparent rounded-full animate-spin" />
                  </div>
                }>
                  <StudentSettingsView
                    profile={profile}
                    setProfile={setProfile}
                    onNavigateBack={handleNavigateBack}
                    onNavigate={onNavigate}
                    isDarkMode={isDarkMode}
                    toggleTheme={toggleTheme}
                    initialTab={initialSettingsTab}
                  />
                </React.Suspense>
              </motion.div>
            )}

            {activeTab === 'admin' && isAdmin && (
              <motion.div
                key="admin-view"
                initial={false}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="w-full h-full min-h-0 overflow-y-auto custom-scrollbar"
              >
                <React.Suspense fallback={
                  <div className="flex-1 flex items-center justify-center p-8 text-[#6E6E75] dark:text-[#A7A7AD]">
                    <div className="w-8 h-8 border-2 border-[#C9A227] border-t-transparent rounded-full animate-spin" />
                  </div>
                }>
                  <AdminDashboard
                    profile={profile}
                    onMenuClick={() => setIsMobileSidebarOpen(true)}
                    onNavigateBack={handleNavigateBack}
                  />
                </React.Suspense>
              </motion.div>
            )}

          </AnimatePresence>
        </div>
      </div>

      {/* Universal Accessibility Passport Modal */}
      <AccessibilityPassportModal
        isOpen={showPassportModal}
        onClose={() => setShowPassportModal(false)}
        profile={profile}
        setProfile={setProfile}
      />
    </div>
  );
});

export default DisabilityModeView;
