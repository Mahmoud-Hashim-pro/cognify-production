import React, { useState } from 'react';
import ListenButton from './ListenButton';
import { RefreshCw, Volume2 } from 'lucide-react';
import { L } from '../lib/translations';
import { speak, stopSpeaking } from '../lib/tts';
import { askTextWithPrompt, readImageWithPrompt } from '../lib/visionRead';
import { frOf, speechLocaleOf, type UiLang } from '../lib/translations';

/**
 * Ask a follow-up question about a scan the user just made. Sends the question
 * (and the photo, when there is one) to the shared AI route. Starts empty.
 */
export default function FollowUpAsk({
  isAr,
  lang,
  imageDataUrl,
  contextText,
}: {
  isAr?: boolean;
  lang?: UiLang;
  imageDataUrl?: string | null;
  contextText: string;
}) {
  const uiLang: UiLang = lang ?? (isAr ? 'ar' : 'en');
  const loc = (en: string, ar: string, fr?: string) => (uiLang === 'ar' ? ar : uiLang === 'fr' ? fr || frOf(en) : en);
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<{ q: string; a: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ask = async () => {
    const q = question.trim();
    if (!q || busy) return;
    setBusy(true);
    setError(null);
    const history = turns.map((t) => `Q: ${t.q}\nA: ${t.a}`).join('\n');
    const prompt =
      (uiLang === 'ar'
        ? 'أنت بتساعد شخص كفيف. جاوب على سؤاله عن الصورة أو النص ده بالعربية المصرية البسيطة وباختصار. لو الإجابة مش ظاهرة قل إنك مش متأكد ولا تخمن. ماتدّيش نصيحة طبية ولا تقول إن حاجة آمنة.'
        : uiLang === 'fr'
        ? "Vous aidez une personne aveugle. Répondez à sa question sur cette image ou ce texte en français simple et court. Si la réponse n'est pas visible, dites que vous n'êtes pas sûr et ne devinez pas. Ne donnez aucun conseil médical et ne dites jamais qu'une chose est sans danger."
        : 'You are helping a blind person. Answer their question about this image or text in plain, short language. If the answer is not visible, say you are not sure and do not guess. Give no medical advice and never say something is safe.') +
      `\n\nEarlier result:\n${contextText}\n` +
      (history ? `\nEarlier questions:\n${history}\n` : '') +
      `\nQuestion: ${q}`;
    const res = imageDataUrl ? await readImageWithPrompt(imageDataUrl, prompt) : await askTextWithPrompt(prompt);
    setBusy(false);
    if (res.ok && res.text) {
      setTurns((t) => [...t, { q, a: res.text as string }]);
      setQuestion('');
    } else {
      setError(
        isAr
          ? 'الإجابة ماحصلتش. الخدمة ماردتش، ومفيش إجابة متألفة معروضة. جرّب تاني.'
          : L('No answer. The service did not respond, and no invented answer is shown. Try again.')
      );
    }
  };

  const inputId = `followup-${React.useId()}`;
  return (
    <div className="space-y-2 pt-3 border-t border-[#232327] text-start">
      <label htmlFor={inputId} className="text-xs font-bold text-[#A7A7AD]">
        {loc('Ask a follow-up question about this', 'اسأل سؤال عن النتيجة دي')}
      </label>
      <div className="flex flex-col gap-2">
        <input
          id={inputId}
          aria-label={loc('Ask a follow-up question about this', 'اسأل سؤال عن النتيجة دي')}
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') ask(); }}
          className="w-full min-h-[48px] min-w-0 p-2.5 rounded-[12px] bg-[#1A1A1F] border border-[#232327] text-sm text-[#F4F1EA] outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] px-4 py-2.5"
        />
        <button
          type="button"
          onClick={ask}
          disabled={busy || !question.trim()}
          className="w-full min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] disabled:opacity-50 text-white text-sm font-bold cursor-pointer flex items-center justify-center"
        >
          {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : loc('Ask', 'اسأل')}
        </button>
      </div>
      {error && <p role="alert" className="text-xs text-[#E58F99]">{error}</p>}
      <div aria-live="polite" className="space-y-2">
        {turns.map((t, i) => (
          <div key={i} className="p-3 rounded-[12px] bg-[#1A1A1F] border border-[#232327] space-y-1">
            <p className="text-xs text-[#A7A7AD]">{t.q}</p>
            <p className="text-sm text-[#F4F1EA] whitespace-pre-wrap">{t.a}</p>
            <ListenButton isAr={uiLang === 'ar'} lang={uiLang} onSpeak={() => { stopSpeaking(); speak(t.a, speechLocaleOf(uiLang)); }} className="text-xs font-bold text-[#E4C766] hover:text-white flex items-center gap-1 cursor-pointer" iconClassName="w-3.5 h-3.5" label={loc('Listen', 'استمع', 'Écouter')} />
          </div>
        ))}
      </div>
      <p className="text-xs text-[#A7A7AD]">
        {loc('Your question and the photo are sent to an AI service. Answers can be wrong.', 'سؤالك والصورة بيتبعتوا لخدمة ذكاء اصطناعي. الإجابات ممكن تغلط.')}
      </p>
    </div>
  );
}
