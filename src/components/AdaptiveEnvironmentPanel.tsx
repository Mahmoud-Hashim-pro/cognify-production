/**
 * Adaptive Environment Panel
 * ---------------------------------------------------------------------------
 * Wires src/lib/adaptiveAccessibility.ts into the Unified Accessibility
 * Toolkit. Uses the real camera (ambient luminance) and microphone (ambient
 * noise) to recommend high-contrast mode and/or live captions, with honest
 * Arabic/English explanations. Nothing is recorded or uploaded: frames are
 * sampled in-memory and streams are stopped immediately after each check.
 */
import React, { useEffect, useRef, useState } from 'react';
import { L } from '../lib/translations';
import { Sun, Volume2, Lightbulb, Loader2 } from 'lucide-react';
import {
  analyzeAmbientLuminance,
  createAmbientNoiseMonitor,
  recommendAdaptiveAdjustments,
  type LuminanceLevel,
  type NoiseLevel,
  type AdaptiveRecommendations,
} from '../lib/adaptiveAccessibility';

interface AdaptiveEnvironmentPanelProps {
  isArabic: boolean;
  isDarkMode: boolean;
  /** Active accessibility profile key (e.g. 'Vocal-Deaf'), '' when none. */
  currentA11y: string;
}

type CheckState =
  | 'idle'
  | 'checking'
  | 'done'
  | 'denied'
  | 'unsupported'
  | 'no-answer'
  | 'no-mic'
  | 'no-reading'
  | 'failed';

/** States that end a check without a result: each one has to say why. */
const LIGHT_PROBLEM_STATES: readonly CheckState[] = ['denied', 'unsupported', 'no-answer', 'no-mic', 'failed'];
const NOISE_PROBLEM_STATES: readonly CheckState[] = [
  'denied',
  'unsupported',
  'no-answer',
  'no-mic',
  'no-reading',
  'failed',
];

/**
 * The microphone can stay silent forever: a dismissed prompt, a frame policy
 * that swallows the request, or a browser that never settles the promise.
 * Waiting on it with no deadline is what left this card on «جاري الفحص...»
 * with no error and no way out.
 */
const DEVICE_PERMISSION_TIMEOUT_MS = 15000;
/** After the mic opens, how long we wait for the first reading. */
const MIC_READING_TIMEOUT_MS = 6000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/** Turns a getUserMedia rejection into a state that can be explained. */
function mediaFailureState(err: unknown): CheckState {
  const name =
    typeof err === 'object' && err !== null && 'name' in err ? String((err as { name?: unknown }).name) : '';
  const message =
    typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: unknown }).message)
      : '';
  if (message === 'permission-timeout') return 'no-answer';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'denied';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return 'no-mic';
  }
  return 'failed';
}

