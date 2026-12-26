/**
 * Visual Companion (الرفيق البصري / المساعد البصري)
 * Life-assistant camera tool for blind and visually impaired users.
 * Reference-matched UI implementation with dark navy palette and teal primary action.
 */
import { readImageWithPrompt } from '../lib/visionRead';
import { loadPersonalizePreferences } from '../lib/personalizeEngine';
import { L } from '../lib/translations';
import React, { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import { ClampedNotice } from './ui/ClampedNotice';
import { motion, AnimatePresence } from 'motion/react';
import {
  Camera,
  CameraOff,
  Volume2,
  VolumeX,
  BookmarkPlus,
  Loader2,
  AlertTriangle,
  X,
  Trash2,
  Maximize2,
  Minimize2,
  Sparkles,
  Globe,
  MapPin,
  Search,
  BookOpen,
  ShoppingBag,
  GraduationCap,
  Banknote,
  Users,
  Palette,
  Compass,
  FileText,
  ArrowLeft,
  ArrowRight,
  RefreshCw,
  Clock,
  CheckCircle2,
  SlidersHorizontal,
  Upload,
  ShieldCheck,
  Play,
  Eye,
  Mic,
  MicOff,
  HelpCircle,
  MessageSquare,
  Send,
  Layers,
  Settings2,
  Copy,
  Check,
  ExternalLink,
  ScanLine,
  Calendar,
} from 'lucide-react';
import { triggerHapticAlert, parseNavGuidance } from '../lib/hapticNavEngine';
import { doc, setDoc } from 'firebase/firestore';
import { db, cleanDataForFirestore } from '../lib/firebase';
import { UserProfile, VisionMemory, SpatialObjectRecord } from '../types';
import { localize, isArabicLocale, isFrenchLocale, frOf } from '../lib/translations';
import { generateAdaptiveResponse } from '../services/gemini';
import { WordTracker, type WordRange } from '../lib/wordHighlight';
import { speak, cancelSpeech, unlockSpeechSynthesis, TTS_FAILURE_EVENT } from '../lib/tts';
import { hasMediaConsent, recordMediaConsent } from '../lib/mediaConsent';
import MediaConsentGate from './MediaConsentGate';
import { encryptVisionMemory, decryptVisionMemory } from '../lib/userCryptoEngine';
import { toast } from './Toast';
import {
  extractSpatialObjectsFromVision,
  recordObservedSpatialObjects,
  getSpatialObjects,
  querySpatialMemory,
  loadSpatialObjectsFromFirestore,
  formatTimeElapsed,
} from '../lib/spatialMemoryEngine';
import {
  createVisualCompanionSession,
  QUICK_VQA_PRESETS,
  SAFETY_DISCLAIMER_AR,
  SAFETY_DISCLAIMER_EN,
  validateUploadedImageFile,
  detectBarcodeFromCanvasOrImage,
  parseBarcodeScannerResult,
  parseExpiryDateResult,
  parseColorPatternResult,
  parseClothingAnalysisResult,
  parseStructuredDocument,
  parseClutteredObjectFinderResult,
  type BarcodeScannerResult,
  type ExpiryDateResult,
  type ColorPatternResult,
  type ClothingAnalysisResult,
  type StructuredDocumentResult,
  type ClutteredObjectFinderResult,
  type VisualQueryType,
} from '../lib/visualCompanionEngine';

export type VisualToolId = 'scene' | 'currency' | 'read' | 'color' | 'object' | 'face' | 'product';

export interface VisualToolConfig {
  id: VisualToolId;
  titleEn: string;
  titleAr: string;
  titleFr: string;
  shortDescEn: string;
  shortDescAr: string;
  shortDescFr: string;
  captureBtnEn: string;
  captureBtnAr: string;
  captureBtnFr: string;
  openCamBtnEn: string;
  openCamBtnAr: string;
  openCamBtnFr: string;
  uploadBtnEn: string;
  uploadBtnAr: string;
  uploadBtnFr: string;
  Icon: React.ComponentType<{ className?: string }>;
  badgeEn: string;
  badgeAr: string;
  badgeFr: string;
  keyboardShortcut: string;
  memoryType: 'object' | 'person';
  waitingEn: string;
  waitingAr: string;
  waitingFr: string;
  demoSampleEn: string;
  demoSampleAr: string;
  demoSampleFr: string;
}

const SHORT_TOOL: Record<string, [string, string]> = {
  scene: ['Scene', 'المشهد'],
  currency: ['Money', 'العملات'],
  read: ['Text', 'النصوص'],
  color: ['Colors', 'الألوان'],
  object: ['Objects', 'الأشياء'],
  face: ['Faces', 'الوجوه'],
  product: ['Products', 'المنتجات'],
};

export const VISUAL_TOOLS: VisualToolConfig[] = [
  {
    id: 'scene',
    titleEn: 'Visual Assistant & Safety',
    titleAr: 'المساعد البصري ووصف المشهد',
    titleFr: 'Assistant Visuel & Sécurité',
    shortDescEn: 'Describes surroundings, alerts to obstacles, and guides indoor/outdoor navigation.',
    shortDescAr: 'وصف فوري للمحيط وتنبيه من العوائق وتوجيه آمن للحركة الداخلية والخارجية.',
    shortDescFr: 'Description de l\'environnement, détection d\'obstacles et guidage sécurisé.',
    captureBtnEn: 'What is in front of me now?',
    captureBtnAr: 'ماذا أمامي الآن؟',
    captureBtnFr: 'Que se passe-t-il devant moi ?',
    openCamBtnEn: 'Open Camera for Scene Vision',
    openCamBtnAr: 'تشغيل الكاميرا لوصف المشهد',
    openCamBtnFr: 'Activer la caméra pour la scène',
    uploadBtnEn: 'Upload Scene Image',
    uploadBtnAr: 'رفع صورة مشهد',
    uploadBtnFr: 'Téléverser une image de scène',
    Icon: Eye,
    badgeEn: 'Scene & Safety',
    badgeAr: 'وصف المشهد والأمان',
    badgeFr: 'Scène & Sécurité',
    keyboardShortcut: 'V',
    memoryType: 'object',
    waitingEn: 'Analyzing scene and preparing voice description...',
    waitingAr: 'جاري تحليل المشهد ووصفه صوتياً...',
    waitingFr: 'Analyse de la scène en cours...',
    demoSampleEn: 'The image shows a study desk with a green potted plant in a white pot, books, and a blue mug. Lighting is natural and clear for indoor study.',
    demoSampleAr: 'تظهر الصورة على مكتب دراسة يحتوي على نبات أخضر في أصيص أبيض، وكتب مع مكتبية، وكوب أزرق على الطاولة. الإضاءة طبيعية ومناسبة للاستخدام في بيئة داخلية.',
    demoSampleFr: 'L\'image montre un bureau d\'étude avec une plante verte dans un pot blanc, des livres et une tasse bleue. L\'éclairage est naturel et bien adapté.',
  },
  {
    id: 'currency',
    titleEn: 'Cash & Banknote Reader',
    titleAr: 'قارئ العملات والنقود',
    titleFr: 'Lecteur de Monnaie et Billets',
    shortDescEn: 'Identifies banknotes and coins with high accuracy (EGP, USD, EUR, SAR).',
    shortDescAr: 'يتعرف على فئات العملات النقدية الورقية وينطق قيمتها فوراً بدقة عالية.',
    shortDescFr: 'Identifie les coupures et billets avec grande précision (EGP, USD, EUR, SAR).',
    captureBtnEn: 'Identify Banknote / Cash',
    captureBtnAr: 'فحص وقراءة العملة',
    captureBtnFr: 'Identifier le billet',
    openCamBtnEn: 'Open Camera for Cash Reader',
    openCamBtnAr: 'تشغيل الكاميرا لقراءة العملات',
    openCamBtnFr: 'Activer la caméra pour les billets',
    uploadBtnEn: 'Upload Banknote Image',
    uploadBtnAr: 'رفع صورة عملة نقدية',
    uploadBtnFr: 'Téléverser un billet',
    Icon: Banknote,
    badgeEn: 'Cash & Currency (EGP/USD/EUR/SAR)',
    badgeAr: 'نقود وعملات',
    badgeFr: 'Billets & Devises',
    keyboardShortcut: 'C',
    memoryType: 'object',
    waitingEn: 'Identifying banknote denomination and currency...',
    waitingAr: 'جاري فحص وقراءة فئة العملة النقدية...',
    waitingFr: 'Identification de la coupure en cours...',
    demoSampleEn: 'Denomination read: Two Hundred Egyptian Pounds (200 EGP). A photo cannot verify authenticity - check with a bank or shop if you are unsure.',
    demoSampleAr: 'تم قراءة الفئة: مئتا جنيه مصري (200 ج.م). الصورة ما تقدرش تتأكد إن العملة سليمة، فاسأل بنك أو محل لو مش متأكد.',
    demoSampleFr: 'Coupure lue : deux cents livres égyptiennes (200 EGP). Une photo ne peut pas confirmer l\'authenticité.',
  },
  {
    id: 'read',
    titleEn: 'Printed Text & Sign OCR',
    titleAr: 'قراءة النصوص واللافتات (OCR)',
    titleFr: 'Lecture de Textes & Panneaux',
    shortDescEn: 'Instant text recognition from classroom whiteboards, medicine boxes, signs, and books.',
    shortDescAr: 'استخراج وقراءة النصوص المطبوعة واللافتات والسبورة وعبوات الأدوية صوتياً.',
    shortDescFr: 'Reconnaissance instantanée des textes imprimés, panneaux et documents.',
    captureBtnEn: 'Read Text Aloud',
    captureBtnAr: 'قراءة النص واللافتات',
    captureBtnFr: 'Lire le texte à voix haute',
    openCamBtnEn: 'Open Camera for Text OCR',
    openCamBtnAr: 'تشغيل الكاميرا لقراءة النصوص',
    openCamBtnFr: 'Activer la caméra pour la lecture',
    uploadBtnEn: 'Upload Document or Sign',
    uploadBtnAr: 'رفع صورة نص أو لافتة',
    uploadBtnFr: 'Téléverser un document ou panneau',
    Icon: FileText,
    badgeEn: 'Text & Signs OCR',
    badgeAr: 'نصوص ولافتات OCR',
    badgeFr: 'Texte & Enseignes',
    keyboardShortcut: 'T',
    memoryType: 'object',
    waitingEn: 'Reading text and extracting content...',
    waitingAr: 'جاري قراءة النص واستخراج المحتوى...',
    waitingFr: 'Lecture du texte visible...',
    demoSampleEn: 'Text read: Lecture room 204. Advanced Cognitive Computing. Lecture begins on Sunday at 10:00 AM.',
    demoSampleAr: 'النص المكتوب: قاعة المحاضرات 204. الحوسبة المعرفية المتقدمة. موعد المحاضرة القادمة يوم الأحد الساعة العاشرة صباحاً.',
    demoSampleFr: 'Texte lu : Salle de cours 204. Informatique cognitive avancée. Cours dimanche à dix heures.',
  },
  {
    id: 'color',
    titleEn: 'Color & Outfit Matcher',
    titleAr: 'فحص وتنسيق الألوان',
    titleFr: 'Harmonie des Couleurs & Tenue',
    shortDescEn: 'Identifies garment colors, patterns, and recommends coordinated complementary outfits.',
    shortDescAr: 'فحص درجات ألوان الملابس والمقتنيات وتقديم نصائح لتنسيق الألوان المتناسقة.',
    shortDescFr: 'Détecte les nuances de vêtements et conseille des associations harmonieuses.',
    captureBtnEn: 'Detect Color & Match Outfit',
    captureBtnAr: 'فحص وتنسيق الألوان',
    captureBtnFr: 'Analyser la tenue et les couleurs',
    openCamBtnEn: 'Open Camera for Color Matcher',
    openCamBtnAr: 'تشغيل الكاميرا لفحص الألوان',
    openCamBtnFr: 'Activer la caméra pour les couleurs',
    uploadBtnEn: 'Upload Garment Image',
    uploadBtnAr: 'رفع صورة ملابس',
    uploadBtnFr: 'Téléverser un vêtement',
    Icon: Palette,
    badgeEn: 'Garment & Color Harmony',
    badgeAr: 'الألوان والملابس',
    badgeFr: 'Couleurs & Tenue',
    keyboardShortcut: 'K',
    memoryType: 'object',
    waitingEn: 'Analyzing garment colors, patterns, and styling...',
    waitingAr: 'جاري فحص درجات الألوان وتنسيق المظهر...',
    waitingFr: 'Analyse des couleurs et du style vestimentaire...',
    demoSampleEn: 'The shirt is navy blue with fine white stripes. It coordinates perfectly with beige, grey, or khaki trousers for a formal or casual look.',
    demoSampleAr: 'القميص لونه كحلي داكن مقلم بخطوط بيضاء رفيعة، ويتناسق بشكل ممتاز مع بنطال بلون بيج أو رمادي فاتح لمظهر أنيق ومتناسق.',
    demoSampleFr: 'La chemise est bleu marine à fines rayures blanches. Elle s\'associe parfaitement avec un pantalon beige ou gris clair.',
  },
  {
    id: 'object',
    titleEn: 'Spatial Memory & Item Finder',
    titleAr: 'الذاكرة المكانية وكشف الأشياء',
    titleFr: 'Localisateur d\'Objets & Espace',
    shortDescEn: 'Locates keys, wallets, phones, and glasses with spatial clock-face hints.',
    shortDescAr: 'تحديد أماكن المفاتيح والنظارات والمحفظة بنظام اتجاه عقارب الساعة والمسافة.',
    shortDescFr: 'Localise les clés, portefeuilles et téléphones avec repères spatiaux.',
    captureBtnEn: 'Locate Objects & Items',
    captureBtnAr: 'كشف مكان الأشياء',
    captureBtnFr: 'Localiser les objets proches',
    openCamBtnEn: 'Open Camera for Item Finder',
    openCamBtnAr: 'تشغيل الكاميرا للبحث عن الأشياء',
    openCamBtnFr: 'Activer la caméra pour les objets',
    uploadBtnEn: 'Upload Room Image',
    uploadBtnAr: 'رفع صورة للبحث عن الغرض',
    uploadBtnFr: 'Téléverser une vue de la pièce',
    Icon: Compass,
    badgeEn: 'Spatial Object Recall',
    badgeAr: 'الأشياء والمقتنيات',
    badgeFr: 'Objets Spatiaux',
    keyboardShortcut: 'O',
    memoryType: 'object',
    waitingEn: 'Scanning room landmarks and detecting personal objects...',
    waitingAr: 'جاري البحث عن الأشياء ومعالم المكان...',
    waitingFr: 'Recherche des objets et repères spatiaux...',
    demoSampleEn: 'Item located: Your key ring is at 2 o\'clock, approximately 40 centimeters away on the table next to the laptop. The space ahead is clear.',
    demoSampleAr: 'تم العثور على الغرض: ميدالية مفاتيحك موجودة عند اتجاه الساعة 2 على بعد حوالي 40 سم على الطاولة بجوار اللابتوب، والمسار أمام يدك سالك.',
    demoSampleFr: 'Objet localisé : votre trousseau de clés se trouve à deux heures, à environ quarante centimètres sur la table à côté de l\'ordinateur.',
  },
  {
    id: 'face',
    titleEn: 'Person & Face Recognition',
    titleAr: 'التعرف على الأشخاص والوجوه',
    titleFr: 'Reconnaissance de Personnes',
    shortDescEn: 'Recognizes people entering camera view, distance, facial expressions, and clothing.',
    shortDescAr: 'التعرف على الأشخاص في مجال الرؤية ومسافتهم وتعابير وجوههم وملابسهم.',
    shortDescFr: 'Reconnaît les personnes dans le champ, la distance et les expressions.',
    captureBtnEn: 'Recognize Person in Frame',
    captureBtnAr: 'التعرف على الأشخاص',
    captureBtnFr: 'Reconnaître la personne',
    openCamBtnEn: 'Open Camera for Person Recognition',
    openCamBtnAr: 'تشغيل الكاميرا للتعرف على الأشخاص',
    openCamBtnFr: 'Activer la caméra pour les visages',
    uploadBtnEn: 'Upload Person Image',
    uploadBtnAr: 'رفع صورة شخص',
    uploadBtnFr: 'Téléverser une photo de personne',
    Icon: Users,
    badgeEn: 'Person & Proximity',
    badgeAr: 'الأشخاص والوجوه',
    badgeFr: 'Personnes & Proximité',
    keyboardShortcut: 'F',
    memoryType: 'person',
    waitingEn: 'Detecting people and matching recognized faces...',
    waitingAr: 'جاري التعرف على الشخص والوجوه الظاهرة...',
    waitingFr: 'Détection des personnes et visages...',
    demoSampleEn: 'A person is standing directly in front of you at about two meters distance, smiling and greeting you, wearing a dark green jacket.',
    demoSampleAr: 'يقف شخص أمامك مباشرة على مسافة مترين تقريباً، يبتسم ويرحب بك، ويرتدي سترة بلون زيتي داكن.',
    demoSampleFr: 'Une personne se tient directement devant vous à environ deux mètres, souriante et portant une veste vert foncé.',
  },
  {
    id: 'product',
    titleEn: 'Product, Barcode & Expiry',
    titleAr: 'فاحص المنتجات والباركود والصلاحية',
    titleFr: 'Produits, Code-barres & Péremption',
    shortDescEn: 'Scans barcodes, reads labels, and checks manufacturing and expiration dates.',
    shortDescAr: 'مسح الباركود، قراءة ملصقات العبوات، والتحقق الدقيق من تاريخ الصلاحية والإنتاج.',
    shortDescFr: 'Scanne les codes-barres, lit les étiquettes et vérifie les dates de péremption.',
    captureBtnEn: 'Inspect Packaging & Barcode',
    captureBtnAr: 'فحص العبوة والباركود',
    captureBtnFr: 'Examiner l\'emballage et code-barres',
    openCamBtnEn: 'Open Camera for Product Scanner',
    openCamBtnAr: 'تشغيل الكاميرا لفحص العبوات',
    openCamBtnFr: 'Activer la caméra pour les produits',
    uploadBtnEn: 'Upload Product Photo',
    uploadBtnAr: 'رفع صورة منتج',
    uploadBtnFr: 'Téléverser un produit',
    Icon: ShoppingBag,
    badgeEn: 'Barcode & Expiry',
    badgeAr: 'باركود وتاريخ الصلاحية',
    badgeFr: 'Code-barres & Péremption',
    keyboardShortcut: 'P',
    memoryType: 'object',
    waitingEn: 'Scanning product packaging, barcode, and expiry date...',
    waitingAr: 'جاري فحص العبوة والباركود وتاريخ الصلاحية...',
    waitingFr: 'Analyse de l\'emballage et date de péremption...',
    demoSampleEn: 'Product detected: Organic Whole Milk 1L. Barcode: 6223000123456. Expiration date: 15/12/2026. Packaging seal is intact.',
    demoSampleAr: 'تم فحص المنتج: حليب عضوي كامل الدسم عبوة 1 لتر. الباركود: 6223000123456. تاريخ الانتهاء: 15/12/2026. العبوة مغلقة بإحكام.',
    demoSampleFr: 'Produit détecté : Lait entier biologique 1L. Code-barres : 6223000123456. Date de péremption : 15/12/2026.',
  },
];

interface VisionCompanionViewProps {
  profile: UserProfile;
  setProfile?: (profile: UserProfile) => void;
  onNavigateBack?: () => void;
  initialTool?: VisualToolId;
  onToolChange?: (tool: VisualToolId) => void;
}

type Status = 'idle' | 'starting-camera' | 'ready' | 'analyzing' | 'camera-denied' | 'no-camera' | 'camera-in-use' | 'unsupported' | 'timeout';

const isArabicLang = (lang?: string) => isArabicLocale(lang);

export { cleanVisionDescription } from '../lib/visionCleaner';
import { cleanVisionDescription } from '../lib/visionCleaner';
import HandwritingReader from './HandwritingReader';
import GuidedPageReader from './GuidedPageReader';
import LabelReader from './LabelReader';
import LiveTextCamera from './LiveTextCamera';
import BarcodeReader from './BarcodeReader';
import SpatialMemoryTrajectoryView from './SpatialMemoryTrajectoryView';
import ParentalConsentModal from './ParentalConsentModal';
import { takePendingSharedFile } from '../lib/shareTarget';

/** Shows the text with the word being spoken marked. With no range it is the plain text. */
function renderWithSpokenWord(text: string, range: WordRange | null): React.ReactNode {
  if (!range || range.end > text.length) return text;
  return (
    <>
      {text.slice(0, range.start)}
      <mark data-spoken-word className="rounded px-0.5 bg-yellow-300 text-slate-900 font-bold">{text.slice(range.start, range.end)}</mark>
      {text.slice(range.end)}
    </>
  );
}

export default function VisionCompanionView({
  profile,
  setProfile,
  onNavigateBack,
  initialTool = 'scene',
  onToolChange,
}: VisionCompanionViewProps) {
  const isMinorStudent = Boolean((profile.age && profile.age < 18) || (profile as any).isMinor);
  const [showConsentModal, setShowConsentModal] = useState<boolean>(
    Boolean(isMinorStudent && !profile.parentalConsent?.verified)
  );

  // Phase 2 Visual Companion Session & Speech Accessibility Controls
  const [showHistoryModal, setShowHistoryModal] = useState<boolean>(false);
  const companionSessionRef = useRef(createVisualCompanionSession());
  const handlePauseSpeech = useCallback(() => {
    window.speechSynthesis?.pause();
  }, []);
  const handleResumeSpeech = useCallback(() => {
    window.speechSynthesis?.resume();
  }, []);

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isMountedRef = useRef<boolean>(true);
  const cameraSessionIdRef = useRef<number>(0);
  const isAcquiringCameraRef = useRef<boolean>(false);
  const activeAcquisitionPromiseRef = useRef<Promise<any> | null>(null);
  const cameraReadinessCleanupRef = useRef<(() => void) | null>(null);

  // Lifecycle: Automatically start camera on mount and safely cleanup tracks on unmount
  useEffect(() => {
    isMountedRef.current = true;
    isAcquiringCameraRef.current = false;
    if (!showConsentModal) {
      startCamera();
    }
    return () => {
      isMountedRef.current = false;
      cameraSessionIdRef.current++;
      isAcquiringCameraRef.current = false;
      cameraReadinessCleanupRef.current?.();
      cameraReadinessCleanupRef.current = null;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      if (activeAbortControllerRef.current) {
        activeAbortControllerRef.current.abort();
      }
    };
  }, []);

  // Monotonically increasing request ID & in-flight tracking to reject stale scene descriptions
  const activeRequestIdRef = useRef<number>(0);
  const lastObservationTimeRef = useRef<number>(0);
  const activeAbortControllerRef = useRef<AbortController | null>(null);
  const lastCaptureAttemptRef = useRef<number>(0);

  const [observationTimestamp, setObservationTimestamp] = useState<number | null>(() => {
    try {
      const raw = sessionStorage.getItem('rafiqi_vision_last_observation');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.timestamp) return parsed.timestamp;
      }
    } catch {}
    return null;
  });

  const [observationType, setObservationType] = useState<'live' | 'previous' | 'uncertain' | 'uploaded' | null>(() => {
    try {
      const raw = sessionStorage.getItem('rafiqi_vision_last_observation');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.description) return 'previous';
      }
    } catch {}
    return null;
  });

  const [status, setStatus] = useState<Status>('starting-camera');
  const [lastDescription, setLastDescription] = useState<string>(() => {
    try {
      const raw = sessionStorage.getItem('rafiqi_vision_last_observation');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.description) return parsed.description;
      }
    } catch {}
    return '';
  });
  const [lastSnapshot, setLastSnapshot] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [isSavingPerson, setIsSavingPerson] = useState(false);
  const [labelInput, setLabelInput] = useState('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showGuestAuthCard, setShowGuestAuthCard] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  // Word being spoken, only set from real word events of the voice. Empty when the voice sends none.
  const [spokenWord, setSpokenWord] = useState<WordRange | null>(null);
  const wordTrackerRef = useRef<WordTracker | null>(null);

  // Phase 6: Advanced Visual Intelligence States
  const [currentBarcodeResult, setCurrentBarcodeResult] = useState<BarcodeScannerResult | null>(null);
  const [currentExpiryResult, setCurrentExpiryResult] = useState<ExpiryDateResult | null>(null);
  const [currentColorPatternResult, setCurrentColorPatternResult] = useState<ColorPatternResult | null>(null);
  const [currentClothingResult, setCurrentClothingResult] = useState<ClothingAnalysisResult | null>(null);
  const [currentDocumentResult, setCurrentDocumentResult] = useState<StructuredDocumentResult | null>(null);

  // Supported languages: Arabic, English, French (Declared early for child callbacks)
  const [pageReaderOpen, setPageReaderOpen] = useState(false);
  // The section is read, written and spoken in the app's selected UI language, like every
  // other section. It used to keep a language of its own, guessed once when the section
  // mounted and saved in localStorage, so switching the app to English or French left the
  // whole section - tabs, headings, buttons, safety notice and answers - in Arabic.
  const uiLang: 'ar' | 'en' | 'fr' = isArabicLang(profile?.language)
    ? 'ar'
    : isFrenchLocale(profile?.language)
    ? 'fr'
    : 'en';
  const [companionLang, setCompanionLang] = useState<'ar' | 'en' | 'fr'>(uiLang);
  useEffect(() => {
    setCompanionLang(uiLang);
  }, [uiLang]);

  const isAr = companionLang === 'ar';

  // The assistant speaks with the phone's own voice only. When that gives no sound, say so on screen.
  const [voiceFailure, setVoiceFailure] = useState<string | null>(null);
  useEffect(() => {
    const onFail = (e: Event) => {
      const reason = (e as CustomEvent).detail?.reason;
      const msg = reason === 'unsupported'
        ? (companionLang === 'ar' ? 'المتصفح ده مبيدعمش القراءة الصوتية. جرّب Chrome.' : L('This browser cannot read aloud. Try Chrome.'))
        : (companionLang === 'ar'
            ? 'مفيش صوت اشتغل. اتأكد إن صوت الوسائط مش صفر وإن صوت عربي متثبت في إعدادات تحويل النص إلى كلام. الإجابة مكتوبة قدامك.'
            : L('No sound started. Check the media volume and that a voice is installed in the phone Text-to-speech settings. The answer is written on screen.'));
      setVoiceFailure(msg);
      toast.error(msg);
    };
    window.addEventListener(TTS_FAILURE_EVENT, onFail);
    return () => window.removeEventListener(TTS_FAILURE_EVENT, onFail);
  }, [companionLang]);

  // Layout direction follows the APP UI language, not the tool's content language,
  // so the scrollbar side and navigation stay consistent with the rest of the app.
  const isAppRtl = isArabicLang(profile.language);

  const t = useCallback(
    (en: string, ar: string, fr?: string) => {
      if (companionLang === 'ar') return ar;
      if (companionLang === 'fr') return fr || frOf(en);
      return en;
    },
    [companionLang]
  );

  // Active Visual Tool
  const [activeTool, setActiveTool] = useState<VisualToolId>(initialTool || 'scene');
  const activeToolRef = useRef<VisualToolId>(activeTool);
  activeToolRef.current = activeTool;
  const [readMode, setReadMode] = useState(initialTool === 'read');
  const [currencyMode, setCurrencyMode] = useState(initialTool === 'currency');
  const [faceMode, setFaceMode] = useState(initialTool === 'face');
  const [outfitMode, setOutfitMode] = useState(initialTool === 'color');
  const [navGuideMode, setNavGuideMode] = useState(false);
  const [shoppingMode, setShoppingMode] = useState(false);
  const [lectureMode, setLectureMode] = useState(false);
  const [readAction, setReadAction] = useState<'summarize' | 'read'>('summarize');

  // Assistive UX Modes & Controls (Beginner vs Advanced, Detail Level, Speech Rate)
  const [userMode, setUserMode] = useState<'beginner' | 'advanced'>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('rafiqi_vision_user_mode');
      if (saved === 'beginner' || saved === 'advanced') return saved;
    }
    return 'beginner';
  });

  const [detailLevel, setDetailLevel] = useState<'concise' | 'standard' | 'detailed'>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('rafiqi_vision_detail_level');
      if (saved === 'concise' || saved === 'standard' || saved === 'detailed') return saved;
    }
    return 'standard';
  });

  const [speechRate, setSpeechRate] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('rafiqi_vision_speech_rate');
      if (saved) {
        const parsed = parseFloat(saved);
        if (!isNaN(parsed) && parsed >= 0.5 && parsed <= 2.0) return parsed;
      }
    }
    return 1.0;
  });

  // Follow-Up Q&A about current image
  const [showFollowUp, setShowFollowUp] = useState(false);
  const [followUpQuestion, setFollowUpQuestion] = useState('');
  const [followUpHistory, setFollowUpHistory] = useState<{ role: 'user' | 'assistant'; text: string; timestamp: number }[]>([]);
  const [isAnsweringFollowUp, setIsAnsweringFollowUp] = useState(false);

  // Scene Comparison (Change Detection vs Previous Observation)
  const [comparisonResult, setComparisonResult] = useState<string | null>(null);
  const [isComparingScene, setIsComparingScene] = useState(false);
  const previousDescriptionRef = useRef<string>('');

  // Voice Command System (Web Speech Recognition)
  const [isVoiceCommandsActive, setIsVoiceCommandsActive] = useState(false);
  const [lastVoiceCommand, setLastVoiceCommand] = useState<string>('');
  const voiceRecognitionRef = useRef<any>(null);

  // Targeted Object Query & Saved Memories
  const [targetItemQuery, setTargetItemQuery] = useState('');
  const [memorySearchQuery, setMemorySearchQuery] = useState('');
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  // Quick-read readers behave as an accordion: only one reader can be open at a time.
  const [openQuickReader, setOpenQuickReader] = useState<'hand' | 'label' | 'live' | 'barcode' | null>(null);
  const [copiedText, setCopiedText] = useState(false);

  // Camera acquisition helper with prompt detection, proper timer cleanup, and prevention of retry cascades
  const getUserMediaSafe = async (mode: 'environment' | 'user'): Promise<MediaStream> => {
    let isPrompting = true; // Default true so all browsers (including Safari/iOS without permission query) get full 45s
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      try {
        const perm = await navigator.permissions.query({ name: 'camera' as PermissionName });
        isPrompting = perm.state === 'prompt';
      } catch {}
    }

    // Give users ample time (45s) for interactive system permission prompts and device spin-up
    const timeoutDuration = isPrompting ? 45000 : 20000;

    const attempts: MediaStreamConstraints[] = [
      {
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      },
      {
        video: {
          facingMode: { ideal: mode },
        },
        audio: false,
      },
      {
        video: true,
        audio: false,
      },
    ];

    let lastError: any = null;
    for (const constraints of attempts) {
      let timerId: ReturnType<typeof setTimeout> | null = null;
      let hasTimedOut = false;

      try {
        const stream = await new Promise<MediaStream>((resolve, reject) => {
          timerId = setTimeout(() => {
            hasTimedOut = true;
            reject(new Error('CAMERA_TIMEOUT'));
          }, timeoutDuration);

          navigator.mediaDevices.getUserMedia(constraints)
            .then((s) => {
              if (timerId) clearTimeout(timerId);
              if (hasTimedOut) {
                // If user granted permission late, immediately stop tracks to prevent leaked camera access
                s.getTracks().forEach((tr) => tr.stop());
                return;
              }
              resolve(s);
            })
            .catch((err) => {
              if (timerId) clearTimeout(timerId);
              if (!hasTimedOut) {
                reject(err);
              }
            });
        });

        if (stream && stream.getVideoTracks().length > 0) {
          return stream;
        }
      } catch (err: any) {
        lastError = err;
        // If timeout occurred, DO NOT cascade into attempt 2 and 3 — user is likely still prompted or camera hardware is unresponsive
        if (err?.message === 'CAMERA_TIMEOUT') {
          break;
        }
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          throw err;
        }
      }
    }

    throw lastError || new Error('NO_CAMERA_FOUND');
  };

  const startCamera = useCallback(
    async (mode: 'environment' | 'user' = facingMode) => {
      if (!hasMediaConsent(profile)) {
        setMediaConsentAction(() => () => startCamera(mode));
        return;
      }
      if (typeof window !== 'undefined' && !window.isSecureContext && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
        setStatus('unsupported');
        setAnnounce(companionLang === 'ar' ? 'يتطلب تشغيل الكاميرا اتصالاً آمناً (HTTPS).' : L('Camera requires a secure HTTPS connection.'));
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('unsupported');
        setAnnounce(companionLang === 'ar' ? 'متصفحك الحالي لا يدعم الوصول للكاميرا.' : L('Your browser does not support camera access.'));
        return;
      }

      // Serialize acquisitions to prevent concurrent hardware lockouts and NotReadableError
      const sessionId = ++cameraSessionIdRef.current;
      if (activeAcquisitionPromiseRef.current) {
        try {
          await activeAcquisitionPromiseRef.current;
        } catch {}
      }

      if (!isMountedRef.current || sessionId !== cameraSessionIdRef.current) {
        return;
      }

      cameraReadinessCleanupRef.current?.();
      cameraReadinessCleanupRef.current = null;
      isAcquiringCameraRef.current = true;
      setStatus('starting-camera');

      let currentPromise: Promise<void> | null = null;
      currentPromise = (async () => {
        try {
          if (streamRef.current) {
            streamRef.current.getTracks().forEach((tr) => tr.stop());
            streamRef.current = null;
          }
          const stream = await getUserMediaSafe(mode);

          if (!isMountedRef.current || sessionId !== cameraSessionIdRef.current) {
            stream.getTracks().forEach((tr) => tr.stop());
            return;
          }

          streamRef.current = stream;
          const video = videoRef.current;
          if (video) {
            video.srcObject = stream;
            video.muted = true;
            video.playsInline = true;
            video.setAttribute('playsinline', 'true');
            video.setAttribute('muted', 'true');

            let isResolved = false;
            let pollTimer: ReturnType<typeof setInterval> | null = null;

            const finalizeReady = () => {
              if (isResolved) return;
              if (!isMountedRef.current || sessionId !== cameraSessionIdRef.current) return;
              isResolved = true;
              if (pollTimer) {
                clearInterval(pollTimer);
                pollTimer = null;
              }
              if (video) {
                video.removeEventListener('loadedmetadata', checkDimensions);
                video.removeEventListener('canplay', checkDimensions);
                video.removeEventListener('loadeddata', checkDimensions);
                video.removeEventListener('playing', checkDimensions);
                video.removeEventListener('timeupdate', checkDimensions);
              }
              setStatus('ready');
              const activeToolConfig = VISUAL_TOOLS.find((t) => t.id === activeToolRef.current) || VISUAL_TOOLS[0];
              const toolCapLabel = companionLang === 'ar' ? activeToolConfig.captureBtnAr : companionLang === 'fr' ? activeToolConfig.captureBtnFr : L(activeToolConfig.captureBtnEn);
              setAnnounce(
                companionLang === 'ar'
                  ? `الكاميرا جاهزة. اضغط على «${toolCapLabel}» للفحص الفوري.`
                  : `Camera ready. Click "${toolCapLabel}" to analyze.`
              );
            };

            const checkDimensions = () => {
              const v = videoRef.current;
              if (v && v.videoWidth > 0 && v.videoHeight > 0) {
                finalizeReady();
              }
            };

            const markReady = () => {
              const v = videoRef.current;
              if (v && v.videoWidth > 0 && v.videoHeight > 0) {
                finalizeReady();
              } else {
                checkDimensions();
              }
            };

            cameraReadinessCleanupRef.current = () => {
              if (pollTimer) {
                clearInterval(pollTimer);
                pollTimer = null;
              }
              if (video) {
                video.removeEventListener('loadedmetadata', checkDimensions);
                video.removeEventListener('canplay', checkDimensions);
                video.removeEventListener('loadeddata', checkDimensions);
                video.removeEventListener('playing', checkDimensions);
                video.removeEventListener('timeupdate', checkDimensions);
              }
            };

            video.addEventListener('loadedmetadata', checkDimensions);
            video.addEventListener('canplay', checkDimensions);
            video.addEventListener('loadeddata', checkDimensions);
            video.addEventListener('playing', checkDimensions);
            video.addEventListener('timeupdate', checkDimensions);

            video.onloadedmetadata = () => markReady();
            video.oncanplay = () => markReady();

            if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
              markReady();
            } else {
              let checkCount = 0;
              pollTimer = setInterval(() => {
                checkCount++;
                const v = videoRef.current;
                if (v && v.videoWidth > 0 && v.videoHeight > 0) {
                  finalizeReady();
                } else if (checkCount >= 8) { // after ~400ms of active stream
                  if (stream.active && stream.getVideoTracks().some((t) => t.readyState === 'live')) {
                    finalizeReady();
                  } else if (checkCount >= 30) {
                    if (pollTimer) {
                      clearInterval(pollTimer);
                      pollTimer = null;
                    }
                  }
                }
              }, 50);
            }

            video.play().catch((playErr) => {
              console.warn('Video auto-play warning:', playErr);
            });
          } else if (isMountedRef.current && sessionId === cameraSessionIdRef.current) {
            setStatus('ready');
          }
        } catch (camErr: any) {
          if (!isMountedRef.current || sessionId !== cameraSessionIdRef.current) {
            return;
          }
          console.warn('Camera failed or timed out:', camErr);
          if (isMountedRef.current) {
            const errName = camErr?.name || '';
            const errMsg = camErr?.message || '';
            if (errMsg === 'CAMERA_TIMEOUT') {
              setStatus('timeout');
              setAnnounce(
                companionLang === 'ar'
                  ? 'استغرقت الكاميرا وقتاً طويلاً للاستجابة. يرجى التأكد من السماح بإذن الكاميرا ثم الضغط على إعادة المحاولة.'
                  : companionLang === 'fr'
                  ? 'Le délai d\'attente de la caméra a expiré. Veuillez autoriser l\'accès et réessayer.'
                  : 'Camera request timed out. Please allow camera permissions and click Retry.'
              );
            } else if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
              setStatus('camera-denied');
              setAnnounce(
                companionLang === 'ar'
                  ? 'تم حظر إذن الكاميرا. اضغط على رمز القفل بالمتصفح للسماح بالكاميرا، أو ارفع صورة.'
                  : L('Camera permission denied. Please allow access in browser or upload an image.')
              );
            } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError' || errMsg === 'NO_CAMERA_FOUND') {
              setStatus('no-camera');
              setAnnounce(
                companionLang === 'ar'
                  ? 'لم يتم العثور على كاميرا في هذا الجهاز. يمكنك توصيل كاميرا أو رفع صورة.'
                  : L('No camera found on this device. You can connect a webcam or upload a photo.')
              );
            } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
              setStatus('camera-in-use');
              setAnnounce(
                companionLang === 'ar'
                  ? 'الكاميرا قيد الاستخدام بواسطة تطبيق آخر. يرجى إغلاق التطبيقات الأخرى وإعادة المحاولة.'
                  : L('Camera is currently in use by another app. Please close other camera apps and retry.')
              );
            } else {
              setStatus('camera-denied');
              setAnnounce(
                companionLang === 'ar'
                  ? 'تعذر تشغيل الكاميرا. يمكنك إعادة المحاولة أو رفع صورة.'
                  : L('Camera access unavailable. You can retry or upload an image.')
              );
            }
          }
        } finally {
          isAcquiringCameraRef.current = false;
          if (activeAcquisitionPromiseRef.current === currentPromise) {
            activeAcquisitionPromiseRef.current = null;
          }
        }
      })();
      activeAcquisitionPromiseRef.current = currentPromise;
      await currentPromise;
    },
    [facingMode, companionLang, profile]
  );

  const stopCamera = useCallback(() => {
    cameraReadinessCleanupRef.current?.();
    cameraReadinessCleanupRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStatus('idle');
    setAnnounce(
      companionLang === 'ar'
        ? 'تم إيقاف الكاميرا.'
        : companionLang === 'fr'
        ? 'Caméra arrêtée.'
        : 'Camera stopped.'
    );
  }, [companionLang]);

  const handleSwitchTool = useCallback((toolId: VisualToolId) => {
    setActiveTool(toolId);
    setReadMode(toolId === 'read');
    setCurrencyMode(toolId === 'currency');
    setFaceMode(toolId === 'face');
    setOutfitMode(toolId === 'color');
    onToolChange?.(toolId);

    const tool = VISUAL_TOOLS.find((t) => t.id === toolId);
    if (tool) {
      const toolName = companionLang === 'ar' ? tool.titleAr : companionLang === 'fr' ? tool.titleFr : L(tool.titleEn);
      const msg = companionLang === 'ar' ? `تم تفعيل أداة: ${toolName}` : `Activated ${toolName}`;
      // Clear first: setting the same sentence again is silence, and switching back
      // and forth between two tools used to announce only the first switch.
      setAnnounce('');
      window.setTimeout(() => setAnnounce(msg), 60);
      // Move focus into the panel that just changed, the way a route change moves
      // focus to the new page.
      window.setTimeout(() => {
        const panel = document.getElementById('vision-tool-panel');
        if (panel) panel.focus({ preventScroll: true });
      }, 80);
    }

    if (!streamRef.current || !streamRef.current.active || status === 'idle') {
      startCamera();
    }
  }, [companionLang, onToolChange, status, startCamera]);

  useEffect(() => {
    if (initialTool && initialTool !== activeTool) {
      setActiveTool(initialTool);
      setReadMode(initialTool === 'read');
      setCurrencyMode(initialTool === 'currency');
      setFaceMode(initialTool === 'face');
      setOutfitMode(initialTool === 'color');
    }
  }, [initialTool]);

  // Spatial memory state
  const [showSpatialMemory, setShowSpatialMemory] = useState(false);
  const [spatialRecords, setSpatialRecords] = useState<SpatialObjectRecord[]>(() =>
    profile?.uid ? getSpatialObjects(profile.uid) : []
  );
  const [spatialQueryInput, setSpatialQueryInput] = useState('');
  const [spatialQueryResult, setSpatialQueryResult] = useState<string | null>(null);
  const [mediaConsentAction, setMediaConsentAction] = useState<(() => void) | null>(null);

  useEffect(() => {
    if (profile?.uid) {
      loadSpatialObjectsFromFirestore(profile.uid).then((records) => {
        if (isMountedRef.current && records && records.length > 0) {
          setSpatialRecords(records);
        }
      });
    }
  }, [profile?.uid]);

  // Raw encrypted vision-memory docs keyed by id, captured during decryption so
  // memories encrypted on ANOTHER device (undecryptable here) are written back
  // byte-for-byte instead of being destroyed by re-encryption.
  const encryptedMemoryRawRef = useRef<Record<string, any>>({});
  // Signature of the local decrypted/plaintext copy we last produced ourselves,
  // so the effect does not re-process its own output in a loop.
  const handledPlaintextSigRef = useRef<string>('');
  const VISION_MEMORY_RETENTION_DAYS = 90;

  // Decrypt stored vision memories for display, migrate legacy plaintext
  // records to encrypted ones, and prune memories older than the retention
  // period (see PRIVACY_SPECIFICATION.md - Data Retention).
  useEffect(() => {
    const raw = profile?.visionMemories;
    const uid = profile?.uid;
    if (!uid || !raw || raw.length === 0) return;

    const sig = raw.map((m: any) => `${m?.id}:${m?.encrypted === true ? 1 : 0}`).join('|');
    const hadEncrypted = raw.some((m: any) => m?.encrypted === true);
    const cutoff = Date.now() - VISION_MEMORY_RETENTION_DAYS * 24 * 60 * 60 * 1000;
    const hadExpired = raw.some((m: any) => {
      const ts = Date.parse(m?.createdAt || '');
      return !Number.isNaN(ts) && ts < cutoff;
    });
    // Skip only our own freshly produced local plaintext copy (loop guard).
    if (!hadEncrypted && !hadExpired && sig === handledPlaintextSigRef.current) return;

    let cancelled = false;
    (async () => {
      try {
        raw.forEach((m: any) => {
          if (m?.encrypted === true && m.id) encryptedMemoryRawRef.current[m.id] = m;
        });
        const decrypted = (
          await Promise.all(raw.map((m: any) => decryptVisionMemory(m, uid)))
        ).filter((m): m is VisionMemory => !!m);
        const fresh = decrypted.filter((m) => {
          const ts = Date.parse(m.createdAt || '');
          return Number.isNaN(ts) || ts >= cutoff;
        });
        if (cancelled || !isMountedRef.current) return;

        handledPlaintextSigRef.current = fresh.map((m) => `${m.id}:0`).join('|');
        if (setProfile) setProfile({ ...profile, visionMemories: fresh });

        // Persist only when the stored copy actually changes: legacy plaintext
        // to encrypt, or expired records to drop. Never rewrite ciphertext we
        // could not decrypt (other-device keys) - carry those raw docs over.
        const hadPlaintext = raw.some((m: any) => m && m.encrypted !== true);
        if (hadPlaintext || hadExpired) {
          const toWrite = await Promise.all(
            fresh.map((m) =>
              m.label === '\u{1F512}' && encryptedMemoryRawRef.current[m.id]
                ? encryptedMemoryRawRef.current[m.id]
                : encryptVisionMemory(m, uid)
            )
          );
          await setDoc(
            doc(db, `users/${uid}`),
            { visionMemories: cleanDataForFirestore(toWrite) },
            { merge: true }
          );
        }
      } catch (err) {
        console.error('Vision memory decryption/migration failed:', err);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.visionMemories, profile?.uid]);

  const memories = profile?.visionMemories || [];

  // Saved-memory search covers every saved item directly; category filter chips were removed
  // per Esraa's request (49718106) so one search box searches the whole memory.
  const filteredMemories = useMemo(() => {
    return memories.filter((m) => {
      const matchesSearch =
        !memorySearchQuery.trim() ||
        m.label.toLowerCase().includes(memorySearchQuery.toLowerCase()) ||
        m.description.toLowerCase().includes(memorySearchQuery.toLowerCase());
      return matchesSearch;
    });
  }, [memories, memorySearchQuery]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement)?.isContentEditable
      ) {
        return;
      }

      if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        handleSwitchTool('currency');
        describeScene(companionLang, undefined, undefined, false, 'currency');
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        handleSwitchTool('read');
        describeScene(companionLang, undefined, 'read', false, 'read');
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        cancelSpeech();
        setIsSpeaking(false);
      } else if (e.key === 'v' || e.key === 'V') {
        e.preventDefault();
        handleSwitchTool('scene');
        describeScene(companionLang, undefined, undefined, false, 'scene');
      } else if (e.key === 'o' || e.key === 'O') {
        e.preventDefault();
        handleSwitchTool('object');
        describeScene(companionLang, undefined, undefined, false, 'object');
      } else if (e.key === 'p' || e.key === 'P' || e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        handleSwitchTool('face');
        describeScene(companionLang, undefined, undefined, false, 'face');
      } else if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        handleSwitchTool('color');
        describeScene(companionLang, undefined, undefined, false, 'color');
      } else if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        describeScene(companionLang);
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        if (lastDescription) {
          speak(lastDescription, companionLang);
        }
      } else if (e.key === '?') {
        e.preventDefault();
        setShowShortcutsModal((prev) => !prev);
      } else if (e.key === 'Escape') {
        setShowShortcutsModal(false);
        setShowFollowUp(false);
        setShowSaveDialog(false);
        setShowSpatialMemory(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [companionLang, handleSwitchTool, status]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      setIsFullscreen(true);
      containerRef.current?.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const flipCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    startCamera(next);
  };

  const toggleUserMode = () => {
    const next = userMode === 'beginner' ? 'advanced' : 'beginner';
    setUserMode(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('rafiqi_vision_user_mode', next);
    }
    const msg = companionLang === 'ar'
      ? (next === 'advanced' ? 'تم تفعيل الوضع المتقدم مع كامل الأدوات والتحكم.' : 'تم تفعيل وضع المبتدئ البسيط.')
      : (next === 'advanced' ? 'Advanced mode enabled with all tools and controls.' : 'Beginner mode enabled.');
    setAnnounce(msg);
    speak(msg, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English', { rate: speechRate });
  };

  // One language setting for the app and the section: choosing it here is the same choice
  // as choosing it in the header, so the two switches can never disagree.
  const handleSelectLang = (lang: 'ar' | 'en' | 'fr') => {
    setCompanionLang(lang);
    if (setProfile) {
      setProfile({
        ...profile,
        language: (lang === 'ar' ? 'Arabic' : lang === 'fr' ? 'French' : 'English') as UserProfile['language'],
      });
    }
    const msg = lang === 'ar' ? 'تم ضبط اللغة على العربية.' : lang === 'fr' ? 'Langue définie sur le français.' : 'Language set to English.';
    setAnnounce(msg);
  };

  const handleSpeechRateChange = (newRate: number) => {
    setSpeechRate(newRate);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('rafiqi_vision_speech_rate', String(newRate));
    }
    const msg = companionLang === 'ar' ? `سرعة الصوت: ${newRate}x` : `Speech speed: ${newRate}x`;
    setAnnounce(msg);
    speak(msg, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English', { rate: newRate });
  };

  const handleDetailLevelChange = (newLevel: 'concise' | 'standard' | 'detailed') => {
    setDetailLevel(newLevel);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('rafiqi_vision_detail_level', newLevel);
    }
    const msg = companionLang === 'ar'
      ? (newLevel === 'concise' ? 'تم ضبط الوصف على الموجز.' : newLevel === 'detailed' ? 'تم ضبط الوصف على المفصل.' : 'تم ضبط الوصف على القياسي.')
      : `Detail level set to ${newLevel}.`;
    setAnnounce(msg);
  };

  const compareWithPreviousScene = async () => {
    if (!lastSnapshot) {
      toast.info(companionLang === 'ar' ? 'يرجى التقاط مشهد أولاً للمقارنة.' : L('Please capture a scene first to compare.'));
      return;
    }
    const prevDesc = previousDescriptionRef.current || sessionStorage.getItem('rafiqi_vision_last_observation');
    if (!prevDesc) {
      const msg = companionLang === 'ar'
        ? 'لا يوجد مشهد سابق مسجل للمقارنة معه بعد. التقط مشهداً ثانياً وسأقارنه لك.'
        : L('No previous scene recorded yet. Capture another frame and I will compare them.');
      toast.info(msg);
      speak(msg, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English', { rate: speechRate });
      return;
    }

    setIsComparingScene(true);
    setAnnounce(companionLang === 'ar' ? 'جاري مقارنة المشهد الحالي مع المشهد السابق...' : L('Comparing current scene with previous observation...'));

    const cleanData = lastSnapshot.replace(/^data:[^;]+;base64,/, '');
    const langMandate = companionLang === 'en'
      ? 'CRITICAL MANDATE: You MUST reply entirely in English. Do NOT use any Arabic characters.\n'
      : companionLang === 'fr'
      ? 'DIRECTIVE CRITIQUE : Vous DEVEZ répondre entièrement en français.\n'
      : 'توجيه حاسم: تحدث باللغة العربية الواضحة والسهلة والودودة.\n';

    const comparePrompt = `${langMandate}أنت مساعد بصري متخصص في مقارنة التغييرات المكانية لمساعدة شخص كفيف على إدراك ما استجد في المكان.
الوصف السابق للمكان: "${typeof prevDesc === 'string' ? prevDesc : (prevDesc as any)?.description || ''}"
الصورة الحالية ملتقطة الآن أمام الكاميرا.
تعليمات المقارنة:
1. اذكر التغييرات الواضحة فقط (أشخاص دخلوا أو خرجوا، أشياء تم تحريكها، عوائق استجدت).
2. إذا كان المشهد متطابقاً دون تغيير ملحوظ، قل مباشرة: "لا توجد تغييرات ملحوظة في المشهد أمامك، الوضع كما هو."
3. تحدث في جملتين فقط بلغة طبيعية وودودة بدون أي نجوم ماركداون (**).`;

    try {
      const res = await generateAdaptiveResponse(
        comparePrompt,
        { ...profile, language: companionLang === 'ar' ? 'Egyptian Ammiya' : companionLang === 'fr' ? 'French' : 'English' },
        [],
        [{ name: `compare_${Date.now()}.jpg`, type: 'image/jpeg', data: cleanData }]
      );
      const cleaned = cleanVisionDescription(res, companionLang);
      setComparisonResult(cleaned);
      setAnnounce(cleaned);
      speak(cleaned, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English', {
        rate: speechRate,
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false),
      });
    } catch (err) {
      const errCompare = companionLang === 'ar' ? 'تعذرت المقارنة حالياً، يرجى المحاولة ثانية.' : L('Could not compare scenes right now.');
      setComparisonResult(errCompare);
      speak(errCompare, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English', { rate: speechRate });
    } finally {
      setIsComparingScene(false);
    }
  };

  const handleAskFollowUp = async (customQ?: string) => {
    const query = customQ || followUpQuestion;
    if (!query.trim() || !lastSnapshot || isAnsweringFollowUp) return;
    setFollowUpQuestion('');
    setIsAnsweringFollowUp(true);
    const userMsg = query.trim();
    setFollowUpHistory((prev) => [...prev, { role: 'user', text: userMsg, timestamp: Date.now() }]);

    const cleanData = lastSnapshot.replace(/^data:[^;]+;base64,/, '');
    const langMandate = companionLang === 'en'
      ? 'CRITICAL MANDATE: You MUST reply entirely in English. Do NOT use any Arabic characters.\n'
      : companionLang === 'fr'
      ? 'DIRECTIVE CRITIQUE : Vous DEVEZ répondre entièrement en français.\n'
      : 'توجيه حاسم: تحدث باللغة العربية الواضحة والسهلة والودودة.\n';

    const followUpPrompt = `${langMandate}أنت مساعد بصري متخصص يجيب عن استفسار شخص كفيف حول الصورة الملتقطة المعروضة أمامه الآن بدقة وأمانة.
الوصف الأساسي السابق للصورة: "${lastDescription}"
سؤال المستخدم: "${userMsg}"
تعليمات الإجابة:
1. أجب بصدق واختصار بناءً على تفاصيل الصورة فقط.
2. حدد موضع الأشياء بالساعة التقديرية (مثلاً: على يمينك، عند الساعة 3).
3. إذا كان الشيء غير مرئي بالصورة قل ذلك صراحة واقترح توجيه الكاميرا.
تحدث في جملة أو جملتين بأسلوب ودود بدون نجوم ماركداون (**).`;

    try {
      const ans = await generateAdaptiveResponse(
        followUpPrompt,
        { ...profile, language: companionLang === 'ar' ? 'Egyptian Ammiya' : companionLang === 'fr' ? 'French' : 'English' },
        [],
        [{ name: `qa_${Date.now()}.jpg`, type: 'image/jpeg', data: cleanData }]
      );
      const cleaned = cleanVisionDescription(ans, companionLang);
      setFollowUpHistory((prev) => [...prev, { role: 'assistant', text: cleaned, timestamp: Date.now() }]);
      setAnnounce(cleaned);
      const voiceLang = companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English';
      speak(cleaned, voiceLang, { rate: speechRate, onStart: () => setIsSpeaking(true), onEnd: () => setIsSpeaking(false) });
    } catch (err) {
      const errMsg = companionLang === 'ar' ? 'تعذر الإجابة على السؤال حالياً، يرجى المحاولة ثانية.' : L('Could not answer follow-up question right now.');
      setFollowUpHistory((prev) => [...prev, { role: 'assistant', text: errMsg, timestamp: Date.now() }]);
      speak(errMsg, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English', { rate: speechRate });
    } finally {
      setIsAnsweringFollowUp(false);
    }
  };

  const toggleVoiceCommands = () => {
    if (!isVoiceCommandsActive && !hasMediaConsent(profile)) {
      setMediaConsentAction(() => toggleVoiceCommands);
      return;
    }
    if (isVoiceCommandsActive) {
      try { voiceRecognitionRef.current?.stop(); } catch {}
      setIsVoiceCommandsActive(false);
      const stopMsg = companionLang === 'ar' ? 'تم إيقاف الاستماع للأوامر الصوتية.' : L('Voice commands stopped.');
      setAnnounce(stopMsg);
      toast.info(stopMsg);
      return;
    }

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      const unsuppMsg = companionLang === 'ar' ? 'التعرف الصوتي غير مدعوم في متصفحك.' : L('Speech recognition is not supported in this browser.');
      toast.error(unsuppMsg);
      setAnnounce(unsuppMsg);
      speak(unsuppMsg, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English', { rate: speechRate });
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = false;
      rec.lang = companionLang === 'ar' ? 'ar-EG' : companionLang === 'fr' ? 'fr-FR' : 'en-US';

      rec.onresult = (event: any) => {
        const lastIndex = event.results.length - 1;
        const transcript = (event.results[lastIndex][0].transcript || '').trim().toLowerCase();
        setLastVoiceCommand(transcript);
        triggerHapticAlert('single-pulse');

        if (/ماذا|مشهد|أمام|شوف|انظر|look|scene|what/i.test(transcript)) {
          handleSwitchTool('scene');
          describeScene(companionLang, undefined, undefined, false, 'scene');
        } else if (/دواء|علاج|برشام|أقراص|اقراص|علبة دواء|medicine|medication|pills/i.test(transcript)) {
          handleSwitchTool('read');
          describeScene(companionLang, undefined, 'medicine', false, 'read');
        } else if (/فلوس|نقود|عملة|جنيه|cash|money|currency|banknote/i.test(transcript)) {
          handleSwitchTool('currency');
          describeScene(companionLang, undefined, undefined, false, 'currency');
        } else if (/ألوان|لون|ملابس|لبس|color|outfit/i.test(transcript)) {
          handleSwitchTool('color');
          describeScene(companionLang, undefined, undefined, false, 'color');
        } else if (/ابحث|مكان|أين|دور|غرض|شيء|find|locate|object|item/i.test(transcript)) {
          handleSwitchTool('object');
          describeScene(companionLang, undefined, undefined, false, 'object');
        } else if (/شخص|ناس|وجوه|وجه|مين|person|face|who/i.test(transcript)) {
          handleSwitchTool('face');
          describeScene(companionLang, undefined, undefined, false, 'face');
        } else if (/اسكت|توقف|وقف|اصمت|stop|quiet|silence/i.test(transcript)) {
          cancelSpeech();
          setIsSpeaking(false);
        } else if (/أعد|كرر|سمعني|ثاني|ثانية|repeat|replay/i.test(transcript)) {
          replaySpeech();
        } else if (/احفظ|ذاكرة|save|remember/i.test(transcript)) {
          openSaveDialog();
        } else if (/رجوع|ارجع|خروج|back|exit/i.test(transcript)) {
          onNavigateBack?.();
        } else if (showFollowUp) {
          handleAskFollowUp(transcript);
        }
      };

      rec.onerror = (e: any) => {
        console.warn('Voice command recognition error:', e);
        setIsVoiceCommandsActive(false);
      };
      rec.onend = () => {
        if (isMountedRef.current && isVoiceCommandsActive) {
          try { rec.start(); } catch {}
        } else {
          setIsVoiceCommandsActive(false);
        }
      };

      rec.start();
      voiceRecognitionRef.current = rec;
      setIsVoiceCommandsActive(true);
      triggerHapticAlert('double-pulse');
      const startMsg = companionLang === 'ar' ? 'الاستماع للأوامر الصوتية مفعّل. تحدث بأمرك الآن.' : L('Listening for voice commands. Speak now.');
      setAnnounce(startMsg);
      toast.success(startMsg);
    } catch (err) {
      console.error('Failed to start voice recognition:', err);
      setIsVoiceCommandsActive(false);
    }
  };

  const clearAllMemories = async () => {
    if (!profile?.uid || memories.length === 0) return;
    const prevMemories = memories;
    if (setProfile) setProfile({ ...profile, visionMemories: [] });
    const msg = companionLang === 'ar' ? 'اتمسحت كل ذاكرة الكاميرا.' : L('All camera memories deleted.');
    setAnnounce(msg);
    toast.info(msg);
    speak(msg, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English', { rate: speechRate });
    try {
      await setDoc(
        doc(db, `users/${profile.uid}`),
        { visionMemories: [] },
        { merge: true }
      );
    } catch (err) {
      console.error('Failed to sync full memory deletion:', err);
      if (setProfile) setProfile({ ...profile, visionMemories: prevMemories });
    }
  };

  const deleteMemory = async (memoryId: string) => {
    if (!profile?.uid) return;
    const updated = memories.filter((m) => m.id !== memoryId);
    if (setProfile) setProfile({ ...profile, visionMemories: updated });
    const msg = companionLang === 'ar' ? 'تم حذف العنصر من الذاكرة.' : L('Memory deleted.');
    setAnnounce(msg);
    toast.info(msg);
    try {
      const encrypted = await Promise.all(
        updated.map((m) =>
          m.label === '\u{1F512}' && encryptedMemoryRawRef.current[m.id]
            ? encryptedMemoryRawRef.current[m.id]
            : encryptVisionMemory(m, profile.uid)
        )
      );
      await setDoc(
        doc(db, `users/${profile.uid}`),
        { visionMemories: cleanDataForFirestore(encrypted) },
        { merge: true }
      );
    } catch (err) {
      console.error('Failed to sync memory deletion:', err);
    }
  };

  const captureFrame = (): string | null => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;

    if (video.paused && !video.ended) {
      video.play().catch(() => {});
    }

    const maxDim = 1280;
    let w = video.videoWidth;
    let h = video.videoHeight;
    if (w > maxDim || h > maxDim) {
      if (w > h) {
        h = Math.round((h * maxDim) / w);
        w = maxDim;
      } else {
        w = Math.round((w * maxDim) / h);
        h = maxDim;
      }
    }

    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(video, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.85);
  };

  // "Test Audio" only checks that the voice works. It never writes a sample result into the
  // Latest Result panel (the old canned descriptions looked like real findings).
  const playDemoSample = useCallback((lang: 'ar' | 'en' | 'fr' = companionLang, _targetTool: VisualToolId = activeTool) => {
    const testText =
      lang === 'ar'
        ? 'هذا اختبار للصوت. لو سمعت هذه الجملة فالصوت يعمل.'
        : lang === 'fr'
        ? 'Test audio. Si vous entendez cette phrase, la voix fonctionne.'
        : 'Audio test. If you can hear this sentence, the voice is working.';

    const voiceLang = lang === 'ar' ? 'Arabic' : lang === 'fr' ? 'French' : 'English';
    speak(testText, voiceLang, {
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
    });
  }, [companionLang, activeTool]);

  const describeScene = async (
    choiceLang?: 'ar' | 'en' | 'fr',
    forcedFrame?: string,
    forcedAction?: 'summarize' | 'read' | 'medicine',
    isUploadedPhoto: boolean = false,
    forcedTool?: VisualToolId
  ) => {
    const now = Date.now();
    if (now - lastCaptureAttemptRef.current < 750) {
      return;
    }
    lastCaptureAttemptRef.current = now;

    const targetLang = choiceLang || companionLang;
    setCompanionLang(targetLang);
    const effectiveTool = forcedTool || (forcedAction === 'read' ? 'read' : activeTool);
    if (forcedTool && forcedTool !== activeTool) {
      setActiveTool(forcedTool);
    }
    const activeReadAction = forcedAction || (effectiveTool === 'read' ? 'read' : readAction);
    if (forcedAction && forcedAction !== 'medicine') setReadAction(forcedAction);

    unlockSpeechSynthesis();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.resume();
      } catch {}
    }

    if (!forcedFrame && status === 'starting-camera') {
      const waitMsg =
        targetLang === 'ar'
          ? 'جاري تجهيز الكاميرا، يرجى الانتظار ثوانٍ معدودة ثم المحاولة مجدداً.'
          : L('Camera is still warming up, please wait a moment and try again.');
      toast.info(waitMsg);
      speak(waitMsg, targetLang === 'ar' ? 'Arabic' : targetLang === 'fr' ? 'French' : 'English');
      return;
    }

    if (!forcedFrame && status !== 'ready' && status !== 'analyzing') {
      const errNoCam =
        targetLang === 'ar'
          ? 'الكاميرا غير متاحة حالياً. يرجى تفعيل إذن الكاميرا وإعادة المحاولة أو استخدام زر رفع صورة يدوياً.'
          : L('Camera is not available. Please allow camera access, retry, or select Upload Image.');
      toast.info(errNoCam);
      speak(errNoCam, targetLang === 'ar' ? 'Arabic' : targetLang === 'fr' ? 'French' : 'English');
      return;
    }

    let frame = forcedFrame || captureFrame();
    if (!frame && !forcedFrame && videoRef.current && videoRef.current.readyState >= 1) {
      // Allow a brief moment for video frame buffer to decode
      await new Promise((r) => setTimeout(r, 200));
      frame = captureFrame();
    }
    if (!frame) {
      const errNoFrame =
        targetLang === 'ar'
          ? 'تعذر التقاط إطار واضح من الكاميرا حالياً. يرجى التأكد من تشغيل الكاميرا وإعادة المحاولة أو رفع صورة.'
          : L('Could not capture a valid camera frame. Please ensure camera is active and retry or upload an image.');
      toast.warning(errNoFrame);
      speak(errNoFrame, targetLang === 'ar' ? 'Arabic' : targetLang === 'fr' ? 'French' : 'English');
      return;
    }

    if (activeAbortControllerRef.current) {
      activeAbortControllerRef.current.abort();
      activeAbortControllerRef.current = null;
    }
    const abortController = new AbortController();
    activeAbortControllerRef.current = abortController;

    const currentReqId = ++activeRequestIdRef.current;
    const captureTimestamp = Date.now();
    lastObservationTimeRef.current = captureTimestamp;

    setLastSnapshot(frame);
    setStatus('analyzing');
    const activeToolConfig = VISUAL_TOOLS.find((t) => t.id === effectiveTool) || VISUAL_TOOLS[0];
    const waitingMsg =
      targetLang === 'ar'
        ? activeToolConfig.waitingAr
        : targetLang === 'fr'
        ? activeToolConfig.waitingFr
        : activeToolConfig.waitingEn;
    setAnnounce(waitingMsg);

    let prompt = '';
    const langMandate =
      targetLang === 'en'
        ? 'CRITICAL MANDATE: You MUST reply entirely in English. Do NOT use any Arabic characters or Arabic script whatsoever.\n'
        : targetLang === 'fr'
        ? 'DIRECTIVE CRITIQUE : Vous DEVEZ répondre entièrement en français. Ne produisez AUCUN caractère arabe.\n'
        : 'توجيه حاسم: تكلم بالعامية المصرية البسيطة بجمل قصيرة مناسبة للنطق الصوتي TTS.\n';

    if (effectiveTool === 'currency') {
      if (targetLang === 'ar') {
        prompt = `${langMandate}أنت رفيق ذكي ومتخصص في فحص وقراءة العملات النقدية الورقية والقطع المعدنية لمساعدة شخص كفيف عبر الكاميرا.
افحص الصورة بدقة بالغة واذكر فوراً:
1. القيمة والعملة: حدد الفئة واسم العملة وقولها مرة واحدة بوضوح. استخدم الأسماء المصرية المنطوقة: خمسة جنيه، عشرة، عشرين، خمسين، مية، ميتين (وللعملات الأجنبية: عشرين دولار، عشرة يورو، مية ريال).
2. لو مش متأكد من الفئة 100% (طيّة، تمويه، جزء مقطوع، إضاءة وحشة): متخمنش أبدًا. قول "مش متأكد، قرّب الورقة وافردها وجرب تاني".
3. لو فيه أكتر من ورقة: اقرأ كل ورقة لوحدها، ومتقولش المجموع إلا لو متأكد من كل ورقة.
4. الزيّف: لو الورقة باينة غير سليمة أو مشبوهة قول "مش قادر أتأكد إنها أصلية".
5. لو مفيش عملة واضحة: قل باختصار: "مش شايف عملة واضحة، افرد الورقة وقرّب الكاميرا في نور كويس".
تحدث بجملة أو جملتين بالعامية المصرية السهلة بدون أي نجوم ماركداون (**) أو عناوين روبوتية.`;
      } else if (targetLang === 'fr') {
        prompt = `${langMandate}Vous êtes un assistant expert en reconnaissance de devises et billets pour une personne aveugle ou malvoyante via sa caméra.
1. Dénomination et devise : Indiquez précisément la valeur et la monnaie (ex. : 200 livres égyptiennes, 20 dollars américains, 50 euros).
2. Ne devinez jamais : si vous n'êtes pas sûr à 100% (pli, flou, billet partiel), dites : "Je ne suis pas sûr, rapprochez le billet, dépliez-le et réessayez."
3. Plusieurs billets : lisez chaque billet séparément, et ne donnez un total que si chaque billet est certain.
4. Authenticité : si le billet semble suspect, dites : "Je ne peux pas confirmer que ce billet est authentique."
5. Si aucun billet n'est clairement visible : "Aucun billet identifiable, veuillez déplier la coupure sous un bon éclairage."
Fournissez 1 à 2 phrases directes sans astérisques markdown (**).`;
      } else {
        prompt = `${langMandate}You are an expert currency and banknote recognition assistant speaking aloud to a blind or low-vision user through their camera.
Examine the captured image with extreme precision and state:
1. Denomination & Currency: Name the denomination and currency once, clearly (e.g., 200 Egyptian Pounds, 20 US Dollars, 50 Euros).
2. Never guess: if you are not 100% certain (fold, blur, partial note, bad light), say "I'm not sure, please bring the note closer, unfold it and try again."
3. Multiple banknotes: read each one separately, and only give a total if you are certain about every note.
4. Authenticity: a photo cannot verify whether a note is genuine. Never call a note genuine or fake; say "I can only read the denomination; a photo can't confirm whether it is genuine."
5. If no banknote is clear: say "No clear currency detected in frame. Please unfold the banknote and ensure good lighting."
Deliver 1-2 conversational sentences without markdown asterisks (**) or robotic headings.`;
      }
    } else if (effectiveTool === 'color') {
      if (targetLang === 'ar') {
        prompt = `${langMandate}أنت رفيق ذكي متخصص في فحص الألوان وتنسيق الملابس والمقتنيات لمساعدة شخص كفيف عبر الكاميرا.
افحص الصورة بدقة واذكر:
1. الألوان الأساسية: حدد بدقة اللون الأساسي ودرجته (مثلاً: كحلي داكن، أزرق سماوي، زيتي، بيج، رمادي).
2. النقوش والتفاصيل: بين ما إذا كانت القطعة سادة أو مقلمة أو كاروهات.
3. تناسق الألوان: قدم نصيحة سريعة ومفيدة عن الألوان المناسبة لتنسيقها مع هذه القطعة.
تحدث بلغة عربية عامية ودودة في جملتين دون أي نجوم ماركداون (**).`;
      } else if (targetLang === 'fr') {
        prompt = `${langMandate}Vous êtes un assistant expert en détection de couleurs et coordination vestimentaire pour une personne aveugle ou malvoyante.
1. Nuances précises : Identifiez la couleur dominante et ses nuances (bleu marine, vert olive, beige, etc.).
2. Motif et texture : Indiquez si le vêtement est uni, rayé ou à carreaux.
3. Conseils d'association : Donnez un conseil rapide de combinaison vestimentaire harmonieuse sans astérisques markdown (**).`;
      } else {
        prompt = `${langMandate}You are an expert color and outfit matching assistant speaking aloud to a blind or low-vision user through their camera.
1. Primary Color & Shade: Accurately identify dominant colors and nuances (e.g., navy blue, olive green, charcoal grey, beige).
2. Pattern: Note if solid, striped, checked, or patterned.
3. Outfit Coordination: Offer practical advice on matching complementary colors.
Deliver 2 clear, conversational sentences without markdown asterisks (**).`;
      }
    } else if (effectiveTool === 'object') {
      if (targetLang === 'ar') {
        prompt = `${langMandate}أنت رفيق ذكي متخصص في الذاكرة المكانية والبحث عن الأشياء والمقتنيات الشخصية لشخص كفيف عبر الكاميرا.
ابحث في الصورة بدقة عن الأغراض الأساسية (مفاتيح، محفظة، هاتف، كوب، نظارة، حقيبة، قلم، شاحن):
1. الأشياء المكتشفة وموقعها: سمّ كل غرض ومكانه التوجيهي الدقيق بنظام عقارب الساعة والمسافة التقريبية (مثلاً: المفاتيح عند الساعة 2 على بعد 40 سم على الطاولة).
2. العوائق: نبه لأي عائق أمام حركة اليد.
تحدث بلغة عربية عامية واضحة ومباشرة بدون نجوم ماركداون (**).`;
      } else if (targetLang === 'fr') {
        prompt = `${langMandate}Vous êtes un assistant expert en localisation spatiale d'objets pour une personne aveugle ou malvoyante.
1. Objets et repères : Identifiez les objets personnels clés (clés, portefeuille, téléphone, tasse, lunettes) avec leur position relative en heures d'horloge et distance (ex. : clés à 2 heures, à 40 cm sur la table).
2. Dégagement : Précisez si l'accès est libre sans astérisques markdown (**).`;
      } else {
        prompt = `${langMandate}You are an expert spatial object finder speaking aloud to a blind or low-vision user through their camera.
Locate personal items (keys, wallet, phone, mug, glasses, bag):
1. Detected Items & Position: Name each item with clock-face direction and approximate distance (e.g., keys at 2 o'clock, 40 cm away on the desk).
2. Clearance: Note any obstacles before reaching.
Deliver 2 crisp sentences without markdown asterisks (**).`;
      }
    } else if (effectiveTool === 'face') {
      if (targetLang === 'ar') {
        prompt = `${langMandate}أنت رفيق ذكي متخصص في التعرف على الأشخاص والوجوه لمساعدة شخص كفيف عبر الكاميرا.
افحص ما إذا كان هناك شخص أمام الكاميرا:
1. وجود الأشخاص وموقعهم: هل يوجد شخص أمامك مباشرة، على اليمين، أو على اليسار، وعلى بعد كم تقريباً.
2. المظهر والتعبير: تعبير الوجه (مبتسم، يتحدث)، والملابس البارزة للمساعدة على تمييزه.
3. لا تحاول أبدًا تعرّف مين الشخص ولا تخمّن اسمه أو هويته. لو المستخدم سأل "مين ده؟" قول: "مقدرش أعرف الناس، بس أقدر أوصفلك مكانهم وتعبيرهم".
4. تحدث بلغة عربية ودودة وسلسة بدون نجوم ماركداون (**).`;
      } else if (targetLang === 'fr') {
        prompt = `${langMandate}Vous êtes un assistant expert en reconnaissance faciale et présence humaine pour une personne aveugle ou malvoyante.
1. Présence et distance : Indiquez la présence de personnes, leur position (en face, à droite, à gauche) et la distance approximative.
2. Expression et tenue : Notez l'expression (souriant, attentif) et la couleur principale des vêtements.
3. N'identifiez jamais la personne : si on vous demande qui c'est, répondez : "Je ne peux pas identifier les personnes, mais je peux décrire leur position et leur expression." Sans astérisques markdown (**).`;
      } else {
        prompt = `${langMandate}You are an expert person and face recognition assistant speaking aloud to a blind or low-vision user through their camera.
1. Person Presence & Distance: Note if someone is standing directly ahead, left, or right, and approximate distance.
2. Expression & Appearance: Note facial expression (smiling, speaking) and clothing color cues.
3. Never identify who the person is: if asked, say "I can't recognize people, but I can describe where they are and their expression."
Deliver 2 warm, natural sentences without markdown asterisks (**).`;
      }
    } else if (effectiveTool === 'product') {
      if (targetLang === 'ar') {
        prompt = `${langMandate}أنت فاحص وخبير في قراءة وفهم عبوات المنتجات الاستهلاكية والباركود وتاريخ الصلاحية لشخص كفيف.
المطلوب فحص العبوة وتوضيح ما يلي بدقة:
1. الباركود والاسم التجاري: اقرأ أرقام الباركود واسم المنتج والعلامة بدقة.
2. تواريخ الصلاحية والإنتاج: فرّق بوضوح بين تاريخ انتهاء الصلاحية وتاريخ الإنتاج ورقم التشغيلة. اقرأ التاريخ بالصيغة اللي قدامك (شهر/سنة) ومتسمّيش حاجة "تاريخ انتهاء" إلا لو مكتوب EXP أو "ينتهي". لو التاريخ مش واضح بالكامل قول "التاريخ غير واضح" ومتحزرش الشهر أو السنة أبدًا.
3. ملصق العبوة: اقرأ النصوص المطبوعة على الملصق حرفياً. لا تخترع مكونات أو ادعاءات غير مكتوبة.
4. تنبيه سلامة: وضح أن الفحص البصري استرشادي ولا يضمن صلاحية الاستهلاك.
تحدث في جملتين أو ثلاث جمل بدون نجوم ماركداون (**).`;
      } else {
        prompt = `${langMandate}You are an expert consumer packaging, barcode, and expiration date assistant for a blind user.
Instructions:
1. Barcode & Product Name: Read barcode digits and brand/product name verbatim.
2. Expiry vs. Production Dates: Differentiate expiration date (EXP) from manufacturing date (MFG/PRD) and batch number. Read the date exactly as printed; only call it an expiry date when EXP or "expiry" is written. If the date is not fully clear, say "the date is unclear" and never guess the month or year.
3. Visible Label: Read printed packaging text verbatim. Never invent ingredients or safety claims.
4. Safety Notice: State that visual reading is advisory and cannot guarantee consumption safety.
Deliver 2-3 crisp sentences without markdown asterisks (**).`;
      }
    } else if (activeReadAction === 'medicine') {
      if (targetLang === 'ar') {
        prompt = `${langMandate}أنت مساعد قراءة علب الأدوية لشخص كفيف عبر الكاميرا.
اقرأ من على العلبة حرفيًا زي ما هو مكتوب بالظبط:
1. اسم الدواء والتركيز (مثلاً: 500 مجم) والشكل (أقراص، شراب، حقن).
2. الجرعة المكتوبة على العلبة أو النشرة حرفيًا، وتاريخ الانتهاء لو ظاهر.
3. لو أي رقم أو كلمة مش واضحة قول "الجزء ده مش مقروء" ومتكملش تخمين.
4. ممنوع منعًا باتًا تنصح بجرعة، أو تقول إن الدواء مناسب أو آمن لحالته، أو تفسّر إستخدامه من عندك.
5. اختم دايمًا بجملة: "اسأل الصيدلي أو الدكتور قبل الاستخدام".
تحدث بالعامية المصرية البسيطة بدون نجوم ماركداون (**).`;
      } else if (targetLang === 'fr') {
        prompt = `${langMandate}Vous êtes un assistant de lecture de boîtes de médicaments pour une personne aveugle.
1. Lisez mot pour mot : le nom du médicament, le dosage (ex. 500 mg), la forme (comprimés, sirop), la posologie imprimée et la date d'expiration si visible.
2. Si un chiffre ou un mot est illisible, dites "cette partie est illisible" et ne devinez jamais.
3. Il est STRICTEMENT INTERDIT de conseiller une dose, de dire que le médicament convient ou est sûr, ou d'interpréter son usage.
4. Terminez toujours par : "Demandez conseil à votre pharmacien ou médecin avant utilisation."
Sans astérisques markdown (**).`;
      } else {
        prompt = `${langMandate}You are a medicine-package reading assistant speaking aloud to a blind user through their camera.
1. Read verbatim from the package: the medicine name, strength (e.g., 500 mg), form (tablets, syrup), the printed dosage instructions, and the expiry date if visible.
2. If any number or word is unclear, say "that part is not readable" and never guess.
3. You must NEVER recommend a dose, never say the medicine is suitable or safe for them, and never interpret its use.
4. Always end with: "Ask your pharmacist or doctor before use."
Deliver it in short clear sentences without markdown asterisks (**).`;
      }
    } else if (effectiveTool === 'read' || activeReadAction === 'read') {
      if (targetLang === 'ar') {
        prompt = `${langMandate}أنت تساعد شخصاً كفيفاً بقراءة النص المكتوب أو المطبوع في الصورة أمامه (كتاب، ورقة، شاشة، لافتة، منتج، أو مستند).
اقرأ كل النص الظاهر بوضوح وبالترتيب الصحيح كلمة بكلمة. لو في الصورة أرقام أو تواريخ أو مبالغ، انطقها بدقة.
لو لا يوجد نص واضح، قل باختصار: "لا يوجد نص واضح في الصورة، حاول تقريب الكاميرا". لا تستخدم أي نجوم ماركداون (**) أو عناوين روبوتية.`;
      } else {
        prompt = `${langMandate}You are helping a visually impaired person read text visible through their camera (a book, sign, screen, product label, or document).
Read out all visible text clearly in order, word for word. Pronounce numbers, dates, or prices accurately.
If no clear text is visible, say "No clear text detected, try moving closer". Do not use markdown asterisks or robotic headings.`;
      }
    } else {
      if (targetLang === 'ar') {
        prompt = `${langMandate}أنت رفيق ومساعد بصري ذكي يتحدث بصوته لشخص كفيف أو ضعيف البصر عبر الكاميرا.
انظر بدقة متناهية إلى ما يظهر أمام الكاميرا الآن، وقدم وصفاً مكانياً دقيقاً ومفيداً عملياً بالترتيب التالي:
1. الوصف فقط: صف اللي ظاهر فعلاً في الصورة. ممنوع تماماً تقول إن المسار أو الطريق أو المكان آمن، أو إن مفيش مخاطر أو عوائق حواليك. لو فيه عائق واضح في الإطار اذكره في مكانه، ولو الإطار مش بيوضح الأرض أو الطريق أو اللي حواليك قول كده بصراحة.
2. العناصر الأساسية: ثم صف الأشخاص والأشياء البارزة ومواقعها النسبية.
3. قراءة النصوص واللافتات: اقرأ أي نصوص أو عناوين ظاهرة بدقة.
4. الإيجاز والوضوح: تحدث بلغة عربية عامية سهلة وطبيعية وودودة، بدون أي نجوم ماركداون (**) أو شرطات أو عناوين روبوتية لكي يُنطق الشرح صوتياً بسلاسة.`;
      } else if (targetLang === 'fr') {
        prompt = `${langMandate}Vous êtes un assistant visuel expert parlant à voix haute pour une personne aveugle ou malvoyante via sa caméra.
1. Décrivez uniquement ce qui est visible : ne dites jamais que le passage, la zone ou la voie est sûre, dégagée ou sans danger. Si un danger est clairement visible sur l'image, nommez-le et situez-le. Si l'image ne montre pas le sol, le passage ou les alentours, dites-le clairement.
2. Objets et agencement : Décrivez les personnes, objets clés et leurs positions relatives.
3. Texte visible : Lisez fidèlement les panneaux, étiquettes ou textes visibles.
4. Concision et ton : Fournissez 2 à 3 phrases claires, naturelles et fluides, sans astérisques markdown (**) ni titres robotiques pour une synthèse vocale limpide.`;
      } else {
        prompt = `${langMandate}You are an expert visual companion speaking aloud to a blind or low-vision user through their camera.
Examine what is visible in front of the camera right now with utmost precision:
1. Describe only what is visible: never say the path, area or way ahead is safe, clear or free of hazards. If a hazard is clearly visible in the frame, name it and where it is. If the frame does not show the ground, the path or the surroundings, say so plainly.
2. Main Objects & Layout: Describe people, objects, and their relative positions.
3. Visible Text: Read any signs, labels, or visible text word-for-word.
4. Brevity & Tone: Deliver 2-3 crisp, natural, conversational sentences without markdown asterisks (**) or robotic headings so speech is smooth.`;
      }
    }

    // The preferred currency chosen in settings is passed to the reading, so the
    // control is not just stored: it shapes what the camera says about money.
    if (effectiveTool === 'currency') {
      const preferredCurrency = loadPersonalizePreferences().descriptions.currency;
      prompt += targetLang === 'ar'
        ? `\nالعملة المفضلة للمستخدم: ${preferredCurrency}. لو الورقة من عملة تانية قول اسمها صريح، ومتفترضش إنها ${preferredCurrency}.`
        : targetLang === 'fr'
        ? `\nDevise préférée de l'utilisateur : ${preferredCurrency}. Si le billet est d'une autre devise, nommez-la clairement et ne supposez pas qu'il s'agit de ${preferredCurrency}.`
        : `\nThe user's preferred currency is ${preferredCurrency}. If the note is a different currency, name it plainly and do not assume it is ${preferredCurrency}.`;
    }

    if (detailLevel === 'concise') {
      prompt += targetLang === 'ar'
        ? '\nمستوى الإيجاز: لخص النتيجة في جملة واحدة فقط واضحة عن اللي ظاهر في الصورة.'
        : targetLang === 'fr'
        ? '\nNiveau de détail : résumez en une seule phrase claire ce qui est réellement visible.'
        : '\nDetail level: Summarize in 1 concise sentence about what is actually visible.';
    } else if (detailLevel === 'detailed') {
      prompt += targetLang === 'ar'
        ? '\nمستوى التفصيل: قدم وصفاً دقيقاً في 3 إلى 4 جمل تشمل توزيع المكان والألوان والإضاءة والمواقع النسبية بالساعة.'
        : L('\nDetail level: Provide a thorough 3-4 sentence description detailing space, colors, lighting, and relative clock positions.');
    }

    if (effectiveTool === 'object' && targetItemQuery.trim()) {
      prompt += targetLang === 'ar'
        ? `\nالمستخدم يبحث بشكل خاص عن الغرض التالي: "${targetItemQuery.trim()}". هل تراه في الصورة؟ حدد مكانه بدقة بنظام الساعة والمسافة، وإن لم تره قل ذلك واقترح توجيه الكاميرا.`
        : `\nThe user is specifically searching for: "${targetItemQuery.trim()}". State if visible with clock-face direction and distance. If not visible, explicitly state so.`;
    }

    try {
      // A dense Arabic poster came back as "Arabic text throughout the
      // advertisement includes..." because the prompt asks for two or three
      // sentences and the model summarises the text to fit. Where text is the
      // point, transcribing it comes first and the sentence budget does not apply.
      if (effectiveTool === 'scene' || effectiveTool === 'object' || effectiveTool === 'color') {
        prompt +=
          targetLang === 'ar'
            ? '\nقاعدة النص: لو في أي كتابة في الصورة، انسخها الأول كلمة بكلمة في فقرة مستقلة وبلغتها الأصلية، وبعد كده اوصف المشهد. لو النص موجود، ممنوع تلخصه وممنوع تلتزم بحد جملتين أو تلاتة.'
            : targetLang === 'fr'
            ? "\nRègle du texte : s'il y a des écritures dans l'image, transcrivez-les d'abord mot pour mot, dans leur langue d'origine, puis décrivez la scène. Si du texte est présent, ne le résumez pas et ne respectez pas la limite de deux ou trois phrases."
            : '\nText rule: if there is any writing in the frame, transcribe it first, word for word, in its own paragraph and in the language it is written in, and only then describe the scene. When text is present, do not summarise it and do not keep to the two or three sentence limit.';
        // A poster's offer date came back as 15 February when it printed 10, and
        // a crossed-out price was replaced with one that made the saving add up.
        // For a blind user acting on an offer, a wrong digit is worse than an
        // honest "cannot read".
        prompt +=
          targetLang === 'ar'
            ? '\nقاعدة الأرقام: أي سعر أو تاريخ أو كمية أو وزن أو رقم، انقله رقم برقم زي ما هو مطبوع بالظبط. لو أي رقم مش واضح أو الخط باهت، قول إن الرقم مش مقروء بوضوح وماتدّيش رقم. ممنوع تستنتج أو تحسب رقم من السياق، وممنوع تبدّل رقم عشان الحساب يطلع مظبوط. لو في سعر مشطوب، انقل السعر المشطوب زي ما هو مكتوب.'
            : targetLang === 'fr'
            ? "\nRègle des nombres : tout prix, date, quantité, poids ou nombre doit être transcrit chiffre par chiffre, exactement comme imprimé. Si un chiffre est flou ou peu contrasté, dites que le nombre n'est pas lisible au lieu de donner un chiffre. N'inférez jamais un nombre à partir du contexte et ne le remplacez pas par un chiffre qui ferait tomber le calcul juste. Si un prix est barré, transcrivez le prix barré tel qu'il est imprimé."
            : '\nNumber rule: every price, date, quantity, weight or number must be transcribed digit by digit exactly as printed. If any digit is unclear or low contrast, say that the number cannot be read clearly instead of giving one. Never infer a number from context and never substitute a number that makes the arithmetic look right. If a price is crossed out, read the crossed-out price as printed.';
      }

      // The chat call carries the tutor persona, and it wins over the task
      // instruction: asked to read an Arabic sign it answered with a description
      // of where the Arabic was. The content call has no persona, so the mode
      // prompt is the only instruction the model sees.
      const read = await readImageWithPrompt(frame, prompt);
      if (!isMountedRef.current || currentReqId !== activeRequestIdRef.current || abortController.signal.aborted) return;
      if (!read.ok || !read.text) {
        setStatus('ready');
        setLastDescription(
          targetLang === 'ar'
            ? '⚠️ مقدرناش نقرأ الصورة دلوقتي. جرّب تاني بعد لحظة.'
            : targetLang === 'fr'
            ? "⚠️ Impossible de lire l'image pour le moment. Réessayez dans un instant."
            : '⚠️ Could not read the image right now. Please try again in a moment.'
        );
        return;
      }
      const result = read.text;

      if (!isMountedRef.current || currentReqId !== activeRequestIdRef.current || abortController.signal.aborted) return;

      setShowGuestAuthCard(false);

      if (result.startsWith('⚠️')) {
        setStatus('ready');
        setLastDescription(result);
        setAnnounce(result);
        const spoken = cleanVisionDescription(result, targetLang).replace(/[*_`~⚠️]/g, '').trim();
        speak(spoken, targetLang === 'ar' ? 'Arabic' : targetLang === 'fr' ? 'French' : 'English', { rate: speechRate });
        return;
      }

      const cleaned = cleanVisionDescription(result, targetLang);
      previousDescriptionRef.current = lastDescription;
      setLastDescription(cleaned);
      setStatus('ready');
      setAnnounce(cleaned);

      // Phase 6 Parsers
      if (effectiveTool === 'product' || /باركود|barcode|ean/i.test(cleaned)) {
        setCurrentBarcodeResult(parseBarcodeScannerResult(cleaned, undefined, targetLang));
      } else {
        setCurrentBarcodeResult(null);
      }
      if (effectiveTool === 'product' || /صلاحية|انتهاء|exp|mfg|prd/i.test(cleaned)) {
        setCurrentExpiryResult(parseExpiryDateResult(cleaned, targetLang));
      } else {
        setCurrentExpiryResult(null);
      }
      if (effectiveTool === 'color') {
        setCurrentColorPatternResult(parseColorPatternResult(cleaned, targetLang));
        if (/قميص|بنطال|ملابس|لبس|حذاء|فستان|shirt|trousers|dress|garment|jacket|pants/i.test(cleaned)) {
          setCurrentClothingResult(parseClothingAnalysisResult(cleaned, targetLang));
        } else {
          setCurrentClothingResult(null);
        }
      } else {
        setCurrentColorPatternResult(null);
        setCurrentClothingResult(null);
      }
      if (effectiveTool === 'read' && /فاتورة|إيصال|جدول|نموذج|invoice|receipt|table|form/i.test(cleaned)) {
        setCurrentDocumentResult(parseStructuredDocument(cleaned, targetLang));
      } else {
        setCurrentDocumentResult(null);
      }
      setObservationType(isUploadedPhoto ? 'uploaded' : forcedFrame ? 'previous' : 'live');
      setObservationTimestamp(captureTimestamp);
      if (!forcedFrame) {
        setComparisonResult(null);
      }

      try {
        sessionStorage.setItem('rafiqi_vision_last_observation', JSON.stringify({
          description: cleaned,
          timestamp: captureTimestamp,
          type: 'previous',
        }));
      } catch {}

      if (profile?.uid) {
        const extracted = extractSpatialObjectsFromVision(cleaned, profile.uid, targetLang);
        if (extracted.length > 0) {
          recordObservedSpatialObjects(profile.uid, extracted).then(() => {
            if (isMountedRef.current && profile.uid) {
              setSpatialRecords(getSpatialObjects(profile.uid));
            }
          });
        }
      }

      // Read aloud automatically
      const voiceLang = targetLang === 'ar' ? 'Arabic' : targetLang === 'fr' ? 'French' : 'English';
      speak(cleaned, voiceLang, {
        rate: speechRate,
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false),
        onError: () => setIsSpeaking(false),
      });
    } catch (err: any) {
      if (!isMountedRef.current || currentReqId !== activeRequestIdRef.current || abortController.signal.aborted || err?.name === 'AbortError') {
        return;
      }
      setStatus('ready');
      const errPrompt =
        targetLang === 'ar'
          ? 'مقدرتش أقرا الصورة دلوقتي، جرب تاني.'
          : L('I could not read the image right now, please try again.');
      setLastDescription(errPrompt);
      speak(errPrompt, targetLang === 'ar' ? 'Arabic' : targetLang === 'fr' ? 'French' : 'English', { rate: speechRate });
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processImageFile(file);
    e.target.value = '';
  };

  // Opens an image shared into the app from another app (WhatsApp etc.).
  const processImageFile = (file: File) => {
    // Phase 6 Requirement H: Comprehensive file validation
    const validation = validateUploadedImageFile(file);
    if (!validation.isValid) {
      const msg = companionLang === 'ar' ? validation.errorMessageAr! : L(validation.errorMessageEn)!;
      toast.error(msg);
      speak(msg, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English', { rate: speechRate });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setLastSnapshot(dataUrl);
      setStatus('ready');
      const announceText =
        companionLang === 'ar'
          ? `تم رفع صورة "${file.name}" بنجاح. جاري فحص الصورة...`
          : `Image "${file.name}" uploaded successfully. Analyzing image...`;
      toast.success(announceText);
      speak(announceText, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English', { rate: speechRate });
      describeScene(companionLang, dataUrl, undefined, true);
    };
    reader.readAsDataURL(file);
  };

  // An image shared into the app (share sheet) is handed over once on mount.
  useEffect(() => {
    const shared = takePendingSharedFile();
    if (shared) {
      processImageFile(shared);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const replaySpeech = () => {
    if (!lastDescription) return;
    const voiceLang = companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English';
    const cleaned = cleanVisionDescription(lastDescription, companionLang);
    // speak() cancels anything already playing itself, so no extra cancel()
    // here: back-to-back cancel()+speak() is what goes silent on Android.
    wordTrackerRef.current = new WordTracker(lastDescription);
    setSpokenWord(null);
    speak(cleaned, voiceLang, {
      rate: speechRate,
      onStart: () => setIsSpeaking(true),
      onEnd: () => { setIsSpeaking(false); setSpokenWord(null); },
      onError: () => { setIsSpeaking(false); setSpokenWord(null); },
      onBoundary: ({ charIndex, spokenText }) => {
        const r = wordTrackerRef.current?.next(spokenText, charIndex) ?? null;
        if (r) setSpokenWord(r);
      },
    });
  };

  const toggleSpeech = () => {
    if (isSpeaking) {
      cancelSpeech();
      setIsSpeaking(false);
      setSpokenWord(null);
    } else {
      replaySpeech();
    }
  };

  const toggleReadMode = () => {
    setReadMode((prev) => !prev);
  };

  const openSaveDialog = () => {
    if (!lastDescription) return;
    cancelSpeech();
    setLabelInput('');
    setIsSavingPerson(false);
    setShowSaveDialog(true);
  };

  const saveMemory = async () => {
    if (!labelInput.trim()) { setShowSaveDialog(false); return; }
    if (!profile?.uid) {
      setShowSaveDialog(false);
      const msg = companionLang === 'ar' ? 'يرجى تسجيل الدخول لحفظ الذاكرة.' : L("Please sign in to save memories.");
      setAnnounce(msg);
      speak(msg, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English');
      return;
    }
    const memory: VisionMemory = {
      id: `vm_${Date.now()}`,
      label: labelInput.trim(),
      description: lastDescription,
      createdAt: new Date().toISOString(),
      memoryType: isSavingPerson || activeTool === 'face' ? 'person' : 'object',
      imageUrl: lastSnapshot || undefined,
    };
    const prevMemories = memories;
    const updated = [...memories, memory];
    if (setProfile) setProfile({ ...profile, visionMemories: updated });
    setShowSaveDialog(false);
    const msg = companionLang === 'ar' ? `تم حفظ "${memory.label}".` : `Saved as "${memory.label}".`;
    setAnnounce(msg);
    speak(msg, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English');
    try {
      const encrypted = await Promise.all(
        updated.map((m) =>
          m.label === '\u{1F512}' && encryptedMemoryRawRef.current[m.id]
            ? encryptedMemoryRawRef.current[m.id]
            : encryptVisionMemory(m, profile.uid)
        )
      );
      await setDoc(
        doc(db, `users/${profile.uid}`),
        { visionMemories: cleanDataForFirestore(encrypted) },
        { merge: true }
      );
    } catch (err) {
      if (setProfile) setProfile({ ...profile, visionMemories: prevMemories });
    }
  };

  return (
    <div
      ref={containerRef}
      className={`vision-ref flex-1 flex flex-col h-full w-full bg-[#0A2342] text-[#F5F8FF] overflow-y-auto custom-scrollbar p-4 sm:p-6 lg:p-8 select-none transition-colors ${
        isFullscreen ? 'fixed inset-0 z-[99999] p-4 bg-[#0A2342]' : ''
      }`}
      dir={isAppRtl ? 'rtl' : 'ltr'}
    >
      {/* Screen-reader live region */}
      <div className="sr-only" role="status" aria-live="assertive" aria-atomic="true">
        {announce}
      </div>

      {voiceFailure && (
        <div role="alert" data-testid="vision-voice-error" className="mb-3 p-3 rounded-xl bg-[#0D4778]/60 border border-[#1769AA] text-xs text-white leading-relaxed flex items-start justify-between gap-2">
          <span>{voiceFailure}</span>
          <button type="button" onClick={() => setVoiceFailure(null)} className="min-w-[44px] min-h-[44px] font-bold text-[#7DD3FC] cursor-pointer">
            {companionLang === 'ar' ? 'إغلاق' : L('Close')}
          </button>
        </div>
      )}

      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleImageUpload}
        accept="image/*"
        aria-label={t('Upload photo for visual analysis', 'رفع صورة للتحليل البصري')}
        className="hidden"
        aria-hidden="true"
      />

      <div className="max-w-6xl mx-auto w-full space-y-3 sm:space-y-4 pb-20">
        {/* ── TOP ACCESSIBILITY & PREFERENCES TOOLBAR ── */}
        <div className="flex items-center justify-between gap-2 bg-[#082344]/80 p-1.5 rounded-2xl border border-[#07558A]/80 backdrop-blur-md">
          {onNavigateBack ? (
            <button
              type="button"
              onClick={onNavigateBack}
              data-testid="vision-navigate-back-btn"
              aria-label={t('Back to Dashboard Hub', 'الرجوع للوحة الميزات الرئيسية', 'Retour au tableau de bord')}
              title={t('Back to Dashboard Hub', 'الرجوع للوحة الميزات الرئيسية', 'Retour au tableau de bord')}
              className="min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-xl bg-[#082344] hover:bg-[#0D2542] border border-[#07558A] hover:border-[#1769AA]/60 text-[#B9CDE3] hover:text-white transition-all shadow-sm active:scale-95 flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
            >
              <ArrowLeft className="w-4 h-4 rtl:rotate-180 text-[#1769AA]" />
              <span className="text-xs font-bold hidden sm:inline">{t('Back', 'رجوع', 'Retour')}</span>
            </button>
          ) : (
            <div />
          )}

          <h1 className="flex-1 min-w-0 truncate text-sm font-black text-[#F5F8FF] px-1">{t('Visual Assistant', 'المساعد البصري', 'Assistant visuel')}</h1>
          <div className="relative flex items-center gap-2">
            {/* Voice Command Recognition Mic Toggle */}
            <button
              type="button"
              onClick={toggleVoiceCommands}
              data-testid="voice-commands-toggle"
              aria-label={
                isVoiceCommandsActive
                  ? t('Stop voice commands', 'إيقاف الأوامر الصوتية')
                  : t('Start voice commands', 'تشغيل الأوامر الصوتية')
              }
              title={
                isVoiceCommandsActive
                  ? t('Listening for commands...', 'جاري الاستماع للأوامر الصوتية...')
                  : t('Voice commands', 'أوامر صوتية')
              }
              className={`px-3 py-1.5 min-h-[48px] rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                isVoiceCommandsActive
                  ? 'bg-red-500/20 border-red-500 text-red-400 animate-pulse'
                  : 'bg-[#092747] border-[#07558A] text-[#B9CDE3] hover:text-white'
              }`}
            >
              {isVoiceCommandsActive ? (
                <Mic className="w-3.5 h-3.5 text-red-400 animate-bounce" />
              ) : (
                <MicOff className="w-3.5 h-3.5 text-[#B9CDE3]" />
              )}
              <span className="hidden">
                {isVoiceCommandsActive ? t('Listening...', 'استماع...') : t('Voice Commands', 'أوامر صوتية')}
              </span>
            </button>

            {/* One compact settings menu: mode, detail, speed, language, shortcuts, quick guide */}
            <button
              type="button"
              onClick={() => setShowSettingsMenu((v) => !v)}
              data-testid="vision-settings-toggle"
              aria-expanded={showSettingsMenu}
              aria-haspopup="true"
              aria-label={t('Settings', 'الإعدادات')}
              className="min-h-[48px] px-3 rounded-xl bg-[#092747] border border-[#07558A] text-[#B9CDE3] hover:text-white hover:border-[#1769AA] text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
            >
              <Settings2 className="w-4 h-4 text-[#1769AA]" aria-hidden="true" />
              <span>{t('Settings', 'الإعدادات')}</span>
            </button>
            {showSettingsMenu && (
              <div
                role="group"
                aria-label={t('Vision settings', 'إعدادات الرؤية')}
                onKeyDown={(e) => { if (e.key === 'Escape') setShowSettingsMenu(false); }}
                className="absolute end-0 top-full mt-2 z-30 w-[min(92vw,22rem)] p-3 rounded-2xl bg-[#082344] border border-[#07558A] shadow-2xl flex flex-col gap-3 text-start"
              >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#B9CDE3]">{t('Mode', 'الوضع')}</span>
            {/* Beginner / Advanced Mode Toggle */}
            <button
              type="button"
              onClick={toggleUserMode}
              data-testid="user-mode-toggle"
              aria-label={
                userMode === 'beginner'
                  ? t('Switch to Advanced Mode', 'التبديل إلى الوضع المتقدم')
                  : t('Switch to Beginner Mode', 'التبديل إلى الوضع المبسط')
              }
              className={`px-3 py-1.5 min-h-[48px] rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                userMode === 'beginner'
                  ? 'bg-sky-500/15 border-sky-400/70 text-sky-300'
                  : 'bg-[#1769AA]/15 border-[#1769AA]/40 text-[#1769AA]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{userMode === 'beginner' ? t('Mode: Simple', 'الوضع: مبسط') : t('Mode: Advanced', 'الوضع: متقدم')}</span>
            </button>


              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#B9CDE3]">{t('Detail', 'مستوى التفصيل')}</span>
            {/* Detail Level Selector */}
            <div
              data-testid="detail-level-selector"
              role="group"
              aria-label={t('Speech detail level', 'مستوى تفصيل الوصف')}
              className="flex items-center rounded-xl bg-[#0A2342] border border-[#07558A] p-0.5 text-xs"
            >
              <button
                type="button"
                onClick={() => handleDetailLevelChange('concise')}
                className={`px-2 py-1 rounded-xl font-bold transition-all ${
                  detailLevel === 'concise' ? 'bg-[#1769AA] text-white' : 'text-[#B9CDE3] hover:text-white'
                }`}
                title={t('Concise descriptions', 'أوصاف موجزة')}
              >
                {t('Concise', 'موجز')}
              </button>
              <button
                type="button"
                onClick={() => handleDetailLevelChange('standard')}
                className={`px-2 py-1 rounded-xl font-bold transition-all ${
                  detailLevel === 'standard' ? 'bg-[#1769AA] text-white' : 'text-[#B9CDE3] hover:text-white'
                }`}
                title={t('Standard descriptions', 'أوصاف متوسطة')}
              >
                {t('Standard', 'متوسط')}
              </button>
              <button
                type="button"
                onClick={() => handleDetailLevelChange('detailed')}
                className={`px-2 py-1 rounded-xl font-bold transition-all ${
                  detailLevel === 'detailed' ? 'bg-[#1769AA] text-white' : 'text-[#B9CDE3] hover:text-white'
                }`}
                title={t('Detailed comprehensive descriptions', 'أوصاف تفصيلية شاملة')}
              >
                {t('Detailed', 'مفصل')}
              </button>
            </div>


              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#B9CDE3]">{t('Speed', 'السرعة')}</span>
            {/* Speech Rate Selector */}
            <div
              data-testid="speech-rate-selector"
              role="group"
              aria-label={t('Speech playback speed', 'سرعة نطق الصوت')}
              className="flex items-center rounded-xl bg-[#0A2342] border border-[#07558A] p-0.5 text-xs"
            >
              {[0.75, 1.0, 1.25, 1.5].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => handleSpeechRateChange(rate)}
                  className={`px-1.5 py-1 rounded-xl font-bold transition-all ${
                    speechRate === rate ? 'bg-[#0878BD] text-white' : 'text-[#B9CDE3] hover:text-white'
                  }`}
                  title={`${rate}x`}
                >
                  {rate}x
                </button>
              ))}
            </div>


              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#B9CDE3]">{t('Language', 'اللغة')}</span>
            {/* Language Selector */}
            <div
              role="group"
              aria-label={t('Assistant language', 'لغة المساعد')}
              className="flex items-center rounded-xl bg-[#0A2342] border border-[#07558A] p-0.5 text-xs"
            >
              {(['ar', 'en', 'fr'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => handleSelectLang(lang)}
                  className={`px-2 py-1 rounded-xl font-bold uppercase transition-all ${
                    companionLang === lang ? 'bg-[#1769AA] text-white' : 'text-[#B9CDE3] hover:text-white'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>


              </div>
              <div className="flex flex-col gap-2">
            {/* Keyboard Shortcuts Help Dialog Trigger */}
            <button
              type="button"
              onClick={() => setShowShortcutsModal(true)}
              data-testid="shortcuts-help-btn"
              aria-label={t('Keyboard Shortcuts Help (?)', 'مساعدة اختصارات لوحة المفاتيح (?)')}
              title={t('Keyboard Shortcuts (?)', 'اختصارات لوحة المفاتيح (?)')}
              className="min-h-[48px] px-3 flex items-center gap-2 rounded-xl bg-[#092747] border border-[#07558A] text-[#1769AA] hover:text-white hover:border-[#1769AA] transition-all cursor-pointer"
            >
              <HelpCircle className="w-4 h-4" />
              <span className="text-xs font-bold">{t('Keyboard shortcuts', 'اختصارات لوحة المفاتيح')}</span>
            </button>
              </div>
                {userMode === 'beginner' && (
                  <button
                    type="button"
                    onClick={() => setShowGuide((v) => !v)}
                    aria-expanded={showGuide}
                    className="w-full min-h-[48px] px-3 rounded-xl bg-[#092747] border border-[#07558A] text-[#B9CDE3] hover:text-white hover:border-[#1769AA] text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
                  >
                    <Sparkles className="w-4 h-4 text-[#1769AA]" aria-hidden="true" />
                    {showGuide
                      ? t('Hide the quick 3-step guide', 'إخفاء دليل الخطوات الثلاث السريع')
                      : t('Show the quick 3-step guide', 'إظهار دليل الخطوات الثلاث السريع')}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ── BEGINNER MODE 3-STEP GUIDE (COLLAPSIBLE, CLOSED BY DEFAULT) ── */}
        {userMode === 'beginner' && showGuide && (
          <div
            role="region"
            aria-label={t('Simple Usage Guide', 'دليل الاستخدام السريع')}
            className="p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-[#07558A]/30 via-[#082344] to-[#07558A]/30 border-2 border-[#1769AA]/60 shadow-xl space-y-3.5 text-start"
          >
            <div className="flex items-center gap-2 text-sm sm:text-base font-black text-[#1769AA]">
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5" />
              <span>{t('Simple 3-Step Assistive Guide', 'دليل الخطوات الثلاث السريع للرؤية')}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#0A2342]/85 border border-[#07558A]/60">
                <span className="w-7 h-7 rounded-xl bg-[#1769AA] text-white font-black text-xs flex items-center justify-center shrink-0">
                  1
                </span>
                <p className="text-xs sm:text-sm text-[#F5F8FF] leading-relaxed">
                  {t('Point your camera toward what you want to identify or read.', 'وجّه كاميرا جهازك نحو ما تريد معرفته أو قراءته.')}
                </p>
              </div>
              <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#0A2342]/85 border border-[#07558A]/60">
                <span className="w-7 h-7 rounded-xl bg-[#1769AA] text-white font-black text-xs flex items-center justify-center shrink-0">
                  2
                </span>
                <p className="text-xs sm:text-sm text-[#F5F8FF] leading-relaxed">
                  {t('Press the large button below (or press V on your keyboard).', 'اضغط على الزر الكبير في المنتصف (أو اضغط حرف V بلوحة المفاتيح).')}
                </p>
              </div>
              <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#0A2342]/85 border border-[#07558A]/60">
                <span className="w-7 h-7 rounded-xl bg-[#1769AA] text-white font-black text-xs flex items-center justify-center shrink-0">
                  3
                </span>
                <p className="text-xs sm:text-sm text-[#F5F8FF] leading-relaxed">
                  {t('Listen immediately to the clear spoken voice description.', 'استمع فوراً للوصف الصوتي التلقائي بوضوح تام.')}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ── 1.5 VISUAL ASSISTANT TOOL SELECTOR BAR ── */}
        <section
          aria-label={t('Visual Assistant Tools Selector', 'شريط أدوات المساعد البصري المتخصصة', 'Sélecteur d\'outils visuels')}
          className="space-y-2.5"
        >
          <div className="hidden items-center justify-between px-1">
            <div className="flex items-center gap-2 text-xs font-bold text-[#1769AA]">
              <SlidersHorizontal className="w-4 h-4" />
              <span>{t('Select Visual Tool', 'اختر أداة الرؤية المتخصصة', 'Choisir l\'outil visuel')}</span>
            </div>
          </div>

          <div
            role="tablist"
            aria-label={t('Visual Tools', 'أدوات الرؤية')}
            className="grid grid-cols-7 gap-1.5 sm:gap-2"
          >
            {VISUAL_TOOLS.map((tool) => {
              const isSelected = activeTool === tool.id;
              const ToolIcon = tool.Icon;
              const title = companionLang === 'ar' ? tool.titleAr : companionLang === 'fr' ? tool.titleFr : L(tool.titleEn);
              const badge = companionLang === 'ar' ? tool.badgeAr : companionLang === 'fr' ? tool.badgeFr : L(tool.badgeEn);

              return (
                <button
                  key={tool.id}
                  type="button"
                  role="tab"
                  id={`vision-tab-${tool.id}`}
                  aria-controls="vision-tool-panel"
                  aria-selected={isSelected}
                  onClick={() => handleSwitchTool(tool.id)}
                  className={`min-h-[56px] min-w-0 p-1 sm:p-2 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] ${
                    isSelected
                      ? 'bg-[#1769AA]/15 border-[#1769AA] text-[#F5F8FF] shadow-lg shadow-[#1769AA]/20 ring-1 ring-[#1769AA]'
                      : 'bg-[#082344] border-[#07558A] text-[#B9CDE3] hover:text-white hover:border-[#1769AA]/60 hover:bg-[#092747]'
                  }`}
                >
                  <div className="flex items-center justify-center w-full">
                    <div
                      className={`w-7 h-7 rounded-xl flex items-center justify-center ${
                        isSelected ? 'bg-[#1769AA] text-white' : 'bg-[#092747] text-[#1769AA]'
                      }`}
                    >
                      <ToolIcon className="w-4 h-4" />
                    </div>
                    <span className="hidden text-xs font-mono px-1.5 py-0.5 rounded bg-[#0A2342] text-[#1769AA] border border-[#07558A]/80">
                      {tool.keyboardShortcut}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-[10px] sm:text-xs font-bold leading-tight line-clamp-2 break-words">{(companionLang === 'ar' ? SHORT_TOOL[tool.id]?.[1] : companionLang === 'fr' ? (SHORT_TOOL[tool.id] ? frOf(SHORT_TOOL[tool.id][0]) : undefined) : SHORT_TOOL[tool.id]?.[0]) || title}</h3>
                    <p className="hidden text-xs text-[#B9CDE3]/70 truncate">{badge}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* The panel the tool tabs above control. Focus moves here when a tool
            changes, so the screen reader reads the new panel instead of the old one. */}
        <div
          role="tabpanel"
          id="vision-tool-panel"
          aria-labelledby={`vision-tab-${activeTool}`}
          tabIndex={-1}
          className="space-y-3 sm:space-y-4 outline-none"
        >

        {/* ── Quick reading tools: four tiles, the opened tool shows below ── */}
        <section
          aria-label={t('Quick reading tools', 'أدوات القراءة السريعة')}
          className="p-4 rounded-3xl bg-[#082344] border border-[#07558A] shadow-lg space-y-3 text-start"
        >
          <h2 className="text-sm font-bold text-[#F5F8FF]">{t('Quick reading', 'قراءة سريعة')}</h2>
          <div className="grid grid-cols-2 gap-3">
            {([
              { key: 'hand' as const, Icon: FileText, label: t('Handwriting or prescription', 'خط يدوي أو روشتة'), close: t('Close handwriting reader', 'إغلاق قارئ الخط اليدوي') },
              { key: 'label' as const, Icon: ShoppingBag, label: t('Food or medicine label', 'ملصق أكل أو دواء'), close: t('Close label reader', 'إغلاق قارئ الملصقات') },
              { key: 'live' as const, Icon: Eye, label: t('Live text (camera)', 'نص مباشر (كاميرا)'), close: t('Close live text reading', 'إغلاق القراءة المباشرة') },
              { key: 'barcode' as const, Icon: ScanLine, label: t('Product barcode', 'باركود منتج'), close: t('Close barcode reader', 'إغلاق قارئ الباركود') },
            ] as const).map(({ key, Icon, label, close }) => {
              const open = openQuickReader === key;
              const toggle = () => {
                const next = open ? null : key;
                setOpenQuickReader(next);
                // The tile swaps the panel below it; say which one is now open.
                setAnnounce('');
                window.setTimeout(() => setAnnounce(open ? close : label), 60);
              };
              return (
              <button
                key={key}
                type="button"
                aria-expanded={open}
                aria-label={open ? close : label}
                onClick={toggle}
                className={`min-h-[96px] p-3 rounded-2xl border-2 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-sky-400 ${
                  open ? 'bg-[#1769AA] border-[#1769AA] text-white shadow-md' : 'bg-[#0D2542] border-[#1769AA]/50 text-[#F5F8FF] hover:border-[#1769AA]'
                }`}
              >
                <span className={`w-10 h-10 rounded-full flex items-center justify-center ${open ? 'bg-white/20' : 'bg-[#1769AA]/20'}`}>
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </span>
                <span className="text-xs font-bold leading-snug">{open ? close : label}</span>
              </button>
              );
            })}
          </div>
          {openQuickReader === 'hand' && <HandwritingReader lang={companionLang} />}
          {openQuickReader === 'label' && <LabelReader lang={companionLang} />}
          {openQuickReader === 'live' && (
            <LiveTextCamera
              lang={companionLang}
              ensureConsent={(go) => (hasMediaConsent(profile) ? go() : setMediaConsentAction(() => go))}
            />
          )}
          {openQuickReader === 'barcode' && <BarcodeReader lang={companionLang} />}
        </section>

        {/* ── 1.75 TARGET OBJECT FINDER QUERY BAR (When Object Finder tool is active) ── */}
        {activeTool === 'object' && (
          <section
            aria-label={t('Item Finder Search', 'البحث عن غرض محدد')}
            className="p-4 sm:p-5 rounded-3xl bg-[#082344] border border-[#07558A] shadow-lg space-y-2 text-start"
          >
            <label htmlFor="target-item-input" className="block text-xs sm:text-sm font-bold text-[#1769AA]">
              {t('What item are you looking for?', 'ما هو الغرض أو الشيء الذي تبحث عنه الآن؟')}
            </label>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-[#1769AA] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="target-item-input"
                  type="text"
                  value={targetItemQuery}
                  onChange={(e) => setTargetItemQuery(e.target.value)}
                  placeholder={t(
                    'e.g. Keys, wallet, glasses, phone, medication bottle...',
                    'مثال: المفاتيح، المحفظة، النظارة، الهاتف، علبة الدواء...'
                  )}
                  className="min-h-[48px] w-full ps-9 pe-4 py-2.5 rounded-2xl bg-[#0A2342] border border-[#07558A] text-[#F5F8FF] text-sm sm:text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#1769AA] placeholder:text-[#B9CDE3]/50 px-4 py-2.5"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      describeScene(companionLang);
                    }
                  }}
                />
              </div>
              <button
                type="button"
                onClick={() => describeScene(companionLang)}
                disabled={status === 'analyzing'}
                className="px-5 py-2.5 rounded-xl bg-[#1769AA] hover:bg-[#0878BD] text-[#0A2342] hover:text-white font-bold text-xs sm:text-sm transition-all cursor-pointer disabled:opacity-50 shrink-0"
              >
                {t('Search Scene', 'ابحث في المشهد')}
              </button>
            </div>
            <p className="text-xs text-[#B9CDE3]/70">
              {t(
                'Point the camera slowly around the room. The assistant will guide you using clock positions (e.g. at 2 o\'clock).',
                'حرّك الكاميرا ببطء في الغرفة. سيخبرك المساعد بموقع الغرض بساعة الحائط (مثال: عند الساعة الثانية).'
              )}
            </p>
          </section>
        )}

        {/* ── VISUAL COMPANION WORKSPACE STATUS & CONTROLS HUD ── */}
        <section
          data-testid="visual-companion-hud"
          aria-label={t('Visual Workspace Controls & Status', 'حالة وتحكم الرفيق البصري')}
          className="p-2 rounded-2xl bg-[#082344] border border-[#07558A] shadow-lg flex flex-row items-center justify-between gap-2"
        >
          {/* Status Indicators */}
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {/* Camera Status */}
            <div
              data-testid="camera-status-indicator"
              className={`flex items-center gap-2 px-2.5 py-1 rounded-xl border text-xs font-bold ${
                status === 'ready' && streamRef.current
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : status === 'starting-camera' || status === 'analyzing'
                  ? 'bg-sky-500/15 border-sky-400/70 text-sky-300'
                  : 'bg-[#0A2342] border-[#07558A] text-slate-400'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  status === 'ready' && streamRef.current
                    ? 'bg-emerald-400 animate-pulse'
                    : status === 'starting-camera' || status === 'analyzing'
                    ? 'bg-sky-400 animate-ping'
                    : 'bg-slate-500'
                }`}
              />
              <span>
                {status === 'ready' && streamRef.current
                  ? t('Camera: Live Streaming', 'الكاميرا: بث مباشر نشط')
                  : status === 'starting-camera'
                  ? t('Camera: Starting...', 'الكاميرا: قيد التشغيل...')
                  : status === 'analyzing'
                  ? t('Camera: Analyzing Frame...', 'الكاميرا: جاري التحليل...')
                  : t('Camera: Standby / Off', 'الكاميرا: في وضع الاستعداد')}
              </span>
            </div>

            {/* Mic Status */}
            <div
              data-testid="mic-status-indicator"
              className={`hidden items-center gap-2 px-2.5 py-1 rounded-xl border text-xs font-bold ${
                isVoiceCommandsActive
                  ? 'bg-red-500/15 border-red-500/40 text-red-300'
                  : 'bg-[#0A2342] border-[#07558A] text-slate-400'
              }`}
            >
              {isVoiceCommandsActive ? (
                <Mic className="w-3.5 h-3.5 text-red-400 animate-bounce" />
              ) : (
                <MicOff className="w-3.5 h-3.5 text-slate-500" />
              )}
              <span>
                {isVoiceCommandsActive
                  ? t('Mic: Listening for Commands', 'الميكروفون: يستمع للأوامر')
                  : t('Mic: Muted / Standby', 'الميكروفون: غير مفعّل')}
              </span>
            </div>

            {/* Speech Status */}
            <div
              data-testid="speech-status-indicator"
              className={`hidden items-center gap-2 px-2.5 py-1 rounded-xl border text-xs font-bold ${
                isSpeaking
                  ? 'bg-blue-500/15 border-blue-500/40 text-blue-300'
                  : 'bg-[#0A2342] border-[#07558A] text-slate-400'
              }`}
            >
              <Volume2 className={`w-3.5 h-3.5 ${isSpeaking ? 'text-blue-400 animate-pulse' : 'text-slate-500'}`} />
              <span>
                {isSpeaking
                  ? t('Voice: Speaking Description', 'الصوت: جاري النطق')
                  : t('Voice: Ready', 'الصوت: جاهز')}
              </span>
            </div>
          </div>

          {/* Large Start / Stop Controls */}
          <div className="flex items-center gap-3 justify-end shrink-0">
            <button
              type="button"
              onClick={status === 'ready' && streamRef.current ? stopCamera : () => startCamera()}
              data-testid="vision-start-stop-cam-btn"
              aria-label={
                status === 'ready' && streamRef.current
                  ? t('Stop Camera Feed', 'إيقاف بث الكاميرا')
                  : t('Start Camera Feed', 'بدء تشغيل الكاميرا')
              }
              className={`${status === 'ready' && streamRef.current ? '' : 'hidden '}px-4 min-h-[48px] rounded-xl font-black text-xs flex items-center gap-2 transition-all shadow-md active:scale-95 cursor-pointer ${
                status === 'ready' && streamRef.current
                  ? 'bg-[#C43D4D] hover:bg-[#A82B3A] text-white shadow-[#C43D4D]/30'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/30'
              }`}
            >
              {status === 'ready' && streamRef.current ? (
                <>
                  <CameraOff className="w-4 h-4" />
                  <span>{t('Stop Camera', 'إيقاف الكاميرا')}</span>
                </>
              ) : (
                <>
                  <Camera className="w-4 h-4" />
                  <span>{t('Start Camera', 'تشغيل الكاميرا')}</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* Safety Disclaimer Banner */}
        <section
          data-testid="visual-safety-notice"
          aria-label={t(L('Safety Notice'), 'تنبيه السلامة والأمان')}
          className="hidden p-3.5 sm:p-4 rounded-2xl bg-[#092747] border border-sky-400/70 text-sky-200 text-xs flex items-start gap-3"
        >
          <AlertTriangle className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed opacity-90">
            {companionLang === 'ar' ? SAFETY_DISCLAIMER_AR : L(SAFETY_DISCLAIMER_EN)}
          </p>
        </section>

        {/* ── 2. CAMERA PREVIEW VIEW FINDER ── */}
        <section
          aria-label={t('Camera Viewfinder', 'شاشة الكاميرا')}
          className="relative rounded-3xl bg-[#082344] border border-[#07558A] overflow-hidden shadow-2xl min-h-[300px] md:min-h-[300px] lg:min-h-[320px] flex items-center justify-center group"
        >
          {/* Active Tool Badge at Viewfinder Corner */}
          {(() => {
            const activeToolConfig = VISUAL_TOOLS.find((t) => t.id === activeTool) || VISUAL_TOOLS[0];
            const ToolIcon = activeToolConfig.Icon;
            return (
              <div className="absolute top-3 start-3 z-20 pointer-events-none">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#0A2342]/85 border border-[#1769AA] text-[#F5F8FF] backdrop-blur-md shadow-md">
                  <ToolIcon className="w-3.5 h-3.5 text-[#1769AA]" />
                  <span>
                    {companionLang === 'ar'
                      ? activeToolConfig.titleAr
                      : companionLang === 'fr'
                      ? activeToolConfig.titleFr
                      : activeToolConfig.titleEn}
                  </span>
                </span>
              </div>
            );
          })()}
          {/* Cyan/Teal Corner Viewfinder Brackets */}
          <div className="absolute top-5 start-5 w-8 h-8 sm:w-10 sm:h-10 border-s-2 border-t-2 border-[#1769AA] rounded-tl-xl pointer-events-none z-10" />
          <div className="absolute top-5 end-5 w-8 h-8 sm:w-10 sm:h-10 border-e-2 border-t-2 border-[#1769AA] rounded-tr-xl pointer-events-none z-10" />
          <div className="absolute bottom-5 start-5 w-8 h-8 sm:w-10 sm:h-10 border-s-2 border-b-2 border-[#1769AA] rounded-bl-xl pointer-events-none z-10" />
          <div className="absolute bottom-5 end-5 w-8 h-8 sm:w-10 sm:h-10 border-e-2 border-b-2 border-[#1769AA] rounded-br-xl pointer-events-none z-10" />

          {/* Real Video Feed when active */}
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`w-full h-full object-cover transition-opacity duration-300 ${
              status === 'ready' && streamRef.current ? 'opacity-100' : 'opacity-0 absolute inset-0'
            }`}
          />

          {/* Top Overlays when stream is active */}
          {status === 'ready' && streamRef.current && (
            <div className="absolute top-6 end-6 z-20 flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#0A2342]/80 border border-[#07558A] text-[#1769AA] backdrop-blur-md">
                <span className="w-2 h-2 rounded-full bg-[#1769AA] animate-pulse" />
                <span>{t('Live Camera', 'بث مباشر')}</span>
              </span>
              <button
                type="button"
                onClick={stopCamera}
                aria-label={t('Stop Camera', 'إيقاف الكاميرا')}
                title={t('Stop Camera', 'إيقاف الكاميرا')}
                className="p-2 rounded-xl bg-[#0A2342]/80 border border-[#07558A] text-[#B9CDE3] hover:text-white transition-all cursor-pointer backdrop-blur-md"
              >
                <X className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={flipCamera}
                aria-label={t('Flip camera facing mode', 'تبديل الكاميرا')}
                className="p-2 rounded-xl bg-[#0A2342]/80 border border-[#07558A] text-[#B9CDE3] hover:text-white transition-all cursor-pointer backdrop-blur-md"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={t('Toggle fullscreen', 'ملء الشاشة')}
                className="p-2 rounded-xl bg-[#0A2342]/80 border border-[#07558A] text-[#B9CDE3] hover:text-white transition-all cursor-pointer backdrop-blur-md"
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            </div>
          )}

          {/* In-Viewfinder Floating Capture Shutter Control Bar (Anchored at Bottom Center) */}
          {status === 'ready' && streamRef.current && (() => {
            const activeToolConfig = VISUAL_TOOLS.find((t) => t.id === activeTool) || VISUAL_TOOLS[0];
            const ToolIcon = activeToolConfig.Icon;
            const primaryBtnLabel =
              companionLang === 'ar'
                ? activeToolConfig.captureBtnAr
                : companionLang === 'fr'
                ? activeToolConfig.captureBtnFr
                : activeToolConfig.captureBtnEn;
            const uploadBtnLabel =
              companionLang === 'ar'
                ? activeToolConfig.uploadBtnAr
                : companionLang === 'fr'
                ? activeToolConfig.uploadBtnFr
                : activeToolConfig.uploadBtnEn;

            return (
              <div data-testid="viewfinder-floating-shutter" className="absolute bottom-6 inset-x-0 z-20 flex flex-wrap items-center justify-center gap-3 px-4 pointer-events-none">
                <button
                  type="button"
                  onClick={() => describeScene(companionLang)}
                  disabled={(status as string) === 'analyzing'}
                  data-testid="floating-capture-shutter-btn"
                  aria-label={primaryBtnLabel}
                  className="pointer-events-auto px-7 sm:px-9 py-3.5 min-h-[58px] rounded-full bg-[#1769AA] hover:bg-[#0878BD] text-[#0A2342] hover:text-white font-black text-sm sm:text-base shadow-2xl shadow-[#1769AA]/50 flex items-center justify-center gap-2.5 transition-all hover:scale-105 active:scale-95 cursor-pointer backdrop-blur-md outline-none focus-visible:ring-4 focus-visible:ring-white disabled:opacity-50"
                >
                  <ToolIcon className="w-5 h-5 fill-current" />
                  <span>{primaryBtnLabel}</span>
                  <ArrowLeft className={`w-4 h-4 ${isAr ? '' : 'rotate-180'}`} />
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="floating-upload-btn"
                  aria-label={uploadBtnLabel}
                  title={uploadBtnLabel}
                  className="pointer-events-auto p-3.5 min-h-[50px] min-w-[50px] rounded-full bg-[#0A2342]/85 hover:bg-[#082344] text-[#1769AA] hover:text-white border border-[#07558A] hover:border-[#1769AA] shadow-xl flex items-center justify-center transition-all cursor-pointer backdrop-blur-md outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
                >
                  <Upload className="w-5 h-5" />
                </button>
              </div>
            );
          })()}

          {/* Empty State when camera is not yet active */}
          {(!streamRef.current || status !== 'ready') && (() => {
            const activeToolConfig = VISUAL_TOOLS.find((t) => t.id === activeTool) || VISUAL_TOOLS[0];
            const ToolIcon = activeToolConfig.Icon;
            const openCamBtnLabel =
              companionLang === 'ar'
                ? activeToolConfig.openCamBtnAr
                : companionLang === 'fr'
                ? activeToolConfig.openCamBtnFr
                : activeToolConfig.openCamBtnEn;
            const uploadBtnLabel =
              companionLang === 'ar'
                ? activeToolConfig.uploadBtnAr
                : companionLang === 'fr'
                ? activeToolConfig.uploadBtnFr
                : activeToolConfig.uploadBtnEn;
            const toolTitle =
              companionLang === 'ar'
                ? activeToolConfig.titleAr
                : companionLang === 'fr'
                ? activeToolConfig.titleFr
                : activeToolConfig.titleEn;

            return (
              <div className="relative z-10 flex flex-col items-center justify-center p-6 pt-14 text-center space-y-4 max-w-lg">
                {status === 'starting-camera' ? (
                  <>
                    <Loader2 className="w-12 h-12 text-[#1769AA] animate-spin" />
                    <p className="text-[#F5F8FF] font-bold text-sm sm:text-base">
                      {t('Starting camera stream...', 'جاري تشغيل الكاميرا...')}
                    </p>
                    <p className="text-xs text-[#B9CDE3]/80">
                      {t('Please allow camera access when prompted.', 'يرجى السماح بالوصول للكاميرا إذا طُلب منك ذلك.')}
                    </p>
                    <div className="flex items-center gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={() => startCamera()}
                        className="px-4 py-2 rounded-xl bg-[#1769AA] text-white font-bold text-xs hover:bg-[#0878BD] hover:text-white transition-all cursor-pointer"
                      >
                        {t('Retry Camera', 'إعادة محاولة الكاميرا')}
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-4 py-2 rounded-xl bg-[#092747] border border-[#07558A] text-[#F5F8FF] font-bold text-xs hover:border-[#1769AA] transition-all cursor-pointer"
                      >
                        {uploadBtnLabel}
                      </button>
                    </div>
                  </>
                ) : status === 'no-camera' ? (
                  <>
                    <div className="w-14 h-14 rounded-full bg-blue-500/20 border border-blue-500/40 flex items-center justify-center text-blue-400">
                      <CameraOff className="w-7 h-7" />
                    </div>
                    <p className="text-[#F5F8FF] font-bold text-sm sm:text-base">
                      {t('No camera detected on this device', 'لم يتم العثور على كاميرا في هذا الجهاز')}
                    </p>
                    <p className="text-xs text-[#B9CDE3] leading-relaxed max-w-xs">
                      {t(
                        'Connect a webcam or use the image upload option below to analyze photos from your files.',
                        'يرجى توصيل كاميرا خارجية أو استخدام خيار رفع صورة من ملفات جهازك.'
                      )}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => startCamera()}
                        className="px-5 py-2.5 rounded-xl bg-[#1769AA] text-white font-bold text-xs hover:bg-[#0878BD] hover:text-white transition-all cursor-pointer flex items-center gap-2"
                      >
                        <Camera className="w-4 h-4" />
                        <span>{openCamBtnLabel}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-5 py-2.5 rounded-xl bg-[#092747] border border-[#07558A] text-[#F5F8FF] font-bold text-xs hover:border-[#1769AA] transition-all cursor-pointer flex items-center gap-2"
                      >
                        <Upload className="w-4 h-4 text-[#1769AA]" />
                        <span>{uploadBtnLabel}</span>
                      </button>
                    </div>
                  </>
                ) : status === 'camera-in-use' ? (
                  <>
                    <div className="w-14 h-14 rounded-full bg-sky-500/20 border border-sky-400/70 flex items-center justify-center text-sky-400">
                      <AlertTriangle className="w-7 h-7" />
                    </div>
                    <p className="text-[#F5F8FF] font-bold text-sm sm:text-base">
                      {t('Camera is currently in use', 'الكاميرا قيد الاستخدام حالياً')}
                    </p>
                    <p className="text-xs text-[#B9CDE3] leading-relaxed max-w-xs">
                      {t(
                        'Another application is using your webcam. Please close other camera apps and click retry.',
                        'هناك تطبيق آخر يستخدم الكاميرا الآن. يرجى إغلاق التطبيقات الأخرى ثم الضغط على إعادة المحاولة.'
                      )}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => startCamera()}
                        className="px-5 py-2.5 rounded-xl bg-[#1769AA] text-white font-bold text-xs hover:bg-[#0878BD] hover:text-white transition-all cursor-pointer flex items-center gap-2"
                      >
                        <Camera className="w-4 h-4" />
                        <span>{openCamBtnLabel}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-5 py-2.5 rounded-xl bg-[#092747] border border-[#07558A] text-[#F5F8FF] font-bold text-xs hover:border-[#1769AA] transition-all cursor-pointer flex items-center gap-2"
                      >
                        <Upload className="w-4 h-4 text-[#1769AA]" />
                        <span>{uploadBtnLabel}</span>
                      </button>
                    </div>
                  </>
                ) : status === 'unsupported' ? (
                  <>
                    <div className="w-14 h-14 rounded-full bg-sky-500/20 border border-sky-400/70 flex items-center justify-center text-sky-400">
                      <AlertTriangle className="w-7 h-7" />
                    </div>
                    <p className="text-[#F5F8FF] font-bold text-sm sm:text-base">
                      {t('Camera requires HTTPS or supported browser', 'الكاميرا تتطلب اتصالاً آمناً أو متصفحاً مدعوماً')}
                    </p>
                    <p className="text-xs text-[#B9CDE3] leading-relaxed max-w-xs">
                      {t(
                        'Please access Rafiqi over HTTPS, or use the image upload option below.',
                        'يرجى فتح التطبيق عبر اتصال آمن (HTTPS) أو استخدام رفع صورة من جهازك.'
                      )}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-5 py-2.5 rounded-xl bg-[#1769AA] text-white font-bold text-xs hover:bg-[#0878BD] hover:text-white transition-all cursor-pointer flex items-center gap-2"
                      >
                        <Upload className="w-4 h-4 text-[#0A2342]" />
                        <span>{uploadBtnLabel}</span>
                      </button>
                    </div>
                  </>
                ) : status === 'camera-denied' ? (
                  <>
                    <div className="w-14 h-14 rounded-full bg-sky-500/20 border border-sky-400/70 flex items-center justify-center text-sky-400">
                      <AlertTriangle className="w-7 h-7" />
                    </div>
                    <p className="text-[#F5F8FF] font-bold text-sm sm:text-base">
                      {t('Camera access needed or denied', 'تم حظر الكاميرا أو تحتاج إذن')}
                    </p>
                    <p className="text-xs text-[#B9CDE3] leading-relaxed max-w-xs">
                      {t(
                        'Click the lock or camera icon in your browser address bar to allow camera access, or use image upload below.',
                        'اضغط على رمز القفل أو الكاميرا في شريط المتصفح للسماح بالكاميرا، أو استخدم خيار رفع صورة من جهازك.'
                      )}
                    </p>
                    <ol className="text-xs text-[#F5F8FF] leading-relaxed max-w-xs text-start list-decimal ps-5 space-y-1">
                      <li>{t('Click the lock icon next to the site address.', 'اضغط على رمز القفل جنب عنوان الموقع.')}</li>
                      <li>{t('Open Site settings, then find Camera.', 'افتح إعدادات الموقع (Site settings) وادخل على الكاميرا.')}</li>
                      <li>{t('Choose Allow, then reload the page.', 'اختار السماح (Allow) وبعدها حدّث الصفحة.')}</li>
                      <li>{t('If it still fails, close other apps using the camera (Zoom, Teams).', 'لو لسه مش شغالة، اقفل أي برنامج تاني بيستخدم الكاميرا زي Zoom أو Teams.')}</li>
                    </ol>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => startCamera()}
                        className="px-5 py-2.5 rounded-xl bg-[#1769AA] text-white font-bold text-xs hover:bg-[#0878BD] hover:text-white transition-all cursor-pointer flex items-center gap-2"
                      >
                        <Camera className="w-4 h-4" />
                        <span>{openCamBtnLabel}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-5 py-2.5 rounded-xl bg-[#092747] border border-[#07558A] text-[#F5F8FF] font-bold text-xs hover:border-[#1769AA] transition-all cursor-pointer flex items-center gap-2"
                      >
                        <Upload className="w-4 h-4 text-[#1769AA]" />
                        <span>{uploadBtnLabel}</span>
                      </button>
                    </div>
                  </>
                ) : status === 'timeout' ? (
                  <>
                    <div className="w-14 h-14 rounded-full bg-sky-500/20 border border-sky-400/70 flex items-center justify-center text-sky-400">
                      <Clock className="w-7 h-7" />
                    </div>
                    <p className="text-[#F5F8FF] font-bold text-sm sm:text-base">
                      {t('Camera request timed out', 'استغرقت الكاميرا وقتاً طويلاً للاستجابة')}
                    </p>
                    <p className="text-xs text-[#B9CDE3] leading-relaxed max-w-xs">
                      {t(
                        'The camera did not respond in time or permission took too long to grant. Please allow camera permissions and click Retry.',
                        'لم تستجب الكاميرا في الوقت المحدد أو استغرق منح الإذن وقتاً طويلاً. يرجى التأكد من السماح بالكاميرا ثم الضغط على إعادة المحاولة.'
                      )}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => startCamera()}
                        className="px-5 py-2.5 rounded-xl bg-[#1769AA] text-white font-bold text-xs hover:bg-[#0878BD] hover:text-white transition-all cursor-pointer flex items-center gap-2"
                      >
                        <Camera className="w-4 h-4" />
                        <span>{t('Retry Camera', 'إعادة محاولة الكاميرا')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-5 py-2.5 rounded-xl bg-[#092747] border border-[#07558A] text-[#F5F8FF] font-bold text-xs hover:border-[#1769AA] transition-all cursor-pointer flex items-center gap-2"
                      >
                        <Upload className="w-4 h-4 text-[#1769AA]" />
                        <span>{uploadBtnLabel}</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="w-16 h-16 rounded-2xl bg-[#0878BD]/25 border-2 border-[#1769AA] flex items-center justify-center text-[#1769AA] shadow-lg shadow-[#1769AA]/20">
                      <ToolIcon className="w-8 h-8" />
                    </div>

                    <div className="space-y-1">
                      <h3 className="text-base sm:text-lg font-bold text-[#F5F8FF]">
                        {toolTitle}
                      </h3>
                      <p className="text-xs sm:text-sm text-[#B9CDE3] max-w-sm">
                        {companionLang === 'ar' ? activeToolConfig.shortDescAr : companionLang === 'fr' ? activeToolConfig.shortDescFr : L(activeToolConfig.shortDescEn)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => startCamera()}
                        aria-label={openCamBtnLabel}
                        className="px-6 py-3 min-h-[48px] rounded-xl bg-[#1769AA] hover:bg-[#0878BD] text-[#0A2342] hover:text-white font-bold text-sm flex items-center gap-2.5 shadow-xl shadow-[#1769AA]/30 transition-all hover:scale-105 active:scale-95 cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-white"
                      >
                        <Camera className="w-5 h-5" />
                        <span>{openCamBtnLabel}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        aria-label={uploadBtnLabel}
                        className="px-5 py-3 min-h-[48px] rounded-xl bg-[#092747] border border-[#07558A] hover:border-[#1769AA] text-[#F5F8FF] font-bold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
                      >
                        <Upload className="w-4 h-4 text-[#1769AA]" />
                        <span>{uploadBtnLabel}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => playDemoSample(companionLang, activeTool)}
                        aria-label={t('Test Audio', 'تجربة الصوت')}
                        className="px-4 py-3 min-h-[48px] rounded-xl bg-[#092747] border border-[#07558A] hover:border-[#1769AA] text-[#F5F8FF] font-bold text-xs flex items-center gap-2 transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
                      >
                        <Volume2 className="w-4 h-4 text-[#1769AA]" />
                        <span>{t('Test Audio', 'تجربة الصوت')}</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })()}

          {/* Analyzing Overlay Spinner */}
          {status === 'analyzing' && (
            <div className="absolute inset-0 bg-[#0A2342]/85 backdrop-blur-xs flex flex-col items-center justify-center z-30 space-y-3 p-4">
              <Loader2 className="w-12 h-12 text-[#1769AA] animate-spin" />
              <p className="text-[#F5F8FF] font-bold text-sm sm:text-base animate-pulse">
                {announce || t('Analyzing scene in front of you...', 'بحلل اللي قدامك في الكاميرا...')}
              </p>
            </div>
          )}
        </section>

        {/* ── Accessible Safety Notice Banner ── */}
        <div className="rounded-2xl bg-[#092747]/90 border border-[#07558A] p-2 sm:p-3 flex flex-row items-center justify-between gap-2 text-xs text-[#B9CDE3]">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 text-sky-400 shrink-0 mt-3" aria-hidden="true" />
            <ClampedNotice isAr={companionLang === 'ar'}>
              <p className="leading-relaxed pt-3">
                {companionLang === 'ar' ? SAFETY_DISCLAIMER_AR : L(SAFETY_DISCLAIMER_EN)}
              </p>
            </ClampedNotice>
          </div>
          <button
            type="button"
            onClick={() => speak(companionLang === 'ar' ? SAFETY_DISCLAIMER_AR : L(SAFETY_DISCLAIMER_EN), companionLang)}
            className="px-3.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#07558A] hover:bg-[#1769AA] text-white hover:text-[#0A2342] font-bold text-xs whitespace-nowrap cursor-pointer transition-all shrink-0"
            aria-label={companionLang === 'ar' ? 'قراءة تنبيه الأمان بصوت عالٍ' : L('Read safety notice aloud')}
          >
            <Volume2 className="w-4 h-4 sm:hidden" aria-hidden="true" />
            <span className="hidden sm:inline">{companionLang === 'ar' ? 'قراءة تنبيه الأمان' : L('Read safety notice aloud')}</span>
          </button>
        </div>

        {/* ── 3. PRIMARY & SECONDARY ACTION CONTROLS ROW ── */}
        {(() => {
          const activeToolConfig = VISUAL_TOOLS.find((t) => t.id === activeTool) || VISUAL_TOOLS[0];
          const PrimaryToolIcon = activeToolConfig.Icon;
          const primaryBtnLabel =
            companionLang === 'ar'
              ? activeToolConfig.captureBtnAr
              : companionLang === 'fr'
              ? activeToolConfig.captureBtnFr
              : activeToolConfig.captureBtnEn;
          const openCamBtnLabel =
            companionLang === 'ar'
              ? activeToolConfig.openCamBtnAr
              : companionLang === 'fr'
              ? activeToolConfig.openCamBtnFr
              : activeToolConfig.openCamBtnEn;
          const uploadBtnLabel =
            companionLang === 'ar'
              ? activeToolConfig.uploadBtnAr
              : companionLang === 'fr'
              ? activeToolConfig.uploadBtnFr
              : activeToolConfig.uploadBtnEn;

          const isCamStreaming = status === 'ready' && !!streamRef.current;

          return (
            <section
              aria-label={t('Visual Assistant Actions', 'إجراءات المساعد البصري')}
              className={`${isCamStreaming ? 'hidden ' : ''}flex flex-wrap items-center justify-center gap-3 sm:gap-4 pt-1`}
            >
              {/* Camera Activation / Stop Toggle Button */}
              <button
                type="button"
                onClick={isCamStreaming ? stopCamera : () => startCamera()}
                aria-label={isCamStreaming ? t('Stop Camera', 'إيقاف الكاميرا') : openCamBtnLabel}
                className="hidden px-5 py-3 min-h-[46px] rounded-full bg-[#092747] border border-[#07558A] hover:border-[#1769AA] hover:bg-[#082344] text-[#F5F8FF] font-bold text-xs sm:text-sm flex items-center gap-2.5 transition-all shadow-md active:scale-95 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
              >
                <Camera className={`w-4 h-4 ${isCamStreaming ? 'text-emerald-400' : 'text-[#1769AA]'}`} />
                <span>{isCamStreaming ? t('Stop Camera', 'إيقاف الكاميرا') : openCamBtnLabel}</span>
              </button>

              {/* Primary Action: Dedicated Capture Button for the Active Visual Tool */}
              <button
                type="button"
                onClick={() => describeScene(companionLang)}
                disabled={status === 'analyzing'}
                aria-label={primaryBtnLabel}
                className="px-8 sm:px-10 py-3.5 min-h-[58px] rounded-full bg-[#1769AA] hover:bg-[#0878BD] text-[#0A2342] hover:text-white font-black text-sm sm:text-base shadow-xl shadow-[#1769AA]/30 flex items-center justify-center gap-3 transition-all hover:scale-105 active:scale-95 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50 disabled:pointer-events-none"
              >
                <PrimaryToolIcon className="w-5 h-5 fill-current" />
                <span>{primaryBtnLabel}</span>
                <ArrowLeft className={`w-4 h-4 ${isAr ? '' : 'rotate-180'}`} />
              </button>

              {/* Secondary Action: Upload Image */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label={uploadBtnLabel}
                className="hidden px-6 py-3 min-h-[46px] rounded-full bg-[#092747] border border-[#07558A] hover:border-[#1769AA] hover:bg-[#082344] text-[#F5F8FF] font-bold text-xs sm:text-sm flex items-center gap-2.5 transition-all shadow-md active:scale-95 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
              >
                <Upload className="w-4 h-4 text-[#1769AA]" />
                <span>{uploadBtnLabel}</span>
              </button>

              {/* Quick Action: If not on Cash, offer Cash; if on Cash, offer Scene */}
              {activeTool !== 'currency' ? (
                <button
                  type="button"
                  onClick={() => {
                    handleSwitchTool('currency');
                    describeScene(companionLang, undefined, undefined, false, 'currency');
                  }}
                  aria-label={t('Identify Banknote / Cash', 'فحص وقراءة العملة')}
                  className="hidden px-5 py-3 min-h-[46px] rounded-full bg-[#092747] border border-[#07558A] hover:border-[#1769AA] hover:bg-[#082344] text-[#F5F8FF] font-bold text-xs sm:text-sm flex items-center gap-2.5 transition-all shadow-md active:scale-95 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
                >
                  <Banknote className="w-4 h-4 text-[#1769AA]" />
                  <span>{t('Cash Reader', 'قارئ العملات')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    handleSwitchTool('scene');
                    describeScene(companionLang, undefined, undefined, false, 'scene');
                  }}
                  aria-label={t('What is in front of me now? Analyze camera scene', 'ماذا أمامي الآن؟ فحص المشهد')}
                  className="hidden px-5 py-3 min-h-[46px] rounded-full bg-[#092747] border border-[#07558A] hover:border-[#1769AA] hover:bg-[#082344] text-[#F5F8FF] font-bold text-xs sm:text-sm flex items-center gap-2.5 transition-all shadow-md active:scale-95 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
                >
                  <Eye className="w-4 h-4 text-[#1769AA]" />
                  <span>{t('Scene Assistant', 'المساعد البصري')}</span>
                </button>
              )}

              {/* Secondary Action: Read Text / OCR */}
              <button
                type="button"
                onClick={() => {
                  handleSwitchTool('read');
                  describeScene(companionLang, undefined, 'read', false, 'read');
                }}
                aria-label={t('Read printed text or signs aloud', 'قراءة النص واللافتات بصوت مسموع')}
                className="hidden px-5 py-3 min-h-[46px] rounded-full bg-[#092747] border border-[#07558A] hover:border-[#1769AA] hover:bg-[#082344] text-[#F5F8FF] font-bold text-xs sm:text-sm flex items-center gap-2.5 transition-all shadow-md active:scale-95 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
              >
                <FileText className="w-4 h-4 text-[#1769AA]" />
                <span>{t('Read Text', 'قراءة النص')}</span>
              </button>

              {/* Guided page scanner: voice-guided framing, auto-capture, on-device OCR, read aloud, saved as a book */}
              <button
                type="button"
                onClick={() => { stopCamera(); setPageReaderOpen(true); }}
                aria-label={t('Guided page scanner: photograph book pages and hear them read', 'تصوير صفحات كتاب بتوجيه صوتي وقراءتها')}
                data-testid="guided-reader-open"
                className="px-5 py-3 min-h-[46px] rounded-full bg-[#092747] border border-[#07558A] hover:border-[#1769AA] hover:bg-[#082344] text-[#F5F8FF] font-bold text-xs sm:text-sm flex items-center gap-2.5 transition-all shadow-md active:scale-95 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
              >
                <FileText className="w-4 h-4 text-[#1769AA]" />
                <span>{t('Guided Page Scanner', 'تصوير صفحات بتوجيه صوتي')}</span>
              </button>

              {/* Secondary Action: Test Audio / Demo Sample */}
              <button
                type="button"
                onClick={() => playDemoSample(companionLang, activeTool)}
                aria-label={t('Test spoken voice audio sample', 'تجربة الصوت وعينة وصف حية')}
                className="hidden px-5 py-3 min-h-[46px] rounded-full bg-[#092747] border border-[#07558A] hover:border-[#1769AA] hover:bg-[#082344] text-[#F5F8FF] font-bold text-xs sm:text-sm flex items-center gap-2.5 transition-all shadow-md active:scale-95 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
              >
                <Volume2 className="w-4 h-4 text-[#1769AA]" />
                <span>{t('Test Audio', 'تجربة الصوت')}</span>
              </button>
            </section>
          );
        })()}

        {pageReaderOpen && (
          <GuidedPageReader lang={companionLang} onClose={() => setPageReaderOpen(false)} />
        )}

        {/* ── 4. LATEST RESULT SECTION ("آخر نتيجة") ── */}
        <section
          data-testid="live-description-panel"
          aria-label={t('Latest Analysis Result', 'آخر نتيجة')}
          className="p-5 sm:p-6 md:p-7 rounded-3xl bg-[#092747] border border-[#07558A] shadow-xl space-y-5 text-start"
        >
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#07558A]/50">
            <div className="flex items-center gap-2.5 text-[#1769AA]">
              <Sparkles className="w-4 h-4" />
              <h2 className="text-base sm:text-lg font-bold text-[#F5F8FF]">
                {t('Latest Result', 'آخر نتيجة')}
              </h2>
              {/* Observation Source Badge */}
              {lastDescription && (
                <span
                  data-testid="observation-source-badge"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                    observationType === 'live'
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : observationType === 'uploaded'
                      ? 'bg-blue-500/15 border-blue-500/40 text-blue-300'
                      : observationType === 'uncertain'
                      ? 'bg-sky-500/15 border-sky-400/70 text-sky-300'
                      : observationType === 'previous'
                      ? 'bg-[#1769AA]/15 border-[#1769AA]/40 text-[#1769AA]'
                      : 'bg-[#1769AA]/15 border-[#1769AA]/40 text-[#1769AA]'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-current" />
                  <span>
                    {observationType === 'live'
                      ? t('Live Camera', 'بث مباشر')
                      : observationType === 'uploaded'
                      ? t('Uploaded Photo', 'صورة مرفوعة')
                      : observationType === 'uncertain'
                      ? t('Uncertain Result', 'نتيجة غير مؤكدة')
                      : t('Previous Observation', 'ملاحظة سابقة')}
                  </span>
                </span>
              )}
            </div>

            {observationTimestamp && (
              <span className="text-xs text-[#B9CDE3]/70 font-medium">
                {new Date(observationTimestamp).toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            )}
          </div>

          {/* Content */}
          {lastDescription ? (
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
                {/* Thumbnail */}
                <div className="w-full sm:w-44 h-28 sm:h-32 rounded-2xl overflow-hidden border border-[#07558A] bg-[#082344] shrink-0 relative flex items-center justify-center">
                  {lastSnapshot ? (
                    <img
                      src={lastSnapshot}
                      alt={t('Analyzed camera snapshot', 'لقطة المشهد')}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Camera className="w-10 h-10 text-[#1769AA]/60" />
                  )}
                </div>

                {/* Description text */}
                <div className="flex-1 min-w-0 space-y-1.5">
                  <h3 className="text-base sm:text-lg font-bold text-[#F5F8FF]">
                    {(() => {
                      const activeToolConfig = VISUAL_TOOLS.find((t) => t.id === activeTool) || VISUAL_TOOLS[0];
                      return companionLang === 'ar'
                        ? activeToolConfig.titleAr
                        : companionLang === 'fr'
                        ? activeToolConfig.titleFr
                        : activeToolConfig.titleEn;
                    })()}
                  </h3>
                  <p className="text-xs sm:text-sm text-[#B9CDE3] leading-relaxed font-normal select-text">
                    {renderWithSpokenWord(lastDescription, spokenWord)}
                  </p>
                </div>

                {/* Primary result action controls */}
                <div className="flex flex-wrap items-center gap-2.5 shrink-0 w-full md:w-auto justify-end pt-2 md:pt-0">
                  {lastSnapshot && (
                    <button
                      type="button"
                      onClick={() => describeScene(companionLang, lastSnapshot)}
                      disabled={status === 'analyzing'}
                      aria-label={t('Retry analysis on this image', 'إعادة فحص هذه اللقطة')}
                      className="px-4 py-2.5 rounded-full bg-[#082344] border border-[#07558A] hover:border-[#1769AA] text-[#1769AA] hover:text-white font-bold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer shadow-md active:scale-95 disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{t('Retry Analysis', 'إعادة الفحص')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={toggleSpeech}
                    data-testid="speech-replay-pause-btn"
                    aria-label={
                      isSpeaking
                        ? t('Stop speech readout', 'إيقاف الصوت')
                        : t('Listen to description aloud', 'استمع للوصف')
                    }
                    className="px-5 py-2.5 rounded-full bg-[#082344] border border-[#07558A] hover:border-[#1769AA] text-[#F5F8FF] hover:text-[#1769AA] font-bold text-xs sm:text-sm flex items-center gap-2.5 transition-all shadow-md active:scale-95 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
                  >
                    <div className="w-7 h-7 rounded-full bg-[#1769AA] text-white flex items-center justify-center font-bold">
                      {isSpeaking ? (
                        <span className="w-2.5 h-2.5 bg-[#0A2342] rounded-xs" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current" />
                      )}
                    </div>
                    <span>{isSpeaking ? t('Stop Voice', 'إيقاف الصوت') : t('Listen to Description', 'استمع للوصف')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={openSaveDialog}
                    aria-label={t('Remember this scene as a memory', 'حفظ هذا المشهد في الذاكرة')}
                    title={t('Save to Memory', 'حفظ')}
                    className="p-2.5 rounded-full bg-[#082344] border border-[#07558A] text-[#B9CDE3] hover:text-[#1769AA] hover:border-[#1769AA] transition-all cursor-pointer"
                  >
                    <BookmarkPlus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Extended Assistive Action Bar: Scene Comparison & Follow-up Q&A */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#07558A]/40">
                <button
                  type="button"
                  onClick={compareWithPreviousScene}
                  disabled={isComparingScene || !lastSnapshot}
                  className="px-4 py-2 rounded-xl bg-[#082344] border border-[#07558A] hover:border-[#1769AA] text-[#F5F8FF] hover:text-[#1769AA] text-xs font-bold flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                >
                  {isComparingScene ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1769AA]" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 text-[#1769AA]" />
                  )}
                  <span>{t('Compare with Previous Scene', 'مقارنة مع المشهد السابق')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowFollowUp((prev) => !prev)}
                  className={`px-4 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                    showFollowUp
                      ? 'bg-[#1769AA] text-white border-[#1769AA]'
                      : 'bg-[#082344] border-[#07558A] text-[#F5F8FF] hover:border-[#1769AA]'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>{t('Ask about this photo', 'اسأل عن الصورة')}</span>
                </button>
              </div>

              {/* Raw OCR Text Review Box (For OCR Tool) */}
              {activeTool === 'read' && lastDescription && (
                <div className="p-4 rounded-2xl bg-[#0A2342] border border-[#07558A] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#1769AA]">
                      <FileText className="w-4 h-4" />
                      <span>{t('Extracted Text Content', 'النص المستخرج من الصورة')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(lastDescription);
                        setCopiedText(true);
                        setTimeout(() => setCopiedText(false), 2000);
                        const msg = companionLang === 'ar' ? 'تم نسخ النص إلى الحافظة.' : L('Text copied to clipboard.');
                        setAnnounce(msg);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#082344] border border-[#07558A] hover:border-[#1769AA] text-xs font-bold text-[#F5F8FF] flex items-center gap-1.5 transition-all cursor-pointer"
                    >
                      {copiedText ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400">{t('Copied!', 'تم النسخ!')}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-[#1769AA]" />
                          <span>{t('Copy Text', 'نسخ النص')}</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="p-3 rounded-xl bg-[#082344]/80 border border-[#07558A]/50 text-xs sm:text-sm text-[#F5F8FF] font-mono leading-relaxed select-text whitespace-pre-wrap">
                    {renderWithSpokenWord(lastDescription, spokenWord)}
                  </div>
                </div>
              )}

              {/* Phase 6 — Barcode & Label Scanner Card */}
              {currentBarcodeResult?.hasBarcode && (
                <div
                  role="region"
                  aria-label={t('Barcode Scanner Details', 'بيانات ماسح الباركود')}
                  className="p-4 rounded-2xl bg-[#0A2342] border border-[#07558A] space-y-3 text-start"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-[#07558A]/60">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#1769AA]">
                      <ScanLine className="w-4 h-4" />
                      <span>{t('Barcode & Product Label Scanner', 'ماسح الباركود وملصق المنتج')}</span>
                    </div>
                    {currentBarcodeResult.barcodeValue && (
                      <span className="px-3 py-1 rounded-full bg-[#1769AA]/15 border border-[#1769AA] text-[#1769AA] text-xs font-mono font-bold">
                        {currentBarcodeResult.barcodeFormat || 'Code'}: {currentBarcodeResult.barcodeValue}
                      </span>
                    )}
                  </div>
                  {currentBarcodeResult.visibleLabelText && (
                    <div className="p-2.5 rounded-xl bg-[#082344]/80 border border-[#07558A]/50 text-xs">
                      <span className="text-[#B9CDE3] block text-xs font-bold pb-1">
                        {t('Visible Label Text (OCR):', 'النص المقروء من الملصق:')}
                      </span>
                      <p className="text-[#F5F8FF] leading-relaxed select-text">
                        {currentBarcodeResult.visibleLabelText}
                      </p>
                    </div>
                  )}
                  {currentBarcodeResult.interpretation && (
                    <div className="text-xs text-[#B9CDE3] pt-1">
                      <span className="text-xs text-[#1769AA] font-bold block">
                        {t('AI Product Interpretation:', 'البيان التقديري للمنتج:')}
                      </span>
                      <p className="text-[#F5F8FF]/90">{currentBarcodeResult.interpretation}</p>
                    </div>
                  )}
                  <div className="p-2.5 rounded-xl bg-[#082344]/60 border border-[#07558A]/40 text-xs text-[#B9CDE3] flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#1769AA] shrink-0 mt-0.5" />
                    <span>
                      {companionLang === 'ar'
                        ? currentBarcodeResult.databaseDisclaimerAr
                        : currentBarcodeResult.databaseDisclaimerEn}
                    </span>
                  </div>
                </div>
              )}

              {/* Phase 6 — Expiry & Manufacturing Date Reader Card */}
              {currentExpiryResult && (currentExpiryResult.isLegible || currentExpiryResult.expiryDate || activeTool === 'product') && (
                <div
                  role="region"
                  aria-label={t('Expiry Date Details', 'تفاصيل تاريخ الصلاحية والإنتاج')}
                  className="p-4 rounded-2xl bg-[#0A2342] border border-[#07558A] space-y-3 text-start"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-[#07558A]/60">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#1769AA]">
                      <Calendar className="w-4 h-4" />
                      <span>{t('Expiry & Production Date Reader', 'فاحص تاريخ الصلاحية والإنتاج')}</span>
                    </div>
                    {currentExpiryResult.isLegible ? (
                      <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold">
                        {t('Dates Verified', 'تواريخ محددة')}
                      </span>
                    ) : (
                      <span className="px-3 py-1 rounded-full bg-sky-500/15 border border-sky-400/70 text-sky-300 text-xs font-bold">
                        {t('Needs Better Angle', 'تحتاج لتعديل الزاوية')}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-[#082344]/80 border border-[#07558A]/50">
                      <span className="text-[#B9CDE3] block text-xs">{t('Expiry Date (EXP)', 'تاريخ الانتهاء')}</span>
                      <span className="font-bold text-emerald-400">
                        {currentExpiryResult.expiryDate || t('Not clearly visible', 'غير ظاهر بوضوح')}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#082344]/80 border border-[#07558A]/50">
                      <span className="text-[#B9CDE3] block text-xs">{t('Production Date (PRD)', 'تاريخ الإنتاج')}</span>
                      <span className="font-bold text-[#F5F8FF]">
                        {currentExpiryResult.productionDate || t('Not clearly visible', 'غير ظاهر بوضوح')}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#082344]/80 border border-[#07558A]/50">
                      <span className="text-[#B9CDE3] block text-xs">{t('Batch / LOT #', 'رقم التشغيلة')}</span>
                      <span className="font-mono font-bold text-[#1769AA]">
                        {currentExpiryResult.batchNumber || t('N/A', 'غير مسجل')}
                      </span>
                    </div>
                  </div>
                  {currentExpiryResult.repositionGuidanceAr && !currentExpiryResult.isLegible && (
                    <div className="p-3 rounded-xl bg-sky-500/15 border border-sky-400/70 text-xs text-sky-300 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                      <span>
                        {companionLang === 'ar'
                          ? currentExpiryResult.repositionGuidanceAr
                          : currentExpiryResult.repositionGuidanceEn}
                      </span>
                    </div>
                  )}
                  <div className="p-2.5 rounded-xl bg-[#082344]/60 border border-sky-400/70 text-xs text-sky-400/90 flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                    <span>
                      {companionLang === 'ar'
                        ? currentExpiryResult.safetyDisclaimerAr
                        : currentExpiryResult.safetyDisclaimerEn}
                    </span>
                  </div>
                </div>
              )}

              {/* Phase 6 — Color & Pattern Detector Card */}
              {currentColorPatternResult && (
                <div
                  role="region"
                  aria-label={t('Color and Pattern Analysis', 'فحص الألوان والأنماط')}
                  className="p-4 rounded-2xl bg-[#0A2342] border border-[#07558A] space-y-3 text-start"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-[#07558A]/60">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#1769AA]">
                      <Palette className="w-4 h-4" />
                      <span>{t('Color & Pattern Detector', 'كاشف الألوان والأنماط')}</span>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-[#1769AA]/15 border border-[#1769AA] text-[#1769AA] text-xs font-bold">
                      {companionLang === 'ar'
                        ? currentColorPatternResult.patternLabelAr
                        : currentColorPatternResult.patternLabelEn}
                    </span>
                  </div>
                  {currentColorPatternResult.dominantColors.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-[#B9CDE3] text-xs me-1">
                        {t('Dominant Shades:', 'الألوان السائدة:')}
                      </span>
                      {currentColorPatternResult.dominantColors.map((col, idx) => (
                        <span
                          key={idx}
                          className="px-2.5 py-1 rounded-xl bg-[#082344] border border-[#07558A] text-[#F5F8FF] font-semibold text-xs"
                        >
                          {col}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-[#F5F8FF]/90">
                    {companionLang === 'ar'
                      ? currentColorPatternResult.relationshipsAr
                      : currentColorPatternResult.relationshipsEn}
                  </p>
                  {currentColorPatternResult.lightingWarningAr && (
                    <div className="p-2.5 rounded-xl bg-sky-500/15 border border-sky-400/70 text-xs text-sky-300 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                      <span>
                        {companionLang === 'ar'
                          ? currentColorPatternResult.lightingWarningAr
                          : currentColorPatternResult.lightingWarningEn}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Phase 6 — Clothing Assistant & Outfit Matcher Card */}
              {currentClothingResult && (
                <div
                  role="region"
                  aria-label={t('Clothing Assistant Details', 'تفاصيل مساعد الملابس وتنسيق الإطلالة')}
                  className="p-4 rounded-2xl bg-[#0A2342] border border-[#07558A] space-y-3 text-start"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-[#07558A]/60">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#1769AA]">
                      <Sparkles className="w-4 h-4" />
                      <span>{t('Clothing Assistant & Outfit Matcher', 'مساعد الملابس وتنسيق الإطلالة')}</span>
                    </div>
                    {currentClothingResult.items.length > 0 && (
                      <span className="px-3 py-1 rounded-full bg-[#1769AA]/15 border border-[#1769AA] text-[#1769AA] text-xs font-bold">
                        {currentClothingResult.items.length} {t('Garments', 'قطع')}
                      </span>
                    )}
                  </div>
                  {currentClothingResult.items.length > 0 && (
                    <div className="flex flex-wrap gap-2 text-xs">
                      {currentClothingResult.items.map((it, idx) => (
                        <div
                          key={idx}
                          className="p-2.5 rounded-xl bg-[#082344] border border-[#07558A] flex items-center gap-2"
                        >
                          <span className="font-bold text-[#F5F8FF]">{it.category}</span>
                          {it.isCutOff && (
                            <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 text-xs font-bold">
                              {t('Partial View', 'عرض جزئي')}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {currentClothingResult.hasCutOffGarments && currentClothingResult.cutOffNoticeAr && (
                    <div className="p-2.5 rounded-xl bg-sky-500/15 border border-sky-400/70 text-xs text-sky-300 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                      <span>
                        {companionLang === 'ar'
                          ? currentClothingResult.cutOffNoticeAr
                          : currentClothingResult.cutOffNoticeEn}
                      </span>
                    </div>
                  )}
                  {currentClothingResult.pairingSuggestionsAr.length > 0 && (
                    <div className="p-3 rounded-xl bg-[#082344] border border-[#07558A] text-xs space-y-1">
                      <span className="text-xs text-[#1769AA] font-bold block">
                        {t('Harmonious Outfit Suggestions:', 'اقتراحات التنسيق المتناسق:')}
                      </span>
                      <p className="text-[#F5F8FF]/90">
                        {companionLang === 'ar'
                          ? currentClothingResult.pairingSuggestionsAr[0]
                          : currentClothingResult.pairingSuggestionsEn[0]}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Phase 6 — Structured Document Understanding Card */}
              {currentDocumentResult && (
                <div
                  role="region"
                  aria-label={t('Document Structure Understanding', 'تحليل وفهم بنية المستند')}
                  className="p-4 rounded-2xl bg-[#0A2342] border border-[#07558A] space-y-3 text-start"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-[#07558A]/60">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#1769AA]">
                      <FileText className="w-4 h-4" />
                      <span>{t('Structured Document Understanding', 'فهم بنية المستند والبيانات')}</span>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-[#1769AA]/15 border border-[#1769AA] text-[#1769AA] text-xs font-bold uppercase">
                      {currentDocumentResult.documentType.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#082344] border border-[#07558A] text-xs space-y-1">
                    <span className="text-xs text-[#1769AA] font-bold block">
                      {t('Spoken Summary:', 'الملخص الصوتي:')}
                    </span>
                    <p className="text-[#F5F8FF] leading-relaxed">
                      {companionLang === 'ar'
                        ? currentDocumentResult.summaryAr
                        : currentDocumentResult.summaryEn}
                    </p>
                  </div>
                  {currentDocumentResult.invoiceData && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      {currentDocumentResult.invoiceData.vendor && (
                        <div className="p-2.5 rounded-xl bg-[#082344] border border-[#07558A]">
                          <span className="text-[#B9CDE3] block text-xs">{t('Vendor / Merchant', 'الجهة / التاجر')}</span>
                          <span className="font-bold text-[#F5F8FF]">{currentDocumentResult.invoiceData.vendor}</span>
                        </div>
                      )}
                      {currentDocumentResult.invoiceData.total && (
                        <div className="p-2.5 rounded-xl bg-[#082344] border border-[#07558A]">
                          <span className="text-[#B9CDE3] block text-xs">{t('Total Balance', 'الإجمالي الصافي')}</span>
                          <span className="font-bold text-emerald-400">{currentDocumentResult.invoiceData.total}</span>
                        </div>
                      )}
                      {currentDocumentResult.invoiceData.date && (
                        <div className="p-2.5 rounded-xl bg-[#082344] border border-[#07558A]">
                          <span className="text-[#B9CDE3] block text-xs">{t('Date', 'التاريخ')}</span>
                          <span className="font-bold text-[#F5F8FF]">{currentDocumentResult.invoiceData.date}</span>
                        </div>
                      )}
                    </div>
                  )}
                  {currentDocumentResult.headings.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-[#B9CDE3] text-xs block me-1">
                        {t('Headings Detected:', 'العناوين المكتشفة:')}
                      </span>
                      {currentDocumentResult.headings.map((h, idx) => (
                        <span
                          key={idx}
                          className="px-2.5 py-1 rounded-xl bg-[#082344] border border-[#07558A] text-[#1769AA] font-bold text-xs"
                        >
                          {h}
                        </span>
                      ))}
                    </div>
                  )}
                  {currentDocumentResult.formFields.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {currentDocumentResult.formFields.slice(0, 4).map((f, idx) => (
                        <div key={idx} className="p-2 rounded-xl bg-[#082344] border border-[#07558A]">
                          <span className="text-[#B9CDE3] text-xs block">{f.label}</span>
                          <span className="font-bold text-[#F5F8FF]">{f.value}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Scene Comparison Result Card */}
              {comparisonResult && (
                <div
                  role="region"
                  aria-label={t('Scene Comparison Result', 'نتيجة مقارنة المشهدين')}
                  className="p-4 rounded-2xl bg-[#082344] border-2 border-[#1769AA]/80 space-y-2.5 text-start"
                >
                  <div className="flex items-center justify-between pb-1 border-b border-[#07558A]">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#1769AA]">
                      <RefreshCw className="w-4 h-4" />
                      <span>{t('Scene Differences Detected', 'الفروق والتغيرات المكتشفة في المشهد')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setComparisonResult(null)}
                      aria-label={t('Dismiss comparison', 'إغلاق المقارنة')}
                      className="text-[#B9CDE3] hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs sm:text-sm text-[#F5F8FF] leading-relaxed select-text">
                    {comparisonResult}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      speak(comparisonResult, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English', {
                        rate: speechRate,
                      })
                    }
                    className="px-3.5 py-1.5 rounded-xl bg-[#0A2342] border border-[#07558A] text-[#1769AA] hover:text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>{t('Listen to Comparison', 'استمع للمقارنة')}</span>
                  </button>
                </div>
              )}

              {/* Interactive Follow-Up Q&A Panel */}
              {showFollowUp && (
                <div
                  role="region"
                  data-testid="scene-conversation-panel"
                  aria-label={t('Follow-up Q&A', 'الأسئلة الاستفسارية')}
                  className="p-4 sm:p-5 rounded-2xl bg-[#082344] border border-[#07558A] space-y-3.5 text-start"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#1769AA]">
                      <MessageSquare className="w-4 h-4" />
                      <span>{t('Ask about this scene', 'محادثة واستفسار عن هذه اللقطة')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowFollowUp(false)}
                      className="text-[#B9CDE3] hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Preset quick questions */}
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      companionLang === 'ar' ? 'أين المفاتيح في هذه الصورة؟' : L('Where are keys in this photo?'),
                      companionLang === 'ar' ? 'ما هو النص المكتوب بالضبط؟' : L('What is the exact text written?'),
                      companionLang === 'ar' ? 'هل هناك أي عوائق في طريقي؟' : L('Are there obstacles in my path?'),
                      companionLang === 'ar' ? 'صف ألوان الملابس بالتفصيل' : L('Describe garment colors in detail'),
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleAskFollowUp(preset)}
                        disabled={isAnsweringFollowUp}
                        className="px-3 py-1 rounded-xl bg-[#0A2342] border border-[#07558A] hover:border-[#1769AA] text-xs text-[#B9CDE3] hover:text-white transition-all cursor-pointer disabled:opacity-50"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  {/* Q&A Thread History */}
                  {followUpHistory.length > 0 && (
                    <div className="max-h-48 overflow-y-auto custom-scrollbar space-y-2 p-2 rounded-xl bg-[#0A2342]">
                      {followUpHistory.map((item, idx) => (
                        <div
                          key={idx}
                          className={`p-2.5 rounded-xl text-xs leading-relaxed ${
                            item.role === 'user'
                              ? 'bg-[#0878BD]/30 border border-[#0878BD] text-white ms-6'
                              : 'bg-[#092747] border border-[#07558A] text-[#B9CDE3] me-6'
                          }`}
                        >
                          <span className="font-bold text-xs block opacity-75 mb-1">
                            {item.role === 'user' ? t('You:', 'أنت:') : t('Assistant:', 'المساعد:')}
                          </span>
                          {item.text}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Follow-up input form */}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={followUpQuestion}
                      onChange={(e) => setFollowUpQuestion(e.target.value)}
                      placeholder={t('Type your question about this image...', 'اكتب سؤالك عن هذه الصورة...')}
                      className="min-h-[48px] flex-1 px-4 py-2.5 rounded-xl bg-[#0A2342] border border-[#07558A] text-[#F5F8FF] text-sm sm:text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#1769AA]"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          handleAskFollowUp();
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => handleAskFollowUp()}
                      disabled={isAnsweringFollowUp || !followUpQuestion.trim()}
                      className="px-4 py-2.5 rounded-xl bg-[#1769AA] hover:bg-[#0878BD] text-[#0A2342] hover:text-white font-bold text-xs sm:text-sm transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                    >
                      {isAnsweringFollowUp ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4 rtl:rotate-180" />
                      )}
                      <span>{t('Send', 'إرسال')}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-8 sm:p-12 text-center rounded-2xl bg-white border border-slate-300 shadow-sm dark:bg-[#082344]/50 dark:border-dashed dark:border-[#07558A] space-y-2">
              <Eye className="w-8 h-8 text-[#1769AA] mx-auto opacity-75" />
              <h3 className="text-sm sm:text-base font-bold text-[#F5F8FF]">
                {t('No scene analyzed yet', 'لم يتم إجراء أي تحليل بعد')}
              </h3>
              <p className="text-xs text-[#B9CDE3] max-w-md mx-auto leading-relaxed">
                {t(
                  'Point your camera and click "What is in front of me now?" or upload a photo to receive an instant voice description.',
                  'وجّه الكاميرا واضغط على زر «ماذا أمامي الآن؟» أو ارفع صورة لتحليل المشهد وسماع الوصف الصوتي الفوري.'
                )}
              </p>
            </div>
          )}
        </section>

        {/* ── 5. SAVED MEMORIES & SPATIAL ASSISTANCE HUB ── */}
        <section
          data-testid="scene-history-panel"
          aria-label={t('Saved Memories and Locations', 'ذاكرة الأماكن والمقتنيات المحفوظة')}
          className="p-5 sm:p-6 md:p-7 rounded-3xl bg-[#082344] border border-[#07558A] shadow-xl space-y-4 text-start"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[#07558A]/50">
            <div className="flex items-center gap-2 text-[#1769AA]">
              <BookmarkPlus className="w-5 h-5" />
              <h2 className="text-base sm:text-lg font-bold text-[#F5F8FF]">
                {t('Saved Memories & Places', 'ذاكرة الأماكن والمقتنيات المحفوظة')}
              </h2>
              <span className="text-xs px-2 py-0.5 rounded-full bg-[#0A2342] text-[#1769AA] border border-[#07558A]">
                {filteredMemories.length}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSpatialMemory(true)}
                data-testid="open-spatial-memory-btn"
                className="min-h-[44px] min-w-[44px] px-3.5 py-1.5 rounded-xl bg-[#092747] border border-[#07558A] hover:border-[#1769AA] text-[#F5F8FF] text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 text-[#1769AA]" />
                <span>{t('Spatial Map', 'المسار المكاني')}</span>
              </button>

              {/* Doc Studio entry removed per Esraa 49719265: its unique features (live lecture
                  recording, Word export, summary translation) moved to the Audio & Documents
                  lectures tab; the rest duplicated that page. */}
            </div>
          </div>

          {/* Search across all saved memories (category filter chips removed per Esraa 49718106) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search className="w-3.5 h-3.5 text-[#1769AA] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={memorySearchQuery}
                onChange={(e) => setMemorySearchQuery(e.target.value)}
                placeholder={t('Search saved memories...', 'البحث في الذاكرة...')}
                aria-label={t('Search saved memories', 'البحث في الذاكرة المحفوظة')}
                className="min-h-[48px] w-full ps-8 pe-3 py-2.5 rounded-xl bg-[#0A2342] border border-[#07558A] text-[#F5F8FF] text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#1769AA] px-4 py-2.5"
              />
            </div>

            {memories.length > 0 && (
              <button
                type="button"
                onClick={clearAllMemories}
                aria-label={t('Delete all camera memories', 'امسح كل ذاكرة الكاميرا')}
                className="min-h-[48px] px-4 py-1.5 rounded-xl bg-rose-600/15 text-rose-300 border border-rose-500/40 hover:bg-rose-600/30 text-xs font-bold transition-all cursor-pointer"
              >
                {t('Delete all camera memory', 'امسح كل ذاكرة الكاميرا')}
              </button>
            )}
          </div>

          {/* Memory Cards Grid */}
          {filteredMemories.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
              {filteredMemories.map((mem) => (
                <div
                  key={mem.id}
                  className="p-3.5 rounded-2xl bg-[#092747] border border-[#07558A] hover:border-[#1769AA]/60 transition-all space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 truncate">
                        <span className="w-6 h-6 rounded-xl bg-[#1769AA]/15 text-[#1769AA] flex items-center justify-center shrink-0">
                          {mem.memoryType === 'person' ? (
                            <Users className="w-3.5 h-3.5" />
                          ) : (
                            <BookmarkPlus className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <h4 className="text-xs sm:text-sm font-bold text-[#F5F8FF] truncate">{mem.label}</h4>
                      </div>
                      <span className="text-xs text-[#B9CDE3]/60 shrink-0">
                        {new Date(mem.createdAt).toLocaleDateString(isAr ? 'ar-EG' : 'en-US', {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    </div>
                    <p className="text-xs text-[#B9CDE3] line-clamp-2 leading-relaxed">
                      {mem.description}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#07558A]/40">
                    <button
                      type="button"
                      onClick={() =>
                        speak(mem.description, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English', {
                          rate: speechRate,
                        })
                      }
                      aria-label={`${t('Listen to', 'استمع إلى')} ${mem.label}`}
                      className="px-3 py-1 rounded-xl bg-[#0A2342] border border-[#07558A] text-[#1769AA] hover:text-white hover:border-[#1769AA] text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                    >
                      <Volume2 className="w-3 h-3" />
                      <span>{t('Listen', 'استمع')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => deleteMemory(mem.id)}
                      aria-label={`${t('Delete memory', 'حذف ذاكرة')} ${mem.label}`}
                      className="p-1.5 rounded-xl text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 transition-all cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6 text-center rounded-2xl bg-white border border-slate-300 shadow-sm dark:bg-[#0A2342]/50 dark:border-dashed dark:border-[#07558A] space-y-1">
              <p className="text-xs text-[#B9CDE3]">
                {memorySearchQuery
                  ? t('No memories match your search filter.', 'لا توجد عناصر مطابقة لبحثك.')
                  : t(
                      'No saved memories yet. Click the bookmark icon on any result to save it.',
                      'لم يتم حفظ أي عناصر بعد. اضغط على رمز الحفظ فوق أي نتيجة لإضافتها.'
                    )}
              </p>
            </div>
          )}
        </section>
        </div>

      </div>

      {/* Keyboard Shortcuts Cheatsheet Modal */}
      {showShortcutsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcuts-modal-title"
          className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4"
        >
          <div className="w-full max-w-lg bg-[#082344] border border-[#07558A] rounded-3xl p-6 space-y-4 shadow-2xl text-start">
            <div className="flex items-center justify-between pb-2 border-b border-[#07558A]/50">
              <div className="flex items-center gap-2 text-[#1769AA]">
                <HelpCircle className="w-5 h-5" />
                <h3 id="shortcuts-modal-title" className="text-base sm:text-lg font-bold text-[#F5F8FF]">
                  {t('Keyboard Shortcuts Cheatsheet', 'دليل اختصارات لوحة المفاتيح')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                aria-label={t('Close shortcuts modal', 'إغلاق نافذة الاختصارات')}
                className="p-1.5 rounded-xl bg-[#092747] border border-[#07558A] text-[#B9CDE3] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[60vh] overflow-y-auto custom-scrollbar p-1">
              {[
                { key: 'V', titleEn: 'Scene Vision & Safety', titleAr: 'وصف المشهد العام والأمان' },
                { key: 'C', titleEn: 'Cash & Currency Reader', titleAr: 'قارئ العملات والنقود' },
                { key: 'T', titleEn: 'Text & Signs OCR', titleAr: 'قراءة النصوص واللافتات' },
                { key: 'K', titleEn: 'Color & Outfit Matcher', titleAr: 'فحص وتنسيق الألوان' },
                { key: 'O', titleEn: 'Target Item Finder', titleAr: 'البحث عن غرض محدد' },
                { key: 'P / F', titleEn: 'People & Face Recognition', titleAr: 'التعرف على الأشخاص والوجوه' },
                { key: 'S', titleEn: 'Stop Voice / Silence', titleAr: 'إيقاف نطق الصوت فوراً' },
                { key: '?', titleEn: 'Show / Hide Shortcuts', titleAr: 'فتح / إغلاق دليل الاختصارات' },
                { key: 'Esc', titleEn: 'Close Dialogs & Modals', titleAr: 'إغلاق النوافذ المنبثقة' },
              ].map((shortcut) => (
                <div
                  key={shortcut.key}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-[#0A2342] border border-[#07558A]"
                >
                  <span className="text-xs text-[#F5F8FF] font-medium">
                    {companionLang === 'ar' ? shortcut.titleAr : L(shortcut.titleEn)}
                  </span>
                  <kbd className="px-2 py-1 rounded bg-[#092747] border border-[#1769AA]/40 text-[#1769AA] font-mono text-xs font-bold">
                    {shortcut.key}
                  </kbd>
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                className="px-5 py-2 rounded-xl bg-[#1769AA] text-white font-bold text-xs hover:bg-[#0878BD] hover:text-white transition-all cursor-pointer"
              >
                {t('Close', 'إغلاق')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Spatial Trajectory & Breadcrumbs Modal */}
      {showSpatialMemory && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="spatial-modal-title"
          className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4"
        >
          <div className="w-full max-w-xl bg-[#082344] border border-[#07558A] rounded-3xl p-6 space-y-4 shadow-2xl text-start">
            <div className="flex items-center justify-between pb-2 border-b border-[#07558A]/50">
              <div className="flex items-center gap-2 text-[#1769AA]">
                <Compass className="w-5 h-5" />
                <h3 id="spatial-modal-title" className="text-base sm:text-lg font-bold text-[#F5F8FF]">
                  {t('Spatial Memory & Trajectory Navigator', 'خريطة المسار المكاني والذاكرة المكانية')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSpatialMemory(false)}
                aria-label={t('Close spatial memory modal', 'إغلاق خريطة المسار')}
                className="p-1.5 rounded-xl bg-[#092747] border border-[#07558A] text-[#B9CDE3] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-xs text-[#B9CDE3]">
                {t(
                  'Search previously recorded spatial objects or trace room landmarks saved in your private encrypted vault.',
                  'ابحث في الأغراض والمواقع المكانية المسجلة مسبقاً أو تتبع معالم الغرفة المشفرة بأمان.'
                )}
              </p>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={spatialQueryInput}
                  onChange={(e) => setSpatialQueryInput(e.target.value)}
                  placeholder={t('e.g. Where did I leave my keys?', 'مثال: أين تركت مفاتيحي أو نظارتي؟')}
                  className="min-h-[48px] flex-1 px-4 py-2.5 rounded-xl bg-[#0A2342] border border-[#07558A] text-[#F5F8FF] text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#1769AA]"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && profile?.uid) {
                      const res = querySpatialMemory(profile.uid, spatialQueryInput, companionLang === 'ar' ? 'ar' : 'en');
                      setSpatialQueryResult(res.message);
                      if (res.message)
                        speak(res.message, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English', { rate: speechRate });
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (profile?.uid) {
                      const res = querySpatialMemory(profile.uid, spatialQueryInput, companionLang === 'ar' ? 'ar' : 'en');
                      setSpatialQueryResult(res.message);
                      if (res.message)
                        speak(res.message, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English', { rate: speechRate });
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-[#1769AA] text-white font-bold text-xs hover:bg-[#0878BD] hover:text-white transition-all cursor-pointer"
                >
                  {t('Query', 'استعلام')}
                </button>
              </div>

              {spatialQueryResult && (
                <div className="p-3.5 rounded-xl bg-[#0A2342] border border-[#1769AA]/40 space-y-1.5">
                  <span className="text-xs font-bold text-[#1769AA]">
                    {t('Spatial Engine Answer:', 'إجابة محرك الذاكرة المكانية:')}
                  </span>
                  <p className="text-xs text-[#F5F8FF] leading-relaxed">{spatialQueryResult}</p>
                </div>
              )}

              <div className="space-y-2 pt-2">
                <h4 className="text-xs font-bold text-[#B9CDE3]">
                  {t('Recent Spatial Landmarks:', 'معالم مكانية حديثة:')}
                </h4>
                <div className="max-h-40 overflow-y-auto custom-scrollbar space-y-1.5">
                  {spatialRecords.length > 0 ? (
                    spatialRecords.slice(0, 5).map((rec) => (
                      <div
                        key={rec.id}
                        className="p-2 rounded-xl bg-[#0A2342] border border-[#07558A]/60 flex items-center justify-between text-xs"
                      >
                        <span className="text-[#F5F8FF] font-medium">{rec.objectName}</span>
                        <span className="text-xs text-[#B9CDE3]/60 text-end">
                          {rec.relativePosition?.distance ? `${rec.relativePosition.distance}` : (rec.room || 'Detected')}
                          <span className="block text-[10px] text-[#B9CDE3]/45">
                            {t('Last seen:', 'آخر رصد:')} {formatTimeElapsed(rec.lastSeenTimestamp, companionLang === 'ar' ? 'ar' : companionLang === 'fr' ? 'fr' : 'en')}
                          </span>
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-[#B9CDE3]/50 italic">
                      {t('No spatial landmarks recorded yet.', 'لم يتم تسجيل معالم مكانية بعد.')}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowSpatialMemory(false)}
                className="px-5 py-2 rounded-xl bg-[#1769AA] text-white font-bold text-xs hover:bg-[#0878BD] hover:text-white transition-all cursor-pointer"
              >
                {t('Close', 'إغلاق')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save Memory Dialog Modal */}
      {showSaveDialog && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="w-full max-w-md bg-[#082344] border border-[#07558A] rounded-3xl p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-bold text-[#F5F8FF]">
              {t('Save Scene to Memory', 'حفظ المشهد في الذاكرة')}
            </h3>
            <p className="text-xs text-[#B9CDE3]">
              {t('Enter a name for this item or place to recognize it next time:', 'أدخل اسماً لهذا الشيء أو المكان ليتعرف عليه المساعد في المرات القادمة:')}
            </p>
            {/* Type Switcher: Object vs Person */}
            <div role="tablist" aria-label={companionLang === 'ar' ? 'نوع العنصر المحفوظ' : L('Memory item type')} className="flex gap-2 p-1 bg-[#0A2342] rounded-xl border border-[#07558A]/60">
              <button
                type="button"
                role="tab"
                id="memory-type-object-tab"
                aria-controls="memory-type-panel"
                aria-selected={!isSavingPerson}
                onClick={() => setIsSavingPerson(false)}
                className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:outline-none ${
                  !isSavingPerson ? 'bg-[#0878BD] text-white shadow' : 'text-[#B9CDE3] hover:text-white'
                }`}
              >
                {companionLang === 'ar' ? '📦 شيء أو غرض' : L('📦 Object / Item')}
              </button>
              <button
                type="button"
                role="tab"
                id="memory-type-person-tab"
                aria-controls="memory-type-panel"
                aria-selected={isSavingPerson}
                onClick={() => setIsSavingPerson(true)}
                className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:outline-none ${
                  isSavingPerson ? 'bg-[#0878BD] text-white shadow' : 'text-[#B9CDE3] hover:text-white'
                }`}
              >
                {companionLang === 'ar' ? '👤 شخص أو صديق' : L('👤 Person / Friend')}
              </button>
            </div>

            {/* The panel those two tabs control: without it the tablist promised
                something that was not there. */}
            <div
              role="tabpanel"
              id="memory-type-panel"
              aria-labelledby={isSavingPerson ? 'memory-type-person-tab' : 'memory-type-object-tab'}
              tabIndex={-1}
              className="space-y-4 outline-none"
            >
            <input
              type="text"
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              placeholder={t('e.g. My study desk, Front door key...', 'مثال: مكتبي، مفاتيح الشقة...')}
              aria-label={companionLang === 'ar' ? (isSavingPerson ? 'اسم الشخص أو الصديق' : 'اسم المكان أو الشيء') : (isSavingPerson ? 'Person or friend name' : 'Object or location label')}
              className="min-h-[48px] w-full px-4 py-2.5 rounded-xl bg-[#092747] border border-[#07558A] text-[#F5F8FF] text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#1769AA]"
              autoFocus
            />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSaveDialog(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#B9CDE3] hover:text-white"
              >
                {t('Cancel', 'إلغاء')}
              </button>
              <button
                type="button"
                onClick={saveMemory}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-[#1769AA] text-white hover:bg-[#0878BD] hover:text-white transition-colors"
              >
                {t('Save', 'حفظ')}
              </button>
            </div>
          </div>
        </div>
      )}


      {/* One-time informed consent before first camera/mic use (spoken + written) */}
      {mediaConsentAction && (
        <MediaConsentGate
          language={companionLang === 'ar' ? 'ar' : companionLang === 'fr' ? 'fr' : profile?.language}
          onConsent={async () => {
            const action = mediaConsentAction;
            setMediaConsentAction(null);
            try {
              await recordMediaConsent(profile, setProfile);
            } catch (err) {
              console.error('Failed to persist media consent:', err);
            }
            action();
          }}
          onDecline={() => {
            setMediaConsentAction(null);
            const msg = companionLang === 'ar'
              ? 'تمام، مش هنشغل الكاميرا أو المايكروفون. تقدر توافق في أي وقت.'
              : L('Okay. Camera and microphone will stay off. You can agree anytime.');
            setAnnounce(msg);
            speak(msg, companionLang === 'ar' ? 'Arabic' : companionLang === 'fr' ? 'French' : 'English');
          }}
        />
      )}

      {/* Parental Consent Modal for Minors */}
      <ParentalConsentModal
        isOpen={showConsentModal}
        profile={profile}
        requiredScope="camera"
        onConsentGranted={(consent) => {
          setShowConsentModal(false);
          if (setProfile) {
            setProfile({
              ...profile,
              parentalConsent: consent,
              parentEmail: consent.parentEmail,
            });
          }
          startCamera();
        }}
        onCancel={() => {
          setShowConsentModal(false);
          setStatus('camera-denied');
        }}
      />
    </div>
  );
}
