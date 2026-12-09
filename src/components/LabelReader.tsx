import React, { useState } from 'react';
import ListenButton from './ListenButton';
import ImagePickButtons from './ImagePickButtons';
import { Camera, RefreshCw, Volume2, AlertTriangle } from 'lucide-react';
import { L } from '../lib/translations';
import { speak, stopSpeaking } from '../lib/tts';
import { downscaleImageFile, readImageWithPrompt } from '../lib/visionRead';
import FollowUpAsk from './FollowUpAsk';
import { frOf, speechLocaleOf, type UiLang } from '../lib/translations';

/**
 * Food / medicine label reader. Starts empty. Photo goes to the shared vision
 * function. Always carries a not-medical-advice caveat.
 */
export default function LabelReader({ lang }: { lang: UiLang }) {
  const loc = (en: string, ar: string, fr?: string) => (lang === 'ar' ? ar : lang === 'fr' ? fr || frOf(en) : en);
  const isAr = lang === 'ar';
  const [preview, setPreview] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  const onPick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(isAr ? 'اختار صورة (jpg أو png).' : L('Choose an image (jpg or png).'));
      return;
    }
    setError(null);
    setText(null);
    setStatus('working');
    try {
      const dataUrl = await downscaleImageFile(file, 1800, 0.9);
      setPreview(dataUrl);
      const prompt = isAr
        ? 'ده ملصق منتج غذاء أو دواء. اقرأ المكتوب كما هو بالضبط: اسم المنتج، المكونات، الجرعة أو الكمية، تاريخ الإنتاج وتاريخ الانتهاء، تحذيرات مثل مسببات الحساسية. اذكر كل جزء بعنوانه. الكلمات غير المؤكدة بين أقواس [كلمة؟]. أي جزء مش ظاهر قل "مش ظاهر". ماتديش نصيحة طبية، ماتقولش إن المنتج آمن أو غير آمن، وماتخمنش تاريخ.'
        : lang === 'fr'
        ? "Ceci est une étiquette d'aliment ou de médicament. Lisez exactement ce qui est écrit : nom du produit, ingrédients, dose ou quantité, dates de fabrication et de péremption, avertissements comme les allergènes. Donnez chaque partie sous son titre. Mettez les mots incertains entre crochets [mot ?]. Pour toute partie que vous ne voyez pas, dites « non visible ». Ne donnez aucun conseil médical, ne dites pas que le produit est sûr ou dangereux, et ne devinez pas les dates."
        : 'This is a food or medicine label. Read what is written exactly: product name, ingredients, dose or amount, production and expiry dates, warnings such as allergens. Give each part under its heading. Put uncertain words in [brackets?]. For any part you cannot see, say "not visible". Give no medical advice, do not say the product is safe or unsafe, and do not guess dates.';
      const res = await readImageWithPrompt(dataUrl, prompt);
      if (res.ok && res.text) {
        setText(res.text);
        setStatus('done');
      } else {
        setStatus('error');
        setError(
          res.reason === 'too-large'
            ? (isAr ? 'الصورة كبيرة قوي. جرّب صورة أصغر.' : L('The image is too large. Try a smaller one.'))
            : (isAr ? 'القراءة ماحصلتش. الخدمة ماردتش، ومفيش نص متألف معروض. جرّب تاني.' : L('Reading did not happen. The service did not answer, and no invented text is shown. Try again.'))
        );
      }
    } catch {
      setStatus('error');
      setError(isAr ? 'مقدرتش أفتح الصورة دي.' : L('Could not open that image.'));
    }
  };

  return (
    <div className="space-y-3 text-start">
      <h2 className="text-base font-bold text-[#F8FAFC]">{loc('Food & medicine label reader', 'قارئ ملصقات الأكل والدواء')}</h2>
      <p className="text-xs text-[#A9C4DD]">
        {loc('The photo is sent to an AI service to be read. It is not saved by Rafiqi.', 'الصورة بتتبعت لخدمة ذكاء اصطناعي عشان تتقرأ. رفيقي مابيحفظهاش.')}
      </p>
      <div className="p-3.5 rounded-xl bg-sky-950/30 border border-sky-400/70 flex items-start gap-2.5 text-sky-300 text-xs">
        <AlertTriangle className="w-4 h-4 shrink-0 text-sky-400 mt-0.5" />
        <span>
          {loc(
            'Not medical advice. Labels can be misread, especially doses and dates. Confirm with a pharmacist or doctor before taking any medicine.',
            'دي مش نصيحة طبية. ممكن الملصق يتقرأ غلط خصوصا الجرعات والتواريخ. اتأكد من الصيدلي أو الدكتور قبل ما تاخد أي دواء.'
          )}
        </span>
      </div>
      <ImagePickButtons id="label-upload" isAr={isAr} onChange={onPick} />
      {preview && <img src={preview} alt={loc('The photo you picked', 'الصورة اللي اخترتها')} className="max-h-56 rounded-2xl border-2 border-[#1769AA]/40 shadow-md bg-white dark:bg-[#112C4F] p-1" />}
      {status === 'working' && (
        <p aria-live="polite" className="text-xs text-[#A9C4DD] flex items-center gap-2">
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          <span>{loc('Reading the label...', 'جاري قراءة الملصق...')}</span>
        </p>
      )}
      {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
      {status === 'idle' && !text && (
        <p className="text-xs text-[#94A3B8]">{loc('Nothing read yet. Choose a photo to start.', 'لسه ماقريناش حاجة. اختار صورة عشان نبدأ.')}</p>
      )}
      {text && (
        <div className="p-4 rounded-2xl bg-[#17355C] border border-[#24476F] space-y-3">
          <p className="text-sm text-[#F8FAFC] leading-relaxed whitespace-pre-wrap">{text}</p>
          <ListenButton isAr={isAr} onSpeak={() => { stopSpeaking(); speak(text, speechLocaleOf(lang)); }} className="px-4 py-2 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-all" iconClassName="w-4 h-4" label={loc('Listen', 'استمع', 'Écouter')} />
          <FollowUpAsk key={preview || 'x'} isAr={isAr} lang={lang} imageDataUrl={preview} contextText={text} />
        </div>
      )}
    </div>
  );
}
