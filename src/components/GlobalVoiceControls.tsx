import React, { useCallback, useEffect, useRef, useState } from 'react';
import { L } from '../lib/translations';
import { Mic } from 'lucide-react';
import { UserProfile } from '../types';
import { AppView } from '../lib/access';
import { DisabilityTab } from '../lib/navigation';
import { useGlobalVoiceControl } from '../hooks/useGlobalVoiceControl';
import { VoiceIntent, voiceCommandsHelp } from '../lib/voiceCommands';
import { speak, cancelSpeech, replayLastSpeech } from '../lib/tts';
import { hasMediaConsent, recordMediaConsent } from '../lib/mediaConsent';
import MediaConsentGate from './MediaConsentGate';
import { answerQuickQuestion } from '../lib/locationAwareness';

export const VISION_AUTOSTART_KEY = 'rafiqi_vision_autostart_tool';
const TTS_RATE_KEY = 'rafiqi_tts_rate';

export interface GlobalVoiceControlsProps {
  profile: UserProfile;
  isArabic: boolean;
  onNavigate: (view: AppView, tab?: DisabilityTab) => void;
  setProfile?: (p: UserProfile) => void;
}

/**
 * Global blind-first controls, mounted once for the whole app:
 * - A floating hold-to-talk button that runs every voice command.
 */
