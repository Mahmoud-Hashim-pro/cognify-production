/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Rafiqi Accessible Educational Book & Document Studio View
 * (Phase 6: Dedicated Accessible Studio for Transforming Rough Content into Professional DOCX/PDF)
 */
import { L } from '../lib/translations';

import HeaderMenu, { ToolSwitcherSlot } from './HeaderMenu';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  BookOpen,
  FileText,
  Award,
  FileCheck,
  HelpCircle,
  Bookmark,
  Layers,
  GraduationCap,
  ArrowLeft,
  Download,
  Printer,
  Sparkles,
  Undo2,
  Upload,
  RefreshCw,
  Plus,
  Trash2,
  Check,
  CheckCircle2,
  ChevronRight,
  Eye,
  Settings2,
  FileUp,
  History,
  AlignRight,
  AlignLeft,
  ListOrdered,
  Type,
  Maximize2,
  Minimize2,
  Info,
  Menu,
  Moon,
  Sun,
  AlertCircle,
} from 'lucide-react';
import {
  BookTemplateType,
  QuestionType,
  AnswerSpaceStyle,
  StudioLanguage,
  RecognizedQuestion,
  DocumentSection,
  BookStudioMetadata,
  SavedBookStudioItem,
  TEMPLATE_PRESETS,
  BOOK_STUDIO_STORAGE_KEY,
  recognizeEducationalQuestions,
  parseDocumentStructure,
  buildAccessibleBookDocx,
  buildPrintableHtmlDocument,
} from '../lib/bookStudioEngine';
import { extractTextFromDocx } from '../lib/documentExtractor';
import { UserProfile } from '../types';
import { localize, isArabicLocale } from '../lib/translations';
import { toast } from './Toast';
import { Breadcrumbs } from './ui/Breadcrumbs';
import { getRouteBreadcrumbs } from '../lib/navigation';

interface AccessibleBookStudioViewProps {
  profile: UserProfile;
  onNavigateBack?: () => void;
  onMenuClick?: () => void;
  initialContent?: string;
  initialTitle?: string;
  isDarkMode?: boolean;
  toggleTheme?: () => void;
}

const TEMPLATE_GROUPS: Array<{ id: string; titleAr: string; titleEn: string; variants: BookTemplateType[] }> = [
  { id: 'books', titleAr: 'كتاب وبحث', titleEn: 'Book & Research', variants: ['textbook', 'research_document'] },
  { id: 'guide', titleAr: 'دليل المعلم', titleEn: 'Teacher Guide', variants: ['teacher_guide'] },
  { id: 'notes', titleAr: 'مذكرة وشرح درس', titleEn: 'Lesson Notes', variants: ['lesson_notes'] },
  { id: 'practice', titleAr: 'تدريبات وأنشطة', titleEn: 'Practice & Activities', variants: ['worksheet', 'workbook'] },
  { id: 'tests', titleAr: 'اختبارات وأسئلة', titleEn: 'Exams & Questions', variants: ['exam', 'question_bank'] },
];

