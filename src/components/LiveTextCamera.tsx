import React, { useEffect, useRef, useState } from 'react';
import { Camera, Square, Volume2 } from 'lucide-react';
import { L } from '../lib/translations';
import { speak, stopSpeaking } from '../lib/tts';
import { readImageWithPrompt } from '../lib/visionRead';
import { frOf, speechLocaleOf, type UiLang } from '../lib/translations';

const INTERVAL_MS = 4000; // one frame every 4 seconds, never overlapping
const MAX_SESSION_MS = 2 * 60 * 1000; // stops by itself after 2 minutes

/**
 * Live text reading: a throttled camera loop. Every few seconds one frame goes
 * to the shared vision function, and new text is spoken. Not instant: each read
 * takes a couple of seconds. Throttling is client-side only.
 */
export default function LiveTextCamera({
  lang,
  ensureConsent,
}: {
  lang: UiLang;
  ensureConsent: (proceed: () => void) => void;
}) {
  const loc = (en: string, ar: string, fr?: string) => (lang === 'ar' ? ar : lang === 'fr' ? fr || frOf(en) : en);
  const isAr = lang === 'ar';
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const stopTimerRef = useRef<number | null>(null);
  const busyRef = useRef(false);
  const lastTextRef = useRef('');
  const [running, setRunning] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [frames, setFrames] = useState(0);

  const stop = (message?: string) => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (stopTimerRef.current) window.clearTimeout(stopTimerRef.current);
    timerRef.current = null;
    stopTimerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setRunning(false);
    if (message) setNote(message);
  };

  useEffect(() => () => stop(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const grabFrame = (): string | null => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return null;
    const scale = Math.min(1, 1000 / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    c.getContext('2d')?.drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7);
  };

  const tick = async () => {
    if (busyRef.current) return; // never stack requests
    const frame = grabFrame();
    if (!frame) return;
    busyRef.current = true;
    setFrames((n) => n + 1);
    const prompt = isAr
      ? 'اقرأ أي نص ظاهر في الصورة كما هو بالضبط، من غير شرح. لو مفيش نص واضح اكتب كلمة واحدة: NONE.'
      : lang === 'fr'
      ? "Lisez tout texte visible dans l'image exactement comme il est écrit, sans explication. S'il n'y a pas de texte clair, répondez avec le seul mot : NONE."
      : 'Read any text visible in the image exactly as written, with no explanation. If there is no clear text, reply with the single word: NONE.';
    const res = await readImageWithPrompt(frame, prompt);
    busyRef.current = false;
    if (!streamRef.current) return;
    if (res.ok && res.text) {
      const t = res.text.trim();
      if (t.toUpperCase() === 'NONE') {
        setNote(loc('No clear text in view. Move the camera slowly.', 'مفيش نص واضح قدام الكاميرا. حرّكها ببطء.'));
        return;
      }
      setNote(null);
      if (t !== lastTextRef.current) {
        lastTextRef.current = t;
        setText(t);
        stopSpeaking();
        speak(t, speechLocaleOf(lang));
      }
    } else {
      setNote(loc('The service did not answer. Trying again.', 'الخدمة ماردتش. بنحاول تاني.'));
    }
  };

  const begin = () => {
    ensureConsent(async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setNote(loc('Your browser does not support camera access.', 'متصفحك مابيدعمش الكاميرا.'));
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        lastTextRef.current = '';
        setText(null);
        setNote(null);
        setFrames(0);
        setRunning(true);
        timerRef.current = window.setInterval(tick, INTERVAL_MS);
        stopTimerRef.current = window.setTimeout(
          () => stop(loc('Stopped after 2 minutes to save data. Press start to continue.', 'وقفنا بعد دقيقتين عشان نوفر. دوس ابدأ عشان تكمل.')),
          MAX_SESSION_MS
        );
      } catch {
        setNote(loc('Could not open the camera. Check that camera access is allowed.', 'مقدرناش نفتح الكاميرا. اتأكد إن الكاميرا مسموحة.'));
      }
    });
  };

  return (
    <div className="space-y-3 text-start">
      <h2 className="text-base font-bold text-[#F4F1EA]">{loc('Live text reading', 'قراءة النص مباشرة')}</h2>
      <p className="text-xs text-[#A7A7AD]">
        {loc(
          'While this is on, one camera picture every few seconds is sent to an AI service to read the text. Pictures are not saved by Rafiqi. Press stop to end it.',
          'طول ما ده شغال، صورة واحدة من الكاميرا كل كام ثانية بتتبعت لخدمة ذكاء اصطناعي عشان تقرأ النص. رفيقي مابيحفظش الصور. دوس إيقاف عشان تنهيه.'
        )}
      </p>
      <p className="text-xs text-[#E4C766]">
        {loc(
          'It is not instant: each read takes a couple of seconds, so move slowly. It can misread. It stops by itself after 2 minutes.',
          'مش فوري: كل قراءة بتاخد كام ثانية، فحرّك الكاميرا ببطء. ممكن يغلط. بيقف لوحده بعد دقيقتين.'
        )}
      </p>
      <video ref={videoRef} playsInline muted className={running ? 'w-full max-h-64 rounded-[12px] border border-[#232327] bg-black' : 'hidden'} aria-hidden="true" />
      {!running ? (
        <button
          type="button"
          onClick={begin}
          className="px-4 py-2.5 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E4C766]"
        >
          <Camera className="w-4 h-4" />
          <span>{loc('Start live reading', 'ابدأ القراءة المباشرة')}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => stop(loc('Stopped.', 'اتوقف.'))}
          className="px-4 py-2.5 rounded-[12px] bg-[#C43D4D] hover:bg-[#C43D4D] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:border-[#C43D4D]"
        >
          <Square className="w-4 h-4" />
          <span>{loc('Stop', 'إيقاف')}</span>
        </button>
      )}
      {running && <p aria-live="polite" className="text-xs text-[#A7A7AD]">{loc(`Reading... pictures sent so far: ${frames}`, `بنقرأ... الصور المبعوتة لحد دلوقتي: ${frames}`)}</p>}
      {!running && !text && !note && <p className="text-xs text-[#A7A7AD]">{loc('Nothing read yet.', 'لسه ماقريناش حاجة.')}</p>}
      {note && <p role="status" aria-live="polite" className="text-xs text-[#A7A7AD]">{note}</p>}
      {text && (
        <div className="p-4 rounded-[12px] bg-[#1A1A1F] border border-[#232327] space-y-2">
          <p aria-live="polite" className="text-sm text-[#F4F1EA] leading-relaxed whitespace-pre-wrap">{text}</p>
          <button
            type="button"
            onClick={() => { stopSpeaking(); speak(text, speechLocaleOf(lang)); }}
            className="px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
            <span>{loc('Read again', 'اقرأ تاني')}</span>
          </button>
        </div>
      )}
    </div>
  );
}
