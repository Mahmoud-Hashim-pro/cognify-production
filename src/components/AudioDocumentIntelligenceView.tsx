/**
 * Rafiqi — Audio & Document Intelligence View (Phase 6)
 *
 * Dedicated accessible learning module belonging to the "Read & Learn" section.
 * Implements:
 * 1. Phase 6.1 — Lecture Intelligence (audio upload, transcription, synchronized transcript reader, grounded summaries, chapters & timestamps, Ask Your Lecture)
 * 2. Phase 6.2 — Document Reader (PDF, DOCX, EPUB real reading, scanned OCR detection, continuous reading, page/chapter nav, reading history)
 * 3. Phase 6.3 — Ask Your Content (grounded Q&A with page citations, definition extraction, question extraction, quiz generator, study notes)
 * 4. Phase 6.4 — Advanced Reading (accessible table reader cell-by-cell nav, math equation verbalizer, dictionary/translation, vocabulary assistant, Braille Unicode translation)
 */

import ListenButton from './ListenButton';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { readImageWithPrompt } from '../lib/visionRead';
import {
  FileText,
  Headphones,
  Sparkles,
  BookOpen,
  Volume2,
  VolumeX,
  Play,
  Pause,
  RotateCcw,
  SkipForward,
  SkipBack,
  HelpCircle,
  CheckCircle2,
  AlertTriangle,
  Upload,
  Download,
  Trash2,
  Copy,
  Search,
  BookMarked,
  Languages,
  Grid,
  Calculator,
  ArrowLeft,
  X,
  Check,
  RefreshCw,
  Eye,
  Sliders,
  Clock,
  ChevronRight,
  ChevronLeft,
  Edit3,
  Save,
  FileQuestion,
  ShieldCheck,
  Mic,
  Square,
  Lightbulb,
  Microscope,
  Camera,
  Link as LinkIcon,
} from 'lucide-react';
import HeaderMenu, { ToolSwitcherSlot } from './HeaderMenu';
import { ClampedNotice } from './ui/ClampedNotice';
import { UserProfile } from '../types';
import { localize, isArabicLocale, isFrenchLocale, L, LF } from '../lib/translations';
import { WordTracker, normalizeWsWithMap, type WordRange } from '../lib/wordHighlight';
import { speak, cancelSpeech, whenVoicesReady, splitTextForSpeech } from '../lib/tts';
import { toast } from './Toast';
import { BrandLogo } from './ui/BrandLogo';
import {
  validateLectureAudioFile,
  detectLectureChapters,
  askLectureQuestion,
  generateStructuredLectureSummary,
  extractTextFromEpub,
  saveDocumentReadingProgress,
  getDocumentReadingHistory,
  removeDocumentReadingHistoryItem,
  clearDocumentReadingHistory,
  askDocumentContent,
  generateContentQuiz,
  parseTableStructure,
  verbalizeMathExpression,
  convertTextToBrailleUnicode,
  saveVocabularyWord,
  getSavedVocabulary,
  removeVocabularyWord,
  markUncertainSpeech,
  updateTranscriptSegment,
  getSegmentPlaybackRange,
  updateLectureChapter,
  getChapterAnnouncement,
  generateStudyNotes,
  lookupVocabularyTerm,
  LectureChapter,
  SmartLectureSummary,
  DocumentReadingHistoryItem,
  GeneratedQuiz,
  ParsedTableData,
  VocabularyWordItem,
  StructuredStudyNotes,
  CLOUD_PROCESSING_PRIVACY_NOTICE_AR,
  CLOUD_PROCESSING_PRIVACY_NOTICE_EN,
  canDecodeAudioFile,
} from '../lib/audioDocumentIntelligenceEngine';
import {
  validateUploadFile,
  extractTextFromPdf,
  extractTextFromDocx,
  extractTextFromTxt,
  formatBytes,
  AudioTranscriptSegment,
} from '../lib/documentExtractor';
import { transcribeAudioLecture } from '../lib/audioTranscriptionEngine';
import { downloadNativeDocx } from '../lib/docxExport';
import { takePendingSharedFile } from '../lib/shareTarget';
import { ocrScannedPdf, bookResumeKey, type OcrPageResult } from '../lib/onDeviceOcr';
import { saveScannedPage, getScannedPages, listScannedBooks, deleteScannedBook, type ScannedBookMeta } from '../lib/scannedBookStore';
import { warmOfflineReader, checkOfflineReader, type OfflineReaderState } from '../lib/offlineReader';
import { loadReaderDisplay, saveReaderDisplay, readerTextStyle, readerThemeColors, READER_FONT_SIZES, type ReaderDisplay, type ReaderTheme } from '../lib/readerDisplay';
import { splitDirectionalLines, textDirection } from '../lib/textDirection';
import { cleanScannedBook } from '../lib/scannedTextCleaner';
import { saveDocumentFile, getDocumentFile, deleteDocumentFile, clearDocumentFiles } from '../lib/documentLibrary';

export type IntelligenceTab = 'lecture' | 'reader' | 'ask_content' | 'advanced';

interface AudioDocumentIntelligenceViewProps {
  profile: UserProfile;
  onNavigateBack?: () => void;
  onMenuClick?: () => void;
  isDarkMode?: boolean;
  toggleTheme?: () => void;
  /** Deep-linked tab from the route (#audio_document_intelligence/<tab>). */
  initialTab?: IntelligenceTab;
}

const textHasTableRows = (text: string): boolean =>
  text.split('\n').some((line) => line.includes('|') || line.includes('\t'));



// Some PDFs store Arabic as shaped presentation glyphs that speech engines cannot pronounce;
// fold them to normal letters. The same folded text is shown on screen, so highlight ranges
// always line up with what is spoken.
const foldForSpeech = (t: string): string => t.replace(/[\uFB50-\uFDFF\uFE70-\uFEFF]+/g, (m) => m.normalize('NFKC'));

