import { localize, isArabicLocale, L } from '../lib/translations';
import HeaderMenu, { ToolSwitcherSlot } from './HeaderMenu';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { getDescriptionDetail, setDescriptionDetail, type DescriptionDetail } from '../lib/descriptionDetail';
import { UserProfile, AccessibilityPassport, LanguagePreference, PedagogyStyle } from '../types';
import { 
  Settings, Key, ArrowLeft, UserCheck, BookOpen, Volume2, ShieldCheck, 
  Globe, MessageSquare, SlidersHorizontal, User, Play, 
  RotateCcw, LogOut, CheckCircle2, ChevronDown, Check,
  AlertCircle, Loader2, Gauge, Activity, Sun, Moon, Contrast, 
  EyeOff, Monitor, Save, Sparkles, VolumeX, Eye,
  Keyboard, History, Wifi, Layers, Lock, Trash2, Plus, Search,
  Pause, PlayCircle, Compass, FileText, Headphones, Book, RefreshCw, X
} from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import { db, cleanDataForFirestore, logout } from '../lib/firebase';
import { toast } from './Toast';
import { speak, cancelSpeech, setVoicePreferences, getWordTrackingStatus } from '../lib/tts';
import { secureLoadKeySync, secureSaveKey } from '../lib/cryptoShield';
import {
  SupportedInterfaceLanguage,
  SpeechLanguage,
  ReadingVerbosity,
  NumeralPronunciation,
  ReadingModeDefault,
  PreferredCurrency,
  MeasurementSystem,
  VoicePreferences,
  DescriptionPreferences,
  PersonalShortcutItem,
  ReadingHistoryItem,
  AssistantMemoryEntry,
  OfflineCapabilityItem,
  DEFAULT_SHORTCUTS,
  DEFAULT_PERSONALIZE_PREFERENCES,
  PERSONALIZE_STORAGE_KEYS,
  getLayoutDirection,
  preserveUserContentOnLanguageSwitch,
  detectBrowserVoiceSupport,
  explainUnsupportedVoiceSetting,
  formatNumeralSpoken,
  formatCurrencySpoken,
  formatMeasurementSpoken,
  validateShortcutConflict,
  announceShortcutAction,
  getReadingHistoryStorageExplanation,
  parseReadingHistory,
  addReadingHistoryItem,
  removeReadingHistoryItem,
  clearAllReadingHistory,
  getMemoryPrivacyNotice,
  getMemoryErasureDisclaimer,
  loadPersonalizePreferences,
  savePersonalizePreferences,
  type PersonalizePreferencesProfile,
  sanitizeMemoryContent,
  createAssistantMemoryEntry,
  OFFLINE_CAPABILITY_MATRIX,
  getOfflineCapabilities,
  isFeatureAvailableOffline,
} from '../lib/personalizeEngine';
import { setManualAccessibilityPreference } from '../lib/accessibilityStateEngine';
import {
  getDocumentReadingHistory,
  removeDocumentReadingHistoryItem,
  clearDocumentReadingHistory,
  DOCUMENT_READING_HISTORY_KEY,
} from '../lib/audioDocumentIntelligenceEngine';

// Esraa (Dec 2026): 8 tabs consolidated to 4 - العام والنظام (general+shortcuts+offline),
// الصوت والنطق, القراءة وسجلها (descriptions+history), الخصوصية (memory; the standalone
// privacy center stays the single privacy destination). Old ids accepted via initialTab mapping.
export type SettingsTabId = 'general' | 'voice' | 'reading' | 'privacy';

export interface StudentSettingsViewProps {
  profile: UserProfile;
  setProfile?: (profile: UserProfile) => void;
  onNavigateBack?: () => void;
  onNavigate?: (view: any) => void;
  isDarkMode?: boolean;
  toggleTheme?: () => void;
  initialTab?: SettingsTabId;
}

/**
 * The auto-narration switch lives on the vision accessibility state (and in the
 * per-user key the camera overlay falls back to). This reads exactly what the
 * overlay reads, so the settings screen and the camera never disagree.
 */
function readAutoNarration(profile: UserProfile): boolean {
  const stored = profile.studentState?.accessibilityState?.vision?.ttsAutoNarration;
  if (stored !== undefined) return stored;
  try {
    const raw = localStorage.getItem(`rafiqi_a11y_tts_${profile.uid || 'anon'}`);
    if (raw !== null) return raw === '1';
  } catch {}
  return profile.accessibilityMode === 'Visual';
}

function formatSavedTime(date: Date, isAr: boolean): string {
  try {
    const day = date.getDate();
    const monthsAr = [
      'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
      'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
    ];
    const month = isAr ? monthsAr[date.getMonth()] : date.toLocaleDateString('en-US', { month: 'short' });
    const year = date.getFullYear();
    let hours = date.getHours();
    const minutes = date.getMinutes().toString().padStart(2, '0');
    const period = isAr ? (hours >= 12 ? 'م' : 'ص') : (hours >= 12 ? 'PM' : 'AM');
    hours = hours % 12 || 12;

    return isAr 
      ? `${day} ${month} ${year} - ${hours}:${minutes} ${period}`
      : `${month} ${day}, ${year} - ${hours}:${minutes} ${period}`;
  } catch {
    return isAr ? 'تم الحفظ' : L('Saved');
  }
}