export default function AccessibleBookStudioView({
  profile,
  onNavigateBack,
  onMenuClick,
  initialContent = '',
  initialTitle = '',
  isDarkMode = true,
  toggleTheme,
}: AccessibleBookStudioViewProps) {
  const isArLocale = isArabicLocale(profile?.language);

  // Active Wizard Step: 1 = Content, 2 = Template & Layout, 3 = Outline & Questions, 4 = Export
  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4>(1);

  // Source text state with undo history
  const [rawContent, setRawContent] = useState<string>(() => {
    if (initialContent) return initialContent;
    if (typeof window !== 'undefined') {
      try {
        const cached = sessionStorage.getItem('rafiqi_book_studio_active_source');
        if (cached) return cached;
      } catch {}
    }
    return '';
  });

  const [rawSourceHistory, setRawSourceHistory] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isProcessingFile, setIsProcessingFile] = useState(false);

  // Metadata & Layout Settings
  const [metadata, setMetadata] = useState<BookStudioMetadata>(() => {
    // Everything the user did not type starts blank: no invented textbook title,
    // subtitle, author or institution. The inputs carry placeholders instead.
    return {
      title: initialTitle || '',
      subtitle: '',
      author: '',
      subject: '',
      gradeLevel: '',
      institution: '',
      date: new Date().toLocaleDateString(isArLocale ? 'ar-EG' : 'en-US'),
      language: isArLocale ? 'ar' : 'en',
      template: 'textbook',
      answerSpaceStyle: 'dots',
      includeCoverPage: true,
      includeTableOfContents: true,
      includeAnswerKey: true,
      fontFamily: isArLocale ? 'Segoe UI' : L('Calibri'),
      fontSizeScale: 'normal',
      lineSpacing: 280,
    };
  });

  // Parsed sections and questions
  const [sections, setSections] = useState<DocumentSection[]>([]);
  const [isGeneratingDocx, setIsGeneratingDocx] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyItems, setHistoryItems] = useState<SavedBookStudioItem[]>([]);

  // Auto-parse document structure when rawContent changes
  useEffect(() => {
    if (rawContent && rawContent.trim()) {
      const parsed = parseDocumentStructure(rawContent);
      setSections(parsed);
      try {
        sessionStorage.setItem('rafiqi_book_studio_active_source', rawContent);
      } catch {}
    } else {
      setSections([]);
    }
  }, [rawContent]);

  // Load document history and handle pending import from Document Reader
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(BOOK_STUDIO_STORAGE_KEY);
        if (raw) setHistoryItems(JSON.parse(raw));

        const pendingImport = sessionStorage.getItem('rafiqi_book_studio_import');
        if (pendingImport) {
          const parsed = JSON.parse(pendingImport);
          if (parsed.text) {
            setRawContent(parsed.text);
            if (parsed.title) {
              setMetadata((prev) => ({ ...prev, title: parsed.title }));
            }
          }
          sessionStorage.removeItem('rafiqi_book_studio_import');
        }
      } catch {}
    }
  }, []);

  // Update template preset defaults when template changes
  const handleSelectTemplate = (template: BookTemplateType) => {
    const preset = TEMPLATE_PRESETS[template];
    setMetadata((prev) => ({
      ...prev,
      template,
      includeCoverPage: preset.defaultCover,
      includeTableOfContents: preset.defaultToc,
      answerSpaceStyle: preset.defaultAnswerStyle,
    }));
  };

  // Safe Undo Formatting to Raw Source
  const handleRevertToOriginal = () => {
    if (rawSourceHistory.length > 0) {
      const previous = rawSourceHistory[rawSourceHistory.length - 1];
      setRawSourceHistory((prev) => prev.slice(0, -1));
      setRawContent(previous);
      toast.info(
        isArLocale ? 'تم استرجاع النص الأولي قبل التنسيق.' : L('Reverted content to previous state.'),
        isArLocale ? 'تراجع عن التنسيق' : L('Undo')
      );
    } else {
      toast.warning(
        isArLocale ? 'لا يوجد نص سابق محفوظ للتراجع عنه.' : L('No earlier draft to undo.'),
        isArLocale ? 'تنبيه' : L('Notice')
      );
    }
  };

  // DOCX file import handler
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessingFile(true);
    try {
      if (rawContent) {
        setRawSourceHistory((prev) => [...prev, rawContent]);
      }

      if (file.name.endsWith('.docx')) {
        const arrayBuffer = await file.arrayBuffer();
        const extracted = await extractTextFromDocx(arrayBuffer);
        if (extracted.valid && extracted.text) {
          setRawContent(extracted.text);
          setMetadata((prev) => ({
            ...prev,
            title: extracted.title || file.name.replace(/\.docx$/i, ''),
          }));
          toast.success(
            isArLocale ? `تم استخراج ${extracted.wordCount} كلمة من ملف Word بنجاح!` : `Extracted ${extracted.wordCount} words from DOCX!`,
            isArLocale ? 'استيراد ناجح' : L('Import Successful')
          );
        } else {
          toast.error(
            isArLocale ? 'تعذر استخراج النصوص من ملف Word.' : L('Failed to extract text from DOCX.'),
            isArLocale ? 'خطأ' : L('Error')
          );
        }
      } else {
        const text = await file.text();
        setRawContent(text);
        setMetadata((prev) => ({
          ...prev,
          title: file.name.replace(/\.[^/.]+$/, ''),
        }));
        toast.success(
          isArLocale ? 'تم استيراد الملف النصي بنجاح!' : L('Imported text file successfully!'),
          isArLocale ? 'استيراد' : L('Import')
        );
      }
    } catch (err) {
      console.error('File import error:', err);
      toast.error(
        isArLocale ? 'حدث خطأ أثناء قراءة الملف.' : L('Error reading document file.'),
        isArLocale ? 'خطأ' : L('Error')
      );
    } finally {
      setIsProcessingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Load extracted text from Rafiqi File Reader session
  const handleImportFromFileReader = () => {
    if (typeof window === 'undefined') return;
    try {
      const draft = sessionStorage.getItem('rafiqi_doc_audio_lecture_draft');
      const visionObs = sessionStorage.getItem('rafiqi_vision_last_observation');

      let imported = '';
      if (draft) {
        const parsed = JSON.parse(draft);
        imported = parsed.transcript || parsed.summary || '';
      }
      if (!imported && visionObs) {
        const parsed = JSON.parse(visionObs);
        imported = parsed.description || '';
      }

      if (imported) {
        if (rawContent) setRawSourceHistory((prev) => [...prev, rawContent]);
        setRawContent(imported);
        toast.success(
          isArLocale ? 'تم استيراد المحتوى المستخرج من قارئ المستندات!' : L('Imported text from Rafiqi Document Reader!'),
          isArLocale ? 'استيراد' : L('Import')
        );
      } else {
        toast.info(
          isArLocale ? 'لم يتم العثور على مستندات مستخرجة حديثاً في الجلسة.' : L('No recent extracted documents found in current session.'),
          isArLocale ? 'لا يوجد محتوى' : L('No Content')
        );
      }
    } catch {
      toast.error(isArLocale ? 'فشل استيراد المحتوى.' : L('Failed to import session content.'));
    }
  };

  // Generate & Download Native Word (.docx)
  const handleDownloadDocx = async () => {
    if (!sections.length && !rawContent.trim()) {
      toast.warning(
        isArLocale ? 'يرجى إدخال محتوى تعليمي أولاً قبل تصدير المستند.' : L('Please provide educational content before export.'),
        isArLocale ? 'تنبيه' : L('Notice')
      );
      return;
    }

    setIsGeneratingDocx(true);
    try {
      const activeSections = sections.length > 0 ? sections : parseDocumentStructure(rawContent);
      const blob = await buildAccessibleBookDocx(activeSections, metadata);

      // Trigger native download
      const cleanFileName = (metadata.title || 'Rafiqi_Educational_Document')
        .replace(/[\/\\:*?"<>|]/g, '_')
        .substring(0, 60);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${cleanFileName}.docx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      // Save to document history
      saveToHistory(metadata.title, rawContent, activeSections);

      toast.success(
        isArLocale ? 'تم إنشاء وتنزيل مستند Word الميسر بنجاح!' : L('Accessible Word (.docx) document generated and downloaded!'),
        isArLocale ? 'تم التصدير' : L('Export Complete')
      );
    } catch (err) {
      console.error('DOCX Export error:', err);
      toast.error(
        isArLocale ? 'حدث خطأ أثناء إنشاء ملف Word.' : L('Error generating Word document.'),
        isArLocale ? 'فشل التصدير' : L('Export Failed')
      );
    } finally {
      setIsGeneratingDocx(false);
    }
  };

  // Print / Save as PDF
  const handlePrintPdf = () => {
    if (!sections.length && !rawContent.trim()) return;
    const activeSections = sections.length > 0 ? sections : parseDocumentStructure(rawContent);
    const htmlContent = buildPrintableHtmlDocument(activeSections, metadata);

    const printWin = window.open('', '_blank');
    if (!printWin) {
      toast.error(isArLocale ? 'تم حظر النافذة المنبثقة من المتصفح.' : L('Popup was blocked by browser.'));
      return;
    }
    printWin.document.write(htmlContent);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 500);
  };

  // Save document item to history
  const saveToHistory = (title: string, raw: string, parsedSecs: DocumentSection[]) => {
    if (typeof window === 'undefined') return;
    try {
      const totalQ = parsedSecs.reduce((acc, s) => acc + (s.questions?.length || 0), 0);
      const words = raw.split(/\s+/).filter(Boolean).length;
      const newItem: SavedBookStudioItem = {
        id: `book-${Date.now()}`,
        title: title || 'Educational Document',
        template: metadata.template,
        language: metadata.language,
        updatedAt: new Date().toISOString(),
        rawSource: raw,
        metadata: { ...metadata },
        sectionsCount: parsedSecs.length,
        questionsCount: totalQ,
        wordCount: words,
      };

      const existing = historyItems.filter((i) => i.title !== newItem.title);
      const updated = [newItem, ...existing].slice(0, 20);
      setHistoryItems(updated);
      localStorage.setItem(BOOK_STUDIO_STORAGE_KEY, JSON.stringify(updated));
    } catch {}
  };

  // Reopen saved book item
  const handleReopenHistoryItem = (item: SavedBookStudioItem) => {
    if (rawContent) setRawSourceHistory((prev) => [...prev, rawContent]);
    setRawContent(item.rawSource);
    setMetadata(item.metadata);
    setShowHistoryModal(false);
    setActiveStep(3); // Jump straight to outline and questions
    toast.success(
      isArLocale ? `تم استرجاع المستند: ${item.title}` : `Reopened document: ${item.title}`,
      isArLocale ? 'استرجاع' : L('Loaded')
    );
  };

  // Calculate statistics
  const stats = useMemo(() => {
    const words = rawContent.split(/\s+/).filter(Boolean).length;
    const paras = rawContent.split(/\n+/).filter(Boolean).length;
    const questionsCount = sections.reduce((acc, s) => acc + (s.questions?.length || 0), 0);
    return { words, paras, questionsCount, sectionsCount: sections.length };
  }, [rawContent, sections]);

  return (
    <div
      dir={metadata.language === 'ar' || metadata.language === 'mixed' ? 'rtl' : 'ltr'}
      className={`rf-field-page flex-1 flex flex-col h-full overflow-hidden tool-blue transition-colors duration-300 text-white`}
    >
      {/* ── TOP HEADER ── */}
      <header
        className={`px-4 py-2.5 sm:px-6 sm:py-3 border-b backdrop-blur-xl flex items-center justify-between gap-3 shrink-0 z-20 transition-colors duration-300 ${
          isDarkMode
            ? 'border-[#232327] bg-rafiqi-bg-dark/95 text-white'
            : 'border-[#232327] bg-white/95 text-[#08080A] shadow-sm'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="hidden">
            <Breadcrumbs
              items={getRouteBreadcrumbs({ view: 'book_studio' }, profile?.language)}
              onNavigate={(v) => {
                if (v === 'disability' && onNavigateBack) onNavigateBack();
              }}
              onNavigateBack={onNavigateBack}
              backLabel={isArLocale ? 'لوحة الميزات' : 'Hub'}
              isDarkMode={isDarkMode}
            />
          </div>
          {onNavigateBack && (
            <button
              type="button"
              onClick={onNavigateBack}
              aria-label={isArLocale ? 'الرجوع للوحة الميزات' : L('Back')}
              className={`min-h-[44px] min-w-[44px] p-2.5 rounded-[12px] border flex items-center justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] ${
                isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327] text-[#E4C766]' : 'bg-[#F4F1EA] border-[#232327] text-[#C9A227]'
              }`}
            >
              <ArrowLeft className={`w-5 h-5 ${isArLocale ? 'rotate-180' : ''}`} />
            </button>
          )}
          <h1 className="font-black text-base leading-tight truncate">
            <span>{localize(profile?.language, 'Book Studio', 'استوديو الكتب')}</span>
            <span className="hidden">
              {localize(profile?.language, 'Accessible Book & Document Studio', 'استوديو الكتب والمستندات التعليمية الميسرة')}
            </span>
          </h1>
          <p className="hidden">
            {localize(
              profile?.language,
              'Transform rough educational notes into structured Word (.docx) & PDF documents',
              'تحويل المذكرات والملازم إلى كتب وامتحانات رسمية منسقة بملفات Word وPDF'
            )}
          </p>
        </div>

        {/* Header Actions: switcher and one "..." menu */}
        <div className="flex items-center gap-2 shrink-0">
          <ToolSwitcherSlot />
          <HeaderMenu
            ariaLabel={isArLocale ? 'المزيد' : L('More actions')}
            isDarkMode={isDarkMode}
            items={[
              ...(rawSourceHistory.length > 0
                ? [{
                    key: 'undo',
                    label: isArLocale ? 'تراجع / إلغاء' : L('Undo / Cancel'),
                    ariaLabel: isArLocale ? 'تراجع عن التنسيق وإلغاء التغييرات واسترجاع النص الأصلي' : L('Undo changes / Cancel'),
                    icon: <Undo2 className="w-4 h-4" />,
                    onSelect: handleRevertToOriginal,
                  }]
                : []),
              {
                key: 'history',
                label: isArLocale ? 'أرشيف الكتب المحفوظة' : L('Document History'),
                icon: <History className="w-4 h-4" />,
                onSelect: () => setShowHistoryModal(true),
              },
              // Nocturne (Dec 2026): one theme, so the theme entry is gone.
              ...(onMenuClick
                ? [{
                    key: 'menu',
                    label: isArLocale ? 'القائمة' : L('Menu'),
                    ariaLabel: 'Toggle menu',
                    icon: <Menu className="w-4 h-4" />,
                    onSelect: onMenuClick,
                  }]
                : []),
            ]}
          />
        </div>
      </header>

      {/* ── WORKFLOW STEP NAVIGATOR (Screen-reader Accessible Tablist) ── */}
      <nav
        aria-label={isArLocale ? 'خطوات استوديو الكتب التعليمية' : L('Book Studio Steps')}
        className={`px-3 sm:px-4 py-2 border-b shrink-0 flex items-center justify-start gap-2 ${
          isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327]' : 'bg-[#F4F1EA] border-[#232327]'
        }`}
      >
        <div className="grid grid-cols-2 sm:flex sm:flex-nowrap sm:items-center gap-2 w-full sm:w-auto sm:flex-1 min-w-0 py-1">
          {[
            { step: 1 as const, labelAr: '1. المصدر والمحتوى', labelEn: '1. Content & Source', icon: FileUp },
            { step: 2 as const, labelAr: '2. القالب والتنسيق', labelEn: '2. Template & Layout', icon: Settings2 },
            { step: 3 as const, labelAr: '3. الهيكل والأسئلة', labelEn: '3. Outline & Questions', icon: ListOrdered },
            { step: 4 as const, labelAr: '4. التصدير النهائي', labelEn: '4. Export & Download', icon: Download },
          ].map((item) => {
            const isActive = activeStep === item.step;
            const Icon = item.icon;
            return (
              <button
                key={item.step}
                type="button"
                onClick={() => setActiveStep(item.step)}
                aria-current={isActive ? 'step' : undefined}
                className={`px-3 py-1.5 rounded-[12px] text-xs font-bold transition-all flex items-center justify-center text-center leading-snug gap-1.5 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] min-w-0 sm:shrink-0 min-h-[48px] ${
                  /* Selection by weight, not by hue: the active step is the same
                     surface, heavier, with its number and label at full strength. */
                  isActive
                    ? isDarkMode
                      ? 'bg-white/12 text-white font-black'
                      : 'bg-white text-[#08080A] font-black shadow-sm'
                    : isDarkMode
                    ? 'text-[#A7A7AD] hover:text-[#D6D3CB] hover:bg-white/5 font-bold'
                    : 'text-[#6E6E75] hover:text-[#08080A] hover:bg-white/60 font-bold'
                } focus-visible:ring-2 focus-visible:ring-[#C9A227]`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="whitespace-nowrap">{isArLocale ? item.labelAr : L(item.labelEn)}</span>
              </button>
            );
          })}
        </div>

        {/* Quick Word & Question Counter Badge */}
        <div className="hidden sm:flex items-center gap-2 text-xs text-[#6E6E75] dark:text-[#A7A7AD] font-bold shrink-0 ms-auto">
          <span>{stats.words} {isArLocale ? 'كلمة' : L('words')}</span>
          <span>•</span>
          <span>{stats.questionsCount} {isArLocale ? 'سؤال مكتشف' : L('questions')}</span>
        </div>
      </nav>

      {/* ── MAIN WORKSPACE CONTENT ── */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3 sm:p-4 lg:p-5">
        <div className="max-w-5xl mx-auto space-y-4 pb-24 lg:min-h-full lg:flex lg:flex-col lg:justify-between">

          {/* ═════════════════════════════════════════════════════════════════
              STEP 1: INPUT, IMPORT & EDUCATIONAL METADATA
             ═════════════════════════════════════════════════════════════════ */}
          {activeStep === 1 && (
            <motion.div
              key="step-1"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="space-y-4"
            >
              {/* Top Action Import Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <p className="text-xs opacity-80" data-testid="book-upload-formats">
                  {isArLocale ? 'DOCX أو TXT أو MD' : L('DOCX, TXT or MD')}
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  data-testid="book-document-upload"
                  accept=".docx,.txt,.md"
                  onChange={handleFileUpload}
                  className="hidden"
                  id="book-studio-file-upload"
                  aria-label={isArLocale ? 'رفع ملف المستند' : L('Upload document file')}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isProcessingFile}
                  className={`p-4 rounded-[12px] border text-start flex items-center gap-3 transition-all active:scale-95 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] ${
                    isDarkMode
                      ? 'bg-rafiqi-surface-dark border-[#232327] hover:border-[#C9A227]/60 text-[#D6D3CB]'
                      : 'bg-white border-[#232327] hover:border-[#C9A227]/50 text-[#1A1A1F] shadow-sm'
                  }`}
                >
                  <div className="w-10 h-10 rounded-[12px] bg-[#C9A227]/10 text-[#C9A227] dark:text-[#E4C766] flex items-center justify-center shrink-0">
                    <FileUp className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs sm:text-sm truncate">
                      {isArLocale ? 'رفع ملف Word أو TXT' : L('Upload DOCX or TXT')}
                    </div>
                    <div className="text-xs text-[#6E6E75] dark:text-[#A7A7AD] truncate">
                      {isArLocale ? 'استيراد فوري واستخراج النصوص' : L('Instant pure extraction')}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleImportFromFileReader}
                  className={`p-4 rounded-[12px] border text-start flex items-center gap-3 transition-all active:scale-95 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] ${
                    isDarkMode
                      ? 'bg-rafiqi-surface-dark border-[#232327] hover:border-[#232327] text-[#D6D3CB]'
                      : 'bg-white border-[#232327] hover:border-[#232327] text-[#1A1A1F] shadow-sm'
                  }`}
                >
                  <div className="w-10 h-10 rounded-[12px] bg-[#C9A227] text-[#C9A227] dark:text-[#E4C766] flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs sm:text-sm truncate">
                      {isArLocale ? 'استيراد من قارئ المستندات' : L('Import from File Reader')}
                    </div>
                    <div className="text-xs text-[#6E6E75] dark:text-[#A7A7AD] truncate">
                      {isArLocale ? 'المحاضرات أو النصوص المستخرجة' : L('Lecture notes or PDF scans')}
                    </div>
                  </div>
                </button>

              </div>

              {/* Educational Metadata Form Card */}
              <div
                className={`p-5 sm:p-6 rounded-[16px] border space-y-4 ${
                  isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327]' : 'bg-white border-[#232327] shadow-sm'
                }`}
              >
                <div className="flex items-center gap-2 text-[#C9A227] dark:text-[#E4C766] font-bold text-xs sm:text-sm">
                  <Bookmark className="w-4 h-4" />
                  <span>{isArLocale ? 'بيانات وهوية الكتاب / الوثيقة التعليمية' : L('Document Identity & Metadata')}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#6E6E75] dark:text-[#A7A7AD] mb-1">
                      {isArLocale ? 'عنوان الكتاب أو المستند *' : L('Document Title *')}
                    </label>
                    <input
                      type="text"
                      id="book-meta-title" aria-label={isArLocale ? 'عنوان الكتاب أو المستند' : L('Document Title')} value={metadata.title}
                      onChange={(e) => setMetadata({ ...metadata, title: e.target.value })}
                      className={`w-full px-3 py-2 rounded-[12px] border text-xs font-bold outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:border-[#C9A227] transition-colors ${
                        isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327] text-white' : 'bg-white border-[#232327] text-[#08080A] shadow-sm'
                      }`}
                      placeholder={isArLocale ? 'مثال: كتاب الفيزياء الحيوية' : L('e.g. Biophysics Lecture Notes')}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#6E6E75] dark:text-[#A7A7AD] mb-1">
                      {isArLocale ? 'العنوان الفرعي أو الوحدة' : L('Subtitle or Unit')}
                    </label>
                    <input
                      type="text"
                      id="book-meta-subtitle" aria-label={isArLocale ? 'العنوان الفرعي أو الوحدة' : L('Subtitle or Unit')} value={metadata.subtitle || ''}
                      onChange={(e) => setMetadata({ ...metadata, subtitle: e.target.value })}
                      className={`w-full px-3 py-2 rounded-[12px] border text-xs outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:border-[#C9A227] transition-colors ${
                        isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327] text-white' : 'bg-white border-[#232327] text-[#08080A] shadow-sm'
                      }`}
                      placeholder={isArLocale ? 'مثال: الوحدة الأولى: الميكانيكا' : L('e.g. Unit 1: Mechanics')}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#6E6E75] dark:text-[#A7A7AD] mb-1">
                      {isArLocale ? 'المؤلف / المعلم' : L('Author / Teacher')}
                    </label>
                    <input
                      type="text"
                      id="book-meta-author" aria-label={isArLocale ? 'المؤلف أو المعلم' : L('Author or Teacher')} value={metadata.author}
                      placeholder={isArLocale ? 'اسمك أو اسم المعلم' : L('Your name or your teacher name')}
                      onChange={(e) => setMetadata({ ...metadata, author: e.target.value })}
                      className={`w-full px-3 py-2 rounded-[12px] border text-xs outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:border-[#C9A227] transition-colors ${
                        isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327] text-white' : 'bg-white border-[#232327] text-[#08080A] shadow-sm'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#6E6E75] dark:text-[#A7A7AD] mb-1">
                      {isArLocale ? 'المادة التخصصية' : L('Subject')}
                    </label>
                    <input
                      type="text"
                      id="book-meta-subject" aria-label={isArLocale ? 'المادة التخصصية' : L('Subject')} value={metadata.subject}
                      placeholder={isArLocale ? 'مثال: الفيزياء' : L('e.g. Physics')}
                      onChange={(e) => setMetadata({ ...metadata, subject: e.target.value })}
                      className={`w-full px-3 py-2 rounded-[12px] border text-xs outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:border-[#C9A227] transition-colors ${
                        isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327] text-white' : 'bg-white border-[#232327] text-[#08080A] shadow-sm'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#6E6E75] dark:text-[#A7A7AD] mb-1">
                      {isArLocale ? 'المرحلة / الصف الدراسي' : L('Grade / Educational Level')}
                    </label>
                    <input
                      type="text"
                      id="book-meta-grade" aria-label={isArLocale ? 'المرحلة أو الصف الدراسي' : L('Grade or Educational Level')} value={metadata.gradeLevel}
                      placeholder={isArLocale ? 'مثال: الصف الثالث الثانوي' : L('e.g. Grade 12')}
                      onChange={(e) => setMetadata({ ...metadata, gradeLevel: e.target.value })}
                      className={`w-full px-3 py-2 rounded-[12px] border text-xs outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:border-[#C9A227] transition-colors ${
                        isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327] text-white' : 'bg-white border-[#232327] text-[#08080A] shadow-sm'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#6E6E75] dark:text-[#A7A7AD] mb-1">
                      {isArLocale ? 'لغة المحتوى والتنسيق' : L('Content Language')}
                    </label>
                    <select
                      value={metadata.language}
                      onChange={(e) => setMetadata({ ...metadata, language: e.target.value as StudioLanguage })}
                      className={`w-full px-3 py-2 rounded-[12px] border text-xs font-bold outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:border-[#C9A227] transition-colors cursor-pointer ${
                        isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327] text-white' : 'bg-white border-[#232327] text-[#08080A] shadow-sm'
                      }`}
                    >
                      <option value="ar">{isArLocale ? 'العربية (RTL من اليمين لليسار)' : L('Arabic (RTL)')}</option>
                      <option value="en">{isArLocale ? 'الإنجليزية (من اليسار)' : L('English (LTR)')}</option>
                      <option value="mixed">{isArLocale ? 'ثنائي اللغة (عربي ومصطلحات إنجليزية)' : L('Bilingual (Arabic & English)')}</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Clear Warning About Unsupported Source Formatting */}
              <div
                data-testid="unsupported-formatting-warning"
                className="p-3.5 rounded-[16px] bg-[#C9A227] border border-[#C9A227]/40 text-[#C9A227] dark:text-[#E4C766] text-xs flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  {isArLocale
                    ? 'النص الأصلي يُحفظ كما هو، والعناصر غير المتوافقة تُستبعد.'
                    : L('Source text is kept verbatim; incompatible elements are omitted.')}
                </p>
              </div>

              {/* Rough Content Editor Textarea */}
              <div
                className={`p-5 sm:p-6 rounded-[16px] border space-y-3 ${
                  isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327]' : 'bg-white border-[#232327] shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[#C9A227] dark:text-[#E4C766] font-bold text-xs sm:text-sm">
                    <FileText className="w-4 h-4" />
                    <span>{isArLocale ? 'محرر المحتوى والنصوص التعليمية' : L('Educational Content Source')}</span>
                  </div>
                  <span className="text-xs text-[#6E6E75] dark:text-[#A7A7AD]">
                    {stats.words} {isArLocale ? 'كلمة' : L('words')} • {stats.paras} {isArLocale ? 'فقرة' : L('paragraphs')}
                  </span>
                </div>

                <textarea
                  value={rawContent}
                  onChange={(e) => setRawContent(e.target.value)}
                  rows={14}
                  className={`w-full p-4 rounded-[16px] border text-xs sm:text-sm leading-relaxed font-sans outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:border-[#C9A227] transition-colors custom-scrollbar ${
                    isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327] text-white' : 'bg-white border-[#232327] text-[#08080A] shadow-sm'
                  }`}
                  placeholder={
                    isArLocale
                      ? 'الصقي هنا محتوى الدرس أو الأسئلة... مثال: الفصل الأول: الحركة الموجية'
                      : L('Paste lecture content, chapters, review exercises, or questions here...')
                  }
                />

                <div className="flex items-center pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveStep(2)}
                    disabled={!rawContent.trim()}
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer shadow-sm disabled:opacity-50"
                  >
                    <span>{isArLocale ? 'متابعة: اختيار القالب والتنسيق' : L('Next: Template & Layout')}</span>
                    <ChevronRight className={`w-4 h-4 ${isArLocale ? 'rotate-180' : ''}`} />
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {/* ═════════════════════════════════════════════════════════════════
              STEP 2: DOCUMENT TEMPLATES & PROFESSIONAL WORD PRESETS
             ═════════════════════════════════════════════════════════════════ */}
          {activeStep === 2 && (
            <motion.div
              key="step-2"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="space-y-4"
            >
              <div className="text-start">
                <h2 className="text-base sm:text-lg font-black tracking-tight">
                  {isArLocale ? 'اختر قالب المستند الأكاديمي المناسب' : L('Choose Academic Document Template')}
                </h2>
                <p className="text-xs text-[#6E6E75] dark:text-[#A7A7AD]">
                  {isArLocale ? 'القالب يحدد الغلاف والفهرس ومساحات الإجابة' : L('The template sets cover, TOC, and answer spaces')}
                </p>
              </div>

              {/* 5 template groups; two of them hold a two-option toggle. All 8 presets stay available. */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" data-testid="template-groups">
                {TEMPLATE_GROUPS.map((group) => {
                  const inGroup = group.variants.includes(metadata.template as BookTemplateType);
                  const activeKey = (inGroup ? metadata.template : group.variants[0]) as BookTemplateType;
                  const preset = TEMPLATE_PRESETS[activeKey];
                  const isSelected = inGroup;
                  return (
                    <div
                      key={group.id}
                      className={`p-4 rounded-[12px] border text-start flex flex-col justify-between gap-3 transition-all ${
                        isSelected
                          /* Selected keeps the same grey as unselected: the check
                             mark and the weight carry the state, not a fill. */
                          ? (isDarkMode ? 'bg-rafiqi-surface-dark' : 'bg-white shadow-sm')
                          : isDarkMode
                          ? 'border-[#232327] bg-rafiqi-surface-dark'
                          : 'border-[#232327] bg-white shadow-sm'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectTemplate(activeKey)}
                        aria-pressed={isSelected}
                        className="text-start space-y-2 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] rounded-[12px]"
                      >
                        <div className="flex items-center justify-between">
                          <div className={`w-8 h-8 rounded-[12px] flex items-center justify-center ${
                            isSelected ? 'bg-[#C9A227] text-white' : 'bg-[#C9A227]/10 text-[#C9A227] dark:text-[#E4C766]'
                          }`}>
                            <BookOpen className="w-4 h-4" />
                          </div>
                          {isSelected && <Check className="w-4 h-4 text-[#C9A227] dark:text-[#E4C766]" />}
                        </div>
                        <h3 className={`font-bold text-sm ${isSelected ? 'text-[#B08F1F] dark:text-[#E4C766]' : ''}`}>
                          {isArLocale ? group.titleAr : L(group.titleEn)}
                        </h3>
                        <p className="text-xs text-[#6E6E75] dark:text-[#A7A7AD] leading-relaxed">
                          {isArLocale ? preset.descriptionAr : L(preset.descriptionEn)}
                        </p>
                      </button>

                      {group.variants.length > 1 && (
                        <div role="group" aria-label={isArLocale ? 'نوع القالب' : L('Template type')} className="grid grid-cols-2 gap-2">
                          {group.variants.map((vKey) => {
                            const vp = TEMPLATE_PRESETS[vKey];
                            const vActive = metadata.template === vKey;
                            return (
                              <button
                                key={vKey}
                                type="button"
                                onClick={() => handleSelectTemplate(vKey)}
                                aria-pressed={vActive}
                                className={`min-h-[48px] px-2 py-2 rounded-[12px] border text-xs font-bold cursor-pointer transition-all ${
                                  vActive
                                    ? 'bg-transparent text-white font-black'
                                    : isDarkMode
                                    ? 'bg-transparent text-[#D6D3CB] font-bold'
                                    : 'bg-transparent text-[#6E6E75] font-bold'
                                }`}
                              >
                                {isArLocale ? vp.labelAr : L(vp.labelEn)}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="pt-3 border-t border-[#232327] dark:border-[#232327] flex items-center justify-between text-xs text-[#6E6E75] dark:text-[#A7A7AD] font-bold">
                        <span>{preset.defaultCover ? (isArLocale ? '✓ غلاف' : L('✓ Cover')) : (isArLocale ? 'ترويسة' : L('Header'))}</span>
                        <span>{preset.defaultToc ? (isArLocale ? '✓ فهرس' : L('✓ TOC')) : ''}</span>
                        <span>{preset.defaultAnswerStyle !== 'none' ? (isArLocale ? '✓ مساحات حل' : L('✓ Answers')) : ''}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Formatting & Layout Customizer Card */}
              <div
                data-testid="formatting-options"
                className={`p-5 sm:p-6 rounded-[16px] border space-y-5 ${
                  isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327]' : 'bg-white border-[#232327] shadow-sm'
                }`}
              >
                <div className="flex items-center gap-2 text-[#C9A227] dark:text-[#E4C766] font-bold text-xs sm:text-sm">
                  <Settings2 className="w-4 h-4" />
                  <span>{isArLocale ? 'تخصيص خيارات التنسيق والطباعة' : L('Layout & Formatting Settings')}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {/* Answer Space Style */}
                  <div>
                    <label className="block text-xs font-bold text-[#6E6E75] dark:text-[#A7A7AD] mb-1">
                      {isArLocale ? 'نمط مساحات الإجابة للأسئلة' : L('Answer Space Style')}
                    </label>
                    <select
                      value={metadata.answerSpaceStyle}
                      onChange={(e) => setMetadata({ ...metadata, answerSpaceStyle: e.target.value as AnswerSpaceStyle })}
                      className={`w-full px-3 py-2 rounded-[12px] border text-xs font-bold outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:border-[#C9A227] transition-colors cursor-pointer ${
                        isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327] text-white' : 'bg-white border-[#232327] text-[#08080A] shadow-sm'
                      }`}
                    >
                      <option value="dots">{isArLocale ? 'نقاط متباعدة (..................)' : L('Dot leaders (......)')}</option>
                      <option value="lines">{isArLocale ? 'أسطر مسطرة (خطوط إجابة)' : L('Ruled lines')}</option>
                      <option value="box">{isArLocale ? 'صندوق إجابة محدد [ للحل والشرح ]' : L('Bordered response box')}</option>
                      <option value="none">{isArLocale ? 'بدون مساحات إجابة (مضغوط)' : L('None (compact layout)')}</option>
                    </select>
                  </div>

                  {/* Typography Font */}
                  <div>
                    <label className="block text-xs font-bold text-[#6E6E75] dark:text-[#A7A7AD] mb-1">
                      {isArLocale ? 'خط العناوين والنصوص' : L('Typography Font')}
                    </label>
                    <select
                      value={metadata.fontFamily}
                      onChange={(e) => setMetadata({ ...metadata, fontFamily: e.target.value })}
                      className={`w-full px-3 py-2 rounded-[12px] border text-xs font-bold outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:border-[#C9A227] transition-colors cursor-pointer ${
                        isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327] text-white' : 'bg-white border-[#232327] text-[#08080A] shadow-sm'
                      }`}
                    >
                      <option value="Segoe UI">Segoe UI (موصى به للواجهات العربية المودرن)</option>
                      <option value="Amiri">Amiri (خط عربي أكاديمي أنيق)</option>
                      <option value="Arial">Arial (واضح وعالي التباين لقارئات الشاشة)</option>
                      <option value="Calibri">Calibri (الخط القياسي الأكاديمي لـ Word)</option>
                      <option value="Times New Roman">Times New Roman (الخط التقليدي للبحوث)</option>
                    </select>
                  </div>

                  {/* Font Size Scaling (Low Vision Accommodation) */}
                  <div>
                    <label className="block text-xs font-bold text-[#6E6E75] dark:text-[#A7A7AD] mb-1">
                      {isArLocale ? 'مقياس حجم الخط (لتيسير القراءة)' : L('Font Size Scale (Low-Vision)')}
                    </label>
                    <select
                      value={metadata.fontSizeScale}
                      onChange={(e) => setMetadata({ ...metadata, fontSizeScale: e.target.value as any })}
                      className={`w-full px-3 py-2 rounded-[12px] border text-xs font-bold outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:border-[#C9A227] transition-colors cursor-pointer ${
                        isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327] text-white' : 'bg-white border-[#232327] text-[#08080A] shadow-sm'
                      }`}
                    >
                      <option value="normal">{isArLocale ? 'حجم طبيعي (Standard 11pt/16pt)' : L('Normal (11pt/16pt)')}</option>
                      <option value="large">{isArLocale ? 'حجم كبير (Large 13pt/21pt)' : L('Large (13pt/21pt)')}</option>
                      <option value="extralarge">{isArLocale ? 'حجم فائق لضعاف البصر (15pt/24pt)' : L('Extra Large Low-Vision (15pt/24pt)')}</option>
                    </select>
                  </div>
                </div>

                {/* Toggles: Cover, TOC, Answer Key */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      id="book-meta-cover"
                      aria-label={isArLocale ? 'إدراج صفحة غلاف كاملة' : L('Include Title Cover Page')}
                      checked={metadata.includeCoverPage}
                      onChange={(e) => setMetadata({ ...metadata, includeCoverPage: e.target.checked })}
                      className="w-4 h-4 rounded-[10px] text-[#C9A227] focus:ring-[#C9A227] cursor-pointer"
                    />
                    <span className="text-xs font-bold">
                      {isArLocale ? 'إدراج صفحة غلاف كاملة' : L('Include Title Cover Page')}
                    </span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      id="book-meta-toc"
                      aria-label={isArLocale ? 'إدراج فهرس محتويات' : L('Include Table of Contents')}
                      checked={metadata.includeTableOfContents}
                      onChange={(e) => setMetadata({ ...metadata, includeTableOfContents: e.target.checked })}
                      className="w-4 h-4 rounded-[10px] text-[#C9A227] focus:ring-[#C9A227] cursor-pointer"
                    />
                    <span className="text-xs font-bold">
                      {isArLocale ? 'إدراج فهرس محتويات' : L('Include Table of Contents')}
                    </span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      id="book-meta-answer-key"
                      aria-label={isArLocale ? 'إدراج ملحق نموذج الإجابة' : L('Include Answer Key Appendix')}
                      checked={metadata.includeAnswerKey}
                      onChange={(e) => setMetadata({ ...metadata, includeAnswerKey: e.target.checked })}
                      className="w-4 h-4 rounded-[10px] text-[#C9A227] focus:ring-[#C9A227] cursor-pointer"
                    />
                    <span className="text-xs font-bold">
                      {isArLocale ? 'إدراج ملحق نموذج الإجابة' : L('Include Answer Key Appendix')}
                    </span>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-4 border-t border-[#232327] dark:border-[#232327]">
                  <button
                    type="button"
                    onClick={() => setActiveStep(1)}
                    className={`w-full min-h-[48px] px-4 py-2.5 rounded-[12px] border text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95 ${
                      isDarkMode ? 'border-[#3A3A40] text-[#D6D3CB]' : 'border-[#C9A227] text-[#C9A227] bg-white'
                    }`}
                  >
                    {isArLocale ? 'الرجوع للمحتوى' : L('Back to Content')}
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveStep(3)}
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer shadow-sm disabled:opacity-50"
                  >
                    <span>{isArLocale ? 'متابعة: مراجعة الهيكل والأسئلة' : L('Next: Outline & Questions')}</span>
                    <ChevronRight className={`w-4 h-4 ${isArLocale ? 'rotate-180' : ''}`} />
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {/* ═════════════════════════════════════════════════════════════════
              STEP 3: STRUCTURED OUTLINE & EDUCATIONAL QUESTION INSPECTOR
             ═════════════════════════════════════════════════════════════════ */}
          {activeStep === 3 && (
            <motion.div
              key="step-3"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base sm:text-lg font-black tracking-tight">
                    {isArLocale ? 'الهيكل الأكاديمي وبنك الأسئلة المكتشفة' : L('Structured Outline & Question Inspector')}
                  </h2>
                  <p className="text-xs text-[#6E6E75] dark:text-[#A7A7AD]">
                    {isArLocale ? 'راجعي الأقسام ونوع كل سؤال ودرجاته' : L('Review sections, question types, and marks')}
                  </p>
                </div>

                <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#C9A227]/10 text-[#C9A227] dark:text-[#E4C766] border border-[#C9A227]/20">
                  {stats.sectionsCount} {isArLocale ? 'أبواب وأقسام' : L('sections')} • {stats.questionsCount} {isArLocale ? 'سؤال' : L('questions')}
                </span>
              </div>

              {/* Sections & Questions Tree */}
              <div data-testid="document-structure-preview" className="space-y-4">
                {sections.length === 0 && (
                  <div className={`p-6 rounded-[16px] border text-center space-y-3 ${
                    isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327]' : 'bg-white border-[#232327] shadow-sm'
                  }`}>
                    <p className="text-xs sm:text-sm font-bold text-[#6E6E75] dark:text-[#D6D3CB]">
                      {isArLocale ? 'لا يوجد محتوى بعد' : L('No content yet')}
                    </p>
                    <p className="text-xs text-[#6E6E75] dark:text-[#A7A7AD]">
                      {isArLocale ? 'أضيفي المحتوى في الخطوة الأولى ليظهر الهيكل هنا.' : L('Add content in Step 1 and the outline appears here.')}
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveStep(1)}
                      className="w-full min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer shadow-sm disabled:opacity-50"
                    >
                      {isArLocale ? 'الرجوع لإضافة المحتوى' : L('Back to add content')}
                    </button>
                  </div>
                )}
                {sections.map((sec, sIdx) => {
                  return (
                    <div
                      key={sec.id}
                      className={`p-4 sm:p-5 rounded-[16px] border space-y-3 ${
                        isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327]' : 'bg-white border-[#232327] shadow-sm'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-[#232327] dark:border-[#232327] pb-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`text-xs font-black px-2 py-0.5 rounded-[12px] ${
                            sec.level === 1
                              ? 'bg-[#C9A227] text-[#C9A227] dark:text-[#E4C766] border border-[#C9A227]/40'
                              : 'bg-[#C9A227] text-[#C9A227] dark:text-[#E4C766]'
                          }`}>
                            {sec.isChapter ? (isArLocale ? 'فصل رئيسي' : L('Chapter')) : `H${sec.level}`}
                          </span>
                          <h3 className="font-bold text-xs sm:text-sm truncate">{sec.title}</h3>
                        </div>

                        <span className="text-xs text-[#A7A7AD] shrink-0">
                          {sec.questions?.length || 0} {isArLocale ? 'أسئلة' : L('questions')}
                        </span>
                      </div>

                      {/* Section Text Summary */}
                      <p className="text-xs text-[#6E6E75] dark:text-[#A7A7AD] line-clamp-2 leading-relaxed">
                        {sec.content.join(' ') || (isArLocale ? 'لا يوجد نص تمهيدي' : L('No introductory text'))}
                      </p>

                      {/* Questions List for this Section */}
                      {sec.questions && sec.questions.length > 0 && (
                        <div data-testid="exercise-formatting" className="space-y-2.5 pt-2">
                          <h4 className="text-xs font-bold text-[#C9A227] dark:text-[#E4C766] flex items-center gap-1.5">
                            <HelpCircle className="w-3.5 h-3.5" />
                            <span>{isArLocale ? 'الأسئلة والتمارين المكتشفة بهذا القسم:' : L('Recognized Questions in this section:')}</span>
                          </h4>

                          {sec.questions.map((q, qIdx) => (
                            <div
                              key={q.id}
                              className={`p-3 rounded-[12px] border text-xs space-y-2 ${
                                isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327]' : 'bg-[#F4F1EA] border-[#232327]'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="font-black text-[#C9A227] dark:text-[#E4C766]">
                                    {isArLocale ? `س ${qIdx + 1}:` : `Q ${qIdx + 1}:`}
                                  </span>
                                  {/* Question Type Selector */}
                                  <select
                                    value={q.type}
                                    onChange={(e) => {
                                      const newType = e.target.value as QuestionType;
                                      setSections((prev) =>
                                        prev.map((s) => ({
                                          ...s,
                                          questions: s.questions?.map((item) =>
                                            item.id === q.id ? { ...item, type: newType } : item
                                          ),
                                        }))
                                      );
                                    }}
                                    className={`px-2 py-1 rounded-[12px] border text-xs font-bold outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] cursor-pointer ${
                                      isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327] text-[#D6D3CB]' : 'bg-white border-[#232327] text-[#1A1A1F]'
                                    }`}
                                  >
                                    <option value="mcq">{isArLocale ? 'اختيار من متعدد' : L('Multiple Choice')}</option>
                                    <option value="true_false">{isArLocale ? 'صح أم خطأ' : L('True / False')}</option>
                                    <option value="fill_blank">{isArLocale ? 'أكمل الفراغات' : L('Fill in Blank')}</option>
                                    <option value="short_answer">{isArLocale ? 'سؤال قصير وإجابة' : L('Short Answer')}</option>
                                    <option value="essay">{isArLocale ? 'سؤال مقالي وشرح' : L('Essay Question')}</option>
                                    <option value="matching">{isArLocale ? 'توصيل ومطابقة' : L('Matching Exercise')}</option>
                                  </select>
                                </div>

                                <div className="flex items-center gap-2 text-xs">
                                  <span className="text-[#A7A7AD]">{isArLocale ? 'الدرجات:' : L('Marks:')}</span>
                                  <input
                      type="number"
                      min="1"
                      max="50"
                      aria-label={isArLocale ? 'درجات السؤال' : L('Question points')}
                      value={q.points || 1}
                                    onChange={(e) => {
                                      const pts = parseInt(e.target.value, 10) || 1;
                                      setSections((prev) =>
                                        prev.map((s) => ({
                                          ...s,
                                          questions: s.questions?.map((item) =>
                                            item.id === q.id ? { ...item, points: pts } : item
                                          ),
                                        }))
                                      );
                                    }}
                                    className={`w-12 px-1.5 py-0.5 rounded-[10px] border text-center font-bold outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] ${
                                      isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327] text-white' : 'bg-white border-[#232327] text-[#08080A]'
                                    }`}
                                  />
                                </div>
                              </div>

                              {/* Question Prompt */}
                              <p className="font-semibold text-[#1A1A1F] dark:text-[#D6D3CB] leading-relaxed">
                                {q.prompt}
                              </p>

                              {/* MCQ Options Display */}
                              {q.type === 'mcq' && q.options && q.options.length > 0 && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-xs text-[#6E6E75] dark:text-[#A7A7AD]">
                                  {q.options.map((opt, oIdx) => (
                                    <div key={oIdx} className="truncate">
                                      [   ] {opt}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Model Answer preview if present */}
                              {q.correctAnswer && (
                                <div className="text-xs text-[#C9A227] dark:text-[#E4C766] font-bold pt-1">
                                  {isArLocale ? `الإجابة المسجلة: ${q.correctAnswer}` : `Answer Key: ${q.correctAnswer}`}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-4 border-t border-[#232327] dark:border-[#232327]">
                <button
                  type="button"
                  onClick={() => setActiveStep(2)}
                  className={`w-full min-h-[48px] px-4 py-2.5 rounded-[12px] border text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95 ${
                    isDarkMode ? 'border-[#3A3A40] text-[#D6D3CB]' : 'border-[#C9A227] text-[#C9A227] bg-white'
                  }`}
                >
                  {isArLocale ? 'الرجوع للقوالب' : L('Back to Templates')}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveStep(4)}
                  disabled={sections.length === 0}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer shadow-sm disabled:opacity-50"
                >
                  <span>{isArLocale ? 'متابعة: التصدير والمعاينة النهائية' : L('Next: Export & Download')}</span>
                  <ChevronRight className={`w-4 h-4 ${isArLocale ? 'rotate-180' : ''}`} />
                </button>
              </div>
            </motion.div>
          )}

          {/* ═════════════════════════════════════════════════════════════════
              STEP 4: STUDIO EXPORT, WORD (.DOCX), PDF & HISTORY
             ═════════════════════════════════════════════════════════════════ */}
          {activeStep === 4 && (() => {
            // Honest gating (Esraa, Dec 2026): no "ready for export" with no content.
            const hasExportContent = rawContent.trim().length > 0 && metadata.title.trim().length > 0;
            if (!hasExportContent) {
              return (
                <motion.div key="step-4-empty" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="space-y-4">
                  <div className={`p-6 rounded-[16px] border text-center space-y-3 ${
                    isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327]' : 'bg-white border-[#232327] shadow-sm'
                  }`}>
                    <p className="text-sm font-black text-[#3A3A40] dark:text-[#D6D3CB]">
                      {isArLocale ? 'لا يوجد مستند جاهز للتصدير' : L('No document ready to export')}
                    </p>
                    <p className="text-xs text-[#6E6E75] dark:text-[#A7A7AD]">
                      {isArLocale ? 'العنوان والمحتوى مطلوبان في الخطوة الأولى.' : L('A title and content are required in Step 1.')}
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveStep(1)}
                      className="w-full min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer shadow-sm disabled:opacity-50"
                    >
                      {isArLocale ? 'الرجوع للخطوة الأولى' : L('Back to Step 1')}
                    </button>
                  </div>
                </motion.div>
              );
            }
            return (
            <motion.div
              key="step-4"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="space-y-4"
            >
              {/* Document Overview Summary Banner */}
              <div
                className={`p-6 sm:p-8 rounded-[16px] border shadow-sm ${
                  isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327] text-white' : 'bg-white border-[#232327] text-[#08080A]'
                }`}
              >
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <span className="text-xs font-black text-[#C9A227] dark:text-[#E4C766] uppercase tracking-wider">
                      {isArLocale ? 'جاهز للتصدير الأكاديمي' : L('Ready for Academic Export')}
                    </span>
                    <h2 className="text-xl sm:text-2xl font-black tracking-tight">{metadata.title}</h2>
                    <p className="text-xs text-[#6E6E75] dark:text-[#A7A7AD]">
                      {metadata.subtitle || metadata.subject} • {metadata.author} • {metadata.gradeLevel}
                    </p>
                  </div>

                  <div data-testid="book-export-controls" className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleDownloadDocx}
                      disabled={isGeneratingDocx}
                      className="px-5 py-3 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white font-black text-xs uppercase tracking-wider shadow-md flex items-center gap-2 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                    >
                      {isGeneratingDocx ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      <span>{isArLocale ? 'تنزيل ملف Word (.docx)' : L('Download Word (.docx)')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handlePrintPdf}
                      className={`px-4 py-3 rounded-[12px] border font-bold text-xs flex items-center gap-2 active:scale-95 transition-all cursor-pointer ${
                        isDarkMode
                          ? 'bg-rafiqi-surface-dark border-[#232327] text-[#D6D3CB] hover:text-white'
                          : 'bg-[#F4F1EA] border-[#232327] text-[#1A1A1F] hover:text-[#08080A]'
                      }`}
                    >
                      <Printer className="w-4 h-4" />
                      <span>{isArLocale ? 'طباعة / حفظ PDF' : L('Print / Save PDF')}</span>
                    </button>
                  </div>
                </div>

                {/* Document Properties Review Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-6 mt-6 border-t border-[#232327] dark:border-[#232327] text-xs">
                  <div>
                    <span className="text-[#A7A7AD] block text-xs">{isArLocale ? 'نوع القالب:' : L('Template:')}</span>
                    <span className="font-bold">{isArLocale ? TEMPLATE_PRESETS[metadata.template].labelAr : TEMPLATE_PRESETS[metadata.template].labelEn}</span>
                  </div>
                  <div>
                    <span className="text-[#A7A7AD] block text-xs">{isArLocale ? 'الأبواب والأقسام:' : L('Sections:')}</span>
                    <span className="font-bold">{stats.sectionsCount} {isArLocale ? 'أقسام' : L('sections')}</span>
                  </div>
                  <div>
                    <span className="text-[#A7A7AD] block text-xs">{isArLocale ? 'بنك الأسئلة:' : L('Questions:')}</span>
                    <span className="font-bold">{stats.questionsCount} {isArLocale ? 'سؤال' : L('questions')}</span>
                  </div>
                  <div>
                    <span className="text-[#A7A7AD] block text-xs">{isArLocale ? 'مساحات الحل:' : L('Answer Spaces:')}</span>
                    <span className="font-bold">
                      {metadata.answerSpaceStyle === 'dots'
                        ? isArLocale ? 'نقاط' : L('Dots')
                        : metadata.answerSpaceStyle === 'lines'
                        ? isArLocale ? 'أسطر مسطرة' : L('Ruled')
                        : metadata.answerSpaceStyle === 'box'
                        ? isArLocale ? 'صندوق حل' : 'Box'
                        : isArLocale ? 'بدون' : L('None')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Accessible Document Content Inspector (Screen-Reader Friendly) */}
              <div
                data-testid="before-after-preview"
                className={`p-6 rounded-[16px] border space-y-4 ${
                  isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327]' : 'bg-white border-[#232327] shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[#C9A227] dark:text-[#E4C766] font-bold text-xs sm:text-sm">
                    <Eye className="w-4 h-4" />
                    <span>{isArLocale ? 'مراجعة هيكل المستند والمحتوى الفعلي' : L('Document Content Inspector')}</span>
                  </div>
                  <span className="text-xs text-[#A7A7AD]">
                    {stats.sectionsCount > 0
                      ? (isArLocale ? 'قراءة متسقة بالكامل لقارئات الشاشة' : L('Accessible reading order verified'))
                      : (isArLocale ? 'أضف محتوى عشان نتحقق من ترتيب القراءة' : L('Add content to check the reading order'))}
                  </span>
                </div>

                <div
                  className={`p-4 rounded-[16px] border max-h-[380px] overflow-y-auto custom-scrollbar text-xs leading-relaxed space-y-4 ${
                    isDarkMode ? 'bg-rafiqi-bg-dark border-[#232327]' : 'bg-[#F4F1EA] border-[#232327]'
                  }`}
                >
                  {sections.map((sec, idx) => (
                    <article key={idx} className="space-y-1.5">
                      <h3 className="font-black text-sm text-[#C9A227] dark:text-[#E4C766]">
                        {sec.title}
                      </h3>
                      {sec.content.map((p, pIdx) => (
                        <p key={pIdx} className="text-[#3A3A40] dark:text-[#D6D3CB]">
                          {p}
                        </p>
                      ))}
                      {sec.questions && sec.questions.length > 0 && (
                        <div className="p-2.5 rounded-[12px] bg-[#C9A227]/5 border border-[#C9A227]/20 space-y-1 my-2">
                          <span className="font-bold text-xs text-[#C9A227] dark:text-[#E4C766] uppercase">
                            {isArLocale ? `[ ${sec.questions.length} أسئلة مصنفة في هذا الباب ]` : `[ ${sec.questions.length} Questions ]`}
                          </span>
                          {sec.questions.map((q, qIndex) => (
                            <div key={qIndex} className="text-xs font-medium">
                              • <b>{isArLocale ? `س ${qIndex + 1}:` : `Q ${qIndex + 1}:`}</b> {q.prompt}
                            </div>
                          ))}
                        </div>
                      )}
                    </article>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveStep(3)}
                    className={`w-full min-h-[48px] px-4 py-2.5 rounded-[12px] border text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95 ${
                      isDarkMode ? 'border-[#3A3A40] text-[#D6D3CB]' : 'border-[#C9A227] text-[#C9A227] bg-white'
                    }`}
                  >
                    {isArLocale ? 'الرجوع للهيكل' : L('Back to Outline')}
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadDocx}
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer shadow-sm"
                  >
                    <Download className="w-4 h-4" />
                    <span>{isArLocale ? 'تحميل المستند الآن (.docx)' : L('Download Document Now (.docx)')}</span>
                  </button>
                </div>
              </div>
            </motion.div>
            );
          })()}

        </div>
      </div>

      {/* ── SAVED DOCUMENT HISTORY MODAL ── */}
      {showHistoryModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isArLocale ? 'أرشيف الكتب والمستندات السابقة' : L('Book Studio History')}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            className={`max-w-2xl w-full max-h-[85vh] rounded-[16px] border flex flex-col overflow-hidden shadow-2xl ${
              isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327] text-white' : 'bg-white border-[#232327] text-[#08080A]'
            }`}
          >
            <div className="p-4 sm:p-5 border-b border-[#232327] dark:border-[#232327] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-[#C9A227] dark:text-[#E4C766]" />
                <h3 className="font-black text-sm sm:text-base">
                  {isArLocale ? 'أرشيف المستندات والكتب السابقة' : L('Saved Book Studio Documents')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="p-1.5 rounded-[12px] text-[#A7A7AD] hover:text-white transition-colors"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-2.5">
              {historyItems.length === 0 ? (
                <div className="text-center py-12 text-[#A7A7AD] text-xs">
                  {isArLocale ? 'لا توجد مستندات محفوظة حتى الآن.' : L('No saved documents in history.')}
                </div>
              ) : (
                historyItems.map((item) => (
                  <div
                    key={item.id}
                    className={`p-3.5 rounded-[16px] border flex items-center justify-between gap-3 transition-colors ${
                      isDarkMode ? 'bg-rafiqi-surface-dark border-[#232327] hover:border-[#C9A227]/60' : 'bg-[#F4F1EA] border-[#232327] hover:border-[#C9A227]/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <h4 className="font-bold text-xs sm:text-sm truncate">{item.title}</h4>
                      <p className="text-xs text-[#A7A7AD]">
                        {TEMPLATE_PRESETS[item.template]?.labelAr || item.template} • {item.wordCount} {isArLocale ? 'كلمة' : L('words')} • {item.questionsCount} {isArLocale ? 'سؤال' : L('questions')}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleReopenHistoryItem(item)}
                      className="px-3 py-1.5 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white font-bold text-xs shrink-0 active:scale-95 transition-all cursor-pointer"
                    >
                      {isArLocale ? 'فتح وتعديل' : L('Reopen')}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