export default function AudioDocumentIntelligenceView({
  profile,
  onNavigateBack,
  isDarkMode = true,
  initialTab,
}: AudioDocumentIntelligenceViewProps) {
  const isAr = isArabicLocale(profile.language);
  const [activeTab, setActiveTab] = useState<IntelligenceTab>(() =>
    initialTab && ['lecture', 'reader', 'ask_content', 'advanced'].includes(initialTab) ? initialTab : 'lecture'
  );
  const [announceText, setAnnounceText] = useState<string>('');

  // ─────────────────────────────────────────────────────────────
  // Phase 6.1 State: Lecture Intelligence
  // ─────────────────────────────────────────────────────────────
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioFileName, setAudioFileName] = useState<string>('');
  const [audioFormat, setAudioFormat] = useState<string>('');
  const [audioSizeFormatted, setAudioSizeFormatted] = useState<string>('');
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);
  const [transcriptionProgress, setTranscriptionProgress] = useState<number>(0);
  const [transcriptionStatusMsg, setTranscriptionStatusMsg] = useState<string>('');
  const [transcript, setTranscript] = useState<string>('');
  const [segments, setSegments] = useState<AudioTranscriptSegment[]>([]);
  // Live lecture recording (ported from the removed Document Studio, Esraa 49719265)
  const [isRecordingLecture, setIsRecordingLecture] = useState(false);
  const [lectureRecordSeconds, setLectureRecordSeconds] = useState(0);
  const lectureRecorderRef = useRef<MediaRecorder | null>(null);
  const lectureRecordStreamRef = useRef<MediaStream | null>(null);
  const lectureChunksRef = useRef<Blob[]>([]);
  const lectureRecordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Language the generated study summary is written in (ar/en/fr), independent of UI language
  const [summaryLang, setSummaryLang] = useState<'ar' | 'en' | 'fr'>(profile?.language === 'English' ? 'en' : profile?.language === 'French' ? 'fr' : 'ar');
  const [activeSegmentIndex, setActiveSegmentIndex] = useState<number>(0);
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [speechRate, setSpeechRate] = useState<number>(1.0);
  const [lectureChapters, setLectureChapters] = useState<LectureChapter[]>([]);
  const [lectureSummary, setLectureSummary] = useState<SmartLectureSummary | null>(null);
  const [isGeneratingSummary, setIsGeneratingSummary] = useState<boolean>(false);
  const [lectureQuestion, setLectureQuestion] = useState<string>('');
  const [lectureAnswer, setLectureAnswer] = useState<{
    answer: string;
    isFound: boolean;
    timestamp?: string;
  } | null>(null);
  const [isAskingLecture, setIsAskingLecture] = useState<boolean>(false);

  // ─────────────────────────────────────────────────────────────
  // Phase 6.2 State: Document Reader
  // ─────────────────────────────────────────────────────────────
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docTitle, setDocTitle] = useState<string>('');
  const [docType, setDocType] = useState<'pdf' | 'docx' | 'epub' | 'txt'>('pdf');
  const [docText, setDocText] = useState<string>('');
  const [docPages, setDocPages] = useState<{ pageNum: number; text: string; isScanned?: boolean }[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [currentParagraph, setCurrentParagraph] = useState<number>(0);
  const [isDocScanned, setIsDocScanned] = useState<boolean>(false);
  // Scanned pages: the PDF bytes are kept in memory so the page images can be
  // read by the model when the user asks for it. Nothing is sent automatically.
  const [docPdfBase64, setDocPdfBase64] = useState<string | null>(null);
  const [pdfOcrStatus, setPdfOcrStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [pdfOcrNote, setPdfOcrNote] = useState<string | null>(null);
  const OCR_PAGE_CAP = 20;

  const arrayBufferToBase64 = (buffer: ArrayBuffer): string => {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)) as unknown as number[]);
    }
    return btoa(binary);
  };

  // Local copy key of the document currently open (see documentLibrary).
  const currentFileKeyRef = useRef<string | null>(null);
  // Word count of the open document, kept so page saves don't re-count a long book.
  const docWordCountRef = useRef(0);

  // ── Free on-device OCR for long scanned books ──
  // No paid API and no network: Tesseract runs in the browser with bundled
  // Arabic + English data. Pages with low confidence are marked, not trusted.
  const [localOcrStatus, setLocalOcrStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [localOcrNote, setLocalOcrNote] = useState<string>('');
  const localOcrAbortRef = useRef<AbortController | null>(null);

  const [scannedBooks, setScannedBooks] = useState<ScannedBookMeta[]>([]);
  const refreshScannedBooks = () => {
    listScannedBooks().then(setScannedBooks).catch(() => setScannedBooks([]));
  };
  useEffect(() => { refreshScannedBooks(); }, []);

  const [readerDisplay, setReaderDisplay] = useState<ReaderDisplay>(() => loadReaderDisplay());
  const updateReaderDisplay = (next: ReaderDisplay) => {
    setReaderDisplay(next);
    saveReaderDisplay(next);
  };
  const readerColors = readerThemeColors(readerDisplay.theme);

  const [offlineReader, setOfflineReader] = useState<OfflineReaderState>('unsupported');
  useEffect(() => {
    let cancelled = false;
    const apply = (st: OfflineReaderState) => { if (!cancelled) setOfflineReader(st); };
    void checkOfflineReader().then(apply);
    // Let the page settle first, then fetch the offline pieces once.
    const timer = window.setTimeout(() => {
      void warmOfflineReader().then(apply);
    }, 4000);
    // The line used to say «لسه بنجهّز القارئ للعمل بدون إنترنت» for the whole
    // first session even after the files were stored, because the service
    // worker only takes control of the page after the first load and the state
    // was never read again. Read it again when the worker takes control, and
    // once every ten seconds until it is really ready.
    const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
    const onController = () => { void warmOfflineReader().then(apply); };
    sw?.addEventListener?.('controllerchange', onController);
    let ticks = 0;
    const recheck = window.setInterval(() => {
      ticks += 1;
      if (ticks > 12) { window.clearInterval(recheck); return; }
      void checkOfflineReader().then((st) => {
        apply(st);
        if (st === 'ready') window.clearInterval(recheck);
      });
    }, 10000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearInterval(recheck);
      sw?.removeEventListener?.('controllerchange', onController);
    };
  }, []);

  // Shows OCR pages in the reader. Text is cleaned (page numbers, repeated
  // headers, broken lines) before it is read; the raw OCR stays in storage.
  const showOcrPages = (pages: OcrPageResult[]) => {
    const sorted = [...pages].sort((a, b) => a.page - b.page);
    const cleaned = cleanScannedBook(sorted).pages;
    setDocPages(sorted.map((p, i) => ({
      pageNum: p.page,
      text: p.lowConfidence
        ? `${isAr ? '[ثقة منخفضة: قد يكون فيه أخطاء في القراءة]' : '[Low confidence: this page may contain reading errors]'}\n${cleaned[i].text}`
        : cleaned[i].text,
      isScanned: false,
    })));
    setDocText(cleaned.map((p) => p.text).join('\n\n'));
    setIsDocScanned(false);
  };

  const openScannedBook = async (book: ScannedBookMeta) => {
    try {
      const pages = await getScannedPages(book.key);
      if (pages.length === 0) throw new Error('empty');
      showOcrPages(pages);
      setDocTitle(book.title);
      // Resume where she stopped last time, when a reading position was saved.
      const entry = getDocumentReadingHistory().find((h) => h.title === book.title);
      const resumePage = entry ? Math.min(Math.max(1, entry.lastPageNumber), pages.length) : 1;
      setCurrentPage(resumePage);
      const msg = resumePage > 1
        ? (isAr
          ? `تم فتح "${book.title}" عند صفحة ${resumePage}، مكان ما وقفت المرة اللي فاتت.`
          : L(`Opened "${book.title}" at page ${resumePage}, where you stopped last time.`))
        : (isAr
          ? `تم فتح "${book.title}": ${pages.length} صفحة من ${book.totalPages}.`
          : L(`Opened "${book.title}": ${pages.length} of ${book.totalPages} pages.`));
      toast.success(msg);
      announce(msg);
    } catch {
      const msg = isAr ? 'مقدرناش نفتح الكتاب ده من الجهاز.' : L('Could not open this book from the device.');
      toast.error(msg);
      announce(msg);
    }
  };

  const removeScannedBook = async (book: ScannedBookMeta) => {
    try {
      await deleteScannedBook(book.key);
      const msg = isAr ? `تم حذف "${book.title}" من الجهاز.` : L(`Deleted "${book.title}" from this device.`);
      toast.success(msg);
      announce(msg);
    } catch { /* keep the list as is */ }
    refreshScannedBooks();
  };

  const stopLocalOcr = () => {
    localOcrAbortRef.current?.abort();
    localOcrAbortRef.current = null;
    setLocalOcrStatus('idle');
    const msg = isAr ? 'وقفنا القراءة. الصفحات اللي خلصت محفوظة وهنكمل من بعدها لما ترجع.' : L('Reading stopped. Finished pages are saved and will resume from there.');
    setLocalOcrNote(msg);
    announce(msg);
  };

  // ── Multi-page camera scanning (free, on-device) ──
  // Each photo becomes a page in the reader. OCR runs on the device with the
  // same bundled Tesseract data, so a whole book can be photographed page by
  // page with no network and no cost.
  // ── Read a web link aloud (free: our own endpoint fetches the page) ──
  const [linkInput, setLinkInput] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkNote, setLinkNote] = useState('');

  const handleReadLink = async () => {
    if (linkBusy) return;
    const raw = linkInput.trim();
    if (!raw) return;
    setLinkBusy(true);
    const working = isAr ? 'بنجيب الصفحة ونجهز النص...' : L('Fetching the page and preparing the text...');
    setLinkNote(working);
    announce(working);
    const { readWebPage } = await import('../lib/webPageReader');
    const result = await readWebPage(raw);
    setLinkBusy(false);
    if (result.ok === false) {
      const messages: Record<string, { ar: string; en: string }> = {
        invalid_url: { ar: 'ده مش لينك صحيح. الصق لينك كامل يبدأ بـ https://', en: 'That is not a valid link. Paste a full address starting with https://' },
        blocked_host: { ar: 'اللينك ده بيشاور على عنوان داخلي مش مسموح.', en: 'That link points at a private address, which is not allowed.' },
        not_a_page: { ar: 'اللينك ده مش صفحة ويب (ممكن يكون ملف أو صورة).', en: 'That link is not a web page (it may be a file or an image).' },
        no_readable_text: { ar: 'الصفحة دي مفيهاش نص مقروء نقراه.', en: 'This page has no readable text.' },
        timeout: { ar: 'الصفحة خدت وقت طويل ومفتحتش. جرّب تاني.', en: 'The page took too long to load. Try again.' },
        unauthorized: { ar: 'محتاج تسجل دخول الأول عشان نقرا اللينكات.', en: 'You need to be signed in to read links.' },
        network: { ar: 'معرفناش نوصل للصفحة. اتأكد من الإنترنت وجرّب تاني.', en: 'Could not reach the page. Check your connection and try again.' },
        fetch_failed: { ar: 'الصفحة دي مش راضية تفتح. جرّب لينك تاني.', en: 'That page would not open. Try another link.' },
      };
      const m = messages[result.error] || messages.fetch_failed;
      const msg = isAr ? m.ar : L(m.en);
      setLinkNote(msg);
      announce(msg);
      return;
    }
    const page = result.page;
    const title = page.title || page.url;
    setDocTitle(title);
    setDocType('txt');
    setDocPages([{ pageNum: 1, text: page.text, isScanned: false }]);
    setDocText(page.text);
    setIsDocScanned(false);
    const done = isAr
      ? `الصفحة اتقرأت: ${title}. ${page.text.split(/\s+/).length} كلمة تقريبًا${page.truncated ? '، وأول جزء منها بس عشان الصفحة طويلة' : ''}. اضغط قراءة الصفحة صوتياً عشان تسمعها.`
      : L(`Page loaded: ${title}. About ${page.text.split(/\s+/).length} words${page.truncated ? ', first part only because the page is long' : ''}. Tap Read Page Aloud to listen.`);
    setLinkNote(done);
    announce(done);
  };



  const runLocalOcr = async () => {
    if (!docFile || localOcrStatus === 'running') return;
    const key = bookResumeKey(docFile);
    let resumeFrom = 1;
    let savedPages: OcrPageResult[] = [];
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.pages) && parsed.pages.length > 0) {
          savedPages = parsed.pages;
          resumeFrom = Math.max(...savedPages.map((p: OcrPageResult) => p.page)) + 1;
        }
      }
    } catch { /* ignore a broken record */ }
    try {
      const stored = await getScannedPages(key);
      if (stored.length > 0) {
        const byPage = new Map<number, OcrPageResult>();
        for (const p of savedPages) byPage.set(p.page, p);
        for (const p of stored) byPage.set(p.page, p);
        savedPages = [...byPage.values()].sort((a, b) => a.page - b.page);
        resumeFrom = Math.max(...savedPages.map((p) => p.page)) + 1;
      }
    } catch { /* the device store is unavailable: fall back to what we have */ }

    const controller = new AbortController();
    localOcrAbortRef.current = controller;
    setLocalOcrStatus('running');

    const collected: OcrPageResult[] = [...savedPages];
    if (savedPages.length > 0) {
      const resumeMsg = isAr
        ? `لقينا ${savedPages.length} صفحة مقروءة قبل كده، هنكمّل من صفحة ${resumeFrom}.`
        : L(`${savedPages.length} pages were already read; continuing from page ${resumeFrom}.`);
      announce(resumeMsg);
    }
    const startMsg = isAr
      ? 'جاري قراءة الكتاب على الجهاز. ده مجاني وبيشتغل من غير نت، بس بياخد وقت. الصفحات هتظهر واحدة واحدة.'
      : L('Reading the book on this device. Free and offline, but it takes a while. Pages appear as they finish.');
    setLocalOcrNote(startMsg);
    announce(startMsg);

    const renderPages = showOcrPages;
    if (savedPages.length > 0) renderPages(savedPages);

    try {
      const result = await ocrScannedPdf(docFile, {
        startPage: resumeFrom,
        signal: controller.signal,
        onPage: (page, totalPages) => {
          collected.push(page);
          renderPages(collected);
          void saveScannedPage(key, docTitle || docFile.name, totalPages, page).then(refreshScannedBooks).catch(() => { /* storage full or blocked */ });
          if (page.page % 5 === 0 || page.page === totalPages) {
            const progressMsg = isAr
              ? `تمت قراءة ${page.page} صفحة من ${totalPages}.`
              : L(`Read ${page.page} of ${totalPages} pages.`);
            setLocalOcrNote(progressMsg);
            announce(progressMsg);
          }
          if (page.page % 5 === 0) {
            try { localStorage.setItem(key, JSON.stringify({ pages: collected, savedAt: Date.now() })); } catch { /* storage full */ }
          }
        },
      });

      renderPages(collected);
      try { localStorage.removeItem(key); } catch { /* ignore */ }

      const lowCount = result.lowConfidencePages.length;
      const doneMsg = isAr
        ? `خلصنا ${collected.length} صفحة.${lowCount > 0 ? ` ${lowCount} صفحة ثقتها منخفضة ومعلّمة في النص.` : ''}`
        : L(`Finished ${collected.length} pages.${lowCount > 0 ? ` ${lowCount} pages have low confidence and are marked in the text.` : ''}`);
      setLocalOcrNote(doneMsg);
      announce(doneMsg);
      setLocalOcrStatus('done');
    } catch (err: any) {
      if (controller.signal.aborted) {
        setLocalOcrStatus('idle');
        return;
      }
      // A step of the read took longer than its bound (see onDeviceOcr). Say
      // that, instead of leaving the button on «جاري القراءة على الجهاز» for ever.
      const timedOut = err?.name === 'OcrTimeoutError';
      const failMsg = timedOut
        ? (isAr
            ? 'قارئ الجهاز وقف من غير نتيجة: الملف خد وقت أطول من المسموح على الجهاز ده. الصفحات اللي خلصت محفوظة. جرّبي تاني، أو استخدمي القراءة بالذكاء الاصطناعي لو الملف أقل من ٣ ميجا.'
            : L('On-device reading stopped without a result: the file took longer than the device allows. Finished pages are saved. Try again, or use AI reading if the file is under 3 MB.'))
        : (isAr
            ? 'القراءة على الجهاز وقفت. الصفحات اللي خلصت محفوظة، وتقدري تجربي تاني وهنكمل من بعدها.'
            : L('On-device reading stopped. Finished pages are saved; try again and it will continue from there.'));
      setLocalOcrNote(failMsg);
      announce(failMsg);
      setLocalOcrStatus('error');
      try { localStorage.setItem(key, JSON.stringify({ pages: collected, savedAt: Date.now() })); } catch { /* ignore */ }
    } finally {
      localOcrAbortRef.current = null;
    }
  };

  const runPdfOcr = async () => {
    if (!docPdfBase64) {
      const msg = isAr
        ? 'الملف أكبر من الحد المسموح للقراءة بالذكاء الاصطناعي (٣ ميجابايت). جرّب ملفاً أصغر أو صور الصفحات.'
        : L('This file is larger than the limit for AI reading (3 MB). Try a smaller file or photograph the pages.');
      setPdfOcrNote(msg);
      setPdfOcrStatus('error');
      announce(msg);
      return;
    }

    setPdfOcrStatus('running');
    setPdfOcrNote(isAr ? 'جاري قراءة صفحات المستند...' : L('Reading the document pages...'));

    const cap = Math.min(docPages.length || OCR_PAGE_CAP, OCR_PAGE_CAP);
    const result = await readImageWithPrompt(
      docPdfBase64,
      [
        'Transcribe the readable text of this document verbatim, page by page.',
        `Only pages 1 to ${cap}.`,
        "Start each page with a line exactly like '--- page 1 ---'.",
        'Do not translate, summarise, explain or invent anything.',
        "If a page has no readable text, write its page marker and then '[no readable text]'.",
      ].join(' '),
      'application/pdf'
    );

    if (!result.ok) {
      const msg =
        result.reason === 'too-large'
          ? (isAr ? 'الملف كبير على القراءة. جرّب ملفاً أصغر.' : L('The file is too large to read. Try a smaller one.'))
          : (isAr ? 'تعذرت قراءة المستند دلوقتي. جرّب تاني.' : L('Could not read the document right now. Try again.'));
      setPdfOcrStatus('error');
      setPdfOcrNote(msg);
      announce(msg);
      return;
    }

    const raw = String(result.text || '');
    const parts = raw.split(/---\s*page\s*(\d+)\s*---/i);
    const byPage: Record<number, string> = {};
    for (let i = 1; i < parts.length; i += 2) {
      const pageNum = Number(parts[i]);
      const text = (parts[i + 1] || '').trim();
      if (pageNum && text) byPage[pageNum] = text;
    }

    const hasText = Object.keys(byPage).length > 0;
    if (!hasText) {
      setPdfOcrStatus('error');
      setPdfOcrNote(
        isAr
          ? 'الموديل مقالش إنه قرأ نص في المستند. الأداة مش هتخترع نص: جرّب ملفاً أوضح أو صوّر الصفحة.'
          : L('The model did not report any readable text. The tool will not invent text: try a clearer file or photograph the page.')
      );
      return;
    }

    setDocPages((prev) =>
      prev.map((page) => {
        const ocrText = byPage[page.pageNum];
        if (!ocrText || ocrText.includes('[no readable text]')) return page;
        return { ...page, text: ocrText, isScanned: false };
      })
    );
    setDocText((prev) => {
      const merged = docPages
        .map((page) => byPage[page.pageNum] || page.text || '')
        .filter(Boolean)
        .join('\n\n');
      return merged || prev;
    });
    setIsDocScanned(false);
    setPdfOcrStatus('done');
    const doneMsg = isAr
      ? `تمت قراءة ${Object.keys(byPage).length} صفحات بالذكاء الاصطناعي. راجع النص قبل الاعتماد عليه.`
      : L(`Read ${Object.keys(byPage).length} pages with AI. Check the text before relying on it.`);
    setPdfOcrNote(doneMsg);
    announce(doneMsg);
  };
  const [readingHistory, setReadingHistory] = useState<DocumentReadingHistoryItem[]>([]);
  const [isReadingDocAloud, setIsReadingDocAloud] = useState<boolean>(false);
  const [spokenWord, setSpokenWord] = useState<WordRange | null>(null);
  const [spokenPiece, setSpokenPiece] = useState<WordRange | null>(null);
  const [highlightMode, setHighlightMode] = useState<'word' | 'piece' | null>(null);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [readAloudError, setReadAloudError] = useState<string | null>(null);
  const readAloudRunRef = useRef(0);

  // ─────────────────────────────────────────────────────────────
  // Phase 6.3 State: Ask Your Content & Quizzes
  // ─────────────────────────────────────────────────────────────
  const [contentQuestion, setContentQuestion] = useState<string>('');
  const [contentAnswer, setContentAnswer] = useState<{
    answer: string;
    isFound: boolean;
    citationPage?: number;
  } | null>(null);
  const [isAskingContent, setIsAskingContent] = useState<boolean>(false);
  const [quizDifficulty, setQuizDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [quizQuestionCount, setQuizQuestionCount] = useState<number>(3);
  const [generatedQuiz, setGeneratedQuiz] = useState<GeneratedQuiz | null>(null);
  const [isGeneratingQuiz, setIsGeneratingQuiz] = useState<boolean>(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [savedNotes, setSavedNotes] = useState<string[]>([]);
  const [newNoteText, setNewNoteText] = useState<string>('');

  // ─────────────────────────────────────────────────────────────
  // Phase 6.4 State: Advanced Reading (Table, Math, Vocab, Braille)
  // ─────────────────────────────────────────────────────────────
  const [parsedTable, setParsedTable] = useState<ParsedTableData | null>(null);
  const [tableSelectedCell, setTableSelectedCell] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const [sampleMathText, setSampleMathText] = useState<string>('');
  const [verbalizedMath, setVerbalizedMath] = useState<string>('');
  const [lookupWord, setLookupWord] = useState<string>('');
  const [lookupResult, setLookupResult] = useState<{ word: string; definition: string; translation: string } | null>(null);
  const [savedVocabulary, setSavedVocabulary] = useState<VocabularyWordItem[]>([]);
  const [brailleInputText, setBrailleInputText] = useState<string>('');
  const [brailleOutput, setBrailleOutput] = useState<string>('');

  // Phase 7 State additions
  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);
  const [editingSegmentText, setEditingSegmentText] = useState<string>('');
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [editingChapterTitle, setEditingChapterTitle] = useState<string>('');
  const [readingConsent, setReadingConsent] = useState<boolean>(true);
  const [quizType, setQuizType] = useState<'all' | 'mcq' | 'true_false' | 'short_answer'>('all');
  const [shortAnswers, setShortAnswers] = useState<Record<string, string>>({});
  const [revealedShortAnswers, setRevealedShortAnswers] = useState<Record<string, boolean>>({});
  const [structuredNotes, setStructuredNotes] = useState<StructuredStudyNotes | null>(null);
  const [isGeneratingNotes, setIsGeneratingNotes] = useState<boolean>(false);
  const [isLookingUpVocab, setIsLookingUpVocab] = useState<boolean>(false);
  const [showPrivacyNotice, setShowPrivacyNotice] = useState<boolean>(false);

  // Audio file ref
  const audioInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);

  // Load reading history and vocabulary on mount
  useEffect(() => {
    setReadingHistory(getDocumentReadingHistory());
    setSavedVocabulary(getSavedVocabulary());
    setVerbalizedMath(verbalizeMathExpression(sampleMathText, isAr ? 'ar' : 'en'));
    setBrailleOutput(convertTextToBrailleUnicode(brailleInputText));
  }, []);

  // The table reader works on the document loaded in the Reader tab. With no
  // document it shows an honest empty state - no demo rows (Esraa, Dec 2026).
  const tableSourceIsDocument = Boolean((docText || '').trim());
  // AI reading sends the file to the model in one request, and the server
  // rejects anything over 3 MB. The bytes are only kept for a file that fits,
  // so this is also the honest answer to "can this file be read with AI?".
  const canReadScannedWithAi = Boolean(docPdfBase64);
  const documentHasTable = tableSourceIsDocument && textHasTableRows(docText);
  useEffect(() => {
    setParsedTable(tableSourceIsDocument ? parseTableStructure(docText, isAr ? 'ar' : 'en') : null);
    setTableSelectedCell({ row: 0, col: 0 });
  }, [docText, tableSourceIsDocument, isAr]);

  // Keyboard accessibility shortcuts: Space (Play/Pause), Escape (Stop speech), R (Replay)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (isPlayingAudio) {
          pauseOrStopAudio();
        } else if (segments.length > 0) {
          playSegment(activeSegmentIndex);
        } else if (docPages.length > 0) {
          readCurrentPageAloud();
        }
      } else if (e.key === 'Escape') {
        pauseOrStopAudio();
      } else if (e.key === 'r' || e.key === 'R') {
        if (segments.length > 0) {
          handleReplaySegment(activeSegmentIndex);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlayingAudio, segments, activeSegmentIndex, docPages, currentPage]);

  const announce = (text: string) => {
    setAnnounceText(text);
  };

  // ─────────────────────────────────────────────────────────────
  // Phase 6.1 Handlers: Lecture Intelligence
  // ─────────────────────────────────────────────────────────────
  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    acceptLectureAudioFile(file);
  };

  const acceptLectureAudioFile = (file: File) => {
    const validation = validateLectureAudioFile(file);
    if (!validation.valid) {
      // A rejection has to arrive in the language the app is in. The English
      // sentence carries the file name, so the French dictionary could never
      // match it and the message stayed English inside the French UI.
      const err = isAr
        ? validation.errorMessageAr
        : isFrenchLocale(profile.language)
        ? validation.errorMessageFr || L(validation.errorMessageEn)
        : L(validation.errorMessageEn);
      toast.error(err || 'Invalid audio file');
      announce(err || 'Invalid audio file');
      return;
    }

    setAudioFile(file);
    setAudioFileName(file.name);
    setAudioFormat(validation.format.toUpperCase());
    setAudioSizeFormatted(validation.sizeFormatted);
    setTranscript('');
    setSegments([]);
    setLectureChapters([]);
    setLectureSummary(null);
    setLectureAnswer(null);

    const msg = isAr
      ? `تم اختيار الملف الصوتي "${file.name}" بصيغة ${validation.format} وحجم ${validation.sizeFormatted}. جاهز للتفريغ.`
      : `Selected audio "${file.name}" (${validation.format}, ${validation.sizeFormatted}). Ready to transcribe.`;
    toast.success(msg);
    announce(msg);
  };

  // ── Live lecture recording → same validation + transcription pipeline as uploads ──
  const stopLectureRecordTimer = () => {
    if (lectureRecordTimerRef.current) {
      clearInterval(lectureRecordTimerRef.current);
      lectureRecordTimerRef.current = null;
    }
  };

  const startLectureRecording = async () => {
    if (isRecordingLecture) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      lectureChunksRef.current = [];
      lectureRecordStreamRef.current = stream;
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) lectureChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        lectureRecordStreamRef.current = null;
        const blob = new Blob(lectureChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        lectureChunksRef.current = [];
        if (blob.size === 0) {
          const emptyMsg = isAr ? 'لم يتم التقاط أي صوت في التسجيل.' : L('No audio was captured in the recording.');
          toast.warning(emptyMsg);
          announce(emptyMsg);
          return;
        }
        const file = new File([blob], `lecture-recording-${Date.now()}.webm`, { type: blob.type || 'audio/webm' });
        acceptLectureAudioFile(file);
      };
      lectureRecorderRef.current = recorder;
      recorder.start(1000);
      setIsRecordingLecture(true);
      setLectureRecordSeconds(0);
      lectureRecordTimerRef.current = setInterval(() => setLectureRecordSeconds((s) => s + 1), 1000);
      const msg = isAr ? 'بدأ تسجيل المحاضرة. اضغط إيقاف التسجيل عند الانتهاء.' : L('Lecture recording started. Press stop when done.');
      announce(msg);
      speak(msg, isAr ? 'Arabic' : 'English');
    } catch (err: any) {
      const errMsg = isAr
        ? 'تعذر الوصول للميكروفون. اسمح بإذن الميكروفون أو ارفع ملفاً صوتياً بدلاً منه.'
        : L('Microphone unavailable. Allow mic permission or upload an audio file instead.');
      toast.error(errMsg);
      announce(errMsg);
    }
  };

  const stopLectureRecording = () => {
    if (!isRecordingLecture) return;
    stopLectureRecordTimer();
    setIsRecordingLecture(false);
    try {
      lectureRecorderRef.current?.stop();
    } catch { /* recorder already stopped */ }
    lectureRecorderRef.current = null;
    const msg = isAr ? 'انتهى التسجيل. الملف جاهز للتفريغ الصوتي.' : L('Recording finished. Ready to transcribe.');
    announce(msg);
    speak(msg, isAr ? 'Arabic' : 'English');
  };

  useEffect(() => {
    return () => {
      stopLectureRecordTimer();
      try { lectureRecorderRef.current?.stop(); } catch { /* noop */ }
      lectureRecordStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // ── Word export of the transcript + study summary (ported from Document Studio) ──
  const handleExportLectureDocx = async () => {
    if (!transcript) {
      toast.warning(isAr ? 'يرجى تفريغ المحاضرة أولاً' : L('Please transcribe the lecture first'));
      return;
    }
    try {
      const summaryText = lectureSummary
        ? [
            lectureSummary.shortSummary,
            lectureSummary.detailedSummary,
            lectureSummary.mainIdeas.length > 0
              ? (summaryLang === 'ar' ? 'الأفكار الرئيسية:\n' : 'Main ideas:\n') + lectureSummary.mainIdeas.map((idea) => `- ${idea}`).join('\n')
              : '',
          ].filter(Boolean).join('\n\n')
        : (summaryLang === 'ar' ? 'تفريغ صوتي للمحاضرة' : 'Lecture transcript');
      await downloadNativeDocx({
        title: audioFileName || (summaryLang === 'ar' ? 'محاضرة' : 'Lecture'),
        summary: summaryText,
        fullText: transcript,
        lang: summaryLang,
        authorOrSource: 'Rafiqi',
        date: new Date().toISOString().slice(0, 10),
      });
      const msg = isAr ? 'تم تنزيل ملف Word للمحاضرة.' : L('Lecture Word document downloaded.');
      toast.success(msg);
      announce(msg);
    } catch (err: any) {
      toast.error(err?.message || (isAr ? 'تعذر تصدير ملف Word' : L('Could not export the Word document')));
    }
  };

  const startTranscription = async () => {
    if (!audioFile) {
      toast.warning(isAr ? 'يرجى اختيار ملف صوتي أولاً' : L('Please select an audio file first'));
      return;
    }

    // The extension passing is not the same as the bytes being audio. Check that
    // the file decodes before spending a transcription run on it, so a renamed
    // text file gets a clear refusal instead of a "Transcription complete!".
    const decodable = await canDecodeAudioFile(audioFile);
    if (!decodable) {
      const msg = isAr
        ? 'الملف ده مش ملف صوتي نقدر نقراه. اختار تسجيل MP3 أو WAV أو M4A بيشتغل على جهازك.'
        : isFrenchLocale(profile.language)
        ? "Ce fichier n'est pas un audio lisible. Choisissez un enregistrement MP3, WAV ou M4A qui se lit sur votre appareil."
        : 'That file is not audio we can read. Choose an MP3, WAV or M4A recording that plays on your device.';
      toast.error(msg);
      announce(msg);
      return;
    }

    setIsTranscribing(true);
    setTranscriptionProgress(10);
    setTranscriptionStatusMsg(isAr ? 'بدء معالجة التسجيل...' : L('Starting transcription...'));
    announce(isAr ? 'بدء التفريغ الصوتي للمحاضرة عبر Google Gemini...' : L('Transcribing lecture audio via Google Gemini...'));

    try {
      const result = await transcribeAudioLecture(audioFile, audioFile.name, {
        language: isAr ? 'ar' : 'en',
        profile,
        onProgress: (pct, msg) => {
          setTranscriptionProgress(pct);
          setTranscriptionStatusMsg(msg);
        },
      });

      const markedTranscript = markUncertainSpeech(result.transcript, isAr ? 'ar' : 'en');
      const markedSegments = result.segments.map((s) => ({
        ...s,
        text: markUncertainSpeech(s.text, isAr ? 'ar' : 'en'),
      }));

      setTranscript(markedTranscript);
      setSegments(markedSegments);
      setActiveSegmentIndex(0);

      // Extract chapters
      const chapters = detectLectureChapters(markedTranscript, markedSegments, isAr ? 'ar' : 'en');
      setLectureChapters(chapters);

      const successMsg = isAr
        ? `اكتمل التفريغ الصوتي بنجاح. تم استخراج ${markedSegments.length} فقرة زمنية و ${chapters.length} فصول مع تمييز المقاطع غير المفهومة بدقة.`
        : `Transcription complete! ${markedSegments.length} timestamped segments and ${chapters.length} chapters identified with uncertain speech marked.`;
      toast.success(successMsg);
      announce(successMsg);
      speak(successMsg, isAr ? 'Arabic' : 'English');
    } catch (err: any) {
      const errMsg = err.message || (isAr ? 'تعذر إتمام التفريغ الصوتي' : L('Transcription failed'));
      toast.error(errMsg);
      announce(errMsg);
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleResetAudio = () => {
    if (isRecordingLecture) stopLectureRecording();
    pauseOrStopAudio();
    setAudioFile(null);
    setAudioFileName('');
    setAudioFormat('');
    setAudioSizeFormatted('');
    setTranscript('');
    setSegments([]);
    setLectureChapters([]);
    setLectureSummary(null);
    setLectureAnswer(null);
    setIsTranscribing(false);
    const msg = isAr ? 'تم إلغاء الملف الصوتي وإعادة ضبط الجلسة.' : L('Audio cancelled and session reset.');
    toast.info(msg);
    announce(msg);
  };

  const handleEditSegment = (segmentId: string, currentText: string) => {
    setEditingSegmentId(segmentId);
    setEditingSegmentText(currentText);
  };

  const handleSaveSegment = (segmentId: string) => {
    const { segments: updatedSegs, fullTranscript } = updateTranscriptSegment(
      segments,
      segmentId,
      editingSegmentText
    );
    setSegments(updatedSegs);
    setTranscript(fullTranscript);
    setEditingSegmentId(null);
    const msg = isAr
      ? 'تم تحديث نص الفقرة بنجاح دون المساس بالتسجيل الأصلي.'
      : L('Segment transcript updated without altering audio.');
    toast.success(msg);
    announce(msg);
  };

  const handleReplaySegment = (index: number) => {
    const range = getSegmentPlaybackRange(segments, index, 2);
    playSegment(index);
    const msg = isAr
      ? `إعادة تشغيل الفقرة [${range.timestamp}] لمدة ${range.durationSeconds} ثانية.`
      : `Replaying segment [${range.timestamp}] for ${range.durationSeconds}s.`;
    announce(msg);
  };

  const handleSelectChapter = (chap: LectureChapter) => {
    const announcement = getChapterAnnouncement(chap, isAr ? 'ar' : 'en');
    announce(announcement);
    speak(announcement, isAr ? 'Arabic' : 'English');
    const matchingSegIdx = segments.findIndex((s) => s.seconds >= chap.startSeconds);
    if (matchingSegIdx !== -1) {
      playSegment(matchingSegIdx);
    }
  };

  const handleEditChapter = (chapterId: string, currentTitle: string) => {
    setEditingChapterId(chapterId);
    setEditingChapterTitle(currentTitle);
  };

  const handleSaveChapter = (chapterId: string) => {
    const updated = updateLectureChapter(lectureChapters, chapterId, { title: editingChapterTitle });
    setLectureChapters(updated);
    setEditingChapterId(null);
    const msg = isAr ? `تم تحديث عنوان الفصل إلى "${editingChapterTitle}".` : `Chapter renamed to "${editingChapterTitle}".`;
    toast.success(msg);
    announce(msg);
  };

  const handleGenerateStudyNotes = async () => {
    const source = transcript || docText;
    if (!source) {
      toast.warning(isAr ? 'يرجى توفير تفريغ محاضرة أو مستند أولاً' : L('Please provide lecture or document text first'));
      return;
    }
    setIsGeneratingNotes(true);
    setNotesError(null);
    setStructuredNotes(null);
    announce(isAr ? 'جارٍ توليد المذكرة الدراسية المنظمة...' : L('Generating structured study notes...'));
    try {
      const notes = await generateStudyNotes(source, isAr ? 'ar' : 'en', profile);
      setStructuredNotes(notes);
      const msg = isAr ? `تم إنشاء المذكرة الدراسية بعنوان "${notes.title}".` : `Study notes "${notes.title}" generated.`;
      toast.success(msg);
      announce(msg);
    } catch (e: any) {
      const m = e?.message || (isAr ? 'فشل إعداد المذكرة.' : L('Failed to generate study notes.'));
      setNotesError(m);
      toast.error(m);
      announce(m);
    } finally {
      setIsGeneratingNotes(false);
    }
  };

  const handleLookupWord = async () => {
    if (!lookupWord.trim()) return;
    setIsLookingUpVocab(true);
    announce(isAr ? `جارٍ البحث عن شرح "${lookupWord}"...` : `Looking up "${lookupWord}"...`);
    try {
      const item = await lookupVocabularyTerm(lookupWord, undefined, isAr ? 'ar' : 'en', profile);
      saveVocabularyWord(item);
      setSavedVocabulary(getSavedVocabulary());
      setLookupResult({
        word: item.word,
        definition: item.definition,
        translation: item.translation || '',
      });
      const msg = isAr
        ? `تم العثور على شرح "${item.word}" وإضافته إلى قاموس مفرداتك المحفوظة.`
        : `Definition found for "${item.word}" and saved to vocabulary.`;
      toast.success(msg);
      announce(msg);
      speak(`${item.word}: ${item.definition}`, isAr ? 'Arabic' : 'English');
    } catch (e: any) {
      toast.error(e.message || 'Lookup failed');
    } finally {
      setIsLookingUpVocab(false);
    }
  };

  const playSegment = (index: number) => {
    if (!segments[index]) return;
    setActiveSegmentIndex(index);
    setIsPlayingAudio(true);
    const seg = segments[index];
    const textToSpeak = `[${seg.timestamp}] ${seg.text}`;
    announce(textToSpeak);
    speak(seg.text, isAr ? 'Arabic' : 'English', {
      rate: speechRate,
      onEnd: () => {
        if (index < segments.length - 1) {
          playSegment(index + 1);
        } else {
          setIsPlayingAudio(false);
        }
      },
    });
  };

  const pauseOrStopAudio = () => {
    readAloudRunRef.current += 1;
    setIsReadingDocAloud(false);
    setSpokenWord(null);
    setSpokenPiece(null);
    setHighlightMode(null);
    cancelSpeech();
    setIsPlayingAudio(false);
    announce(isAr ? 'تم إيقاف القراءة الصوتية.' : L('Audio stopped.'));
  };

  const handleGenerateSummary = async () => {
    if (!transcript) {
      toast.warning(isAr ? 'يرجى تفريغ المحاضرة أولاً لتوليد الملخص' : L('Please transcribe the lecture first'));
      return;
    }

    setIsGeneratingSummary(true);
    announce(isAr ? 'جارٍ استخراج الملخص الذكي الموثق من نص المحاضرة...' : L('Generating structured lecture summary...'));

    try {
      const summary = await generateStructuredLectureSummary(transcript, summaryLang, profile);
      setLectureSummary(summary);
      const msg = isAr ? 'تم توليد الملخص الدراسي الشامل بنجاح.' : L('Study summary generated successfully.');
      toast.success(msg);
      announce(msg);
    } catch (err: any) {
      toast.error(err.message || 'Failed to generate summary');
    } finally {
      setIsGeneratingSummary(false);
    }
  };

  const handleAskLecture = async () => {
    if (!lectureQuestion.trim()) return;
    if (!transcript) {
      toast.warning(isAr ? 'يرجى تفريغ المحاضرة أولاً' : L('Please transcribe the lecture first'));
      return;
    }

    setIsAskingLecture(true);
    announce(isAr ? 'جارٍ البحث في نص المحاضرة والإجابة...' : L('Searching lecture transcript for answer...'));

    try {
      const res = await askLectureQuestion(transcript, lectureQuestion, segments, isAr ? 'ar' : 'en', profile);
      setLectureAnswer({
        answer: res.answer,
        isFound: res.isFoundInLecture,
        timestamp: res.timestampCitation,
      });
      announce(res.answer);
      speak(res.answer, isAr ? 'Arabic' : 'English', { rate: speechRate });
    } catch (err: any) {
      toast.error(err.message || 'Failed to answer question');
    } finally {
      setIsAskingLecture(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // Phase 6.2 Handlers: Document Reader
  // ─────────────────────────────────────────────────────────────
  // Reading history stores only the title and position, never the document text (privacy).
  // A tap jumps to the saved page if that document is open, otherwise asks to pick the file again.
  const pendingResumeRef = useRef<{ title: string; page: number } | null>(null);
  const resumeFromHistory = (item: DocumentReadingHistoryItem) => {
    if (docPages.length > 0 && docTitle === item.title) {
      const page = Math.min(Math.max(1, item.lastPageNumber), docPages.length);
      setCurrentPage(page);
      const msg = isAr ? `تم الانتقال إلى صفحة ${page} من ${item.title}.` : L(`Moved to page ${page} of ${item.title}.`);
      toast.success(msg);
      announce(msg);
      return;
    }
    pendingResumeRef.current = { title: item.title, page: item.lastPageNumber };
    announce(isAr ? `بنفتح "${item.title}"...` : L(`Opening "${item.title}"...`));

    // Reopen the stored copy of the file if we kept one on this device.
    void (async () => {
      let stored: File | null = null;
      if (item.fileKey) {
        try { stored = await getDocumentFile(item.fileKey); } catch { stored = null; }
      }
      if (stored) {
        pendingResumeRef.current = { title: item.title, page: item.lastPageNumber };
        await processDocFile(stored);
        return;
      }
      const msg = isAr
        ? `النسخة المحفوظة من "${item.title}" مش موجودة على الجهاز ده. اختاري نفس الملف من جديد وهنفتحه عند صفحة ${item.lastPageNumber}.`
        : L(`The saved copy of "${item.title}" is not on this device. Choose the same file again and it will open at page ${item.lastPageNumber}.`);
      toast.info(msg);
      announce(msg);
      docInputRef.current?.click();
    })();
  };

  useEffect(() => {
    const pending = pendingResumeRef.current;
    if (!pending || docPages.length === 0) return;
    pendingResumeRef.current = null;
    if (docTitle !== pending.title) {
      const msg = isAr
        ? 'الملف اللي اخترته مختلف عن اللي في السجل، فتحته من أول صفحة.'
        : L('The file you chose is different from the history entry, so it opened at page 1.');
      toast.info(msg);
      announce(msg);
      return;
    }
    const page = Math.min(Math.max(1, pending.page), docPages.length);
    setCurrentPage(page);
    const msg = isAr ? `تم فتح ${docTitle} عند صفحة ${page}.` : L(`Opened ${docTitle} at page ${page}.`);
    toast.success(msg);
    announce(msg);
  }, [docPages, docTitle]);

  // Save the page she is actually reading, so a history entry reopens there
  // instead of always landing on page 1.
  useEffect(() => {
    if (!readingConsent) return;
    if (!docTitle || docPages.length === 0) return;
    if (currentPage <= 1) return; // opening already saved page 1
    saveDocumentReadingProgress({
      id: `doc-${docTitle}`,
      title: docTitle,
      fileType: docType,
      lastPageNumber: currentPage,
      lastParagraphIndex: 0,
      lastOpenedTimestamp: Date.now(),
      progressPercentage: Math.round((currentPage / docPages.length) * 100),
      wordCount: docWordCountRef.current,
      fileKey: currentFileKeyRef.current || undefined,
    }, true);
    setReadingHistory(getDocumentReadingHistory());
  }, [currentPage, docPages.length, docTitle, docType, readingConsent]);

  const handleDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processDocFile(file);
  };

  // Opens a document shared into the app from another app (WhatsApp etc.).
  const processDocFile = async (file: File) => {
    const validation = validateUploadFile(file);
    if (!validation.valid) {
      const err = isAr ? validation.localizedMessage.ar : validation.localizedMessage.en;
      toast.error(err);
      announce(err);
      return;
    }

    setDocFile(file);
    setDocTitle(file.name);
    // Start from a clean slate. The previous document's pages used to stay on
    // screen under the new file's name until extraction finished, and the
    // reading-history entry for the new file recorded the page the old file was
    // on (a Word file showed «صفحة 60» because the PDF before it was on page 60).
    setDocPages([]);
    setCurrentPage(1);
    setIsDocScanned(false);
    setDocPdfBase64(null);
    setPdfOcrStatus('idle');
    setPdfOcrNote(null);
    localOcrAbortRef.current?.abort();
    localOcrAbortRef.current = null;
    setLocalOcrStatus('idle');
    setLocalOcrNote('');
    announce(isAr ? `جارٍ قراءة المستند "${file.name}"...` : LF('Reading document "{name}"...', { name: file.name }));

    // Keep a local copy of the file (this device only) so the reading-history
    // entry can reopen it later, but only when the user allowed remembering.
    currentFileKeyRef.current = null;
    if (readingConsent) {
      try {
        currentFileKeyRef.current = await saveDocumentFile(file);
      } catch { /* storage unavailable: history will ask for the file again */ }
    }

    const arrayBuf = await file.arrayBuffer();

    if (file.name.toLowerCase().endsWith('.epub')) {
      setDocType('epub');
      const epubRes = await extractTextFromEpub(arrayBuf);
      if (epubRes.valid) {
        setDocText(epubRes.fullText);
        const pages = epubRes.chapters.map((ch, idx) => {
          // A chapter's heading is often repeated as the first line of its own text,
          // and the reader already announces the chapter title, so drop the repeat.
          let text = ch.content || '';
          const lines = text.split('\n');
          let first = -1;
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].trim()) { first = i; break; }
          }
          if (first >= 0) {
            const head = lines[first].trim();
            const next = lines.slice(first + 1).find((l) => l.trim());
            if (next && next.trim() === head) {
              text = lines.filter((_, i) => i !== first).join('\n');
            }
          }
          return { pageNum: idx + 1, text };
        });
        setDocPages(pages);
        setCurrentPage(1);
        setIsDocScanned(false);
        docWordCountRef.current = epubRes.wordCount;

        // Save reading history with user consent
        saveDocumentReadingProgress({
          id: `doc-${Date.now()}`,
          title: file.name,
          fileType: 'epub',
          lastPageNumber: 1,
          lastParagraphIndex: 0,
          lastOpenedTimestamp: Date.now(),
          progressPercentage: 0,
          wordCount: epubRes.wordCount,
          fileKey: currentFileKeyRef.current || undefined,
        }, readingConsent);
        setReadingHistory(getDocumentReadingHistory());

        const msg = isAr
          ? `تم فتح كتاب EPUB بنجاح: ${epubRes.chapterCount} فصول و ${epubRes.wordCount} كلمة.`
          : isFrenchLocale(profile.language)
          ? `Livre EPUB ouvert : ${epubRes.chapterCount} ${epubRes.chapterCount === 1 ? 'chapitre' : 'chapitres'} et ${epubRes.wordCount} ${epubRes.wordCount === 1 ? 'mot' : 'mots'}.`
          : `EPUB opened successfully: ${epubRes.chapterCount} ${epubRes.chapterCount === 1 ? 'chapter' : 'chapters'}, ${epubRes.wordCount} ${epubRes.wordCount === 1 ? 'word' : 'words'}.`;
        toast.success(msg);
        announce(msg);
      } else {
        toast.error(epubRes.error || 'EPUB parsing failed');
      }
    } else if (file.name.toLowerCase().endsWith('.docx')) {
      setDocType('docx');
      const docxRes = await extractTextFromDocx(arrayBuf);
      if (docxRes.valid) {
        setDocText(docxRes.text);
        const pages = [{ pageNum: 1, text: docxRes.text }];
        setDocPages(pages);
        setCurrentPage(1);
        setIsDocScanned(false);
        docWordCountRef.current = docxRes.wordCount;

        saveDocumentReadingProgress({
          id: `doc-${Date.now()}`,
          title: file.name,
          fileType: 'docx',
          lastPageNumber: 1,
          lastParagraphIndex: 0,
          lastOpenedTimestamp: Date.now(),
          progressPercentage: 0,
          wordCount: docxRes.wordCount,
          fileKey: currentFileKeyRef.current || undefined,
        }, readingConsent);
        setReadingHistory(getDocumentReadingHistory());

        const msg = isAr ? `تم فتح مستند Word بنجاح (${docxRes.wordCount} كلمة).` : `Word document opened (${docxRes.wordCount} words).`;
        toast.success(msg);
        announce(msg);
      }
    } else if (file.name.toLowerCase().endsWith('.pdf')) {
      setDocType('pdf');
      const pdfRes = await extractTextFromPdf(arrayBuf, (done, total) => {
        if (done % 5 === 0 || done === total) {
          announce(isAr ? `بنقرا الصفحة ${done} من ${total}...` : LF('Reading page {done} of {total}...', { done, total }));
        }
      });
      if (pdfRes.valid) {
        setDocText(pdfRes.text);
        setDocPages(pdfRes.pages);
        setCurrentPage(1);
        setIsDocScanned(pdfRes.isScanned);
        docWordCountRef.current = pdfRes.text.split(/\s+/).filter(Boolean).length;
        // Keep the bytes only when the model can take them (3 MB cap), so a
        // scanned document can be read on request.
        setDocPdfBase64(file.size <= 3 * 1024 * 1024 ? arrayBufferToBase64(arrayBuf) : null);
        setPdfOcrStatus('idle');
        setPdfOcrNote(null);

        saveDocumentReadingProgress({
          id: `doc-${Date.now()}`,
          title: file.name,
          fileType: 'pdf',
          lastPageNumber: 1,
          lastParagraphIndex: 0,
          lastOpenedTimestamp: Date.now(),
          progressPercentage: 0,
          wordCount: pdfRes.text.split(/\s+/).length,
          fileKey: currentFileKeyRef.current || undefined,
        }, readingConsent);
        setReadingHistory(getDocumentReadingHistory());

        if (pdfRes.isScanned) {
          const scanWarn = isAr
            ? 'المستند ده صور صفحات ممسوحة من غير نص. اضغط زرار "اقرأ صفحات المستند بالذكاء الاصطناعي" عشان يتقري.'
            : L('This document is scanned page images with no text. Tap "Read the scanned pages with AI" to have it read.');
          toast.warning(scanWarn);
          announce(scanWarn);
        } else {
          toast.success(isAr ? `تم فتح PDF بنجاح (${pdfRes.pages.length} صفحات).` : `PDF opened (${pdfRes.pages.length} pages).`);
        }
      } else {
        const unreadable = isAr
          ? 'مقدرناش نقرا المستند ده. جرّب ملف تاني أو تأكد إنه مش محمي بكلمة سر.'
          : L('We could not read this document. Try another file or check that it is not password protected.');
        toast.error(unreadable);
        announce(unreadable);
      }
    } else if (file.name.toLowerCase().endsWith('.txt') || file.name.toLowerCase().endsWith('.md')) {
      setDocType('txt');
      const txtRes = extractTextFromTxt(await file.text());
      if (txtRes.valid && txtRes.text.trim().length > 0) {
        setDocText(txtRes.text);
        setDocPages([{ pageNum: 1, text: txtRes.text }]);
        setCurrentPage(1);
        setIsDocScanned(false);
        docWordCountRef.current = txtRes.wordCount;

        saveDocumentReadingProgress({
          id: `doc-${Date.now()}`,
          title: file.name,
          fileType: 'txt',
          lastPageNumber: 1,
          lastParagraphIndex: 0,
          lastOpenedTimestamp: Date.now(),
          progressPercentage: 0,
          wordCount: txtRes.wordCount,
          fileKey: currentFileKeyRef.current || undefined,
        }, readingConsent);
        setReadingHistory(getDocumentReadingHistory());

        const msg = isAr
          ? `تم فتح الملف النصي بنجاح (${txtRes.wordCount} كلمة).`
          : L(`Text file opened (${txtRes.wordCount} words).`);
        toast.success(msg);
        announce(msg);
      } else {
        const emptyMsg = isAr
          ? 'الملف النصي فاضي أو مش مقروء. جرّب ملف تاني.'
          : L('The text file is empty or unreadable. Try another file.');
        toast.error(emptyMsg);
        announce(emptyMsg);
        setDocText('');
        setDocPages([]);
      }
    }
  };

  // A file shared into the app (share sheet) is handed over once on mount.
  useEffect(() => {
    const shared = takePendingSharedFile();
    if (shared) {
      void processDocFile(shared);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const readPageAloud = (pageNum: number, pages: { pageNum: number; text: string; isScanned?: boolean }[] = docPages) => {
    const page = pages[pageNum - 1];
    if (!page) return;

    const text = (page.text || '').trim();
    if (!text) {
      // A scanned page has no extracted text, so speech would be a silent no-op.
      const emptyMsg = isAr
        ? 'الصفحة دي صورة ممسوحة من غير نص. اضغط زرار "اقرأ صفحات المستند بالذكاء الاصطناعي" الأول، وبعدها اضغط قراءة الصفحة.'
        : L('This page is a scanned image with no text. Tap "Read the scanned pages with AI" first, then tap Read Page Aloud.');
      toast.warning(emptyMsg);
      announce(emptyMsg);
      setIsReadingDocAloud(false);
      try {
        const el = document.querySelector<HTMLButtonElement>('[data-testid="pdf-ocr-run"]');
        el?.scrollIntoView({ block: 'center' });
        el?.focus();
      } catch {}
      return;
    }

    // Long pages are read in short pieces: Android Chrome silently drops or cuts
    // one long utterance, which looked like "Read Page Aloud does nothing".
    // Some PDFs store Arabic as shaped presentation glyphs that speech engines cannot pronounce; fold them to normal letters.
    const folded = foldForSpeech(text);
    // Pieces are located in the whitespace-normalized copy; the map converts their ranges
    // back to the text on screen so the highlight lands on the real letters.
    const { norm, map } = normalizeWsWithMap(folded);
    const pieces = splitTextForSpeech(norm);
    const pieceRanges: Array<WordRange | null> = [];
    let cursor = 0;
    for (const pc of pieces) {
      const idx = norm.indexOf(pc, cursor);
      if (idx < 0) {
        pieceRanges.push(null);
      } else {
        cursor = idx + pc.length;
        pieceRanges.push({ start: map[idx], end: map[idx + pc.length - 1] + 1 });
      }
    }
    setSpokenWord(null);
    setSpokenPiece(null);
    setHighlightMode(null);
    runSpeechPieces(pieces, text.slice(0, 100), isAr ? `قراءة الصفحة ${pageNum}: ` : `Reading Page ${pageNum}: `, {
      tracker: new WordTracker(norm),
      map,
      pieceRanges,
    });
  };

  const readCurrentPageAloud = () => readPageAloud(currentPage);

  // Speaks pieces one after another. Errors are shown only if nothing has started yet;
  // once speech has really started, a late hiccup just stops quietly with a short note.
  const runSpeechPieces = async (
    pieces: string[],
    announceText: string,
    announceHeader: string,
    highlight?: { tracker: WordTracker; map: number[]; pieceRanges: Array<WordRange | null> },
  ) => {
    const runId = ++readAloudRunRef.current;
    let started = false;
    // True once the voice reports a real word position. Many phone voices never do; then the
    // current sentence is marked instead, and the UI says which mode is active.
    let sawWord = false;
    setIsReadingDocAloud(true);
    setReadAloudError(null);
    setSpokenWord(null);
    setSpokenPiece(null);
    setHighlightMode(null);
    announce(announceHeader + announceText);

    const fail = (reason?: string) => {
      if (runId !== readAloudRunRef.current) return;
      readAloudRunRef.current += 1;
      setIsReadingDocAloud(false);
      let msg: string;
      if (reason === 'unsupported') {
        msg = isAr
          ? 'المتصفح ده مبيدعمش القراءة الصوتية. جرّب Chrome، أو اقرأ النص المكتوب تحت.'
          : L('This browser cannot read text aloud. Try Chrome, or read the text shown below.');
      } else if (started) {
        msg = isAr ? 'القراءة وقفت في النص. اضغط قراءة الصفحة تاني.' : L('Reading stopped partway. Tap Read Page Aloud again.');
      } else {
        msg = isAr
          ? 'مفيش صوت اشتغل. اتأكد إن مستوى صوت الوسائط مش صفر، وإن صوت عربي متثبت في إعدادات تحويل النص إلى كلام، وبعدين اضغط قراءة الصفحة تاني.'
          : L('No sound started. Check the media volume is up and a voice is installed in the phone Text-to-speech settings, then tap Read Page Aloud again.');
      }
      setReadAloudError(msg);
      toast.error(msg);
      announce(msg);
      setSpokenWord(null);
      setSpokenPiece(null);
      setHighlightMode(null);
    };

    // Phones often have no voice list at the first call; wait briefly for it.
    try { await whenVoicesReady(1500); } catch { /* ignore */ }

    const speakPiece = (i: number) => {
      if (runId !== readAloudRunRef.current) return;
      if (i >= pieces.length) {
        setIsReadingDocAloud(false);
        setSpokenWord(null);
        setSpokenPiece(null);
        setHighlightMode(null);
        return;
      }
      try {
        // Pick the voice language from the piece itself so mixed Arabic/English pages read correctly.
        const pieceLang = /[\u0600-\u06FF]/.test(pieces[i]) ? 'Arabic' : (/[A-Za-z]/.test(pieces[i]) ? 'English' : (isAr ? 'Arabic' : 'English'));
        speak(pieces[i], pieceLang, {
          rate: speechRate,
          onStart: () => {
            started = true;
            if (highlight && !sawWord) {
              setSpokenPiece(highlight.pieceRanges[i] ?? null);
              setHighlightMode('piece');
            }
          },
          onEnd: () => {
            started = true;
            if (highlight && !sawWord) setSpokenPiece(null);
            speakPiece(i + 1);
          },
          onError: fail,
          onBoundary: ({ charIndex, spokenText }) => {
            if (!highlight || runId !== readAloudRunRef.current) return;
            const r = highlight.tracker.next(spokenText, charIndex);
            if (r) {
              sawWord = true;
              setSpokenPiece(null);
              setSpokenWord({ start: highlight.map[r.start], end: highlight.map[r.end - 1] + 1 });
              setHighlightMode('word');
            }
          },
        });
      } catch {
        fail('synth-error');
      }
    };
    speakPiece(0);
  };

  // ─────────────────────────────────────────────────────────────
  // Phase 6.3 Handlers: Ask Your Content & Quizzes
  // ─────────────────────────────────────────────────────────────
  const handleAskContent = async () => {
    if (!contentQuestion.trim()) return;
    const source = docText || transcript;
    if (!source) {
      toast.warning(isAr ? 'يرجى تحميل مستند أو تفريغ محاضرة أولاً' : L('Please upload a document or lecture first'));
      return;
    }

    setIsAskingContent(true);
    announce(isAr ? 'جارٍ البحث في محتوى المستند...' : L('Searching document content...'));

    try {
      const res = await askDocumentContent(source, contentQuestion, docPages, isAr ? 'ar' : 'en', profile);
      setContentAnswer({
        answer: res.answer,
        isFound: res.isFound,
        citationPage: res.citationPage,
      });
      announce(res.answer);
      speak(res.answer, isAr ? 'Arabic' : 'English');
    } catch (err: any) {
      toast.error(err.message || 'Failed to search document');
    } finally {
      setIsAskingContent(false);
    }
  };

  const handleGenerateQuiz = async () => {
    const source = docText || transcript;
    if (!source) {
      toast.warning(isAr ? 'يرجى تحميل مستند أو تفريغ محاضرة أولاً' : L('Please upload content first'));
      return;
    }

    setIsGeneratingQuiz(true);
    setQuizError(null);
    setGeneratedQuiz(null);
    announce(isAr ? 'جارٍ توليد الاختبار الدراسي التفاعلي...' : L('Generating interactive quiz...'));

    try {
      const quiz = await generateContentQuiz(source, {
        count: quizQuestionCount,
        difficulty: quizDifficulty,
        type: quizType,
        lang: isAr ? 'ar' : 'en',
        profile,
      });
      setGeneratedQuiz(quiz);
      setQuizAnswers({});
      setShortAnswers({});
      setRevealedShortAnswers({});
      const msg = isAr ? `تم إنشاء الاختبار (${quiz.questions.length} أسئلة).` : `Quiz generated (${quiz.questions.length} questions).`;
      toast.success(msg);
      announce(msg);
    } catch (err: any) {
      const m = err?.message || (isAr ? 'فشل توليد الاختبار.' : L('Quiz generation failed.'));
      setQuizError(m);
      toast.error(m);
      announce(m);
    } finally {
      setIsGeneratingQuiz(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // Phase 6.4 Handlers: Advanced Reading
  // ─────────────────────────────────────────────────────────────
  const handleNavigateTableCell = (rowDelta: number, colDelta: number) => {
    if (!parsedTable) return;
    const newRow = Math.max(0, Math.min(parsedTable.rowCount - 1, tableSelectedCell.row + rowDelta));
    const newCol = Math.max(0, Math.min(parsedTable.colCount - 1, tableSelectedCell.col + colDelta));
    setTableSelectedCell({ row: newRow, col: newCol });

    const header = parsedTable.headers[newCol] || `عمود ${newCol + 1}`;
    const value = parsedTable.rows[newRow]?.[newCol] || (isAr ? 'فارغ' : L('Empty'));
    const cellAnnouncement = isAr
      ? `الصف ${newRow + 1}، ${header}: ${value}`
      : `Row ${newRow + 1}, ${header}: ${value}`;
    announce(cellAnnouncement);
    speak(cellAnnouncement, isAr ? 'Arabic' : 'English');
  };

  const handleVerbalizeMath = () => {
    const verbal = verbalizeMathExpression(sampleMathText, isAr ? 'ar' : 'en');
    setVerbalizedMath(verbal);
    announce(verbal);
    speak(verbal, isAr ? 'Arabic' : 'English');
  };

  const handleConvertBraille = (text: string) => {
    setBrailleInputText(text);
    const converted = convertTextToBrailleUnicode(text);
    setBrailleOutput(converted);
  };

  // The page text decides its own direction, per line, so English text is not
  // laid out right to left when the app language is Arabic (and the reverse).
  const readerPageText = docPages[currentPage - 1]?.text || '';
  const readerPageDisplay = useMemo(() => foldForSpeech(readerPageText), [readerPageText]);
  const readerPageDirection = useMemo(() => textDirection(readerPageDisplay), [readerPageDisplay]);
  const readerPageLines = useMemo(() => splitDirectionalLines(readerPageDisplay), [readerPageDisplay]);

  return (
    <div
      className={`rf-field-page w-full min-w-0 max-w-full overflow-x-hidden min-h-screen flex flex-col ${
        isDarkMode ? 'text-white' : 'tool-light text-white'
      }`}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* Hidden Live Region for Screen Readers */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {announceText}
      </div>

      {/* Top Header: back, title, tool switcher, "..." menu */}
      <header className="px-3 sm:px-4 py-2.5 border-b border-[#C9A227]/30 bg-transparent flex items-center gap-2">
        {onNavigateBack && (
          <button
            type="button"
            onClick={onNavigateBack}
            aria-label={isAr ? 'الرجوع للقائمة السابقة' : L('Navigate back')}
            className="min-h-[44px] min-w-[44px] p-2.5 rounded-[12px] bg-[#1A1A1F] hover:bg-[#C9A227]/20 text-[#E4C766] border border-[#232327] transition-all flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]"
          >
            <ArrowLeft className={`w-5 h-5 ${isAr ? 'rotate-180' : ''}`} />
          </button>
        )}
        <span className="hidden"><BrandLogo size="sm" /></span>
        <h1 className="flex-1 min-w-0 truncate text-base font-bold text-white">
          <span>{isAr ? 'الصوت والمستندات' : L('Audio & Documents')}</span>
          <span className="hidden">{isAr ? 'رفيقي — ذكاء الصوت والمستندات' : L('Rafiqi — Audio & Document Intelligence')}</span>
        </h1>
        <ToolSwitcherSlot />
        <HeaderMenu
          ariaLabel={isAr ? 'المزيد' : L('More actions')}
          isDarkMode={isDarkMode}
          items={[
            {
              key: 'stop',
              label: isAr ? 'إيقاف الصوت' : L('Stop Voice'),
              ariaLabel: isAr ? 'إيقاف الصوت فوراً' : L('Stop voice playback immediately'),
              icon: <VolumeX className="w-4 h-4" />,
              danger: true,
              onSelect: pauseOrStopAudio,
            },
          ]}
        />
      </header>

      {/* 4 Accessible Module Navigation Tabs */}
      <nav
        role="tablist"
        aria-label={isAr ? 'أقسام ذكاء الصوت والمستندات' : L('Intelligence subphases')}
        className="shrink-0 grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 px-3 sm:px-4 py-3 bg-transparent"
      >
        {[
          { id: 'lecture' as const, labelAr: 'تفريغ ومحاضرات ذكية', labelEn: 'Lecture Intelligence', shortAr: 'محاضرات', shortEn: 'Lecture', Icon: Mic },
          { id: 'reader' as const, labelAr: 'قارئ المستندات (PDF/Word/EPUB)', labelEn: 'Document Reader', shortAr: 'قارئ المستندات', shortEn: 'Reader', Icon: FileText },
          { id: 'ask_content' as const, labelAr: 'اسأل المحتوى والاختبارات', labelEn: 'Ask Your Content', shortAr: 'اسأل', shortEn: 'Ask', Icon: Lightbulb },
          { id: 'advanced' as const, labelAr: 'قراءة الجداول والمعادلات وبرايل', labelEn: 'Advanced Reading', shortAr: 'متقدم', shortEn: 'Advanced', Icon: Microscope },
        ].map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isSelected}
              onClick={() => {
                setActiveTab(tab.id);
                announce(isAr ? tab.labelAr : L(tab.labelEn));
              }}
              title={isAr ? tab.labelAr : L(tab.labelEn)}
              /* A tab is not a surface: no fill and no border in either state.
                 The open one is weight and full-strength ink, the rest sit at
                 90% strength. */
              className={`min-w-0 min-h-[48px] px-3 rounded-[12px] text-xs transition-all flex items-center justify-center gap-2 text-center leading-snug sm:shrink-0 sm:whitespace-nowrap cursor-pointer focus:ring-2 focus:ring-[#C9A227] border-0 bg-transparent ${
                isSelected
                  ? 'text-white font-extrabold'
                  : 'text-white/90 font-semibold hover:text-white'
              }`}
            >
              <tab.Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{isAr ? tab.shortAr : L(tab.shortEn)}</span>
            </button>
          );
        })}
      </nav>

      {/* Main Content Viewport. A labelled region, not a second main landmark:
          this view renders inside the app shell's main element, and two nested
          unnamed landmarks are worse than one. */}
      <div
        role="region"
        aria-label="Audio and documents workspace"
        className="flex-1 p-3 sm:p-4 pb-24 max-w-6xl mx-auto w-full space-y-4"
      >

        {/* ═══════════════════════════════════════════════════════════════
            SUBPHASE 6.1: LECTURE INTELLIGENCE
           ═══════════════════════════════════════════════════════════════ */}
        {activeTab === 'lecture' && (
          <div className="space-y-4">
            {/* Audio Upload Card */}
            <section
              aria-labelledby="audio-upload-title"
              className="p-5 rounded-[16px] bg-[#1A1A1F] border-2 border-[#232327] dark:border-[#232327] shadow-sm space-y-4"
            >
              <div className="flex flex-col items-stretch gap-3 border-b border-[#232327] pb-3">
                <div>
                  <h2 id="audio-upload-title" className="text-sm font-bold text-white flex items-center gap-2">
                    <Headphones className="w-4 h-4 text-[#E4C766]" />
                    <span>{isAr ? '1. رفع التسجيل الصوتي للمحاضرة' : L('1. Upload Lecture Audio')}</span>
                  </h2>
                  <p className="text-xs text-[#A7A7AD] mt-0.5">
                    {isAr
                      ? 'MP3 وWAV وM4A وأكثر، حتى 50 ميجابايت'
                      : L('MP3, WAV, M4A and more, up to 50 MB')}
                  </p>
                </div>
                <input
                  ref={audioInputRef}
                  type="file"
                  data-testid="lecture-upload-input"
                  accept="audio/*,.mp3,.wav,.m4a,.webm,.ogg,.aac,.flac"
                  onChange={handleAudioUpload}
                  className="hidden"
                  id="lecture-audio-file-input"
                  aria-label={isAr ? 'اختر ملفاً صوتياً من جهازك' : L('Select audio file from your device')}
                />
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  disabled={isRecordingLecture}
                  className="w-full min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-4 h-4" />
                  <span>{isAr ? 'اختيار ملف صوتي' : L('Choose Audio')}</span>
                </button>
                <button
                  type="button"
                  data-testid="lecture-record-btn"
                  onClick={isRecordingLecture ? stopLectureRecording : startLectureRecording}
                  aria-live="polite"
                  className={`w-full min-h-[48px] px-4 py-2 rounded-[12px] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer ${
                    isRecordingLecture ? 'bg-[#C43D4D] hover:bg-[#A93240]' : 'bg-[#C9A227] hover:bg-[#B08F1F]'
                  }`}
                >
                  {isRecordingLecture ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>
                    {isRecordingLecture
                      ? (isAr
                          ? `إيقاف التسجيل (${Math.floor(lectureRecordSeconds / 60)}:${String(lectureRecordSeconds % 60).padStart(2, '0')})`
                          : `Stop recording (${Math.floor(lectureRecordSeconds / 60)}:${String(lectureRecordSeconds % 60).padStart(2, '0')})`)
                      : (isAr ? 'سجّل المحاضرة مباشرة' : L('Record the lecture live'))}
                  </span>
                </button>
                {isRecordingLecture && (
                  <p className="text-xs text-[#FFA4A4] flex items-center gap-2" role="status">
                    <span className="w-2 h-2 rounded-full bg-[#C43D4D] animate-pulse" aria-hidden="true" />
                    {isAr ? 'جارٍ التسجيل من الميكروفون...' : L('Recording from the microphone...')}
                  </p>
                )}
              </div>

              {/* Privacy Notice Disclosure */}
              <div className="p-3 rounded-[16px] bg-[#141419]/70 border border-[#C9A227]/30 text-xs text-[#A7A7AD] flex items-center justify-between gap-3">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <ShieldCheck className="w-4 h-4 text-[#E4C766] shrink-0 mt-0.5" />
                  <p className="flex-1 leading-relaxed">
                    {isAr ? CLOUD_PROCESSING_PRIVACY_NOTICE_AR : L(CLOUD_PROCESSING_PRIVACY_NOTICE_EN)}
                  </p>
                </div>
              </div>

              {/* Selected File Card */}
              {audioFile && (
                <div className="p-3.5 rounded-[16px] bg-[#141419] border border-[#C9A227]/40 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-white block">{audioFileName}</span>
                    <span className="text-[#A7A7AD]">
                      {audioFormat} · {audioSizeFormatted}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetAudio}
                      aria-label={isAr ? 'إلغاء الملف الصوتي' : L('Cancel audio file')}
                      className="px-3 py-2 rounded-[12px] bg-[#C43D4D]/20 hover:bg-[#C43D4D]/40 text-[#FFA4A4] border border-[#C43D4D]/40 font-bold transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={startTranscription}
                      disabled={isTranscribing}
                      className="px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#C9A227]/80 text-white font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      {isTranscribing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                      <span>{isTranscribing ? (isAr ? 'جارٍ التفريغ...' : L('Transcribing...')) : (isAr ? 'بدء التفريغ الصوتي' : L('Start Transcription'))}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Transcription Progress Banner */}
              {isTranscribing && (
                <div data-testid="processing-status-bar" className="p-3.5 rounded-[16px] bg-[#1A1A1F] border border-[#C9A227] space-y-2">
                  <div className="flex justify-between text-xs font-bold text-[#E4C766]">
                    <span>{transcriptionStatusMsg}</span>
                    <span>{transcriptionProgress}%</span>
                  </div>
                  <div className="w-full bg-[#0C0C0F] rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-[#C9A227] h-2 transition-all duration-300"
                      style={{ width: `${transcriptionProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Empty State when no transcript is generated yet */}
              {!transcript && !isTranscribing && (
                <div data-testid="lecture-empty-state" className="p-8 text-center rounded-[16px] bg-[#141419]/40 border border-dashed border-[#C9A227]/30 space-y-2">
                  <Headphones className="w-8 h-8 text-[#E4C766] mx-auto opacity-70" />
                  <h3 className="text-sm font-bold text-white">
                    {isAr ? 'لا توجد محاضرة مفرغة حالياً' : L('No lecture transcribed yet')}
                  </h3>
                  <p className="text-xs text-[#A7A7AD] max-w-sm mx-auto">
                    {isAr
                      ? 'اختر ملفاً صوتياً من جهازك ثم اضغط "بدء التفريغ الصوتي" لتوليد النص المتزامن والفصول.'
                      : L('Choose an audio file from your device and click "Start Transcription" to generate synchronized transcript and chapters.')}
                  </p>
                </div>
              )}
            </section>

            {/* Transcript Reader & Chapters */}
            {transcript && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Chapters List */}
                <section
                  data-testid="chapter-navigation"
                  aria-labelledby="chapters-title"
                  className="p-4 rounded-[16px] bg-[#1A1A1F] border-2 border-[#232327] dark:border-[#232327] shadow-sm space-y-3"
                >
                  <h3 id="chapters-title" className="text-xs font-bold text-white flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#E4C766]" />
                    <span>{isAr ? 'فصول المحاضرة والتوقيتات' : L('Lecture Chapters & Timestamps')}</span>
                  </h3>
                  <div className="space-y-2 max-h-80 overflow-y-auto custom-scrollbar">
                    {lectureChapters.map((chap) => (
                      <div
                        key={chap.id}
                        className="p-2.5 rounded-[12px] bg-[#141419] hover:bg-[#C9A227]/30 border border-[#C9A227]/20 text-start text-xs transition-colors"
                      >
                        <div className="flex items-center justify-between font-bold text-white mb-0.5">
                          <button
                            type="button"
                            onClick={() => handleSelectChapter(chap)}
                            className="flex-1 text-start hover:text-[#E4C766] cursor-pointer"
                          >
                            <span>{chap.title}</span>
                          </button>
                          <div className="flex items-center gap-1">
                            <span className="text-[#E4C766]">[{chap.startTime}]</span>
                            <button
                              type="button"
                              onClick={() => handleEditChapter(chap.id, chap.title)}
                              aria-label={isAr ? `تعديل عنوان ${chap.title}` : `Rename ${chap.title}`}
                              className="p-1 rounded-[10px] text-[#A7A7AD] hover:text-white cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {editingChapterId === chap.id ? (
                          <div className="mt-2 space-y-1.5">
                            <input
                              type="text"
                              value={editingChapterTitle}
                              onChange={(e) => setEditingChapterTitle(e.target.value)}
                              className="min-h-[48px] w-full px-4 py-2.5 rounded-[12px] bg-[#0C0C0F] border border-[#C9A227] text-white text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
                              aria-label={isAr ? 'اسم الفصل الجديد' : L('New chapter title')}
                            />
                            <div className="flex gap-2 justify-end">
                              <button
                                type="button"
                                onClick={() => handleSaveChapter(chap.id)}
                                className="px-2 py-0.5 rounded-[10px] bg-[#C9A227] text-white text-xs font-bold"
                              >
                                {isAr ? 'حفظ' : L('Save')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingChapterId(null)}
                                className="px-2 py-0.5 rounded-[10px] bg-[#232327] text-[#A7A7AD] text-xs"
                              >
                                {isAr ? 'إلغاء' : L('Cancel')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p onClick={() => handleSelectChapter(chap)} className="text-xs text-[#A7A7AD] line-clamp-2 cursor-pointer">{chap.summary}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                {/* Synchronized Segments View */}
                <section
                  data-testid="transcript-view"
                  aria-labelledby="transcript-reader-title"
                  className="lg:col-span-2 p-5 rounded-[16px] bg-[#1A1A1F] border-2 border-[#232327] dark:border-[#232327] shadow-sm space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232327] pb-3">
                    <h3 id="transcript-reader-title" className="text-xs font-bold text-white flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#E4C766]" />
                      <span>{isAr ? 'قارئ النص المتزامن' : L('Synchronized Transcript Reader')}</span>
                    </h3>

                    {/* Speed Controls */}
                    <div data-testid="audio-playback-controls" className="flex items-center gap-1.5 text-xs font-bold">
                      <span className="text-[#A7A7AD] text-xs">{isAr ? 'السرعة:' : L('Speed:')}</span>
                      {[0.75, 1.0, 1.25, 1.5, 2.0].map((rate) => (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => setSpeechRate(rate)}
                          className={`px-2 py-0.5 rounded-[12px] transition-colors ${
                            speechRate === rate ? 'bg-[#C9A227] text-white' : 'text-[#A7A7AD] hover:text-white'
                          }`}
                        >
                          {rate}x
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Playback Controls Bar */}
                  <div className="flex items-center justify-center gap-3 p-3 rounded-[16px] bg-[#141419] border border-[#C9A227]/30">
                    <button
                      type="button"
                      onClick={() => playSegment(Math.max(0, activeSegmentIndex - 1))}
                      aria-label={isAr ? 'الفقرة السابقة' : L('Previous segment')}
                      className="p-2 rounded-[12px] text-[#A7A7AD] hover:text-white hover:bg-[#C9A227]/20 cursor-pointer"
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => isPlayingAudio ? pauseOrStopAudio() : playSegment(activeSegmentIndex)}
                      aria-label={isPlayingAudio ? (isAr ? 'إيقاف مؤقت' : L('Pause')) : (isAr ? 'تشغيل' : L('Play'))}
                      className="p-3 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white font-bold shadow-md cursor-pointer"
                    >
                      {isPlayingAudio ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => playSegment(Math.min(segments.length - 1, activeSegmentIndex + 1))}
                      aria-label={isAr ? 'الفقرة التالية' : L('Next segment')}
                      className="p-2 rounded-[12px] text-[#A7A7AD] hover:text-white hover:bg-[#C9A227]/20 cursor-pointer"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => playSegment(activeSegmentIndex)}
                      aria-label={isAr ? 'إعادة الفقرة الحالية' : L('Replay current segment')}
                      className="p-2 rounded-[12px] text-[#A7A7AD] hover:text-white hover:bg-[#C9A227]/20 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Segments Display */}
                  <div className="space-y-3 max-h-96 overflow-y-auto custom-scrollbar p-1">
                    {segments.map((seg, idx) => {
                      const isActive = activeSegmentIndex === idx;
                      return (
                        <div
                          key={seg.id}
                          className={`p-3.5 rounded-[16px] text-xs leading-relaxed transition-all ${
                            isActive
                              ? 'bg-[#C9A227]/30 border-2 border-[#C9A227] text-white shadow-md'
                              : 'bg-[#0C0C0F] border border-[#232327] text-[#A7A7AD] hover:text-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5 border-b border-white/5 pb-1">
                            <span className="font-bold text-[#E4C766]">[{seg.timestamp}]</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleReplaySegment(idx)}
                                aria-label={isAr ? `إعادة استماع الفقرة [${seg.timestamp}]` : `Replay segment [${seg.timestamp}]`}
                                className="p-1.5 rounded-[12px] text-[#A7A7AD] hover:text-white hover:bg-[#C9A227]/30 cursor-pointer"
                                title={isAr ? 'إعادة استماع' : L('Replay')}
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEditSegment(seg.id, seg.text)}
                                aria-label={isAr ? `تعديل تفريغ الفقرة [${seg.timestamp}]` : `Edit segment text [${seg.timestamp}]`}
                                className="p-1.5 rounded-[12px] text-[#A7A7AD] hover:text-white hover:bg-[#C9A227]/30 cursor-pointer"
                                title={isAr ? 'تعديل النص' : L('Edit text')}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {editingSegmentId === seg.id ? (
                            <div className="space-y-2 mt-2">
                              <textarea
                                value={editingSegmentText}
                                onChange={(e) => setEditingSegmentText(e.target.value)}
                                className="min-h-[48px] w-full p-2.5 rounded-[12px] bg-[#141419] border border-[#C9A227] text-white text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:ring-2 focus:ring-[#C9A227] px-4 py-2.5"
                                rows={3}
                                aria-label={isAr ? 'تعديل نص تفريغ الفقرة' : L('Edit segment transcript text')}
                              />
                              <div className="flex gap-2 justify-end">
                                <button
                                  type="button"
                                  onClick={() => handleSaveSegment(seg.id)}
                                  className="px-3 py-1 rounded-[12px] bg-[#C9A227] text-white font-bold flex items-center gap-1 text-xs cursor-pointer"
                                >
                                  <Save className="w-3.5 h-3.5" />
                                  <span>{isAr ? 'حفظ' : L('Save')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingSegmentId(null)}
                                  className="px-3 py-1 rounded-[12px] bg-[#C43D4D]/30 text-[#FFA4A4] text-xs cursor-pointer"
                                >
                                  {isAr ? 'إلغاء' : L('Cancel')}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <p
                              onClick={() => playSegment(idx)}
                              className="cursor-pointer select-text"
                            >
                              {seg.text}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            )}

            {/* Smart Lecture Summary & Ask Lecture */}
            {transcript && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Summary Generator Card */}
                <section
                  data-testid="lecture-summary"
                  aria-labelledby="lecture-summary-title"
                  className="p-5 rounded-[16px] bg-[#1A1A1F] border-2 border-[#232327] dark:border-[#232327] shadow-sm space-y-4"
                >
                  <div className="flex flex-col items-stretch gap-3 border-b border-[#232327] pb-3">
                    <h3 id="lecture-summary-title" className="text-xs font-bold text-white flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#E4C766]" />
                      <span>{isAr ? 'الملخص الدراسي الذكي الموثق' : L('Smart Grounded Study Summary')}</span>
                    </h3>
                    <div className="flex items-center gap-1.5 p-1 rounded-[12px] bg-[#0C0C0F] border border-[#C9A227]/40 text-xs font-bold w-fit" role="group" aria-label={isAr ? 'لغة الملخص' : L('Summary language')}>
                      {([
                        { id: 'ar' as const, label: 'عربي' },
                        { id: 'en' as const, label: 'EN' },
                        { id: 'fr' as const, label: 'FR' },
                      ]).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSummaryLang(opt.id)}
                          aria-pressed={summaryLang === opt.id}
                          className={`px-3 py-1 rounded-[12px] transition-colors cursor-pointer ${
                            summaryLang === opt.id ? 'bg-[#C9A227] text-white' : 'text-[#A7A7AD] hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleGenerateSummary}
                      disabled={isGeneratingSummary}
                      className="w-full min-h-[48px] px-3 py-1.5 justify-center rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isGeneratingSummary ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>{isAr ? 'توليد الملخص' : L('Generate Summary')}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="lecture-export-docx-btn"
                      onClick={handleExportLectureDocx}
                      className="w-full min-h-[48px] px-3 py-1.5 justify-center rounded-[12px] bg-[#141419] hover:bg-[#C9A227]/40 border border-[#C9A227]/60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تنزيل المحاضرة كملف Word' : L('Download lecture as Word')}</span>
                    </button>
                  </div>

                  {lectureSummary && (
                    <div className="space-y-3 text-xs">
                      <div className="p-3 rounded-[16px] bg-[#141419] border border-[#C9A227]/30 space-y-1">
                        <span className="font-bold text-white block">{isAr ? 'الزبدة المركزة:' : L('Short Summary:')}</span>
                        <p className="text-[#A7A7AD] leading-relaxed">{lectureSummary.shortSummary}</p>
                      </div>

                      {lectureSummary.mainIdeas.length > 0 && (
                        <div className="space-y-1">
                          <span className="font-bold text-white block">{isAr ? 'الأفكار الرئيسية:' : L('Main Ideas:')}</span>
                          <ul className="list-disc list-inside text-[#A7A7AD] space-y-0.5">
                            {lectureSummary.mainIdeas.map((idea, i) => (
                              <li key={i}>{idea}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {lectureSummary.definitions.length > 0 && (
                        <div className="space-y-1">
                          <span className="font-bold text-white block">{isAr ? 'التعريفات والمصطلحات:' : L('Key Definitions:')}</span>
                          {lectureSummary.definitions.map((d, i) => (
                            <div key={i} className="text-[#A7A7AD]">
                              <strong className="text-[#E4C766]">{d.term}:</strong> {d.definition}
                            </div>
                          ))}
                        </div>
                      )}

                      {lectureSummary.datesAndNumbers && lectureSummary.datesAndNumbers.length > 0 && (
                        <div className="space-y-1">
                          <span className="font-bold text-white block">{isAr ? 'التواريخ والأرقام والإحصائيات:' : L('Dates, Numbers & Metrics:')}</span>
                          <div className="flex flex-wrap gap-1.5">
                            {lectureSummary.datesAndNumbers.map((num, i) => (
                              <span key={i} className="px-2 py-0.5 rounded-[12px] bg-[#141419] border border-[#C9A227]/40 text-[#E4C766] font-mono">
                                {num}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {lectureSummary.lecturerQuestions && lectureSummary.lecturerQuestions.length > 0 && (
                        <div className="space-y-1">
                          <span className="font-bold text-white block">{isAr ? 'أسئلة طرحها المحاضر أثناء الشرح:' : L('Questions Asked by Lecturer:')}</span>
                          <ul className="list-disc list-inside text-[#A7A7AD] space-y-0.5">
                            {lectureSummary.lecturerQuestions.map((q, i) => (
                              <li key={i}>{q}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {lectureSummary.revisionQuestions && lectureSummary.revisionQuestions.length > 0 && (
                        <div className="space-y-1">
                          <span className="font-bold text-white block">{isAr ? 'أسئلة مراجعة مقترحة للامتحان:' : L('Suggested Revision Questions:')}</span>
                          <ul className="list-decimal list-inside text-[#E4C766] space-y-0.5">
                            {lectureSummary.revisionQuestions.map((rq, i) => (
                              <li key={i} className="text-[#A7A7AD]"><span className="text-white">{rq}</span></li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Ask Your Lecture Card */}
                <section
                  aria-labelledby="ask-lecture-title"
                  className="p-5 rounded-[16px] bg-[#1A1A1F] border-2 border-[#232327] dark:border-[#232327] shadow-sm space-y-4"
                >
                  <h3 id="ask-lecture-title" className="text-xs font-bold text-white flex items-center gap-2 border-b border-[#232327] pb-3">
                    <HelpCircle className="w-4 h-4 text-[#E4C766]" />
                    <span>{isAr ? 'اسأل المحاضرة (إجابات موثقة بالتوقيت)' : L('Ask Your Lecture (Timestamp Grounded)')}</span>
                  </h3>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={lectureQuestion}
                      onChange={(e) => setLectureQuestion(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAskLecture()}
                      placeholder={isAr ? 'ماذا قال المحاضر عن...؟' : L('What did the lecturer say about...?')}
                      className="w-full min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#0C0C0F] border-2 border-[#232327] dark:border-[#232327] text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:ring-2 focus:ring-[#C9A227]"
                    />
                    <button
                      type="button"
                      onClick={handleAskLecture}
                      disabled={isAskingLecture || !lectureQuestion.trim()}
                      className="px-4 py-2.5 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {isAskingLecture ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                    </button>
                  </div>

                  {lectureAnswer && (
                    <div className="p-3.5 rounded-[16px] bg-[#141419] border border-[#C9A227]/40 space-y-2 text-xs">
                      <div className="flex items-center justify-between text-[#E4C766] font-bold">
                        <span>{isAr ? 'الإجابة الموثقة:' : L('Grounded Answer:')}</span>
                        {lectureAnswer.timestamp && <span>[{lectureAnswer.timestamp}]</span>}
                      </div>
                      <p className="text-white leading-relaxed">{lectureAnswer.answer}</p>
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════
            SUBPHASE 6.2: DOCUMENT READER (PDF, DOCX, EPUB)
           ═══════════════════════════════════════════════════════════════ */}
        {activeTab === 'reader' && (
          <div className="space-y-4">
            {/* Upload Document Card */}
            <div className="space-y-4">
              <section
                aria-labelledby="doc-upload-title"
                className="p-5 rounded-[16px] bg-[#1A1A1F] border-2 border-[#232327] dark:border-[#232327] shadow-sm space-y-4"
              >
              <div className="space-y-2">
                <div>
                  <h2 id="doc-upload-title" className="text-sm font-bold text-white flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[#E4C766]" />
                    <span>{isAr ? 'قارئ المستندات الميسر (PDF, DOCX, EPUB)' : L('Accessible Document Reader (PDF, DOCX, EPUB)')}</span>
                  </h2>
                  <p className="text-xs text-[#A7A7AD]">
                    {isAr
                      ? 'قراءة نصوص الكتب والملفات بتنسيق منطقي مع الحفاظ على الترتيب الأصلي وقراءة الشاشة'
                      : L('Structured reading preserving reading order and heading semantics')}
                  </p>
                </div>
                <input
                  ref={docInputRef}
                  type="file"
                  data-testid="doc-upload-input"
                  accept=".pdf,.docx,.epub,.txt"
                  onChange={handleDocUpload}
                  className="hidden"
                  id="document-reader-file-input"
                  aria-label={isAr ? 'اختر ملف مستند' : L('Choose document file')}
                />
                <button
                  type="button"
                  onClick={() => docInputRef.current?.click()}
                  className="w-full min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40"
                >
                  <Upload className="w-4 h-4" />
                  <span>{isAr ? 'رفع مستند' : L('Upload Document')}</span>
                </button>
              </div>
              {/* Consent sits with the upload, because this is the moment a file
                  would start being kept on the device. It used to live in a
                  "reading mode" card, where it had nothing to do with the
                  reading-mode buttons around it. */}
              <label className="flex items-start gap-3 pt-4 border-t border-[#232327] text-xs leading-relaxed text-[#A7A7AD] cursor-pointer">
                <input
                  type="checkbox"
                  checked={readingConsent}
                  aria-label={isAr ? 'تذكر موضع القراءة والاحتفاظ بنسخة من الملف على هذا الجهاز بموافقتي' : L('Remember reading position and keep a copy of this file on this device, with my consent')}
                  onChange={(e) => {
                    setReadingConsent(e.target.checked);
                    announce(
                      e.target.checked
                        ? (isAr ? 'تم تفعيل حفظ موضع القراءة ونسخة الملف على هذا الجهاز بموافقتك.' : L('Reading progress and an on-device copy of the file will be kept, with your consent.'))
                        : (isAr ? 'تم إيقاف حفظ موضع القراءة ونسخة الملف. الملف مش هيتخزن على الجهاز.' : L('Reading progress and the on-device file copy are off. The file will not be stored.'))
                    );
                  }}
                  className="mt-0.5 w-5 h-5 shrink-0 rounded-[10px] text-[#C9A227] focus:ring-[#C9A227]"
                />
                <span>
                  {isAr ? 'تذكر موضع القراءة والاحتفاظ بنسخة من الملف على هذا الجهاز بموافقتي' : L('Remember reading position and keep a copy of this file on this device, with my consent')}
                </span>
              </label>
              </section>

              {/* Scanned OCR Notice */}
              {isDocScanned && (
                <div className="p-3.5 rounded-[16px] bg-[#E4C766] dark:bg-[#B08F1F]/20 border border-[#C9A227]/50 text-[#1A1A1F] dark:text-[#D9BE5C] text-xs space-y-2">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <span className="leading-relaxed">
                      {isAr
                        ? 'الصفحات دي صور ممسوحة، فمفيش نص قابل للتحديد ولا للقراءة بصوت عالي. تقدر تطلب قراءتها بالذكاء الاصطناعي.'
                        : L('These pages are scanned images, so there is no selectable text and nothing to read aloud yet. You can ask AI to read them.')}
                    </span>
                  </div>
                  {canReadScannedWithAi ? (
                    <>
                      <p className="leading-relaxed">
                        {isAr
                          ? 'لما تدوس الزرار، صفحات المستند (أول ٢٠ صفحة كحد أقصى) بتتبعت للموديل عشان يقراها. متبعتش مستند فيه بيانات خاصة.'
                          : L('Pressing the button sends the document pages (first 20 at most) to the AI model to be read. Do not send a document with private data.')}
                      </p>
                      <button
                        type="button"
                        onClick={runPdfOcr}
                        disabled={pdfOcrStatus === 'running'}
                        data-testid="pdf-ocr-run"
                        className="min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-xs font-bold flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227] disabled:opacity-60"
                      >
                        <FileText className="w-4 h-4" />
                        <span>
                          {pdfOcrStatus === 'running'
                            ? (isAr ? 'جاري القراءة...' : L('Reading...'))
                            : (isAr ? 'اقرأ صفحات المستند بالذكاء الاصطناعي' : L('Read the scanned pages with AI'))}
                        </span>
                      </button>
                      {pdfOcrNote && (
                        <p className="font-bold leading-relaxed" data-testid="pdf-ocr-note">{pdfOcrNote}</p>
                      )}
                    </>
                  ) : (
                    // The button cannot work for this file, so it is not offered:
                    // the reason and the way forward are written instead.
                    <p className="font-bold leading-relaxed" data-testid="pdf-ocr-unavailable">
                      {isAr
                        ? `الملف ده ${formatBytes(docFile?.size || 0)}، والقراءة بالذكاء الاصطناعي بتشتغل لحد ٣ ميجابايت. استخدمي «اقرأ الكتاب كله على الجهاز» تحت: مجانية وبتشتغل بدون نت. أو قسّمي الملف لأجزاء أصغر.`
                        : L(`This file is ${formatBytes(docFile?.size || 0)}, and AI reading only takes files up to 3 MB. Use "Read the whole book on this device" below: free and works offline. Or split the file into smaller parts.`)}
                    </p>
                  )}

                </div>
              )}

                {/* My scanned books */}
                {scannedBooks.length > 0 && (
                  <section aria-labelledby="scanned-books-title" data-testid="scanned-books" className="p-5 rounded-[16px] bg-[#1A1A1F] border-2 border-[#232327] dark:border-[#232327] shadow-sm space-y-3">
                    <h3 id="scanned-books-title" className="text-sm font-bold text-white">{isAr ? 'كتبي الممسوحة' : L('My scanned books')}</h3>
                    <ul className="space-y-3">
                      {scannedBooks.map((book) => (
                        <li key={book.key} className="rounded-[16px] border border-[#232327] bg-white text-[#08080A] shadow-sm p-4 space-y-3 dark:bg-[#141419] dark:text-white dark:border-[#232327]">
                          <div className="space-y-1">
                            <p className="font-bold text-sm break-words [overflow-wrap:anywhere]">{book.title}</p>
                            <p className="text-xs text-[#3A3A40] dark:text-[#A7A7AD]">
                              {book.complete
                                ? (isAr ? `مكتمل: ${book.totalPages} صفحة، محفوظ على الجهاز` : L(`Complete: ${book.totalPages} pages, saved on this device`))
                                : (isAr ? `${book.savedPages} من ${book.totalPages} صفحة، تقدري تكمّلي` : L(`${book.savedPages} of ${book.totalPages} pages, you can continue`))}
                            </p>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => void openScannedBook(book)}
                              aria-label={isAr ? `افتح ${book.title}` : L(`Open ${book.title}`)}
                              className="min-h-[48px] px-3 rounded-[12px] bg-[#C9A227] text-white text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40"
                            >
                              {isAr ? 'افتح' : L('Open')}
                            </button>
                            <button
                              type="button"
                              onClick={() => void removeScannedBook(book)}
                              aria-label={isAr ? `احذف ${book.title} من الجهاز` : L(`Delete ${book.title} from this device`)}
                              className="min-h-[48px] px-3 rounded-[12px] bg-[#E6E1D6] text-[#08080A] dark:bg-[#1A1A1F] dark:text-white text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40"
                            >
                              {isAr ? 'احذف من الجهاز' : L('Delete from device')}
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

              {/* Reading the open document: controls first, then how it looks,
                  then the page itself. These sit above "other ways to read" so
                  that once a document is open, reading it comes first. */}
              {docPages.length > 0 && (
                <div data-testid="reading-controls" className="p-4 rounded-[16px] bg-[#141419] border border-[#C9A227]/30 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-white">
                      {isAr ? `الصفحة ${currentPage} من ${docPages.length}` : LF('Page {page} of {total}', { page: currentPage, total: docPages.length })}
                    </span>
                    {docPages.length > 1 && (
                      <>
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      aria-label={isAr ? 'الصفحة السابقة' : L('Previous page')}
                      className="min-h-[44px] min-w-[44px] p-1.5 rounded-[12px] bg-[#1A1A1F] text-white flex items-center justify-center cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40"
                    >
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={currentPage >= docPages.length}
                      onClick={() => setCurrentPage((p) => Math.min(docPages.length, p + 1))}
                      aria-label={isAr ? 'الصفحة التالية' : L('Next page')}
                      className="min-h-[44px] min-w-[44px] p-1.5 rounded-[12px] bg-[#1A1A1F] text-white flex items-center justify-center cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40"
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <ListenButton isAr={isAr} onSpeak={() => readCurrentPageAloud()} className="px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white font-bold flex items-center gap-2 cursor-pointer" iconClassName="w-4 h-4" label={isAr ? 'قراءة الصفحة صوتياً' : L('Read Page Aloud')} />
                    <button
                      type="button"
                      onClick={pauseOrStopAudio}
                      disabled={!isReadingDocAloud}
                      aria-label={isAr ? 'إيقاف القراءة الصوتية' : L('Stop audio playback')}
                      className="px-3 py-2 rounded-[12px] bg-[#C43D4D]/20 text-[#FFA4A4] border border-[#C43D4D]/40 flex items-center gap-1.5 font-bold cursor-pointer disabled:opacity-40 disabled:cursor-default focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40"
                      title={isAr ? 'إيقاف' : L('Stop')}
                    >
                      <VolumeX className="w-4 h-4" />
                      <span>{isAr ? 'إيقاف' : L('Stop')}</span>
                    </button>
                    {isReadingDocAloud && (
                      <span role="status" aria-live="polite" data-testid="read-aloud-state" className="w-full text-xs font-bold text-white">
                        {isAr ? 'جارٍ القراءة بصوت عالٍ...' : L('Reading aloud...')}
                      </span>
                    )}
                    {isReadingDocAloud && highlightMode === 'piece' && (
                      <span data-testid="highlight-mode-note" className="w-full text-xs text-[#A7A7AD]">
                        {isAr
                          ? 'بنعلّم على الجملة اللي بتتقرا. صوت جهازك مش بيدعم التتبع كلمة بكلمة.'
                          : L('Marking the sentence being read. This voice does not support word-by-word tracking.')}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {readAloudError && (
                <div role="alert" data-testid="read-aloud-error" className="p-3 rounded-[12px] bg-[#E4C766] dark:bg-[#B08F1F]/40 border border-[#C9A227] text-xs text-[#1A1A1F] dark:text-white leading-relaxed">
                  {readAloudError}
                </div>
              )}

              {/* Page Content Display */}
              {docPages.length > 0 && (
                <>
                <details className="rounded-[16px] bg-white text-[#08080A] border border-[#232327] shadow-sm dark:bg-[#1A1A1F] dark:text-white dark:border-[#232327] text-xs" data-testid="reader-display-controls">
                  <summary className="min-h-[48px] px-4 flex items-center font-bold text-sm cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40 rounded-[12px]">{isAr ? 'خيارات العرض: الخط والألوان والمسافات' : L('Display options: text, colours, spacing')}</summary>
                  <div className="px-4 pb-4 pt-1 space-y-4" role="group" aria-label={isAr ? 'خيارات عرض القراءة' : L('Reading display options')}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{isAr ? 'حجم الخط' : L('Text size')}</span>
                    <button
                      type="button"
                      onClick={() => { const n = Math.max(0, readerDisplay.sizeStep - 1); updateReaderDisplay({ ...readerDisplay, sizeStep: n }); announce(isAr ? `حجم الخط ${READER_FONT_SIZES[n]}` : L(`Text size ${READER_FONT_SIZES[n]}`)); }}
                      disabled={readerDisplay.sizeStep === 0}
                      aria-label={isAr ? 'تصغير الخط' : L('Smaller text')}
                      className="min-h-[44px] min-w-[44px] rounded-[12px] bg-[#E6E1D6] text-[#08080A] dark:bg-[#1A1A1F] dark:text-white font-black disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40"
                    >A-</button>
                    <span className="font-bold tabular-nums" aria-live="polite">{READER_FONT_SIZES[readerDisplay.sizeStep]}</span>
                    <button
                      type="button"
                      onClick={() => { const n = Math.min(READER_FONT_SIZES.length - 1, readerDisplay.sizeStep + 1); updateReaderDisplay({ ...readerDisplay, sizeStep: n }); announce(isAr ? `حجم الخط ${READER_FONT_SIZES[n]}` : L(`Text size ${READER_FONT_SIZES[n]}`)); }}
                      disabled={readerDisplay.sizeStep === READER_FONT_SIZES.length - 1}
                      aria-label={isAr ? 'تكبير الخط' : L('Larger text')}
                      className="min-h-[44px] min-w-[44px] rounded-[12px] bg-[#E6E1D6] text-[#08080A] dark:bg-[#1A1A1F] dark:text-white font-black disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40"
                    >A+</button>
                  </div>
                  <div role="radiogroup" aria-label={isAr ? 'الألوان' : L('Colours')} className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{isAr ? 'الألوان' : L('Colours')}</span>
                    {([
                      ['default', isAr ? 'عادي' : L('Normal')],
                      ['white-on-black', isAr ? 'أبيض على أسود' : L('White on black')],
                      ['yellow-on-black', isAr ? 'أصفر على أسود' : L('Yellow on black')],
                      ['black-on-white', isAr ? 'أسود على أبيض' : L('Black on white')],
                    ] as Array<[ReaderTheme, string]>).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={readerDisplay.theme === id}
                        onClick={() => { updateReaderDisplay({ ...readerDisplay, theme: id }); announce(label); }}
                        className={`min-h-[48px] px-3 rounded-[12px] font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40 ${readerDisplay.theme === id ? 'bg-[#141419] text-white dark:bg-white dark:text-[#08080A]' : 'bg-[#E6E1D6] text-[#08080A] dark:bg-[#1A1A1F] dark:text-white'}`}
                      >{label}</button>
                    ))}
                  </div>
                  <div role="radiogroup" aria-label={isAr ? 'المسافات' : L('Spacing')} className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{isAr ? 'المسافات' : L('Spacing')}</span>
                    {([
                      [0, isAr ? 'عادية' : L('Normal')],
                      [1, isAr ? 'واسعة' : L('Wide')],
                      [2, isAr ? 'أوسع' : L('Widest')],
                    ] as Array<[0 | 1 | 2, string]>).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={readerDisplay.spacing === id}
                        onClick={() => { updateReaderDisplay({ ...readerDisplay, spacing: id }); announce(label); }}
                        className={`min-h-[48px] px-3 rounded-[12px] font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40 ${readerDisplay.spacing === id ? 'bg-[#141419] text-white dark:bg-white dark:text-[#08080A]' : 'bg-[#E6E1D6] text-[#08080A] dark:bg-[#1A1A1F] dark:text-white'}`}
                      >{label}</button>
                    ))}
                  </div>
                  </div>
                </details>
                <div
                  className={`p-5 rounded-[16px] border text-xs leading-relaxed select-text ${readerColors ? '' : 'bg-[#0C0C0F] border-[#232327] text-[#A7A7AD]'}`}
                  data-testid="reader-page-box"
                  style={readerColors ? { background: readerColors.background, color: readerColors.color, borderColor: readerColors.border } : undefined}
                >
                  <h4 className={`font-bold text-sm mb-3 break-words [overflow-wrap:anywhere] ${readerColors ? '' : 'text-white'}`} style={readerColors ? { color: readerColors.color } : undefined}>{docTitle} — {isAr ? `صفحة ${currentPage}` : `Page ${currentPage}`}</h4>
                  {(docPages[currentPage - 1]?.text || '').trim() ? (
                    <p
                      dir={readerPageDirection}
                      data-testid="reader-page-text"
                      className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]"
                      style={{ ...readerTextStyle(readerDisplay), ...(readerColors ? { color: readerColors.color } : {}) }}
                    >
                      {readerPageLines.map((line, lineIndex) => {
                        const hl = isReadingDocAloud ? (spokenWord ?? spokenPiece) : null;
                        const highlightsLine = Boolean(hl && hl.start < line.end && hl.end > line.start);
                        if (!hl || !highlightsLine) {
                          return (
                            <span key={lineIndex} dir={line.dir} data-testid="reader-line" className="block">
                              {line.text || '\u00A0'}
                            </span>
                          );
                        }
                        const markStart = Math.max(0, hl.start - line.start);
                        const markEnd = Math.min(line.text.length, hl.end - line.start);
                        return (
                          <span key={lineIndex} dir={line.dir} data-testid="reader-line" className="block">
                            {line.text.slice(0, markStart)}
                            <mark
                              data-testid={spokenWord ? 'spoken-word-mark' : 'spoken-piece-mark'}
                              className={spokenWord
                                ? 'bg-[#C9A227] text-[#08080A] rounded-[10px]'
                                : 'bg-[#C9A227]/10 text-inherit dark:bg-[#141419] rounded-[10px]'}
                            >{line.text.slice(markStart, markEnd)}</mark>
                            {line.text.slice(markEnd)}
                          </span>
                        );
                      })}
                    </p>
                  ) : (
                    <div className="space-y-3" data-testid="empty-page-state">
                      <p className="text-[#F4F1EA] font-bold">
                        {isDocScanned
                          ? (isAr ? 'الصفحة دي صورة ممسوحة، ومفيش نص متقري منها لسه.' : L('This page is a scanned image and no text has been read from it yet.'))
                          : (isAr ? 'مفيش نص في الصفحة دي.' : L('There is no text on this page.'))}
                      </p>
                      {isDocScanned && (
                        <>
                          <p>
                            {isAr
                              ? 'لما تدوس الزرار، صفحات المستند (أول ٢٠ صفحة كحد أقصى) بتتبعت للذكاء الاصطناعي عشان يقراها. متبعتش مستند فيه بيانات خاصة.'
                              : L('Pressing the button sends the document pages (first 20 at most) to the AI to be read. Do not send a document with private data.')}
                          </p>
                          <button
                            type="button"
                            onClick={runPdfOcr}
                            disabled={pdfOcrStatus === 'running'}
                            className="min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-xs font-bold flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227] disabled:opacity-60"
                          >
                            <FileText className="w-4 h-4" />
                            <span>
                              {pdfOcrStatus === 'running'
                                ? (isAr ? 'جاري القراءة...' : L('Reading...'))
                                : (isAr ? 'اقرأ صفحات المستند بالذكاء الاصطناعي' : L('Read the scanned pages with AI'))}
                            </span>
                          </button>
                          {pdfOcrNote && <p className="font-bold" role="status">{pdfOcrNote}</p>}
                        </>
                      )}
                    </div>
                  )}
                </div>
                </>
              )}
            </div>
                {/* Other ways to read: one clear card per way */}
                <section aria-labelledby="other-ways-title" className="p-5 rounded-[16px] bg-[#1A1A1F] border-2 border-[#232327] dark:border-[#232327] shadow-sm space-y-4">
                  <h3 id="other-ways-title" className="text-sm font-bold text-white">{isAr ? 'طرق تانية للقراءة' : L('Other ways to read')}</h3>

                  {/* 1. Whole scanned book, on the device */}
                  <div className="rounded-[16px] border-2 border-[#232327] dark:border-[#232327] shadow-sm p-4 space-y-3">
                    <div className="space-y-1">
                      <h4 className="text-sm font-bold text-white">{isAr ? 'كتاب ممسوح' : L('Scanned book')}</h4>
                      <p className="text-xs leading-relaxed text-[#A7A7AD]">
                        {isAr ? 'مجاني وبيشتغل بدون إنترنت. بيعلّم أي صفحة مش متأكد منها.' : L('Free and works offline. Marks any page it is unsure about.')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={runLocalOcr}
                      disabled={localOcrStatus === 'running' || !docFile}
                      data-testid="local-ocr-run"
                      className="w-full min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#C9A227] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40 disabled:opacity-60"
                    >
                      <FileText className="w-4 h-4" />
                      <span>
                        {localOcrStatus === 'running'
                          ? (isAr ? 'جاري القراءة على الجهاز...' : L('Reading on this device...'))
                          : (isAr ? 'اقرأ الكتاب كله على الجهاز' : L('Read the whole book on this device'))}
                      </span>
                    </button>
                    {!docFile && (
                      <p className="text-[13px] leading-relaxed text-[#A7A7AD] border-s-2 border-[#C9A227]/50 ps-3 py-1.5">{isAr ? 'ارفعي ملف PDF الأول.' : L('Upload a PDF first.')}</p>
                    )}
                    {localOcrStatus === 'running' && (
                      <button
                        type="button"
                        onClick={stopLocalOcr}
                        className="w-full min-h-[48px] px-4 py-2 rounded-[12px] bg-[#E6E1D6] text-[#08080A] dark:bg-[#1A1A1F] dark:text-white text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40"
                      >
                        {isAr ? 'إيقاف' : L('Stop')}
                      </button>
                    )}
                    {localOcrNote && (
                      <p className="text-xs font-bold leading-relaxed" data-testid="local-ocr-note">{localOcrNote}</p>
                    )}
                  </div>

                  {/* Camera page scanning lived here; it moved to the Visual
                      Assistant (Dec 2026, Esraa's decision: too slow and too
                      strict in the reader). The flow there: guided framing,
                      auto-capture, on-device OCR, read aloud, saved as a book. */}

                  {/* 3. Web link */}
                  <div className="rounded-[16px] border-2 border-[#232327] dark:border-[#232327] shadow-sm p-4 space-y-3">
                    <div className="space-y-1">
                      <h4 className="text-sm font-bold text-white">{isAr ? 'لينك صفحة ويب' : L('Web page link')}</h4>
                      <p className="text-xs leading-relaxed text-[#A7A7AD]">
                        {isAr ? 'الصقي لينك ونقراه لك بصوت.' : L('Paste a link and we read it aloud.')}
                      </p>
                    </div>
                    <input
                      type="url"
                      inputMode="url"
                      dir="ltr"
                      value={linkInput}
                      onChange={(e) => setLinkInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleReadLink();
                        }
                      }}
                      placeholder={isAr ? 'https://...' : L('https://...')}
                      aria-label={isAr ? 'لينك صفحة ويب لقراءتها بصوت' : L('Web page link to read aloud')}
                      className="w-full min-h-[48px] px-3 rounded-[12px] bg-[#0C0C0F] border border-[#232327] text-white text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => void handleReadLink()}
                      disabled={linkBusy || !linkInput.trim()}
                      data-testid="read-link-button"
                      className="w-full min-h-[48px] px-4 rounded-[12px] bg-[#C9A227] hover:bg-[#C9A227] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40 disabled:opacity-60"
                    >
                      <LinkIcon className="w-4 h-4" />
                      <span>{linkBusy ? (isAr ? 'بنجيب الصفحة...' : L('Fetching...')) : (isAr ? 'اقرأ اللينك' : L('Read the link'))}</span>
                    </button>
                    {linkNote && (
                      <p className="text-xs font-bold leading-relaxed" data-testid="read-link-note">{linkNote}</p>
                    )}
                  </div>

                  {offlineReader !== 'unsupported' && (
                    <p className="text-xs font-bold leading-relaxed" data-testid="offline-reader-status" role="status">
                      {offlineReader === 'ready'
                        ? (isAr ? 'القارئ والقراءة على الجهاز جاهزين للعمل بدون إنترنت.' : L('The reader and on-device reading are ready to work offline.'))
                        : (isAr ? 'لسه بنجهّز القارئ للعمل بدون إنترنت. افتحيه مرة واحدة وإنت متصلة.' : L('Still getting the reader ready for offline use. Open it once while connected.'))}
                    </p>
                  )}
                </section>


            {/* Reading History */}
            {readingHistory.length > 0 && (
              <section
                aria-labelledby="reading-history-title"
                className="p-5 rounded-[16px] bg-[#1A1A1F] border-2 border-[#232327] dark:border-[#232327] shadow-sm space-y-3"
              >
                <div className="flex flex-col items-stretch gap-3 border-b border-[#232327] pb-3">
                  <h3 id="reading-history-title" className="text-xs font-bold text-white flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#E4C766]" />
                    <span>{isAr ? 'سجل القراءة واستئناف الموضع' : L('Reading History & Progress Resume')}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      clearDocumentReadingHistory();
                      setReadingHistory([]);
                      void clearDocumentFiles();
                    }}
                    className="self-start min-h-[48px] px-4 py-2 rounded-[12px] border-2 border-[#C43D4D]/50 text-[#C43D4D] dark:text-[#FFA4A4] hover:bg-[#C43D4D]/10 text-xs font-bold cursor-pointer transition-colors flex items-center"
                  >
                    {isAr ? 'مسح السجل' : L('Clear History')}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {readingHistory.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-[16px] bg-[#141419] border border-[#C9A227]/20 flex items-stretch text-xs overflow-hidden"
                    >
                      <button
                        type="button"
                        data-testid="reading-history-open"
                        onClick={() => resumeFromHistory(item)}
                        aria-label={isAr
                          ? `افتح ${item.title} عند صفحة ${item.lastPageNumber}`
                          : L(`Open ${item.title} at page ${item.lastPageNumber}`)}
                        className="flex-1 min-h-[48px] p-3.5 text-start flex flex-col gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
                      >
                        <span className="font-bold text-white block truncate">{item.title}</span>
                        <span className="text-[#A7A7AD] text-xs">
                          {item.fileType.toUpperCase()} · {isAr ? `صفحة ${item.lastPageNumber}` : `Page ${item.lastPageNumber}`}
                        </span>
                        <span className="text-xs text-[#E4C766]">{item.wordCount} {isAr ? 'كلمة' : L('words')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          removeDocumentReadingHistoryItem(item.id);
                          if (item.fileKey) void deleteDocumentFile(item.fileKey);
                          setReadingHistory(getDocumentReadingHistory());
                        }}
                        aria-label={isAr ? `حذف ${item.title} من السجل` : L(`Remove ${item.title} from history`)}
                        className="min-w-[48px] min-h-[48px] flex items-center justify-center text-[#A7A7AD] hover:text-[#C43D4D] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
                        title={isAr ? 'حذف' : L('Remove')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════
            SUBPHASE 6.3: ASK YOUR CONTENT & QUIZZES
           ═══════════════════════════════════════════════════════════════ */}
        {activeTab === 'ask_content' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Shared document state. Ask, Quiz and Study Notes all read the document
                opened in the Reader tab, so say which one that is (or that there is
                none) and offer the upload right here instead of sending the user back
                to another tab to guess. */}
            <div
              data-testid="ask-document-status"
              className="lg:col-span-2 p-4 rounded-[16px] bg-[#141419] border-2 border-[#232327] dark:border-[#C9A227]/30 shadow-sm flex flex-col gap-3 text-xs"
            >
              <div role="status" aria-live="polite" className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-[#E4C766] shrink-0" aria-hidden="true" />
                <span className="text-white font-bold break-words [overflow-wrap:anywhere]">
                  {docPages.length > 0
                    ? (isAr
                        ? `المستند الحالي: ${docTitle} (${docPages.length} صفحة)`
                        : `Current document: ${docTitle} (${docPages.length} ${docPages.length === 1 ? 'page' : 'pages'})`)
                    : (isAr
                        ? 'مفيش مستند محمّل لحد دلوقتي. الأدوات دي بتشتغل على مستند بتفتحه من هنا.'
                        : L('No document loaded yet. These tools work on a document you upload here.'))}
                </span>
              </div>
              <input
                ref={docInputRef}
                type="file"
                data-testid="ask-doc-upload-input"
                accept=".pdf,.docx,.epub,.txt"
                onChange={handleDocUpload}
                className="hidden"
                id="ask-document-file-input"
                aria-label={isAr ? 'اختر ملف مستند' : L('Choose document file')}
              />
              <button
                type="button"
                onClick={() => docInputRef.current?.click()}
                className="w-full min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>
                  {docPages.length > 0
                    ? (isAr ? 'تغيير المستند' : L('Change document'))
                    : (isAr ? 'رفع مستند' : L('Upload document'))}
                </span>
              </button>
            </div>

            {/* Ask Document Q&A */}
            <section
              data-testid="ask-content-panel"
              aria-labelledby="ask-doc-title"
              className="p-5 rounded-[16px] bg-[#1A1A1F] border-2 border-[#232327] dark:border-[#232327] shadow-sm space-y-4"
            >
              <h2 id="ask-doc-title" className="text-sm font-bold text-white flex items-center gap-2 border-b border-[#232327] pb-3">
                <HelpCircle className="w-4 h-4 text-[#E4C766]" />
                <span>{isAr ? 'اسأل المستند (باستشهاد أرقام الصفحات)' : L('Ask Document (With Page Citations)')}</span>
              </h2>

              <div className="flex flex-col gap-2">
                <input
                  type="text"
                  value={contentQuestion}
                  onChange={(e) => setContentQuestion(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAskContent()}
                  placeholder={isAr ? 'اكتب سؤالك عن المستند' : L('Ask a question from document...')}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#0C0C0F] border-2 border-[#232327] dark:border-[#232327] text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:ring-2 focus:ring-[#C9A227]"
                />
                <button
                  type="button"
                  onClick={handleAskContent}
                  disabled={isAskingContent || !contentQuestion.trim()}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isAskingContent ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  <span>{isAr ? 'اسأل' : L('Ask')}</span>
                </button>
              </div>

              {contentAnswer && (
                <div className="p-3.5 rounded-[16px] bg-[#141419] border border-[#C9A227]/40 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-[#E4C766] font-bold">
                    <span>{isAr ? 'الإجابة الموثقة:' : L('Grounded Answer:')}</span>
                    {contentAnswer.citationPage && <span>{isAr ? `صفحة ${contentAnswer.citationPage}` : `Page ${contentAnswer.citationPage}`}</span>}
                  </div>
                  <p className="text-white leading-relaxed">{contentAnswer.answer}</p>
                </div>
              )}
            </section>

            {/* Quiz Generator */}
            <section
              data-testid="quiz-notes-panel"
              aria-labelledby="quiz-gen-title"
              className="p-5 rounded-[16px] bg-[#1A1A1F] border-2 border-[#232327] dark:border-[#232327] shadow-sm space-y-4"
            >
              <div className="flex flex-col items-stretch gap-3 border-b border-[#232327] pb-3">
                <h2 id="quiz-gen-title" className="text-sm font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#E4C766]" />
                  <span>{isAr ? 'مولد الاختبارات التدريبية الميسرة' : L('Accessible Practice Quiz Generator')}</span>
                </h2>
                <button
                  type="button"
                  onClick={handleGenerateQuiz}
                  disabled={isGeneratingQuiz}
                  className="w-full min-h-[48px] px-3 py-1.5 justify-center rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isGeneratingQuiz ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  <span>{isAr ? 'توليد اختبار' : L('Generate Quiz')}</span>
                </button>
              </div>

              {/* Quiz Settings */}
              <div className="space-y-3 text-xs">
                <div className="space-y-1.5">
                  <span className="text-[#A7A7AD] font-bold text-xs block">{isAr ? 'النوع:' : L('Type:')}</span>
                  <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'all' as const, labelAr: 'شامل', labelEn: 'All' },
                    { id: 'mcq' as const, labelAr: 'اختيار', labelEn: 'MCQ' },
                    { id: 'true_false' as const, labelAr: 'صواب/خطأ', labelEn: 'True/False' },
                    { id: 'short_answer' as const, labelAr: 'إجابة قصيرة', labelEn: 'Short Answer' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setQuizType(t.id)}
                      aria-pressed={quizType === t.id}
                      className={`px-3 min-h-[48px] rounded-[12px] font-bold transition-colors cursor-pointer border-2 ${
                        quizType === t.id ? 'bg-[#C9A227] text-white border-[#C9A227] shadow-sm' : 'bg-white text-[#08080A] border-[#232327] shadow-sm dark:bg-transparent dark:text-[#A7A7AD] dark:border-[#232327] hover:text-[#08080A]'
                      }`}
                    >
                      {isAr ? t.labelAr : L(t.labelEn)}
                    </button>
                  ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[#A7A7AD] font-bold text-xs block">{isAr ? 'المستوى:' : L('Difficulty:')}</span>
                  <div className="grid grid-cols-3 gap-2">
                  {(['easy', 'medium', 'hard'] as const).map((diff) => (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => setQuizDifficulty(diff)}
                      aria-pressed={quizDifficulty === diff}
                      className={`px-3 min-h-[48px] rounded-[12px] font-bold transition-colors cursor-pointer border-2 ${
                        quizDifficulty === diff ? 'bg-[#C9A227] text-white border-[#C9A227] shadow-sm' : 'bg-white text-[#08080A] border-[#232327] shadow-sm dark:bg-transparent dark:text-[#A7A7AD] dark:border-[#232327] hover:text-[#08080A]'
                      }`}
                    >
                      {isAr ? ({ easy: 'سهل', medium: 'متوسط', hard: 'صعب' } as const)[diff] : L(diff === 'easy' ? 'Easy' : diff === 'medium' ? 'Medium' : 'Hard')}
                    </button>
                  ))}
                  </div>
                </div>
              </div>

              <p className="text-xs text-[#A7A7AD] leading-relaxed" data-testid="quiz-privacy">
                {isAr
                  ? 'الخصوصية: عند توليد الاختبار بيتبعت نص المستند للذكاء الاصطناعي عشان يألف الأسئلة. الأسئلة مولدة آلياً ومش من واضع المنهج، فراجعها.'
                  : L('Privacy: when you generate a quiz, the document text is sent to the AI to write the questions. The questions are machine-made, not the author\'s, so check them.')}
              </p>
              {isGeneratingQuiz && (
                <p role="status" className="text-xs font-bold text-white">{isAr ? 'جارٍ توليد الأسئلة من المستند...' : L('Writing questions from your document...')}</p>
              )}
              {quizError && (
                <div role="alert" data-testid="quiz-error" className="p-3 rounded-[12px] bg-[#B08F1F]/50 border border-[#C9A227] text-xs text-white leading-relaxed">{quizError}</div>
              )}

              {/* Generated Quiz Items */}
              {generatedQuiz && (
                <div className="space-y-4 text-xs">
                  <p className="text-xs text-[#FFA4A4] italic">{generatedQuiz.isAiGeneratedNotice}</p>
                  {generatedQuiz.questions.map((q, qIdx) => (
                    <div key={q.id} className="p-3.5 rounded-[16px] bg-[#141419] border border-[#C9A227]/30 space-y-2">
                      <p className="font-bold text-white">
                        {qIdx + 1}. {q.question}
                      </p>
                      {q.options && q.type !== 'short_answer' && (
                        <div
                          role="radiogroup"
                          aria-label={isAr ? `خيارات السؤال ${qIdx + 1}` : L(`Answer options for question ${qIdx + 1}`)}
                          className="space-y-1.5"
                        >
                          {q.options.map((opt, optIdx) => {
                            const isChosen = quizAnswers[q.id] === optIdx;
                            const isCorrect = q.correctOptionIndex === optIdx;
                            return (
                              <button
                                key={optIdx}
                                type="button"
                                role="radio"
                                aria-checked={isChosen}
                                onClick={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                                className={`w-full p-2 rounded-[12px] text-start transition-all cursor-pointer ${
                                  isChosen
                                    ? isCorrect
                                      ? 'bg-[#C9A227]/30 border border-[#C9A227] text-[#E4C766]'
                                      : 'bg-[#C43D4D]/30 border border-[#C43D4D] text-[#FFA4A4]'
                                    : 'bg-[#0C0C0F] border border-[#232327] text-[#A7A7AD] hover:text-white'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {q.options && q.type !== 'short_answer' && (
                        <div className="space-y-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => setRevealedShortAnswers((prev) => ({ ...prev, [q.id]: true }))}
                            className="px-3 min-h-[48px] rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-xs font-bold cursor-pointer"
                          >
                            {isAr ? 'اعرض الإجابة الصحيحة' : L('Show correct answer')}
                          </button>
                          {revealedShortAnswers[q.id] && (
                            <div className="p-2.5 rounded-[12px] bg-[#C9A227]/20 border border-[#C9A227]/40 text-xs space-y-1">
                              <span className="font-bold text-[#E4C766] block">{isAr ? 'الإجابة الصحيحة:' : L('Correct answer:')}</span>
                              <p className="text-white">{q.options[q.correctOptionIndex ?? 0]}</p>
                              <p className="text-xs text-[#A7A7AD]">{q.groundedExplanation}</p>
                            </div>
                          )}
                        </div>
                      )}

                      {q.type === 'short_answer' && (
                        <div className="space-y-2 pt-1">
                          <input
                            type="text"
                            value={shortAnswers[q.id] || ''}
                            onChange={(e) => setShortAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                            placeholder={isAr ? 'اكتب إجابتك هنا...' : L('Type your answer here...')}
                            className="min-h-[48px] w-full px-4 py-2.5 rounded-[12px] bg-[#0C0C0F] border border-[#232327] text-white text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:ring-2 focus:ring-[#C9A227]"
                            aria-label={isAr ? `إجابة السؤال ${qIdx + 1}` : `Answer for question ${qIdx + 1}`}
                          />
                          <div className="flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => setRevealedShortAnswers((prev) => ({ ...prev, [q.id]: true }))}
                              className="px-3 py-1 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-xs font-bold cursor-pointer"
                            >
                              {isAr ? 'عرض الإجابة النموذجية' : L('Show Model Answer')}
                            </button>
                          </div>
                          {revealedShortAnswers[q.id] && (
                            <div className="p-2.5 rounded-[12px] bg-[#C9A227]/20 border border-[#C9A227]/40 text-xs space-y-1">
                              <span className="font-bold text-[#E4C766] block">{isAr ? 'الإجابة النموذجية المستخرجة:' : L('Model Answer:')}</span>
                              <p className="text-white">{q.correctAnswerText}</p>
                              <p className="text-xs text-[#A7A7AD] pt-1">{isAr ? 'التفسير المدعوم:' : L('Grounded explanation:')} {q.groundedExplanation}</p>
                            </div>
                          )}
                        </div>
                      )}

                      {quizAnswers[q.id] !== undefined && q.type !== 'short_answer' && (
                        <p className="text-xs text-[#E4C766] pt-1">
                          {isAr ? 'التفسير المدعوم:' : L('Grounded explanation:')} {q.groundedExplanation}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Structured Study Notes Generator */}
            <section
              aria-labelledby="study-notes-title"
              className="lg:col-span-2 p-5 rounded-[16px] bg-[#1A1A1F] border-2 border-[#232327] dark:border-[#232327] shadow-sm space-y-4 shadow-sm"
            >
              <div className="flex flex-col items-stretch gap-3 border-b border-[#232327] pb-3">
                <h2 id="study-notes-title" className="text-sm font-bold text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#E4C766]" />
                  <span>{isAr ? 'المذكرة الدراسية المنظمة الميسرة' : L('Structured Study Notes Guide')}</span>
                </h2>
                <button
                  type="button"
                  onClick={handleGenerateStudyNotes}
                  disabled={isGeneratingNotes}
                  className="w-full min-h-[48px] px-3 py-1.5 justify-center rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isGeneratingNotes ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  <span>{isAr ? 'توليد مذكرة دراسية' : L('Generate Study Notes')}</span>
                </button>
              </div>

              <p className="text-xs text-[#A7A7AD] leading-relaxed">
                {isAr
                  ? 'الخصوصية: عند توليد المذكرة بيتبعت نص المستند للذكاء الاصطناعي. المذكرة مولدة آلياً، راجعها مع المصدر.'
                  : L('Privacy: when you generate notes, the document text is sent to the AI. The notes are machine-made, so check them against the source.')}
              </p>
              {isGeneratingNotes && (
                <p role="status" className="text-xs font-bold text-white">{isAr ? 'جارٍ إعداد المذكرة من المستند...' : L('Preparing notes from your document...')}</p>
              )}
              {notesError && (
                <div role="alert" data-testid="notes-error" className="p-3 rounded-[12px] bg-[#B08F1F]/50 border border-[#C9A227] text-xs text-white leading-relaxed">{notesError}</div>
              )}

              {structuredNotes && (
                <div className="p-4 rounded-[16px] bg-[#141419] border border-[#C9A227]/30 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-sm text-white">{structuredNotes.title}</h3>
                    <button
                      type="button"
                      onClick={() => {
                        const content = `${structuredNotes.title}\n\n${structuredNotes.summary}\n\n` +
                          structuredNotes.sections.map((s) => `## ${s.heading}\n${s.points.map((p) => `- ${p}`).join('\n')}`).join('\n\n') +
                          `\n\n### أسئلة المراجعة:\n` + structuredNotes.reviewQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n');
                        navigator.clipboard.writeText(content);
                        toast.success(isAr ? 'تم نسخ المذكرة الدراسية' : L('Study notes copied to clipboard'));
                      }}
                      className="px-2.5 py-1 rounded-[12px] bg-[#1A1A1F] hover:bg-[#C9A227]/30 text-white flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{isAr ? 'نسخ المذكرة' : L('Copy Notes')}</span>
                    </button>
                  </div>

                  <p className="text-[#A7A7AD] leading-relaxed border-b border-[#232327] pb-2">{structuredNotes.summary}</p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    {structuredNotes.sections.map((sec, sIdx) => (
                      <div key={sIdx} className="p-3 rounded-[12px] bg-[#0C0C0F] border border-[#232327] space-y-1.5">
                        <span className="font-bold text-[#E4C766] block">{sec.heading}</span>
                        <ul className="list-disc list-inside text-[#A7A7AD] space-y-1">
                          {sec.points.map((pt, pIdx) => (
                            <li key={pIdx}>{pt}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>

                  {structuredNotes.reviewQuestions.length > 0 && (
                    <div className="pt-2 border-t border-[#232327]">
                      <span className="font-bold text-white block mb-1">{isAr ? 'أسئلة مراجعة وتثبيت المفاهيم:' : L('Concept Review Questions:')}</span>
                      <ol className="list-decimal list-inside text-[#E4C766] space-y-0.5">
                        {structuredNotes.reviewQuestions.map((rq, rqIdx) => (
                          <li key={rqIdx} className="text-[#A7A7AD]"><span className="text-white">{rq}</span></li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════
            SUBPHASE 6.4: ADVANCED READING (TABLES, MATH, VOCAB, BRAILLE)
           ═══════════════════════════════════════════════════════════════ */}
        {activeTab === 'advanced' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
              {/* Accessible Table Reader */}
              <section
                aria-labelledby="table-reader-title"
                className="p-5 rounded-[16px] bg-[#1A1A1F] border-2 border-[#232327] dark:border-[#232327] shadow-sm space-y-4 h-full flex flex-col"
              >
                {/* Uniform card header: numbered icon tile + title (same organization as the home hub) */}
                <div className="flex items-center justify-center gap-3 border-b border-[#232327] pb-3">
                  <span className="relative shrink-0">
                    <span className="w-10 h-10 rounded-[12px] bg-[#C9A227]/10 text-[#E4C766] flex items-center justify-center">
                      <Grid className="w-5 h-5" aria-hidden="true" />
                    </span>
                  </span>
                  <h2 id="table-reader-title" className="text-sm font-bold text-white min-w-0 leading-snug text-center">
                    <span>{isAr ? 'قارئ الجداول الميسر خلية بخلية' : L('Accessible Cell-by-Cell Table Reader')}</span>
                  </h2>
                </div>

                <p className="text-center text-[#A7A7AD] text-xs leading-relaxed">
                  {isAr
                    ? 'بيقرا الجدول اللي في المستند اللي فتحته خلية خلية. استخدم الأسهم للتنقل، وكل خلية بتتقرا لوحدها.'
                    : L('Reads the table in your loaded document one cell at a time. Use the arrows to move; each cell is announced on its own.')}
                </p>
                <p className="text-center text-[#E4C766] text-xs font-bold" data-testid="table-source">
                  {tableSourceIsDocument
                    ? (isAr ? `الجدول من المستند: ${docTitle}` : `Table from your document: ${docTitle}`)
                    : (isAr ? 'مفيش مستند محمّل — افتح مستند من تبويب قارئ المستندات الأول وهيبقى جدوله هنا.' : L('No document loaded - open one in the Reader tab first and its table will appear here.'))}
                </p>

                {tableSourceIsDocument && !documentHasTable && (
                  <p className="text-[#A7A7AD] text-xs leading-relaxed font-bold" data-testid="table-none">
                    {isAr
                      ? 'مفيش جدول في المستند ده. لو الجدول صورة جوه المستند، محتاج تحويل الصفحة لنص الأول.'
                      : L('No table found in this document. If the table is an image inside the document, the page has to be converted to text first.')}
                  </p>
                )}

                {parsedTable && tableSourceIsDocument && documentHasTable && (
                  <div className="space-y-3 text-xs">
                    <p className="text-[#A7A7AD] leading-relaxed">{parsedTable.tableSummary}</p>

                    {/* Cell Navigation D-Pad */}
                    <div className="p-3 rounded-[16px] bg-[#141419] border border-[#C9A227]/30 flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleNavigateTableCell(-1, 0)}
                        className="w-full min-h-[48px] px-3 py-1.5 justify-center rounded-[12px] bg-[#C9A227] text-white font-bold"
                      >
                        {isAr ? 'أعلى' : 'Up'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNavigateTableCell(1, 0)}
                        className="w-full min-h-[48px] px-3 py-1.5 justify-center rounded-[12px] bg-[#C9A227] text-white font-bold"
                      >
                        {isAr ? 'أسفل' : L('Down')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNavigateTableCell(0, isAr ? 1 : -1)}
                        className="w-full min-h-[48px] px-3 py-1.5 justify-center rounded-[12px] bg-[#C9A227] text-white font-bold"
                      >
                        {isAr ? 'يمين' : L('Left')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNavigateTableCell(0, isAr ? -1 : 1)}
                        className="w-full min-h-[48px] px-3 py-1.5 justify-center rounded-[12px] bg-[#C9A227] text-white font-bold"
                      >
                        {isAr ? 'يسار' : L('Right')}
                      </button>
                    </div>

                    {/* Current Cell Announcement */}
                    <div className="p-3 rounded-[12px] bg-[#0C0C0F] border border-[#232327] font-bold text-white">
                      <span>{isAr ? 'الخلية النشطة:' : L('Active Cell:')} </span>
                      <span className="text-[#E4C766]">
                        [{parsedTable.headers[tableSelectedCell.col] || `Col ${tableSelectedCell.col + 1}`}]:{' '}
                        {parsedTable.rows[tableSelectedCell.row]?.[tableSelectedCell.col] || '—'}
                      </span>
                    </div>
                  </div>
                )}
              </section>

              {/* Accessible Math Reader */}
              <section
                aria-labelledby="math-reader-title"
                className="p-5 rounded-[16px] bg-[#1A1A1F] border-2 border-[#232327] dark:border-[#232327] shadow-sm space-y-4 h-full flex flex-col"
              >
                <div className="flex items-center justify-center gap-3 border-b border-[#232327] pb-3">
                  <span className="relative shrink-0">
                    <span className="w-10 h-10 rounded-[12px] bg-[#C9A227]/10 text-[#E4C766] flex items-center justify-center">
                      <Calculator className="w-5 h-5" aria-hidden="true" />
                    </span>
                  </span>
                  <h2 id="math-reader-title" className="text-sm font-bold text-white min-w-0 leading-snug text-center">
                    <span>{isAr ? 'قارئ المعادلات الرياضية اللفظي' : L('Accessible Math Equation Verbalizer')}</span>
                  </h2>
                </div>

                <p className="text-center text-[#A7A7AD] text-xs leading-relaxed">
                  {isAr
                    ? 'اكتب أو الصق معادلة بصيغة LaTeX، واضغط "انطق المعادلة" عشان تسمعها بالكلام.'
                    : L('Type or paste a LaTeX equation, then press Verbalize to hear it read out in words.')}
                </p>

                <div className="space-y-3 text-xs">
                  <input
                    type="text"
                    value={sampleMathText}
                    onChange={(e) => setSampleMathText(e.target.value)}
                    placeholder={isAr ? 'مثال: \\frac{a + b}{c} = \\sqrt{x^2 + y^2}' : 'e.g. \\frac{a + b}{c} = \\sqrt{x^2 + y^2}'}
                    className="min-h-[48px] w-full px-4 py-2.5 rounded-[12px] bg-[#0C0C0F] border border-[#232327] text-white font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:ring-2 focus:ring-[#C9A227]"
                    aria-label={isAr ? 'صيغة المعادلة الرياضية' : L('Mathematical expression formula')}
                  />

                  <ListenButton isAr={isAr} onSpeak={() => handleVerbalizeMath()} className="w-full min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white font-bold flex items-center justify-center gap-2 cursor-pointer" iconClassName="w-4 h-4" label={isAr ? 'نطق المعادلة لفظياً' : L('Verbalize Equation Aloud')} />

                  {verbalizedMath && (
                    <div className="p-3.5 rounded-[16px] bg-[#141419] border border-[#C9A227]/40 space-y-1">
                      <span className="text-xs text-[#E4C766] font-bold">{isAr ? 'النطق اللفظي الميسر:' : L('Accessible Spoken Form:')}</span>
                      <p className="text-white leading-relaxed">{verbalizedMath}</p>
                    </div>
                  )}
                </div>
              </section>
            </div>

            {/* Braille Compatibility Exporter */}
            <section
              aria-labelledby="braille-title"
              className="p-5 rounded-[16px] bg-[#1A1A1F] border-2 border-[#232327] dark:border-[#232327] shadow-sm space-y-4"
            >
              <div className="flex items-center justify-center gap-3 border-b border-[#232327] pb-3">
                <span className="relative shrink-0">
                  <span className="w-10 h-10 rounded-[12px] bg-[#C9A227]/10 text-[#E4C766] flex items-center justify-center">
                    <BookMarked className="w-5 h-5" aria-hidden="true" />
                  </span>
                </span>
                <h2 id="braille-title" className="text-sm font-bold text-white min-w-0 leading-snug text-center">
                  <span>{isAr ? 'التوافق مع أجهزة برايل الإلكترونية' : L('Refreshable Braille Display Compatibility')}</span>
                </h2>
              </div>
              <div className="flex flex-col items-stretch gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([brailleOutput], { type: 'text/plain;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'rafiqi_braille_text.brf';
                    a.click();
                    URL.revokeObjectURL(url);
                    toast.success(isAr ? 'تم تنزيل ملف برايل' : L('Braille file downloaded'));
                  }}
                  className="w-full min-h-[48px] px-3 py-1.5 justify-center rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تنزيل ملف .BRF' : L('Download .BRF')}</span>
                </button>
              </div>

              <p className="text-center text-[#A7A7AD] text-xs leading-relaxed">
                {isAr
                  ? 'اكتب أي نص عشان يتحول لرموز برايل يونيكود تقدر تعرضها على شاشة برايل، وتنزلها كملف .BRF.'
                  : L('Type any text to turn it into Unicode Braille for a refreshable display, and download it as a .BRF file.')}
              </p>

              <div className="space-y-3 text-xs">
                <input
                  type="text"
                  value={brailleInputText}
                  onChange={(e) => handleConvertBraille(e.target.value)}
                  placeholder={isAr ? 'اكتب نصاً لتحويله إلى رموز برايل...' : L('Type text to convert to Braille...')}
                  className="min-h-[48px] w-full px-4 py-2.5 rounded-[12px] bg-[#0C0C0F] border border-[#232327] text-white text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:ring-2 focus:ring-[#C9A227]"
                />

                <div className="p-4 rounded-[16px] bg-[#141419] border border-[#C9A227]/40 text-lg tracking-widest text-[#E4C766] select-all font-mono">
                  {brailleOutput || '⠀'}
                </div>

                <p className="text-xs text-[#A7A7AD]">
                  {isAr
                    ? 'ملاحظة: التحويل لبرايل العربي الموحد (Grade 1) بترميز يونيكود. ملف .BRF يصلح للطابعات البارزة وأجهزة العرض اللي بتقبل برايل يونيكود. أما قارئ الشاشة فبيحوّل النص العادي لبرايل بنفسه على جهازك المتصل، ومش محتاج الملف ده.'
                    : L('Note: converts to Unified Arabic Grade 1 Unicode Braille. The .BRF file suits embossers and displays that accept Unicode braille. Your screen reader already translates plain text to braille on a connected display and does not need this file.')}
                </p>
              </div>
            </section>

            {/* Vocabulary & Terminology Assistant */}
            <section
              aria-labelledby="vocab-assistant-title"
              className="p-5 rounded-[16px] bg-[#1A1A1F] border-2 border-[#232327] dark:border-[#232327] shadow-sm space-y-4"
            >
              <div className="flex flex-col items-stretch gap-3 border-b border-[#232327] pb-3">
                <h2 id="vocab-assistant-title" className="text-sm font-bold text-white flex items-center gap-2">
                  <BookMarked className="w-4 h-4 text-[#E4C766]" />
                  <span>{isAr ? 'قاموس المفردات والمصطلحات الأكاديمية المحفوظة' : L('Saved Vocabulary & Academic Terminology')}</span>
                </h2>
              </div>

              <div className="flex flex-col gap-2 text-xs">
                <input
                  type="text"
                  value={lookupWord}
                  onChange={(e) => setLookupWord(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleLookupWord()}
                  placeholder={isAr ? 'اكتب كلمة أو مصطلح' : L('Search term explanation and translation...')}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#0C0C0F] border-2 border-[#232327] dark:border-[#232327] text-white text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:ring-2 focus:ring-[#C9A227]"
                />
                <button
                  type="button"
                  onClick={handleLookupWord}
                  disabled={isLookingUpVocab || !lookupWord.trim()}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isLookingUpVocab ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  <span>{isAr ? 'ابحث' : L('Search')}</span>
                </button>
              </div>

              {lookupResult && (
                <div className="p-3.5 rounded-[16px] bg-[#141419] border border-[#C9A227]/40 space-y-1 text-xs">
                  <div className="flex justify-between items-center text-[#E4C766] font-bold">
                    <span>{lookupResult.word}</span>
                    <span className="text-xs text-[#E4C766]">{lookupResult.translation}</span>
                  </div>
                  <p className="text-white leading-relaxed">{lookupResult.definition}</p>
                </div>
              )}

              {savedVocabulary.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[#232327]">
                  <span className="text-xs font-bold text-white block">{isAr ? 'المفردات المحفوظة:' : L('Saved Terms:')}</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {savedVocabulary.map((v) => (
                      <div key={v.id} className="p-2.5 rounded-[12px] bg-[#0C0C0F] border border-[#232327] flex items-center justify-between gap-2">
                        <div>
                          <strong className="text-[#E4C766] block">{v.word}</strong>
                          <span className="text-xs text-[#A7A7AD] line-clamp-1">{v.definition}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            removeVocabularyWord(v.id);
                            setSavedVocabulary(getSavedVocabulary());
                          }}
                          className="text-[#A7A7AD] hover:text-[#C43D4D] p-1 cursor-pointer"
                          title={isAr ? 'حذف' : L('Delete')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

      </div>
    </div>
  );
}
