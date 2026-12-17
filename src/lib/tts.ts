/**
 * Shared text-to-speech helper.
 *
 * Consolidates the Arabic / Egyptian-aware voice selection that was previously
 * duplicated across AccessibilityOverlay, LogicSandbox and ChatInterface, and
 * powers the "read selected region aloud" feature.
 */

import { isFrenchActive } from "./translations.js";
import { formatNumeralSpoken } from './personalizeEngine';
import { extractTtsSignals } from '../accessibility/accessibilitySignals.js';

export type TtsSignalListener = (signal: any) => void;
const ttsSignalListeners: Set<TtsSignalListener> = new Set();
export function addTtsSignalListener(listener: TtsSignalListener): () => void {
  ttsSignalListeners.add(listener);
  return () => { ttsSignalListeners.delete(listener); };
}

const LANG_MAP: Record<string, string> = {
  English: "en-US",
  Arabic: "ar-SA",
  "Egyptian Ammiya": "ar-EG",
  French: "fr-FR",
  Spanish: "es-ES",
  German: "de-DE",
  Italian: "it-IT",
  Portuguese: "pt-BR",
  Russian: "ru-RU",
  Chinese: "zh-CN",
  Japanese: "ja-JP",
  fr: "fr-FR",
  en: "en-US",
  ar: "ar-SA",
};

