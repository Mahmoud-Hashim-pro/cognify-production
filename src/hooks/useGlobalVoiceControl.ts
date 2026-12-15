import { useCallback, useEffect, useRef, useState } from 'react';
import { L, isFrenchActive } from '../lib/translations';
import { parseVoiceCommand, normalizeArabic, VoiceIntent } from '../lib/voiceCommands';
import { speak, cancelSpeech } from '../lib/tts';
import { generateAdaptiveResponse } from '../services/gemini';
import { loadPersonalizePreferences } from '../lib/personalizeEngine';

/**
 * The wake phrase the person set in التخصيص والإعدادات. When it opens the
 * sentence, it is removed and the rest is treated as the command, so the phrase
 * is a real part of how the voice control works instead of a stored setting
 * nothing reads.
 */
function splitWakePhrase(transcript: string): { phraseHeard: boolean; rest: string } {
  const phrase = loadPersonalizePreferences().personalVoiceCommandPhrase.trim();
  if (!phrase) return { phraseHeard: false, rest: transcript };
  const normalizedText = normalizeArabic(transcript);
  const normalizedPhrase = normalizeArabic(phrase);
  if (!normalizedPhrase || !normalizedText.includes(normalizedPhrase)) {
    return { phraseHeard: false, rest: transcript };
  }
  const at = normalizedText.indexOf(normalizedPhrase);
  // Cut by word count so the original wording of the command survives.
  const wordsBefore = normalizedText.slice(0, at).trim().split(/\s+/).filter(Boolean).length;
  const wordsInPhrase = normalizedPhrase.split(/\s+/).filter(Boolean).length;
  const words = transcript.trim().split(/\s+/).filter(Boolean);
  const rest = words.slice(wordsBefore + wordsInPhrase).join(' ').trim();
  return { phraseHeard: true, rest };
}

export interface UseGlobalVoiceControlProps {
  isArabic: boolean;
  speechRate: number;
  /** Executes a parsed intent. Return false to fall through to the Gemini intent fallback. */
  onIntent: (intent: VoiceIntent) => boolean | void;
  /** Optional Gemini intent fallback for utterances the local parser cannot map. */
  enableGeminiFallback?: boolean;
}

export type VoiceControlStatus = 'idle' | 'starting' | 'listening' | 'processing' | 'unsupported';

function getSpeechRecognitionCtor(): any {
  if (typeof window === 'undefined') return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
}

/**
 * Global hold-to-talk voice control. The owning component starts listening on
 * pointer-down and stops on pointer-up; final transcripts are parsed locally
 * (fast, offline) with an optional Gemini intent-classification fallback.
 */