export const AdaptiveEnvironmentPanel: React.FC<AdaptiveEnvironmentPanelProps> = ({
  isArabic,
  isDarkMode,
  currentA11y,
}) => {
  const [lightState, setLightState] = useState<CheckState>('idle');
  const [noiseState, setNoiseState] = useState<CheckState>('idle');
  const [luminance, setLuminance] = useState<LuminanceLevel | null>(null);
  const [noiseLevel, setNoiseLevel] = useState<NoiseLevel | null>(null);
  const [dbApprox, setDbApprox] = useState<number | null>(null);
  const [recommendations, setRecommendations] = useState<AdaptiveRecommendations | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRefs = useRef<MediaStream[]>([]);
  const noiseStopRef = useRef<(() => void) | null>(null);
  /** Bumped on cancel so an in-flight check cannot write its result. */
  const noiseRunRef = useRef(0);

  // Always release hardware on unmount.
  useEffect(() => {
    return () => {
      noiseStopRef.current?.();
      streamRefs.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
      streamRefs.current = [];
    };
  }, []);

  const refreshRecommendations = (lum: LuminanceLevel | null, noise: NoiseLevel | null) => {
    if (!lum && !noise) return;
    setRecommendations(
      recommendAdaptiveAdjustments(lum ?? 'normal', noise ?? 'quiet', currentA11y)
    );
  };

  const checkLighting = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setLightState('unsupported');
      return;
    }
    setLightState('checking');
    let stream: MediaStream | null = null;
    try {
      stream = await withTimeout(
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }),
        DEVICE_PERMISSION_TIMEOUT_MS,
        'permission-timeout'
      );
      streamRefs.current.push(stream);
      const video = videoRef.current;
      if (!video) throw new Error('video element missing');
      video.srcObject = stream;
      await video.play();
      // Give the sensor a moment to auto-expose before sampling.
      await new Promise((r) => setTimeout(r, 600));
      const level = analyzeAmbientLuminance(video);
      setLuminance(level);
      setLightState('done');
      refreshRecommendations(level, noiseLevel);
    } catch (err) {
      setLightState(mediaFailureState(err));
    } finally {
      if (videoRef.current) videoRef.current.srcObject = null;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        streamRefs.current = streamRefs.current.filter((s) => s !== stream);
      }
    }
  };

  const checkNoise = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setNoiseState('unsupported');
      return;
    }
    const runId = noiseRunRef.current + 1;
    noiseRunRef.current = runId;
    const stillMine = () => noiseRunRef.current === runId;
    noiseStopRef.current?.();
    noiseStopRef.current = null;
    setNoiseState('checking');
    let stream: MediaStream | null = null;
    try {
      stream = await withTimeout(
        navigator.mediaDevices.getUserMedia({ audio: true }),
        DEVICE_PERMISSION_TIMEOUT_MS,
        'permission-timeout'
      );
      if (!stillMine()) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRefs.current.push(stream);
      const monitor = createAmbientNoiseMonitor(stream);
      noiseStopRef.current = monitor.stop;
      const reading = await new Promise<{ level: NoiseLevel; db: number } | null>((resolve) => {
        const timer = setTimeout(() => resolve(null), MIC_READING_TIMEOUT_MS);
        monitor.start((level, db) => {
          clearTimeout(timer);
          resolve({ level, db });
        });
      });
      monitor.stop();
      noiseStopRef.current = null;
      if (!stillMine()) return;
      if (!reading) {
        // The mic opened but no reading ever arrived. Say so: a spinner with no
        // end is worse than a plain "it did not work".
        setNoiseState('no-reading');
        return;
      }
      setNoiseLevel(reading.level);
      setDbApprox(Math.round(reading.db));
      setNoiseState('done');
      refreshRecommendations(luminance, reading.level);
    } catch (err) {
      if (!stillMine()) return;
      setNoiseState(mediaFailureState(err));
    } finally {
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        streamRefs.current = streamRefs.current.filter((s) => s !== stream);
      }
    }
  };

  /** Ends a check the user no longer wants to wait for. */
  const cancelNoise = () => {
    noiseRunRef.current += 1;
    noiseStopRef.current?.();
    noiseStopRef.current = null;
    setNoiseState('idle');
  };

  const cardCls = isDarkMode
    ? 'bg-[#0C0C0F] border-[#232327]'
    : 'bg-white border-[#232327]';
  const textCls = isDarkMode ? 'text-[#F4F1EA]' : 'text-[#08080A]';
  const subCls = isDarkMode ? 'text-[#A7A7AD]' : 'text-[#3A3A40]';

  const statusLabel = (state: CheckState) => {
    if (state === 'checking') return isArabic ? 'جاري الفحص...' : L('Checking...');
    if (state === 'denied')
      return isArabic
        ? 'تم رفض الإذن. اسمح بالوصول من إعدادات المتصفح ثم أعد المحاولة.'
        : L('Permission denied. Allow access in your browser settings and try again.');
    if (state === 'unsupported')
      return isArabic
        ? 'هذا المتصفح لا يدعم الوصول للكاميرا/الميكروفون.'
        : L('This browser does not support camera/microphone access.');
    if (state === 'no-answer')
      return isArabic
        ? 'الميكروفون ماردّش خلال ١٥ ثانية. يمكن الإذن مفتوح مستني ردك، أو المتصفح مانعه. اقفل الإذن أو اضغط «جرّب تاني».'
        : L('The microphone did not answer within 15 seconds. The permission prompt may be waiting for you, or the browser is blocking it. Close it, or press "Try again".');
    if (state === 'no-mic')
      return isArabic
        ? 'مفيش ميكروفون متاح على الجهاز أو مش قادر أوصله.'
        : L('No microphone is available on this device, or it could not be reached.');
    if (state === 'no-reading')
      return isArabic
        ? 'الميكروفون اتفتح بس مفيش قراءة صوت وصلت. اضغط «جرّب تاني».'
        : L('The microphone opened but no sound reading arrived. Press "Try again".');
    if (state === 'failed')
      return isArabic
        ? 'الفحص ماحصلش. اضغط «جرّب تاني».'
        : L('The check did not happen. Press "Try again".');
    return '';
  };

  const luminanceLabel = (level: LuminanceLevel) =>
    isArabic
      ? level === 'dim'
        ? 'إضاءة خافتة'
        : level === 'glare'
          ? 'وهج ساطع'
          : 'إضاءة طبيعية'
      : level === 'dim'
        ? 'Dim lighting'
        : level === 'glare'
          ? 'Bright glare'
          : 'Normal lighting';

  const noiseLabel = (level: NoiseLevel) =>
    isArabic
      ? level === 'noisy'
        ? 'ضوضاء مرتفعة'
        : level === 'moderate'
          ? 'ضوضاء متوسطة'
          : 'هادئ'
      : level === 'noisy'
        ? 'Noisy'
        : level === 'moderate'
          ? 'Moderate noise'
          : 'Quiet';

  return (
    <div className="space-y-4" data-testid="adaptive-environment-panel">
      {/* Hidden video element used only for luminance sampling */}
      <video ref={videoRef} className="hidden" playsInline muted aria-hidden="true" />

      <p className={`text-xs leading-relaxed ${subCls}`}>
        {isArabic
          ? 'يفحص هذا القسم إضاءة المكان ومستوى الضوضاء لحظياً عبر الكاميرا والميكروفون ليقترح إعدادات أسهل لعينيك وأذنيك. لا يتم تسجيل أو رفع أي صورة أو صوت — الفحص يتم على جهازك فقط ويتوقف فور انتهائه.'
          : L('This section checks your room lighting and noise level on the spot using your camera and microphone, then suggests settings that are easier on your eyes and ears. Nothing is recorded or uploaded - the check runs only on your device and stops as soon as it finishes.')}
      </p>

      <div className="grid sm:grid-cols-2 gap-4">
        {/* Lighting check */}
        <div className={`p-4 rounded-[16px] border space-y-3 ${cardCls}`}>
          <div className="flex items-center gap-2">
            <Sun className="w-5 h-5 text-[#E4C766]" aria-hidden="true" />
            <h3 className={`text-sm font-black ${textCls}`}>
              {isArabic ? 'فحص الإضاءة المحيطة' : L('Ambient lighting check')}
            </h3>
          </div>
          {luminance && (
            <p className={`text-xs font-bold ${textCls}`}>
              {isArabic ? 'النتيجة: ' : L('Result: ')}
              {luminanceLabel(luminance)}
            </p>
          )}
          {lightState === 'checking' && (
            <p className={`text-xs flex items-center gap-2 ${subCls}`}>
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              {statusLabel(lightState)}
            </p>
          )}
          {LIGHT_PROBLEM_STATES.includes(lightState) && (
            <p className="text-xs text-[#E58F99]" role="alert">
              {statusLabel(lightState)}
            </p>
          )}
          <button
            type="button"
            onClick={checkLighting}
            disabled={lightState === 'checking'}
            className="w-full min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center transition-colors cursor-pointer"
          >
            {isArabic ? 'افحص الإضاءة الآن' : L('Check lighting now')}
          </button>
        </div>

        {/* Noise check */}
        <div className={`p-4 rounded-[16px] border space-y-3 ${cardCls}`}>
          <div className="flex items-center gap-2">
            <Volume2 className="w-5 h-5 text-[#E4C766]" aria-hidden="true" />
            <h3 className={`text-sm font-black ${textCls}`}>
              {isArabic ? 'فحص الضوضاء المحيطة' : L('Ambient noise check')}
            </h3>
          </div>
          {noiseLevel && (
            <p className={`text-xs font-bold ${textCls}`}>
              {isArabic ? 'النتيجة: ' : L('Result: ')}
              {noiseLabel(noiseLevel)}
              {dbApprox !== null &&
                (isArabic ? ` (حوالي ${dbApprox} ديسيبل)` : ` (~${dbApprox} dB)`)}
            </p>
          )}
          {noiseState === 'checking' && (
            <div className="flex items-center justify-between gap-2">
              <p className={`text-xs flex items-center gap-2 ${subCls}`} aria-live="polite">
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                {statusLabel(noiseState)}
              </p>
              <button
                type="button"
                onClick={cancelNoise}
                className="min-h-[44px] px-3 py-1.5 rounded-[12px] border border-[#232327] text-xs font-bold cursor-pointer"
              >
                {isArabic ? 'إلغاء' : L('Cancel')}
              </button>
            </div>
          )}
          {NOISE_PROBLEM_STATES.includes(noiseState) && (
            <p className="text-xs text-[#E58F99]" role="alert">
              {statusLabel(noiseState)}
            </p>
          )}
          <button
            type="button"
            onClick={checkNoise}
            disabled={noiseState === 'checking'}
            className="w-full min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center transition-colors cursor-pointer"
          >
            {NOISE_PROBLEM_STATES.includes(noiseState)
              ? (isArabic ? 'جرّب تاني' : L('Try again'))
              : (isArabic ? 'افحص الضوضاء الآن' : L('Check noise now'))}
          </button>
        </div>
      </div>

      {/* Recommendations */}
      {recommendations && (
        <div
          className={`p-4 rounded-[16px] border space-y-3 ${
            isDarkMode ? 'bg-[#141419] border-[#C9A227]/40' : 'bg-[#C9A227]/10 border-[#C9A227]/40'
          }`}
          data-testid="adaptive-recommendations"
        >
          <div className="flex items-center gap-2">
            <Lightbulb className="w-5 h-5 text-[#E4C766]" aria-hidden="true" />
            <h3 className={`text-sm font-black ${textCls}`}>
              {isArabic ? 'التوصيات' : L('Recommendations')}
            </h3>
          </div>
          <p className={`text-xs leading-relaxed ${textCls}`}>
            {isArabic ? recommendations.reasonAr : L(recommendations.reasonEn)}
          </p>
          <div className="flex flex-wrap gap-2">
            {recommendations.highContrastRecommended && (
              <span className="px-3 py-1.5 rounded-full bg-[#C9A227] border border-[#C9A227]/40 text-[#E4C766] text-xs font-bold">
                {isArabic ? '⬛ وضع التباين العالي' : L('⬛ High-contrast mode')}
              </span>
            )}
            {recommendations.liveCaptionsRecommended && (
              <span className="px-3 py-1.5 rounded-full bg-[#C9A227] border border-[#C9A227]/40 text-[#E4C766] text-xs font-bold">
                {isArabic ? '💬 التسميات التوضيحية المباشرة' : L('💬 Live captions')}
              </span>
            )}
            {!recommendations.highContrastRecommended && !recommendations.liveCaptionsRecommended && (
              <span className="px-3 py-1.5 rounded-full bg-[#C9A227] border border-[#C9A227]/40 text-[#E4C766] text-xs font-bold">
                {isArabic ? '✓ البيئة الحالية مناسبة' : L('✓ Current environment is suitable')}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default AdaptiveEnvironmentPanel;