export default function StudentSettingsView({
  profile,
  setProfile,
  onNavigateBack,
  onNavigate,
  isDarkMode = true,
  toggleTheme,
  initialTab
}: StudentSettingsViewProps) {
  const isAr = isArabicLocale(profile.language);

  // Every control on this screen writes into one stored preferences object, and
  // every control opens on the value that object holds, so what the screen shows
  // after a reload is what the person actually chose.
  const initialPrefsRef = useRef<PersonalizePreferencesProfile | null>(null);
  if (!initialPrefsRef.current) initialPrefsRef.current = loadPersonalizePreferences();
  const initialPrefs = initialPrefsRef.current;
  const hadStoredPrefs = (() => {
    try {
      return Boolean(window.localStorage.getItem('rafiqi_personalize_preferences'));
    } catch {
      return false;
    }
  })();

  // ── Tab Management ──
  const [activeTab, setActiveTab] = useState<SettingsTabId>(() => {
    const legacy: Record<string, SettingsTabId> = {
      descriptions: 'reading', history: 'reading',
      memory: 'privacy',
      shortcuts: 'general', offline: 'general',
    };
    if (initialTab) return legacy[initialTab as string] ?? initialTab;
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.toLowerCase();
      if (hash.includes('voice')) return 'voice';
      if (hash.includes('desc') || hash.includes('read') || hash.includes('history')) return 'reading';
      if (hash.includes('shortcut') || hash.includes('command') || hash.includes('offline') || hash.includes('network')) return 'general';
      if (hash.includes('memory') || hash.includes('privacy')) return 'privacy';
      if (hash.includes('general') || hash.includes('passport')) return 'general';
    }
    return 'general';
  });

  // ── Live Network Connectivity Status ──
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // ── Browser Voice Support Detection ──
  const [voiceSupport, setVoiceSupport] = useState(() => detectBrowserVoiceSupport());
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const loadVoices = () => {
        const voices = window.speechSynthesis.getVoices();
        setAvailableVoices(voices);
        setVoiceSupport(detectBrowserVoiceSupport());
      };
      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }, []);

  // ── CARD E: AI API Key (Bring Your Own Key) ──
  const [apiKeyInput, setApiKeyInput] = useState<string>(() => {
    try {
      return secureLoadKeySync('gemini') || '';
    } catch {
      return '';
    }
  });
  const [showApiKey, setShowApiKey] = useState<boolean>(false);
  const [savedApiKey, setSavedApiKey] = useState<string>(() => {
    try {
      return secureLoadKeySync('gemini') || '';
    } catch {
      return '';
    }
  });
  const [isSavingKey, setIsSavingKey] = useState<boolean>(false);

  const handleSaveApiKey = async () => {
    setIsSavingKey(true);
    try {
      const trimmed = apiKeyInput.trim();
      await secureSaveKey('gemini', trimmed);
      setSavedApiKey(trimmed);
      if (trimmed) {
        toast.success(
          isAr ? 'تم تشفير وحفظ مفتاح Gemini بنجاح' : L('Gemini API Key encrypted and saved securely'),
          isAr ? 'حفظ المفتاح' : L('API Key Saved')
        );
      } else {
        toast.info(
          isAr ? 'تم مسح مفتاح Gemini' : L('Gemini API Key removed'),
          isAr ? 'إلغاء المفتاح' : L('API Key Removed')
        );
      }
    } catch (err) {
      console.error('Failed to save API key:', err);
      toast.error(
        isAr ? 'تعذر حفظ المفتاح، يرجى المحاولة ثانية' : L('Failed to save API key securely'),
        isAr ? 'خطأ في الحفظ' : L('Save Error')
      );
    } finally {
      setIsSavingKey(false);
    }
  };

  const handleClearApiKey = async () => {
    setIsSavingKey(true);
    try {
      await secureSaveKey('gemini', '');
      setApiKeyInput('');
      setSavedApiKey('');
      toast.info(
        isAr ? 'تمت إزالة المفتاح الخاص' : L('Personal API key removed'),
        isAr ? 'إزالة المفتاح' : L('Key Removed')
      );
    } catch (err) {
      console.error('Failed to clear API key:', err);
    } finally {
      setIsSavingKey(false);
    }
  };

  // ── General Accessibility Settings ──
  const [wordStatus, setWordStatus] = useState(() => getWordTrackingStatus());
  const [fontSizeScale, setFontSizeScale] = useState<'normal' | 'medium' | 'large' | 'extra-large'>(
    () => profile.accessibilityPassport?.fontSizeScale || initialPrefs.fontSizeScale || 'medium'
  );
  // The theme buttons below change the theme only. High contrast is a separate
  // accommodation the person may have switched on in the accessibility passport,
  // so opening this screen must never clear it, and no save may overwrite it
  // with a value they did not choose.
  const [contrastMode, setContrastMode] = useState<'dark' | 'light'>(() => (isDarkMode ? 'dark' : 'light'));
  // Auto screen reading has one real home: the narration switch that the
  // camera overlay actually obeys. This control reads and writes that value, so
  // turning it here changes what the camera says out loud.
  const [screenReader, setScreenReader] = useState<boolean>(() => readAutoNarration(profile));
  const applyScreenReader = (next: boolean) => {
    setScreenReader(next);
    try {
      localStorage.setItem(`rafiqi_a11y_tts_${profile.uid || 'anon'}`, next ? '1' : '0');
    } catch {}
    const state = profile.studentState?.accessibilityState;
    if (state && setProfile && profile.studentState) {
      try {
        setProfile({
          ...profile,
          studentState: {
            ...profile.studentState,
            accessibilityState: setManualAccessibilityPreference(state, 'vision.ttsAutoNarration', next, true),
          },
        });
      } catch (err) {
        console.warn('Could not store the narration preference:', err);
      }
    }
  };
  const [reduceMotion, setReduceMotion] = useState<boolean>(
    () => profile.accessibilityPassport?.reduceMotion ?? true
  );

  // ── Interface & Explanation Language ──
  const [interfaceLanguage, setInterfaceLanguage] = useState<LanguagePreference>(
    () => (isArabicLocale(profile.language) ? 'Arabic' : profile.language === 'French' ? 'French' : 'English')
  );

  // Single source of truth: follow the global header language switcher.
  // Without this sync the page kept (and on save re-wrote) its own stale value,
  // which made the header toggle look broken on this page.
  useEffect(() => {
    const lang: LanguagePreference = isArabicLocale(profile.language) ? 'Arabic' : profile.language === 'French' ? 'French' : 'English';
    setInterfaceLanguage((prev) => (prev === lang ? prev : lang));
  }, [profile.language]);
  const [explanationLanguage, setExplanationLanguage] = useState<string>(
    () => (profile as any).explanationLanguage || profile.language || 'Arabic'
  );
  const [experienceLevel, setExperienceLevel] = useState<'Basic' | 'Intermediate' | 'Advanced'>(
    () => (profile.level === 'Basic' || profile.level === 'Intermediate' || profile.level === 'Advanced') ? profile.level : 'Basic'
  );

  // ── Voice Preferences (Phase 12 Domain 2) ──
  const [speechLanguage, setSpeechLanguage] = useState<SpeechLanguage>(() => initialPrefs.voice.speechLanguage);
  const [voiceSelection, setVoiceSelection] = useState<string>(() => {
    try {
      return localStorage.getItem('rafiqi_settings_voice') || initialPrefs.voice.voiceId || 'default';
    } catch {
      return 'default';
    }
  });
  // The status line reports what the chosen voice actually sent; refresh it when the voice changes.
  useEffect(() => {
    const id = window.setTimeout(() => setWordStatus(getWordTrackingStatus()), 0);
    return () => window.clearTimeout(id);
  }, [voiceSelection]);
  const [audioSpeed, setAudioSpeed] = useState<number>(
    () => profile.accessibilityPassport?.audioSpeed ?? initialPrefs.voice.speed ?? 1.0
  );
  const [audioVolume, setAudioVolume] = useState<number>(() => initialPrefs.voice.volume ?? 1.0);
  const [audioPitch, setAudioPitch] = useState<number>(
    () => profile.accessibilityPassport?.audioPitch ?? initialPrefs.voice.pitch ?? 1.0
  );
  const [readingVerbosity, setReadingVerbosity] = useState<ReadingVerbosity>(() => initialPrefs.voice.verbosity);
  const [pronounceTashkeel, setPronounceTashkeel] = useState<boolean>(() => initialPrefs.voice.pronounceTashkeel);
  const [numeralPronunciation, setNumeralPronunciation] = useState<NumeralPronunciation>(
    () => initialPrefs.voice.numeralPronunciation
  );
  const [isPlayingPreview, setIsPlayingPreview] = useState<boolean>(false);

  // ── Description Preferences (Phase 12 Domain 3) ──
  const [visualDetail, setVisualDetail] = useState<DescriptionDetail>(() =>
    hadStoredPrefs ? initialPrefs.descriptions.visualDetail : getDescriptionDetail()
  );
  useEffect(() => { setDescriptionDetail(visualDetail); }, [visualDetail]);
  const [defaultReadingMode, setDefaultReadingMode] = useState<ReadingModeDefault>(
    () => initialPrefs.descriptions.readingMode
  );
  const [preferredCurrency, setPreferredCurrency] = useState<PreferredCurrency>(
    () => initialPrefs.descriptions.currency
  );
  const [measurementUnits, setMeasurementUnits] = useState<MeasurementSystem>(
    () => initialPrefs.descriptions.measurementUnits
  );

  // ── Shortcuts & Personal Commands (Phase 12 Domain 4) ──
  const [personalVoiceCommandPhrase, setPersonalVoiceCommandPhrase] = useState<string>(
    () => initialPrefs.personalVoiceCommandPhrase
  );
  const [shortcutsList, setShortcutsList] = useState<PersonalShortcutItem[]>(() => {
    try {
      const saved = localStorage.getItem('rafiqi_personal_shortcuts');
      if (saved) return JSON.parse(saved);
    } catch {}
    return DEFAULT_SHORTCUTS;
  });
  const [shortcutWarning, setShortcutWarning] = useState<string | null>(null);

  // ── Reading History Manager (Phase 12 Domain 6) ──
  const [readingHistoryEnabled, setReadingHistoryEnabled] = useState<boolean>(() => {
    try {
      const val = localStorage.getItem(PERSONALIZE_STORAGE_KEYS.READING_HISTORY_ENABLED);
      return val !== 'false';
    } catch {
      return true;
    }
  });
  const [readingHistory, setReadingHistory] = useState<ReadingHistoryItem[]>(() => {
    let stored: ReadingHistoryItem[] = [];
    try {
      const raw = localStorage.getItem(PERSONALIZE_STORAGE_KEYS.READING_HISTORY);
      if (raw) stored = parseReadingHistory(raw);
    } catch {}

    // The list starts empty. The only entries are real resume points recorded by
    // the reader itself (saveDocumentReadingProgress), so nothing is invented.
    const fromReader: ReadingHistoryItem[] = getDocumentReadingHistory().map((doc) => {
      const percent = Number.isFinite(doc.progressPercentage)
        ? Math.max(0, Math.min(100, Math.round(doc.progressPercentage)))
        : 0;
      return {
        id: doc.id,
        title: doc.title,
        type: doc.fileType === 'epub' ? 'epub_book' : 'pdf_document',
        lastPosition: doc.lastPageNumber || 1,
        totalLength: Math.max(doc.lastPageNumber || 1, 1),
        progressPercent: percent,
        timestamp: doc.lastOpenedTimestamp || Date.now(),
        storageProvenance: 'local_browser_only' as const,
      };
    });

    const merged: ReadingHistoryItem[] = [];
    const seenTitles = new Set<string>();
    for (const item of [...stored, ...fromReader].sort((a, b) => b.timestamp - a.timestamp)) {
      const key = item.title.trim().toLowerCase();
      if (seenTitles.has(key)) continue;
      seenTitles.add(key);
      merged.push(item);
    }
    return merged;
  });
  const [showClearHistoryConfirm, setShowClearHistoryConfirm] = useState<boolean>(false);
  const [historyUndo, setHistoryUndo] = useState<{ reading: string | null; documents: string | null; items: any[] } | null>(null);

  useEffect(() => {
    if (!historyUndo) return;
    const timer = window.setTimeout(() => setHistoryUndo(null), 15000);
    return () => window.clearTimeout(timer);
  }, [historyUndo]);

  // ── Assistant Memory & Privacy (Phase 12 Domain 7) ──
  const [memoryOptIn, setMemoryOptIn] = useState<boolean>(() => {
    try {
      const val = localStorage.getItem(PERSONALIZE_STORAGE_KEYS.MEMORY_OPT_IN);
      return val === 'true';
    } catch {
      return false;
    }
  });
  const [isMemoryPaused, setIsMemoryPaused] = useState<boolean>(() => {
    try {
      const val = localStorage.getItem(PERSONALIZE_STORAGE_KEYS.MEMORY_PAUSED);
      return val === 'true';
    } catch {
      return false;
    }
  });
  const [memoryEntries, setMemoryEntries] = useState<AssistantMemoryEntry[]>(() => {
    try {
      const raw = localStorage.getItem(PERSONALIZE_STORAGE_KEYS.ASSISTANT_MEMORY);
      if (raw) return JSON.parse(raw);
    } catch {}
    // Starts empty: only what the user adds is ever stored.
    return [];
  });
  const [newMemoryInput, setNewMemoryInput] = useState<string>('');
  const [newMemoryCategory, setNewMemoryCategory] = useState<'topic_interest' | 'room_landmark' | 'voice_preference' | 'companion_contact' | 'custom'>('topic_interest');
  const [memoryValidationError, setMemoryValidationError] = useState<string | null>(null);
  const [showClearMemoryConfirm, setShowClearMemoryConfirm] = useState<boolean>(false);

  // ── General Preferences & Persistence ──
  const [autoSave, setAutoSave] = useState<boolean>(() => {
    try {
      const val = localStorage.getItem('rafiqi_auto_save_settings');
      return val !== 'false';
    } catch {
      return true;
    }
  });
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  // Announced through a live region that stays mounted, so a screen reader hears
  // every save and every failure instead of silently watching colours change.
  const [saveAnnouncement, setSaveAnnouncement] = useState<string>('');
  const saveErrorRef = useRef<HTMLDivElement | null>(null);
  const [lastSavedStr, setLastSavedStr] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('rafiqi_settings_last_saved');
      if (saved) return saved;
    } catch {}
    return formatSavedTime(new Date(), isAr);
  });
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const profileRef = useRef(profile);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  // Sync contrast mode when isDarkMode prop changes
  useEffect(() => {
    setContrastMode(isDarkMode ? 'dark' : 'light');
  }, [isDarkMode]);

  // Synchronize CSS custom properties
  useEffect(() => {
    const root = document.documentElement;
    const fontScaleMap = {
      normal: '100%',
      medium: '115%',
      large: '130%',
      'extra-large': '145%'
    };
    root.style.fontSize = fontScaleMap[fontSizeScale] || '115%';

    if (reduceMotion) {
      root.classList.add('reduce-motion');
    } else {
      root.classList.remove('reduce-motion');
    }
  }, [fontSizeScale, reduceMotion]);

  // Debounced auto-save handler
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const executeSave = useCallback(() => {
    if (!autoSave) return;
    setSaveStatus('saving');
    setSaveAnnouncement(isAr ? 'جارٍ حفظ التغييرات...' : L('Saving changes...'));

    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(async () => {
      try {
        const currentProfile = profileRef.current;
        
        const existingPassport = currentProfile.accessibilityPassport || {
          primaryMode: profile.accessibilityMode || 'None',
          primaryCategory: profile.accessibilityMode || 'Multiple',
          highContrast: false,
          dyslexiaFont: false,
          fontSizeScale: 'medium',
          reduceMotion: false,
          hapticFeedback: true,
          autoSpeak: true,
          audioSpeed: 1,
          allowCameraTriggers: true,
        };

        const updatedPassport: AccessibilityPassport = {
          ...existingPassport,
          fontSizeScale,
          // Carried through untouched: high contrast is not on this screen, and a
          // save must never write a value the person did not choose.
          highContrast: existingPassport.highContrast === true,
          autoSpeak: screenReader,
          reduceMotion,
          audioSpeed,
          audioPitch,
        };

        // One stored object holds every choice this screen offers, so nothing is
        // shown as saved unless it is actually written.
        const savedPreferences = savePersonalizePreferences({
          interfaceLanguage: interfaceLanguage === 'Arabic' ? 'Arabic' : 'English',
          voice: {
            speechLanguage,
            voiceId: voiceSelection,
            speed: audioSpeed,
            volume: audioVolume,
            pitch: audioPitch,
            verbosity: readingVerbosity,
            pronounceTashkeel,
            numeralPronunciation,
          },
          descriptions: {
            visualDetail,
            preferredLanguage: isArabicLocale(profile.language) ? 'Arabic' : 'English',
            readingMode: defaultReadingMode,
            currency: preferredCurrency,
            numeralPronunciation,
            measurementUnits,
          },
          shortcuts: shortcutsList,
          personalVoiceCommandPhrase,
          memoryOptIn,
          isMemoryPaused,
          readingHistoryEnabled,
          highContrast: updatedPassport.highContrast,
          reduceMotion,
          fontSizeScale,
        });

        const updatedProfile: UserProfile = {
          ...currentProfile,
          language: interfaceLanguage,
          level: experienceLevel,
          accessibilityPassport: updatedPassport,
          personalizePreferences: savedPreferences,
          ...(explanationLanguage ? { explanationLanguage } : {}),
        };

        if (setProfile) setProfile(updatedProfile);

        if (currentProfile.uid) {
          await setDoc(doc(db, `users/${currentProfile.uid}`), cleanDataForFirestore(updatedProfile), { merge: true });
        }

        const now = new Date();
        const formatted = formatSavedTime(now, isAr);
        setLastSavedStr(formatted);
        try {
          localStorage.setItem('rafiqi_settings_last_saved', formatted);
          localStorage.setItem('rafiqi_settings_voice', voiceSelection);
          localStorage.setItem('rafiqi_font_scale', fontSizeScale);
          localStorage.setItem('rafiqi_high_contrast', String(updatedPassport.highContrast === true));
          localStorage.setItem('rafiqi_reduce_motion', String(reduceMotion));
          localStorage.setItem('rafiqi_auto_save_settings', String(autoSave));
          localStorage.setItem('rafiqi_personal_shortcuts', JSON.stringify(shortcutsList));
          localStorage.setItem(PERSONALIZE_STORAGE_KEYS.READING_HISTORY, JSON.stringify(readingHistory));
          localStorage.setItem(PERSONALIZE_STORAGE_KEYS.ASSISTANT_MEMORY, JSON.stringify(memoryEntries));
          localStorage.setItem(PERSONALIZE_STORAGE_KEYS.MEMORY_OPT_IN, String(memoryOptIn));
          localStorage.setItem(PERSONALIZE_STORAGE_KEYS.MEMORY_PAUSED, String(isMemoryPaused));
          localStorage.setItem(PERSONALIZE_STORAGE_KEYS.READING_HISTORY_ENABLED, String(readingHistoryEnabled));
        } catch {}

        setSaveStatus('saved');
        setSaveAnnouncement(
          isAr ? `تم حفظ الإعدادات. آخر حفظ: ${formatted}` : L(`Settings saved. Last saved: ${formatted}`)
        );
      } catch (err) {
        console.error('Failed to save settings:', err);
        setSaveStatus('error');
        const message = isAr
          ? 'تعذّر حفظ الإعدادات. تغييراتك لسه مش محفوظة.'
          : L('Could not save settings. Your changes are not stored yet.');
        setSaveAnnouncement(message);
        // Move focus to the failure so a screen reader lands on it instead of
        // leaving the person guessing why nothing changed.
        window.setTimeout(() => saveErrorRef.current?.focus(), 0);
      }
    }, 500);
  }, [
    autoSave, fontSizeScale, contrastMode, screenReader, reduceMotion,
    audioSpeed, audioVolume, audioPitch, interfaceLanguage, experienceLevel, explanationLanguage,
    isAr, setProfile, voiceSelection, speechLanguage, readingVerbosity, pronounceTashkeel,
    numeralPronunciation, visualDetail, defaultReadingMode, preferredCurrency, measurementUnits,
    personalVoiceCommandPhrase, shortcutsList, readingHistory, memoryEntries, memoryOptIn,
    isMemoryPaused, readingHistoryEnabled
  ]);

  // Trigger executeSave when core parameters change
  useEffect(() => {
    executeSave();
  }, [
    fontSizeScale, contrastMode, screenReader, reduceMotion, interfaceLanguage,
    explanationLanguage, experienceLevel, audioSpeed, voiceSelection,
    speechLanguage, audioVolume, audioPitch, readingVerbosity, pronounceTashkeel,
    numeralPronunciation, visualDetail, defaultReadingMode, preferredCurrency,
    measurementUnits, personalVoiceCommandPhrase, memoryOptIn, isMemoryPaused,
    readingHistoryEnabled, executeSave
  ]);

  // ── Voice Preview Function ──
  const handleVoicePreview = () => {
    if (isPlayingPreview) {
      cancelSpeech();
      setIsPlayingPreview(false);
      return;
    }
    setIsPlayingPreview(true);
    const phrase = isAr
      ? 'مرحباً بك في رفيقي. إعدادات الصوت والقراءة الشخصية تعمل بنجاح وبوضوح.'
      : L('Welcome to Rafiqi. Your personal voice and reading settings are active and calibrated.');

    speak(phrase, interfaceLanguage === 'English' ? 'English' : interfaceLanguage === 'French' ? 'French' : 'Arabic', {
      rate: audioSpeed,
      onEnd: () => setIsPlayingPreview(false),
      onError: () => setIsPlayingPreview(false)
    });
  };

  // ── Memory Entry Handlers ──
  const handleAddMemoryEntry = () => {
    if (!newMemoryInput.trim()) return;
    const sanitized = sanitizeMemoryContent(newMemoryInput);
    if (!sanitized.isValid) {
      setMemoryValidationError(
        isAr 
          ? `حماية الخصوصية: ${sanitized.blockedReasonAr}` 
          : `Privacy Guard: ${sanitized.blockedReasonEn}`
      );
      toast.error(
        isAr ? 'تم منع حفظ بيانات حساسة لحمايتك' : L('Sensitive data blocked for your security')
      );
      return;
    }
    setMemoryValidationError(null);

    const newEntry = createAssistantMemoryEntry(
      newMemoryCategory,
      sanitized.sanitizedText,
      'user_added'
    );
    const updated = [newEntry, ...memoryEntries];
    setMemoryEntries(updated);
    setNewMemoryInput('');
    try {
      localStorage.setItem(PERSONALIZE_STORAGE_KEYS.ASSISTANT_MEMORY, JSON.stringify(updated));
    } catch {}
    toast.success(
      isAr ? 'تمت إضافة الذاكرة بأمان' : L('Memory entry saved safely')
    );
  };

  const handleDeleteMemoryEntry = (id: string) => {
    const updated = memoryEntries.filter(m => m.id !== id);
    setMemoryEntries(updated);
    try {
      localStorage.setItem(PERSONALIZE_STORAGE_KEYS.ASSISTANT_MEMORY, JSON.stringify(updated));
    } catch {}
    toast.info(isAr ? 'تم حذف الإدخال' : L('Memory entry deleted'));
  };

  const handleClearAllMemory = () => {
    setMemoryEntries([]);
    try {
      localStorage.removeItem(PERSONALIZE_STORAGE_KEYS.ASSISTANT_MEMORY);
    } catch {}
    setShowClearMemoryConfirm(false);
    toast.info(isAr ? 'تم مسح كامل الذاكرة بنجاح' : L('All assistant memory erased'));
  };

  // ── Reading History Handlers ──
  const handleDeleteHistoryItem = (id: string) => {
    const updated = removeReadingHistoryItem(readingHistory, id);
    setReadingHistory(updated);
    try {
      localStorage.setItem(PERSONALIZE_STORAGE_KEYS.READING_HISTORY, JSON.stringify(updated));
    } catch {}
    removeDocumentReadingHistoryItem(id);
    toast.info(isAr ? 'تم حذف السجل' : L('Reading item removed'));
  };

  const handleClearAllHistory = () => {
    // Keep the raw stored value so the clear can be undone for a short while.
    let readingRaw: string | null = null;
    let documentsRaw: string | null = null;
    try { readingRaw = localStorage.getItem(PERSONALIZE_STORAGE_KEYS.READING_HISTORY); } catch { /* ignore */ }
    try { documentsRaw = localStorage.getItem(DOCUMENT_READING_HISTORY_KEY); } catch { /* ignore */ }
    setHistoryUndo({ reading: readingRaw, documents: documentsRaw, items: readingHistory });
    clearAllReadingHistory();
    clearDocumentReadingHistory();
    setReadingHistory([]);
    setShowClearHistoryConfirm(false);
    toast.info(isAr ? 'تم مسح سجل القراءة كاملاً. تقدر ترجعه خلال 15 ثانية.' : L('Reading history cleared. You can undo this for 15 seconds.'));
  };

  const undoClearAllHistory = () => {
    if (!historyUndo) return;
    try {
      if (historyUndo.reading !== null) localStorage.setItem(PERSONALIZE_STORAGE_KEYS.READING_HISTORY, historyUndo.reading);
    } catch { /* ignore */ }
    try {
      if (historyUndo.documents !== null) localStorage.setItem(DOCUMENT_READING_HISTORY_KEY, historyUndo.documents);
    } catch { /* ignore */ }
    setReadingHistory(historyUndo.items);
    setHistoryUndo(null);
    toast.success(isAr ? 'تمت استعادة سجل القراءة' : L('Reading history restored'));
  };

  // ── Shortcuts Handlers ──
  const handleRestoreDefaultShortcuts = () => {
    setShortcutsList(DEFAULT_SHORTCUTS);
    setPersonalVoiceCommandPhrase('رفيقي استمع');
    try {
      localStorage.setItem('rafiqi_personal_shortcuts', JSON.stringify(DEFAULT_SHORTCUTS));
    } catch {}
    toast.success(isAr ? 'تمت استعادة الاختصارات الافتراضية' : L('Default shortcuts restored'));
  };

  // ── Reset All Defaults Handler ──
  const handleResetDefaults = async () => {
    setShowResetConfirm(false);
    setSaveStatus('saving');

    const defaultScale = 'medium';
    const defaultContrast = 'dark';
    const defaultScreenReader = true;
    const defaultReduceMotion = true;
    const defaultLang: LanguagePreference = 'Arabic';
    const defaultPedagogy: PedagogyStyle = 'scaffolded';
    const defaultSpeed = 1.0;
    const defaultVoice = 'default';

    setFontSizeScale(defaultScale);
    setContrastMode(defaultContrast);
    setScreenReader(defaultScreenReader);
    setReduceMotion(defaultReduceMotion);
    setInterfaceLanguage(defaultLang);
    setExplanationLanguage('Arabic');
    setExperienceLevel('Basic');
    setAudioSpeed(defaultSpeed);
    setAudioVolume(1.0);
    setAudioPitch(1.0);
    setSpeechLanguage('ar-SA');
    setVoiceSelection(defaultVoice);
    setVisualDetail('standard');
    setDefaultReadingMode('plain_text');
    setPreferredCurrency('EGP');
    setMeasurementUnits('metric');
    setShortcutsList(DEFAULT_SHORTCUTS);
    setPersonalVoiceCommandPhrase('رفيقي استمع');
    setMemoryOptIn(false);
    setIsMemoryPaused(false);
    setReadingHistoryEnabled(true);

    try {
      const resetPassport: AccessibilityPassport = {
        primaryMode: profile.accessibilityMode || 'None',
        primaryCategory: profile.accessibilityMode || 'Multiple',
        highContrast: false,
        dyslexiaFont: false,
        fontSizeScale: defaultScale,
        reduceMotion: false,
        hapticFeedback: true,
        autoSpeak: defaultScreenReader,
        audioSpeed: defaultSpeed,
        allowCameraTriggers: true,
      };

      const resetProfile: UserProfile = {
        ...profile,
        language: defaultLang,
        level: 'Basic',
        preferredPedagogyStyle: defaultPedagogy,
        accessibilityPassport: resetPassport,
      };

      if (setProfile) setProfile(resetProfile);

      const activeUid = profile.uid;
      if (activeUid) {
        await setDoc(doc(db, `users/${activeUid}`), cleanDataForFirestore(resetProfile), { merge: true });
      }

      // The reset is an explicit choice, so it also writes the stored defaults
      // and clears high contrast on the page instead of leaving a stale class.
      savePersonalizePreferences({
        interfaceLanguage: 'Arabic',
        voice: {
          speechLanguage: 'ar-SA',
          voiceId: defaultVoice,
          speed: defaultSpeed,
          volume: 1.0,
          pitch: 1.0,
          verbosity: 'normal',
          pronounceTashkeel: false,
          numeralPronunciation: 'arabic_words',
        },
        descriptions: {
          visualDetail: 'standard',
          preferredLanguage: 'Arabic',
          readingMode: 'plain_text',
          currency: 'EGP',
          numeralPronunciation: 'arabic_words',
          measurementUnits: 'metric',
        },
        shortcuts: DEFAULT_SHORTCUTS,
        personalVoiceCommandPhrase: 'رفيقي استمع',
        memoryOptIn: false,
        isMemoryPaused: false,
        readingHistoryEnabled: true,
        highContrast: false,
        reduceMotion: false,
        fontSizeScale: defaultScale,
      });
      setPronounceTashkeel(false);
      setNumeralPronunciation('arabic_words');
      document.documentElement.classList.remove('high-contrast');

      const now = new Date();
      const formatted = formatSavedTime(now, isAr);
      setLastSavedStr(formatted);
      try {
        localStorage.setItem('rafiqi_settings_last_saved', formatted);
        localStorage.setItem('rafiqi_settings_voice', defaultVoice);
        localStorage.setItem('rafiqi_font_scale', defaultScale);
        localStorage.setItem('rafiqi_high_contrast', 'false');
        localStorage.setItem('rafiqi_reduce_motion', 'false');
        localStorage.setItem('rafiqi_auto_save_settings', 'true');
        localStorage.setItem('rafiqi_personal_shortcuts', JSON.stringify(DEFAULT_SHORTCUTS));
        localStorage.removeItem(PERSONALIZE_STORAGE_KEYS.ASSISTANT_MEMORY);
        localStorage.setItem(PERSONALIZE_STORAGE_KEYS.MEMORY_OPT_IN, 'false');
      } catch {}

      setSaveStatus('saved');
      toast.success(localize(profile.language, 'Preferences restored to defaults', 'تمت استعادة الإعدادات الافتراضية بنجاح'));
    } catch (err) {
      console.error('Failed to restore defaults:', err);
      setSaveStatus('error');
      toast.error(localize(profile.language, 'Failed to restore default settings', 'فشل استعادة الإعدادات الافتراضية'));
    }
  };

  const tabsConfig: { id: SettingsTabId; labelAr: string; labelEn: string; icon: any }[] = [
    { id: 'general', labelAr: 'العام والنظام', labelEn: 'General & System', icon: SlidersHorizontal },
    { id: 'voice', labelAr: 'الصوت والنطق', labelEn: 'Voice & Speech', icon: Volume2 },
    { id: 'reading', labelAr: 'القراءة وسجلها', labelEn: 'Reading & History', icon: BookOpen },
    { id: 'privacy', labelAr: 'الخصوصية', labelEn: 'Privacy', icon: ShieldCheck },
  ];

  // These controls must reach the whole app, not just the preview button.
  useEffect(() => {
    setVoicePreferences({
      rate: audioSpeed,
      pitch: audioPitch,
      voiceName: voiceSelection,
      lang: speechLanguage,
      tashkeel: pronounceTashkeel,
      numeralPronunciation,
    });
  }, [audioSpeed, audioPitch, voiceSelection, speechLanguage, pronounceTashkeel, numeralPronunciation]);

  return (
    <div 
      dir={isAr ? 'rtl' : 'ltr'}
      className="rf-field-page flex-1 w-full min-h-full text-white p-4 sm:p-6 lg:p-8 font-sans transition-colors duration-300 custom-scrollbar relative"
    >
      <div className="max-w-7xl mx-auto space-y-6 pb-20">

        {/* ── PAGE HEADER (Exact Match with Reference & Canonical Requirements) ── */}
        <div className="space-y-3 text-start">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              {onNavigateBack && (
                <button
                  type="button"
                  onClick={onNavigateBack}
                  aria-label={localize(profile.language, 'Back to Dashboard Hub', 'الرجوع للوحة الميزات الرئيسية')}
                  title={localize(profile.language, 'Back to Dashboard Hub', 'الرجوع للوحة الميزات الرئيسية')}
                  className="shrink-0 whitespace-nowrap min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#1A232E] hover:bg-white hover:dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] hover:border-[#1769AA]/50 text-slate-700 dark:text-[#C4D3E5] hover:text-white transition-all shadow-sm active:scale-95 flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
                >
                  <ArrowLeft className="w-4 h-4 rtl:rotate-180 text-[#1769AA] dark:text-[#4B9FE1]" />
                  <span className="text-xs font-bold hidden sm:inline">{localize(profile.language, 'Back', 'رجوع')}</span>
                </button>
              )}
              <div className="flex items-center gap-2.5 min-w-0">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-[#F4F7FB] tracking-tight truncate">
                  <span>{localize(profile.language, 'Personalize', 'التخصيص')}</span>
                  <span className="hidden">{localize(profile.language, 'Personalize & Accommodation Passport', 'التخصيص وجواز التيسير')}</span>
                </h1>
              </div>
            </div>

            {/* Switcher, online dot and "..." menu (Reset All Defaults) */}
            <div className="flex items-center gap-2 shrink-0">
              <span
                role="status"
                title={isOnline ? (isAr ? 'متصل بالإنترنت' : L('Online')) : (isAr ? 'وضع عدم الاتصال' : L('Offline Mode'))}
                className={`inline-flex items-center gap-1.5 text-xs font-bold ${isOnline ? 'text-emerald-500' : 'text-sky-500'}`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-sky-500'}`} aria-hidden="true" />
                <span className="sr-only">{isOnline ? (isAr ? 'متصل بالإنترنت' : L('Online')) : (isAr ? 'وضع عدم الاتصال' : L('Offline Mode'))}</span>
              </span>
              <ToolSwitcherSlot />
              <HeaderMenu
                ariaLabel={localize(profile.language, 'More actions', 'المزيد')}
                isDarkMode={isDarkMode}
                items={[
                  {
                    key: 'reset',
                    label: localize(profile.language, 'Reset All Defaults', 'استعادة الافتراضي'),
                    icon: <RotateCcw className="w-4 h-4" />,
                    danger: true,
                    onSelect: () => setShowResetConfirm(true),
                  },
                ]}
              />
            </div>
          </div>

          <p className="hidden text-xs sm:text-sm text-slate-600 dark:text-[#A9C4DD] font-medium leading-relaxed">
            {localize(
              profile.language,
              'Personalize Rafiqi to match your vision, hearing, speech speed, language preferences, shortcuts, and privacy.',
              'خصص رفيقي بالكامل ليلائم بصرك، سمعك، سرعة النطق، تفضيلات اللغة، اختصارات لوحة المفاتيح والخصوصية.'
            )}
          </p>

          {/* ── 7-TAB NAVIGATION BAR ── */}
          <div 
            role="tablist"
            aria-label={localize(profile.language, 'Personalization Sections', 'أقسام التخصيص والإعدادات')}
            className="grid grid-cols-2 gap-2 pb-4 pt-2 border-b border-slate-200 dark:border-[#33404E]"
          >
            {tabsConfig.map((t, tabIndex) => {
              const TabIcon = t.icon;
              const isSelected = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  role="tab"
                  id={`tab-${t.id}`}
                  aria-selected={isSelected}
                  aria-controls={`panel-${t.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  type="button"
                  onClick={() => {
                    setActiveTab(t.id);
                    if (typeof window !== 'undefined') {
                      window.location.hash = t.id === 'general' ? '#settings' : `#settings/${t.id}`;
                    }
                  }}
                  onKeyDown={(e) => {
                    // ARIA tabs pattern: arrows move between tabs, Home/End jump to
                    // the ends. Without this the unselected tabs (tabIndex -1)
                    // cannot be reached from the keyboard at all.
                    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
                    if (!keys.includes(e.key)) return;
                    e.preventDefault();
                    const rtl = isAr;
                    const idx = tabsConfig.findIndex((x) => x.id === t.id);
                    let next = idx;
                    if (e.key === 'Home') next = 0;
                    else if (e.key === 'End') next = tabsConfig.length - 1;
                    else if (e.key === 'ArrowRight') next = rtl ? idx - 1 : idx + 1;
                    else if (e.key === 'ArrowLeft') next = rtl ? idx + 1 : idx - 1;
                    if (next < 0) next = tabsConfig.length - 1;
                    if (next >= tabsConfig.length) next = 0;
                    const target = tabsConfig[next];
                    setActiveTab(target.id);
                    if (typeof window !== 'undefined') {
                      window.location.hash = target.id === 'general' ? '#settings' : `#settings/${target.id}`;
                    }
                    const el = document.getElementById(`tab-${target.id}`);
                    el?.focus();
                  }}
                  className={`${tabsConfig.length % 2 === 1 && tabIndex === tabsConfig.length - 1 ? 'col-span-2' : ''} min-w-0 min-h-[48px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-start gap-2 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] ${
                    isSelected 
                      ? 'bg-[#1769AA] text-white shadow-md' 
                      : 'bg-white dark:bg-[#1A232E] text-slate-800 dark:text-[#A9C4DD] hover:text-slate-900 hover:dark:text-[#F4F7FB] hover:bg-slate-50 hover:dark:bg-[#1A232E] border border-slate-300 shadow-sm dark:border-[#33404E]'
                  }`}
                >
                  <TabIcon className={`w-4 h-4 ${isSelected ? 'text-white' : 'text-[#1769AA] dark:text-[#4B9FE1]'}`} />
                  <span className="min-w-0 leading-snug">{isAr ? t.labelAr : L(t.labelEn)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ═════════════════════════════════════════════════════════════════
            TAB 1: GENERAL & ACCOMMODATION PASSPORT (العام وجواز التيسير)
           ═════════════════════════════════════════════════════════════════ */}
        {activeTab === 'general' && (
          <div 
            id="panel-general" 
            role="tabpanel" 
            aria-labelledby="tab-general"
            className="space-y-6"
          >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

              {/* CARD A: ACCESSIBILITY SETTINGS (إعدادات الوصول) */}
              <div className="bg-white dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-2xl p-5 sm:p-6 space-y-6 shadow-sm text-start flex flex-col justify-between">
                <div>
                  <div className="border-b border-slate-200 dark:border-[#33404E] pb-4 mb-6">
                    <div className="flex items-center gap-2.5 text-[#1769AA] dark:text-[#4B9FE1]">
                      <UserCheck className="w-5 h-5 text-[#1769AA] dark:text-[#4B9FE1]" />
                      <h2 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FB]">
                        {localize(profile.language, 'Accessibility Settings', 'إعدادات الوصول')}
                      </h2>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-[#A9C4DD] mt-1 font-medium">
                      {localize(
                        profile.language,
                        'Improve usability and simplify access to content.',
                        'لتحسين تجربة الاستخدام وتسهيل الوصول للمحتوى.'
                      )}
                    </p>
                  </div>

                  <div className="space-y-6">
                    {/* Font Scaling */}
                    <div className="space-y-3 rounded-2xl border border-slate-300 dark:border-[#33404E] p-4">
                      <label className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB] block">
                        {localize(profile.language, 'Font Size Scale', 'حجم الخط في الواجهة')}
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {(['normal', 'medium', 'large', 'extra-large'] as const).map((scale) => (
                          <button
                            key={scale}
                            type="button"
                            aria-pressed={fontSizeScale === scale}
                            onClick={() => setFontSizeScale(scale)}
                            className={`min-h-[48px] py-2 px-3 rounded-xl border text-xs font-bold transition-all ${
                              fontSizeScale === scale
                                ? 'bg-[#1769AA] border-[#1769AA] text-white shadow-sm ring-2 ring-[#4B9FE1]/50'
                                : 'bg-white dark:bg-[#1A232E] border-slate-300 dark:border-[#33404E] text-slate-800 dark:text-[#A9C4DD] shadow-sm hover:border-[#1769AA]'
                            }`}
                          >
                            {scale === 'normal' && (isAr ? 'عادي (100%)' : L('Normal'))}
                            {scale === 'medium' && (isAr ? 'متوسط (115%)' : L('Medium'))}
                            {scale === 'large' && (isAr ? 'كبير (130%)' : L('Large'))}
                            {scale === 'extra-large' && (isAr ? 'أكبر (145%)' : L('Extra Large'))}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Word highlighting follows what the voice reports; shown honestly per voice */}
                    <div className="space-y-2 rounded-2xl border border-slate-300 dark:border-[#33404E] p-4">
                      <p className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB]">
                        {isAr ? 'تمييز الكلمة أثناء القراءة بصوت عالٍ' : L('Word highlight while reading aloud')}
                      </p>
                      <p className="text-xs text-slate-700 dark:text-[#A9C4DD]" role="status" aria-live="polite" data-word-tracking-status>
                        {!wordStatus
                          ? (isAr ? 'لا توجد بيانات بعد. شغّل القراءة بصوت عالٍ من أي شاشة ليظهر هنا ما يدعمه هذا الصوت.' : L('No data yet. Read anything aloud once and what this voice supports shows here.'))
                          : wordStatus.seen
                            ? (isAr ? `يعمل مع هذا الصوت (${wordStatus.voice}).` : L(`Works with this voice (${wordStatus.voice}).`))
                            : (isAr ? `لم يرسل هذا الصوت مواضع الكلمات بعد (${wordStatus.voice}). الصوت يعمل كالمعتاد بدون تمييز.` : L(`This voice has not sent word positions (${wordStatus.voice}). Reading aloud works as normal without highlight.`))}
                      </p>
                    </div>

                    {/* High Contrast Mode */}
                    <div className="space-y-3 rounded-2xl border border-slate-300 dark:border-[#33404E] p-4">
                      <label className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB] block">
                        {localize(profile.language, 'Display Theme & Contrast', 'السمة وتباين الألوان')}
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {(['dark', 'light'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            aria-pressed={contrastMode === mode}
                            onClick={() => {
                              setContrastMode(mode);
                              if (toggleTheme && ((mode === 'dark' && !isDarkMode) || (mode === 'light' && isDarkMode))) {
                                toggleTheme();
                              }
                            }}
                            className={`min-h-[48px] py-2 px-3 rounded-xl border text-xs font-bold transition-all ${
                              contrastMode === mode
                                ? 'bg-[#1769AA] border-[#1769AA] text-white shadow-sm ring-2 ring-[#4B9FE1]/50'
                                : 'bg-white dark:bg-[#1A232E] border-slate-300 dark:border-[#33404E] text-slate-800 dark:text-[#A9C4DD] shadow-sm hover:border-[#1769AA]'
                            }`}
                          >
                            {mode === 'dark' && (isAr ? 'داكن أزرق' : L('Dark Blue'))}
                            {mode === 'light' && (isAr ? 'فاتح' : L('Light'))}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Reduce Motion & Screen Reader Auto-Speak */}
                    <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-300 dark:border-[#33404E] p-4">
                      <label className="flex items-center gap-3 min-h-[48px] p-3 rounded-xl bg-white dark:bg-[#1A232E] border border-slate-300 dark:border-[#33404E] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={reduceMotion}
                          aria-label={localize(profile.language, 'Reduce Motion', 'تقليل الحركة والوميض')}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setReduceMotion(next);
                            // Apply the class at the moment of the change and keep the stored
                            // fallback in step. The effect below also runs, but App's
                            // profile-driven effect can re-add the class from a passport
                            // snapshot that has not caught up yet, which left reduce-motion
                            // on <html> until the next load (found in the Dec 15 pass).
                            document.documentElement.classList.toggle('reduce-motion', next);
                            try {
                              localStorage.setItem('rafiqi_reduce_motion', String(next));
                            } catch {
                              /* storage can be unavailable; the class is already applied */
                            }
                          }}
                          className="w-4 h-4 rounded text-[#1769AA] focus:ring-[#1769AA]"
                        />
                        <span className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB]">
                          {localize(profile.language, 'Reduce Motion', 'تقليل الحركة والوميض')}
                        </span>
                      </label>

                      <label className="flex items-center gap-3 min-h-[48px] p-3 rounded-xl bg-white dark:bg-[#1A232E] border border-slate-300 dark:border-[#33404E] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={screenReader}
                          aria-label={localize(profile.language, 'Auto Screen Reader', 'قراءة الشاشة التلقائية')}
                          onChange={(e) => applyScreenReader(e.target.checked)}
                          className="w-4 h-4 rounded text-[#1769AA] focus:ring-[#1769AA]"
                        />
                        <span className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB]">
                          {localize(profile.language, 'Auto Screen Reader', 'قراءة الشاشة التلقائية')}
                        </span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              {/* CARD B: INTERFACE & LANGUAGE PREFERENCES */}
              <div className="bg-white dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-2xl p-5 sm:p-6 space-y-6 shadow-sm text-start flex flex-col justify-between">
                <div>
                  <div className="border-b border-slate-200 dark:border-[#33404E] pb-4 mb-6">
                    <div className="flex items-center gap-2.5 text-[#1769AA] dark:text-[#4B9FE1]">
                      <Globe className="w-5 h-5 text-[#1769AA] dark:text-[#4B9FE1]" />
                      <h2 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FB]">
                        {localize(profile.language, 'Language & Learning Defaults', 'اللغة ونمط التعلم')}
                      </h2>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-[#A9C4DD] mt-1 font-medium">
                      {localize(
                        profile.language,
                        'Configure primary interface language and explanation style.',
                        'ضبط لغة الواجهة الأساسية وأسلوب الشرح والتفصيل.'
                      )}
                    </p>
                  </div>

                  <div className="space-y-6">
                    {/* Interface Language */}
                    <div className="space-y-3 rounded-2xl border border-slate-300 dark:border-[#33404E] p-4">
                      <label className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB] block">
                        {localize(profile.language, 'Interface Language', 'لغة واجهة الاستخدام')}
                      </label>
                      <div className="grid grid-cols-3 gap-3">
                        <button
                          type="button"
                          onClick={() => setInterfaceLanguage('Arabic')}
                          className={`min-h-[48px] py-3 px-4 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all ${
                            interfaceLanguage === 'Arabic'
                              ? 'bg-[#1769AA] border-[#1769AA] text-white shadow-md ring-2 ring-[#4B9FE1]/50'
                              : 'bg-white dark:bg-[#1A232E] border-slate-300 dark:border-[#33404E] text-slate-800 dark:text-[#A9C4DD] shadow-sm hover:border-[#1769AA]'
                          }`}
                        >
                          <span>العربية (RTL)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setInterfaceLanguage('English')}
                          className={`min-h-[48px] py-3 px-4 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all ${
                            interfaceLanguage === 'English'
                              ? 'bg-[#1769AA] border-[#1769AA] text-white shadow-md ring-2 ring-[#4B9FE1]/50'
                              : 'bg-white dark:bg-[#1A232E] border-slate-300 dark:border-[#33404E] text-slate-800 dark:text-[#A9C4DD] shadow-sm hover:border-[#1769AA]'
                          }`}
                        >
                          <span>English (LTR)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setInterfaceLanguage('French')}
                          className={`min-h-[48px] py-3 px-4 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all ${
                            interfaceLanguage === 'French'
                              ? 'bg-[#1769AA] border-[#1769AA] text-white shadow-md ring-2 ring-[#4B9FE1]/50'
                              : 'bg-white dark:bg-[#1A232E] border-slate-300 dark:border-[#33404E] text-slate-800 dark:text-[#A9C4DD] shadow-sm hover:border-[#1769AA]'
                          }`}
                        >
                          <span>Français (LTR)</span>
                        </button>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-[#A9C4DD]/80">
                        {localize(
                          profile.language,
                          'Drafts and transcribed lectures are preserved when changing interface language.',
                          'يتم الحفاظ على مسوداتك ومحاضراتك المفرغة دون أي فقد عند تبديل لغة الواجهة.'
                        )}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Sign Out Button (Canonical Retention) */}
                <div className="pt-4 border-t border-slate-200 dark:border-[#33404E] flex items-center justify-between">
                  <span className="text-xs text-slate-600 dark:text-[#A9C4DD]">
                    {localize(profile.language, 'Signed in as student profile', 'مسجل الدخول كملف طالب')}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await logout();
                      } catch (err) {
                        console.error('Logout error:', err);
                        toast.error(localize(profile.language, 'Failed to log out safely', 'فشل تسجيل الخروج، يرجى المحاولة مرة أخرى'));
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-bold text-rose-700 dark:text-rose-300 hover:text-rose-900 dark:hover:text-white transition-all cursor-pointer active:scale-95 flex items-center gap-2"
                  >
                    <LogOut className="w-3.5 h-3.5 rtl:rotate-180" />
                    <span>{localize(profile.language, 'Log Out', 'تسجيل الخروج')}</span>
                  </button>
                </div>
              </div>

              {/* ═════════════════════════════════════════════════════════════════
                  CARD E: AI SERVICE & API KEY (BYOK - مفتاح الذكاء الاصطناعي)
                 ═════════════════════════════════════════════════════════════════ */}
              <div className="col-span-1 lg:col-span-2 bg-white dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-2xl p-5 sm:p-6 space-y-6 shadow-sm text-start flex flex-col justify-between">
                <div>
                  <div className="border-b border-slate-200 dark:border-[#33404E] pb-4 mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2.5 text-[#1769AA] dark:text-[#4B9FE1]">
                        <Key className="w-5 h-5 text-[#1769AA] dark:text-[#4B9FE1]" />
                        <h2 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FB]">
                          {localize(profile.language, 'AI Service & API Key (BYOK)', 'خدمة الذكاء الاصطناعي ومفتاحك الخاص')}
                        </h2>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-[#A9C4DD] mt-1 font-medium">
                        {localize(
                          profile.language,
                          'Configure your personal Google Gemini API key for guaranteed uptime and direct AI processing.',
                          'أدخل مفتاح Google Gemini الخاص بك لتفعيل المعالجة الفورية المباشرة وتجنب أي ضغط على السيرفر.'
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {savedApiKey ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                          <Check className="w-3.5 h-3.5" />
                          <span>{localize(profile.language, 'Personal Key Configured', 'مفتاح خاص مفعّل')}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] text-slate-600 dark:text-[#A9C4DD]">
                          <span>{localize(profile.language, 'Using Server Key', 'استخدام مفتاح السيرفر')}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label htmlFor="setting-gemini-key" className="text-sm font-bold text-slate-900 dark:text-[#F4F7FB] block">
                        {localize(profile.language, 'Google Gemini API Key', 'مفتاح Google Gemini API')}
                      </label>
                      <div className="relative">
                        <input
                          id="setting-gemini-key"
                          type={showApiKey ? 'text' : 'password'}
                          value={apiKeyInput}
                          onChange={(e) => setApiKeyInput(e.target.value)}
                          placeholder="AIzaSy..."
                          autoComplete="off"
                          spellCheck="false"
                          className="min-h-[48px] w-full bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-xl px-4 py-2.5 text-sm sm:text-sm text-slate-900 dark:text-[#F4F7FB] font-mono focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#1769AA] placeholder:text-slate-400 dark:placeholder:text-[#A9C4DD]/40 pe-11"
                        />
                        <button
                          type="button"
                          onClick={() => setShowApiKey(!showApiKey)}
                          aria-label={showApiKey ? localize(profile.language, 'Hide API key', 'إخفاء المفتاح') : localize(profile.language, 'Show API key', 'إظهار المفتاح')}
                          className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-600 dark:text-[#A9C4DD] hover:text-[#1769AA] hover:dark:text-[#4B9FE1] transition-colors p-1"
                        >
                          {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-[#A9C4DD] leading-relaxed">
                        {localize(
                          profile.language,
                          'Your key is encrypted and kept only in this browser tab session. It is deleted when you close the tab, and it is sent only to the AI provider you chose, never to any other server.',
                          'مفتاحك مشفر ومحفوظ في جلسة هذا التبويب فقط. بيتمسح لما تقفل التبويب، ولا يُرسل إلا لمزوّد الذكاء الاصطناعي اللي اخترته، ولا لأي خادم آخر.'
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={handleSaveApiKey}
                        disabled={isSavingKey}
                        className="px-6 py-2.5 rounded-xl bg-[#1769AA] hover:bg-[#0878BD] text-slate-900 dark:text-[#F4F7FB] hover:text-white font-bold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer shadow-md active:scale-95 disabled:opacity-50"
                      >
                        {isSavingKey ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                        <span>{localize(profile.language, 'Save Key', 'حفظ المفتاح')}</span>
                      </button>

                      {savedApiKey && (
                        <button
                          type="button"
                          onClick={handleClearApiKey}
                          disabled={isSavingKey}
                          className="px-5 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 hover:text-white font-bold text-xs sm:text-sm transition-all cursor-pointer active:scale-95 disabled:opacity-50"
                        >
                          {localize(profile.language, 'Remove Key', 'إزالة المفتاح')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════════
            TAB 2: VOICE & SPEECH PREFERENCES (الصوت والنطق)
           ═════════════════════════════════════════════════════════════════ */}
        {activeTab === 'voice' && (
          <div 
            id="panel-voice" 
            role="tabpanel" 
            aria-labelledby="tab-voice"
            className="space-y-6"
          >
            <div className="bg-white dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-2xl p-5 sm:p-6 space-y-6 shadow-sm text-start">
              <div className="border-b border-slate-200 dark:border-[#33404E] pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 text-[#1769AA] dark:text-[#4B9FE1]">
                    <Volume2 className="w-5 h-5 text-[#1769AA] dark:text-[#4B9FE1]" />
                    <h2 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FB]">
                      {localize(profile.language, 'Voice & Speech Preferences', 'تفضيلات الصوت والنطق')}
                    </h2>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-[#A9C4DD] mt-1 font-medium">
                    {localize(
                      profile.language,
                      'Control speech rate, pitch, Arabic tashkeel pronunciation, and system voices.',
                      'التحكم في سرعة الإلقاء، طبقة الصوت، نطق التشكيل العربي، واختيار الأصوات المحلية.'
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleVoicePreview}
                  className="px-5 py-2.5 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white font-bold text-xs flex items-center gap-2 transition-all cursor-pointer shadow-md self-start sm:self-auto"
                >
                  {isPlayingPreview ? <VolumeX className="w-4 h-4 text-sky-300 animate-pulse" /> : <Play className="w-4 h-4" />}
                  <span>{isPlayingPreview ? (isAr ? 'إيقاف الاختبار' : L('Stop Preview')) : (isAr ? 'تجربة الصوت' : L('Preview Voice'))}</span>
                </button>
              </div>

              {/* Browser Pitch Limitation Notice */}
              <div className="p-4 rounded-2xl bg-white dark:bg-[#1A232E] border border-slate-300 shadow-sm dark:border-[#33404E] text-xs text-slate-800 dark:text-[#A9C4DD] space-y-1">
                <div className="flex items-center gap-2 text-[#1769AA] dark:text-[#4B9FE1] font-bold">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{isAr ? 'ملاحظة توافقية المتصفح ونظام التشغيل' : L('Browser & OS Compatibility Notice')}</span>
                </div>
                <p className="leading-relaxed">
                  {isAr ? voiceSupport.explanationAr : L(voiceSupport.explanationEn)}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Speech Language */}
                <div className="space-y-3 rounded-2xl border border-slate-300 dark:border-[#33404E] p-4">
                  <label className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB] block">
                    {localize(profile.language, 'Speech Language', 'لغة النطق الصوتي')}
                  </label>
                  <select
 aria-label={isAr ? 'لغة النطق الصوتي' : L('Speech Language')}
                    value={speechLanguage}
                    onChange={(e) => setSpeechLanguage(e.target.value as SpeechLanguage)}
                    className="min-h-[48px] w-full bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-xl px-4 py-2.5 text-sm sm:text-sm text-slate-900 dark:text-[#F4F7FB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#1769AA]"
                  >
                    <option value="ar-SA">العربية الفصحى (ar-SA)</option>
                    <option value="ar-EG">اللهجة المصرية (ar-EG)</option>
                    <option value="en-US">English (United States - en-US)</option>
                    <option value="fr-FR">Français (France - fr-FR)</option>
                  </select>
                </div>

                {/* Available System Voices */}
                <div className="space-y-3 rounded-2xl border border-slate-300 dark:border-[#33404E] p-4">
                  <label className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB] block">
                    {localize(profile.language, 'System Voice Selection', 'اختيار الصوت المثبت على جهازك')}
                  </label>
                  <select
 aria-label={isAr ? 'اختيار الصوت المثبت على جهازك' : L('System Voice Selection')}
                    value={voiceSelection}
                    onChange={(e) => setVoiceSelection(e.target.value)}
                    className="min-h-[48px] w-full bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-xl px-4 py-2.5 text-sm sm:text-sm text-slate-900 dark:text-[#F4F7FB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#1769AA]"
                  >
                    <option value="default">{isAr ? 'الصوت الافتراضي للمنظومة' : L('System Default Voice')}</option>
                    {availableVoices.map((v, i) => (
                      <option key={`${v.name}-${i}`} value={v.name}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Speech Speed Slider */}
                <div className="space-y-2">
                  <div className="flex justify-between items-center text-xs font-bold text-slate-900 dark:text-[#F4F7FB]">
                    <span>{localize(profile.language, 'Speech Speed (Rate)', 'سرعة النطق والقراءة')}</span>
                    <span className="text-[#1769AA] dark:text-[#4B9FE1] font-mono">{audioSpeed.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min="0.5"
                    max="2.0"
                    step="0.05"
                    value={audioSpeed}
                    aria-label={localize(profile.language, 'Speech Speed (Rate)', 'سرعة النطق والقراءة')}
                    onChange={(e) => setAudioSpeed(parseFloat(e.target.value))}
                    className="w-full accent-[#1769AA] cursor-pointer"
                  />
                  <div className="flex justify-between text-xs text-slate-600 dark:text-[#A9C4DD]">
                    <span>0.5x ({isAr ? 'بطيء' : L('Slow')})</span>
                    <span>1.0x ({isAr ? 'طبيعي' : L('Normal')})</span>
                    <span>2.0x ({isAr ? 'سريع' : L('Fast')})</span>
                  </div>
                </div>

                {/* Speech Pitch Slider */}
                <div className="space-y-2">
                  <div className="flex justify-between items-center text-xs font-bold text-slate-900 dark:text-[#F4F7FB]">
                    <span>{localize(profile.language, 'Speech Pitch (Where Supported)', 'طبقة الصوت (حيثما يدعم المتصفح)')}</span>
                    <span className="text-[#1769AA] dark:text-[#4B9FE1] font-mono">{audioPitch.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min="0.5"
                    max="1.5"
                    step="0.05"
                    value={audioPitch}
                    aria-label={localize(profile.language, 'Speech Pitch', 'طبقة الصوت')}
                    onChange={(e) => setAudioPitch(parseFloat(e.target.value))}
                    className="w-full accent-[#1769AA] cursor-pointer"
                  />
                  <p className="text-xs text-slate-500 dark:text-[#A9C4DD]/80">
                    {explainUnsupportedVoiceSetting('pitch', isAr ? 'Arabic' : 'English')}
                  </p>
                </div>

                {/* Pronunciation & Tashkeel Toggles */}
                <div className="space-y-3">
                  <label className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB] block">
                    {localize(profile.language, 'Arabic Tashkeel & Phonetics', 'التشكيل والنطق الصوتي')}
                  </label>
                  <label className="flex items-center gap-3 min-h-[48px] p-3 rounded-xl bg-white dark:bg-[#1A232E] border border-slate-300 dark:border-[#33404E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pronounceTashkeel}
                      aria-label={localize(profile.language, 'Pronounce Arabic Tashkeel Marks', 'نطق علامات التشكيل وحركات الإعراب')}
                      onChange={(e) => setPronounceTashkeel(e.target.checked)}
                      className="w-4 h-4 rounded text-[#1769AA] focus:ring-[#1769AA]"
                    />
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB] block">
                        {localize(profile.language, 'Pronounce Arabic Tashkeel Marks', 'نطق علامات التشكيل وحركات الإعراب')}
                      </span>
                      <span className="text-xs text-slate-600 dark:text-[#A9C4DD]">
                        {localize(profile.language, 'Helpful for academic textbooks and classical Arabic recitation', 'مفيد للكتب التعليمية ودقة التلاوة')}
                      </span>
                    </div>
                  </label>
                </div>

                {/* Numeral Pronunciation */}
                <div className="space-y-3 rounded-2xl border border-slate-300 dark:border-[#33404E] p-4">
                  <label className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB] block">
                    {localize(profile.language, 'Numeral Pronunciation Mode', 'طريقة نطق الأرقام والأعداد')}
                  </label>
                  <select
 aria-label={isAr ? 'طريقة نطق الأرقام والأعداد' : L('Numeral Pronunciation Mode')}
                    value={numeralPronunciation}
                    onChange={(e) => setNumeralPronunciation(e.target.value as NumeralPronunciation)}
                    className="min-h-[48px] w-full bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-xl px-4 py-2.5 text-sm sm:text-sm text-slate-900 dark:text-[#F4F7FB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#1769AA]"
                  >
                    <option value="arabic_words">{isAr ? 'ألفاظ عربية كاملة (مثال: خمسة وعشرون)' : L('Full Number in Words (e.g. Twenty Five)')}</option>
                    <option value="individual_digits">{isAr ? 'أرقام منفصلة خانة بخانة (مثال: اثنان خمسة)' : L('Individual Digits (e.g. Two Five)')}</option>
                    <option value="full_number">{isAr ? 'عدد مركب قياسي' : L('Standard Compound')}</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════════
            TAB 3: DESCRIPTIONS & READING PREFERENCES (الأوصاف والقراءة)
           ═════════════════════════════════════════════════════════════════ */}
        {activeTab === 'reading' && (
          <div 
            id="panel-reading-descriptions" 
            role="tabpanel" 
            aria-labelledby="tab-reading"
            className="space-y-6"
          >
            <div className="bg-white dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-2xl p-5 sm:p-6 space-y-6 shadow-sm text-start">
              <div className="border-b border-slate-200 dark:border-[#33404E] pb-4">
                <div className="flex items-center gap-2.5 text-[#1769AA] dark:text-[#4B9FE1]">
                  <BookOpen className="w-5 h-5 text-[#1769AA] dark:text-[#4B9FE1]" />
                  <h2 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FB]">
                    {localize(profile.language, 'Visual Descriptions & Reading Defaults', 'أوصاف المشاهد وقارئ الكتب')}
                  </h2>
                </div>
                <p className="text-xs text-slate-600 dark:text-[#A9C4DD] mt-1 font-medium">
                  {localize(
                    profile.language,
                    'Tune how visual scenes, products, signs, and textbooks are described and formatted.',
                    'تخصيص أسلوب وصف المشاهد، التعرف على المنتجات، اللافتات، وتنسيقات قراءة الكتب.'
                  )}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Visual Detail Level */}
                <div className="space-y-3 rounded-2xl border border-slate-300 dark:border-[#33404E] p-4">
                  <label className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB] block">
                    {localize(profile.language, 'Visual Scene Detail Level', 'مستوى تفصيل وصف المشهد بالكاميرا')}
                  </label>
                  <div className="grid grid-cols-1 gap-3">
                    {([
                      { id: 'concise', ar: 'موجز وسريع', en: 'Concise', dAr: 'جملة أو جملتين على أهم حاجة والعوائق', dEn: 'One or two sentences: the key things and obstacles' },
                      { id: 'standard', ar: 'عادي', en: 'Standard', dAr: 'وصف متوازن', dEn: 'A balanced description' },
                      { id: 'detailed', ar: 'مفصل شامل', en: 'Detailed', dAr: 'يصف الألوان والإضاءة وأماكن الأشياء', dEn: 'Describes colors, lighting and where things are' },
                    ] as const).map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => setVisualDetail(o.id)}
                        aria-pressed={visualDetail === o.id}
                        className={`min-h-[48px] p-3 rounded-xl border text-xs font-bold transition-all text-start ${
                          visualDetail === o.id
                            ? 'bg-[#1769AA] border-[#1769AA] text-white shadow-md ring-2 ring-[#4B9FE1]/50'
                            : 'bg-white dark:bg-[#1A232E] border-slate-300 dark:border-[#33404E] text-slate-800 dark:text-[#A9C4DD] shadow-sm hover:border-[#1769AA]'
                        }`}
                      >
                        <span className="block font-black">{isAr ? o.ar : L(o.en)}</span>
                        <span className="text-xs opacity-90 mt-1 block">{isAr ? o.dAr : L(o.dEn)}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Preferred Currency */}
                <div className="space-y-3 rounded-2xl border border-slate-300 dark:border-[#33404E] p-4">
                  <label className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB] block">
                    {localize(profile.language, 'Preferred Currency for Banknote & Price Detection', 'العملة المفضلة لكشف الفئات والأسعار')}
                  </label>
                  <select
 aria-label={isAr ? 'العملة المفضلة لكشف الفئات والأسعار' : L('Preferred Currency')}
                    value={preferredCurrency}
                    onChange={(e) => setPreferredCurrency(e.target.value as PreferredCurrency)}
                    className="min-h-[48px] w-full bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-xl px-4 py-2.5 text-sm sm:text-sm text-slate-900 dark:text-[#F4F7FB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#1769AA]"
                  >
                    <option value="EGP">{isAr ? 'الجنيه المصري (EGP)' : L('Egyptian Pound (EGP)')}</option>
                    <option value="SAR">{isAr ? 'الريال السعودي (SAR)' : L('Saudi Riyal (SAR)')}</option>
                    <option value="AED">{isAr ? 'الدرهم الإماراتي (AED)' : L('UAE Dirham (AED)')}</option>
                    <option value="USD">{isAr ? 'الدولار الأمريكي (USD)' : L('US Dollar (USD)')}</option>
                    <option value="EUR">{isAr ? 'اليورو (EUR)' : L('Euro (EUR)')}</option>
                  </select>
                  <p className="text-xs text-slate-500 dark:text-[#A9C4DD]/80">
                    {isAr 
                      ? `مثال النطق الصوتي: ${formatCurrencySpoken(100, preferredCurrency, 'Arabic')}` 
                      : `Spoken sample: ${formatCurrencySpoken(100, preferredCurrency, 'English')}`}
                  </p>
                </div>

                {/* Measurement Units */}
                <div className="space-y-3 rounded-2xl border border-slate-300 dark:border-[#33404E] p-4">
                  <label className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB] block">
                    {localize(profile.language, 'Measurement Units for Distances & Objects', 'وحدات قياس المسافات والأبعاد')}
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      aria-pressed={measurementUnits === 'metric'}
                      onClick={() => setMeasurementUnits('metric')}
                      className={`min-h-[48px] p-3 rounded-xl border text-xs font-bold transition-all text-center ${
                        measurementUnits === 'metric'
                          ? 'bg-[#1769AA] border-[#1769AA] text-white shadow-md ring-2 ring-[#4B9FE1]/50'
                          : 'bg-white dark:bg-[#1A232E] border-slate-300 dark:border-[#33404E] text-slate-800 dark:text-[#A9C4DD] shadow-sm hover:border-[#1769AA]'
                      }`}
                    >
                      <span>{isAr ? 'المتر والسنتيمتر (متري)' : L('Meters & Centimeters (Metric)')}</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={measurementUnits === 'imperial'}
                      onClick={() => setMeasurementUnits('imperial')}
                      className={`min-h-[48px] p-3 rounded-xl border text-xs font-bold transition-all text-center ${
                        measurementUnits === 'imperial'
                          ? 'bg-[#1769AA] border-[#1769AA] text-white shadow-md ring-2 ring-[#4B9FE1]/50'
                          : 'bg-white dark:bg-[#1A232E] border-slate-300 dark:border-[#33404E] text-slate-800 dark:text-[#A9C4DD] shadow-sm hover:border-[#1769AA]'
                      }`}
                    >
                      <span>{isAr ? 'القدم والبوصة (إمبراطوري)' : L('Feet & Inches (Imperial)')}</span>
                    </button>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-[#A9C4DD]/80">
                    {isAr 
                      ? `مثال المسافة: ${formatMeasurementSpoken(2.5, 'distance', measurementUnits, 'Arabic')}`
                      : `Distance sample: ${formatMeasurementSpoken(2.5, 'distance', measurementUnits, 'English')}`}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════════
            TAB 4: SHORTCUTS & PERSONAL COMMANDS (الأوامر والاختصارات)
           ═════════════════════════════════════════════════════════════════ */}
        {activeTab === 'general' && (
          <div 
            id="panel-commands-shortcuts" 
            role="tabpanel" 
            aria-labelledby="tab-general"
            className="space-y-6"
          >
            <div className="bg-white dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-2xl p-5 sm:p-6 space-y-6 shadow-sm text-start">
              <div className="border-b border-slate-200 dark:border-[#33404E] pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 text-[#1769AA] dark:text-[#4B9FE1]">
                    <Keyboard className="w-5 h-5 text-[#1769AA] dark:text-[#4B9FE1]" />
                    <h2 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FB]">
                      {localize(profile.language, 'Keyboard Shortcuts & Voice Commands', 'اختصارات لوحة المفاتيح والأوامر الصوتية')}
                    </h2>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-[#A9C4DD] mt-1 font-medium">
                    {localize(
                      profile.language,
                      'Pre-configured accessible keys guarded against NVDA, JAWS, and VoiceOver conflicts.',
                      'اختصارات ميسرة ومحمية لعدم التضارب مع قارئات الشاشة (NVDA و JAWS و VoiceOver).'
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleRestoreDefaultShortcuts}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#1A232E] hover:bg-white hover:dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] text-xs font-bold text-slate-600 dark:text-[#A9C4DD] hover:text-white transition-all cursor-pointer flex items-center gap-2 self-start sm:self-auto"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{localize(profile.language, 'Restore Default Shortcuts', 'استعادة الاختصارات الافتراضية')}</span>
                </button>
              </div>

              {/* Personal Voice Command Phrase */}
              <div className="p-4 rounded-2xl bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] space-y-3">
                <label className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB] block">
                  {localize(profile.language, 'Personal Voice Wake Phrase', 'عبارة التنبيه الصوتي المخصصة')}
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={personalVoiceCommandPhrase}
                    onChange={(e) => setPersonalVoiceCommandPhrase(e.target.value)}
                    placeholder={isAr ? 'مثال: رفيقي استمع' : L('e.g. Rafiqi Listen')}
                    className="min-h-[48px] flex-1 bg-white dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-xl px-4 py-2.5 text-sm sm:text-sm text-slate-900 dark:text-[#F4F7FB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#1769AA]"
                  />
                </div>
                <p className="text-xs text-slate-500 dark:text-[#A9C4DD]/80">
                  {localize(
                    profile.language,
                    'While the voice control button is listening, start your sentence with this phrase and Rafiqi carries out the rest of it.',
                    'لما زرار التحكم الصوتي يبقى بيسمع، ابدأ كلامك بالعبارة دي ورفيقي هينفذ اللي بعدها.'
                  )}
                </p>
              </div>

              {/* Shortcuts Matrix Table */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-[#F4F7FB]">
                  {localize(profile.language, 'System Navigation & Control Shortcuts', 'جدول الاختصارات والتنقل السريع')}
                </h3>
                <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-[#33404E]">
                  <table className="w-full text-start text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-[#1A232E] border-b border-slate-200 dark:border-[#33404E] text-[#1769AA] dark:text-[#4B9FE1] font-bold">
                        <th className="p-3 text-start">{isAr ? 'المفتاح' : L('Key')}</th>
                        <th className="p-3 text-start">{isAr ? 'الإجراء' : L('Action')}</th>
                        <th className="p-3 text-start">{isAr ? 'الوصف' : L('Description')}</th>
                        <th className="p-3 text-start">{isAr ? 'الفئة' : L('Category')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#16395E]/50">
                      {shortcutsList.map((sc) => (
                        <tr key={sc.id} className="hover:bg-slate-100/50 dark:hover:bg-[#232F3C]/50 transition-colors">
                          <td className="p-3 font-mono font-bold text-[#1769AA] dark:text-[#4B9FE1] whitespace-nowrap">
                            <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E]">
                              {sc.keyCombo}
                            </span>
                          </td>
                          <td className="p-3 font-bold text-slate-900 dark:text-[#F4F7FB]">
                            {isAr ? sc.labelAr : L(sc.labelEn)}
                          </td>
                          <td className="p-3 text-slate-600 dark:text-[#A9C4DD] leading-relaxed">
                            {isAr ? sc.descriptionAr : L(sc.descriptionEn)}
                          </td>
                          <td className="p-3">
                            <span className="px-2 py-0.5 rounded text-xs font-bold uppercase bg-[#1769AA]/15 border border-[#1769AA]/30 text-[#1769AA] dark:text-[#4B9FE1]">
                              {sc.category}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════════
            TAB 5: READING HISTORY MANAGER (سجل القراءة)
           ═════════════════════════════════════════════════════════════════ */}
        {activeTab === 'reading' && (
          <div 
            id="panel-reading-history" 
            role="tabpanel" 
            aria-labelledby="tab-reading"
            className="space-y-6"
          >
            <div className="bg-white dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-2xl p-5 sm:p-6 space-y-6 shadow-sm text-start">
              <div className="border-b border-slate-200 dark:border-[#33404E] pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 text-[#1769AA] dark:text-[#4B9FE1]">
                    <History className="w-5 h-5 text-[#1769AA] dark:text-[#4B9FE1]" />
                    <h2 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FB]">
                      {localize(profile.language, 'Reading & Lecture History Manager', 'إدارة سجل القراءة واستئناف المحاضرات')}
                    </h2>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-[#A9C4DD] mt-1 font-medium">
                    {localize(
                      profile.language,
                      'Bookmarks and position markers stored strictly on your device.',
                      'علامات التوقف ومواضع الاستئناف مخزنة محلياً على جهازك فقط.'
                    )}
                  </p>
                </div>

                {readingHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowClearHistoryConfirm(true)}
                    className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-bold text-rose-700 dark:text-rose-300 hover:text-rose-900 dark:hover:text-white transition-all cursor-pointer flex items-center gap-2 self-start sm:self-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{localize(profile.language, 'Clear All History', 'مسح كامل السجل')}</span>
                  </button>
                )}
                {historyUndo && (
                  <div role="status" aria-live="polite" className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#33404E] bg-slate-50 dark:bg-[#1A232E]">
                    <span className="text-xs font-semibold text-slate-800 dark:text-[#F4F7FB]">
                      {localize(profile.language, 'Reading history cleared', 'تم مسح سجل القراءة')}
                    </span>
                    <button
                      type="button"
                      onClick={undoClearAllHistory}
                      className="min-h-[44px] px-3 rounded-lg bg-[#1769AA] text-white text-xs font-bold"
                    >
                      {localize(profile.language, 'Undo', 'تراجع')}
                    </button>
                  </div>
                )}
              </div>

              {/* Transparent Storage Explanation */}
              <div className="p-4 rounded-2xl bg-white dark:bg-[#1A232E] border border-slate-300 shadow-sm dark:border-[#33404E] text-xs text-slate-800 dark:text-[#A9C4DD] space-y-1">
                <div className="flex items-center gap-2 text-[#1769AA] dark:text-[#4B9FE1] font-bold">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>{isAr ? 'شفافية التخزين المحلي والخصوصية' : L('Storage Provenance & Privacy')}</span>
                </div>
                <p className="leading-relaxed">
                  {getReadingHistoryStorageExplanation(isAr ? 'Arabic' : 'English')}
                </p>
              </div>

              {/* Enable / Disable Reading History Toggle */}
              <label className="flex items-center gap-3 p-4 rounded-xl bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={readingHistoryEnabled}
                  aria-label={localize(profile.language, 'Track Reading Bookmarks & Lecture Timestamps', 'تسجيل مواضع التوقف في الكتب والمحاضرات')}
                  onChange={(e) => setReadingHistoryEnabled(e.target.checked)}
                  className="w-4 h-4 rounded text-[#1769AA] focus:ring-[#1769AA]"
                />
                <div>
                  <span className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB] block">
                    {localize(profile.language, 'Track Reading Bookmarks & Lecture Timestamps', 'تسجيل مواضع التوقف في الكتب والمحاضرات')}
                  </span>
                  <span className="text-xs text-slate-600 dark:text-[#A9C4DD]">
                    {localize(profile.language, 'Allows you to resume listening from where you left off', 'يتيح استئناف الاستماع والقراءة مباشرة من النقطة التي توقفت عندها')}
                  </span>
                </div>
              </label>

              {/* Reading History Items List */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-[#F4F7FB]">
                  {localize(profile.language, 'Saved Bookmarks & Lectures', 'المحاضرات والكتب المحفوظة')}
                </h3>

                {readingHistory.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] text-center space-y-2">
                    <Book className="w-8 h-8 text-slate-400 dark:text-[#A9C4DD]/50 mx-auto" />
                    <p className="text-xs text-slate-600 dark:text-[#A9C4DD]">
                      {localize(
                        profile.language,
                        'Nothing here yet. When you open a lecture or a book in the reader, it appears here with where you stopped.',
                        'لا يوجد شيء هنا بعد. عند فتح محاضرة أو كتاب في القارئ سيظهر هنا مع موضع توقفك.'
                      )}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {readingHistory.map((item) => (
                      <div 
                        key={item.id}
                        className="p-4 rounded-2xl bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                      >
                        <div className="space-y-1.5 flex-1">
                          <div className="flex items-center gap-2">
                            {item.type === 'audio_lecture' ? (
                              <Headphones className="w-4 h-4 text-[#1769AA] dark:text-[#4B9FE1] shrink-0" />
                            ) : (
                              <FileText className="w-4 h-4 text-[#1769AA] dark:text-[#4B9FE1] shrink-0" />
                            )}
                            <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-[#F4F7FB]">
                              {item.title}
                            </h4>
                          </div>

                          <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-[#A9C4DD]">
                            <span>
                              {item.type === 'audio_lecture' 
                                ? (isAr ? `توقف عند الدقيقة ${Math.floor(item.lastPosition / 60)}` : `At minute ${Math.floor(item.lastPosition / 60)}`)
                                : (isAr ? `توقف عند الصفحة ${item.lastPosition}` : `At page ${item.lastPosition}`)}
                            </span>
                            <span>•</span>
                            <span>{item.progressPercent}% {isAr ? 'مكتمل' : L('completed')}</span>
                          </div>

                          {/* Progress Bar */}
                          <div className="w-full max-w-md h-1.5 bg-white dark:bg-[#1A232E] rounded-full overflow-hidden">
                            <div 
                              className="h-full bg-[#1769AA] rounded-full"
                              style={{ width: `${item.progressPercent}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-center">
                          <button
                            type="button"
                            onClick={() => handleDeleteHistoryItem(item.id)}
                            aria-label={isAr ? `حذف ${item.title}` : `Delete ${item.title}`}
                            className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════════
            TAB 6: ASSISTANT MEMORY & PRIVACY (الذاكرة والخصوصية)
           ═════════════════════════════════════════════════════════════════ */}
        {activeTab === 'privacy' && (
          <div 
            id="panel-privacy" 
            role="tabpanel" 
            aria-labelledby="tab-privacy"
            className="space-y-6"
          >
            <div className="bg-white dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-2xl p-5 sm:p-6 space-y-6 shadow-sm text-start">
              <div className="border-b border-slate-200 dark:border-[#33404E] pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 text-[#1769AA] dark:text-[#4B9FE1]">
                    <ShieldCheck className="w-5 h-5 text-[#1769AA] dark:text-[#4B9FE1]" />
                    <h2 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FB]">
                      {localize(profile.language, 'Privacy-First Assistant Memory', 'ذاكرة المساعد الذكي وحماية الخصوصية')}
                    </h2>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-[#A9C4DD] mt-1 font-medium">
                    {localize(
                      profile.language,
                      'Control what Rafiqi remembers about your preferences and environment. Strictly opt-in.',
                      'التحكم فيما يتذكره رفيقي عن تفضيلاتك وبيئتك المكانية. ميزة اختيارية بالكامل.'
                    )}
                  </p>
                </div>

                {memoryEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowClearMemoryConfirm(true)}
                    className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-bold text-rose-700 dark:text-rose-300 hover:text-rose-900 dark:hover:text-white transition-all cursor-pointer flex items-center gap-2 self-start sm:self-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{localize(profile.language, 'Erase All Memory', 'مسح الذاكرة بالكامل')}</span>
                  </button>
                )}
              </div>

              {/* Privacy Notice Banner */}
              <div className="p-4 rounded-2xl bg-white dark:bg-[#1A232E] border border-slate-300 shadow-sm dark:border-[#33404E] text-xs text-slate-800 dark:text-[#A9C4DD] space-y-1">
                <div className="flex items-center gap-2 text-[#1769AA] dark:text-[#4B9FE1] font-bold">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>{isAr ? 'سياسة الخصوصية الصارمة' : L('Strict Privacy Policy')}</span>
                </div>
                <p className="leading-relaxed">
                  {getMemoryPrivacyNotice(isAr ? 'Arabic' : 'English')}
                </p>
                <p className="leading-relaxed pt-1">
                  {localize(
                    profile.language,
                    'While memory is on and not paused, the notes below are sent to the assistant with your questions, so it can use them in its answers.',
                    'طول ما الذاكرة مفعّلة ومش موقوفة، الملاحظات اللي تحت بتتبعت للمساعد مع أسئلتك عشان يستخدمها في إجابته.'
                  )}
                </p>
              </div>

              {/* Opt-in & Pause Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex items-center gap-3 p-4 rounded-xl bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={memoryOptIn}
                    aria-label={localize(profile.language, 'Enable Assistant Memory (Opt-in)', 'تفعيل ذاكرة المساعد (اختياري)')}
                    onChange={(e) => setMemoryOptIn(e.target.checked)}
                    className="w-4 h-4 rounded text-[#1769AA] focus:ring-[#1769AA]"
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB] block">
                      {localize(profile.language, 'Enable Assistant Memory (Opt-in)', 'تفعيل ذاكرة المساعد (اختياري)')}
                    </span>
                    <span className="text-xs text-slate-600 dark:text-[#A9C4DD]">
                      {localize(profile.language, 'Remembers your custom room landmarks and study habits', 'يتذكر معالم غرفتك المحددة وعاداتك الدراسية')}
                    </span>
                  </div>
                </label>

                <label className="flex items-center gap-3 p-4 rounded-xl bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isMemoryPaused}
                    aria-label={localize(profile.language, 'Pause Memory Recording', 'إيقاف مؤقت لحفظ الذاكرة')}
                    onChange={(e) => setIsMemoryPaused(e.target.checked)}
                    className="w-4 h-4 rounded text-[#1769AA] focus:ring-[#1769AA]"
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB] block">
                      {localize(profile.language, 'Pause Memory Recording', 'إيقاف مؤقت لحفظ الذاكرة')}
                    </span>
                    <span className="text-xs text-slate-600 dark:text-[#A9C4DD]">
                      {localize(profile.language, 'Temporarily prevent Rafiqi from adding new notes', 'يمنع رفيقي مؤقتاً من إضافة أي ملاحظات جديدة')}
                    </span>
                  </div>
                </label>
              </div>

              {/* Add Memory Item with Sensitive Data Validation */}
              {memoryOptIn && (
                <div className="p-4 rounded-2xl bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] space-y-3">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB]">
                    {localize(profile.language, 'Add Verified Memory Note', 'إضافة ملاحظة ذاكرة موثقة')}
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <select
 aria-label={isAr ? 'تصنيف ملاحظة الذاكرة' : L('Memory Note Category')}
                      value={newMemoryCategory}
                      onChange={(e) => setNewMemoryCategory(e.target.value as any)}
                      className="min-h-[48px] bg-white dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-[#F4F7FB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#1769AA]"
                    >
                      <option value="topic_interest">{isAr ? 'اهتمامات دراسية' : L('Topic Interest')}</option>
                      <option value="room_landmark">{isAr ? 'معلم مكاني بالغرفة' : L('Room Landmark')}</option>
                      <option value="voice_preference">{isAr ? 'تفضيل صوتي خاص' : L('Voice Preference')}</option>
                      <option value="companion_contact">{isAr ? 'جهة مساعدة' : L('Contact')}</option>
                      <option value="custom">{isAr ? 'ملاحظة عامة' : L('Custom Note')}</option>
                    </select>

                    <input
                      type="text"
                      value={newMemoryInput}
                      onChange={(e) => {
                        setNewMemoryInput(e.target.value);
                        setMemoryValidationError(null);
                      }}
                      placeholder={isAr ? 'اكتب ملاحظة (مثال: مفاتيح الخزانة في الدرج العلوي)' : L('Write a note (e.g. Desk is near window)')}
                      className="min-h-[48px] sm:col-span-2 bg-white dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-[#F4F7FB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:border-[#1769AA]"
                    />
                  </div>

                  {memoryValidationError && (
                    <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{memoryValidationError}</span>
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleAddMemoryEntry}
                      disabled={!newMemoryInput.trim()}
                      className="px-4 py-2 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{localize(profile.language, 'Add Note', 'إضافة الملاحظة')}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Memory Entries List */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-[#F4F7FB]">
                  {localize(profile.language, 'Active Memory Records', 'السجلات المحفوظة في الذاكرة')}
                </h3>

                {memoryEntries.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] text-center space-y-2">
                    <ShieldCheck className="w-8 h-8 text-slate-400 dark:text-[#A9C4DD]/50 mx-auto" />
                    <p className="text-xs text-slate-600 dark:text-[#A9C4DD]">
                      {localize(
                        profile.language,
                        'Nothing remembered yet. Only what you add here is stored, and you can delete any entry.',
                        'لا يوجد شيء محفوظ بعد. لا يُحفظ إلا ما تضيفه أنت هنا، ويمكنك حذف أي إدخال.'
                      )}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {memoryEntries.map((mem) => (
                      <div 
                        key={mem.id}
                        className="p-4 rounded-2xl bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] flex items-start justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded text-xs font-bold uppercase bg-[#1769AA]/15 border border-[#1769AA]/30 text-[#1769AA] dark:text-[#4B9FE1]">
                              {mem.category}
                            </span>
                            <span className="text-xs text-slate-600 dark:text-[#A9C4DD]">
                              {new Date(mem.timestamp).toLocaleDateString(isAr ? 'ar-EG' : 'en-US')}
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-900 dark:text-[#F4F7FB] leading-relaxed">
                            {mem.content}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteMemoryEntry(mem.id)}
                          aria-label={isAr ? 'حذف هذه الملاحظة' : L('Delete note')}
                          className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 transition-colors shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* One door: data controls (export/delete/audit) live in the standalone
                Privacy & Security Center - this card is the only pointer to it. */}
            <div className="p-5 rounded-2xl bg-white dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] space-y-3 text-start">
              <h2 className="text-sm font-black text-slate-900 dark:text-[#F4F7FB] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#1769AA] dark:text-[#4B9FE1]" />
                <span>{localize(profile.language, 'Your data controls', 'بياناتك وتصديرها وحذفها')}</span>
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-[#A9C4DD]">
                {localize(
                  profile.language,
                  'What is stored, what leaves the device, export and deletion live in one place: the Privacy & Security Center.',
                  'إيه اللي متخزن، وإيه اللي بيطلع من الجهاز، والتصدير والمسح - كلها في مكان واحد: مركز الخصوصية والأمان.'
                )}
              </p>
              <button
                type="button"
                onClick={() => onNavigate?.('privacy')}
                className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#1769AA]"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{localize(profile.language, 'Open Privacy & Security Center', 'افتح مركز الخصوصية والأمان')}</span>
              </button>
            </div>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════════
            TAB 7: OFFLINE CAPABILITIES (العمل دون إنترنت)
           ═════════════════════════════════════════════════════════════════ */}
        {activeTab === 'general' && (
          <div 
            id="panel-commands-offline" 
            role="tabpanel" 
            aria-labelledby="tab-general"
            className="space-y-6"
          >
            <div className="bg-white dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] rounded-2xl p-5 sm:p-6 space-y-6 shadow-sm text-start">
              <div className="border-b border-slate-200 dark:border-[#33404E] pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 text-[#1769AA] dark:text-[#4B9FE1]">
                    <Wifi className="w-5 h-5 text-[#1769AA] dark:text-[#4B9FE1]" />
                    <h2 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FB]">
                      {localize(profile.language, 'Offline Capabilities & Connectivity Truth', 'العمل دون اتصال وحقيقة توفر الميزات')}
                    </h2>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-[#A9C4DD] mt-1 font-medium">
                    {localize(
                      profile.language,
                      'Truthful classification of features that genuinely work offline vs cloud AI dependencies.',
                      'تصنيف صادق ودقيق للميزات التي تعمل فعلياً دون اتصال بالإنترنت مقابل ميزات الذكاء الاصطناعي السحابية.'
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold ${
                    isOnline ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400' : 'bg-sky-500/15 border border-sky-400/70 text-sky-400'
                  }`}>
                    <Wifi className="w-4 h-4" />
                    <span>{isOnline ? (isAr ? 'الإنترنت متصل حالياً' : L('Online Connected')) : (isAr ? 'غير متصل بالإنترنت' : L('Offline Mode Active'))}</span>
                  </span>
                </div>
              </div>

              {/* Capability Matrix Table */}
              <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-[#33404E]">
                <table className="w-full text-start text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-[#1A232E] border-b border-slate-200 dark:border-[#33404E] text-[#1769AA] dark:text-[#4B9FE1] font-bold">
                      <th className="p-3 text-start">{isAr ? 'الميزة والخدمة' : L('Feature')}</th>
                      <th className="p-3 text-start">{isAr ? 'العمل دون إنترنت' : L('Offline Status')}</th>
                      <th className="p-3 text-start">{isAr ? 'التوضيح الفني والحقيقة' : L('Technical Truth')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#16395E]/50">
                    {OFFLINE_CAPABILITY_MATRIX.map((cap) => (
                      <tr key={cap.featureId} className="hover:bg-slate-100/50 dark:hover:bg-[#232F3C]/50 transition-colors">
                        <td className="p-3 font-bold text-slate-900 dark:text-[#F4F7FB]">
                          {isAr ? cap.nameAr : L(cap.nameEn)}
                        </td>
                        <td className="p-3">
                          {cap.worksOffline ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                              <Check className="w-3 h-3" />
                              <span>{isAr ? 'يعمل دون إنترنت' : L('Works Offline')}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] text-slate-600 dark:text-[#A9C4DD]">
                              <span>{isAr ? 'يتطلب اتصال سحابي' : L('Requires Cloud')}</span>
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-slate-600 dark:text-[#A9C4DD] leading-relaxed">
                          {isAr ? cap.explanationAr : L(cap.explanationEn)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── BOTTOM GLOBAL SAVE BANNER (Reference Match) ── */}
        {/* Always mounted, so every save and failure is announced even though the
            visible banner below is swapped out between states. */}
        <div
          className="sr-only"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          data-testid="settings-save-announcer"
        >
          {saveAnnouncement}
        </div>
        <div
          className="pt-2 border-t border-slate-200 dark:border-[#33404E]"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          data-testid="settings-save-status"
        >
          {saveStatus === 'saving' && (
            <div className="p-4 rounded-2xl bg-white/80 dark:bg-[#1A232E]/80 border border-[#1769AA]/30 flex items-center gap-3">
              <Loader2 className="w-5 h-5 animate-spin text-[#1769AA] dark:text-[#4B9FE1] shrink-0" />
              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB]">
                  {localize(profile.language, 'Saving changes...', 'جارٍ حفظ التغييرات...')}
                </h4>
                <p className="text-xs text-slate-600 dark:text-[#A9C4DD] mt-0.5">
                  {localize(profile.language, 'Synchronizing preferences with profile', 'مزامنة التفضيلات مع ملفك الشخصي')}
                </p>
              </div>
            </div>
          )}

          {saveStatus === 'saved' && (
            <div className="p-4 rounded-2xl bg-white/80 dark:bg-[#1A232E]/80 border border-[#1769AA]/30 flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#1769AA] dark:text-[#4B9FE1] shrink-0" />
              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB]">
                  {localize(profile.language, 'Settings saved successfully', 'تم حفظ الإعدادات بنجاح')}
                </h4>
                <p className="text-xs text-slate-600 dark:text-[#A9C4DD] mt-0.5">
                  {localize(profile.language, `Last saved: ${lastSavedStr}`, `آخر حفظ: ${lastSavedStr}`)}
                </p>
              </div>
            </div>
          )}

          {saveStatus === 'error' && (
            <div
              ref={saveErrorRef}
              tabIndex={-1}
              role="alert"
              className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/20 border border-rose-500/30 flex items-center gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
              <div>
                <h4 className="text-xs font-bold text-rose-800 dark:text-rose-300">
                  {localize(profile.language, 'Could not save settings. Please try again.', 'تعذّر حفظ الإعدادات. حاول مرة أخرى.')}
                </h4>
                <p className="text-xs text-rose-800 dark:text-rose-400/80 mt-0.5">
                  {localize(profile.language, 'Check your connection or storage permissions.', 'تحقق من اتصال الشبكة وصلاحيات التخزين.')}
                </p>
              </div>
            </div>
          )}
        </div>

        <p className="text-center text-xs text-slate-500 dark:text-[#94A3B8] select-text" data-testid="build-stamp">{isAr ? 'رقم الإصدار' : 'Build'} {typeof __BUILD_ID__ !== "undefined" ? __BUILD_ID__ : "local"}</p>
      </div>

      {/* Confirmation Modal for Resetting Defaults */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#1A232E] border border-[rgba(56,139,190,0.35)] rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-5 text-start shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex items-center gap-3 text-sky-400">
              <div className="p-2.5 rounded-xl bg-sky-400/10 border border-sky-400/70">
                <AlertCircle className="w-6 h-6 text-sky-400" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FB]">
                {localize(profile.language, 'Restore Default Settings?', 'استعادة الإعدادات الافتراضية؟')}
              </h3>
            </div>

            <p className="text-xs text-slate-600 dark:text-[#A9C4DD] leading-relaxed">
              {localize(
                profile.language,
                'Are you sure you want to reset all customized preferences to their standard defaults? This will recalibrate font size, contrast, voice, and learning modes.',
                'هل أنت متأكد من رغبتك في إعادة تعيين جميع التفضيلات المخصصة إلى الوضع الافتراضي؟ ستتم إعادة ضبط حجم الخط والتباين والصوت ونمط التعلم.'
              )}
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] text-xs font-semibold text-slate-600 dark:text-[#A9C4DD] hover:text-white transition-all cursor-pointer"
              >
                {localize(profile.language, 'Cancel', 'إلغاء')}
              </button>
              <button
                type="button"
                onClick={handleResetDefaults}
                className="px-5 py-2.5 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-xs font-bold text-white transition-all cursor-pointer shadow-md"
              >
                {localize(profile.language, 'Yes, Restore Defaults', 'نعم، استعادة الافتراضي')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Clearing Memory */}
      {showClearMemoryConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#1A232E] border border-[rgba(56,139,190,0.35)] rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-5 text-start shadow-2xl">
            <div className="flex items-center gap-3 text-rose-400">
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20">
                <Trash2 className="w-6 h-6 text-rose-400" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FB]">
                {localize(profile.language, 'Erase All Memory?', 'مسح كامل الذاكرة؟')}
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-[#A9C4DD] leading-relaxed">
              {localize(
                profile.language,
                'This will permanently delete all remembered preferences, room landmarks, and study notes.',
                'سيتم حذف كافة التفضيلات والمعالم المكانية والملاحظات المحفوظة نهائياً من المتصفح.'
              )}
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowClearMemoryConfirm(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] text-xs font-semibold text-slate-600 dark:text-[#A9C4DD]"
              >
                {localize(profile.language, 'Cancel', 'إلغاء')}
              </button>
              <button
                type="button"
                onClick={handleClearAllMemory}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-bold text-white shadow-md"
              >
                {localize(profile.language, 'Erase Permanently', 'مسح نهائي')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Clearing History */}
      {showClearHistoryConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#1A232E] border border-[rgba(56,139,190,0.35)] rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-5 text-start shadow-2xl">
            <div className="flex items-center gap-3 text-rose-400">
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20">
                <Trash2 className="w-6 h-6 text-rose-400" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FB]">
                {localize(profile.language, 'Clear Reading History?', 'مسح سجل القراءة؟')}
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-[#A9C4DD] leading-relaxed">
              {localize(
                profile.language,
                'This will remove all reading bookmarks and lecture timestamps stored on this device.',
                'سيتم مسح جميع علامات التوقف ومواضع الاستماع للمحاضرات والكتب المحفوظة على هذا الجهاز.'
              )}
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowClearHistoryConfirm(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-[#1A232E] border border-slate-200 dark:border-[#33404E] text-xs font-semibold text-slate-600 dark:text-[#A9C4DD]"
              >
                {localize(profile.language, 'Cancel', 'إلغاء')}
              </button>
              <button
                type="button"
                onClick={handleClearAllHistory}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-bold text-white shadow-md"
              >
                {localize(profile.language, 'Clear History', 'مسح السجل')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}