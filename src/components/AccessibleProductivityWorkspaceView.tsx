/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Rafiqi (رفيقي) — Phase 9: Work & Create Productivity Workspace
 * 
 * Accessible, production-ready productivity command center for blind and visually impaired users:
 * 1. Voice Document Creation (speech dictation, punctuation normalizer, headings/bullets/paragraphs, spoken feedback, replacement guards)
 * 2. Writing & Email Assistant (Formal MSA, Egyptian Ammiya, English, tone & length controls, review mode, zero unauthorized send)
 * 3. PowerPoint Creator (outline & topic parsing, speaker notes, accessible sequential slide review, verified .pptx download)
 * 4. Excel Assistant (spreadsheet summary, formula evaluation & explanation, cell safety guards, CSV/TSV/XML export)
 * 5. Chart Description Engine (grounded axes, trends, comparisons, and tabular equivalent with zero hallucination)
 * 6. Smart Form Assistant (field-by-field guidance, sensitive data protection, validation, and explicit confirmation)
 */

import ListenButton from './ListenButton';
import HeaderMenu, { ToolSwitcherSlot } from './HeaderMenu';
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Briefcase,
  Mic,
  MicOff,
  FileText,
  Mail,
  Presentation,
  Table,
  BarChart3,
  CheckSquare,
  CalendarCheck,
  ArrowLeft,
  Volume2,
  VolumeX,
  Play,
  Pause,
  Download,
  Copy,
  Check,
  Plus,
  Trash2,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  Info,
  ChevronRight,
  ChevronLeft,
  Send,
  FileDown,
  ShieldCheck,
  Edit3,
  Eye,
  Menu,
  Upload,
} from 'lucide-react';
import { downscaleImageFile, readImageWithPrompt, parseJsonReply, askTextWithPrompt } from '../lib/visionRead';
import { UserProfile } from '../types';
import { AttendanceTrackerPanel } from './AttendanceTrackerPanel';
import { localize, isArabicLocale, L } from '../lib/translations';
import { speak, cancelSpeech } from '../lib/tts';
import { toast } from './Toast';
import { Breadcrumbs } from './ui/Breadcrumbs';
import { downloadNativeDocx } from '../lib/docxExport';
import {
  VoiceBlockType,
  VoiceDocumentBlock,
  VoiceDocument,
  parseVoiceInputToCommand,
  verifyDocumentReplacementSafety,
  exportDocumentToMarkdown,
  exportDocumentToPlainText,
  WritingDialect,
  WritingTone,
  WritingLength,
  EmailAssistantInput,
  GeneratedEmailDraft,
  generateEmailDraft,
  EMAIL_SECURITY_DISCLAIMER_AR,
  EMAIL_SECURITY_DISCLAIMER_EN,
  SlideItem,
  PresentationModel,
  createPresentationFromTopic,
  createPresentationFromOutline,
  generatePptxBlob,
  exportPresentationToHtmlDeck,
  SpreadsheetModel,
  parseCsvOrTsv,
  generateSpreadsheetSummary,
  evaluateSpreadsheetFormula,
  verifyCellUpdateSafety,
  exportSpreadsheetToCsv,
  exportSpreadsheetToTsv,
  exportSpreadsheetToExcelXml,
  ChartType,
  ChartDataPoint,
  ChartModel,
  describeChartData,
  formatChartValue,
  ChartAnalysisResult,
  FormFieldDefinition,
  FormSchema,
  ACCESSIBLE_FORM_TEMPLATES,
  validateFormValues,
  FORM_SECURITY_DISCLAIMER_AR,
  FORM_SECURITY_DISCLAIMER_EN,
} from '../lib/productivityEngine';

// The block badge names what the block is. The stored value is an internal key
// ("heading1", "numbered"), so it is mapped to a readable label instead of being
// printed at the user (Esraa, Dec 2026).
const BLOCK_TYPE_LABELS: Record<VoiceBlockType, { en: string; ar: string }> = {
  heading1: { en: 'Heading 1', ar: 'عنوان 1' },
  heading2: { en: 'Heading 2', ar: 'عنوان 2' },
  paragraph: { en: 'Paragraph', ar: 'فقرة' },
  bullet: { en: 'Bullet', ar: 'نقطة' },
  numbered: { en: 'Numbered list', ar: 'قائمة مرقمة' },
};

export type ProductivityToolId =
  | 'voice_doc'
  | 'writing_assistant'
  | 'powerpoint_creator'
  | 'excel_assistant'
  | 'chart_describer'
  | 'form_filler'
  | 'attendance';

// 'form_filler' is intentionally not listed: the tool was removed from the UI at
// the user's request. Its engine and screen stay in place, unreachable, so nothing
// that shared them breaks; an old deep link falls back to Voice Docs.
const VALID_PRODUCTIVITY_TOOLS: readonly ProductivityToolId[] = ['voice_doc', 'writing_assistant', 'powerpoint_creator', 'excel_assistant', 'chart_describer', 'attendance'];


interface AccessibleProductivityWorkspaceViewProps {
  profile: UserProfile;
  onNavigateBack: () => void;
  onMenuClick?: () => void;
  initialTool?: ProductivityToolId;
  onOpenBookStudio?: (content?: string, title?: string) => void;
  isDarkMode?: boolean;
}

