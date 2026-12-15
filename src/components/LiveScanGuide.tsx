import React, { useEffect, useRef, useState } from 'react';
import { Camera, X, Volume2, VolumeX } from 'lucide-react';
import { analyzeFrame, AutoCapture, chooseCue, CueSpeaker, MotionFilter, cueFor, lumaFromRgba, type CueId } from '../lib/frameGuidance';
import { speak, cancelSpeech } from '../lib/tts';
import { L } from '../lib/translations';

/**
 * Live voice guidance for framing a page in front of the camera before photographing it.
 * Free and fully on-device: it looks only at a small grey copy of each frame. It reports what it
 * can measure (light, shake, cut edges, distance, tilt, sharpness) and says plainly when it
 * cannot tell. It never declares the framing perfect. The capture button always works, in any
 * state, and the ordinary camera button outside stays available as a fallback.
 */

const SAMPLE_W = 320;
const SAMPLE_H = 240;
const TICK_MS = 400;

interface Props {
  isAr: boolean;
  /** True while the last photo is being read; analysis pauses so the reading status is heard. */
  busy: boolean;
  onCapture: (file: File) => void;
  onClose: () => void;
}

export default function LiveScanGuide({ isAr, busy, onCapture, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const captureRef = useRef<() => void>(() => {});
  const speakerRef = useRef(new CueSpeaker());
  const motionRef = useRef(new MotionFilter());
  const autoCapRef = useRef(new AutoCapture());
  const prevLumaRef = useRef<Uint8ClampedArray | null>(null);
  const busyRef = useRef(busy);
  const voiceRef = useRef(true);
  const [voiceOn, setVoiceOn] = useState(true);
  const [cueId, setCueId] = useState<CueId | null>(null);
  const [cameraError, setCameraError] = useState(false);
  const [autoNote, setAutoNote] = useState<string | null>(null);

  busyRef.current = busy;
  voiceRef.current = voiceOn;

  const errorText = isAr
    ? 'الكاميرا المباشرة مش متاحة على الجهاز ده. استخدمي زرار "صوّر صفحة وأضفها" عادي.'
    : L('Live camera is not available on this device. Use the "Photograph a page and add it" button as usual.');

  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('getUserMedia unavailable');
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
        if (voiceRef.current) {
          speakerRef.current.setSpeaking(true);
          speak(
            isAr ? 'الكاميرا شغالة. وجّهيها للصفحة.' : L('The camera is on. Point it at the page.'),
            isAr ? 'ar' : 'en',
            { onEnd: () => speakerRef.current.setSpeaking(false), onError: () => speakerRef.current.setSpeaking(false) },
          );
        }
      } catch {
        if (!cancelled) setCameraError(true);
      }
    };
    void start();

    const canvas = document.createElement('canvas');
    canvas.width = SAMPLE_W;
    canvas.height = SAMPLE_H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const timer = window.setInterval(() => {
      if (busyRef.current) return; // pause while the last photo is being read
      const video = videoRef.current;
      if (!ctx || !video || video.readyState < 2) return;
      let report: ReturnType<typeof analyzeFrame> | null = null;
      try {
        ctx.drawImage(video, 0, 0, SAMPLE_W, SAMPLE_H);
        const img = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H);
        const luma = lumaFromRgba(img.data, SAMPLE_W, SAMPLE_H);
        report = analyzeFrame(luma, SAMPLE_W, SAMPLE_H, prevLumaRef.current);
        prevLumaRef.current = luma;
      } catch {
        report = null; // this device cannot analyse the frame: say so honestly
      }
      // Motion goes through smoothing + hysteresis first, so a normally held
      // phone does not raise the steady cue and the cue does not flap.
      const moving = motionRef.current.next(report?.motion ?? null);
      const id = chooseCue(report, moving);
      setCueId(id);
      // Auto-capture: after the ok state holds steadily for a moment, say what
      // is happening and photograph. Fires once per steady stretch; the manual
      // button below always works too.
      if (autoCapRef.current.next(id === 'ok', Date.now())) {
        const note = isAr ? 'الصفحة جاهزة. بصوّر دلوقتي.' : L('The page looks ready. Taking the photo now.');
        setAutoNote(note);
        window.setTimeout(() => setAutoNote(null), 4000);
        if (voiceRef.current) {
          speakerRef.current.setSpeaking(true);
          speak(note, isAr ? 'ar' : 'en', {
            onEnd: () => speakerRef.current.setSpeaking(false),
            onError: () => speakerRef.current.setSpeaking(false),
          });
        }
        window.setTimeout(() => captureRef.current(), 600);
      }
      const toSay = speakerRef.current.next(id, Date.now());
      if (toSay && voiceRef.current) {
        const cue = cueFor(toSay);
        speakerRef.current.setSpeaking(true);
        speak(isAr ? cue.ar : cue.en, isAr ? 'ar' : 'en', {
          onEnd: () => speakerRef.current.setSpeaking(false),
          onError: () => speakerRef.current.setSpeaking(false),
        });
      }
    }, TICK_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      cancelSpeech();
    };
  }, [isAr]);

  useEffect(() => {
    if (cameraError && voiceOn) speak(errorText, isAr ? 'ar' : 'en');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraError]);

  const capture = () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = video.videoWidth;
    c.height = video.videoHeight;
    const cx = c.getContext('2d');
    if (!cx) return;
    cx.drawImage(video, 0, 0);
    c.toBlob(
      (blob) => {
        if (!blob) return;
        onCapture(new File([blob], 'page.jpg', { type: 'image/jpeg' }));
      },
      'image/jpeg',
      0.92,
    );
  };
  captureRef.current = capture;

  const cue = cueId ? cueFor(cueId) : null;

  return (
    <div className="rounded-[16px] border-2 border-[#232327] dark:border-[#232327] shadow-sm p-4 space-y-3" data-testid="live-scan-guide">
      <div className="flex items-center justify-between gap-2">
        <h5 className="text-sm font-bold text-[#08080A] dark:text-white">{isAr ? 'كاميرا بتوجيه صوتي' : L('Voice-guided camera')}</h5>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setVoiceOn((v) => !v)}
            aria-label={voiceOn ? (isAr ? 'اخفض صوت التوجيه' : L('Mute guidance')) : (isAr ? 'شغّل صوت التوجيه' : L('Unmute guidance'))}
            aria-pressed={voiceOn}
            data-testid="live-scan-voice-toggle"
            className="min-w-[48px] min-h-[48px] rounded-[12px] border-2 border-[#232327] dark:border-[#232327] text-[#08080A] dark:text-white flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40"
          >
            {voiceOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'قفل الكاميرا الموجهة' : L('Close the guided camera')}
            data-testid="live-scan-close"
            className="min-w-[48px] min-h-[48px] rounded-[12px] border-2 border-[#232327] dark:border-[#232327] text-[#08080A] dark:text-white flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {cameraError ? (
        <p role="status" className="text-sm font-bold leading-relaxed text-[#08080A] dark:text-white" data-testid="live-scan-error">
          {errorText}
        </p>
      ) : (
        <>
          <video ref={videoRef} playsInline muted className="w-full rounded-[12px] bg-black aspect-[4/3]" aria-hidden="true" />
          <p
            role={voiceOn ? undefined : 'status'}
            aria-live={voiceOn ? 'off' : 'polite'}
            aria-hidden={voiceOn || undefined}
            className="text-sm font-bold leading-relaxed text-[#08080A] dark:text-white min-h-[1.5rem]"
            data-testid="live-scan-cue"
          >
            {autoNote ?? (cue ? (isAr ? cue.ar : cue.en) : (isAr ? 'بنجهّز الكاميرا…' : L('Starting the camera…')))}
          </p>
          <button
            type="button"
            onClick={capture}
            data-testid="live-scan-capture"
            className="w-full min-h-[48px] px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#C9A227] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#C9A227]/40"
          >
            <Camera className="w-4 h-4" />
            <span>{isAr ? 'صوّر الصفحة دلوقتي' : L('Photograph the page now')}</span>
          </button>
          <p className="text-xs leading-relaxed text-[#A7A7AD]">
            {isAr
              ? 'لما الصفحة تبقى واضحة وثابتة ثواني، بصوّر لوحدي وبقراها. التوجيه بيساعدك بس مبيضمنش قراءة كاملة، وزرار التصوير شغال دايمن.'
              : L('When the page stays clear and steady for a moment, I photograph it myself and read it. Guidance helps but never promises a complete read, and the capture button always works.')}
          </p>
        </>
      )}
    </div>
  );
}
