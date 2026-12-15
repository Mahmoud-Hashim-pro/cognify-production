import React, { useState } from 'react';
import ListenButton from './ListenButton';
import ImagePickButtons from './ImagePickButtons';
import { Camera, RefreshCw, Volume2, AlertTriangle } from 'lucide-react';
import { L } from '../lib/translations';
import { speak, stopSpeaking } from '../lib/tts';
import FollowUpAsk from './FollowUpAsk';
import { downscaleImageFile, readImageWithPrompt } from '../lib/visionRead';
import { frOf, speechLocaleOf, type UiLang } from '../lib/translations';

/**
 * Handwriting / prescription reader. One shared component, used in both
 * Communication and Visual. Starts empty, no canned text. Photo goes to the
 * shared vision function; uncertain words are marked; strong medical caveat.
 */
export default function HandwritingReader({ lang }: { lang: UiLang }) {
  const loc = (en: string, ar: string, fr?: string) => (lang === 'ar' ? ar : lang === 'fr' ? fr || frOf(en) : en);
  const isAr = lang === 'ar';
  const speakText = (text: string) => {
    if (!text) return;
    stopSpeaking();
    speak(text, speechLocaleOf(lang));
  };
  const [hwPreview, setHwPreview] = useState<string | null>(null);
  const [hwText, setHwText] = useState<string | null>(null);
  const [hwStatus, setHwStatus] = useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const [hwError, setHwError] = useState<string | null>(null);

  const handleHandwritingPicked = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setHwError(isAr ? 'اختار صورة (jpg أو png).' : L('Choose an image (jpg or png).'));
      return;
    }
    setHwError(null);
    setHwText(null);
    setHwStatus('working');
    try {
      const dataUrl = await downscaleImageFile(file, 1800, 0.9);
      setHwPreview(dataUrl);
      const prompt = isAr
        ? 'اقرأ النص المكتوب بخط اليد في الصورة كما هو بالضبط، سطر بسطر. أي كلمة مش متأكد منها اكتبها بين أقواس مربعة وعلامة استفهام هكذا [كلمة؟]. أي كلمة مش مقروءة خالص اكتب مكانها [غير مقروء]. لا تخمن ولا تكمل ولا تصحح الجرعات أو الأسماء. لو مفيش خط يد قل: لا يوجد نص مقروء.'
        : lang === 'fr'
        ? "Transcrivez l'écriture manuscrite de l'image exactement comme elle est écrite, ligne par ligne. Mettez chaque mot dont vous n'êtes pas sûr entre crochets avec un point d'interrogation, par exemple [mot ?]. Écrivez [illisible] pour tout mot que vous ne pouvez pas lire. Ne devinez pas, ne complétez pas et ne corrigez pas les doses ni les noms. S'il n'y a pas d'écriture manuscrite, dites : Aucun texte lisible."
        : 'Transcribe the handwriting in the image exactly as written, line by line. Put any word you are not sure about in square brackets with a question mark, like [word?]. Write [cannot read] for any word you cannot read at all. Do not guess, complete or correct doses or names. If there is no handwriting, say: No readable text.';
      const res = await readImageWithPrompt(dataUrl, prompt);
      if (res.ok && res.text) {
        setHwText(res.text);
        setHwStatus('done');
      } else {
        setHwStatus('error');
        setHwError(
          res.reason === 'too-large'
            ? (isAr ? 'الصورة كبيرة قوي. جرّب صورة أصغر.' : L('The image is too large. Try a smaller one.'))
            : (isAr ? 'القراءة ماحصلتش. الخدمة ماردتش، ومفيش نص متألف معروض. جرّب تاني.' : L('Reading did not happen. The service did not answer, and no invented text is shown. Try again.'))
        );
      }
    } catch {
      setHwStatus('error');
      setHwError(isAr ? 'مقدرتش أفتح الصورة دي.' : L('Could not open that image.'));
    }
  };

  return (
    <div className="space-y-4 text-start">
              <p className="text-xs text-[#A7A7AD]">
                {loc('The photo is sent to an AI service to be read. It is not saved by Rafiqi.', 'الصورة بتتبعت لخدمة ذكاء اصطناعي عشان تتقرأ. رفيقي مابيحفظهاش.')}
              </p>
              <div className="p-3.5 rounded-[12px] bg-white shadow-sm border border-[#232327] dark:bg-[#141419] dark:border-[#C9A227]/40 flex items-start gap-2.5 text-[#08080A] dark:text-[#E4C766] text-xs">
                <AlertTriangle className="w-4 h-4 shrink-0 text-[#E4C766] mt-0.5" />
                <span>
                  {loc(
                    'Medical warning: handwriting is easy to misread. Never take a medicine or dose based only on this reading. Ask the doctor or pharmacist to confirm.',
                    'تحذير طبي: الخط اليدوي سهل يتقرأ غلط. ماتاخدش دواء أو جرعة اعتمادا على القراءة دي لوحدها. اسأل الدكتور أو الصيدلي يأكد.'
                  )}
                </span>
              </div>
              <ImagePickButtons id="handwriting-upload" isAr={isAr} onChange={handleHandwritingPicked} />
              {hwPreview && (
                <img src={hwPreview} alt={loc('The photo you picked', 'الصورة اللي اخترتها')} className="max-h-56 rounded-[16px] border-2 border-[#C9A227]/40 shadow-md bg-white dark:bg-[#1A1A1F] p-1" />
              )}
              {hwStatus === 'working' && (
                <p aria-live="polite" className="text-xs text-[#A7A7AD] flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>{loc('Reading the handwriting...', 'جاري قراءة الخط...')}</span>
                </p>
              )}
              {hwError && <p role="alert" className="text-xs text-[#E58F99]">{hwError}</p>}
              {hwStatus === 'idle' && !hwText && (
                <p className="text-xs text-[#A7A7AD]">
                  {loc('Nothing read yet. Choose a photo to start.', 'لسه ماقريناش حاجة. اختار صورة عشان نبدأ.')}
                </p>
              )}
              {hwText && (
                <div className="p-5 rounded-[16px] bg-[#1A1A1F] border border-[#232327] space-y-3">
                  <p className="text-xs font-bold text-[#A7A7AD]">
                    {loc('Reading (uncertain words are in brackets):', 'القراءة (الكلمات غير المؤكدة بين أقواس):')}
                  </p>
                  <p className="text-sm text-[#F4F1EA] leading-relaxed whitespace-pre-wrap">
                    {hwText.split(/(\[[^\]]*\])/g).map((part, idx) =>
                      /^\[[^\]]*\]$/.test(part)
                        ? <span key={idx} className="px-1.5 py-0.5 rounded-[10px] bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40 font-bold">{part}</span>
                        : <span key={idx}>{part}</span>
                    )}
                  </p>
                  <ListenButton isAr={isAr} onSpeak={() => speakText(hwText)} className="px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-all" iconClassName="w-4 h-4" label={loc('Listen to Transcript', 'استمع للنص كاملاً')} />
                  <FollowUpAsk key={hwPreview || 'x'} isAr={isAr} lang={lang} imageDataUrl={hwPreview} contextText={hwText} />
                </div>
              )}
    </div>
  );
}