const GlobalVoiceControls: React.FC<GlobalVoiceControlsProps> = ({ profile, isArabic, onNavigate, setProfile }) => {
  const [speechRate, setSpeechRate] = useState<number>(() => {
    const saved = Number(localStorage.getItem(TTS_RATE_KEY));
    return saved >= 0.5 && saved <= 2 ? saved : 1;
  });
  const speakSafe = useCallback(
    (text: string) => {
      speak(text, isArabic ? 'Arabic' : 'English', { rate: speechRate });
    },
    [isArabic, speechRate]
  );
  const speakSafeRef = useRef(speakSafe);
  speakSafeRef.current = speakSafe;

  const handleIntent = useCallback(
    (intent: VoiceIntent): boolean => {
      const say = (ar: string, en: string) => speak(isArabic ? ar : en, isArabic ? 'Arabic' : 'English', { rate: speechRate });
      switch (intent.type) {
        case 'open_vision':
          try { sessionStorage.setItem(VISION_AUTOSTART_KEY, intent.tool); } catch { /* noop */ }
          onNavigate('disability', 'vision');
          say('بفتح الكاميرا', 'Opening the camera');
          return true;
        case 'open_navigation':
          onNavigate('voice_navigation');
          say('بفتح التنقل', 'Opening navigation');
          return true;
        case 'open_daily_aids':
          onNavigate('daily_aids');
          say('بفتح التذكيرات والمساعدات اليومية', 'Opening daily reminders and aids');
          return true;
        case 'open_known_people':
          onNavigate('known_people');
          say('بفتح الأشخاص المعروفين', 'Opening known people');
          return true;
        case 'go_back':
          window.history.back();
          return true;
        case 'go_home':
          onNavigate('blind_home');
          say('رجعت للشاشة الرئيسية', 'Back to the home screen');
          return true;
        case 'read_screen': {
          const main = document.getElementById('main-content');
          const text = (main?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
          if (text) {
            speak(text, isArabic ? 'Arabic' : 'English', { rate: speechRate });
          } else {
            say('الشاشة فاضية دلوقتي', 'The screen is empty right now');
          }
          return true;
        }
        case 'repeat':
          if (!replayLastSpeech()) say('مفيش حاجة اتقالت قبل كده', 'Nothing was said before');
          return true;
        case 'stop':
          cancelSpeech();
          return true;
        case 'speech_rate': {
          const next = Math.min(2, Math.max(0.5, Number((speechRate + (intent.direction === 'up' ? 0.2 : -0.2)).toFixed(1))));
          setSpeechRate(next);
          try { localStorage.setItem(TTS_RATE_KEY, String(next)); } catch { /* noop */ }
          window.dispatchEvent(new CustomEvent('rafiqi-tts-rate-changed', { detail: next }));
          speak(
            isArabic ? `السرعة بقت ${next}` : `Speech speed is now ${next}`,
            isArabic ? 'Arabic' : 'English',
            { rate: next }
          );
          return true;
        }
        case 'where_am_i':
        case 'street_name':
        case 'whats_around':
        case 'weather':
        case 'time':
        case 'date':
        case 'battery':
          say('ثانية واحدة', 'One moment');
          answerQuickQuestion(intent.type, isArabic).then((answer) =>
            speak(answer, isArabic ? 'Arabic' : 'English', { rate: speechRate })
          );
          return true;
        case 'help':
          speak(voiceCommandsHelp(isArabic), isArabic ? 'Arabic' : 'English', { rate: speechRate });
          return true;
        default:
          return false;
      }
    },
    [isArabic, speechRate, onNavigate]
  );

  const [showMediaConsent, setShowMediaConsent] = useState(false);

  // One-time explainer for the floating voice-command button. It never comes back
  // once dismissed, and it is dismissed by a real button so a screen reader or a
  // keyboard can close it, not only a tap.
  const VOICE_HINT_SEEN_KEY = 'rafiqi_voice_hint_seen';
  const [showVoiceHint, setShowVoiceHint] = useState<boolean>(() => {
    try { return localStorage.getItem(VOICE_HINT_SEEN_KEY) !== '1'; } catch { return true; }
  });
  const dismissVoiceHint = useCallback(() => {
    setShowVoiceHint(false);
    try { localStorage.setItem(VOICE_HINT_SEEN_KEY, '1'); } catch { /* noop */ }
  }, []);

  const voice = useGlobalVoiceControl({ isArabic, speechRate, onIntent: handleIntent });

  const pressActiveRef = useRef(false);
  const pressFiredRef = useRef(false);

  // Tap-to-start / tap-to-stop mode (keyboard Enter/Space, screen-reader activation,
  // or a quick tap). Hold-to-talk is unchanged.
  const latchedRef = useRef(false);
  const pressStartTsRef = useRef(0);
  const lastPointerTsRef = useRef(0);
  const [latched, setLatched] = useState(false);
  const setLatch = (v: boolean) => { latchedRef.current = v; setLatched(v); };

  const handlePressStart = useCallback(() => {
    pressStartTsRef.current = Date.now();
    lastPointerTsRef.current = Date.now();
    if (latchedRef.current) {
      // Second tap while latched: stop listening.
      pressActiveRef.current = false;
      setLatch(false);
      voice.stopListening();
      return;
    }
    pressActiveRef.current = true;
    pressFiredRef.current = false;
    if (!hasMediaConsent(profile)) {
      pressActiveRef.current = false;
      setShowMediaConsent(true);
      return;
    }
    voice.startListening();
    // If recognition is still not listening shortly after, this was a tap.
    window.setTimeout(() => {
      if (pressActiveRef.current && !pressFiredRef.current) {
        pressFiredRef.current = true;
      }
    }, 250);
  }, [voice, profile]);

  const handlePressEnd = useCallback(() => {
    lastPointerTsRef.current = Date.now();
    if (!pressActiveRef.current) return;
    pressActiveRef.current = false;
    const quickTap = Date.now() - pressStartTsRef.current < 250;
    if (quickTap) {
      // A quick tap keeps listening on (tap-to-start). Tap again to stop.
      setLatch(true);
      return;
    }
    voice.stopListening();
  }, [voice]);

  // Keyboard (Enter/Space) and screen-reader activation arrive as a click without
  // a real pointer press (detail 0). Toggle listening.
  const handleClick = useCallback((e: React.MouseEvent) => {
    if (e.detail !== 0) return;
    if (Date.now() - lastPointerTsRef.current < 700) return;
    if (latchedRef.current || voice.status === 'listening') {
      setLatch(false);
      voice.stopListening();
      return;
    }
    if (!hasMediaConsent(profile)) {
      setShowMediaConsent(true);
      return;
    }
    setLatch(true);
    voice.startListening();
  }, [voice, profile]);

  return (
    <>
      {/* One-time informed consent before first microphone use (spoken + written) */}
      {showMediaConsent && (
        <MediaConsentGate
          language={profile?.language}
          onConsent={async () => {
            setShowMediaConsent(false);
            try {
              await recordMediaConsent(profile, setProfile);
            } catch (err) {
              console.error('Failed to persist media consent:', err);
            }
            speak(
              isArabic ? 'شكرًا. اضغط مطولًا على الزر واتكلم.' : L('Thank you. Press and hold the button and speak.'),
              isArabic ? 'Arabic' : 'English',
              { rate: speechRate }
            );
          }}
          onDecline={() => {
            setShowMediaConsent(false);
            speak(
              isArabic ? 'تمام، المايكروفون مش هيشتغل. تقدر توافق في أي وقت.' : L('Okay. The microphone will stay off. You can agree anytime.'),
              isArabic ? 'Arabic' : 'English',
              { rate: speechRate }
            );
          }}
        />
      )}
      {/* Small floating voice button in the screen corner: no bar behind it.
          It sits on the opposite side from the accessibility eye button, above the
          phone's safe area. The written instructions live in the button's aria-label. */}
      <div
        role="region"
        aria-label={isArabic ? 'التحكم الصوتي' : L('Voice control')}
        data-voice-dock
        className="fixed end-3 z-[60] pointer-events-none"
        style={{ bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' }}
      >
      {/* One-time hint: what this button does, and how it differs from the mic in the composer */}
      {showVoiceHint && (
        <div
          role="status"
          aria-live="polite"
          style={{ backgroundColor: '#0A2342', color: '#FFFFFF' }}
          className="pointer-events-auto mb-2 w-60 rounded-2xl border-2 border-white/80 px-3 py-2 shadow-2xl"
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); dismissVoiceHint(); } }}
        >
          <p className="text-[11px] font-semibold leading-snug">
            {isArabic
              ? 'زر الأوامر الصوتية: اضغط مطولا واتكلم، ورفيقي ينفّذ الأمر (افتح الكاميرا، اقرأ الشاشة). المايك اللي جوه مربع الكتابة بيكتب رسالتك ويبعتها.'
              : L('Voice-command button: hold it and speak and Rafiqi does the command (open the camera, read the screen). The mic inside the message box types your message and sends it.')}
          </p>
          <button
            type="button"
            onClick={dismissVoiceHint}
            aria-label={isArabic ? 'إغلاق تلميح الأوامر الصوتية' : L('Dismiss the voice-command hint')}
            className="mt-1.5 inline-flex items-center gap-1 rounded-xl border border-white/60 bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white cursor-pointer"
          >
            <span>{isArabic ? 'تمام' : L('Got it')}</span>
          </button>
        </div>
      )}
      <button
        type="button"
        aria-label={
          isArabic
            ? 'زر التحكم الصوتي. اضغط مطولا واتكلم، أو اضغط مرة للبدء ومرة للإيقاف.'
            : L('Voice control button. Press and hold to talk, or tap once to start and once to stop.')
        }
        aria-pressed={latched || voice.status === 'listening'}
        onClick={handleClick}
        onPointerDown={handlePressStart}
        onPointerUp={handlePressEnd}
        onPointerCancel={handlePressEnd}
        onPointerLeave={handlePressEnd}
        onContextMenu={(e) => e.preventDefault()}
        className={`pointer-events-auto inline-flex items-center gap-1.5 h-14 px-4 rounded-full focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-white shadow-xl border-2 transition-all select-none touch-none ${
          voice.status === 'listening'
            ? 'bg-red-600 border-red-300 scale-110 animate-pulse'
            : voice.status === 'processing'
            ? 'bg-sky-500 border-sky-200'
            : 'bg-[#1769AA] border-white hover:bg-[#0D4778]'
        } text-white`}
        style={{ minWidth: 56, minHeight: 56 }}
      >
        <Mic className="w-6 h-6" aria-hidden="true" />
        <span className="text-xs font-bold whitespace-nowrap" aria-hidden="true">
          {isArabic ? 'التحكم الصوتي' : L('Voice control')}
        </span>
        <span className="sr-only" aria-live="polite">
          {voice.status === 'listening'
            ? (isArabic ? 'بسمعك دلوقتي' : L('Listening now'))
            : voice.status === 'processing'
            ? (isArabic ? 'بفهم الأمر' : L('Understanding'))
            : ''}
        </span>
      </button>
      </div>
    </>
  );
};

export default GlobalVoiceControls;