/** Strip sign markers, markdown noise, robotic vision headers, and symbol artifacts so speech sounds natural. */
export function cleanForSpeech(text: string): string {
  if (!text) return "";
  return text
    // Strip sign avatar markers
    .replace(/\[Signs:.*?\]/g, "")
    // Strip markdown images completely
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    // Strip markdown links, preserving link text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    // Preserve programming languages with + or #
    .replace(/\bC\+\+/gi, "C plus plus")
    .replace(/\bC#/gi, "C sharp")
    // Clean robotic boilerplate headers in English
    .replace(/\*\*Hazards:\*\*\s*(None detected[^\n.]*|None[^\n.]*)[.]?/gi, "")
    .replace(/Hazards:\s*(None detected[^\n.]*|None[^\n.]*)[.]?/gi, "")
    .replace(/\*\*Visible Text:\*\*\s*(None[^\n.]*|N\/A[^\n.]*)[.]?/gi, "")
    .replace(/Visible Text:\s*(None[^\n.]*|N\/A[^\n.]*)[.]?/gi, "")
    .replace(/\*\*(Scene Description|Description):\*\*/gi, "")
    .replace(/(Scene Description|Description):/gi, "")
    // Clean robotic boilerplate headers in Arabic
    .replace(/\*\*المخاطر:\*\*\s*(لا توجد[^\n.]*|لا يوجد[^\n.]*)[.]?/gi, "")
    .replace(/المخاطر:\s*(لا توجد[^\n.]*|لا يوجد[^\n.]*)[.]?/gi, "")
    .replace(/\*\*النصوص( المكتوبة)?:\*\*\s*(لا توجد[^\n.]*|لا يوجد[^\n.]*)[.]?/gi, "")
    .replace(/النصوص( المكتوبة)?:\s*(لا توجد[^\n.]*|لا يوجد[^\n.]*)[.]?/gi, "")
    .replace(/\*\*(وصف المشهد|الوصف):\*\*/gi, "")
    .replace(/(وصف المشهد|الوصف):/gi, "")
    // Clean robotic boilerplate headers in French
    .replace(/\*\*Dangers?:\*\*\s*(Aucun[^\n.]*)[.]?/gi, "")
    .replace(/Dangers?:\s*(Aucun[^\n.]*)[.]?/gi, "")
    .replace(/\*\*Textes?( visibles?)?:\*\*\s*(Aucun[^\n.]*)[.]?/gi, "")
    .replace(/Textes?( visibles?)?:\s*(Aucun[^\n.]*)[.]?/gi, "")
    .replace(/\*\*(Description de la scène|Description):\*\*/gi, "")
    .replace(/(Description de la scène|Description):/gi, "")
    // Strip bullet list prefixes (- , * , • ) at line starts
    .replace(/^\s*[-*•]\s+/gm, "")
    // Strip spoken symbol words (asterisk / star / استريك / نجمة)
    .replace(/(?:^|\s+)(asterisk|استريك|استريسك|نجمة|بوليت)[.,!?:؛،]?(?=\s+|$)/giu, " ")
    // Strip markdown formatting symbols (*, #, _, `, ~, [], (), <>)
    .replace(/[*+#_`~\[\]()<>]/g, "")
    // Strip stray system placeholder tokens in speech
    .replace(/\bOther\b/gi, "")
    .replace(/\bN\/A\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// Voices whose names hint at higher-quality / neural engines — preferred when
// available (esp. important for Arabic & French, where device voices vary widely).
const QUALITY_HINTS = /google|microsoft|natural|neural|online|enhanced|premium|siri|hoda|salma|naayf|laila|thomas|amelie|amélie|hortense|julie|paul|denise|audrey|aurelie|aurélie|siwis|virginie|alain/i;

function rank(v: SpeechSynthesisVoice, lower: string): number {
  const exact = v.lang.toLowerCase() === lower;
  const base = v.lang.toLowerCase().startsWith(lower.split("-")[0]);
  if (!exact && !base) return -1;
  let score = exact ? 2 : 1;
  if (QUALITY_HINTS.test(v.name)) score += 4;
  if (!v.localService) score += 2; // online voices are usually higher quality
  return score;
}

let cachedVoices: SpeechSynthesisVoice[] = [];
if (typeof window !== "undefined" && "speechSynthesis" in window) {
  cachedVoices = window.speechSynthesis.getVoices();
  window.speechSynthesis.onvoiceschanged = () => {
    cachedVoices = window.speechSynthesis.getVoices();
  };
}

/** Chrome on Android has its own speech-synthesis quirks (see speak()). */
function isAndroid(): boolean {
  return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent || "");
}

/**
 * Apply the chosen voice to an utterance.
 *
 * Android Chrome can silently refuse an utterance whose `voice` object came
 * from a stale engine list (the voice list survives engine restarts), so there
 * we hand the engine only the language tag and let it pick the voice itself.
 */
function applyVoice(utterance: SpeechSynthesisUtterance, voice?: SpeechSynthesisVoice): void {
  if (!voice) return;
  // Android reports tags like ar_XA; the engine wants ar-XA.
  utterance.lang = (voice.lang || '').replace(/_/g, '-');
  if (!isAndroid()) utterance.voice = voice;
}

function pickVoice(targetLang: string): SpeechSynthesisVoice | undefined {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return undefined;
  const live = window.speechSynthesis.getVoices();
  const voices = live && live.length > 0 ? live : cachedVoices;
  const lower = targetLang.toLowerCase();
  const isAr = lower.startsWith("ar");

  let best: SpeechSynthesisVoice | undefined;
  let bestScore = 0;
  for (const v of voices) {
    if (isAr) {
      const vLang = (v.lang || "").toLowerCase();
      const vName = (v.name || "").toLowerCase();
      const isVoiceAr = vLang.startsWith("ar") || /arabic|hoda|naayf|salma|laila|tarik|maged|google عربي|عربي/i.test(vName);
      if (!isVoiceAr) continue;
      let s = vLang === lower ? 10 : vLang.startsWith("ar") ? 6 : 4;
      if (QUALITY_HINTS.test(vName)) s += 4;
      if (!v.localService) s += 2;
      if (s > bestScore) { bestScore = s; best = v; }
    } else {
      const s = rank(v, lower);
      if (s > bestScore) { bestScore = s; best = v; }
    }
  }
  return best;
}

/**
 * Split text into pieces the remote TTS endpoint accepts (it returns nothing
 * useful past ~200 characters) without cutting words in half.
 */
const REMOTE_TTS_MAX_CHARS = 180;
function splitForRemoteTts(text: string): string[] {
  let rest = cleanForSpeech(text);
  const parts: string[] = [];
  while (rest.length > REMOTE_TTS_MAX_CHARS) {
    const window = rest.slice(0, REMOTE_TTS_MAX_CHARS);
    let cut = Math.max(
      window.lastIndexOf(". "), window.lastIndexOf("\u061F "), window.lastIndexOf("? "),
      window.lastIndexOf("! "), window.lastIndexOf("\u060C "), window.lastIndexOf(", "),
    );
    if (cut < REMOTE_TTS_MAX_CHARS * 0.4) cut = window.lastIndexOf(" ");
    if (cut <= 0) cut = REMOTE_TTS_MAX_CHARS - 1;
    parts.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) parts.push(rest);
  // Hard cap: a huge reply must not fire dozens of network requests.
  return parts.filter(Boolean).slice(0, 12);
}

/**
 * Last-resort playback through a remote TTS stream, used when the device has no
 * voice for the language or the local engine produces no sound at all (the
 * usual cause of a "play" button that does nothing on Android).
 */
let remoteAudioEl: HTMLAudioElement | null = null;
let remoteAudioRun = 0;
function stopRemoteAudio(): void {
  remoteAudioRun += 1;
  if (remoteAudioEl) { try { remoteAudioEl.pause(); } catch { /* ignore */ } remoteAudioEl = null; }
}
export function playRemoteAudioFallback(text: string, lang: string, cb?: SpeakCallbacks): boolean {
  stopRemoteAudio();
  const myRun = remoteAudioRun;
  if (typeof window === "undefined" || !text.trim()) return false;
  try {
    const chunks = splitForRemoteTts(text);
    if (!chunks.length) return false;
    const tl = lang.toLowerCase().startsWith("ar") ? "ar" : lang.toLowerCase().startsWith("fr") ? "fr" : "en";
    let index = 0;
    let started = false;
    const playNext = () => {
      if (myRun !== remoteAudioRun) return;
      if (index >= chunks.length) {
        remoteAudioEl = null;
        cb?.onEnd?.();
        return;
      }
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(chunks[index])}&tl=${tl}&client=tw-ob`;
      index += 1;
      const audio = new Audio(url);
      remoteAudioEl = audio;
      audio.onended = playNext;
      audio.onerror = () => cb?.onError?.("audio-fallback-fail");
      audio.play().then(() => {
        if (!started) {
          started = true;
          cb?.onStart?.();
        }
      }).catch(() => cb?.onError?.("audio-play-blocked"));
    };
    playNext();
    return true;
  } catch {
    return false;
  }
}

/** Fallback to native Google/Web audio stream if the client OS lacks an Arabic TTS voice. */
export function playArabicAudioFallback(text: string, cb?: SpeakCallbacks): boolean {
  return playRemoteAudioFallback(text, "ar", cb);
}

/** Gentle prep for Arabic speech: real pauses at line breaks, a breath inside very long run-on sentences, no tatweel. */
export function prepareArabicForSpeech(text: string): string {
  let t = text.replace(/\u0640/g, "").replace(/[ \t]*\n+[ \t]*/g, "\u060C ");
  t = t.replace(/([^.!?\u061F\u060C,;:]{110,}?)\s(?=\S)/g, (m) => (/[.!?\u061F\u060C,;:]$/.test(m.trim()) ? m : m.trimEnd() + "\u060C "));
  return t.replace(/\s{2,}/g, " ").trim();
}

/** Build a configured utterance with the best voice for the given language. */
/**
 * The voice settings she picks in التخصيص والإعدادات (speed, pitch, installed voice).
 * They are stored here so every screen that reads aloud uses the same voice, not
 * just the preview button in the settings page.
 */
export interface VoicePreferences {
  rate?: number;
  pitch?: number;
  voiceName?: string;
  /** The speech dialect chosen in settings (ar-SA, ar-EG, en-US, fr-FR). */
  lang?: string;
  /** Pronounce the Arabic tashkeel marks instead of dropping them. */
  tashkeel?: boolean;
  /** How digits are spoken (Arabic words, separate digits, or as written). */
  numeralPronunciation?: 'individual_digits' | 'full_number' | 'arabic_words';
}

let voicePreferences: VoicePreferences = {};

export function setVoicePreferences(prefs: VoicePreferences): void {
  voicePreferences = { ...voicePreferences, ...prefs };
}

const ARABIC_DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;

/**
 * The tashkeel and numeral choices from التخصيص والإعدادات shape what is spoken:
 * without tashkeel the marks are dropped, and digits are spoken the way the
 * person asked for instead of always as written.
 */
function applyArabicSpeechPreferences(text: string): string {
  let out = text;
  if (voicePreferences.tashkeel !== true) {
    out = out.replace(ARABIC_DIACRITICS, '');
  }
  const style = voicePreferences.numeralPronunciation;
  if (style === 'arabic_words' || style === 'individual_digits') {
    out = out.replace(/[0-9\u0660-\u0669]+/g, (match) => {
      const western = match.replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
      return formatNumeralSpoken(western, style, 'Arabic');
    });
  }
  return out;
}

export function getVoicePreferences(): VoicePreferences {
  return voicePreferences;
}

export function buildUtterance(
  text: string,
  language?: string,
): SpeechSynthesisUtterance {
  const clean = cleanForSpeech(text);
  const utterance = new SpeechSynthesisUtterance(clean);
  // When the app UI is French, "English" means the UI language: speak it in French.
  if (isFrenchActive() && (!language || language === "English" || language === "en" || language === "en-US")) {
    language = "French";
  }
  
  const isExplicitEnglish = language === "English" || language === "en" || language === "en-US";
  const isExplicitFrench = language === "French" || language === "fr" || language === "fr-FR";
  const isExplicitArabic = language === "Arabic" || language === "Egyptian Ammiya" || language === "ar" || language === "ar-SA" || language === "ar-EG";

  const hasArabicChars = /[؀-ۿ]/.test(clean);
  const hasFrenchChars =
    /[àâäéèêëîïôöùûüçœæ]/i.test(clean) ||
    /\b(bonjour|bonsoir|merci|s'il vous plaît|sil vous plait|croissant|gare|métro|metro|madame|monsieur|oui|non|pardon|excusez-moi|combien|où est|ou est|je voudrais|l'addition|chambre|hôtel|pharmacie)\b/i.test(clean);

  if (isExplicitFrench || (!isExplicitArabic && !isExplicitEnglish && hasFrenchChars && !hasArabicChars)) {
    const defaultLang = "fr-FR";
    utterance.lang = defaultLang;
    const voice = pickVoice("fr-FR") || pickVoice("fr") || pickVoice("fr-CA") || pickVoice("fr-BE");
    if (voice) {
      applyVoice(utterance, voice);
    } else {
      utterance.lang = "fr-FR";
    }
    utterance.rate = 0.95;
    utterance.pitch = 1.0;
  } else if (isExplicitEnglish || (!isExplicitArabic && !hasArabicChars)) {
    const defaultLang = "en-US";
    utterance.lang = defaultLang;
    const voice = pickVoice("en-US") || pickVoice("en-GB") || pickVoice("en");
    if (voice) {
      applyVoice(utterance, voice);
    } else {
      utterance.lang = "en-US";
    }
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
  } else {
    // Arabic
    const isEgyptian =
      language === "Egyptian Ammiya" ||
      clean.includes("يا باشا") ||
      clean.includes("تمام") ||
      clean.includes("ازيك") ||
      clean.includes("عامل ايه");
    // Egyptian voice first for all Arabic: it sounds closer to everyday speech than the Saudi one.
    const defaultLang = "ar-EG";
    void isEgyptian;
    utterance.text = applyArabicSpeechPreferences(prepareArabicForSpeech(clean));
    utterance.lang = defaultLang;
    const voice = pickVoice(defaultLang) || pickVoice("ar-SA") || pickVoice("ar-EG") || pickVoice("ar");
    if (voice) {
      applyVoice(utterance, voice);
    } else {
      // Google speech on Android only knows plain "ar" (or ar-XA); ar-EG with no matching voice ends in silence.
      utterance.lang = isAndroid() ? "ar" : "ar-EG";
    }
    utterance.rate = 0.97;
    utterance.pitch = 1.0;
  }

  // Her saved preferences win over the per-language defaults above.
  if (typeof voicePreferences.voiceName === 'string' && voicePreferences.voiceName && voicePreferences.voiceName !== 'default') {
    const liveVoices = (typeof window !== 'undefined' && 'speechSynthesis' in window)
      ? window.speechSynthesis.getVoices()
      : [];
    const allVoices = liveVoices && liveVoices.length > 0 ? liveVoices : cachedVoices;
    const chosen = allVoices.find((v) => v.name === voicePreferences.voiceName);
    if (chosen) applyVoice(utterance, chosen);
  }
  if (typeof voicePreferences.rate === 'number' && isFinite(voicePreferences.rate)) {
    utterance.rate = voicePreferences.rate;
  }
  if (typeof voicePreferences.pitch === 'number' && isFinite(voicePreferences.pitch)) {
    utterance.pitch = voicePreferences.pitch;
  }
  // The dialect chosen in settings re-targets the voice only when it matches the
  // language actually being spoken, so an Arabic preference never mangles an
  // English sentence.
  const preferredLang = voicePreferences.lang;
  if (typeof preferredLang === 'string' && /^[a-z]{2}-[A-Z]{2}$/.test(preferredLang)) {
    const wantsArabic = preferredLang.startsWith('ar');
    const speakingArabic = /[\u0600-\u06FF]/.test(clean);
    if (wantsArabic === speakingArabic) {
      utterance.lang = preferredLang;
      const dialectVoice = pickVoice(preferredLang);
      if (dialectVoice) applyVoice(utterance, dialectVoice);
    }
  }

  return utterance;
}

/** Whether the current voice has sent real word-position events. Learned only from real events. */
export type WordTrackingStatus = { voice: string; seen: boolean } | null;
let wordTrackingStatus: WordTrackingStatus = null;
export function getWordTrackingStatus(): WordTrackingStatus { return wordTrackingStatus; }

export interface SpeakCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
  /** err carries a short machine-readable reason when known: 'unsupported' |
   *  'empty' | 'synth-error' | 'silent-fail' (speak() never actually started). */
  onError?: (err?: string) => void;
  /** Fires only when the voice reports word positions (many device voices do not).
   *  charIndex/charLength point into spokenText, the exact text handed to the voice. */
  onBoundary?: (info: { charIndex: number; charLength?: number; spokenText: string; voiceName?: string }) => void;
  rate?: number;
  pitch?: number;
  volume?: number;
}

/** True if the platform's speechSynthesis has at least one Arabic voice installed. */
export function hasArabicVoice(): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  const voices = cachedVoices.length ? cachedVoices : window.speechSynthesis.getVoices();
  return voices.some((v) => v.lang.toLowerCase().startsWith("ar"));
}

/** True if the platform's speechSynthesis has at least one French voice installed. */
export function hasFrenchVoice(): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  const voices = cachedVoices.length ? cachedVoices : window.speechSynthesis.getVoices();
  return voices.some((v) => v.lang.toLowerCase().startsWith("fr"));
}

/**
 * Speak text aloud, cancelling any current speech first.
 *
 * Previously this failed silently whenever speechSynthesis was unsupported,
 * had no matching voice, or was blocked by the browser (most browsers require
 * speechSynthesis.speak() to first happen inside a real user gesture — a
 * dwell/blink-triggered call from the eye-gaze board does not count as one,
 * so the very first call in a session can be silently dropped). Callers that
 * care whether the phrase was actually spoken should pass onError.
 */
// Keep active utterances in memory to prevent Chromium garbage collection mid-speech
const activeUtterances = new Set<SpeechSynthesisUtterance>();

/**
 * Phase 4: Audio Priority System
 * Hierarchy for assistive vocalizations to prevent voice collisions and cognitive overload.
 */
export enum AudioPriority {
  BACKGROUND_STATUS = 1,
  INTERACTIVE_FEEDBACK = 2,
  NEW_SCENE_RESULT = 3,
  CRITICAL_SAFETY = 4,
}

let activeAudioPriority: AudioPriority = AudioPriority.BACKGROUND_STATUS;
let isSimulatedSpeaking: boolean = false;
let lastSpokenText: string = "";
let lastSpokenTime: number = 0;
let lastSpokenLang: string = "ar";
let lastSpokenCallbacks: SpeakCallbacks | undefined = undefined;

export function getCurrentAudioPriority(): AudioPriority {
  return activeAudioPriority;
}

export function resetAudioPriority(): void {
  isSimulatedSpeaking = false;
  activeAudioPriority = AudioPriority.BACKGROUND_STATUS;
}

export function getLastSpokenText(): string {
  return lastSpokenText;
}

export interface PrioritySpeakOptions extends SpeakCallbacks {
  priority?: AudioPriority;
  dedupWindowMs?: number;
  force?: boolean;
}

export interface PrioritySpeakResult {
  spoken: boolean;
  interrupted: boolean;
  reason?: 'duplicate' | 'lower-priority' | 'empty' | 'unsupported';
}

/**
 * Speaks text using the Audio Priority & Mutex Manager:
 * 1. Deduplicates repeated announcements within a configurable time window (default 2500ms).
 * 2. Compares priority against active speech:
 *    - Lower priority cannot interrupt higher priority.
 *    - Higher or equal priority interrupts active speech immediately.
 * 3. Records last spoken text for accessible replay.
 */
export function speakWithPriority(
  text: string,
  language?: string,
  opts?: PrioritySpeakOptions
): PrioritySpeakResult {
  const priority = opts?.priority ?? AudioPriority.INTERACTIVE_FEEDBACK;
  const clean = cleanForSpeech(text);
  if (!clean) {
    opts?.onError?.("empty");
    return { spoken: false, interrupted: false, reason: "empty" };
  }

  const now = Date.now();
  const dedupWindow = opts?.dedupWindowMs ?? 2500;

  // Deduplication check: if exact same text was spoken within dedupWindow, and not CRITICAL_SAFETY
  if (!opts?.force && priority < AudioPriority.CRITICAL_SAFETY) {
    if (clean === cleanForSpeech(lastSpokenText) && (now - lastSpokenTime) < dedupWindow) {
      return { spoken: false, interrupted: false, reason: "duplicate" };
    }
  }

  // Priority and interruption check
  const currentlySpeaking = isSpeaking();
  let interrupted = false;

  if (currentlySpeaking) {
    if (priority < activeAudioPriority) {
      // Lower priority cannot interrupt an active higher-priority announcement
      return { spoken: false, interrupted: false, reason: "lower-priority" };
    }
    // Equal or higher priority interrupts current utterance
    cancelSpeech();
    interrupted = true;
  }

  activeAudioPriority = priority;
  isSimulatedSpeaking = true;
  lastSpokenText = text;
  lastSpokenTime = now;
  lastSpokenLang = language || "ar";
  lastSpokenCallbacks = opts;

  const wrappedCb: SpeakCallbacks = {
    ...opts,
    onEnd: () => {
      isSimulatedSpeaking = false;
      activeAudioPriority = AudioPriority.BACKGROUND_STATUS;
      opts?.onEnd?.();
    },
    onError: (err) => {
      isSimulatedSpeaking = false;
      activeAudioPriority = AudioPriority.BACKGROUND_STATUS;
      opts?.onError?.(err);
    },
  };

  speak(text, language, wrappedCb);
  return { spoken: true, interrupted };
}

/** Replays the last spoken utterance at high priority without deduplication. */
export function replayLastSpeech(opts?: PrioritySpeakOptions): boolean {
  if (!lastSpokenText) return false;
  const res = speakWithPriority(lastSpokenText, lastSpokenLang, {
    ...lastSpokenCallbacks,
    ...opts,
    force: true,
  });
  return res.spoken;
}

/** Tells any listening screen that the device voice did not produce sound, so it can show a visible message. */
export const TTS_FAILURE_EVENT = "rafiqi:tts-failure";
function reportTtsFailure(reason: string): void {
  try {
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
      window.dispatchEvent(new CustomEvent(TTS_FAILURE_EVENT, { detail: { reason } }));
    }
  } catch { /* ignore */ }
}

function speakPiece(
  text: string,
  language?: string,
  cb?: SpeakCallbacks,
): void {
  const isExplicitArabic =
    language === "Arabic" ||
    language === "Egyptian Ammiya" ||
    language === "ar" ||
    language === "ar-SA" ||
    language === "ar-EG";
  const hasArabicChars = /[؀-ۿ]/.test(text);

  // Device voice only: Arabic is requested from the phone's engine by language tag, with no online fallback.
  void isExplicitArabic; void hasArabicChars;

  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    setTimeout(() => { reportTtsFailure("unsupported"); cb?.onError?.("unsupported"); }, 100);
    return;
  }
  const utterance = buildUtterance(text, language);
  if (!utterance.text) {
    cb?.onError?.("empty");
    return;
  }

  if (typeof cb?.rate === "number") {
    utterance.rate = cb.rate;
  }
  if (typeof cb?.pitch === "number") {
    utterance.pitch = cb.pitch;
  }
  if (typeof cb?.volume === "number") {
    utterance.volume = cb.volume;
  }

  activeUtterances.add(utterance);
  const cleanup = () => {
    activeUtterances.delete(utterance);
  };

  let started = false;
  let finished = false;
  let speakStartTime = 0;

  utterance.onstart = () => {
    started = true;
    speakStartTime = Date.now();
    cb?.onStart?.();
  };

  {
    wordTrackingStatus = { voice: utterance.voice?.name || utterance.lang || "default", seen: false };
    utterance.onboundary = (e: SpeechSynthesisEvent) => {
      if (e.name && e.name !== "word") return;
      if (wordTrackingStatus && !wordTrackingStatus.seen) wordTrackingStatus = { ...wordTrackingStatus, seen: true };
      if (!cb?.onBoundary) return;
      try {
        cb.onBoundary({ charIndex: e.charIndex, charLength: (e as any).charLength, spokenText: utterance.text, voiceName: utterance.voice?.name });
      } catch { /* highlight must never break speech */ }
    };
  }

  utterance.onend = () => {
    finished = true;
    cleanup();
    const elapsedSec = speakStartTime > 0 ? (Date.now() - speakStartTime) / 1000 : 0;
    const signals = extractTtsSignals(elapsedSec, elapsedSec, false);
    signals.forEach(s => ttsSignalListeners.forEach(l => l(s)));
    cb?.onEnd?.();
  };

  utterance.onerror = (e: any) => {
    cleanup();
    const elapsedSec = speakStartTime > 0 ? (Date.now() - speakStartTime) / 1000 : 0;
    if (e?.error === 'canceled' || e?.error === 'interrupted') {
      const signals = extractTtsSignals(elapsedSec, Math.max(elapsedSec, 5), true);
      signals.forEach(s => ttsSignalListeners.forEach(l => l(s)));
      return;
    }
    reportTtsFailure("synth-error");
    cb?.onError?.("synth-error");
  };

  const synth = window.speechSynthesis;

  // Android Chrome sometimes keeps the engine flagged as paused after a tab
  // switch or a cancel, and then queues every utterance without playing it.
  try {
    if (synth.paused) synth.resume();
  } catch { /* ignore */ }

  const queue = () => {
    try {
      synth.speak(utterance);
    } catch {
      cleanup();
      reportTtsFailure("synth-error");
      cb?.onError?.("synth-error");
      return;
    }
    // Some browsers/webviews drop speak() entirely (no event fires at all) when
    // it's blocked, when no voice is installed for the requested language, or
    // when the engine never comes up. Android's TTS engine can take over a
    // second to start cold, so give it longer there before calling it silent.
    setTimeout(() => {
      if (started || finished) return;
      if (synth.speaking || synth.pending) return;
      cleanup();
      // Nothing came out locally. Speech is device-only (no online voice, nothing
      // leaves the phone), so say so visibly instead of staying silent.
      try { synth.cancel(); } catch { /* ignore */ }
      reportTtsFailure("silent-fail");
      cb?.onError?.("silent-fail");
    }, isAndroid() ? 3500 : 600);
  };

  if (synth.speaking || synth.pending) {
    // Chromium drops a speak() queued in the same task as cancel(); on Android
    // that race is wider, so leave the engine a longer beat before re-queueing.
    synth.cancel();
    setTimeout(queue, isAndroid() ? 180 : 60);
  } else {
    // Nothing is playing: queue straight from the caller's click. Deferring
    // this behind a timer is what made the first press do nothing on Android.
    queue();
  }
}

/** Split text into short sentence-sized pieces (about 200 characters) for reliable speech on phones. */
export function splitTextForSpeech(text: string, max = 200): string[] {
  const sentences = text.replace(/\s+/g, ' ').trim().match(/[^.!?\u061F\u060C\n]+[.!?\u061F\u060C]?\s*/g) || [];
  const out: string[] = [];
  let cur = '';
  const push = () => { if (cur.trim()) out.push(cur.trim()); cur = ''; };
  for (const sen of sentences) {
    if (sen.length > max) {
      push();
      const words = sen.split(' ');
      for (const w of words) {
        if ((cur + ' ' + w).length > max) push();
        cur = cur ? cur + ' ' + w : w;
      }
      push();
    } else if ((cur + sen).length > max) {
      push();
      cur = sen;
    } else {
      cur += sen;
    }
  }
  push();
  return out;
}

let speakRunId = 0;

/**
 * Speak text aloud with the phone's own voice. Every screen uses this one path, so voice choice,
 * rate and behavior are the same everywhere. Long text is read in short pieces (Android drops or
 * cuts one long utterance), and each piece picks Arabic or English from its own letters so mixed
 * pages sound right. French is left as asked.
 */
export function speak(
  text: string,
  language?: string,
  cb?: SpeakCallbacks,
): void {
  const clean = cleanForSpeech(text || "");
  const pieces = clean.length > 220 ? splitTextForSpeech(clean) : [];
  if (pieces.length <= 1) {
    speakRunId += 1;
    speakPiece(text, language, cb);
    return;
  }
  const runId = ++speakRunId;
  const isArOrEn = language === undefined || ["Arabic", "Egyptian Ammiya", "ar", "ar-SA", "ar-EG", "English", "en", "en-US"].includes(language);
  let started = false;
  const next = (i: number) => {
    if (runId !== speakRunId) return;
    if (i >= pieces.length) { cb?.onEnd?.(); return; }
    const piece = pieces[i];
    const pieceLang = isArOrEn
      ? (/[\u0600-\u06FF]/.test(piece) ? "Arabic" : (/[A-Za-z]/.test(piece) ? "English" : language))
      : language;
    speakPiece(piece, pieceLang, {
      rate: cb?.rate, pitch: cb?.pitch, volume: cb?.volume,
      onStart: () => { if (!started) { started = true; cb?.onStart?.(); } },
      onBoundary: cb?.onBoundary,
      onEnd: () => next(i + 1),
      onError: (err) => { if (runId === speakRunId) { speakRunId += 1; cb?.onError?.(err); } },
    });
  };
  next(0);
}

/** Stop any ongoing speech. */
export function cancelSpeech(): void {
  stopRemoteAudio();
  speakRunId += 1;
  isSimulatedSpeaking = false;
  activeAudioPriority = AudioPriority.BACKGROUND_STATUS;
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    activeUtterances.clear();
  }
}

/** Alias for cancelSpeech */
export const stopSpeaking = cancelSpeech;

/** Pause ongoing speech synthesis if currently active. */
export function pauseSpeech(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause();
    }
  }
}

/** Resume paused speech synthesis. */
export function resumeSpeech(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }
  }
}

/** Check if speech synthesis is currently paused. */
export function isSpeechPaused(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis.paused;
}

/**
 * "Unlocks" speechSynthesis inside a real user gesture (e.g. the button that
 * starts the eye tracker). Call this once per session from an onClick handler
 * before relying on dwell/blink-triggered speak() calls, since some browsers
 * silently refuse the very first speak() that happens outside a user gesture.
 */
export function unlockSpeechSynthesis(): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    // Warms the engine and its voice list on every platform.
    window.speechSynthesis.getVoices();
    // Chrome on Android can leave a zero-length utterance stuck in the queue,
    // which mutes every speak() that follows. The gesture unlock it emulates
    // only matters on iOS/Safari, so don't queue it on Android at all.
    if (isAndroid()) return;
    const unlock = new SpeechSynthesisUtterance("");
    unlock.volume = 0;
    window.speechSynthesis.speak(unlock);
  } catch {
    /* ignore */
  }
}

export function isSpeaking(): boolean {
  if (isSimulatedSpeaking) return true;
  if (remoteAudioEl && !remoteAudioEl.paused) return true;
  return typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis.speaking;
}

/** Resolve once the browser has loaded its voice list (or after timeoutMs). Phones often return an empty list at first call. */
export function whenVoicesReady(timeoutMs = 1500): Promise<void> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return Promise.resolve();
  const synth = window.speechSynthesis;
  if (synth.getVoices().length > 0 || cachedVoices.length > 0) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (done) return; done = true; cachedVoices = synth.getVoices(); resolve(); };
    const prev = synth.onvoiceschanged;
    synth.onvoiceschanged = (e: any) => { cachedVoices = synth.getVoices(); try { (prev as any)?.call(synth, e); } catch { /* ignore */ } finish(); };
    setTimeout(finish, timeoutMs);
  });
}

/** Describe what the device offers for a language, for a visible "test voice" report. */
export function describeVoicesFor(prefix: string): string {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return "no speech support";
  const all = window.speechSynthesis.getVoices();
  const match = all.filter((v) => (v.lang || "").toLowerCase().replace(/_/g, "-").startsWith(prefix));
  return `${all.length} voices, ${match.length} for ${prefix}` + (match[0] ? ` (${match[0].name} ${match[0].lang})` : "");
}