export function useGlobalVoiceControl({
  isArabic,
  speechRate,
  onIntent,
  enableGeminiFallback = true,
}: UseGlobalVoiceControlProps) {
  const [status, setStatus] = useState<VoiceControlStatus>('idle');
  const [lastHeard, setLastHeard] = useState('');
  const recognitionRef = useRef<any>(null);
  const intentionalStopRef = useRef(false);
  const onIntentRef = useRef(onIntent);
  onIntentRef.current = onIntent;
  const isArabicRef = useRef(isArabic);
  isArabicRef.current = isArabic;
  const speechRateRef = useRef(speechRate);
  speechRateRef.current = speechRate;

  const supported = typeof window !== 'undefined' && !!getSpeechRecognitionCtor();

  const speakShort = useCallback((ar: string, en: string) => {
    speak(isArabicRef.current ? ar : L(en), isArabicRef.current ? 'Arabic' : 'English', {
      rate: speechRateRef.current,
    });
  }, []);

  const handleTranscript = useCallback(
    async (transcript: string) => {
      const heard = splitWakePhrase(transcript);
      const text = heard.rest.trim();
      if (heard.phraseHeard && !text) {
        // Only the wake phrase: it did its job, so open the mic again for the
        // command that follows. The button's live region announces listening.
        setStatus('idle');
        if (restartListeningRef.current) {
          restartListeningRef.current();
        } else {
          speakShort('أيوه، بسمعك', 'Yes, I am listening');
        }
        return;
      }
      if (!text) {
        setStatus('idle');
        return;
      }
      setLastHeard(text);
      const intent = parseVoiceCommand(text);
      if (intent) {
        setStatus('idle');
        onIntentRef.current(intent);
        return;
      }

      // Gemini fallback: classify the intention when local parsing misses.
      if (enableGeminiFallback) {
        setStatus('processing');
        try {
          const prompt = `You are the intent classifier of an Arabic accessibility app for blind users. Classify the user's spoken request into exactly one token from this list: open_camera, read_text, currency, barcode, navigation, reminders, known_people, go_back, go_home, read_screen, repeat, stop, faster, slower, sos, where_am_i, whats_around, street_name, time, date, battery, weather, help, unknown. Reply with the token only, no explanation.\nUser said: "${text.slice(0, 200)}"`;
          const res = await generateAdaptiveResponse(prompt, { language: 'English' } as any, [], []);
          const token = normalizeArabic(String(res || '')).replace(/[^a-z_]/g, '');
          const map: Record<string, VoiceIntent> = {
            open_camera: { type: 'open_vision', tool: 'scene' },
            read_text: { type: 'open_vision', tool: 'read' },
            currency: { type: 'open_vision', tool: 'currency' },
            barcode: { type: 'open_vision', tool: 'product' },
            navigation: { type: 'open_navigation' },
            reminders: { type: 'open_daily_aids' },
            known_people: { type: 'open_known_people' },
            go_back: { type: 'go_back' },
            go_home: { type: 'go_home' },
            read_screen: { type: 'read_screen' },
            repeat: { type: 'repeat' },
            stop: { type: 'stop' },
            faster: { type: 'speech_rate', direction: 'up' },
            slower: { type: 'speech_rate', direction: 'down' },
            where_am_i: { type: 'where_am_i' },
            whats_around: { type: 'whats_around' },
            street_name: { type: 'street_name' },
            time: { type: 'time' },
            date: { type: 'date' },
            battery: { type: 'battery' },
            weather: { type: 'weather' },
            help: { type: 'help' },
          };
          const mapped = map[token];
          setStatus('idle');
          if (mapped) {
            onIntentRef.current(mapped);
          } else {
            speakShort('مش فاهم الأمر، جرب تاني أو قول مساعدة', 'I did not understand, try again or say help');
          }
          return;
        } catch {
          setStatus('idle');
          speakShort('مش قادر أفهم دلوقتي، جرب تاني', 'I could not understand right now, try again');
          return;
        }
      }

      setStatus('idle');
      speakShort('مش فاهم الأمر، جرب تاني أو قول مساعدة', 'I did not understand, try again or say help');
    },
    [enableGeminiFallback, speakShort]
  );

  // Set once startListening exists, so hearing only the wake phrase can open the
  // mic again for the command that follows instead of ending the session.
  const restartListeningRef = useRef<(() => void) | null>(null);

  const handleTranscriptRef = useRef(handleTranscript);
  handleTranscriptRef.current = handleTranscript;

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setStatus('unsupported');
      speakShort(
        'التعرف على الصوت مش مدعوم في المتصفح ده، جرب كروم على اندرويد',
        'Speech recognition is not supported in this browser, try Chrome'
      );
      return;
    }
    if (recognitionRef.current) {
      try { recognitionRef.current.abort(); } catch { /* noop */ }
      recognitionRef.current = null;
    }
    cancelSpeech();
    intentionalStopRef.current = false;
    const rec = new Ctor();
    rec.lang = isArabicRef.current ? 'ar-EG' : isFrenchActive() ? 'fr-FR' : 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.continuous = false;
    let gotResult = false;
    let started = false;
    // If the browser never actually opens the microphone (no device, blocked,
    // or a silent failure) we must say so instead of pretending to listen.
    const watchdog = window.setTimeout(() => {
      if (started) return;
      try { rec.abort(); } catch { /* noop */ }
      recognitionRef.current = null;
      setStatus('idle');
      speakShort('الميكروفون مش متاح على الجهاز ده', 'The microphone is not available on this device');
    }, 6000);

    rec.onstart = () => {
      started = true;
      window.clearTimeout(watchdog);
      setStatus('listening');
    };

    rec.onresult = (event: any) => {
      gotResult = true;
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      handleTranscriptRef.current(transcript);
    };
    rec.onerror = (event: any) => {
      window.clearTimeout(watchdog);
      if (intentionalStopRef.current) return;
      setStatus('idle');
      const code = event?.error || '';
      if (code === 'audio-capture') {
        speakShort('مفيش ميكروفون متاح على الجهاز ده', 'No microphone is available on this device');
      } else if (code === 'not-allowed' || code === 'service-not-allowed') {
        speakShort('الميكروفون محتاج إذن من إعدادات المتصفح', 'The microphone needs permission from the browser settings');
      } else if (code === 'no-speech') {
        speakShort('مسمعتش حاجة، اتكلم بوضوح', 'I heard nothing, please speak clearly');
      } else if (code !== 'aborted') {
        speakShort('حصل خطأ في الاستماع، جرب تاني', 'Listening error, try again');
      }
    };
    rec.onend = () => {
      window.clearTimeout(watchdog);
      recognitionRef.current = null;
      setStatus((s) => (s === 'listening' ? 'idle' : s));
      if (!gotResult && !intentionalStopRef.current) {
        // no-speech is already announced in onerror on most browsers
      }
    };
    recognitionRef.current = rec;
    setStatus('starting');
    try {
      rec.start();
    } catch {
      window.clearTimeout(watchdog);
      recognitionRef.current = null;
      setStatus('idle');
      speakShort('مش قادر أفتح الميكروفون', 'I could not open the microphone');
    }
  }, [speakShort]);

  useEffect(() => {
    restartListeningRef.current = startListening;
  }, [startListening]);

  const stopListening = useCallback(() => {
    intentionalStopRef.current = true;
    const rec = recognitionRef.current;
    if (rec) {
      try { rec.stop(); } catch { /* noop */ }
    }
  }, []);

  useEffect(() => {
    return () => {
      intentionalStopRef.current = true;
      if (recognitionRef.current) {
        try { recognitionRef.current.abort(); } catch { /* noop */ }
        recognitionRef.current = null;
      }
    };
  }, []);

  return { status, supported, lastHeard, startListening, stopListening };
}
