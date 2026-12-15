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
        case 'open_screen': {
          const destinations: Record<string, { view: any; tab?: any; ar: string; en: string }> = {
            settings: { view: 'settings', ar: 'بفتح الإعدادات', en: 'Opening settings' },
            chat: { view: 'chat', ar: 'بفتح المحادثة', en: 'Opening the conversation' },
            book_studio: { view: 'book_studio', ar: 'بفتح استوديو الكتاب', en: 'Opening Book Studio' },
            audio_documents: {
              view: 'audio_document_intelligence',
              ar: 'بفتح الصوت والمستندات',
              en: 'Opening audio and documents',
            },
            mobility: { view: 'mobility', ar: 'بفتح الحركة والاستكشاف', en: 'Opening Mobility and Places' },
          };
          const dest = destinations[intent.screen];
          if (!dest) return false;
          onNavigate(dest.view, dest.tab);
          say(dest.ar, dest.en);
          return true;
        }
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

  // Nocturne (Dec 2026): a screen's primary action can ask for this same
  // microphone, so the app keeps exactly one implementation of listening. The
  // request goes through the same consent gate and the same start call.
  useEffect(() => {
    const start = () => {
      if (latchedRef.current || voice.status === 'listening') return;
      if (!hasMediaConsent(profile)) {
        setShowMediaConsent(true);
        return;
      }
      setLatch(true);
      voice.startListening();
    };
    window.addEventListener('rafiqi-start-listening', start);
    return () => window.removeEventListener('rafiqi-start-listening', start);
  }, [voice, profile, setLatch]);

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
          phone's safe area. On the chat screen the composer publishes its top edge
          through --rafiqi-voice-bottom, so the button floats just above the composer
          instead of sitting in a reserved band underneath it.
          The written instructions live in the button's aria-label. */}
      <div
        role="region"
        aria-label={isArabic ? 'التحكم الصوتي' : L('Voice control')}
        data-voice-dock
        className="fixed end-3 z-[60] pointer-events-none"
        style={{ bottom: 'var(--rafiqi-voice-bottom, calc(92px + env(safe-area-inset-bottom, 0px)))' }}
      >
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
            ? 'bg-[#C43D4D] border-[#C43D4D] scale-110 animate-pulse'
            : voice.status === 'starting'
            ? 'bg-[#C9A227] border-white opacity-80'
            : voice.status === 'processing'
            ? 'bg-[#C9A227] border-[#C9A227]/40'
            : 'bg-[#C9A227] border-white hover:bg-[#B08F1F]'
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
            : voice.status === 'starting'
            ? (isArabic ? 'بفتح الميكروفون' : L('Opening the microphone'))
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