export default function AccessibleProductivityWorkspaceView({
  profile,
  onNavigateBack,
  onMenuClick,
  initialTool = 'voice_doc',
  onOpenBookStudio,
  isDarkMode = true,
}: AccessibleProductivityWorkspaceViewProps) {
  const isAr = isArabicLocale(profile.language);
  const langKey = isAr ? 'ar' : 'en';

  const [activeTool, setActiveTool] = useState<ProductivityToolId>(() =>
    VALID_PRODUCTIVITY_TOOLS.includes(initialTool) ? initialTool : 'voice_doc'
  );
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. VOICE DOCUMENT STATE
  // ─────────────────────────────────────────────────────────────────────────────
  const [voiceDoc, setVoiceDoc] = useState<VoiceDocument>({
    id: 'doc_1',
    title: isAr ? 'مستند عمل ميسر جديد' : L('New Accessible Workspace Document'),
    // Starts empty: the workspace must never show sample text as if the user
    // had written it. The empty state below tells them to dictate or type.
    blocks: [],
    language: isAr ? 'ar' : 'en',
    updatedAt: new Date().toISOString(),
  });

  const [dictationInput, setDictationInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [showReplacementWarning, setShowReplacementWarning] = useState(false);
  const [pendingVoiceAction, setPendingVoiceAction] = useState<(() => void) | null>(null);
  const recognitionRef = useRef<any>(null);

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. WRITING & EMAIL ASSISTANT STATE
  // ─────────────────────────────────────────────────────────────────────────────
  const [emailInput, setEmailInput] = useState<EmailAssistantInput>({
    // Starts blank: the assistant must not present a made-up letter request as
    // the user's own. Placeholders in the fields show what goes where.
    recipient: '',
    purpose: '',
    keyPoints: [],
    deadlineOrNextStep: '',
    tone: 'formal',
    dialect: isAr ? 'msa' : 'english',
    length: 'medium',
  });
  // No draft until the user asks for one: an unrequested template shown as
  // "your draft" would be fake content.
  const [generatedDraft, setGeneratedDraft] = useState<GeneratedEmailDraft | null>(null);

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. POWERPOINT CREATOR STATE
  // ─────────────────────────────────────────────────────────────────────────────
  // Starts empty: no invented topic presented as the user's own.
  const [presentationTopic, setPresentationTopic] = useState('');
  const [slideCount, setSlideCount] = useState(4);
  // No deck until she builds one. Empty model, no template slides.
  const [presentationModel, setPresentationModel] = useState<PresentationModel>(() => ({
    id: 'pres-empty',
    title: '',
    slides: [],
    createdAt: new Date().toISOString(),
  }));
  const [presentationNotes, setPresentationNotes] = useState('');
  const [deckStatus, setDeckStatus] = useState<'idle' | 'working' | 'error'>('idle');
  const [deckError, setDeckError] = useState<string | null>(null);
  const [editingSlide, setEditingSlide] = useState(false);
  const updateSlide = (idx: number, patch: Partial<PresentationModel['slides'][number]>) =>
    setPresentationModel((m) => ({ ...m, slides: m.slides.map((sl, i) => (i === idx ? { ...sl, ...patch } : sl)) }));
  const handleBuildDeck = async () => {
    const topic = presentationTopic.trim();
    if (!topic) {
      toast.info(localize(profile.language, 'Type a topic first', 'اكتب موضوع العرض أولاً'));
      speakText(isAr ? 'اكتب موضوع العرض أولاً' : L('Type a topic first'));
      return;
    }
    setDeckStatus('working');
    setDeckError(null);
    const prompt =
      `Create a slide deck outline for a presentation. Topic: "${topic}". Number of slides: ${slideCount}. ` +
      `Write the slide text in ${isAr ? 'Arabic' : 'English'}. ` +
      (presentationNotes.trim() ? `Base the content ONLY on these notes from the user, and do not add facts that are not in them:\n---\n${presentationNotes.trim().slice(0, 6000)}\n---\n` : 'Use only general, widely known points. Do not invent statistics, names, dates or quotes. ') +
      'Each slide has a short title, 2 to 4 short bullet points, and speaker notes of 1 to 3 sentences. ' +
      'Reply with ONLY JSON in this shape: {"title":"...","slides":[{"title":"...","bullets":["..."],"notes":"..."}]}';
    const res = await askTextWithPrompt(prompt);
    const parsed = res.ok && res.text
      ? parseJsonReply<{ title?: string; slides?: Array<{ title?: string; bullets?: string[]; notes?: string }> }>(res.text)
      : null;
    const rawSlides = Array.isArray(parsed?.slides) ? parsed!.slides! : [];
    const slides = rawSlides
      .filter((sl) => sl && String(sl.title || '').trim())
      .slice(0, 8)
      .map((sl, i, arr) => ({
        slideNumber: i + 1,
        title: String(sl.title).trim(),
        bulletPoints: (Array.isArray(sl.bullets) ? sl.bullets : []).map((b) => String(b).trim()).filter(Boolean).slice(0, 6),
        speakerNotes: String(sl.notes || '').trim(),
        layout: (i === 0 ? 'title' : i === arr.length - 1 ? 'summary' : 'content') as 'title' | 'content' | 'summary',
      }));
    if (slides.length === 0) {
      setDeckStatus('error');
      setDeckError(
        isAr
          ? 'التوليد ماحصلش. الخدمة ماردتش بشكل مفهوم، ومفيش شرايح متألفة معروضة. جرّب تاني.'
          : L('Building did not work. The service did not answer in a usable way, and no made-up slides are shown. Try again.')
      );
      return;
    }
    setPresentationModel({
      id: `pres-${Date.now()}`,
      title: String(parsed?.title || topic).trim() || topic,
      slides,
      createdAt: new Date().toISOString(),
    });
    setCurrentSlideIndex(0);
    setEditingSlide(false);
    setDeckStatus('idle');
    toast.success(localize(profile.language, 'Created presentation slides', 'تم إنشاء شرائح العرض'));
    speakText(isAr ? 'تم تجهيز شرائح العرض التقديمي. راجعها قبل ما تستخدمها.' : L('Presentation slides prepared. Check them before you use them.'));
  };
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [isExportingPptx, setIsExportingPptx] = useState(false);

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. EXCEL ASSISTANT STATE
  // ─────────────────────────────────────────────────────────────────────────────
  // Starts as an empty sheet (headers A, B, C, no rows) so no invented grades
  // appear as the user's own data.
  const [spreadsheetModel, setSpreadsheetModel] = useState<SpreadsheetModel>(() =>
    parseCsvOrTsv('', isAr ? 'جدول بيانات جديد' : L('New Spreadsheet'))
  );
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const [cellEditValue, setCellEditValue] = useState('');
  const [formulaInput, setFormulaInput] = useState('');
  const [evaluatedFormulaResult, setEvaluatedFormulaResult] = useState<ReturnType<
    typeof evaluateSpreadsheetFormula
  > | null>(null);
  const [cellOverwriteWarning, setCellOverwriteWarning] = useState<string | null>(null);

  // CSV / TSV import, parsed in the browser. The file never leaves the device.
  const sheetUploadRef = useRef<HTMLInputElement>(null);
  const [isReadingSheet, setIsReadingSheet] = useState(false);

  const handleSheetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error(isAr ? 'الملف أكبر من 5 ميجابايت. استخدم ملفاً أصغر.' : L('The file is larger than 5 MB. Use a smaller file.'));
      if (sheetUploadRef.current) sheetUploadRef.current.value = '';
      return;
    }
    setIsReadingSheet(true);
    try {
      if (/\.(xlsx|xls|xlsm|ods)$/i.test(file.name)) {
        toast.error(isAr ? 'الملفات دي مش مدعومة هنا. احفظ الجدول كملف CSV وارفعه.' : L('This file type is not supported here. Save the table as a CSV file and upload that.'));
        return;
      }
      const text = await file.text();
      const name = file.name.replace(/\.[^.]+$/, '') || (isAr ? 'جدول بيانات' : L('Spreadsheet'));
      const parsed = parseCsvOrTsv(text, name);
      setSpreadsheetModel(parsed);
      setSelectedCell({ row: 0, col: 0 });
      setCellEditValue('');
      toast.success(
        isAr
          ? `تم قراءة الملف: ${parsed.totalRows} صفوف و ${parsed.totalColumns} أعمدة`
          : L(`File read: ${parsed.totalRows} rows and ${parsed.totalColumns} columns`)
      );
      speakText(
        isAr
          ? `تم قراءة الملف: ${parsed.totalRows} صفوف و ${parsed.totalColumns} أعمدة`
          : L(`File read: ${parsed.totalRows} rows and ${parsed.totalColumns} columns`)
      );
    } catch {
      toast.error(isAr ? 'تعذر قراءة الملف. تأكد أنه ملف CSV أو نصي.' : L('Could not read the file. Make sure it is a CSV or text file.'));
    } finally {
      setIsReadingSheet(false);
      if (sheetUploadRef.current) sheetUploadRef.current.value = '';
    }
  };

  const handleAddRow = () => {
    const width = Math.max(spreadsheetModel.headers.length, 3);
    setSpreadsheetModel((prev) => ({
      ...prev,
      rows: [...prev.rows, Array.from({ length: width }, () => '')],
      totalRows: prev.totalRows + 1,
      totalColumns: Math.max(prev.totalColumns, width),
    }));
    setSelectedCell({ row: spreadsheetModel.rows.length, col: 0 });
    speakText(isAr ? `تمت إضافة صف ${spreadsheetModel.rows.length + 1}` : L(`Row ${spreadsheetModel.rows.length + 1} added`));
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. CHART DESCRIPTION STATE
  // ─────────────────────────────────────────────────────────────────────────────
  // Starts empty: the chart tool describes a chart the user brings, never a sample.
  const [chartModel, setChartModel] = useState<ChartModel>({
    title: '',
    chartType: 'column',
    xAxisTitle: '',
    yAxisTitle: '',
    units: '',
    dataPoints: [],
  });

  const chartAnalysis = useMemo(() => describeChartData(chartModel), [chartModel]);

  // Chart input: a picture of the chart, or its numbers typed in.
  const chartImageRef = useRef<HTMLInputElement>(null);
  const [chartNumbersInput, setChartNumbersInput] = useState('');
  const [isReadingChart, setIsReadingChart] = useState(false);
  const [chartReadNote, setChartReadNote] = useState<string | null>(null);
  const [chartAiText, setChartAiText] = useState<string | null>(null);

  const handleUseChartNumbers = () => {
    const points = chartNumbersInput
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split(/[,;\t،]|:\s|\s-\s/).map((p) => p.trim()).filter(Boolean);
        const value = Number((parts[parts.length - 1] || '').replace(/[^0-9.\-]/g, ''));
        return { label: parts.slice(0, -1).join(' ') || parts[0] || '', value };
      })
      .filter((p) => p.label && Number.isFinite(p.value));

    if (points.length === 0) {
      setChartReadNote(
        isAr
          ? 'مفيش أرقام مفهومة. اكتب كل سطر كده: الاسم، القيمة (مثال: خريف 2024, 74).'
          : L('No readable numbers. Write one line per point, like: Fall 2024, 74.')
      );
      return;
    }

    setChartReadNote(null);
    setChartAiText(null);
    setChartModel((prev) => ({
      ...prev,
      title: prev.title || (isAr ? 'مخطط من أرقامك' : L('Chart from your numbers')),
      dataPoints: points,
    }));
    toast.success(
      isAr ? `تم قراءة ${points.length} نقاط من أرقامك` : L(`Read ${points.length} points from your numbers`)
    );
  };

  const handleChartImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsReadingChart(true);
    setChartReadNote(null);
    setChartAiText(null);
    try {
      const dataUrl = await downscaleImageFile(file, 1400, 0.85);
      const result = await readImageWithPrompt(
        dataUrl,
        [
          'Read the chart in this image.',
          'Reply with JSON only, in this exact shape:',
          '{"title":string,"chartType":"column|bar|line|pie|other","xAxisTitle":string,"yAxisTitle":string,"units":string,"dataPoints":[{"label":string,"value":number}],"description":string}',
          isAr
            ? 'اكتب قيم title و xAxisTitle و yAxisTitle و units و description بالعربي، وخلي units كلمة عربية بسيطة زي "ألف" أو "مليون" أو "جنيه".'
            : 'Write the values of title, xAxisTitle, yAxisTitle, units and description in English.',
          'Rules: include only data points you can actually read from the image.',
          'If you cannot read the chart, reply exactly {"error":"cannot_read"}.',
          'Never invent numbers, labels or titles.',
        ].join(' ')
      );

      if (!result.ok) {
        setChartReadNote(
          result.reason === 'too-large'
            ? (isAr ? 'الصورة كبيرة. جرّب صورة أصغر.' : L('The image is too large. Try a smaller picture.'))
            : (isAr
                ? 'تعذر قراءة الصورة دلوقتي. جرّب تاني، أو اكتب أرقام الرسم بنفسك.'
                : L('Could not read the image right now. Try again, or type the numbers yourself.'))
        );
        return;
      }

      const parsed = parseJsonReply<{
        title?: string;
        chartType?: string;
        xAxisTitle?: string;
        yAxisTitle?: string;
        units?: string;
        dataPoints?: { label?: string; value?: number }[];
        description?: string;
        error?: string;
      }>(result.text || '');

      const points = (parsed?.dataPoints || [])
        .map((p) => ({ label: String(p.label || '').trim(), value: Number(p.value) }))
        .filter((p) => p.label && Number.isFinite(p.value));

      if (parsed?.error || points.length === 0) {
        setChartAiText(parsed?.description || null);
        setChartReadNote(
          isAr
            ? 'الموديل مقالش إنه قرأ الرسم. الأداة مش هتخترع أرقام: جرّب صورة أوضح أو اكتب الأرقام بنفسك.'
            : L('The model did not report reading the chart. The tool will not invent numbers: try a clearer picture, or type the numbers yourself.')
        );
        return;
      }

      const allowedTypes = ['column', 'bar', 'line', 'pie', 'other'];
      setChartModel((prev) => ({
        ...prev,
        title: parsed?.title || (isAr ? 'مخطط من صورتك' : L('Chart from your picture')),
        chartType: (allowedTypes.includes(String(parsed?.chartType)) ? parsed?.chartType : prev.chartType) as typeof prev.chartType,
        xAxisTitle: parsed?.xAxisTitle || '',
        yAxisTitle: parsed?.yAxisTitle || '',
        units: parsed?.units || '',
        dataPoints: points,
      }));
      setChartAiText(parsed?.description || null);
      setChartReadNote(
        isAr
          ? `اتقرأ ${points.length} نقاط من الصورة. راجعها قبل ما تعتمد عليها.`
          : L(`Read ${points.length} points from the picture. Check them before relying on them.`)
      );
    } catch {
      setChartReadNote(isAr ? 'تعذر فتح الصورة.' : L('Could not open the picture.'));
    } finally {
      setIsReadingChart(false);
      if (chartImageRef.current) chartImageRef.current.value = '';
    }
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // 6. SMART FORM FILLING STATE
  // ─────────────────────────────────────────────────────────────────────────────
  const [selectedFormTemplate, setSelectedFormTemplate] = useState<FormSchema>(ACCESSIBLE_FORM_TEMPLATES[0]);
  const [formFieldValues, setFormFieldValues] = useState<Record<string, any>>({
    student_name: profile.name || '',
    student_id: '4201985',
    email: profile.email || 'student@university.edu.eg',
    accommodation_type: 'قارئ شاشة وبرامج ناطقة (Screen Reader)',
    notes: 'أفضل استخدام قارئ الشاشة مع لوحة مفاتيح ميسرة.',
    sensitive_national_id: '',
  });
  const [formValidationErrors, setFormValidationErrors] = useState<Record<string, string>>({});
  const [formIsSubmittedConfirmed, setFormIsSubmittedConfirmed] = useState(false);

  // ─────────────────────────────────────────────────────────────────────────────
  // SPEECH & TTS HANDLERS
  // ─────────────────────────────────────────────────────────────────────────────
  const speakText = useCallback(
    (text: string) => {
      cancelSpeech();
      setIsSpeaking(true);
      speak(text, isAr ? 'ar-SA' : 'en-US', {
        onEnd: () => setIsSpeaking(false),
        onError: () => setIsSpeaking(false),
      });
    },
    [isAr]
  );

  const stopSpeaking = useCallback(() => {
    cancelSpeech();
    setIsSpeaking(false);
  }, []);

  const handleCopy = (text: string, key: string, labelAr: string, labelEn: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    toast.success(localize(profile.language, `Copied ${labelEn}`, `تم نسخ ${labelAr}`));
    speakText(isAr ? `تم نسخ ${labelAr}` : `Copied ${labelEn}`);
    setTimeout(() => setCopiedKey(null), 2500);
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // VOICE DICTATION HANDLERS
  // ─────────────────────────────────────────────────────────────────────────────
  const handleApplyVoiceInput = (rawText: string) => {
    if (!rawText.trim()) return;

    const parsed = parseVoiceInputToCommand(rawText, langKey);

    if (parsed.isClearRequest) {
      const safety = verifyDocumentReplacementSafety(voiceDoc, 0);
      if (safety.requiresConfirmation) {
        setPendingVoiceAction(() => () => {
          setVoiceDoc((prev) => ({
            ...prev,
            blocks: [],
            updatedAt: new Date().toISOString(),
          }));
          toast.info(localize(profile.language, 'Document cleared', 'تم تفريغ المستند'));
          speakText(isAr ? 'تم تفريغ المستند' : L('Document cleared'));
        });
        setShowReplacementWarning(true);
        speakText(isAr ? safety.warningAr : L(safety.warningEn));
        return;
      }
    }

    const newBlock: VoiceDocumentBlock = {
      id: `b_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      type: parsed.blockType,
      text: parsed.text,
      createdAt: new Date().toISOString(),
    };

    setVoiceDoc((prev) => ({
      ...prev,
      blocks: [...prev.blocks, newBlock],
      updatedAt: new Date().toISOString(),
    }));

    setDictationInput('');
    toast.success(localize(profile.language, parsed.spokenFeedbackEn, parsed.spokenFeedbackAr));
    speakText(isAr ? parsed.spokenFeedbackAr : L(parsed.spokenFeedbackEn));
  };

  const toggleSpeechRecognition = () => {
    if (isListening) {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      setIsListening(false);
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      toast.error(
        localize(
          profile.language,
          'Voice recognition not supported in this browser. Please use keyboard input.',
          'التعرف الصوتي غير مدعوم في هذا المتصفح. يرجى استخدام لوحة المفاتيح.'
        )
      );
      speakText(
        isAr
          ? 'المتصفح لا يدعم التسجيل الصوتي المباشر، يمكنك الكتابة في المربع.'
          : L('Voice recognition unavailable, please type in the text box.')
      );
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = isAr ? 'ar-EG' : 'en-US';
      recognition.continuous = false;
      recognition.interimResults = false;

      let started = false;
      // If the microphone never opens, say so. Silence here reads as "working".
      const watchdog = window.setTimeout(() => {
        if (started) return;
        try { recognition.abort(); } catch { /* noop */ }
        recognitionRef.current = null;
        setIsListening(false);
        toast.error(localize(profile.language, 'No microphone available on this device', 'مفيش ميكروفون متاح على الجهاز ده'));
        speakText(isAr ? 'مفيش ميكروفون متاح على الجهاز ده.' : L('No microphone is available on this device.'));
      }, 6000);

      recognition.onstart = () => {
        started = true;
        window.clearTimeout(watchdog);
        setIsListening(true);
        toast.info(localize(profile.language, 'Listening...', 'جارٍ الاستماع لإملائك الصوتي...'));
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        if (transcript) {
          handleApplyVoiceInput(transcript);
        }
      };

      recognition.onerror = (event: any) => {
        window.clearTimeout(watchdog);
        setIsListening(false);
        const code = event?.error || '';
        if (code === 'aborted') return;
        const msgAr = code === 'not-allowed' || code === 'service-not-allowed'
          ? 'الميكروفون محتاج إذن من إعدادات المتصفح.'
          : code === 'audio-capture'
            ? 'مفيش ميكروفون متاح على الجهاز ده.'
            : code === 'no-speech'
              ? 'مسمعتش حاجة، اتكلم بوضوح وجرب تاني.'
              : 'حصل خطأ في الإملاء الصوتي، جرب تاني.';
        const msgEn = code === 'not-allowed' || code === 'service-not-allowed'
          ? 'The microphone needs permission from the browser settings.'
          : code === 'audio-capture'
            ? 'No microphone is available on this device.'
            : code === 'no-speech'
              ? 'I heard nothing. Please speak clearly and try again.'
              : 'Dictation failed, please try again.';
        toast.error(localize(profile.language, msgEn, msgAr));
        speakText(isAr ? msgAr : L(msgEn));
      };

      recognition.onend = () => {
        window.clearTimeout(watchdog);
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      setIsListening(false);
      toast.error(localize(profile.language, 'Microphone error', 'تعذر تشغيل الميكروفون'));
    }
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // PPTX EXPORT HANDLER
  // ─────────────────────────────────────────────────────────────────────────────
  const handleDownloadPptx = async () => {
    setIsExportingPptx(true);
    try {
      const blob = await generatePptxBlob(presentationModel);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${presentationModel.title.replace(/[\s/\\?%*:|"<>]/g, '_')}.pptx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success(
        localize(
          profile.language,
          'Downloaded genuine PowerPoint (.pptx) file',
          'تم تحميل ملف العرض التقديمي (.pptx) المعتمد بنجاح'
        )
      );
      speakText(
        isAr
          ? 'تم إنشاء وتحميل ملف العرض التقديمي باوربوينت بنجاح'
          : L('PowerPoint presentation successfully exported and downloaded')
      );
    } catch (err) {
      toast.error(localize(profile.language, 'Failed to export PPTX', 'فشل تصدير ملف PPTX'));
    } finally {
      setIsExportingPptx(false);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // SPREADSHEET CELL UPDATE WITH CONFIRMATION GUARD
  // ─────────────────────────────────────────────────────────────────────────────
  const handleUpdateCell = (rIdx: number, cIdx: number, val: string | number) => {
    const existingVal = spreadsheetModel.rows[rIdx]?.[cIdx];
    const safety = verifyCellUpdateSafety(existingVal, val, false);

    if (!safety.safeToApplyDirectly && safety.warningAr) {
      setCellOverwriteWarning(isAr ? safety.warningAr : L(safety.warningEn) || '');
      // Keep pending update
      return;
    }

    applyCellUpdate(rIdx, cIdx, val);
  };

  const applyCellUpdate = (rIdx: number, cIdx: number, val: string | number) => {
    const newRows = [...spreadsheetModel.rows.map((row) => [...row])];
    const num = Number(val);
    newRows[rIdx][cIdx] = !isNaN(num) && String(val).trim() !== '' ? num : val;

    const updatedModel = {
      ...spreadsheetModel,
      rows: newRows,
    };
    setSpreadsheetModel(updatedModel);
    setCellOverwriteWarning(null);

    // Re-evaluate current formula if any
    if (formulaInput) {
      setEvaluatedFormulaResult(evaluateSpreadsheetFormula(formulaInput, updatedModel));
    }

    toast.success(localize(profile.language, 'Cell updated', 'تم تحديث الخلية'));
    speakText(isAr ? `تم تحديث الخلية إلى ${val}` : `Cell updated to ${val}`);
  };

  // Tools definition
  const tools: Array<{ id: ProductivityToolId; titleAr: string; titleEn: string; descAr: string; descEn: string; icon: any }> = [
    { id: 'voice_doc', titleAr: 'مستندات صوتية', titleEn: 'Voice Docs', descAr: 'إملاء وتنسيق بالصوت', descEn: 'Voice dictation & formatting', icon: Mic },
    { id: 'writing_assistant', titleAr: 'مساعد الصياغة والبريد', titleEn: 'Writing & Email', descAr: 'صياغة رسائل وبريد', descEn: 'Draft messages & email', icon: Mail },
    { id: 'powerpoint_creator', titleAr: 'صانع عروض PPTX', titleEn: 'PowerPoint PPTX', descAr: 'شرائح عرض من نصك', descEn: 'Slides from your text', icon: Presentation },
    { id: 'excel_assistant', titleAr: 'مساعد إكسل والبيانات', titleEn: 'Excel & Data', descAr: 'جداول بيانات ومعادلات', descEn: 'Spreadsheets & formulas', icon: Table },
    { id: 'chart_describer', titleAr: 'واصف المخططات', titleEn: 'Chart Describer', descAr: 'وصف صوتي للمخططات', descEn: 'Spoken chart descriptions', icon: BarChart3 },
    { id: 'attendance', titleAr: 'متتبع الحضور', titleEn: 'Attendance', descAr: 'تسجيل ومتابعة الحضور', descEn: 'Track attendance', icon: CalendarCheck },
  ];

  return (
    <div
      className={`rf-field-page w-full min-w-0 max-w-full overflow-x-hidden min-h-screen flex flex-col pb-[calc(120px+env(safe-area-inset-bottom,0px))] md:pb-0 ${
        isDarkMode ? 'text-white' : 'tool-light text-white'
      } font-sans selection:bg-[#C9A227]/30`}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* ── HEADER & NAVIGATION ── */}
      <header
        role="banner"
        className="sticky top-0 z-30 flex items-center justify-between gap-2 px-4 sm:px-6 py-2.5 bg-[#08080A]/92 backdrop-blur-md border-b border-[#F5F1EA]/12 shadow-none"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onNavigateBack}
            aria-label={localize(profile.language, 'Back to Work & Create Section', 'الرجوع لقسم العمل والإبداع')}
            className="min-h-[44px] min-w-[44px] p-2.5 rounded-[12px] bg-[#1A1A1F] hover:bg-[#C9A227]/20 text-[#E4C766] border border-[#232327] transition-all flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]"
          >
            <ArrowLeft className={`w-5 h-5 ${isAr ? 'rotate-180' : ''}`} />
          </button>
          {onMenuClick && (
            <button
              type="button"
              onClick={onMenuClick}
              aria-label={localize(profile.language, 'Open Main Menu', 'فتح القائمة الرئيسية')}
              className="hidden min-h-[44px] min-w-[44px] p-2.5 rounded-[12px] bg-[#1A1A1F] hover:bg-[#C9A227]/20 text-[#E4C766] border border-[#232327] transition-all flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}

          <div className="min-w-0">
            <div className="hidden items-center gap-2">
              <span className="text-xs font-bold text-[#E4C766] uppercase tracking-wider">
                {localize(profile.language, 'Section 3: Work & Create', 'القسم 3: العمل والإبداع')}
              </span>
              <span className="text-[#232327]">•</span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#E4C766] bg-[#C9A227] px-2 py-0.5 rounded-full border border-[#C9A227]/40">
                <ShieldCheck className="w-3 h-3" />
                {localize(profile.language, 'WCAG 2.2 AA Verified', 'معتمد لإمكانية الوصول')}
              </span>
            </div>
            <h1 className="noc-display text-[22px] sm:text-[26px] truncate">
              <span>{localize(profile.language, 'Work & Create', 'العمل والإبداع')}</span>
              <span className="hidden">
                {localize(
                  profile.language,
                  'Accessible Productivity Workspace & AI Assistant',
                  'مساحة الإنتاجية ومساعد العمل والإبداع الذكي'
                )}
              </span>
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <ToolSwitcherSlot />
          <HeaderMenu
            ariaLabel={localize(profile.language, 'More actions', 'المزيد')}
            isDarkMode={isDarkMode}
            items={[
              isSpeaking
                ? {
                    key: 'stop',
                    label: localize(profile.language, 'Stop Audio', 'إيقاف الصوت'),
                    ariaLabel: localize(profile.language, 'Stop Voice Reading', 'إيقاف النطق الصوتي'),
                    icon: <VolumeX className="w-4 h-4" />,
                    danger: true,
                    onSelect: stopSpeaking,
                  }
                : {
                    key: 'read',
                    label: localize(profile.language, 'Read Aloud', 'قراءة صوتية'),
                    ariaLabel: localize(profile.language, 'Read Workspace Content Aloud', 'قراءة محتوى مساحة العمل بصوت واضح'),
                    icon: <Volume2 className="w-4 h-4" />,
                    onSelect: () => {
                const currentText =
                  activeTool === 'voice_doc'
                    ? exportDocumentToPlainText(voiceDoc)
                    : activeTool === 'writing_assistant'
                    ? (generatedDraft ? generatedDraft.fullDraftText : (isAr ? 'لا توجد مسودة بعد. املأ النموذج واضغط توليد المسودة.' : L('No draft yet. Fill the form and press generate.')))
                    : activeTool === 'powerpoint_creator'
                    ? `الشريحة ${currentSlideIndex + 1}: ${presentationModel.slides[currentSlideIndex]?.title}. ${presentationModel.slides[currentSlideIndex]?.bulletPoints.join('. ')}`
                    : activeTool === 'excel_assistant'
                    ? generateSpreadsheetSummary(spreadsheetModel).summaryTextAr
                    : activeTool === 'chart_describer'
                    ? chartAnalysis.fullAccessibleDescriptionAr
                    : activeTool === 'attendance'
                    ? 'متتبع الحضور والغياب: أضف موادك وسجل حضورك وغيابك لتعرف نسبتك والغيابات المتبقية قبل الحرمان.'
                    : selectedFormTemplate.descriptionAr;
                speakText(currentText);
                    },
                  },
            ]}
          />
        </div>
      </header>

      {/* ── SUB-NAV: 6 ACCESSIBLE PRODUCTIVITY TABS ── */}
      <nav
        role="tablist"
        aria-label={localize(profile.language, 'Productivity Workspace Tools', 'أدوات مساحة الإنتاجية')}
        className="px-3 sm:px-6 py-2"
      >
        {/* Tool cards: uniform size, numbered, with a short description (same organization as the home hub) */}
        <div role="presentation" className="noc-rows flex flex-col py-1">
          {tools.map((t, idx) => {
            const Icon = t.icon;
            const isActive = activeTool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`tool-tab-${t.id}`}
                aria-controls="tool-panel"
                aria-selected={isActive}
                onClick={() => {
                  setActiveTool(t.id);
                  speakText(isAr ? t.titleAr : L(t.titleEn));
                }}
                /* The home page's card, the same class and the same resolved
                   value. No fill in any state: the open tool is weight and ink. */
                className="noc-row min-h-[68px]"
              >
                <span className={`shrink-0 [&>svg]:w-5 [&>svg]:h-5 ${isActive ? 'text-[#E3C08A]' : 'text-[#6E6E75]'}`}>
                  <Icon aria-hidden="true" />
                </span>
                <span className="flex flex-col items-start text-start min-w-0">
                  <span className={`noc-row-title ${isActive ? 'text-[#E3C08A]' : ''}`}>{localize(profile.language, t.titleEn, t.titleAr)}</span>
                  <span className="noc-row-sub">{localize(profile.language, t.descEn, t.descAr)}</span>
                </span>
                {isAr
                  ? <ChevronLeft className="w-4 h-4 ms-auto text-[#3A3A40] shrink-0" aria-hidden="true" />
                  : <ChevronRight className="w-4 h-4 ms-auto text-[#3A3A40] shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </nav>

      {/* ── MAIN CONTENT AREA ── */}
      <div
        
        role="tabpanel"
        aria-labelledby={`tool-tab-${activeTool}`}
        tabIndex={-1}
        className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-4 lg:p-5 pb-24 space-y-4"
      >
        {/* ═════════════════════════════════════════════════════════════════════
            1. VOICE DOCUMENT CREATION TAB
           ═════════════════════════════════════════════════════════════════════ */}
        {activeTool === 'voice_doc' && (
          <section
            aria-label={localize(profile.language, 'Voice Document Creation', 'إنشاء المستندات الصوتية')}
            className="space-y-4"
          >
            {/* Action Bar & Dictation Controls */}
            <div className="bg-[#1A1A1F] border border-[#232327] rounded-[16px] p-5 shadow-lg space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-[#F4F1EA] flex items-center gap-2">
                    <Mic className="w-5 h-5 text-[#C9A227]" />
                    <span>{voiceDoc.title}</span>
                  </h2>
                  <p className="text-xs text-[#A7A7AD] mt-1">
                    {localize(
                      profile.language,
                      'Dictate or type headings, paragraphs, bullet points, and numbers with real-time spoken feedback.',
                      'أملِ أو اكتب العناوين والفقرات والقوائم وعلامات الترقيم بالصوت مع تأكيد صوتي وحماية من الاستبدال.'
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleSpeechRecognition}
                    className={`flex-1 min-w-[160px] min-h-[48px] px-4 py-2 rounded-[12px] font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227] ${
                      isListening
                        ? 'bg-[#C43D4D] text-white animate-pulse shadow-lg'
                        : 'bg-[#C9A227] hover:bg-[#B08F1F] text-white shadow-md'
                    }`}
                  >
                    {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    <span>
                      {isListening
                        ? localize(profile.language, 'Listening... Stop Mic', 'جارٍ الاستماع... إيقاف')
                        : localize(profile.language, 'Start Dictation', 'تشغيل الإملاء الصوتي')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      downloadNativeDocx({
                        title: voiceDoc.title,
                        summary: isAr
                          ? 'مستند مصاغ عبر مساحة الإنتاجية الصوتية في رفيقي'
                          : L('Drafted via Rafiqi Voice Productivity Workspace'),
                        fullText: exportDocumentToPlainText(voiceDoc),
                        lang: isAr ? 'ar' : 'en',
                      });
                      toast.success(localize(profile.language, 'Exported Word (.docx)', 'تم تصدير مستند Word (.docx)'));
                      speakText(isAr ? 'تم تصدير ملف الوورد بنجاح' : L('Exported Word document successfully'));
                    }}
                    className={`flex-1 min-w-[160px] min-h-[48px] px-4.5 py-2 rounded-[12px] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer border transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227] ${
                      isDarkMode
                        ? 'bg-[#1A1A1F] hover:bg-[#C9A227]/20 text-[#E4C766] border-[#232327]'
                        : 'bg-white hover:bg-[#F4F1EA] text-[#C9A227] border-[#232327] shadow-sm'
                    }`}
                  >
                    <Download className="w-4 h-4" />
                    <span>{localize(profile.language, 'Download .DOCX', 'تحميل Word')}</span>
                  </button>
                </div>
              </div>

              {/* Typed / Voice Command Quick Box */}
              <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#232327]">
                <input
                  type="text"
                  value={dictationInput}
                  onChange={(e) => setDictationInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyVoiceInput(dictationInput);
                    }
                  }}
                  placeholder={
                    isAr
                      ? 'اكتب أو أملِ جملتك (مثال: "عنوان رئيسي ملخص الاجتماع" أو "نقطة جديدة مناقشة الميزانية")'
                      : L('Type or dictate (e.g. "Heading 1 Project Roadmap" or "New bullet Review budget")')
                  }
                  className="flex-1 min-h-[48px] px-4 py-2.5 bg-[#0C0C0F] border border-[#232327] rounded-[12px] text-sm text-[#F4F1EA] placeholder-[#6E6E75] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]"
                />
                <button
                  type="button"
                  onClick={() => handleApplyVoiceInput(dictationInput)}
                  className="flex-1 min-w-[160px] min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]"
                >
                  <Plus className="w-4 h-4" />
                  <span>{localize(profile.language, 'Add Block', 'إضافة للمستند')}</span>
                </button>
              </div>
            </div>

            {/* Document Blocks Transcript */}
            <div className="bg-[#1A1A1F] border border-[#232327] rounded-[16px] p-6 shadow-lg space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#232327]">
                <span className="text-sm font-bold text-[#A7A7AD] uppercase">
                  {localize(
                    profile.language,
                    `${L('Document Content')} (${voiceDoc.blocks.length} ${L('blocks')})`,
                    `محتوى المستند (${voiceDoc.blocks.length} فقرات وعناصر)`
                  )}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        exportDocumentToMarkdown(voiceDoc),
                        'doc_md',
                        'المستند كـ Markdown',
                        'Document as Markdown'
                      )
                    }
                    className="flex-1 min-w-[160px] min-h-[48px] px-4 py-2 rounded-[12px] bg-[#1A1A1F] hover:bg-[#C9A227]/20 text-[#E4C766] text-sm font-semibold border border-[#232327] flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
                  >
                    {copiedKey === 'doc_md' ? <Check className="w-3.5 h-3.5 text-[#E4C766]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{localize(profile.language, 'Copy Markdown', 'نسخ Markdown')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const safety = verifyDocumentReplacementSafety(voiceDoc, 0);
                      if (safety.requiresConfirmation) {
                        setPendingVoiceAction(() => () => {
                          setVoiceDoc((prev) => ({ ...prev, blocks: [] }));
                          toast.info(localize(profile.language, 'Document cleared', 'تم تفريغ المستند'));
                        });
                        setShowReplacementWarning(true);
                      } else {
                        setVoiceDoc((prev) => ({ ...prev, blocks: [] }));
                      }
                    }}
                    className="flex-1 min-w-[160px] min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C43D4D] hover:bg-[#C43D4D] text-[#E58F99] text-sm font-semibold border border-[#C43D4D] flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:border-[#C43D4D]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{localize(profile.language, 'Clear All', 'مسح الكل')}</span>
                  </button>
                </div>
              </div>

              {voiceDoc.blocks.length === 0 ? (
                <div className="text-center py-6 text-[#A7A7AD] space-y-2">
                  <FileText className="w-10 h-10 mx-auto text-[#232327]" />
                  <p className="font-semibold text-sm">
                    {localize(profile.language, 'Document is empty. Dictate or type above.', 'المستند فارغ حالياً. أملِ أو اكتب أعلاه لبدء العمل.')}
                  </p>
                </div>
              ) : (
                <div className="space-y-3" role="feed" aria-label={localize(profile.language, 'Document blocks', 'فقرات المستند')}>
                  {voiceDoc.blocks.map((block, idx) => (
                    <article
                      key={block.id}
                      className="p-4 rounded-[12px] bg-[#0C0C0F] border border-[#232327] flex items-start justify-between gap-4 group hover:border-[#C9A227]/50 transition-all"
                    >
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold uppercase px-2 py-0.5 rounded-[10px] bg-[#1A1A1F] text-[#E4C766] border border-[#232327]">
                            {localize(profile.language, BLOCK_TYPE_LABELS[block.type]?.en ?? '', BLOCK_TYPE_LABELS[block.type]?.ar ?? '')}
                          </span>
                          <span className="text-xs text-[#6E6E75]">#{idx + 1}</span>
                        </div>
                        {block.type === 'heading1' && (
                          <h3 className="text-xl font-black text-[#F4F1EA] tracking-tight">{block.text}</h3>
                        )}
                        {block.type === 'heading2' && (
                          <h4 className="text-lg font-bold text-[#E4C766]">{block.text}</h4>
                        )}
                        {block.type === 'bullet' && (
                          <p className="text-sm text-[#F4F1EA] flex items-start gap-2">
                            <span className="text-[#C9A227] font-bold">•</span>
                            <span>{block.text}</span>
                          </p>
                        )}
                        {block.type === 'numbered' && (
                          <p className="text-sm text-[#F4F1EA] flex items-start gap-2">
                            <span className="text-[#C9A227] font-bold">{idx + 1}.</span>
                            <span>{block.text}</span>
                          </p>
                        )}
                        {block.type === 'paragraph' && (
                          <p className="text-sm text-[#D6D3CB] leading-relaxed">{block.text}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                        <ListenButton
                          isAr={isAr}
                          iconOnly
                          label=""
                          onSpeak={() => speakText(block.text)}
                          ariaLabel={localize(profile.language, `Read block ${idx + 1}`, `استمع للفقرة ${idx + 1}`)}
                          className="min-w-[44px] p-2 rounded-[12px] bg-[#1A1A1F] text-[#E4C766] hover:bg-[#C9A227]/20 transition-all cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setVoiceDoc((prev) => ({
                              ...prev,
                              blocks: prev.blocks.filter((b) => b.id !== block.id),
                            }));
                            speakText(isAr ? 'تم حذف العنصر' : L('Block removed'));
                          }}
                          aria-label={localize(profile.language, `Delete block ${idx + 1}`, `حذف الفقرة ${idx + 1}`)}
                          className="min-h-[44px] min-w-[44px] p-2 rounded-[12px] bg-[#1A1A1F] text-[#E58F99] hover:bg-[#C43D4D] transition-all cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* ═════════════════════════════════════════════════════════════════════
            2. WRITING & EMAIL ASSISTANT TAB
           ═════════════════════════════════════════════════════════════════════ */}
        {activeTool === 'writing_assistant' && (
          <section
            aria-label={localize(profile.language, 'Writing and Email Assistant', 'مساعد الصياغة والبريد الإلكتروني')}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6"
          >
            {/* Form Inputs (Left / Top) */}
            <div className="lg:col-span-5 bg-[#1A1A1F] border border-[#232327] rounded-[16px] p-6 shadow-lg space-y-4">
              <h2 className="text-base font-bold text-[#F4F1EA] flex items-center gap-2">
                <Mail className="w-5 h-5 text-[#C9A227]" />
                <span>{localize(profile.language, 'Draft Parameters & Controls', 'إعدادات الصياغة وضبط النبرة')}</span>
              </h2>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-[#A7A7AD] mb-1">
                    {localize(profile.language, 'Recipient Name / Title', 'اسم أو صفة المستلم')}
                  </label>
                  <input
                    type="text"
                    value={emailInput.recipient}
                    onChange={(e) => setEmailInput({ ...emailInput, recipient: e.target.value })}
                    placeholder={localize(profile.language, 'e.g. Prof. Ahmed / HR manager', 'مثال: أ.د. أحمد / مدير الموارد البشرية')}
                    aria-label={localize(profile.language, 'Recipient Name / Title', 'اسم أو صفة المستلم')}
                    className="w-full min-h-[48px] px-3.5 py-2 rounded-[12px] bg-[#0C0C0F] border border-[#232327] text-[#F4F1EA]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#A7A7AD] mb-1">
                    {localize(profile.language, 'Core Purpose / Subject', 'الغرض الرئيسي من الرسالة')}
                  </label>
                  <input
                    type="text"
                    value={emailInput.purpose}
                    onChange={(e) => setEmailInput({ ...emailInput, purpose: e.target.value })}
                    placeholder={localize(profile.language, 'e.g. Ask for an extension on the assignment', 'مثال: طلب تمديد موعد تسليم الواجب')}
                    aria-label={localize(profile.language, 'Core Purpose / Subject', 'الغرض الرئيسي من الرسالة')}
                    className="w-full min-h-[48px] px-3.5 py-2 rounded-[12px] bg-[#0C0C0F] border border-[#232327] text-[#F4F1EA]"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block font-bold text-[#A7A7AD] mb-1">
                      {localize(profile.language, 'Dialect / Lang', 'اللغة / اللهجة')}
                    </label>
                    <select
                      value={emailInput.dialect}
                      onChange={(e) => setEmailInput({ ...emailInput, dialect: e.target.value as WritingDialect })}
                      className="w-full min-h-[48px] px-2 py-2 rounded-[12px] bg-[#0C0C0F] border border-[#232327] text-[#F4F1EA]"
                    >
                      <option value="msa">{isAr ? 'فصحى معتمدة' : 'Formal MSA'}</option>
                      <option value="egyptian">{isAr ? 'عامية مصرية' : L('Egyptian Ammiya')}</option>
                      <option value="english">English</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-[#A7A7AD] mb-1">
                      {localize(profile.language, 'Tone', 'النبرة والأسلوب')}
                    </label>
                    <select
                      value={emailInput.tone}
                      onChange={(e) => setEmailInput({ ...emailInput, tone: e.target.value as WritingTone })}
                      className="w-full min-h-[48px] px-2 py-2 rounded-[12px] bg-[#0C0C0F] border border-[#232327] text-[#F4F1EA]"
                    >
                      <option value="formal">{isAr ? 'رسمي' : 'Formal'}</option>
                      <option value="academic">{isAr ? 'أكاديمي' : L('Academic')}</option>
                      <option value="friendly">{isAr ? 'ودي' : L('Friendly')}</option>
                      <option value="concise">{isAr ? 'موجز' : L('Concise')}</option>
                      <option value="empathetic">{isAr ? 'متعاطف' : 'Empathetic'}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-[#A7A7AD] mb-1">
                      {localize(profile.language, 'Length', 'الحجم')}
                    </label>
                    <select
                      value={emailInput.length}
                      onChange={(e) => setEmailInput({ ...emailInput, length: e.target.value as WritingLength })}
                      className="w-full min-h-[48px] px-2 py-2 rounded-[12px] bg-[#0C0C0F] border border-[#232327] text-[#F4F1EA]"
                    >
                      <option value="short">{isAr ? 'قصير' : L('Short')}</option>
                      <option value="medium">{isAr ? 'متوسط' : L('Medium')}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-[#A7A7AD] mb-1">
                    {localize(profile.language, 'Key Talking Points (1 per line)', 'النقاط الرئيسية (نقطة لكل سطر)')}
                  </label>
                  <textarea
                    rows={4}
                    aria-label={localize(profile.language, 'Key Talking Points (1 per line)', 'النقاط الرئيسية (نقطة لكل سطر)')}
                    value={emailInput.keyPoints.join('\n')}
                    onChange={(e) =>
                      setEmailInput({
                        ...emailInput,
                        keyPoints: e.target.value.split('\n').filter(Boolean),
                      })
                    }
                    className="w-full p-3 rounded-[12px] bg-[#0C0C0F] border border-[#232327] text-[#F4F1EA] leading-relaxed"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#A7A7AD] mb-1">
                    {localize(profile.language, 'Deadline or Desired Action', 'الموعد النهائي أو الإجراء المطلوب')}
                  </label>
                  <input
                    type="text"
                    value={emailInput.deadlineOrNextStep || ''}
                    onChange={(e) => setEmailInput({ ...emailInput, deadlineOrNextStep: e.target.value })}
                    placeholder={localize(profile.language, 'e.g. Next Thursday at 4 PM', 'مثال: الخميس القادم الساعة 4 عصراً')}
                    aria-label={localize(profile.language, 'Deadline or Desired Action', 'الموعد النهائي أو الإجراء المطلوب')}
                    className="w-full min-h-[48px] px-3.5 py-2 rounded-[12px] bg-[#0C0C0F] border border-[#232327] text-[#F4F1EA]"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const draft = generateEmailDraft(emailInput);
                    setGeneratedDraft(draft);
                    toast.success(localize(profile.language, 'Generated new draft', 'تم إنشاء المسودة الجديدة'));
                    speakText(isAr ? 'تم إنشاء المسودة الجديدة بنجاح' : L('New draft generated successfully'));
                  }}
                  className="w-full min-h-[48px] py-2 text-sm rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white font-bold flex items-center justify-center gap-2 cursor-pointer shadow-md focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{localize(profile.language, 'Generate / Refresh Draft', 'توليد المسودة الميسرة')}</span>
                </button>
              </div>
            </div>

            {/* Generated Review Area (Right / Bottom) */}
            <div className="lg:col-span-7 bg-[#1A1A1F] border border-[#232327] rounded-[16px] p-6 shadow-lg flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[#232327]">
                  <div>
                    <h3 className="text-base font-bold text-[#F4F1EA]">
                      {localize(profile.language, 'Generated Draft Review', 'مراجعة المسودة الكاملة')}
                    </h3>
                    {generatedDraft && (
                      <span className="text-xs text-[#A7A7AD]">
                        {generatedDraft.wordCount} {localize(profile.language, 'words', 'كلمة')}
                      </span>
                    )}
                  </div>

                  {generatedDraft && (
                  <div className="flex items-center gap-2">
                    <ListenButton isAr={isAr} onSpeak={() => speakText(generatedDraft.fullDraftText)} className="flex-1 min-w-[160px] min-h-[48px] px-4 py-2 rounded-[12px] bg-[#1A1A1F] text-[#E4C766] hover:bg-[#C9A227]/20 text-sm font-bold border border-[#232327] flex items-center justify-center gap-2 cursor-pointer" iconClassName="w-3.5 h-3.5" label={localize(profile.language, 'Listen', 'استماع')} />
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          generatedDraft.fullDraftText,
                          'email_draft',
                          'مسودة البريد',
                          'Email Draft'
                        )
                      }
                      className="flex-1 min-w-[160px] min-h-[48px] px-4.5 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                    >
                      {copiedKey === 'email_draft' ? (
                        <Check className="w-3.5 h-3.5 text-[#E4C766]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{localize(profile.language, 'Copy Draft', 'نسخ المسودة')}</span>
                    </button>
                  </div>
                  )}
                </div>

                {/* Draft Content Card (empty until the user generates one) */}
                {generatedDraft ? (
                  <div className="p-4 rounded-[12px] bg-[#0C0C0F] border border-[#232327] space-y-3 font-mono text-sm text-[#F4F1EA] leading-relaxed whitespace-pre-wrap select-all">
                    {generatedDraft.fullDraftText}
                  </div>
                ) : (
                  <div className="p-8 rounded-[12px] bg-[#0C0C0F] border border-dashed border-[#232327] text-center space-y-2">
                    <Mail className="w-8 h-8 mx-auto text-[#E4C766]" aria-hidden="true" />
                    <p className="text-sm font-bold text-[#F4F1EA]">
                      {localize(profile.language, 'No draft yet', 'لا توجد مسودة بعد')}
                    </p>
                    <p className="text-xs text-[#A7A7AD] leading-relaxed">
                      {localize(profile.language, 'Fill the form and press "Generate draft" and the text appears here.', 'املأ النموذج واضغط "توليد المسودة" والنص يظهر هنا.')}
                    </p>
                  </div>
                )}
              </div>

              {/* Strict Security Disclaimer */}
              <div
                role="note"
                aria-label={localize(profile.language, 'Privacy notice', 'إشعار الخصوصية والأمان')}
                className="p-3.5 rounded-[12px] bg-[#1A1A1F] border border-[#232327] text-xs text-[#A7A7AD] flex items-start gap-2.5"
              >
                <ShieldCheck className="w-4 h-4 text-[#E4C766] shrink-0 mt-0.5" />
                <p className="leading-relaxed">{generatedDraft ? generatedDraft.disclaimer : (isAr ? EMAIL_SECURITY_DISCLAIMER_AR : EMAIL_SECURITY_DISCLAIMER_EN)}</p>
              </div>
            </div>
          </section>
        )}

        {/* ═════════════════════════════════════════════════════════════════════
            3. POWERPOINT CREATOR TAB
           ═════════════════════════════════════════════════════════════════════ */}
        {activeTool === 'powerpoint_creator' && (
          <section
            aria-label={localize(profile.language, 'PowerPoint Presentation Creator', 'صانع العروض التقديمية')}
            className="space-y-4"
          >
            {/* Topic Input & Generation Bar */}
            <div className="bg-[#1A1A1F] border border-[#232327] rounded-[16px] p-6 shadow-lg space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-[#F4F1EA] flex items-center gap-2">
                    <Presentation className="w-5 h-5 text-[#C9A227]" />
                    <span>{localize(profile.language, 'Presentation Architect', 'مهندس العروض التقديمية الميسرة')}</span>
                  </h2>
                  <p className="text-xs text-[#A7A7AD] mt-1">
                    {localize(
                      profile.language,
                      'Structured slides with titles, bullet points, speaker notes, and tested .pptx binary export.',
                      'شرائح منظمة تحتوي على عناوين ونقاط وملاحظات المتحدث وتصدير معتمد لملفات PowerPoint (.pptx).'
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isExportingPptx || presentationModel.slides.length === 0}
                    onClick={handleDownloadPptx}
                    className="flex-1 min-w-[160px] min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-md focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {isExportingPptx
                        ? localize(profile.language, 'Building .PPTX...', 'جارٍ تجهيز PPTX...')
                        : localize(profile.language, 'Download .PPTX', 'تحميل ملف .PPTX')}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={presentationModel.slides.length === 0}
                    onClick={() => {
                      const html = exportPresentationToHtmlDeck(presentationModel);
                      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${presentationModel.title.replace(/[\s/\\?%*:|"<>]/g, '_')}_accessible_deck.html`;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      URL.revokeObjectURL(url);
                      toast.success(localize(profile.language, 'Exported HTML Deck', 'تم تحميل العرض كصفحة ويب ميسرة'));
                    }}
                    className="flex-1 min-w-[160px] min-h-[48px] px-4.5 py-2 rounded-[12px] bg-[#1A1A1F] hover:bg-[#C9A227]/20 disabled:opacity-50 text-[#E4C766] border border-[#232327] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]"
                  >
                    <FileDown className="w-4 h-4" />
                    <span>{localize(profile.language, 'HTML Deck', 'صفحة HTML ميسرة')}</span>
                  </button>
                </div>
              </div>

              {/* Topic Formulation */}
              <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-[#232327]">
                <input
                  type="text"
                  value={presentationTopic}
                  onChange={(e) => setPresentationTopic(e.target.value)}
                  placeholder={localize(profile.language, 'Presentation Topic...', 'عنوان أو موضوع العرض التقديمي...')}
                  className="flex-1 min-h-[48px] px-4 py-2 bg-[#0C0C0F] border border-[#232327] rounded-[12px] text-sm text-[#F4F1EA]"
                />
                <select
                  value={slideCount}
                  onChange={(e) => setSlideCount(Number(e.target.value))}
                  className="min-h-[48px] px-4 py-2 bg-[#0C0C0F] border border-[#232327] rounded-[12px] text-sm text-[#F4F1EA]"
                >
                  <option value={3}>{isAr ? '3 شرائح' : L('3 Slides')}</option>
                  <option value={4}>{isAr ? '4 شرائح' : L('4 Slides')}</option>
                  <option value={5}>{isAr ? '5 شرائح' : L('5 Slides')}</option>
                  <option value={6}>{isAr ? '6 شرائح' : L('6 Slides')}</option>
                </select>
                <button
                  type="button"
                  disabled={deckStatus === 'working'}
                  onClick={handleBuildDeck}
                  className="flex-1 min-w-[160px] min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{deckStatus === 'working' ? localize(profile.language, 'Building...', 'جاري التوليد...') : localize(profile.language, 'Build Presentation', 'توليد العرض')}</span>
                </button>
              </div>
              <textarea
                value={presentationNotes}
                onChange={(e) => setPresentationNotes(e.target.value)}
                rows={3}
                aria-label={localize(profile.language, 'Optional notes to base the slides on', 'ملاحظات اختيارية تبني عليها الشرايح')}
                placeholder={localize(profile.language, 'Optional: paste your notes here and the slides will use only them.', 'اختياري: الصق ملاحظاتك هنا والشرايح هتعتمد عليها بس.')}
                className="w-full px-4 py-2 bg-[#0C0C0F] border border-[#232327] rounded-[12px] text-sm text-[#F4F1EA]"
              />
              <p className="text-xs text-[#A7A7AD]">
                {localize(profile.language, 'The topic and notes are sent to an AI service to write the slides. They are not saved by Rafiqi. AI slides can contain mistakes. Check and edit them before you present.', 'الموضوع والملاحظات بيتبعتوا لخدمة ذكاء اصطناعي عشان تكتب الشرايح. رفيقي مابيحفظهاش. شرايح الذكاء الاصطناعي ممكن فيها أخطاء. راجعها وعدّلها قبل ما تعرضها.')}
              </p>
              {deckError && <p role="alert" className="text-xs text-[#E58F99]">{deckError}</p>}
              {presentationModel.slides.length === 0 && !deckError && (
                <p className="text-xs text-[#A7A7AD]">{localize(profile.language, 'No slides yet. Type a topic and press Build Presentation.', 'لسه مفيش شرايح. اكتب الموضوع ودوس توليد العرض.')}</p>
              )}
            </div>

            {/* Screen Reader Sequential Slide Navigator */}
            <div className="bg-[#1A1A1F] border border-[#232327] rounded-[16px] p-6 shadow-lg space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#232327]">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold text-[#E4C766]">
                    {localize(
                      profile.language,
                      `Slide ${currentSlideIndex + 1} of ${presentationModel.slides.length}`,
                      `الشريحة ${currentSlideIndex + 1} من إجمالي ${presentationModel.slides.length}`
                    )}
                  </span>
                  <span className="text-xs text-[#A7A7AD]">
                    {localize(
                      profile.language,
                      presentationModel.slides[currentSlideIndex]?.layout === 'title'
                        ? 'Title slide'
                        : presentationModel.slides[currentSlideIndex]?.layout === 'summary'
                          ? 'Summary slide'
                          : 'Content slide',
                      presentationModel.slides[currentSlideIndex]?.layout === 'title'
                        ? 'شريحة عنوان'
                        : presentationModel.slides[currentSlideIndex]?.layout === 'summary'
                          ? 'شريحة ملخص'
                          : 'شريحة محتوى'
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentSlideIndex === 0}
                    onClick={() => {
                      const newIdx = Math.max(0, currentSlideIndex - 1);
                      setCurrentSlideIndex(newIdx);
                      speakText(
                        `الشريحة ${newIdx + 1}: ${presentationModel.slides[newIdx]?.title}`
                      );
                    }}
                    aria-label={localize(profile.language, 'Previous Slide', 'الشريحة السابقة')}
                    className="min-h-[44px] min-w-[44px] p-2.5 rounded-[12px] bg-[#1A1A1F] hover:bg-[#C9A227]/20 disabled:opacity-40 text-[#E4C766] border border-[#232327] flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className={`w-5 h-5 ${isAr ? 'rotate-180' : ''}`} />
                  </button>

                  <button
                    type="button"
                    disabled={currentSlideIndex >= presentationModel.slides.length - 1}
                    onClick={() => {
                      const newIdx = Math.min(presentationModel.slides.length - 1, currentSlideIndex + 1);
                      setCurrentSlideIndex(newIdx);
                      speakText(
                        `الشريحة ${newIdx + 1}: ${presentationModel.slides[newIdx]?.title}`
                      );
                    }}
                    aria-label={localize(profile.language, 'Next Slide', 'الشريحة التالية')}
                    className="min-h-[44px] min-w-[44px] p-2.5 rounded-[12px] bg-[#1A1A1F] hover:bg-[#C9A227]/20 disabled:opacity-40 text-[#E4C766] border border-[#232327] flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className={`w-5 h-5 ${isAr ? 'rotate-180' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Active Slide Presentation Canvas */}
              {presentationModel.slides[currentSlideIndex] && (
                <div
                  role="region"
                  aria-label={localize(
                    profile.language,
                    `Slide Content: ${presentationModel.slides[currentSlideIndex].title}`,
                    `محتوى الشريحة: ${presentationModel.slides[currentSlideIndex].title}`
                  )}
                  className="p-6 rounded-[16px] bg-[#0C0C0F] border-2 border-[#C9A227]/60 space-y-4 shadow-xl"
                >
                  <button
                    type="button"
                    onClick={() => setEditingSlide((v) => !v)}
                    className="px-3.5 py-2 rounded-[12px] bg-[#1A1A1F] border border-[#232327] text-[#E4C766] text-xs font-bold cursor-pointer"
                  >
                    {editingSlide ? localize(profile.language, 'Done editing', 'تم التعديل') : localize(profile.language, 'Edit this slide', 'عدّل الشريحة دي')}
                  </button>
                  {editingSlide ? (
                    <div className="space-y-3">
                      <label className="block text-xs font-bold text-[#A7A7AD]">
                        {localize(profile.language, 'Slide title', 'عنوان الشريحة')}
                        <input
                          aria-label={localize(profile.language, 'Slide title', 'عنوان الشريحة')}
                          value={presentationModel.slides[currentSlideIndex].title}
                          onChange={(e) => updateSlide(currentSlideIndex, { title: e.target.value })}
                          className="mt-1 w-full px-3 py-2 bg-[#1A1A1F] border border-[#232327] rounded-[12px] text-sm text-[#F4F1EA]"
                        />
                      </label>
                      <label className="block text-xs font-bold text-[#A7A7AD]">
                        {localize(profile.language, 'Bullet points (one per line)', 'النقاط (نقطة في كل سطر)')}
                        <textarea
                          aria-label={localize(profile.language, 'Bullet points', 'النقاط')}
                          rows={5}
                          value={presentationModel.slides[currentSlideIndex].bulletPoints.join('\n')}
                          onChange={(e) => updateSlide(currentSlideIndex, { bulletPoints: e.target.value.split('\n') })}
                          className="mt-1 w-full px-3 py-2 bg-[#1A1A1F] border border-[#232327] rounded-[12px] text-sm text-[#F4F1EA]"
                        />
                      </label>
                      <label className="block text-xs font-bold text-[#A7A7AD]">
                        {localize(profile.language, 'Speaker notes', 'ملاحظات المتحدث')}
                        <textarea
                          aria-label={localize(profile.language, 'Speaker notes', 'ملاحظات المتحدث')}
                          rows={4}
                          value={presentationModel.slides[currentSlideIndex].speakerNotes}
                          onChange={(e) => updateSlide(currentSlideIndex, { speakerNotes: e.target.value })}
                          className="mt-1 w-full px-3 py-2 bg-[#1A1A1F] border border-[#232327] rounded-[12px] text-sm text-[#F4F1EA]"
                        />
                      </label>
                    </div>
                  ) : (
                    <>
                  <h3 className="text-xl sm:text-2xl font-black text-[#F4F1EA] pb-2 border-b border-[#232327]">
                    {presentationModel.slides[currentSlideIndex].title}
                  </h3>

                  <ul className="space-y-2 py-2">
                    {presentationModel.slides[currentSlideIndex].bulletPoints.map((pt, pIdx) => (
                      <li key={pIdx} className="text-sm sm:text-base text-[#D6D3CB] flex items-start gap-2.5 leading-relaxed">
                        <span className="text-[#C9A227] font-bold text-lg leading-none mt-1">•</span>
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>

                  {/* Speaker Notes Box */}
                  <div
                    role="note"
                    aria-label={localize(profile.language, 'Speaker Notes', 'ملاحظات المتحدث')}
                    className="p-4 rounded-[12px] bg-[#1A1A1F] border-s-4 border-[#E4C766] text-xs text-[#D6D3CB] space-y-1"
                  >
                    <strong className="block text-[#F4F1EA]">
                      {localize(profile.language, 'Speaker Notes & Screen Reader Guide:', 'ملاحظات المتحدث ودليل قارئ الشاشة:')}
                    </strong>
                    <p className="leading-relaxed">{presentationModel.slides[currentSlideIndex].speakerNotes}</p>
                  </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </section>
        )}

        {/* ═════════════════════════════════════════════════════════════════════
            4. EXCEL ASSISTANT & SPREADSHEET ENGINE TAB
           ═════════════════════════════════════════════════════════════════════ */}
        {activeTool === 'excel_assistant' && (
          <section
            aria-label={localize(profile.language, 'Excel and Spreadsheet Assistant', 'مساعد الجداول وصيغ إكسل')}
            className="space-y-4"
          >
            {/* Summary Cards */}
            <div className="bg-[#1A1A1F] border border-[#232327] rounded-[16px] p-6 shadow-lg space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-[#F4F1EA] flex items-center gap-2">
                    <Table className="w-5 h-5 text-[#C9A227]" />
                    <span>{spreadsheetModel.name}</span>
                  </h2>
                  <p className="text-xs text-[#A7A7AD] mt-1">
                    {localize(
                      profile.language,
                      `Dimensions: ${spreadsheetModel.totalColumns} Columns × ${spreadsheetModel.totalRows} Rows (${spreadsheetModel.totalRows * spreadsheetModel.totalColumns} Cells)`,
                      `الأبعاد: ${spreadsheetModel.totalColumns} أعمدة × ${spreadsheetModel.totalRows} صفوف (${spreadsheetModel.totalRows * spreadsheetModel.totalColumns} خلية)`
                    )}
                  </p>
                  <p className="text-xs text-[#A7A7AD] mt-2 leading-relaxed max-w-md">
                    {localize(
                      profile.language,
                      'Read a table or explain one: upload a CSV file, or add rows and type. Then pick a cell to edit it, or ask a formula like =AVERAGE(B1:B4) and listen to the answer.',
                      'اقرأ جدول أو اشرحه: ارفع ملف CSV، أو أضف صفوف واكتب فيها. بعدين اختار خلية لتعديلها، أو اسأل صيغة زي =AVERAGE(B1:B4) واسمع النتيجة.'
                    )}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    ref={sheetUploadRef}
                    type="file"
                    accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
                    onChange={handleSheetUpload}
                    className="hidden"
                    data-testid="sheet-upload"
                    aria-label={localize(profile.language, 'Upload a CSV file', 'رفع ملف CSV')}
                  />
                  <button
                    type="button"
                    onClick={() => sheetUploadRef.current?.click()}
                    disabled={isReadingSheet}
                    className="flex-1 min-w-[160px] min-h-[48px] px-4.5 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-md focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227] disabled:opacity-60"
                  >
                    <Upload className="w-4 h-4" />
                    <span>{localize(profile.language, 'Upload a CSV file', 'رفع ملف CSV')}</span>
                  </button>
                  {/* Said before the picker opens: formats and the enforced limit. */}
                  <p className="col-span-2 text-xs text-[#A7A7AD]" data-testid="sheet-upload-limits">
                    {localize(
                      profile.language,
                      'CSV, TSV or TXT, up to 5 MB. Excel files must be saved as CSV first.',
                      'CSV أو TSV أو TXT، بحد أقصى 5 ميجا. ملفات إكسل لازم تتحفظ CSV الأول.'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={handleAddRow}
                    className="flex-1 min-w-[160px] min-h-[48px] px-4.5 py-2 rounded-[12px] bg-[#1A1A1F] hover:bg-[#C9A227]/20 text-[#E4C766] border border-[#232327] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{localize(profile.language, 'Add Row', 'إضافة صف')}</span>
                  </button>
                  <ListenButton isAr={isAr} onSpeak={() => {
                      const sum = generateSpreadsheetSummary(spreadsheetModel);
                      speakText(isAr ? sum.summaryTextAr : L(sum.summaryTextEn));
                    }} className="flex-1 min-w-[160px] min-h-[48px] px-4.5 py-2 rounded-[12px] bg-[#1A1A1F] hover:bg-[#C9A227]/20 text-[#E4C766] border border-[#232327] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]" iconClassName="w-4 h-4" label={localize(profile.language, 'Verbalize Summary', 'استماع للتحليل الإحصائي')} />

                  <button
                    type="button"
                    onClick={() => {
                      const csv = exportSpreadsheetToCsv(spreadsheetModel);
                      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${spreadsheetModel.name.replace(/[\s/\\?%*:|"<>]/g, '_')}.csv`;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      URL.revokeObjectURL(url);
                      toast.success(localize(profile.language, 'Downloaded .CSV file', 'تم تحميل ملف CSV المعتمد'));
                    }}
                    className="flex-1 min-w-[160px] min-h-[48px] px-4.5 py-2 rounded-[12px] bg-[#1A1A1F] hover:bg-[#C9A227]/20 text-[#E4C766] border border-[#232327] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]"
                  >
                    <Download className="w-4 h-4" />
                    <span>{localize(profile.language, 'Download .CSV', 'تحميل CSV')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const xml = exportSpreadsheetToExcelXml(spreadsheetModel);
                      const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${spreadsheetModel.name.replace(/[\s/\\?%*:|"<>]/g, '_')}.xml`;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      URL.revokeObjectURL(url);
                      toast.success(localize(profile.language, 'Downloaded Excel XML file', 'تم تحميل ملف Excel بصيغة XML'));
                    }}
                    className="col-span-2 min-h-[48px] px-4.5 py-2 rounded-[12px] bg-[#1A1A1F] hover:bg-[#C9A227]/20 text-[#E4C766] border border-[#232327] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]"
                  >
                    <FileDown className="w-4 h-4" />
                    <span>{localize(profile.language, 'Excel XML', 'ملف Excel (XML)')}</span>
                  </button>
                </div>
              </div>

              {/* Formula Evaluator Bar */}
              <div className="p-4 rounded-[12px] bg-[#0C0C0F] border border-[#232327] space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={formulaInput}
                    onChange={(e) => setFormulaInput(e.target.value)}
                    placeholder={isAr ? '=SUM(B1:B4) أو =AVERAGE(B1:B4)' : '=SUM(B1:B4) or =AVERAGE(B1:B4)'}
                    className="flex-1 min-h-[48px] px-4 py-2 font-mono text-sm bg-[#1A1A1F] border border-[#232327] rounded-[12px] text-[#F4F1EA]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const res = evaluateSpreadsheetFormula(formulaInput, spreadsheetModel);
                      setEvaluatedFormulaResult(res);
                      toast.success(localize(profile.language, `Result: ${res.result}`, `النتيجة: ${res.result}`));
                      speakText(isAr ? res.explanationAr : L(res.explanationEn));
                    }}
                    className="flex-1 min-w-[160px] min-h-[48px] px-4 py-2 bg-[#C9A227] hover:bg-[#B08F1F] text-white text-sm font-bold rounded-[12px] flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>{localize(profile.language, 'Evaluate & Explain', 'حساب وشرح الصيغة')}</span>
                  </button>
                </div>

                {evaluatedFormulaResult && (
                  <div
                    role="status"
                    className="p-3 rounded-[12px] bg-[#1A1A1F] border border-[#232327] text-xs text-[#D6D3CB] space-y-1"
                  >
                    <div className="flex items-center gap-2 font-bold text-[#F4F1EA]">
                      <span>{localize(profile.language, 'Formula Result:', 'ناتج المعادلة:')}</span>
                      <span className="text-base text-[#E4C766] font-mono">
                        {String(evaluatedFormulaResult.result)}
                      </span>
                    </div>
                    <p className="leading-relaxed">
                      {isAr ? evaluatedFormulaResult.explanationAr : L(evaluatedFormulaResult.explanationEn)}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Overwrite Safety Alert Modal / Banner */}
            {cellOverwriteWarning && (
              <div
                role="alert"
                className="p-4 rounded-[12px] bg-[#C9A227] border-2 border-[#C9A227]/40 text-[#E4C766] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <AlertTriangle className="w-5 h-5 text-[#E4C766] shrink-0" />
                  <p className="text-xs font-bold leading-relaxed">{cellOverwriteWarning}</p>
                </div>
                <div className="flex items-center gap-2 self-end sm:self-auto">
                  <button
                    type="button"
                    onClick={() => applyCellUpdate(selectedCell.row, selectedCell.col, cellEditValue)}
                    className="px-3.5 py-1.5 rounded-[12px] bg-[#C9A227] hover:bg-[#C9A227] text-[#08080A] font-bold text-xs cursor-pointer shadow-sm"
                  >
                    {localize(profile.language, 'Confirm Overwrite', 'تأكيد الاستبدال')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCellOverwriteWarning(null)}
                    className="px-3 py-1.5 rounded-[12px] bg-[#1A1A1F] text-[#A7A7AD] hover:text-white text-xs cursor-pointer"
                  >
                    {localize(profile.language, 'Cancel', 'إلغاء')}
                  </button>
                </div>
              </div>
            )}

            {/* Accessible Interactive Table */}
            <div className="bg-[#1A1A1F] border border-[#232327] rounded-[16px] p-6 shadow-lg overflow-x-auto custom-scrollbar">
              <table
                className="w-full text-start border-collapse text-xs"
                aria-label={spreadsheetModel.name}
              >
                <thead>
                  <tr className="border-b border-[#232327] text-[#A7A7AD]">
                    <th scope="col" className="p-3 text-center w-12 font-bold">#</th>
                    {spreadsheetModel.headers.map((h, cIdx) => (
                      <th scope="col" key={cIdx} className="p-3 font-bold text-start text-[#F4F1EA]">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {spreadsheetModel.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className="border-b border-[#232327]/50 hover:bg-[#1A1A1F]/60 transition-colors"
                    >
                      <th scope="row" className="p-3 text-center font-bold text-[#6E6E75]">
                        {rIdx + 1}
                      </th>
                      {row.map((cell, cIdx) => {
                        const isSelected = selectedCell.row === rIdx && selectedCell.col === cIdx;
                        return (
                          <td
                            key={cIdx}
                            tabIndex={0}
                            onClick={() => {
                              setSelectedCell({ row: rIdx, col: cIdx });
                              setCellEditValue(String(cell));
                              speakText(
                                isAr
                                  ? `${spreadsheetModel.headers[cIdx]}، الصف ${rIdx + 1}: ${cell}`
                                  : `${spreadsheetModel.headers[cIdx]}, Row ${rIdx + 1}: ${cell}`
                              );
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                setSelectedCell({ row: rIdx, col: cIdx });
                                setCellEditValue(String(cell));
                              }
                            }}
                            aria-selected={isSelected}
                            className={`p-3 cursor-pointer font-mono transition-all rounded-[10px] ${
                              isSelected
                                ? 'bg-[#C9A227]/30 text-white ring-2 ring-[#C9A227] font-bold'
                                : 'text-[#D6D3CB]'
                            }`}
                          >
                            {String(cell)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Cell Editor: one clear group (which cell, its value, the action) */}
              <div className="mt-4 pt-4 border-t border-[#232327] flex flex-col gap-3 text-start">
                <p className="text-sm font-bold text-[#F4F1EA]">
                  {localize(profile.language, 'Edit the selected cell', 'تعديل الخلية المحددة')}
                </p>
                <p className="text-xs font-bold text-[#E4C766]">
                  {localize(profile.language, 'Selected cell: ', 'الخلية المحددة: ')}
                  {spreadsheetModel.headers[selectedCell.col]} ({localize(profile.language, `Row ${selectedCell.row + 1}`, `الصف ${selectedCell.row + 1}`)})
                </p>
                <input
                  type="text"
                  value={cellEditValue}
                  onChange={(e) => setCellEditValue(e.target.value)}
                  aria-label={localize(profile.language, 'Edit selected cell value', 'تعديل قيمة الخلية المحددة')}
                  placeholder={localize(profile.language, 'New value', 'القيمة الجديدة')}
                  className="w-full min-h-[48px] px-3.5 py-2 rounded-[12px] bg-[#0C0C0F] border border-[#232327] text-sm text-[#F4F1EA] font-mono"
                />
                <button
                  type="button"
                  onClick={() => handleUpdateCell(selectedCell.row, selectedCell.col, cellEditValue)}
                  className="w-full min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-sm font-bold cursor-pointer"
                >
                  {localize(profile.language, 'Save Cell Value', 'تحديث الخلية')}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ═════════════════════════════════════════════════════════════════════
            5. CHART DESCRIPTION ENGINE TAB
           ═════════════════════════════════════════════════════════════════════ */}
        {activeTool === 'chart_describer' && (
          <section
            aria-label={localize(profile.language, 'Chart and Visual Description', 'واصف الرسوم البيانية')}
            className="space-y-4"
          >
            {/* What the tool needs from the user first */}
            <div className="bg-[#1A1A1F] border border-[#232327] rounded-[16px] p-6 shadow-lg space-y-4">
              <p className="text-xs text-[#A7A7AD] leading-relaxed">
                {localize(
                  profile.language,
                  'Give the tool a chart: upload a picture of one, or type its numbers. It then reads the values out loud and shows them as a table. Nothing is described until you add real data.',
                  'ادّي الأداة رسم بياني: ارفع صورة لرسم، أو اكتب أرقامه. بعدها بتقرا القيم بصوت وتوريك جدول. مفيش أي وصف قبل ما تضيف بيانات حقيقية.'
                )}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label htmlFor="chart-image-input" className="block text-xs font-bold text-[#F4F1EA]">
                    {localize(profile.language, 'A picture of the chart', 'صورة للرسم البياني')}
                  </label>
                  <p className="text-xs text-[#E4C766] leading-relaxed">
                    {localize(
                      profile.language,
                      'The picture is sent to the AI model to be read. Do not photograph anything private.',
                      'الصورة بتتبعت لموديل الذكاء الاصطناعي عشان تتقرأ. متصوّريش حاجة خاصة.'
                    )}
                  </p>
                  <input
                    id="chart-image-input"
                    ref={chartImageRef}
                    type="file"
                    accept="image/*"
                    onChange={handleChartImage}
                    className="hidden"
                    data-testid="chart-image-input"
                    aria-label={localize(profile.language, 'Choose a picture of the chart', 'اختيار صورة للرسم البياني')}
                  />
                  <button
                    type="button"
                    onClick={() => chartImageRef.current?.click()}
                    disabled={isReadingChart}
                    className="flex-1 min-w-[160px] min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227] disabled:opacity-60"
                  >
                    <Upload className="w-4 h-4" />
                    <span>
                      {isReadingChart
                        ? localize(profile.language, 'Reading the picture...', 'جاري قراءة الصورة...')
                        : localize(profile.language, 'Choose a chart picture', 'اختيار صورة الرسم')}
                    </span>
                  </button>
                </div>

                <div className="space-y-2">
                  <label htmlFor="chart-numbers-input" className="block text-xs font-bold text-[#F4F1EA]">
                    {localize(profile.language, 'Or type the numbers', 'أو اكتب الأرقام')}
                  </label>
                  <p className="text-xs text-[#A7A7AD] leading-relaxed">
                    {localize(profile.language, 'One line per point: name, value.', 'كل سطر نقطة واحدة: الاسم، القيمة.')}
                  </p>
                  <textarea
                    id="chart-numbers-input"
                    rows={3}
                    value={chartNumbersInput}
                    onChange={(e) => setChartNumbersInput(e.target.value)}
                    placeholder={isAr ? 'خريف 2024، 74\nربيع 2025، 82' : 'Fall 2024, 74\nSpring 2025, 82'}
                    aria-label={localize(profile.language, 'Chart numbers, one point per line', 'أرقام الرسم البياني، نقطة في كل سطر')}
                    className="w-full p-3 rounded-[12px] bg-[#0C0C0F] border border-[#232327] text-xs text-[#F4F1EA] font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleUseChartNumbers}
                    className="flex-1 min-w-[160px] min-h-[48px] px-4 py-2 rounded-[12px] bg-[#1A1A1F] hover:bg-[#C9A227]/20 text-[#E4C766] border border-[#232327] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]"
                  >
                    <Table className="w-4 h-4" />
                    <span>{localize(profile.language, 'Use these numbers', 'استخدم الأرقام دي')}</span>
                  </button>
                </div>
              </div>

              {chartReadNote && (
                <p className="text-xs font-bold text-[#E4C766] leading-relaxed" data-testid="chart-read-note">
                  {chartReadNote}
                </p>
              )}
              {chartAiText && (
                <p className="text-xs text-[#A7A7AD] leading-relaxed" data-testid="chart-ai-text">
                  {chartAiText}
                </p>
              )}
            </div>

            {chartModel.dataPoints.length === 0 ? (
              <div className="bg-[#1A1A1F] border border-[#232327] rounded-[16px] p-6 shadow-lg text-center space-y-2">
                <BarChart3 className="w-10 h-10 mx-auto text-[#232327]" />
                <p className="text-sm font-semibold text-[#A7A7AD]">
                  {localize(profile.language, 'No chart yet. Add a picture or its numbers above.', 'مفيش رسم بياني لسه. ارفع صورة أو اكتب الأرقام فوق.')}
                </p>
              </div>
            ) : (
            <>
            <div className="bg-[#1A1A1F] border border-[#232327] rounded-[16px] p-6 shadow-lg space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-[#F4F1EA] flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-[#C9A227]" />
                    <span>{chartAnalysis.title}</span>
                  </h2>
                  <p className="text-xs text-[#A7A7AD] mt-1">
                    {isAr ? chartAnalysis.chartTypeDescriptionAr : L(chartAnalysis.chartTypeDescriptionEn)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <ListenButton isAr={isAr} onSpeak={() => speakText(
                        isAr
                          ? chartAnalysis.fullAccessibleDescriptionAr
                          : chartAnalysis.fullAccessibleDescriptionEn
                      )} className="flex-1 min-w-[160px] min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-md" iconClassName="w-4 h-4" label={localize(profile.language, 'Read Complete Description', 'قراءة الوصف الشامل بصوت واضح')} />
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        isAr
                          ? chartAnalysis.fullAccessibleDescriptionAr
                          : chartAnalysis.fullAccessibleDescriptionEn,
                        'chart_desc',
                        'وصف المخطط',
                        'Chart Description'
                      )
                    }
                    className="flex-1 min-w-[160px] min-h-[48px] px-4.5 py-2 rounded-[12px] bg-[#1A1A1F] hover:bg-[#C9A227]/20 text-[#E4C766] border border-[#232327] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {copiedKey === 'chart_desc' ? <Check className="w-4 h-4 text-[#E4C766]" /> : <Copy className="w-4 h-4" />}
                    <span>{localize(profile.language, 'Copy Text', 'نسخ الوصف')}</span>
                  </button>
                </div>
              </div>

              {/* Grounded Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#232327]">
                <div className="p-3.5 rounded-[12px] bg-[#0C0C0F] border border-[#232327]">
                  <span className="block text-xs font-bold text-[#A7A7AD]">
                    {localize(profile.language, 'Total Sum', 'المجموع الكلي')}
                  </span>
                  <span className="text-lg font-black text-[#F4F1EA]">
                    {formatChartValue(chartAnalysis.comparisons.total, chartModel.units, isAr)}
                  </span>
                </div>
                <div className="p-3.5 rounded-[12px] bg-[#0C0C0F] border border-[#232327]">
                  <span className="block text-xs font-bold text-[#A7A7AD]">
                    {localize(profile.language, 'Arithmetic Average', 'المتوسط الحسابي')}
                  </span>
                  <span className="text-lg font-black text-[#E4C766]">
                    {formatChartValue(chartAnalysis.comparisons.average, chartModel.units, isAr)}
                  </span>
                </div>
                <div className="p-3.5 rounded-[12px] bg-[#0C0C0F] border border-[#232327]">
                  <span className="block text-xs font-bold text-[#A7A7AD]">
                    {localize(profile.language, 'Peak Observation', 'أعلى قيمة مسجلة')}
                  </span>
                  <span className="text-lg font-black text-[#E4C766]">
                    {formatChartValue(chartAnalysis.comparisons.highest.value, chartModel.units, isAr)} ({chartAnalysis.comparisons.highest.label})
                  </span>
                </div>
                <div className="p-3.5 rounded-[12px] bg-[#0C0C0F] border border-[#232327]">
                  <span className="block text-xs font-bold text-[#A7A7AD]">
                    {localize(profile.language, 'Lowest Observation', 'أدنى قيمة مسجلة')}
                  </span>
                  <span className="text-lg font-black text-[#E4C766]">
                    {formatChartValue(chartAnalysis.comparisons.lowest.value, chartModel.units, isAr)} ({chartAnalysis.comparisons.lowest.label})
                  </span>
                </div>
              </div>
            </div>

            {/* Structured Text Equivalent Table */}
            <div className="bg-[#1A1A1F] border border-[#232327] rounded-[16px] p-6 shadow-lg space-y-4">
              <h3 className="text-sm font-bold text-[#F4F1EA] pb-2 border-b border-[#232327]">
                {localize(profile.language, 'Structured Tabular Equivalent', 'الجدول البديل الكامل للمخطط البياني')}
              </h3>

              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#232327] text-[#A7A7AD]">
                    <th scope="col" className="p-3 text-start font-bold">
                      {chartModel.xAxisTitle || localize(profile.language, 'Category', 'الفئة')}
                    </th>
                    <th scope="col" className="p-3 text-start font-bold">
                      {chartModel.yAxisTitle || localize(profile.language, 'Value', 'القيمة')}
                    </th>
                    <th scope="col" className="p-3 text-start font-bold">
                      {localize(profile.language, 'Relative Share', 'النسبة من الإجمالي')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {chartAnalysis.tabularEquivalent.map((row, idx) => (
                    <tr key={idx} className="border-b border-[#232327]/40 hover:bg-[#1A1A1F]/50">
                      <td className="p-3 font-semibold text-[#F4F1EA]">{row.label}</td>
                      <td className="p-3 font-mono font-bold text-[#E4C766]">
                        {formatChartValue(row.value, chartModel.units, isAr)}
                      </td>
                      <td className="p-3 font-mono text-[#E4C766]">{row.percentage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Disclosures & Limitations */}
              <div className="p-3.5 rounded-[12px] bg-[#0C0C0F] border border-[#232327] text-xs text-[#A7A7AD] space-y-1">
                <span className="font-bold text-[#F4F1EA]">
                  {localize(profile.language, 'Grounding & Integrity Disclosure:', 'إقرار الشفافية ومنع الهلوسة:')}
                </span>
                <p className="leading-relaxed">
                  {isAr ? chartAnalysis.limitationsAr.join(' ') : chartAnalysis.limitationsEn.join(' ')}
                </p>
              </div>
            </div>
            </>
            )}
          </section>
        )}

        {/* ═════════════════════════════════════════════════════════════════════
            6. SMART FORM FILLING TAB
           ═════════════════════════════════════════════════════════════════════ */}
        {activeTool === 'form_filler' && (
          <section
            aria-label={localize(profile.language, 'Smart Form Assistant', 'مساعد النماذج والاستمارات الذكي')}
            className="space-y-4"
          >
            <div className="bg-[#1A1A1F] border border-[#232327] rounded-[16px] p-6 shadow-lg space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-[#F4F1EA] flex items-center gap-2">
                    <CheckSquare className="w-5 h-5 text-[#C9A227]" />
                    <span>{isAr ? selectedFormTemplate.titleAr : L(selectedFormTemplate.titleEn)}</span>
                  </h2>
                  <p className="text-xs text-[#A7A7AD] mt-1">
                    {isAr ? selectedFormTemplate.descriptionAr : L(selectedFormTemplate.descriptionEn)}
                  </p>
                </div>

                <div className="flex items-center gap-2 min-w-0 w-full sm:w-auto">
                  <select
                    value={selectedFormTemplate.id}
                    onChange={(e) => {
                      const t = ACCESSIBLE_FORM_TEMPLATES.find((tpl) => tpl.id === e.target.value);
                      if (t) {
                        setSelectedFormTemplate(t);
                        setFormIsSubmittedConfirmed(false);
                      }
                    }}
                    className="min-h-[48px] w-full min-w-0 max-w-full truncate px-4 py-2 rounded-[12px] bg-[#0C0C0F] border border-[#232327] text-sm text-[#F4F1EA]"
                  >
                    {ACCESSIBLE_FORM_TEMPLATES.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {isAr ? tpl.titleAr : L(tpl.titleEn)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Form Fields Guided Walkthrough */}
              <div className="space-y-4 pt-4 border-t border-[#232327]">
                {selectedFormTemplate.fields.map((field) => {
                  const error = formValidationErrors[field.id];
                  return (
                    <div
                      key={field.id}
                      className="p-4 rounded-[12px] bg-[#0C0C0F] border border-[#232327] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`field_${field.id}`}
                          className="font-bold text-xs sm:text-sm text-[#F4F1EA] flex items-center gap-2"
                        >
                          <span>{isAr ? field.labelAr : L(field.labelEn)}</span>
                          {field.required ? (
                            <span className="text-[#E58F99] text-xs font-bold">
                              *{localize(profile.language, 'Required', 'إلزامي')}
                            </span>
                          ) : (
                            <span className="text-[#6E6E75] text-xs">
                              ({localize(profile.language, 'Optional', 'اختياري')})
                            </span>
                          )}
                        </label>

                        {field.isSensitive && (
                          <span className="text-xs font-bold text-[#E4C766] bg-[#C9A227] px-2 py-0.5 rounded-[10px] border border-[#C9A227]/40 flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" />
                            {localize(profile.language, 'Sensitive Field (Manual Only)', 'بيانات حساسة (إدخال يدوي حصراً)')}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-[#A7A7AD]">
                        {isAr ? field.explanationAr : L(field.explanationEn)}
                      </p>

                      {field.type === 'select' ? (
                        <select
                          id={`field_${field.id}`}
                          value={formFieldValues[field.id] || ''}
                          onChange={(e) =>
                            setFormFieldValues({ ...formFieldValues, [field.id]: e.target.value })
                          }
                          className="w-full min-h-[48px] px-4.5 py-2 rounded-[12px] bg-[#1A1A1F] border border-[#232327] text-sm text-[#F4F1EA]"
                        >
                          <option value="">{localize(profile.language, 'Select option...', 'اختر اختياراً...')}</option>
                          {field.options?.map((opt, oIdx) => (
                            <option key={oIdx} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : field.type === 'textarea' ? (
                        <textarea
                          id={`field_${field.id}`}
                          rows={3}
                          value={formFieldValues[field.id] || ''}
                          onChange={(e) =>
                            setFormFieldValues({ ...formFieldValues, [field.id]: e.target.value })
                          }
                          className="w-full p-3 rounded-[12px] bg-[#1A1A1F] border border-[#232327] text-xs text-[#F4F1EA]"
                        />
                      ) : (
                        <input
                          id={`field_${field.id}`}
                          type={field.type}
                          value={formFieldValues[field.id] || ''}
                          aria-label={isAr ? field.labelAr : L(field.labelEn)}
                          onChange={(e) =>
                            setFormFieldValues({ ...formFieldValues, [field.id]: e.target.value })
                          }
                          className="w-full min-h-[48px] px-4.5 py-2 rounded-[12px] bg-[#1A1A1F] border border-[#232327] text-sm text-[#F4F1EA]"
                        />
                      )}

                      {error && <p className="text-xs text-[#E58F99] font-bold">{error}</p>}
                    </div>
                  );
                })}
              </div>

              {/* Form Submission Confirmation Action */}
              <div className="pt-4 border-t border-[#232327] flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-xs text-[#A7A7AD]">
                  <ShieldCheck className="w-4 h-4 text-[#E4C766]" />
                  <span>{isAr ? FORM_SECURITY_DISCLAIMER_AR : L(FORM_SECURITY_DISCLAIMER_EN)}</span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const validation = validateFormValues(selectedFormTemplate, formFieldValues);
                    if (!validation.isValid) {
                      setFormValidationErrors(isAr ? validation.errorsAr : validation.errorsEn);
                      toast.error(
                        localize(
                          profile.language,
                          `Please complete ${validation.missingRequiredCount} required fields`,
                          `يرجى استكمال ${validation.missingRequiredCount} حقول إلزامية أولاً`
                        )
                      );
                      speakText(
                        isAr
                          ? 'يوجد حقول إلزامية ناقصة، يرجى استكمالها.'
                          : L('Required fields are missing, please fill them.')
                      );
                      return;
                    }

                    setFormValidationErrors({});
                    setFormIsSubmittedConfirmed(true);
                    toast.success(
                      localize(
                        profile.language,
                        'Form validated and reviewed successfully',
                        'تم تدقيق واعتماد مراجعة النموذج بنجاح'
                      )
                    );
                    speakText(
                      isAr
                        ? 'تم تدقيق كافة حقول النموذج بنجاح، يمكنك الآن نسخ بياناتك.'
                        : L('Form successfully validated and approved.')
                    );
                  }}
                  className="w-full sm:w-auto min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-md focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]"
                >
                  <Check className="w-4 h-4" />
                  <span>{localize(profile.language, 'Review & Validate Form', 'تدقيق ومراجعة الاستمارة')}</span>
                </button>
              </div>

              {formIsSubmittedConfirmed && (
                <div
                  role="status"
                  className="p-4 rounded-[12px] bg-[#C9A227] border-2 border-[#C9A227]/40 text-[#E4C766] space-y-2 text-xs"
                >
                  <div className="flex items-center gap-2 font-bold text-sm text-[#E4C766]">
                    <Check className="w-4 h-4" />
                    <span>{localize(profile.language, 'Form Ready For Export', 'النموذج جاهز للاستخدام والتصدير')}</span>
                  </div>
                  <pre className="p-3 rounded-[12px] bg-[#0C0C0F] border border-[#232327] text-[#F4F1EA] whitespace-pre-wrap font-mono">
                    {JSON.stringify(formFieldValues, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </section>
        )}
        {activeTool === 'attendance' && (
          <section
            aria-label={localize(profile.language, 'Attendance Tracker', 'متتبع الحضور والغياب')}
            className="space-y-4"
          >
            <div className="bg-[#1A1A1F] border border-[#232327] rounded-[16px] p-6 shadow-lg space-y-4">
              <h2 className="text-base font-bold text-[#F4F1EA] flex items-center gap-2">
                <CalendarCheck className="w-5 h-5 text-[#C9A227]" />
                <span>{localize(profile.language, 'Attendance & Absence Tracker', 'متتبع الحضور والغياب')}</span>
              </h2>
              <p className="text-xs text-[#A7A7AD] leading-relaxed">
                {localize(
                  profile.language,
                  'Add your subjects, mark each session attended or absent, and instantly see your attendance percentage and how many absences remain before falling below the required threshold.',
                  'أضف موادك وسجّل كل محاضرة حضوراً أو غياباً، وشاهد فوراً نسبة حضورك وعدد الغيابات المتبقية قبل النزول عن النسبة المطلوبة (الحرمان).'
                )}
              </p>
              <AttendanceTrackerPanel isArabic={isAr} isDarkMode={isDarkMode} />
            </div>
          </section>
        )}
      </div>

      {/* ── MODAL: DOCUMENT REPLACEMENT CONFIRMATION GUARD ── */}
      <AnimatePresence>
        {showReplacementWarning && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={localize(profile.language, 'Confirm Document Replacement', 'تأكيد استبدال المستند')}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-[#1A1A1F] border-2 border-[#C9A227]/40 rounded-[16px] p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-5 text-start"
            >
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-[16px] bg-[#C9A227] text-[#E4C766]">
                  <AlertTriangle className="w-7 h-7" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-[#F4F1EA]">
                    {localize(profile.language, 'Safeguard Document Content', 'حماية محتوى المستند')}
                  </h3>
                  <span className="text-xs text-[#E4C766] font-bold">
                    {localize(profile.language, 'Action Confirmation Required', 'مطلوب تأكيد صريح لحفظ العمل')}
                  </span>
                </div>
              </div>

              <p className="text-sm text-[#D6D3CB] leading-relaxed">
                {localize(
                  profile.language,
                  'The current document contains active content. Proceeding will replace or clear these blocks. Do you confirm this action?',
                  'المستند الحالي يحتوي على فقرات وبيانات محفوظة. متابعة هذا الإجراء سيؤدي لاستبدال أو مسح هذه الفقرات. هل تؤكد المتابعة؟'
                )}
              </p>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#232327]">
                <button
                  type="button"
                  onClick={() => {
                    setShowReplacementWarning(false);
                    setPendingVoiceAction(null);
                  }}
                  className="flex-1 min-w-[160px] min-h-[48px] px-4 py-2 rounded-[12px] bg-[#1A1A1F] text-[#A7A7AD] hover:text-white text-sm font-bold cursor-pointer"
                >
                  {localize(profile.language, 'Cancel (Keep Data)', 'إلغاء (الحفاظ على المحتوى)')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (pendingVoiceAction) pendingVoiceAction();
                    setShowReplacementWarning(false);
                    setPendingVoiceAction(null);
                  }}
                  className="flex-1 min-w-[160px] min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#C9A227] text-[#08080A] font-black text-sm cursor-pointer shadow-md"
                >
                  {localize(profile.language, 'Yes, Proceed', 'نعم، متابعة الإجراء')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
