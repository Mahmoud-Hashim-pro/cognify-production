import React, { useState } from 'react';
import ListenButton from './ListenButton';
import { Camera, ImageUp, RefreshCw, Volume2 } from 'lucide-react';
import { L } from '../lib/translations';
import { speak, stopSpeaking } from '../lib/tts';
import { descriptionDetailInstruction, getDescriptionDetail } from '../lib/descriptionDetail';
import { loadPersonalizePreferences } from '../lib/personalizeEngine';
import FollowUpAsk from './FollowUpAsk';
import { downscaleImageFile, readImageWithPrompt } from '../lib/visionRead';
import {
  hasUnmeasuredDistanceClaim,
  UNMEASURED_DISTANCE_NOTICE_AR,
  UNMEASURED_DISTANCE_NOTICE_EN,
} from '../lib/mobilityEngine';

/**
 * A photo cannot measure distance. The vision model still writes "about two
 * steps" unless it is caught, so a place or door description that carries a
 * distance is disclosed before it is read: a blind user moving on an invented
 * distance is the one mistake this screen must not make.
 */
function withDistanceNotice(text: string, isAr: boolean): string {
  if (!hasUnmeasuredDistanceClaim(text)) return text;
  return `${isAr ? UNMEASURED_DISTANCE_NOTICE_AR : L(UNMEASURED_DISTANCE_NOTICE_EN)}\n\n${text}`;
}

export type MobilityCameraKind = 'place' | 'sign' | 'entrance' | 'transit';

const COPY: Record<MobilityCameraKind, { en: string; ar: string; btnEn: string; btnAr: string; promptEn: string; promptAr: string }> = {
  place: {
    en: 'Place & Landmarks',
    ar: 'وصف المكان والمعالم',
    btnEn: 'Take or choose a photo of the place',
    btnAr: 'صوّر أو اختار صورة للمكان',
    promptEn:
      'You are describing a photo for a blind person who is walking. Describe the place and the landmarks you can see: what is ahead, left and right (use simple directions), doors, stairs, counters, signs, and anything in the way. Do not say whether it is safe to walk or cross. Say plainly what you cannot see or are unsure about. Never give a distance in steps, metres, feet or centimetres: one photo cannot measure distance. If distance matters, say you cannot tell it from the photo. Keep it short and plain.',
    promptAr:
      'بتوصف صورة لشخص كفيف ماشي. صف المكان والمعالم اللي ظاهرة: إيه قدام ويمين وشمال (بكلمات بسيطة)، أبواب، سلالم، كاونترات، لافتات، وأي حاجة في الطريق. ماتقولش إن الطريق آمن أو إن العبور آمن. قل بوضوح اللي مش ظاهر أو مش متأكد منه. ماتديش أي مسافة بالخطوات أو الأمتار أو السنتيمترات: الصورة الواحدة مش بتقيس مسافة. لو المسافة مهمة قول إنك مش قادر تحددها من الصورة. خليها قصيرة وبسيطة بالعربية المصرية.',
  },
  sign: {
    en: 'Sign Reader',
    ar: 'قارئ اللافتات',
    btnEn: 'Take or choose a photo of the sign',
    btnAr: 'صوّر أو اختار صورة اللافتة',
    promptEn:
      'Read the sign in this photo for a blind person. First give "Written on the sign:" with the text exactly as written. Then, on a separate line, "What it may mean:" with any direction (arrow, floor, room, exit) you can see. Put uncertain words in [brackets?]. If there is no readable sign, say so. Do not invent text.',
    promptAr:
      'اقرأ اللافتة في الصورة لشخص كفيف. اكتب أولا "المكتوب على اللافتة:" بالنص كما هو بالضبط. وبعدين في سطر منفصل "ممكن يعني:" بأي اتجاه (سهم، دور، غرفة، مخرج) ظاهر. الكلمات غير المؤكدة بين أقواس [كلمة؟]. لو مفيش لافتة مقروءة قل كده. ماتخترعش نص.',
  },
  entrance: {
    en: 'Entrances & Doors',
    ar: 'المداخل والأبواب',
    btnEn: 'Take or choose a photo of the door or entrance',
    btnAr: 'صوّر أو اختار صورة الباب أو المدخل',
    promptEn:
      'Describe the door or entrance in this photo for a blind person: type of door (glass, revolving, sliding, double), where the handle or button is, whether it looks like push or pull, steps or ramp, and any sign on it. Say plainly what you cannot see. Do not say it is safe to walk through. Never give a distance in steps, metres, feet or centimetres: one photo cannot measure distance. If distance matters, say you cannot tell it from the photo.',
    promptAr:
      'صف الباب أو المدخل في الصورة لشخص كفيف: نوع الباب (زجاج، دوار، منزلق، ضلفتين)، فين المقبض أو الزرار، شكله زق ولا سحب، فيه درج أو مطلع، وأي كتابة عليه. قل بوضوح اللي مش ظاهر. ماتقولش إن العبور آمن. ماتديش أي مسافة بالخطوات أو الأمتار أو السنتيمترات: الصورة الواحدة مش بتقيس مسافة. لو المسافة مهمة قول إنك مش قادر تحددها من الصورة.',
  },
  transit: {
    en: 'Transit Assistant',
    ar: 'مساعد المواصلات',
    btnEn: 'Take or choose a photo of the bus, sign or station board',
    btnAr: 'صوّر أو اختار صورة الأتوبيس أو اللافتة أو لوحة المحطة',
    promptEn:
      'Read the transport information in this photo for a blind person: route number, destination, vehicle type, station name, times, and any other text, exactly as written. Put uncertain parts in [brackets?]. Do not say it is the right vehicle for the user. If nothing is readable, say so.',
    promptAr:
      'اقرأ معلومات المواصلات في الصورة لشخص كفيف: رقم الخط، الوجهة، نوع المركبة، اسم المحطة، المواعيد، وأي كلام تاني زي ما هو مكتوب. الأجزاء غير المؤكدة بين أقواس [كلمة؟]. ماتقولش إنه المركب الصح للمستخدم. لو مفيش حاجة مقروءة قل كده.',
  },
};

