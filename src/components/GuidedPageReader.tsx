import React, { useRef, useState } from 'react';
import { BookOpen, X } from 'lucide-react';
import LiveScanGuide from './LiveScanGuide';
import { readCameraPage } from '../lib/onDeviceOcr';
import { saveScannedPage } from '../lib/scannedBookStore';
import { speak } from '../lib/tts';
import { L } from '../lib/translations';

/**
 * Guided page scanning in the Visual Assistant: voice-guided framing with
 * auto-capture, on-device OCR, and the page read aloud right away. Every
 * finished page is saved into a scanned book on the device, so pages survive
 * the app closing and the book opens in the document reader with resume and
 * read-aloud highlighting. Free and offline: no network, no paid API.
 */

type Lang = 'ar' | 'en' | 'fr';

interface Props {
  lang: Lang;
  onClose: () => void;
}

export default function GuidedPageReader({ lang, onClose }: Props) {
  const isAr = lang === 'ar';
  const speechLang = lang === 'ar' ? 'Arabic' : lang === 'fr' ? 'French' : 'English';
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [note, setNote] = useState('');
  const [pageCount, setPageCount] = useState(0);
  const pageCountRef = useRef(0);
  // One book per scanning session; every finished page is saved immediately.
  const bookKeyRef = useRef(`camera_book_${Date.now()}`);
  const titleRef = useRef(
    isAr ? `صفحات مصوّرة ${new Date().toLocaleDateString('ar-EG')}` : `Photographed pages ${new Date().toLocaleDateString()}`
  );

  const say = (text: string) => {
    setNote(text);
    speak(text, speechLang);
  };

  const handleCapture = async (file: File) => {
    setBusy(true);
    say(isAr ? 'بنقرا الصفحة اللي صورتها على الجهاز...' : L('Reading the page you photographed on this device...'));
    const result = await readCameraPage(file);
    if (result.ok === false) {
      setBusy(false);
      const msg =
        result.reason === 'empty'
          ? (isAr
            ? 'الصفحة اتصوّرت بس مقدرناش نلاقي فيها كلام واضح. جرّبي إضاءة أحسن أو ثبّتي الموبايل أكتر.'
            : L('The photo was taken but I could not find clear text on it. Try better light or hold the phone steadier.'))
          : result.reason === 'timeout'
            ? (isAr
              ? 'القراءة خدت وقت طويل أوي ووقفت. جرّبي صورة أوضح أو إضاءة أحسن.'
              : L('Reading took too long and stopped. Try a clearer photo or better light.'))
            : (isAr
              ? 'مقدرناش نقرا الصفحة دي على الجهاز. جرّبي صورة أوضح أو إضاءة أحسن.'
              : L('Could not read this page on the device. Try a clearer photo or better light.'));
      say(msg);
      return;
    }
    const pageNum = pageCountRef.current + 1;
    pageCountRef.current = pageNum;
    setPageCount(pageNum);
    setBusy(false);
    // Save right away: closing the app must never cost the pages already read.
    void saveScannedPage(bookKeyRef.current, titleRef.current, pageNum, {
      page: pageNum,
      text: result.text,
      confidence: 0,
      lowConfidence: result.lowConfidence,
    }).catch(() => { /* storage full or blocked: the reading still works */ });
    const prefix = result.lowConfidence
      ? (isAr ? `صفحة ${pageNum}. القراءة ممكن يكون فيها أخطاء. ` : `Page ${pageNum}. This reading may contain errors. `)
      : (isAr ? `صفحة ${pageNum}. ` : `Page ${pageNum}. `);
    setNote(
      isAr
        ? `تمت إضافة صفحة ${pageNum} لكتاب "${titleRef.current}" وبقراها دلوقتي.`
        : L(`Page ${pageNum} added to "${titleRef.current}"; reading it now.`)
    );
    setSpeaking(true);
    speak(prefix + result.text, speechLang, {
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  return (
    <section
      aria-label={isAr ? 'تصوير صفحات كتاب بتوجيه صوتي' : L('Guided page scanner')}
      data-testid="guided-page-reader"
      className="rounded-[16px] bg-white dark:bg-[#0C0C0F] border-2 border-[#232327] dark:border-[#B08F1F] shadow-xl p-4 sm:p-5 space-y-3 text-start"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[#C9A227] dark:text-[#C9A227]">
          <BookOpen className="w-4 h-4" />
          <h2 className="text-base font-bold text-[#08080A] dark:text-[#F4F1EA]">
            {isAr ? 'تصوير صفحات كتاب بتوجيه صوتي' : L('Guided page scanner')}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={isAr ? 'قفل تصوير الصفحات' : L('Close the page scanner')}
          data-testid="guided-reader-close"
          className="min-w-[48px] min-h-[48px] rounded-[12px] border-2 border-[#232327] dark:border-[#232327] text-[#08080A] dark:text-white flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
      <p className="text-xs leading-relaxed text-[#6E6E75] dark:text-[#A7A7AD]">
        {isAr
          ? 'وجّهي الكاميرا للصفحة، ولما تبقى واضحة وثابتة بصوّر لوحدي وبقراها. كل صفحة بتتحفظ في كتاب في قارئ المستندات، يشتغل من غير نت.'
          : L('Point the camera at the page; when it stays clear and steady I photograph it myself and read it. Every page is saved into a book in the document reader, working offline.')}
      </p>
      <LiveScanGuide
        isAr={isAr}
        busy={busy || speaking}
        onCapture={(f) => void handleCapture(f)}
        onClose={onClose}
      />
      {note && (
        <p role="status" className="text-sm font-bold leading-relaxed text-[#08080A] dark:text-white" data-testid="guided-reader-note">
          {note}
        </p>
      )}
      {pageCount > 0 && (
        <p className="text-xs font-bold text-[#6E6E75] dark:text-[#A7A7AD]" data-testid="guided-reader-count">
          {isAr
            ? `${pageCount} ${pageCount === 1 ? 'صفحة' : 'صفحات'} اتحفظت في كتاب "${titleRef.current}" في قارئ المستندات.`
            : L(`${pageCount} page(s) saved in the book "${titleRef.current}" in the document reader.`)}
        </p>
      )}
    </section>
  );
}
