import React, { useState } from 'react';
import ListenButton from './ListenButton';
import ImagePickButtons from './ImagePickButtons';
import { Camera, RefreshCw, Volume2 } from 'lucide-react';
import { L } from '../lib/translations';
import { speak, stopSpeaking } from '../lib/tts';
import { getAuthHeaders } from '../services/gemini';
import { downscaleImageFile, readImageWithPrompt } from '../lib/visionRead';
import { detectBarcodeFromCanvasOrImage } from '../lib/visualCompanionEngine';
import { frOf, speechLocaleOf, type UiLang } from '../lib/translations';

type Product = {
  found: boolean;
  code: string;
  name?: string | null;
  brand?: string | null;
  quantity?: string | null;
  ingredients?: string | null;
  allergens?: string[];
};

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

/**
 * Barcode reader. Finds the number with the browser's barcode detector when it
 * exists, otherwise asks the shared vision function to read the digits. Looks
 * the number up on Open Food Facts, which covers few Egyptian products.
 */
export default function BarcodeReader({ lang }: { lang: UiLang }) {
  const loc = (en: string, ar: string, fr?: string) => (lang === 'ar' ? ar : lang === 'fr' ? fr || frOf(en) : en);
  const isAr = lang === 'ar';
  const [preview, setPreview] = useState<string | null>(null);
  const [manual, setManual] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [status, setStatus] = useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  const lookup = async (digits: string) => {
    setCode(digits);
    setStatus('working');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/mobility?action=product&code=${digits}`, { headers });
      if (!res.ok) throw new Error('upstream');
      setProduct((await res.json()) as Product);
      setStatus('done');
    } catch {
      setStatus('error');
      setError(loc('Could not reach the product database right now. The barcode number is shown below.', 'مقدرناش نوصل لقاعدة المنتجات دلوقتي. رقم الباركود ظاهر تحت.'));
    }
  };

  const onPick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(isAr ? 'اختار صورة (jpg أو png).' : L('Choose an image (jpg or png).'));
      return;
    }
    setError(null);
    setProduct(null);
    setCode(null);
    setStatus('working');
    try {
      const dataUrl = await downscaleImageFile(file, 1600, 0.9);
      setPreview(dataUrl);
      let digits: string | null = null;
      const img = await loadImage(dataUrl);
      const hit = await detectBarcodeFromCanvasOrImage(img);
      if (hit?.value && /^\d{8,14}$/.test(hit.value)) digits = hit.value;
      if (!digits) {
        const res = await readImageWithPrompt(
          dataUrl,
          lang === 'ar'
            ? 'لاقي الباركود في الصورة دي واقرأ الأرقام المكتوبة تحته. رد بالأرقام بس من غير مسافات. لو مش قادر تقرأ كل الأرقام بوضوح رد بكلمة واحدة: NONE. ماتخمنش أي رقم.'
            : lang === 'fr'
            ? "Trouvez le code-barres du produit sur cette photo et lisez les chiffres imprimés en dessous. Répondez UNIQUEMENT avec les chiffres, sans espaces. Si vous ne pouvez pas lire tous les chiffres clairement, répondez avec le seul mot NONE. Ne devinez jamais un chiffre."
            : 'Find the product barcode in this photo and read the digits printed under it. Reply with ONLY the digits, no spaces. If you cannot read all the digits clearly, reply with the single word NONE. Never guess a digit.'
        );
        const m = res.ok && res.text ? res.text.replace(/\s+/g, '').match(/^\d{8,14}$/) : null;
        if (m) digits = m[0];
      }
      if (!digits) {
        setStatus('error');
        setError(loc('Could not read a barcode number from that photo. Try again closer and steady, or type the number below.', 'مقدرناش نقرأ رقم الباركود من الصورة. جرّب تاني أقرب وثابت، أو اكتب الرقم تحت.'));
        return;
      }
      await lookup(digits);
    } catch {
      setStatus('error');
      setError(isAr ? 'مقدرتش أفتح الصورة دي.' : L('Could not open that image.'));
    }
  };

  const onManual = async () => {
    const d = manual.replace(/\s+/g, '');
    if (!/^\d{8,14}$/.test(d)) {
      setError(loc('Type 8 to 14 digits.', 'اكتب من ٨ لـ ١٤ رقم.'));
      return;
    }
    setError(null);
    setProduct(null);
    await lookup(d);
  };

  const spoken = product?.found
    ? [product.name, product.brand, product.quantity, product.ingredients ? `${loc('Ingredients', 'المكونات')}: ${product.ingredients}` : null]
        .filter(Boolean)
        .join('. ')
    : null;

  return (
    <div className="space-y-3 text-start">
      <h2 className="text-base font-bold text-[#F4F1EA]">{loc('Barcode reader', 'قارئ الباركود')}</h2>
      <p className="text-xs text-[#A7A7AD]">
        {loc(
          'The photo stays on your phone when the browser can read barcodes itself. Otherwise it is sent to an AI service to read the digits. The barcode number is then sent to Open Food Facts. Nothing is saved by Rafiqi.',
          'الصورة بتفضل على تليفونك لو المتصفح بيقرأ الباركود بنفسه. غير كده بتتبعت لخدمة ذكاء اصطناعي عشان تقرأ الأرقام. وبعدين رقم الباركود بيتبعت لـ Open Food Facts. رفيقي مابيحفظش حاجة.'
        )}
      </p>
      <p className="text-xs text-[#E4C766]">
        {loc(
          'Honest note: this database has few Egyptian products, so many scans will say "not found". That does not mean the product is wrong or unsafe.',
          'ملحوظة صريحة: قاعدة البيانات دي فيها منتجات مصرية قليلة، فكتير من المسح هيطلع "مش موجود". ده مايعنيش إن المنتج غلط أو مش آمن.'
        )}
      </p>
      <ImagePickButtons id="barcode-upload" isAr={isAr} onChange={onPick} />
      <div className="flex gap-2">
        <input
          id="barcode-manual"
          type="text"
          inputMode="numeric"
          aria-label={loc('Type the barcode number', 'اكتب رقم الباركود')}
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') onManual(); }}
          className="min-h-[48px] flex-1 min-w-0 p-2.5 rounded-[12px] bg-[#1A1A1F] border border-[#232327] text-sm text-[#F4F1EA] outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] px-4 py-2.5"
        />
        <button type="button" onClick={onManual} className="px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-xs font-bold cursor-pointer">
          {loc('Look up', 'دوّر')}
        </button>
      </div>
      {preview && <img src={preview} alt={loc('The photo you picked', 'الصورة اللي اخترتها')} className="max-h-48 rounded-[16px] border-2 border-[#C9A227]/40 shadow-md bg-white dark:bg-[#1A1A1F] p-1" />}
      {status === 'working' && (
        <p aria-live="polite" className="text-xs text-[#A7A7AD] flex items-center gap-2">
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          <span>{loc('Reading the barcode...', 'جاري قراءة الباركود...')}</span>
        </p>
      )}
      {error && <p role="alert" className="text-xs text-[#E58F99]">{error}</p>}
      {status === 'idle' && !code && <p className="text-xs text-[#A7A7AD]">{loc('Nothing scanned yet.', 'لسه ماعملناش مسح.')}</p>}
      {code && (
        <div className="p-4 rounded-[12px] bg-[#1A1A1F] border border-[#232327] space-y-2" aria-live="polite">
          <p className="text-xs text-[#A7A7AD]">{loc('Barcode number', 'رقم الباركود')}: <span className="font-mono text-[#F4F1EA]">{code}</span></p>
          {product && !product.found && (
            <p className="text-sm text-[#F4F1EA]">{loc('Not found in Open Food Facts. This is common for Egyptian products.', 'مش موجود في Open Food Facts. ده عادي مع المنتجات المصرية.')}</p>
          )}
          {product?.found && (
            <div className="space-y-1 text-sm text-[#F4F1EA]">
              {product.name && <p className="font-bold">{product.name}</p>}
              {product.brand && <p>{loc('Brand', 'العلامة')}: {product.brand}</p>}
              {product.quantity && <p>{loc('Size', 'الحجم')}: {product.quantity}</p>}
              {product.ingredients && <p>{loc('Ingredients', 'المكونات')}: {product.ingredients}</p>}
              {product.allergens && product.allergens.length > 0 && <p>{loc('Allergens listed', 'مسببات حساسية مسجلة')}: {product.allergens.join(', ')}</p>}
              <p className="text-xs text-[#A7A7AD]">
                {loc('Source: Open Food Facts, entered by volunteers. It can be out of date. Check the package, and ask a pharmacist or doctor for anything medical.', 'المصدر: Open Food Facts، بيدخلها متطوعين وممكن تكون قديمة. راجع العبوة، واسأل الصيدلي أو الدكتور في أي حاجة طبية.')}
              </p>
            </div>
          )}
          {spoken && (
            <ListenButton isAr={isAr} onSpeak={() => { stopSpeaking(); speak(spoken, speechLocaleOf(lang)); }} className="px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-xs font-bold flex items-center gap-2 cursor-pointer" iconClassName="w-4 h-4" label={loc('Listen', 'استمع', 'Écouter')} />
          )}
        </div>
      )}
    </div>
  );
}