/**
 * One photo-based tool for the Mobility camera set. Starts empty. The photo is
 * downscaled and sent to the shared vision function. No canned results.
 */
export default function MobilityCameraTool({
  isAr,
  kind,
  onResult,
}: {
  isAr: boolean;
  kind: MobilityCameraKind;
  onResult?: (text: string | null) => void;
}) {
  const c = COPY[kind];
  const loc = (en: string, ar: string) => (isAr ? ar : L(en));
  const inputId = `mobility-photo-${kind}`;
  const [preview, setPreview] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  const speakText = (t: string) => {
    if (!t) return;
    stopSpeaking();
    speak(t, isAr ? 'ar-SA' : 'en-US');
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
    setText(null);
    onResult?.(null);
    setStatus('working');
    try {
      const dataUrl = await downscaleImageFile(file);
      setPreview(dataUrl);
      // The measurement units chosen in settings shape how distances are spoken.
      const storedUnits = loadPersonalizePreferences().descriptions.measurementUnits;
      const unitsExtra =
        kind === 'place' || kind === 'entrance'
          ? storedUnits === 'imperial'
            ? (isAr ? '\nوحدات القياس: استخدم القدم والبوصة للمسافات.' : L('\nUnits: use feet and inches for distances.'))
            : (isAr ? '\nوحدات القياس: استخدم المتر والسنتيمتر للمسافات.' : L('\nUnits: use meters and centimeters for distances.'))
          : '';
      const detailExtra = (kind === 'place' || kind === 'entrance' ? descriptionDetailInstruction(getDescriptionDetail(), isAr) : '') + unitsExtra;
      const res = await readImageWithPrompt(dataUrl, (isAr ? c.promptAr : c.promptEn) + detailExtra);
      if (res.ok && res.text) {
        const guarded = kind === 'place' || kind === 'entrance'
          ? withDistanceNotice(res.text, isAr)
          : res.text;
        setText(guarded);
        onResult?.(guarded);
        setStatus('done');
      } else {
        setStatus('error');
        setError(
          res.reason === 'too-large'
            ? (isAr ? 'الصورة كبيرة قوي. جرّب صورة أصغر.' : L('The image is too large. Try a smaller one.'))
            : (isAr ? 'القراءة ماحصلتش. الخدمة ماردتش، ومفيش نتيجة متألفة معروضة. جرّب تاني.' : L('Reading did not happen. The service did not answer, and no invented result is shown. Try again.'))
        );
      }
    } catch {
      setStatus('error');
      setError(isAr ? 'مقدرتش أفتح الصورة دي.' : L('Could not open that image.'));
    }
  };

  return (
    <section
      aria-label={loc(c.en, c.ar)}
      className="bg-[#1A1A1F] border border-[#232327] rounded-[16px] p-5 shadow-lg space-y-3 text-start"
    >
      <h2 className="text-base font-bold text-[#F4F1EA]">{loc(c.en, c.ar)}</h2>
      <p className="text-xs text-[#A7A7AD]">
        {loc(
          'The photo is sent to an AI service to be read. It is not saved by Rafiqi.',
          'الصورة بتتبعت لخدمة ذكاء اصطناعي عشان تتقرأ. رفيقي مابيحفظهاش.'
        )}
      </p>
      <p className="text-xs text-[#E4C766]">
        {loc(
          'This is a help, not a guide. It can be wrong. Never use it to decide whether it is safe to walk, cross a road or board a vehicle.',
          'دي مساعدة مش مرشد. ممكن تغلط. ماتستخدمهاش عشان تقرر إن المشي أو عبور الطريق أو ركوب مركبة آمن.'
        )}
      </p>
      <div className="flex flex-col gap-2">
        <label
          htmlFor={`${inputId}-camera`}
          className="w-full min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-all focus-within:ring-2 focus-within:ring-[#E4C766]"
        >
          <Camera className="w-4 h-4" />
          <span>{loc('Take a photo with the camera', 'تصوير بالكاميرا')}</span>
          <input id={`${inputId}-camera`} aria-label={loc('Take a photo with the camera', 'تصوير بالكاميرا')} type="file" accept="image/*" capture="environment" onChange={onPick} className="sr-only" />
        </label>
        <label
          htmlFor={inputId}
          className="w-full min-h-[48px] px-4 py-2.5 rounded-[12px] border border-[#C9A227] text-[#C9A227] dark:text-[#E4C766] bg-transparent text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-all focus-within:ring-2 focus-within:ring-[#E4C766]"
        >
          <ImageUp className="w-4 h-4" />
          <span>{loc('Choose a photo from your device', 'اختيار صورة من الجهاز')}</span>
          <input id={inputId} aria-label={loc(c.btnEn, c.btnAr)} type="file" accept="image/*" onChange={onPick} className="sr-only" />
        </label>
      </div>
      {preview && (
        <img src={preview} alt={loc('The photo you picked', 'الصورة اللي اخترتها')} className="max-h-48 rounded-[16px] border-2 border-[#C9A227]/40 shadow-md bg-white dark:bg-[#1A1A1F] p-1" />
      )}
      {status === 'working' && (
        <p aria-live="polite" className="text-xs text-[#A7A7AD] flex items-center gap-2">
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          <span>{loc('Reading the photo...', 'جاري قراءة الصورة...')}</span>
        </p>
      )}
      {error && <p role="alert" className="text-xs text-[#E58F99]">{error}</p>}
      {status === 'idle' && !text && (
        <p className="text-xs text-[#A7A7AD]">{loc('Nothing read yet. Choose a photo to start.', 'لسه ماقريناش حاجة. اختار صورة عشان نبدأ.')}</p>
      )}
      {text && (
        <div className="p-4 rounded-[12px] bg-[#1A1A1F] border border-[#232327] space-y-3">
          <p className="text-sm text-[#F4F1EA] leading-relaxed whitespace-pre-wrap">{text}</p>
          <ListenButton isAr={isAr} onSpeak={() => speakText(text)} className="px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-all" iconClassName="w-4 h-4" label={loc('Listen', 'استمع')} />
          <FollowUpAsk key={preview || 'x'} isAr={isAr} imageDataUrl={preview} contextText={text} />
        </div>
      )}
    </section>
  );
}
