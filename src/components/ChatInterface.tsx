import { localize, isArabicLocale, getTranslation, L, isFrenchActive } from '../lib/translations';
import { ToolSwitcherSlot } from './HeaderMenu';
import React, { useState, useRef, useEffect } from "react";
import { Message, UserProfile, Task, PedagogyStyle } from "../types";
import { generateAdaptiveResponseStream, generateBenchmarkComparison, generateProactiveInsights, generateChatTitle } from "../services/gemini";
import { geminiService } from "../services/geminiService";
import { PEDAGOGY_STYLES } from "../lib/adaptiveLearning";
import { Send, Bot, User, Loader2, Sparkles, BrainCircuit, Paperclip, ImageIcon, FileText, X, Accessibility, Download, Mic, MicOff, RefreshCw, Volume2, ListTodo, Plus, Trash2, CheckCircle2, Circle, Scale, Lightbulb, ThumbsUp, ThumbsDown, Copy, Square, FolderGit2, Compass, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Layers, ArrowLeft, RotateCcw, Zap, Bookmark, Search, Eye, HelpCircle, Cpu, Code, MoreHorizontal } from "lucide-react";

import ChatBookmarksDrawer, { BookmarkedInsight } from "./chat/ChatBookmarksDrawer";
import ChatErgonomicsBar, { FontScale } from "./chat/ChatErgonomicsBar";
import Markdown from 'react-markdown';
import { motion, AnimatePresence } from "motion/react";
import { doc, setDoc, onSnapshot } from "firebase/firestore";
import { ref as firebaseStorageRef, uploadString, getDownloadURL } from "firebase/storage";
import { auth, db, storage, handleFirestoreError, OperationType, cleanDataForFirestore } from "../lib/firebase";
import { toast } from "./Toast";
import MarkdownMessage from "./MarkdownMessage";
import { speak as speakText, cancelSpeech } from "../lib/tts";
import { useStudentState } from "../lib/useStudentState";
import { eventBus } from "../lib/learningEvents";
import { detectConceptFromText } from "../lib/conceptGraph";
import { conceptDisplayName, retentionRefresherPrompt } from "../lib/userFacingText";
import { getSpatialObjects } from "../lib/spatialMemoryEngine";
import { getAssistantMemoryFacts } from "../lib/personalizeEngine";
import ChatWorkspacePanel, { StudySubject } from './chat/ChatWorkspacePanel';
import ChatContextPanel, { ContextSource } from './chat/ChatContextPanel';
import ChatQuickActions from './chat/ChatQuickActions';
import { detectConversationalStrain } from '../lib/conversationalStrain';
import RetentionWarmupBanner from './chat/RetentionWarmupBanner';
import ProactiveSuggestionCard from './ProactiveSuggestionCard';
import { detectProactiveOpportunities } from '../lib/proactiveAssistantEngine';
import { generateLearningInsights } from '../lib/learningInsightsEngine';
import { explainPedagogyChoice, type PedagogyStrategy } from '../lib/explainabilityEngine';
import { encryptThreadMessages, decryptThreadMessages } from '../lib/userCryptoEngine';
import { smartNavigateBack } from '../lib/navigation';
import { stripGeneratedImageLinks } from '../lib/visionCleaner';

// Arabic labels for the academic field enum (Esraa, Dec 2026): the greeting showed "مجال General".
const FIELD_LABELS_AR: Record<string, string> = {
  Medicine: 'الطب',
  Engineering: 'الهندسة',
  Business: 'إدارة الأعمال',
  General: 'الدراسات العامة',
  Other: 'مجالك',
};


// Three.js is heavy — only load the sign avatar when a deaf-mode user opens it.

// Strip markdown/sign markers and split into words for the sign avatar.
const wordsForSigning = (text: string): string[] =>
  text.replace(/\[Signs:.*?\]/g, "").replace(/[*+#_`~\[\]()>-]/g, " ").split(/\s+/).filter(Boolean).slice(0, 60);

const cleanMessagesForFirestore = (newHistory: Message[]) => {
  // Cap the persisted history so one thread doc can't exceed Firestore's 1 MiB
  // limit (which would fail EVERY future save for that thread). The live UI keeps
  // the full in-memory history for the session; only very old turns drop on reload.
  return newHistory.slice(-300).map(m => {
    const item: any = {
      id: m.id,
      role: m.role,
      content: m.content || "",
      timestamp: m.timestamp
    };
    if (m.pedagogyStyle) item.pedagogyStyle = m.pedagogyStyle;
    if (m.adaptationReason) item.adaptationReason = m.adaptationReason;
    if (m.reaction !== undefined && m.reaction !== null) {
      item.reaction = m.reaction;
    }
    if (m.attachments !== undefined && m.attachments !== null) {
      item.attachments = m.attachments.map((a: any) => {
        const att: any = { name: a.name || "", type: a.type || "" };
        if (a.url) att.url = a.url;
        // CRITICAL: never persist large base64 — Firestore caps a document at
        // 1 MiB, so a big inline attachment would fail the WHOLE thread save.
        // Large files live in Storage (url); only keep tiny inline data as a
        // fallback when there's no url yet.
        if (a.data && !a.url && a.data.length <= 400000) att.data = a.data;
        return att;
      });
    }
    if (m.comparisons !== undefined && m.comparisons !== null) {
      item.comparisons = m.comparisons.map((c: any) => ({
        modelName: c.modelName || "",
        content: c.content || ""
      }));
    }
    return item;
  });
};

// Best source for an attachment: the Storage URL (persists across reloads),
// falling back to inline base64 (fresh, pre-upload). Empty if neither.
const attSrc = (f: { type?: string; data?: string; url?: string }) =>
  f.url || (f.data ? `data:${f.type};base64,${f.data}` : '');

// Read a File as a base64 data URL.
const readAsDataURL = (file: File): Promise<string> =>
  new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => resolve('');
    r.readAsDataURL(file);
  });

// Downscale + JPEG-compress an image in the browser so it's small enough to
// store inline in Firestore (no Cloud Storage / Blaze plan needed) and cheap to
// send to the AI. Falls back to the original if anything fails.
async function compressImage(file: File, maxDim = 1280, quality = 0.72): Promise<{ data: string; type: string }> {
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = reject;
      im.src = url;
    });
    URL.revokeObjectURL(url);
    let { width, height } = img;
    if (width > maxDim || height > maxDim) {
      const scale = maxDim / Math.max(width, height);
      width = Math.round(width * scale);
      height = Math.round(height * scale);
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas ctx');
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    return { data: dataUrl.split(',')[1] || '', type: 'image/jpeg' };
  } catch {
    const dataUrl = await readAsDataURL(file);
    return { data: dataUrl.split(',')[1] || '', type: file.type };
  }
}

interface ChatInterfaceProps {
  profile: UserProfile;
  onQuestionEvaluated: (score: number, lastMessageSnippet: string) => void;
  onMenuClick?: () => void;
  syncMessages?: (messages: Message[]) => void;
  externalMessage?: string;
  onStreamingUpdate?: (text: string) => void;
  isEmbedded?: boolean;
  onSTTStateChange?: (active: boolean) => void;
  setProfile?: (profile: UserProfile) => void;
  onNavigateBack?: () => void;
}

export interface ChatInterfaceRef {
  toggleSTT: () => void;
}

const ChatInterface = React.forwardRef<ChatInterfaceRef, ChatInterfaceProps>(({ profile, onQuestionEvaluated, onMenuClick, syncMessages, externalMessage, onStreamingUpdate, isEmbedded, onSTTStateChange, setProfile, onNavigateBack }, ref) => {
  const handleBackToHub = () => {
    if (onNavigateBack) {
      onNavigateBack();
    } else {
      smartNavigateBack(undefined, 'disability', 'hub');
    }
  };
  const activeThread = profile.chatThreads?.find(t => t.id === profile.activeThreadId);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        return sessionStorage.getItem('rafiqi_chat_draft_input') || '';
      } catch {}
    }
    return '';
  });

  // Auto-persist draft unsubmitted input across navigation
  useEffect(() => {
    try {
      if (input) {
        sessionStorage.setItem('rafiqi_chat_draft_input', input);
      } else {
        sessionStorage.removeItem('rafiqi_chat_draft_input');
      }
    } catch {}
  }, [input]);
  const [showTasks, setShowTasks] = useState(false);
  const [newTaskInput, setNewTaskInput] = useState("");
  const [showInsights, setShowInsights] = useState(false);
  const [insights, setInsights] = useState<string | null>(null);
  const [isGeneratingInsights, setIsGeneratingInsights] = useState(false);

  // Streamlined, focused Chat Experience: side panels closed by default for maximum clarity
  const [showWorkspace, setShowWorkspace] = useState(false);
  const [showContext, setShowContext] = useState(false);
  const [activeSubjectId, setActiveSubjectId] = useState('sub-1');
  const [studyMinutes, setStudyMinutes] = useState(0);

  // Compact Single-Rectangle Composer & Mouse-collapsible tools
  const [isToolsExpanded, setIsToolsExpanded] = useState(false);
  const [showToolsPanel, setShowToolsPanel] = useState(false);
  // The pedagogy popover kept its own state: the merged tools panel replaced the
  // visible button, so it is opened from the same panel trigger.
  const [showPedagogyPopover, setShowPedagogyPopover] = useState(false);
  const toolsButtonRef = useRef<HTMLButtonElement>(null);
  const toolsPanelRef = useRef<HTMLDivElement>(null);
  // Which answer's overflow menu is open (one at a time).
  const [openActionsId, setOpenActionsId] = useState<string | null>(null);
  const [expandedExplainMessageId, setExpandedExplainMessageId] = useState<string | null>(null);

  // Live timer for study session metrics
  useEffect(() => {
    const timer = setInterval(() => {
      setStudyMinutes(prev => prev + 1);
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  // Dictation Language for STT: One-click toggle between French (France), English (US), and Arabic (Egypt)
  const [dictationLang, setDictationLang] = useState<'fr-FR' | 'en-US' | 'ar-EG'>(() => {
    if (profile.language === 'French') return 'fr-FR';
    if (isArabicLocale(profile.language)) return 'ar-EG';
    return 'en-US';
  });

  // Dynamic visual ergonomics & accessibility states
  const [fontScale, setFontScale] = useState<FontScale>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('rafiqi_chat_font_scale') as FontScale) || 'base';
    }
    return 'base';
  });

  const [isEyeComfort, setIsEyeComfort] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('rafiqi_chat_eye_comfort') === 'true';
    }
    return false;
  });

  const [isBookmarksOpen, setIsBookmarksOpen] = useState(false);
  const [bookmarkedInsights, setBookmarkedInsights] = useState<BookmarkedInsight[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(`rafiqi_chat_bookmarks_${profile.uid || 'guest'}`);
        return saved ? JSON.parse(saved) : [];
      } catch {
        return [];
      }
    }
    return [];
  });

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const handleChangeFontScale = (scale: FontScale) => {
    setFontScale(scale);
    try {
      localStorage.setItem('rafiqi_chat_font_scale', scale);
    } catch {}
  };

  const handleToggleEyeComfort = () => {
    setIsEyeComfort((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('rafiqi_chat_eye_comfort', String(next));
      } catch {}
      return next;
    });
  };

  const handleToggleBookmark = (msg: Message) => {
    setBookmarkedInsights((prev) => {
      const existing = prev.find((b) => b.messageId === msg.id);
      let updated: BookmarkedInsight[];
      if (existing) {
        updated = prev.filter((b) => b.messageId !== msg.id);
        toast.info(
          localize(profile.language, 'Removed from saved insights', 'تمت الإزالة من بنك الأفكار المحفوظة')
        );
      } else {
        const newInsight: BookmarkedInsight = {
          id: `bm-${Date.now()}`,
          messageId: msg.id,
          content: msg.content,
          timestamp: new Date().toISOString(),
          pedagogyStyle: msg.pedagogyStyle || activePedagogyStyle,
        };
        updated = [newInsight, ...prev];
        toast.success(
          localize(profile.language, 'Pinned to saved insights 📌', 'تم تثبيت الفكرة في بنك الأفكار 📌')
        );
      }
      try {
        localStorage.setItem(`rafiqi_chat_bookmarks_${profile.uid || 'guest'}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const handleRemoveBookmark = (bookmarkId: string) => {
    setBookmarkedInsights((prev) => {
      const updated = prev.filter((b) => b.id !== bookmarkId);
      try {
        localStorage.setItem(`rafiqi_chat_bookmarks_${profile.uid || 'guest'}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const handleJumpToMessage = (messageId: string) => {
    const el = document.getElementById(`msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-sky-400');
      setTimeout(() => el.classList.remove('ring-2', 'ring-sky-400'), 2000);
    }
  };

  const handleSimplify = (msg: Message) => {
    const isAr = isArabicLocale(profile.language);
    const simplifyPrompt = isAr
      ? `من فضلك اشرح الرد السابق بأسلوب مبسط جداً وبخطوات واضحة بدون أي تعقيد (ELI5) مع تشبيه من الحياة اليومية.`
      : L(`Please simplify the previous explanation in very clear, straightforward steps (ELI5) with an intuitive real-world analogy.`);
    handleSubmit(undefined, simplifyPrompt);
  };

  const { studentState, recordAnswer, recordPedagogyFeedback } = useStudentState(profile?.uid, profile?.level);
  const [activePedagogyStyle, setActivePedagogyStyle] = useState<PedagogyStyle>(
    (studentState?.activePedagogy as any) || profile?.preferredPedagogyStyle || 'analogies'
  );
  const activePedagogyMeta = PEDAGOGY_STYLES.find(st => st.id === activePedagogyStyle) || PEDAGOGY_STYLES[0];
  const isArabic = isArabicLocale(profile.language);

  // Keep active pedagogy synchronized with real-time student state engine
  useEffect(() => {
    if (studentState?.activePedagogy) {
      setActivePedagogyStyle(studentState.activePedagogy as any);
    }
  }, [studentState?.activePedagogy]);

  // Proactive learning assistant opportunities & grounded insights
  const proactiveOpportunities = React.useMemo(() => {
    if (!studentState) return [];
    return detectProactiveOpportunities(studentState, Date.now(), { maxOpportunities: 2 });
  }, [studentState]);

  const learningInsights = React.useMemo(() => {
    if (!studentState) return [];
    return generateLearningInsights(studentState, Date.now());
  }, [studentState]);

  const activeProactiveOpportunity = proactiveOpportunities[0] || null;
  const activeGroundedInsight = !activeProactiveOpportunity && learningInsights.length > 0 ? learningInsights[0] : null;

  const handleSelectPedagogy = (style: PedagogyStyle) => {
    setActivePedagogyStyle(style);
    if (setProfile) {
      setProfile({ ...profile, preferredPedagogyStyle: style });
    }
    if (profile?.uid) {
      setDoc(doc(db, `users/${profile.uid}`), cleanDataForFirestore({
        preferredPedagogyStyle: style
      }), { merge: true }).catch(() => {});
    }
  };

  const currentThreadId = profile.activeThreadId || Date.now().toString();

  const ensureThreadExists = () => {
    if (!profile.activeThreadId) {
      const newThread = {
        id: currentThreadId,
        title: "New Chat",
        updatedAt: new Date().toISOString()
      };
      const updatedThreads = [...(profile.chatThreads || []), newThread];
      if (setProfile) {
        setProfile({
            ...profile,
            chatThreads: updatedThreads,
            activeThreadId: currentThreadId
        });
      } else {
        profile.chatThreads = updatedThreads;
        profile.activeThreadId = currentThreadId;
      }
      if (profile.uid) {
         setDoc(doc(db, `users/${profile.uid}`), cleanDataForFirestore({ 
           chatThreads: updatedThreads, 
           activeThreadId: currentThreadId 
         }), { merge: true });
      }
    }
  };

  const isMountedRef = useRef(true);

  const handleGenerateInsights = async () => {
    if (!profile.uid) return;
    ensureThreadExists();
    setIsGeneratingInsights(true);
    try {
      const result = await generateProactiveInsights(profile, messages);
      if (isMountedRef.current) {
        setInsights(result);
      }
    } finally {
      if (isMountedRef.current) {
        setIsGeneratingInsights(false);
      }
    }
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile.uid || !newTaskInput.trim()) return;
    ensureThreadExists();

    const newTask: Task = {
      id: `task-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      threadId: currentThreadId,
      content: newTaskInput.trim(),
      completed: false,
      createdAt: new Date().toISOString()
    };

    const updatedTasks = [...(profile.tasks || []), newTask];
    
    setDoc(doc(db, `users/${profile.uid}`), { tasks: updatedTasks }, { merge: true }).catch(err => {
      console.error("Error adding task", err);
    });
    
    setNewTaskInput("");
  };

  const handleToggleTask = (taskId: string) => {
    if (!profile.uid) return;
    const updatedTasks = (profile.tasks || []).map(t => 
      t.id === taskId ? { ...t, completed: !t.completed } : t
    );
    setDoc(doc(db, `users/${profile.uid}`), { tasks: updatedTasks }, { merge: true }).catch(err => {
      console.error("Error toggling task", err);
    });
  };

  const handleDeleteTask = (taskId: string) => {
    if (!profile.uid) return;
    const updatedTasks = (profile.tasks || []).filter(t => t.id !== taskId);
    setDoc(doc(db, `users/${profile.uid}`), { tasks: updatedTasks }, { merge: true }).catch(err => {
      console.error("Error deleting task", err);
    });
  };

  const currentThreadTasks = (profile.tasks || []).filter(t => t.threadId === currentThreadId);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Handle external message injection (e.g. from sign/voice transcription).
  // Deduped so the same injection can't double-send; the ref resets when the
  // parent clears externalMessage, so a repeated phrase still sends next time.
  const lastExternalRef = useRef("");
  useEffect(() => {
    if (!externalMessage) { lastExternalRef.current = ""; return; }
    // If a turn is still streaming, don't drop the message — bail WITHOUT
    // marking it handled. `isLoading` is a dep, so this effect re-runs the
    // moment streaming ends and the queued sentence is sent then.
    if (isLoading) return;
    if (externalMessage === lastExternalRef.current) return;
    lastExternalRef.current = externalMessage;
    if (profile?.accessibilityMode === 'Vocal-Deaf' || profile?.accessibilityMode === 'Sign-Only') {
      handleSubmit(undefined, externalMessage);
    } else {
      setInput(externalMessage);
    }
  }, [externalMessage, isLoading, profile?.accessibilityMode]);

  // Warm up Speech Synthesis voices list on mount
  useEffect(() => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
      const handleVoices = () => {
        window.speechSynthesis.getVoices();
      };
      window.speechSynthesis.addEventListener('voiceschanged', handleVoices);
      return () => window.speechSynthesis.removeEventListener('voiceschanged', handleVoices);
    }
  }, []);

  const stopRef = useRef(false);
  // Aborts the in-flight AI request so pressing Stop actually cancels generation
  // (and stops burning quota) instead of only hiding the stream locally.
  const abortRef = useRef<AbortController | null>(null);
  // Guards against the live Firestore listener clobbering local state mid-turn:
  // while we're sending (and briefly after), a lagging server snapshot of an
  // EARLIER save could otherwise overwrite the freshly completed reply.
  const isSendingRef = useRef(false);
  const lastLocalWriteRef = useRef(0);
  // Tracks the committed message count of the active thread. A remote snapshot
  // that has FEWER messages than this is stale (within the same thread, history
  // only grows) — applying it would erase newer messages, so we skip it.
  const messagesLenRef = useRef(0);

  // iOS soft-keyboard fix: bind the chat shell height to the visual viewport so
  // the composer stays above the keyboard instead of being hidden behind it.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const apply = () => document.documentElement.style.setProperty('--app-h', `${vv.height}px`);
    apply();
    vv.addEventListener('resize', apply);
    vv.addEventListener('scroll', apply);
    return () => {
      vv.removeEventListener('resize', apply);
      vv.removeEventListener('scroll', apply);
      document.documentElement.style.removeProperty('--app-h');
    };
  }, []);

  // Opening the tools panel moves focus to its first item so a keyboard or screen
  // reader lands inside it; Escape closes it and returns focus to the button.
  useEffect(() => {
    if (!showToolsPanel) return;
    const first = toolsPanelRef.current?.querySelector<HTMLElement>('button:not([disabled])');
    first?.focus();
  }, [showToolsPanel]);
  const [streamingText, setStreamingText] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<{ name: string, type: string, data: string, url?: string, localId?: string }[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // The global voice pill (GlobalVoiceControls, mounted by App) floats above the
  // composer instead of sitting in a band reserved underneath it. Publish where the
  // composer's top edge is so the pill can sit just above it, and re-publish when the
  // composer grows or the viewport changes.
  const composerDockRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = composerDockRef.current;
    if (!el) return;
    const publish = () => {
      const clearance = Math.max(0, Math.round(window.innerHeight - el.getBoundingClientRect().top)) + 12;
      document.documentElement.style.setProperty('--rafiqi-voice-bottom', `${clearance}px`);
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    window.addEventListener('resize', publish);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', publish);
      document.documentElement.style.removeProperty('--rafiqi-voice-bottom');
    };
  }, []);
  const [previewFile, setPreviewFile] = useState<{ name: string, type: string, data?: string, url?: string } | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  // Which assistant message is currently being shown on the sign-language avatar
  // (only one at a time to avoid many WebGL contexts).
  const [signingId, setSigningId] = useState<string | null>(null);
  const [isReadingDocument, setIsReadingDocument] = useState(false);

  // Turn OFF the active accessibility mode from the header badge. Modes are
  // sticky (saved to the profile), so a user who tried one while exploring —
  // even on a Normal account — would otherwise stay stuck with the avatar/mic
  // overlay and no obvious way out. Persists so it survives a reload.
  const handleDisableAccessibility = () => {
    if (!window.confirm(localize(profile.language,
      'Turn off accessibility mode? You can switch it back on any time from Accessibility settings.',
      'تقفل وضع الإتاحة؟ تقدر ترجّعه في أي وقت من إعدادات الإتاحة.'))) return;
    window.speechSynthesis?.cancel();
    if (setProfile) setProfile({ ...profile, accessibilityMode: 'None' });
    if (profile.uid) {
      setDoc(doc(db, `users/${profile.uid}`), { accessibilityMode: 'None' }, { merge: true })
        .catch(err => handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`));
    }
  };

  // Spoken-status announcements for read-aloud (a blind user cannot see the
  // button flip back, so start / stop / finish are announced through a live region).
  const [ttsAnnouncement, setTtsAnnouncement] = useState('');
  const stoppedByUserRef = useRef<string | null>(null);
  const ttsAnnounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const announceTts = (text: string) => {
    if (ttsAnnounceTimer.current) clearTimeout(ttsAnnounceTimer.current);
    setTtsAnnouncement('');
    // Clearing first makes the same sentence announce again next time.
    ttsAnnounceTimer.current = setTimeout(() => setTtsAnnouncement(text), 60);
  };

  const handleSpeak = (m: Message) => {
    if (speakingMessageId === m.id) {
      stoppedByUserRef.current = m.id;
      cancelSpeech();
      setSpeakingMessageId(null);
      announceTts(localize(profile.language, 'Reading stopped', 'تم إيقاف القراءة'));
      return;
    }

    setSpeakingMessageId(m.id);
    const messageId = m.id;
    const isAr = isArabicLocale(profile.language);

    // Previously this reimplemented voice selection inline and had no
    // silent-fail handling — a blind/Visual-mode user who can't see the reply
    // got NO feedback at all when the browser silently dropped speak() (most
    // commonly the very first call outside a real user gesture, or no voice
    // installed for their language). Now routed through the shared helper
    // (lib/tts.ts), which detects that case, and we surface it as a toast +
    // clear the "speaking" indicator instead of leaving it stuck.
    announceTts(localize(profile.language, 'Reading the answer aloud', 'جاري قراءة الإجابة'));
    speakText(m.content, profile.language, {
      onEnd: () => {
        // A manual stop already announced itself and cleared the id.
        if (stoppedByUserRef.current === messageId) {
          stoppedByUserRef.current = null;
          return;
        }
        setSpeakingMessageId((prev) => (prev === messageId ? null : prev));
        announceTts(localize(profile.language, 'Finished reading', 'انتهت القراءة'));
      },
      onError: (err) => {
        setSpeakingMessageId((prev) => (prev === messageId ? null : prev));
        if (err === 'audio-play-blocked') {
          toast.warning(
            isAr
              ? 'المتصفح منع تشغيل الصوت تلقائياً. اضغط زر الاستماع مرة تانية عشان يشتغل.'
              : L('The browser blocked automatic audio playback. Tap the listen button again to play it.'),
            isAr ? 'الصوت متوقف' : L('Playback blocked'),
          );
        } else if (err === 'audio-fallback-fail') {
          toast.warning(
            isAr
              ? 'معرفتش أوصل لخدمة الصوت البديلة. اتأكد من اتصالك بالإنترنت وحاول تاني.'
              : L('Could not reach the backup speech service. Check your internet connection and try again.'),
            isAr ? 'تعذّر النطق' : L('Speech unavailable'),
          );
        } else if (err === 'silent-fail' || err === 'synth-error' || err === 'unsupported') {
          toast.warning(
            isAr
              ? 'معرفتش أشغّل الصوت. جرّب تاكد إن صوت اللغة دي متثبت على جهازك، أو استخدم قارئ الشاشة.'
              : L("Couldn't play audio for this reply. Check that a voice for this language is installed, or use a screen reader."),
            isAr ? 'تعذّر النطق' : L('Speech unavailable'),
          );
        }
      },
    });
  };

  const readDocument = async (file: {name: string, type: string, data?: string, url?: string}) => {
    if (isLoading || isReadingDocument) return;
    if (!file.data) return; // the AI needs the inline bytes; a URL-only file can't be re-read
    setIsReadingDocument(true);
    
    try {
      const prompt = `You are an accessibility auditor for the blind. 
      Task: Read and extract all important text and meaningful information from this document: "${file.name}".
      Style: Narrate it slowly and clearly as if reading it to a blind person. 
      Mirror the user's dialect (Standard Arabic, Egyptian Ammiya, or English).
      If it's an image, describe it in high detail. 
      If it's a PDF/Text, read the key chapters and paragraphs.
      Return the full narrated text.`;
      
      // Await the full turn so the "reading…" spinner stays up for the whole
      // narration instead of flashing off the instant the request is fired.
      await handleSubmit(undefined, prompt, [{ name: file.name, type: file.type, data: file.data }]);
    } catch (error) {
      console.error(error);
    } finally {
      setIsReadingDocument(false);
      setPreviewFile(null);
    }
  };

  // STT Logic
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const recognitionRef = useRef<any>(null);
  // Text typed before dictation started — we rebuild input = base + transcript,
  // which is idempotent and prevents the mobile "repeated words" duplication.
  const baseInputRef = useRef("");
  // Live mirror of `input` — onend/onresult are captured once inside the STT
  // effect and close over a stale `input`, so we read the current value here.
  const inputRef = useRef("");
  // True while the user wants to keep listening — lets us auto-restart if the
  // engine ends early (fixes desktop "mic closes immediately").
  const shouldListenRef = useRef(false);

  useEffect(() => {
    onSTTStateChange?.(isListening);
  }, [isListening, onSTTStateChange]);

  useEffect(() => { inputRef.current = input; }, [input]);

  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      const langMap: Record<string, string> = {
        'Arabic': 'ar-SA',
        'Egyptian Ammiya': 'ar-EG',
        'English': 'en-US',
        'French': 'fr-FR',
        'Spanish': 'es-ES',
        'German': 'de-DE'
      };
      recognition.lang = dictationLang || langMap[profile.language || 'English'] || 'en-US';

      const isAr = isArabicLocale(profile.language);

      recognition.onstart = () => setIsListening(true);

      recognition.onend = () => {
        // The engine often stops on its own (silence/timeout). If the user still
        // wants to listen, restart it so dictation feels continuous. Restart on a
        // short delay rather than synchronously: calling start() inside onend can
        // throw InvalidState on some engines and, on repeated no-speech, spins a
        // tight restart loop that pins the CPU. The delay yields the main thread
        // and rechecks the intent flag in case the user toggled off meanwhile.
        if (shouldListenRef.current) {
          // Fold everything finalized so far into the base BEFORE restarting.
          // The next session's results index from 0, and onresult rebuilds
          // input = base + newFinals; without advancing base here, the restart
          // would erase all previously dictated text.
          baseInputRef.current = inputRef.current;
          setTimeout(() => {
            if (!shouldListenRef.current) return;
            try { recognition.start(); } catch { setIsListening(false); }
          }, 300);
          return;
        }
        setIsListening(false);
      };

      recognition.onerror = (event: any) => {
        const err = event?.error;
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          shouldListenRef.current = false;
          setIsListening(false);
          toast.error(
            isAr ? 'مفيش إذن للمايك. اسمح للموقع باستخدام الميكروفون من إعدادات المتصفح.'
                 : L('Microphone permission is blocked. Allow mic access in your browser settings.'),
            isAr ? 'الميكروفون مقفول' : L('Mic blocked'),
          );
        } else if (err !== 'no-speech' && err !== 'aborted') {
          // no-speech/aborted are normal; onend will auto-restart if needed.
          console.warn('Speech recognition error:', err);
        }
      };

      recognition.onresult = (event: any) => {
        // Rebuild the full transcript from ALL results every time (not append),
        // so engines that re-deliver finals can't duplicate words.
        let finalStr = '';
        let interimStr = '';
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res[0].transcript;
          if (res.isFinal) finalStr += text + ' ';
          else interimStr += text;
        }
        const base = baseInputRef.current.trim();
        setInput(((base ? base + ' ' : '') + finalStr).trim());
        setInterimTranscript(interimStr.trim());
      };

      recognitionRef.current = recognition;
    }
    return () => {
      shouldListenRef.current = false;
      try { recognitionRef.current?.stop(); } catch { /* ignore */ }
    };
  }, [profile.language, dictationLang]);

  const toggleListening = () => {
    if (!recognitionRef.current) {
      const isAr = isArabicLocale(profile.language);
      toast.warning(
        isAr ? 'التعرّف على الصوت مش مدعوم في المتصفح ده، جرّب كروم على أندرويد أو سفاري الحديث.' : L('Voice input isn’t supported in this browser. Try Chrome on Android or a recent Safari.'),
        isAr ? 'غير مدعوم' : L('Unsupported'),
      );
      return;
    }
    if (isListening) {
      shouldListenRef.current = false; // user-initiated stop — don't auto-restart
      const finalFullText = (input + (input && interimTranscript ? " " : "") + interimTranscript).trim();
      setInput(finalFullText);
      setInterimTranscript("");
      try { recognitionRef.current?.stop(); } catch { /* ignore */ }
      if (finalFullText && profile.accessibilityMode === 'Visual') {
        const isArabic = isArabicLocale(profile.language);
        const confirmMsg = isArabic ? "تم الإرسال: " + finalFullText : "Sent: " + finalFullText;
        speakText(confirmMsg, profile.language);
      }
      if (finalFullText) {
        handleSubmit(undefined, finalFullText);
      }
    } else {
      // Remember what was already typed so dictation appends, not overwrites.
      baseInputRef.current = input;
      setInterimTranscript("");
      shouldListenRef.current = true;
      try {
        recognitionRef.current.start();
      } catch {
        // start() throws if it's already running — restart cleanly.
        try { recognitionRef.current.stop(); } catch { /* ignore */ }
        setTimeout(() => { try { recognitionRef.current?.start(); } catch { /* ignore */ } }, 150);
      }
    }
  };

  React.useImperativeHandle(ref, () => ({
    toggleSTT: toggleListening
  }));

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopRef.current = true;
      abortRef.current?.abort();
      recognitionRef.current?.stop();
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Sync with active thread by fetching from subcollection
  useEffect(() => {
    if (!profile.uid || !profile.activeThreadId) {
      const isArabic = isArabicLocale(profile.language);
      const welcomeMsg = isArabic 
        ? `رفيقي جاهز. كيف يمكنني مساعدتك في دراساتك في مجال ${FIELD_LABELS_AR[profile.field] || "دراستك"} اليوم؟`
        : (isFrenchActive() ? `Rafiqi est prêt. Comment puis-je vous aider dans vos études${profile.field ? ' de ' + profile.field : ''} aujourd'hui ?` : `Rafiqi Ready. How can I assist your ${profile.field ? profile.field + " " : ""}studies today?`);
        
      setMessages([
        {
          id: 'welcome',
          role: 'assistant',
          content: welcomeMsg,
          timestamp: new Date().toISOString()
        }
      ]);
      return;
    }

    setMessagesLoading(true);
    setMessages([]); // clear the previous thread so it doesn't render under the new thread's title while the snapshot loads
    const path = `users/${profile.uid}/threads/${profile.activeThreadId}`;
    messagesLenRef.current = 0; // new thread — allow its first load through the length guard

    const unsubscribe = onSnapshot(doc(db, path), (snapshot) => {
      // Ignore our own un-acknowledged local writes (echoes) and any snapshot
      // that lands while we're sending or just sent — local state is the source
      // of truth during a turn, so a lagging server copy can't erase the reply.
      if (snapshot.metadata.hasPendingWrites) return;
      if (isSendingRef.current || Date.now() - lastLocalWriteRef.current < 2500) return;
      // Backstop: a snapshot with fewer messages than we already have is treated
      // as a stale echo — but ONLY within a few seconds of our own last write.
      // Beyond that window a genuinely shorter remote state (another device
      // deleting/regenerating) is allowed through, so cross-device edits sync.
      const incomingLen = snapshot.exists() ? (snapshot.data().messages?.length || 0) : 0;
      if (incomingLen < messagesLenRef.current && Date.now() - lastLocalWriteRef.current < 8000) return;

      if (snapshot.exists()) {
        const data = snapshot.data();
        decryptThreadMessages(data, profile.uid).then((incomingMessages) => {
          const incomingLen = incomingMessages.length;
          if (incomingLen < messagesLenRef.current && Date.now() - lastLocalWriteRef.current < 8000) {
            setMessagesLoading(false);
            return;
          }

          if (incomingMessages.length > 0) {
            setMessages(incomingMessages);
          } else {
            // If thread exists in metadata but no messages
            const isArabic = isArabicLocale(profile.language);
            const welcomeMsg = isArabic 
              ? `رفيقي جاهز. كيف يمكنني مساعدتك في دراساتك في مجال ${FIELD_LABELS_AR[profile.field] || "دراستك"} اليوم؟`
              : (isFrenchActive() ? `Rafiqi est prêt. Comment puis-je vous aider dans vos études${profile.field ? ' de ' + profile.field : ''} aujourd'hui ?` : `Rafiqi Ready. How can I assist your ${profile.field ? profile.field + " " : ""}studies today?`);
            setMessages([
              {
                id: 'welcome',
                role: 'assistant',
                content: welcomeMsg,
                timestamp: new Date().toISOString()
              }
            ]);
          }
          setMessagesLoading(false);
        }).catch((err) => {
          console.error('[ChatInterface] Failed to decrypt snapshot messages:', err);
          const isArabic = isArabicLocale(profile.language);
          setMessages([
            {
              id: 'decrypt-notice',
              role: 'assistant',
              content: isArabic
                ? 'تعذّر فك تشفير المحادثات السابقة من هذا الجهاز لاختلاف مفتاح التشفير المحلي. يمكنك متابعة التعلم في محادثة جديدة.'
                : L('Could not decrypt previous messages from this device due to a different local device key. You can continue learning in a new conversation.'),
              timestamp: new Date().toISOString()
            }
          ]);
          setMessagesLoading(false);
        });
      } else {
        // If thread document does not exist yet
        const isArabic = isArabicLocale(profile.language);
        const welcomeMsg = isArabic 
          ? `رفيقي جاهز. كيف يمكنني مساعدتك في دراساتك في مجال ${FIELD_LABELS_AR[profile.field] || "دراستك"} اليوم؟`
          : (isFrenchActive() ? `Rafiqi est prêt. Comment puis-je vous aider dans vos études${profile.field ? ' de ' + profile.field : ''} aujourd'hui ?` : `Rafiqi Ready. How can I assist your ${profile.field ? profile.field + " " : ""}studies today?`);
        setMessages([
          {
            id: 'welcome',
            role: 'assistant',
            content: welcomeMsg,
            timestamp: new Date().toISOString()
          }
        ]);
        setMessagesLoading(false);
      }
    }, (err) => {
      console.error("Error fetching messages:", err);
      setMessagesLoading(false);
    });

    return () => unsubscribe();
  }, [profile.uid, profile.activeThreadId]);

  // Keep the length backstop in sync with whatever is currently rendered.
  useEffect(() => {
    messagesLenRef.current = messages.length;
  }, [messages.length]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading, streamingText, selectedFiles]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    if (!profile.uid) {
         toast.warning(isArabicLocale(profile.language) ? 'يرجى تسجيل الدخول أولاً لإرفاق المستندات والملفات.' : L('Please log in first to attach files.'), isArabicLocale(profile.language) ? 'مطلوب تسجيل الدخول' : L('Authentication Required'));
         return;
    }

    const isAr = isArabicLocale(profile.language);
    const newFiles: { name: string, type: string, data: string, url?: string, localId?: string }[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      // Unique id so the async Storage-URL update targets THIS exact attachment,
      // even when the user adds two identical images (same bytes).
      const localId = `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}`;

      // Word docs aren't readable by the AI — guide the user to PDF instead of
      // silently attaching a file the model will ignore.
      const isWord = /\.docx?$/i.test(file.name) ||
        file.type === 'application/msword' ||
        file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      if (isWord) {
        toast.warning(
          isAr
            ? `ملفات Word (.doc/.docx) مش مقروءة للذكاء الاصطناعي. من فضلك حوّل "${file.name}" لـ PDF وارفعه تاني.`
            : `Word files (.doc/.docx) can't be read by the AI. Please convert "${file.name}" to PDF and upload it again.`,
          isAr ? 'حوّله لـ PDF' : L('Convert to PDF'),
        );
        continue;
      }

      // Limit file size to 10MB to accommodate multi-page PDFs and high-res study materials
      if (file.size > 10 * 1024 * 1024) {
        toast.warning(
          isAr ? `الملف "${file.name}" كبير جداً، الحد الأقصى 10 ميجا.` : `"${file.name}" ${L('is too large — the max is 10 MB.')}`,
          isAr ? 'ملف كبير' : L('File too large'),
        );
        continue;
      }

      let mimeType = (file.type || '').trim().toLowerCase();
      const lowerName = file.name.toLowerCase();
      if (!mimeType || mimeType === 'application/octet-stream') {
        if (lowerName.endsWith('.pdf')) mimeType = 'application/pdf';
        else if (/\.(jpe?g)$/.test(lowerName)) mimeType = 'image/jpeg';
        else if (lowerName.endsWith('.png')) mimeType = 'image/png';
        else if (lowerName.endsWith('.webp')) mimeType = 'image/webp';
        else if (lowerName.endsWith('.txt')) mimeType = 'text/plain';
      }

      // Images: compress so they persist inline in Firestore (no Storage needed).
      if (mimeType.startsWith('image/')) {
        const { data, type } = await compressImage(file);
        if (!data) {
          toast.warning(isAr ? `تعذّر قراءة "${file.name}".` : `${L("Couldn't read")} "${file.name}".`, isAr ? 'خطأ' : L('Error'));
          continue;
        }
        newFiles.push({ name: file.name, type: type || 'image/jpeg', data, url: '', localId });
        continue;
      }

      // PDFs and text documents
      const base64 = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => resolve("");
        reader.readAsDataURL(file);
      });
      const dataStr = base64.split(',')[1];
      if (!dataStr) {
        toast.warning(isAr ? `تعذّر قراءة الملف "${file.name}".` : `${L("Couldn't read")} "${file.name}".`, isAr ? 'خطأ' : L('Error'));
        continue;
      }

      newFiles.push({ name: file.name, type: mimeType || 'application/pdf', data: dataStr, url: "", localId });
    }

    // Show the files and make them available to the AI IMMEDIATELY — the base64
    // `data` is all Gemini needs. Cloud Storage must never block this.
    setSelectedFiles(prev => [...prev, ...newFiles]);
    if (fileInputRef.current) fileInputRef.current.value = ''; // Reset input to allow re-adding the same file

    // Best-effort: upload to Firebase Storage in the background for cross-device
    // persistence. If Storage is misconfigured/blocked, the attachment still works.
    newFiles.forEach(async (att) => {
      try {
        const storageRef = firebaseStorageRef(storage, `users/${profile.uid}/attachments/${Date.now()}_${att.name}`);
        await uploadString(storageRef, att.data, 'base64', { contentType: att.type });
        const url = await getDownloadURL(storageRef);
        if (isMountedRef.current) {
          setSelectedFiles(prev => prev.map(f => (f.localId === att.localId && !f.url ? { ...f, url } : f)));
        }
      } catch (err) {
        console.error("Storage upload error (non-blocking):", err);
      }
    });
  };

  const removeFile = (index: number) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
  };

  const evaluateQuestionQuality = (text?: string): number => {
    const safeText = text || '';
    const length = safeText.length;
    let score = 3; 

    // Logic for Arabic and English complexity
    const isArabic = /[\u0600-\u06FF]/.test(safeText);
    const wordCount = safeText.split(/\s+/).length;

    if (length > 30) score += 1;
    if (length > 60) score += 2;
    if (wordCount > 5) score += 1;
    if (wordCount > 15) score += 2;

    const analyticalTerms = ['how', 'why', 'analyze', 'compare', 'evaluate', 'كيف', 'لماذا', 'حلل', 'قارن', 'قيم'];
    if (analyticalTerms.some(term => safeText.toLowerCase().includes(term))) {
      score += 3;
    }
    
    return Math.min(10, score);
  };

  const handleSubmit = async (e?: React.FormEvent, directInput?: string, overrideAttachments?: { name: string, type: string, data: string }[]) => {
    if (e) e.preventDefault();
    const finalInput = directInput || input;
    const finalAttachments = overrideAttachments || selectedFiles;
    if ((!finalInput.trim() && finalAttachments.length === 0) || isLoading) return;

    // Detect conversational strain & auto-pivot pedagogy if student shows confusion/hesitation
    const strain = detectConversationalStrain(finalInput, activePedagogyStyle);
    let effectivePedagogy = activePedagogyStyle;
    let adaptationReason: string | undefined = undefined;

    if (strain.isConfused) {
      effectivePedagogy = strain.recommendedPedagogy;
      setActivePedagogyStyle(effectivePedagogy);
      adaptationReason = strain.reason;
      if (recordPedagogyFeedback) {
        recordPedagogyFeedback(activePedagogyStyle, false, undefined, 'conversational_confusion');
      }
      const isAr = isArabicLocale(profile.language);
      const isFr = profile.language === 'French';
      const toastMsg = isAr
        ? `تم تكييف الشرح تلقائيًا إلى أسلوب (${PEDAGOGY_STYLES.find(s => s.id === effectivePedagogy)?.labelAr || effectivePedagogy}) لتبسيط المفهوم.`
        : isFr
        ? `Adaptation pédagogique automatique vers (${effectivePedagogy}) pour faciliter la compréhension.`
        : `Automatically adapted pedagogical style to (${PEDAGOGY_STYLES.find(s => s.id === effectivePedagogy)?.labelEn || effectivePedagogy}) to simplify understanding.`;
      toast.info(toastMsg, isAr ? 'تكييف بيداغوجي ذكي' : L('Adaptive Pivot'));
    }

    const qualityScore = evaluateQuestionQuality(finalInput);
    
    let currentThreadId = profile.activeThreadId;
    let isCreatingNewThread = false;
    // When true, we'll upgrade the thread title to an AI-generated, content-based
    // name once the first reply is in (the slice below is just an instant placeholder).
    let shouldAutoTitle = false;

    // Auto-create thread if it doesn't exist
    if (!currentThreadId) {
      currentThreadId = Date.now().toString();
      isCreatingNewThread = true;
      shouldAutoTitle = true;
      const suggestedTitle = finalInput.slice(0, 30) + (finalInput.length > 30 ? '...' : '');
      const newThread = {
        id: currentThreadId,
        title: suggestedTitle,
        updatedAt: new Date().toISOString()
      };
      
      const updatedThreads = [...(profile.chatThreads || []), newThread];
      if (setProfile) {
        setProfile({
            ...profile,
            chatThreads: updatedThreads,
            activeThreadId: currentThreadId
        });
      } else {
        profile.chatThreads = updatedThreads;
        profile.activeThreadId = currentThreadId;
      }
      
      // Persist the new thread creation immediately to the user document
      if (profile.uid) {
         setDoc(doc(db, `users/${profile.uid}`), cleanDataForFirestore({ 
           chatThreads: updatedThreads, 
           activeThreadId: currentThreadId 
         }), { merge: true });
      }
    } else if (
      activeThread &&
      finalInput.trim() &&
      activeThread.title === 'New Chat' &&
      messages.filter(m => m.id !== 'welcome' && m.role === 'user').length === 0
    ) {
      shouldAutoTitle = true;
      const suggestedTitle = finalInput.slice(0, 30) + (finalInput.length > 30 ? '...' : '');
      const updatedThreads = (profile.chatThreads || []).map(t => 
        t.id === activeThread.id ? { ...t, title: suggestedTitle } : t
      );
      
      if (setProfile) {
        setProfile({ ...profile, chatThreads: updatedThreads });
      } else {
        profile.chatThreads = updatedThreads; // Immediate local update
      }
      
      if (profile.uid) {
         setDoc(doc(db, `users/${profile.uid}`), cleanDataForFirestore({ chatThreads: updatedThreads }), { merge: true });
      }
    }

    const userMessage: Message = {
      id: `user-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      role: 'user',
      content: finalInput || "Analyzed attached media.",
      timestamp: new Date().toISOString(),
      attachments: finalAttachments
    };

    const newHistory = [...messages, userMessage];
    setMessages(newHistory);
    
    // Save locally to appropriate Firestore document with Client-Side AES-256-GCM encryption
    if (profile.uid && currentThreadId) {
      const threadPath = `users/${profile.uid}/threads/${currentThreadId}`;
      const historyToSave = cleanMessagesForFirestore(newHistory);
      encryptThreadMessages(historyToSave, profile.uid).then((encryptedDoc) => {
        setDoc(doc(db, threadPath), cleanDataForFirestore(encryptedDoc), { merge: true }).catch(err => {
          handleFirestoreError(err, OperationType.UPDATE, threadPath);
        });
      }).catch((err) => {
        console.error('[ChatInterface] Security Alert: Encryption failed, refusing plaintext persistence (Fail-Closed):', err);
        toast.error('Encryption failed. Message kept in local session only and not saved to cloud.');
      });
    }
    
    // If the user only attached files with no text, give the model a clear instruction.
    const isArSubmit = isArabicLocale(profile.language);
    const strainKeywords = ['مش فاهم', 'مش فاهمه', 'اتلخبطت', 'مش واضحة', 'مش واضح', 'مش مستوعب', 'lost', 'confused', 'dont understand', "don't understand", 'explain simpler'];
    const hasStrain = strainKeywords.some(kw => (finalInput || '').toLowerCase().includes(kw));
    if (hasStrain) {
      toast.info(
        isArSubmit ? 'تم استشعار الحيرة: سأقوم بتبسيط الشرح واستخدام تشبيه ملموس 🌿' : L('Cognitive strain detected: simplifying with a tangible analogy 🌿'),
        isArSubmit ? 'تكييف الشرح' : L('Adaptive Explanation')
      );
    }

    const submittedMessage = finalInput.trim()
      || (finalAttachments.length
        ? "Please analyze the attached file(s) and describe or extract their key content."
        : finalInput);
    setInput("");
    setIsLoading(true);
    stopRef.current = false;
    abortRef.current = new AbortController();
    isSendingRef.current = true;
    lastLocalWriteRef.current = Date.now();
    setStreamingText("");
    const attachmentsToSubmit = [...finalAttachments];
    if (!overrideAttachments) setSelectedFiles([]);

    // Hoisted so the catch block can still recover whatever streamed before an
    // error — never discard text the user already saw being written.
    let lastText = "";
    let streamedAttachments: any[] = [];
    let usedFallback = false;
    try {
      const localSpatial = profile.uid ? getSpatialObjects(profile.uid) : [];
      const studentName = (profile.name || auth.currentUser?.displayName || (profile.email ? profile.email.split('@')[0] : '') || 'Student').trim();
      // The notes a person approved on the memory screen are sent with the
      // question, so the assistant can actually use them. Empty unless memory is
      // on and not paused.
      const approvedMemoryFacts = getAssistantMemoryFacts();
      const calibratedProfile: UserProfile = {
        ...profile,
        name: studentName,
        preferredPedagogyStyle: effectivePedagogy,
        spatialMemories: profile.spatialMemories?.length ? profile.spatialMemories : localSpatial,
        memory: approvedMemoryFacts.length
          ? {
              enabled: true,
              preferredLanguage: profile.memory?.preferredLanguage || profile.language || 'Arabic',
              explanationStyle: profile.memory?.explanationStyle || 'Practical examples first',
              learningGoals: profile.memory?.learningGoals || [],
              knownPreferences: [...(profile.memory?.knownPreferences || []), ...approvedMemoryFacts],
              explicitConfirmedInfo: profile.memory?.explicitConfirmedInfo || [],
              updatedAt: new Date().toISOString(),
            }
          : profile.memory,
      };
      const stream = generateAdaptiveResponseStream(
        submittedMessage,
        calibratedProfile,
        newHistory,
        attachmentsToSubmit,
        abortRef.current?.signal,
        studentState
      );

      for await (const chunk of stream) {
        if (!isMountedRef.current || stopRef.current) break; // user pressed Stop or left
        if ((chunk as any).usedFallback) usedFallback = true;
        if (chunk.text) {
          lastText = chunk.text;
          if (isMountedRef.current) setStreamingText(lastText);
        }
        if (chunk.attachments) {
          streamedAttachments = chunk.attachments;
        }
      }

      const isAr = isArabicLocale(profile.language);

      // If files were sent but the answer came from the text-only fallback
      // provider, it couldn't actually see them — say so plainly.
      if (usedFallback && attachmentsToSubmit.length > 0) {
        toast.warning(
          isAr
            ? 'الرد جه من مزوّد احتياطي نصّي مش بيشوف الصور/الملفات، فالمرفقات اتجاهلت. جرّب تاني بعد شوية عشان يتقري المرفق.'
            : L("The answer came from a text-only fallback that can't see images/files, so your attachment was ignored. Try again shortly to have it read."),
          isAr ? 'المرفق اتجاهل' : L('Attachment skipped'),
        );
      }
      const assistantMessage: Message = {
        id: `assistant-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        role: 'assistant',
        // If the stream produced nothing (e.g. all providers overloaded), show a
        // friendly note instead of a blank bubble — never wipe the conversation.
        content: lastText || (isAr
          ? '⚠️ الذكاء الاصطناعي مشغول دلوقتي. جرّب تاني بعد لحظات 🙏'
          : L('⚠️ The AI is busy right now. Please try again in a moment 🙏')),
        timestamp: new Date().toISOString(),
        attachments: streamedAttachments,
        pedagogyStyle: effectivePedagogy,
        adaptationReason: adaptationReason
      };

      const updatedHistory = [...newHistory, assistantMessage];
      if (isMountedRef.current) {
        setMessages(updatedHistory);
        setStreamingText("");
      }

      // A blind / low-vision student can't see the reply arrive, so read it to
      // them automatically. (The overlay handles this when it's mounted — skip
      // then, or the answer would be spoken twice over itself.)
      if (profile.accessibilityMode === 'Visual' && lastText && !onStreamingUpdate) {
        handleSpeak(assistantMessage);
      }

      if (onStreamingUpdate) {
        // Trigger TTS directly with the finalized AI text
        onStreamingUpdate(""); // force reset
        setTimeout(() => onStreamingUpdate(lastText), 50);
      }

      // Final persistence with Client-Side AES-256-GCM encryption
      if (profile.uid && currentThreadId) {
        const threadPath = `users/${profile.uid}/threads/${currentThreadId}`;
        const historyToSave = cleanMessagesForFirestore(updatedHistory);
        encryptThreadMessages(historyToSave, profile.uid).then((encryptedDoc) => {
          setDoc(doc(db, threadPath), cleanDataForFirestore(encryptedDoc), { merge: true }).catch(err => {
            handleFirestoreError(err, OperationType.UPDATE, threadPath);
          });
        }).catch((err) => {
          console.error('[ChatInterface] Security Alert: Encryption failed, refusing plaintext persistence (Fail-Closed):', err);
          toast.error('Encryption failed. Final response kept in local session only and not saved to cloud.');
        });
      }

      onQuestionEvaluated(qualityScore, lastText.slice(0, 100));

      // Auto-name the chat from its content (ChatGPT-style) after the first
      // reply. Runs in the background; failures are silent (placeholder stays).
      if (shouldAutoTitle && lastText && profile.uid) {
        const threadId = currentThreadId;
        generateChatTitle(submittedMessage, lastText, profile.language)
          .then((title) => {
            if (!title) return;
            // Build from the LATEST threads (not the stale submit-time closure) so
            // this title write can't revert a lastMessageSnippet/updatedAt that
            // onQuestionEvaluated just saved for the same thread.
            const persist = (latest: typeof profile) => {
              const merged = (latest.chatThreads || []).map(t =>
                t.id === threadId ? { ...t, title } : t
              );
              setDoc(doc(db, `users/${latest.uid}`), cleanDataForFirestore({ chatThreads: merged }), { merge: true })
                .catch(() => { /* title is non-critical */ });
              return merged;
            };
            if (setProfile) {
              // App's setProfile is a React state setter — it accepts the
              // functional form at runtime (prop type is narrowed, so cast).
              (setProfile as (u: any) => void)((prev: any) => ({ ...prev, chatThreads: persist(prev) }));
            } else {
              profile.chatThreads = persist(profile);
            }
          })
          .catch(() => { /* keep placeholder title */ });
      }
    } catch (error: any) {
      // User pressed Stop (aborted the fetch) — not a real error. Keep whatever
      // streamed so far and finalize quietly, no error toast.
      if (error?.name === 'AbortError' || stopRef.current) {
        if (lastText) {
          const stopped: Message = {
            id: `assistant-${Date.now()}`,
            role: 'assistant',
            content: lastText,
            timestamp: new Date().toISOString(),
            attachments: streamedAttachments,
            pedagogyStyle: effectivePedagogy,
            adaptationReason: adaptationReason,
          };
          const kept = [...newHistory, stopped];
          setMessages(kept);
          if (syncMessages) syncMessages(kept);
        }
        return; // finally still runs (clears isLoading/streamingText)
      }
      console.error(error);
      const isArabic = isArabicLocale(profile.language);
      // Preserve the user's message. If the model already streamed some text,
      // KEEP it (just flag that it was cut off) instead of throwing it away.
      const errMsg: Message = {
        id: `assistant-err-${Date.now()}`,
        role: 'assistant',
        content: lastText
          ? lastText + (isArabic ? '\n\n⚠️ (الرد اتقطع قبل ما يكمل)' : L('\n\n⚠️ (response was cut off)'))
          : (isArabic
            ? '⚠️ حصلت مشكلة في الاتصال بالذكاء الاصطناعي. جرّب تاني 🙏'
            : L('⚠️ Something went wrong connecting to the AI. Please try again 🙏')),
        timestamp: new Date().toISOString(),
        attachments: streamedAttachments,
        pedagogyStyle: effectivePedagogy,
        adaptationReason: adaptationReason,
      };
      const recovered = [...newHistory, errMsg];
      setMessages(recovered);
      if (syncMessages) syncMessages(recovered);

      toast.error(
        isArabic
          ? `عذراً، حدث خطأ أثناء الاتصال بالخادم: ${error.message || 'يرجى مراجعة حالة الاتصال وإعادة المحاولة'}`
          : `${L('Sorry, an error occurred communicating with the server:')} ${error.message || L('Please verify connection and retry')}`,
        localize(profile.language, "AI Core Disconnection", "فشل الاتصال بالذكاء الاصطناعي"),
        8000,
        {
          label: localize(profile.language, "Retry Now", "إعادة المحاولة"),
          onClick: () => {
            handleSubmit(undefined, submittedMessage, attachmentsToSubmit);
          }
        }
      );
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
        setStreamingText("");
      }
      // Mark the end of the turn and start the post-write cooldown so a lagging
      // server snapshot can't overwrite the just-saved reply.
      lastLocalWriteRef.current = Date.now();
      isSendingRef.current = false;
    }
  };

  const [comparingId, setComparingId] = useState<string | null>(null);

  const handleCompareAI = async (message: Message) => {
    // A missing thread used to make this a silent no-op: the menu closed and
    // nothing happened, which reads as a broken button.
    if (!profile.uid || !profile.activeThreadId) {
      toast.info(localize(profile.language, 'Send a message first, then ask for a second opinion.', 'ابعت رسالة الأول، وبعدين اطلب رأي تاني.'));
      return;
    }
    setComparingId(message.id);

    // Find the previous user message
    const messageIndex = messages.findIndex(m => m.id === message.id);
    let userPrompt = "Provide an optimal response.";
    for (let i = messageIndex - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        userPrompt = messages[i].content;
        break;
      }
    }

    let comparisonText = '';
    try {
      // The provider chain can hang without rejecting, which is what made this
      // look like a dead button. Cap the wait so the user always gets an answer.
      comparisonText = await Promise.race([
        generateBenchmarkComparison(message.content, userPrompt, profile),
        new Promise<string>((_, reject) => setTimeout(() => reject(new Error('timeout')), 45000)),
      ]);
    } catch (err) {
      // Without this the button stayed on "Reviewing…" for good and the failure was invisible.
      console.warn('[ChatInterface] second opinion failed:', err);
      setComparingId(null);
      toast.error(localize(profile.language, 'The second opinion did not come back. Try again in a moment.', 'رأي تاني مجاش. جرّب تاني بعد شوية.'));
      return;
    }
    if (!comparisonText || !comparisonText.trim()) {
      setComparingId(null);
      toast.error(localize(profile.language, 'The second opinion came back empty. Try again.', 'رأي تاني رجع فاضي. جرّب تاني.'));
      return;
    }

    const updatedMessages = messages.map(m => {
      if (m.id === message.id) {
        const existing = m.comparisons || [];
        return {
          ...m,
          // Label this truthfully. No OpenAI model is contacted anywhere in the
          // app — this review comes from the SAME provider chain that wrote the
          // answer (Gemini → Groq → xAI), so calling it a "ChatGPT Assessment"
          // attributed our own output to a competitor's product.
          comparisons: [...existing, { modelName: localize(profile.language, "Second Opinion", "رأي تاني"), content: comparisonText }]
        };
      }
      return m;
    });

    setMessages(updatedMessages);
    setComparingId(null);

    const threadPath = `users/${profile.uid}/threads/${profile.activeThreadId}`;
    const historyToSave = cleanMessagesForFirestore(updatedMessages);
    lastLocalWriteRef.current = Date.now();
    setDoc(doc(db, threadPath), { messages: historyToSave }, { merge: true }).catch(err => {
        handleFirestoreError(err, OperationType.UPDATE, threadPath);
    });
  };

  const handleReactToMessage = async (messageId: string, reactionType: 'up' | 'down') => {
    if (!profile.uid || !profile.activeThreadId) {
      toast.info(localize(profile.language, 'Send a message first, then rate the answer.', 'ابعت رسالة الأول، وبعدين قيّم الإجابة.'));
      return;
    }

    let appliedReaction: 'up' | 'down' | undefined = undefined;
    const updatedMessages = messages.map(m => {
      if (m.id === messageId) {
        const newReaction = m.reaction === reactionType ? undefined : reactionType;
        appliedReaction = newReaction;
        return { ...m, reaction: newReaction };
      }
      return m;
    });

    setMessages(updatedMessages);

    const threadPath = `users/${profile.uid}/threads/${profile.activeThreadId}`;
    const historyToSave = cleanMessagesForFirestore(updatedMessages);
    lastLocalWriteRef.current = Date.now();
    setDoc(doc(db, threadPath), { messages: historyToSave }, { merge: true }).catch(err => {
        handleFirestoreError(err, OperationType.UPDATE, threadPath);
    });

    // Closed-loop Intelligence: emit FEEDBACK_RECORDED and adjust student state pedagogy effectiveness
    if (appliedReaction) {
      const isHelpful = appliedReaction === 'up';
      const targetMsg = messages.find(m => m.id === messageId);
      const pedagogyUsedForMsg = targetMsg?.pedagogyStyle || activePedagogyStyle;

      eventBus.emit('FEEDBACK_RECORDED', profile.uid, {
        messageId,
        pedagogyUsed: pedagogyUsedForMsg,
        helpful: isHelpful,
        conceptId: activeSubjectId,
      });

      recordPedagogyFeedback(
        pedagogyUsedForMsg,
        isHelpful,
        activeSubjectId
      );

      if (!isHelpful) {
        toast.info(
          localize(
            profile.language,
            'Adapting explanation style for upcoming responses...',
            'جاري تكييف أسلوب الشرح للردود القادمة...'
          )
        );
      }
    }
  };

  const handleDownload = (file: {name: string, type: string, data?: string, url?: string}) => {
    const href = attSrc(file);
    if (!href) return;
    const link = document.createElement("a");
    link.href = href;
    if (file.url && !file.data) link.target = '_blank'; // remote file → open/download via URL
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSelectSubject = (subject: StudySubject) => {
    setActiveSubjectId(subject.id);
    const isArabic = isArabicLocale(profile.language);
    const switchPrompt = isArabic
      ? `دعنا نركز الآن على مادة: "${subject.name}". ما هي المفاهيم الأساسية التي سنبدأ بمراجعتها اليوم؟`
      : `Let's focus now on the subject: "${subject.name}". What core concepts should we review today?`;
    handleSubmit(undefined, switchPrompt);
  };

  const handleCiteSource = (source: ContextSource) => {
    const isArabic = isArabicLocale(profile.language);
    const citePrompt = isArabic
      ? `اشرح لي بالتفصيل أحدث الأبحاث والمعلومات المعتمدة من مصدر (${source.name}) حول موضوع دراستنا الحالي.`
      : `Explain in detail the latest verified findings and documentation from (${source.name}) related to our current study topic.`;
    handleSubmit(undefined, citePrompt);
  };

  return (
    <div className={`rf-field-page tool-auto flex-1 flex flex-col text-white overflow-hidden relative selection:bg-[#1769AA]/25 selection:text-white ${isEmbedded ? 'h-full' : 'h-[var(--app-h,100dvh)]'}`}>

      {/* File Preview Modal */}
      <AnimatePresence>
        {previewFile && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-8"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPreviewFile(null);
            }}
          >
            <div className="absolute top-4 right-4 sm:top-6 sm:right-6 flex gap-2">
              {previewFile.data && (
                <>
                  <button 
                    title={getTranslation(profile.language, 'narrateDocument')} 
                    onClick={() => readDocument(previewFile)} 
                    className="text-[#F8FAFC] hover:text-white transition-colors bg-[#112C4F] hover:bg-[#0D4778] p-2.5 rounded-xl border border-[#24476F] flex items-center gap-2 px-3.5 shadow-lg text-xs font-semibold"
                  >
                    <Volume2 className="w-4 h-4 text-[#4B9FE1]" />
                    <span className="hidden sm:inline">{localize(profile.language, 'Hear Content', 'استماع للمحتوى')}</span>
                  </button>
                  <button 
                    title={localize(profile.language, 'Download', 'تنزيل')} 
                    onClick={() => handleDownload(previewFile)} 
                    className="text-[#F8FAFC] hover:text-white transition-colors bg-[#112C4F] hover:bg-[#0D4778] p-2.5 rounded-xl border border-[#24476F] shadow-lg"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                </>
              )}
              <button 
                title={localize(profile.language, 'Close', 'إغلاق')} 
                onClick={() => setPreviewFile(null)} 
                className="text-[#94A3B8] hover:text-white transition-colors bg-[#112C4F] hover:bg-rose-600/80 p-2.5 rounded-xl border border-[#24476F] shadow-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {previewFile.type.startsWith('image/') ? (
              <img
                src={attSrc(previewFile)}
                alt={previewFile.name}
                className="max-w-full max-h-[85vh] object-contain shadow-2xl card"
              />
            ) : previewFile.type.startsWith('video/') ? (
              <video
                src={attSrc(previewFile)}
                controls
                autoPlay
                className="max-w-full max-h-[85vh] shadow-2xl card"
              />
            ) : (previewFile.type === 'application/pdf' || previewFile.name.toLowerCase().endsWith('.pdf')) && previewFile.data ? (
              <div className="w-full max-w-4xl h-[84vh] flex flex-col bg-[#112C4F] border border-[#24476F] rounded-2xl overflow-hidden shadow-2xl">
                <div className="p-3 bg-[#17355C] border-b border-[#24476F] flex items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-400 text-xs font-bold">PDF</span>
                    <span className="text-xs font-semibold text-[#F8FAFC] truncate max-w-md">{previewFile.name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button 
                      onClick={() => readDocument(previewFile)} 
                      disabled={isReadingDocument}
                      className="px-3 py-1.5 bg-[#1769AA] hover:bg-[#4B9FE1] text-[#F8FAFC] rounded-xl font-bold text-xs flex items-center gap-2 shadow transition-all cursor-pointer"
                    >
                      {isReadingDocument ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Volume2 className="w-3.5 h-3.5" />}
                      <span>{localize(profile.language, 'Narrate PDF', 'قراءة الـ PDF')}</span>
                    </button>
                    <button 
                      onClick={() => handleDownload(previewFile)} 
                      className="p-1.5 bg-[#112C4F] hover:bg-[#0D4778] text-[#94A3B8] hover:text-white rounded-xl border border-[#24476F] transition-colors"
                      title={localize(profile.language, 'Download', 'تنزيل')}
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={() => setPreviewFile(null)} 
                      className="p-1.5 bg-[#112C4F] hover:bg-rose-600/80 text-[#94A3B8] hover:text-white rounded-xl border border-[#24476F] transition-colors"
                      title={localize(profile.language, 'Close', 'إغلاق')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <iframe
                  src={`data:application/pdf;base64,${previewFile.data}`}
                  title={previewFile.name}
                  className="w-full flex-1 border-0 bg-[#0A2342]"
                />
              </div>
            ) : (
              <div className="bg-[#112C4F] border border-[#24476F] p-6 sm:p-10 rounded-2xl max-w-lg w-full text-center space-y-4 shadow-2xl">
                <div className="w-16 h-16 rounded-2xl bg-[#1769AA]/20 border border-[#1769AA]/40 flex items-center justify-center mx-auto text-[#4B9FE1]">
                  <FileText className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-bold text-[#F8FAFC]">{previewFile.name}</h3>
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  {localize(
                    profile.language,
                    'Document ready for AI analysis. Click "Hear Content" to have the tutor read it aloud.',
                    'المستند جاهز للتحليل الذكي. اضغط "استماع للمحتوى" لسماعه صوتيًا.'
                  )}
                </p>
                <div className="flex justify-center gap-2 pt-2">
                  <button 
                    onClick={() => readDocument(previewFile)} 
                    disabled={isReadingDocument}
                    className="px-4 py-2 bg-[#1769AA] hover:bg-[#4B9FE1] text-[#F8FAFC] rounded-xl font-bold text-xs flex items-center gap-2 shadow transition-all cursor-pointer"
                  >
                    {isReadingDocument ? <Loader2 className="w-4 h-4 animate-spin" /> : <Volume2 className="w-4 h-4" />}
                    <span>{localize(profile.language, 'Hear Content', 'استماع للمحتوى')}</span>
                  </button>
                  <button 
                    onClick={() => setPreviewFile(null)} 
                    className="px-4 py-2 bg-[#17355C] border border-[#24476F] text-[#94A3B8] hover:text-[#F8FAFC] rounded-xl font-bold text-xs transition-colors cursor-pointer"
                  >
                    {localize(profile.language, 'Close', 'إغلاق')}
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* A. Compact module toolbar (the app shell's GlobalHeader owns navigation chrome) */}

      {/* Main 3-Column AI Study Center Layout */}
      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {/* Left Column: Workspace Panel */}
        <div className={`shrink-0 z-30 transition-all ${
          showWorkspace 
            ? 'fixed inset-y-0 start-0 xl:static flex h-full' 
            : 'hidden'
        }`}>
          <div 
            className="fixed inset-0 bg-black/60 backdrop-blur-sm xl:hidden -z-10" 
            onClick={() => setShowWorkspace(false)} 
          />
          <ChatWorkspacePanel
            profile={profile}
            studentState={studentState}
            isOpen={showWorkspace}
            onClose={() => setShowWorkspace(false)}
            activeSubjectId={activeSubjectId}
            onSelectSubject={handleSelectSubject}
            studyMinutes={studyMinutes}
            messageCount={messages.length}
          />
        </div>

        {/* Center Column: Conversation Area & Composer */}
        <div className="flex flex-col flex-1 min-w-0 h-full relative overflow-hidden bg-[#0A2342]">
          
          {/* In-Session Search Bar */}
          <AnimatePresence>
            {isSearchOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="px-4 py-2.5 bg-[#112C4F] border-b border-[#24476F] flex items-center justify-between gap-3 shadow-md z-20 shrink-0"
              >
                <div className="flex items-center gap-2 flex-1">
                  <Search className="w-4 h-4 text-[#4B9FE1] shrink-0" />
                  <input
                    type="text"
                    aria-label={localize(profile.language, 'Search within this conversation', 'بحث داخل هذه المحادثة')}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={localize(profile.language, 'Search within this conversation...', 'بحث داخل هذه المحادثة...')}
                    className="min-h-[48px] bg-transparent text-[#F8FAFC] text-sm sm:text-sm w-full outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] placeholder:text-[#64748B] font-medium px-4 py-2.5"
                    autoFocus
                  />
                </div>
                {searchQuery.trim() && (
                  <span className="text-xs font-mono text-[#4B9FE1] bg-[#17355C] border border-[#24476F] px-2 py-0.5 rounded-xl shrink-0">
                    {messages.filter(m => m.content?.toLowerCase().includes(searchQuery.toLowerCase())).length}{' '}
                    {localize(profile.language, 'results', 'نتيجة')}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIsSearchOpen(false);
                    setSearchQuery('');
                  }}
                  className="text-[#64748B] hover:text-[#F8FAFC] p-1 rounded-xl hover:bg-[#17355C] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Read-aloud status announcer */}
          <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {ttsAnnouncement}
          </div>

          {/* Screen-reader announcer */}
          <div className="sr-only" role="status" aria-live="assertive" aria-atomic="true">
            {isLoading
              ? getTranslation(profile.language, 'analyzing')
              : ([...messages].reverse().find((m) => m.role !== 'user' && m.id !== 'welcome')?.content || '')}
          </div>

          {/* B. Main Conversation Surface Card */}
          <div className="flex-1 min-h-0 flex flex-col max-w-4xl w-full mx-auto p-[16px] pb-0 overflow-hidden">
            <div className="card flex-1 min-h-0 flex flex-col overflow-hidden relative">

              {/* Scroll Container */}
              <div 
                ref={scrollRef} 
                role="region" 
                aria-label={getTranslation(profile.language, 'aiAssistant')} 
                className={`flex-1 overflow-y-auto p-4 sm:p-6 md:p-8 flex flex-col items-center custom-scrollbar ${profile.accessibilityMode === 'Visual' ? 'pb-[76px]' : ''}`}
              >
                <div className="w-full self-stretch -mx-4 -mt-4 mb-3 sm:-mx-6 sm:-mt-6 md:-mx-8 md:-mt-8">
          {/* Page controls sit in the page flow (Esraa, Dec 2026): the title moved to the single app bar. */}
                <div className="flex items-center gap-2 mx-[16px] mt-[16px] min-h-[44px]">
                  <h1 className="page-title flex-1 min-w-0 truncate max-sm:text-[18px] max-sm:leading-tight">{localize(profile.language, 'Conversation', 'المحادثة')}</h1>
                  {/* Header Right Actions. The dictation pill is its flag only and the
                      cluster is tighter: «المحادثة» needs 75px and had 62 (Esraa, 17 Dec). */}
                              <div className="flex items-center gap-1.5">
                                <ToolSwitcherSlot />
                                {/* Search inside the conversation: the merged header held this
                                    toggle, so it comes back here rather than losing the panel. */}
                                <button
                                  type="button"
                                  onClick={() => setIsSearchOpen(!isSearchOpen)}
                                  aria-label={localize(profile.language, 'Search within this conversation', 'بحث داخل هذه المحادثة')}
                                  title={localize(profile.language, 'Search within this conversation', 'بحث داخل هذه المحادثة')}
                                  className="relative p-2 rounded-xl bg-[#112C4F] border border-[#24476F] hover:border-[#1769AA] text-[#64748B] hover:text-[#F8FAFC] transition-colors focus-visible:ring-2 focus-visible:ring-[#7DD3FC] cursor-pointer"
                                >
                                  <Search className="w-4 h-4" />
                                </button>

                                {/* Bookmarks Toggle */}
                                <button
                                  type="button"
                                  onClick={() => setIsBookmarksOpen(true)}
                                  className="relative p-2 rounded-xl bg-[#112C4F] border border-[#24476F] hover:border-[#1769AA] text-[#64748B] hover:text-[#F8FAFC] transition-colors focus-visible:ring-2 focus-visible:ring-[#7DD3FC] cursor-pointer"
                                  aria-label={localize(profile.language, 'Saved insights', 'بنك الأفكار المحفوظة')}
                                  title={localize(profile.language, 'Saved insights', 'بنك الأفكار المحفوظة')}
                                >
                                  <Bookmark className="w-4 h-4" />
                                  {bookmarkedInsights.length > 0 && (
                                    <span className="absolute -top-1 -end-1 w-4 h-4 rounded-full bg-[#1769AA] text-white text-xs font-bold flex items-center justify-center">
                                      {bookmarkedInsights.length}
                                    </span>
                                  )}
                                </button>
                  
                                {/* Speech Dictation Language Selector pill */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    const langs: Array<'fr-FR' | 'en-US' | 'ar-EG'> = ['fr-FR', 'en-US', 'ar-EG'];
                                    const nextIdx = (langs.indexOf(dictationLang) + 1) % langs.length;
                                    const next = langs[nextIdx];
                                    setDictationLang(next);
                                    if (isListening && recognitionRef.current) {
                                      try { recognitionRef.current.lang = next; } catch {}
                                    }
                                  }}
                                  className="px-2 py-1.5 rounded-xl bg-[#112C4F] border border-[#24476F] hover:border-[#1769AA] text-[#94A3B8] hover:text-[#F8FAFC] text-xs font-bold leading-none transition-colors focus-visible:ring-2 focus-visible:ring-[#7DD3FC] cursor-pointer"
                                  aria-label={localize(profile.language, 'Dictation language', 'لغة الاستماع')}
                                  title={localize(profile.language, 'Click to switch dictation language (FR/EN/AR)', 'اضغط لتبديل لغة الاستماع')}
                                >
                                  {dictationLang === 'fr-FR' ? '🇫🇷' : dictationLang === 'ar-EG' ? '🇪🇬' : '🇬🇧'}
                                </button>
                  
                                {/* Accessibility mode pill (if mode !== 'None') */}
                                {profile.accessibilityMode !== 'None' && (
                                  <button
                                    type="button"
                                    onClick={handleDisableAccessibility}
                                    title={localize(profile.language, 'Accessibility mode is on — click to turn it off', 'وضع الإتاحة شغّال — اضغط لإيقافه')}
                                    aria-label={localize(profile.language, 'Turn off accessibility mode', 'إيقاف وضع الإتاحة')}
                                    className="hidden sm:inline-flex items-center gap-2 px-3 py-1 bg-[#1769AA]/15 text-[#4B9FE1] border border-[#1769AA]/40 hover:bg-[#0D4778]/25 rounded-full text-sm font-bold uppercase tracking-wider transition-colors cursor-pointer"
                                  >
                                    <Accessibility className="w-3.5 h-3.5" />
                                    <span>{profile.accessibilityMode}</span>
                                    <X className="w-3 h-3 opacity-60 hover:opacity-100" />
                                  </button>
                                )}
                  
                              </div>
                </div>
                </div>
                {messagesLoading && messages.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center">
                    <Loader2 className="w-8 h-8 text-[#4B9FE1] animate-spin" />
                  </div>
                ) : (
                  <div className="w-full max-w-3xl space-y-6">

                    {/* Empty Conversation / Welcome State */}
                    {messages.filter((m) => m.role === 'user').length === 0 ? (
                      <div className="flex flex-col items-center justify-center text-center py-4 sm:py-8 space-y-4 w-full animate-fadeIn select-none">
                        {/* Calm Bot Avatar */}
                        <div className="w-14 h-14 card flex items-center justify-center text-[#4B9FE1] shadow-lg">
                          <Bot className="w-7 h-7 text-[#4B9FE1]" />
                        </div>

                        {/* Welcome Heading & Subtitle */}
                        <div className="space-y-2 max-w-lg">
                          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#F8FAFC]">
                            {localize(profile.language, 'Welcome to your AI Tutor', 'مرحبًا بك في المساعد التعليمي')}
                          </h2>
                          <p className="text-xs sm:text-sm text-[#94A3B8] leading-relaxed max-w-md mx-auto">
                            {localize(
                              profile.language,
                              "I'm here to help you understand lessons, solve problems, and sharpen your learning skills.",
                              "أنا هنا لمساعدتك في فهم الدروس، وحل الأسئلة، وتطوير مهاراتك الدراسية."
                            )}
                          </p>
                        </div>

                        {/* 4 Compact Suggestions */}
                        {(() => {
                          const ar = isArabicLocale(profile.language);
                          const f = profile.field || (ar ? 'تخصصك' : 'your topic');
                          const suggestions = ar
                            ? [
                                { 
                                  title: 'شرح درس', 
                                  desc: `شرح مبسط وتدريجي في ${f}`, 
                                  prompt: `اشرح لي أهم درس في ${f} بأسلوب مبسط وتدريجي مع أمثلة عملية وتشبيه واضح من واقع الحياة.`, 
                                  icon: <Lightbulb className="w-4 h-4 text-[#4B9FE1]" /> 
                                },
                                { 
                                  title: 'تلخيص مادة', 
                                  desc: 'استخراج الأفكار الرئيسية والنقاط الجوهرية', 
                                  prompt: `ساعدني في تلخيص أهم نقاط ومفاهيم مادة ${f} بشكل منظم وواضح.`, 
                                  icon: <FileText className="w-4 h-4 text-[#4B9FE1]" /> 
                                },
                                { 
                                  title: 'حل واجب', 
                                  desc: 'توجيه خطوة بخطوة لفهم طريقة الحل', 
                                  prompt: `ساعدني في فهم وحل مسألة دراسية في ${f} خطوة بخطوة مع توضيح طريقة التفكير.`, 
                                  icon: <CheckCircle2 className="w-4 h-4 text-[#4B9FE1]" /> 
                                },
                                { 
                                  title: 'مساعدة في المذاكرة', 
                                  desc: 'أسئلة تدريبية تفاعلية لتثبيت المعلومة', 
                                  prompt: `اطرح عليّ أسئلة تدريبية تفاعلية لاختبار فهمي وتثبيت المفاهيم في مادة ${f}.`, 
                                  icon: <BrainCircuit className="w-4 h-4 text-[#4B9FE1]" /> 
                                },
                              ]
                            : [
                                { 
                                  title: 'Explain a Lesson', 
                                  desc: isFrenchActive() ? `Guidage pas à pas en ${f}` : `Step-by-step guidance in ${f}`, 
                                  prompt: `Explain an important lesson in ${f} in a clear, step-by-step manner with intuitive analogies.`, 
                                  icon: <Lightbulb className="w-4 h-4 text-[#4B9FE1]" /> 
                                },
                                { 
                                  title: 'Summarize a Subject', 
                                  desc: 'Extract key points and core takeaways', 
                                  prompt: `Help me summarize the core concepts and key takeaways of ${f} in a structured format.`, 
                                  icon: <FileText className="w-4 h-4 text-[#4B9FE1]" /> 
                                },
                                { 
                                  title: 'Homework & Problem Help', 
                                  desc: 'Guided reasoning to solve problems step-by-step', 
                                  prompt: `Guide me through solving a practice problem in ${f} step-by-step, clarifying each reasoning step.`, 
                                  icon: <CheckCircle2 className="w-4 h-4 text-[#4B9FE1]" /> 
                                },
                                { 
                                  title: 'Study & Review Assistance', 
                                  desc: 'Interactive quiz questions to test retention', 
                                  prompt: `Quiz me with progressive review questions in ${f} to verify my active retention.`, 
                                  icon: <BrainCircuit className="w-4 h-4 text-[#4B9FE1]" /> 
                                },
                              ];
                          return (
                            // Minimal text chips: same prompts, no card wall.
                            <div className="grid grid-cols-2 gap-2.5 w-full max-w-xl pt-1">
                              {suggestions.map((c) => (
                                <button
                                  key={c.title}
                                  type="button"
                                  onClick={() => handleSubmit(undefined, c.prompt)}
                                  className="min-h-[48px] px-3 py-2 rounded-xl border border-slate-300 shadow-sm bg-white text-slate-800 dark:bg-transparent dark:border-[#24476F] dark:text-[#CBD5E1] text-xs font-semibold leading-normal hover:border-[#1769AA] dark:hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7DD3FC]"
                                >
                                  {L(c.title)}
                                </button>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                    ) : (
                      <>
                        {/* Spaced Retention Warmup Banner */}
                        <RetentionWarmupBanner
                          uid={profile.uid}
                          retentionSchedules={studentState?.retentionSchedules}
                          personalLearningModel={studentState?.personalLearningModel}
                          language={profile.language}
                          onStartRefresher={(conceptId) => {
                            const isAr = isArabicLocale(profile.language);
                            const isFr = profile.language === 'French';
                            // This message is the student's own words, so it names the
                            // concept the way a person would, and never by the key it is
                            // stored under.
                            handleSubmit(undefined, retentionRefresherPrompt(conceptDisplayName(conceptId, isAr, isFr), isAr, isFr));
                          }}
                        />

                        {/* Proactive Assistant Opportunity or Grounded Insight Card */}
                        {activeProactiveOpportunity && (
                          <ProactiveSuggestionCard
                            opportunity={activeProactiveOpportunity}
                            language={profile.language}
                            onAccept={(prompt) => {
                              handleSubmit(undefined, prompt);
                            }}
                          />
                        )}
                        {!activeProactiveOpportunity && activeGroundedInsight && (
                          <ProactiveSuggestionCard
                            insight={activeGroundedInsight}
                            language={profile.language}
                            onAccept={(prompt) => {
                              handleSubmit(undefined, prompt);
                            }}
                          />
                        )}
                      </>
                    )}

                    {/* Messages List */}
                    <AnimatePresence mode="popLayout">
                      {messages.map((m) => (
                        <motion.div
                          key={m.id}
                          id={`msg-${m.id}`}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.98 }}
                          className={`flex flex-col w-full group transition-all ${
                            searchQuery.trim() && m.content?.toLowerCase().includes(searchQuery.toLowerCase()) ? 'ring-2 ring-[#4B9FE1] rounded-2xl p-1 bg-[#1769AA]/10' : ''
                          } ${
                            isArabicLocale(profile.language)
                              ? (m.role === 'user' ? 'items-start text-start' : 'items-end text-end')
                              : (m.role === 'user' ? 'items-end text-end' : 'items-start text-start')
                          }`}
                        >
                          {m.role === 'user' ? (
                            <div className="space-y-2 max-w-[88%] sm:max-w-[78%]">
                              <div className="bg-white dark:bg-[#0D4564] border border-slate-300 dark:border-[#1769AA]/40 text-slate-900 dark:text-[#F8FAFC] px-5 py-3.5 rounded-2xl rounded-ee-sm shadow-md text-sm sm:text-[15px] leading-relaxed">
                                {(m.content || '').split('\n').filter((line) => !/^[Signs:\s*.*]$/i.test(line.trim())).map((line, i) => (
                                  <span key={i} className="block">{line}</span>
                                ))}
                              </div>
                              {m.attachments?.length ? m.attachments.map((file, idx) => (
                                <div key={`${m.id}-att-${idx}`} className="relative group max-w-sm">
                                  <button 
                                    onClick={() => file.data && setPreviewFile(file)}
                                    className={`w-full flex items-center gap-3 p-2.5 bg-[#112C4F] border border-[#24476F] rounded-xl transition-all ${file.data ? 'hover:border-[#1769AA] hover:bg-[#17355C] cursor-pointer' : 'opacity-80 cursor-default'}`}
                                  >
                                    <div className="w-9 h-9 shrink-0 rounded-xl overflow-hidden bg-[#17355C] border border-[#24476F] flex items-center justify-center">
                                      {file.type.startsWith('image/') && file.data ? (
                                        <img src={`data:${file.type};base64,${file.data}`} className="w-full h-full object-cover" alt="" />
                                      ) : (file.type === 'application/pdf' || file.name?.toLowerCase().endsWith('.pdf')) ? (
                                        <span className="text-xs font-bold text-rose-400">PDF</span>
                                      ) : (
                                        <FileText className="w-4 h-4 text-[#4B9FE1]" />
                                      )}
                                    </div>
                                    <div className="text-left flex-1 min-w-0">
                                      <p className="text-xs font-semibold text-[#F8FAFC] truncate w-full">{file.name}</p>
                                      <p className="text-xs text-[#64748B]">
                                        {file.data ? 'Click to View' : 'Media Expired'}
                                      </p>
                                    </div>
                                  </button>
                                </div>
                              )) : null}
                            </div>
                          ) : (
                            <div className="space-y-3 max-w-[94%] sm:max-w-[90%] w-full">
                              {/* Assistant Message Bubble */}
                              <div className="p-5 sm:p-6 card text-[#F8FAFC] leading-relaxed text-sm sm:text-base space-y-4 shadow-md hover:border-[#1769AA] transition-colors w-full">
                                <MarkdownMessage 
                                  content={m.id === 'decrypt_error'
                                    ? localize(
                                        profile.language,
                                        'Message history was encrypted in another session or on a different device. You can sync your device vault recovery key in Settings to view this conversation.',
                                        'سجل المحادثة ده متشفّر من جلسة تانية أو من جهاز تاني. تقدر تزامن مفتاح استرجاع الخزنة بتاعتك من الإعدادات عشان تشوف المحادثة دي.'
                                      )
                                    : m.content} 
                                  fontScale={fontScale}
                                  language={profile.language}
                                  onPrerequisiteClick={(prereqId) => {
                                    const isAr = isArabicLocale(profile.language);
                                    const isFr = profile.language === 'French';
                                    const text = isAr
                                      ? `أريد مراجعة المفهوم الأساسي (${prereqId}) أولاً قبل المتابعة.`
                                      : isFr
                                      ? `Je souhaite revoir le concept prérequis (${prereqId}) avant de continuer.`
                                      : `I'd like to review the prerequisite concept (${prereqId}) before moving on.`;
                                    handleSubmit(undefined, text);
                                  }}
                                />
                              </div>

                              {/* Assistant Attachments */}
                              {m.attachments && m.attachments.length > 0 && (
                                <div className="flex flex-wrap gap-3 mt-3">
                                  {m.attachments.map((file, idx) => (
                                    <div key={`${m.id}-gen-att-${idx}`} className="relative group">
                                      <button
                                        onClick={() => attSrc(file) && setPreviewFile(file)}
                                        className={`flex flex-col items-center gap-2 p-2 bg-[#112C4F] border border-[#24476F] rounded-xl transition-all overflow-hidden ${attSrc(file) ? 'hover:border-[#1769AA] cursor-pointer' : 'opacity-80 cursor-default'}`}
                                      >
                                        {file.type.startsWith('image/') && attSrc(file) ? (
                                          <div className="w-40 h-40 rounded-xl overflow-hidden bg-[#17355C]">
                                            <img src={attSrc(file)} className="w-full h-full object-cover group-hover:scale-105 transition-transform" alt="" />
                                          </div>
                                        ) : null}
                                        <div className="text-center w-full px-1">
                                          <p className="text-xs font-semibold text-[#F8FAFC] truncate max-w-[160px]">{file.name}</p>
                                        </div>
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Second opinions asked for from the actions menu. They were
                                  stored on the message and never drawn, so the button looked
                                  dead even when a comparison came back. */}
                              {Array.isArray(m.comparisons) && m.comparisons.length > 0 && (
                                <div className="mt-3 space-y-2">
                                  {m.comparisons.map((cmp: any, cmpIdx: number) => (
                                    <div
                                      key={`${m.id}-comparison-${cmpIdx}`}
                                      className="rounded-2xl border border-[#24476F] bg-[#112C4F] p-3"
                                    >
                                      <p className="text-[11px] font-black tracking-wide uppercase text-[#4B9FE1] mb-1">
                                        {cmp.modelName || localize(profile.language, 'Second opinion', 'رأي تاني')}
                                      </p>
                                      <p className="text-sm leading-relaxed text-[#F8FAFC] whitespace-pre-wrap" dir="auto">
                                        {cmp.content}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Assistant Message Actions Toolbar — real answers only, never the greeting */}
                              {m.id !== 'welcome' && (
                              <div className="flex items-center gap-2 flex-nowrap pt-1">
                                {/* Listen (icon only): audio stays one tap away on every answer */}
                                {'speechSynthesis' in window && (
                                  <button
                                    type="button"
                                    onClick={() => handleSpeak(m)}
                                    aria-label={
                                      speakingMessageId === m.id
                                        ? localize(profile.language, 'Stop reading this answer', 'إيقاف قراءة هذه الإجابة')
                                        : localize(profile.language, 'Listen to this answer', 'استماع لهذه الإجابة')
                                    }
                                    title={
                                      speakingMessageId === m.id
                                        ? localize(profile.language, 'Stop', 'إيقاف')
                                        : localize(profile.language, 'Listen', 'استماع')
                                    }
                                    className={`w-11 h-11 rounded-xl border transition-colors flex items-center justify-center cursor-pointer focus-visible:ring-2 focus-visible:ring-[#7DD3FC] ${
                                      speakingMessageId === m.id
                                        ? 'bg-rose-600 text-white border-rose-500 shadow-sm animate-pulse'
                                        : 'text-[#94A3B8] bg-[#17355C] border-[#24476F] hover:text-[#F8FAFC] hover:border-[#1769AA]'
                                    }`}
                                  >
                                    {speakingMessageId === m.id ? <Square className="w-3 h-3 fill-current" /> : <Volume2 className="w-4 h-4" />}
                                  </button>
                                )}
                                {comparingId === m.id && (
                                  <span
                                    role="status"
                                    aria-live="polite"
                                    className="text-xs font-bold px-2.5 py-1 min-h-[44px] rounded-xl border border-[#24476F] bg-[#17355C] text-[#94A3B8] flex items-center gap-1"
                                  >
                                    <Scale className="w-3.5 h-3.5 animate-pulse" aria-hidden="true" />
                                    {localize(profile.language, 'Getting a second opinion…', 'بنجيب رأي تاني…')}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleReactToMessage(m.id, 'up')}
                                  className={`text-xs font-bold px-2.5 py-1 min-h-[44px] rounded-xl border transition-colors flex items-center gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-[#7DD3FC] ${
                                    m.reaction === 'up'
                                      ? 'bg-[#1769AA]/20 text-[#4B9FE1] border-[#1769AA]'
                                      : 'text-[#64748B] bg-[#17355C] border-[#24476F] hover:text-[#F8FAFC] hover:border-[#1769AA]'
                                  }`}
                                  title={localize(profile.language, 'Helpful', 'مفيد')}
                                >
                                  <ThumbsUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleReactToMessage(m.id, 'down')}
                                  className={`w-8 h-8 rounded-xl border transition-colors flex items-center justify-center cursor-pointer focus-visible:ring-2 focus-visible:ring-[#7DD3FC] ${
                                    m.reaction === 'down'
                                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                                      : 'text-[#64748B] bg-[#17355C] border-[#24476F] hover:text-[#F8FAFC] hover:border-[#1769AA]'
                                  }`}
                                  title={localize(profile.language, 'Unhelpful', 'غير مفيد')}
                                >
                                  <ThumbsDown className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    // A generated image is delivered as an attachment and rendered in
                                    // the bubble, so its URL must not be pasted into the clipboard.
                                    // Clipboard access is missing in some webviews and rejects in others,
                                    // and this used to fail silently: the button said Copy and nothing
                                    // reached the clipboard with no word to the user.
                                    const text = stripGeneratedImageLinks(m.content);
                                    const done = () => toast.success(localize(profile.language, 'Copied', 'تم النسخ'));
                                    const failed = () => toast.error(localize(profile.language, 'Could not copy. Select the answer text and copy it manually.', 'مقدرناش ننسخ. حدد نص الإجابة وانسخه بنفسك.'));
                                    const fallback = () => {
                                      try {
                                        const area = document.createElement('textarea');
                                        area.value = text;
                                        area.setAttribute('readonly', '');
                                        area.style.position = 'fixed';
                                        area.style.opacity = '0';
                                        document.body.appendChild(area);
                                        area.select();
                                        const ok = document.execCommand('copy');
                                        document.body.removeChild(area);
                                        if (ok) done(); else failed();
                                      } catch {
                                        failed();
                                      }
                                    };
                                    if (navigator.clipboard?.writeText) {
                                      navigator.clipboard.writeText(text).then(done).catch(fallback);
                                    } else {
                                      fallback();
                                    }
                                  }}
                                  className="text-xs font-bold px-2.5 py-1 min-h-[44px] rounded-xl border transition-colors flex items-center gap-1 text-[#64748B] bg-[#17355C] border-[#24476F] hover:text-[#F8FAFC] hover:border-[#1769AA] cursor-pointer focus-visible:ring-2 focus-visible:ring-[#7DD3FC]"
                                  title={localize(profile.language, 'Copy answer', 'نسخ الإجابة')}
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                {/* One labelled overflow control holds the rarer actions.
                                    It is a real button (never hover or long-press) so a screen
                                    reader can name it, open it and read the items. */}
                                <div
                                  className="relative"
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape' && openActionsId === m.id) {
                                      setOpenActionsId(null);
                                      (e.currentTarget.querySelector('button') as HTMLButtonElement | null)?.focus();
                                    }
                                  }}
                                >
                                  <button
                                    type="button"
                                    aria-expanded={openActionsId === m.id}
                                    aria-controls={`answer-actions-${m.id}`}
                                    aria-label={localize(profile.language, 'More answer actions', 'المزيد من إجراءات الإجابة')}
                                    title={localize(profile.language, 'More answer actions', 'المزيد من إجراءات الإجابة')}
                                    onClick={() => setOpenActionsId(openActionsId === m.id ? null : m.id)}
                                    className={`text-xs font-bold px-2.5 py-1 min-h-[44px] rounded-xl border transition-colors flex items-center gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-[#7DD3FC] ${
                                      openActionsId === m.id
                                        ? 'bg-[#1769AA]/20 text-[#4B9FE1] border-[#1769AA]'
                                        : 'text-[#64748B] bg-[#17355C] border-[#24476F] hover:text-[#F8FAFC] hover:border-[#1769AA]'
                                    }`}
                                  >
                                    <MoreHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>{localize(profile.language, 'More', 'المزيد')}</span>
                                  </button>
                                  {openActionsId === m.id && (
                                    <>
                                      <div className="fixed inset-0 z-30" onClick={() => setOpenActionsId(null)} />
                                      <div
                                        id={`answer-actions-${m.id}`}
                                        role="group"
                                        aria-label={localize(profile.language, 'More answer actions', 'المزيد من إجراءات الإجابة')}
                                        className="absolute bottom-full mb-2 start-0 w-56 max-w-[calc(100vw-2rem)] bg-[#112C4F] border border-[#24476F] rounded-2xl p-1.5 shadow-2xl z-40 space-y-1"
                                      >
                                        <button
                                          type="button"
                                          onClick={() => { setOpenActionsId(null); handleReactToMessage(m.id, 'down'); }}
                                          className={`w-full text-start px-2.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer focus-visible:ring-2 focus-visible:ring-[#7DD3FC] ${
                                            m.reaction === 'down'
                                              ? 'bg-rose-500/20 text-rose-300'
                                              : 'text-[#94A3B8] hover:bg-[#17355C] hover:text-[#F8FAFC]'
                                          }`}
                                        >
                                          <ThumbsDown className="w-3.5 h-3.5" aria-hidden="true" />
                                          <span>{localize(profile.language, 'Unhelpful', 'غير مفيد')}</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => { setOpenActionsId(null); handleSimplify(m); }}
                                          className="w-full text-start px-2.5 py-2 rounded-xl text-xs font-bold text-[#94A3B8] hover:bg-[#17355C] hover:text-[#F8FAFC] flex items-center gap-2 transition-all cursor-pointer focus-visible:ring-2 focus-visible:ring-[#7DD3FC]"
                                        >
                                          <Zap className="w-3.5 h-3.5 text-[#4B9FE1]" aria-hidden="true" />
                                          <span>{localize(profile.language, 'Simplify', 'بسّط')}</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => { setOpenActionsId(null); handleToggleBookmark(m); }}
                                          className="w-full text-start px-2.5 py-2 rounded-xl text-xs font-bold text-[#94A3B8] hover:bg-[#17355C] hover:text-[#F8FAFC] flex items-center gap-2 transition-all cursor-pointer focus-visible:ring-2 focus-visible:ring-[#7DD3FC]"
                                        >
                                          <Bookmark className={`w-3.5 h-3.5 text-[#4B9FE1] ${bookmarkedInsights.some((b) => b.messageId === m.id) ? 'fill-current' : ''}`} aria-hidden="true" />
                                          <span>{localize(profile.language, 'Pin', 'تثبيت')}</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={comparingId === m.id}
                                          onClick={() => { setOpenActionsId(null); handleCompareAI(m); }}
                                          className="w-full text-start px-2.5 py-2 rounded-xl text-xs font-bold text-[#94A3B8] hover:bg-[#17355C] hover:text-[#F8FAFC] flex items-center gap-2 transition-all cursor-pointer focus-visible:ring-2 focus-visible:ring-[#7DD3FC] disabled:opacity-50"
                                        >
                                          <Scale className="w-3.5 h-3.5 text-[#4B9FE1]" aria-hidden="true" />
                                          <span>{comparingId === m.id ? localize(profile.language, 'Reviewing…', 'جاري المراجعة…') : localize(profile.language, 'Second opinion', 'رأي تاني')}</span>
                                        </button>
                                      </div>
                                    </>
                                  )}
                                </div>
                              </div>
                              )}

                            </div>
                          )}
                        </motion.div>
                      ))}
                    </AnimatePresence>

                    {/* Loading / Typing State */}
                    {isLoading && (
                      <div className="space-y-3 w-full animate-fadeIn">
                        {streamingText ? (
                          <div className="p-5 sm:p-6 card text-[#F8FAFC] leading-relaxed text-sm sm:text-base space-y-4 shadow-md">
                            <MarkdownMessage content={streamingText} />
                          </div>
                        ) : (
                          <div className="flex items-center gap-3 p-4 bg-[#112C4F] rounded-2xl border border-[#24476F] text-[#94A3B8] text-xs font-semibold">
                            <span className="flex items-center gap-1.5" aria-label={localize(profile.language, 'Assistant is typing', 'المساعد يكتب')}>
                              <span className="w-2 h-2 rounded-full bg-[#1769AA] animate-bounce [animation-delay:-0.3s]" />
                              <span className="w-2 h-2 rounded-full bg-[#1769AA] animate-bounce [animation-delay:-0.15s]" />
                              <span className="w-2 h-2 rounded-full bg-[#1769AA] animate-bounce" />
                            </span>
                            <span>{getTranslation(profile.language, 'analyzing')}</span>
                          </div>
                        )}
                      </div>
                    )}

                  </div>
                )}
              </div>

              {/* C. Fixed Conversation Composer (Anchored at Bottom) */}
              <div ref={composerDockRef} className="shrink-0 px-[12px] pt-[8px] pb-[env(safe-area-inset-bottom,0px)] bg-[#112C4F]" data-testid="chat-composer-dock">
                <div className="w-full space-y-1.5">

                  {/* Selected Files Preview Chips */}
                  <AnimatePresence>
                    {selectedFiles.length > 0 && (
                      <motion.div 
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="flex flex-wrap gap-2 px-1"
                      >
                        {selectedFiles.map((file, i) => (
                          <div key={i} className="flex items-center gap-2 px-2.5 py-1 bg-[#112C4F] rounded-xl border border-[#24476F] shadow-sm">
                            <FileText className="w-3.5 h-3.5 text-[#4B9FE1] shrink-0" />
                            <span className="text-xs font-medium text-[#F8FAFC] truncate max-w-[140px]">{file.name}</span>
                            <button 
                              type="button"
                              onClick={() => removeFile(i)} 
                              className="text-[#64748B] hover:text-rose-400 p-0.5 rounded transition-colors"
                              aria-label={`Remove ${file.name}`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Tools panel backdrop */}
                  {showToolsPanel && (
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setShowToolsPanel(false)}
                    />
                  )}

                  {/* Composer Container Card */}
                  <form onSubmit={handleSubmit} className="relative group">
                    <input
                      type="file"
                      id="chat-file-upload"
                      name="chat-file-upload"
                      aria-label={localize(profile.language, 'Attach images or PDF files', 'إرفاق صور أو مستندات')}
                      ref={fileInputRef}
                      onChange={handleFileChange}
                      className="hidden"
                      multiple
                      accept="image/*,application/pdf,.pdf,.png,.jpg,.jpeg,.webp,.txt"
                    />

                      {/* Tools panel: one button in the composer row opens everything the old
                          tools bar exposed — attach, listen to the last answer, teaching
                          style, quick tools and the study workspace. */}
                      <AnimatePresence>
                        {showToolsPanel && (
                          <motion.div
                            ref={toolsPanelRef}
                            id="chat-tools-panel"
                            role="group"
                            aria-label={localize(profile.language, 'Chat tools', 'أدوات المحادثة')}
                            initial={{ opacity: 0, y: 8, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 8, scale: 0.98 }}
                            transition={{ duration: 0.15 }}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.stopPropagation();
                                setShowToolsPanel(false);
                                toolsButtonRef.current?.focus();
                              }
                            }}
                            className="absolute bottom-full mb-2 start-0 z-[70] w-[min(20rem,calc(100vw-1.5rem))] max-h-[70vh] overflow-y-auto custom-scrollbar rounded-2xl border border-[#24476F] bg-[#112C4F] p-2 shadow-2xl space-y-1"
                          >
                            <div className="px-2 py-1 text-xs font-bold uppercase tracking-wider text-[#4B9FE1] border-b border-[#24476F] pb-1 mb-1">
                              {localize(profile.language, 'Chat tools', 'أدوات المحادثة')}
                            </div>

                            {/* Attach */}
                            <button
                              type="button"
                              onClick={() => { setShowToolsPanel(false); fileInputRef.current?.click(); }}
                              className="w-full text-start px-2.5 py-2 rounded-xl text-xs font-semibold text-[#94A3B8] hover:bg-[#17355C] hover:text-[#F8FAFC] flex items-center gap-2 transition-all cursor-pointer"
                            >
                              <Paperclip className="w-4 h-4 text-[#4B9FE1] shrink-0" />
                              <span>{localize(profile.language, 'Attach an image or PDF', 'إرفاق صورة أو مستند PDF')}</span>
                            </button>
                            <p className="px-2.5 pb-1 text-[11px] text-[#94A3B8]" data-testid="chat-attach-limits">
                              {localize(
                                profile.language,
                                'Images, PDF or TXT, up to 10 MB each. Word files must be saved as PDF first.',
                                'صور أو PDF أو TXT، بحد أقصى 10 ميجا للملف. ملفات Word لازم تتحول PDF الأول.'
                              )}
                            </p>

                            {/* Listen to the last answer */}
                            {'speechSynthesis' in window && (() => {
                              const lastAnswer = [...messages].reverse().find(
                                (m) => m.role !== 'user' && m.id !== 'welcome' && !!m.content
                              );
                              const isSpeaking = !!lastAnswer && speakingMessageId === lastAnswer.id;
                              return (
                                <button
                                  type="button"
                                  disabled={!lastAnswer}
                                  onClick={() => { if (lastAnswer) handleSpeak(lastAnswer); setShowToolsPanel(false); }}
                                  className="w-full text-start px-2.5 py-2 rounded-xl text-xs font-semibold text-[#94A3B8] hover:bg-[#17355C] hover:text-[#F8FAFC] flex items-center gap-2 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  {isSpeaking
                                    ? <Square className="w-4 h-4 text-rose-300 shrink-0" />
                                    : <Volume2 className="w-4 h-4 text-[#4B9FE1] shrink-0" />}
                                  <span>
                                    {isSpeaking
                                      ? localize(profile.language, 'Stop reading the last answer', 'إيقاف قراءة آخر إجابة')
                                      : localize(profile.language, 'Listen to the last answer', 'استماع لآخر إجابة')}
                                  </span>
                                </button>
                              );
                            })()}

                            {/* Teaching style */}
                            <div className="px-2 pt-1 text-xs font-bold uppercase tracking-wider text-[#4B9FE1] border-b border-[#24476F] pb-1 mb-1">
                              {localize(profile.language, 'Pedagogy Style', 'أسلوب الشرح')}
                            </div>
                            <div className="flex flex-wrap gap-1 px-1 pb-1">
                              {PEDAGOGY_STYLES.map((st) => {
                                const isSelected = activePedagogyStyle === st.id;
                                return (
                                  <button
                                    key={st.id}
                                    type="button"
                                    aria-pressed={isSelected}
                                    title={localize(profile.language, st.descriptionEn, st.descriptionAr)}
                                    onClick={() => { handleSelectPedagogy(st.id); setShowToolsPanel(false); }}
                                    className={`px-2 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                                      isSelected
                                        ? 'bg-[#1769AA]/20 border-[#1769AA] text-[#4B9FE1]'
                                        : 'bg-[#17355C] border-[#24476F] text-[#94A3B8] hover:text-[#F8FAFC]'
                                    }`}
                                  >
                                    {isSelected ? '✓ ' : ''}{localize(profile.language, st.labelEn, st.labelAr)}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Quick tools */}
                            <div className="px-2 pt-1 text-xs font-bold uppercase tracking-wider text-[#4B9FE1] border-b border-[#24476F] pb-1 mb-1">
                              {localize(profile.language, 'Quick AI Tools', 'أدوات الذكاء الاصطناعي')}
                            </div>
                            <div className="grid grid-cols-2 gap-1 px-1 pb-1">
                            <button
                              type="button"
                              onClick={() => {
                                handleSubmit(undefined, isArabic ? 'أنشئ بطاقات استذكار تفاعلية (Flashcards) مع أسئلة وإجابات مركزة تلخص أهم المفاهيم التي شرحتها لي الآن.' : L('Generate active recall flashcards with clear questions and answers summarizing the key concepts we just discussed.'));
                                setShowToolsPanel(false);
                              }}
                              className="text-start px-2 py-1.5 rounded-xl text-xs font-semibold leading-tight text-[#94A3B8] hover:bg-[#17355C] hover:text-[#F8FAFC] flex items-center gap-1.5 transition-all cursor-pointer"
                            >
                              <Layers className="w-4 h-4 text-[#4B9FE1] shrink-0" />
                              <span>{localize(profile.language, 'Generate Flashcards', 'إنشاء بطاقات استذكار')}</span>
                            </button>

                            {/* Floating Pedagogy Popover Menu */}
                            <AnimatePresence>
                              {showPedagogyPopover && (
                                <motion.div
                                  initial={{ opacity: 0, y: 8, scale: 0.95 }}
                                  animate={{ opacity: 1, y: 0, scale: 1 }}
                                  exit={{ opacity: 0, y: 8, scale: 0.95 }}
                                  transition={{ duration: 0.15 }}
                                  className="absolute bottom-full mb-2 start-0 w-64 bg-[#112C4F] border border-[#24476F] rounded-2xl p-2 shadow-2xl z-40 space-y-1"
                                >
                                  <div className="px-2 py-1 text-xs font-bold uppercase tracking-wider text-[#4B9FE1] border-b border-[#24476F] pb-1 mb-1">
                                    {localize(profile.language, 'Pedagogy Style', 'أسلوب الشرح')}
                                  </div>
                                  {PEDAGOGY_STYLES.map((st) => {
                                    const isSelected = activePedagogyStyle === st.id;
                                    return (
                                      <button
                                        key={st.id}
                                        type="button"
                                        onClick={() => {
                                          handleSelectPedagogy(st.id);
                                          setShowPedagogyPopover(false);
                                        }}
                                        className={`w-full text-start px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all flex flex-col gap-0.5 cursor-pointer ${
                                          isSelected
                                            ? 'bg-[#1769AA]/20 text-[#4B9FE1] border border-[#1769AA]/40'
                                            : 'text-[#94A3B8] hover:bg-[#17355C] hover:text-[#F8FAFC]'
                                        }`}
                                      >
                                        <div className="flex items-center justify-between">
                                          <span>{localize(profile.language, st.labelEn, st.labelAr)}</span>
                                          {isSelected && <span className="text-[#4B9FE1] text-xs">✓</span>}
                                        </div>
                                        <span className="text-xs text-[#64748B] font-normal leading-normal">
                                          {localize(profile.language, st.descriptionEn, st.descriptionAr)}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>

                          {/* Quick Tools Popover Pill */}
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => {
                                handleSubmit(undefined, isArabic ? 'أعطني 3 مسائل تدريبية متدرجة الصعوبة لاختبار فهمي لما تعلمته للتو، مع تلميحات توجيهية لحل كل مسألة.' : L('Give me 3 progressive practice exercises/problems based on this topic, with guided hints for solving each one.'));
                                setShowToolsPanel(false);
                              }}
                              className="text-start px-2 py-1.5 rounded-xl text-xs font-semibold leading-tight text-[#94A3B8] hover:bg-[#17355C] hover:text-[#F8FAFC] flex items-center gap-1.5 transition-all cursor-pointer"
                            >
                              <BrainCircuit className="w-4 h-4 text-[#4B9FE1] shrink-0" />
                              <span>{localize(profile.language, 'Practice Problems', 'مسائل تدريبية')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                handleSubmit(undefined, isArabic ? 'أعد شرح الفكرة الأخيرة بأسلوب مبسط جداً ومن زاوية مختلفة، واستخدم تشبيهاً واقعياً من الحياة اليومية.' : L('Please re-explain the last concept using a fresh perspective and an intuitive, real-world analogy.'));
                                setShowToolsPanel(false);
                              }}
                              className="text-start px-2 py-1.5 rounded-xl text-xs font-semibold leading-tight text-[#94A3B8] hover:bg-[#17355C] hover:text-[#F8FAFC] flex items-center gap-1.5 transition-all cursor-pointer"
                            >
                              <RotateCcw className="w-4 h-4 text-[#4B9FE1] shrink-0" />
                              <span>{localize(profile.language, 'Re-explain', 'إعادة الشرح بأسلوب آخر')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                handleSubmit(undefined, isArabic ? 'لخص لي هذا الموضوع في 3 نقاط جوهرية مركزة وواضحة جداً (Key Takeaways).' : L('Summarize the core takeaways of this topic into 3 crisp, essential bullet points.'));
                                setShowToolsPanel(false);
                              }}
                              className="text-start px-2 py-1.5 rounded-xl text-xs font-semibold leading-tight text-[#94A3B8] hover:bg-[#17355C] hover:text-[#F8FAFC] flex items-center gap-1.5 transition-all cursor-pointer"
                            >
                              <Lightbulb className="w-4 h-4 text-[#4B9FE1] shrink-0" />
                              <span>{localize(profile.language, 'Key Takeaways', 'الخلاصة وأهم النقاط')}</span>
                            </button>
                            </div>

                            {/* Study workspace (desktop only, as before) */}
                            <button
                              type="button"
                              onClick={() => { setShowWorkspace(!showWorkspace); setShowToolsPanel(false); }}
                              className={`hidden sm:flex w-full text-start px-2.5 py-2 rounded-xl text-xs font-semibold items-center gap-2 transition-all cursor-pointer ${
                                showWorkspace
                                  ? 'bg-[#1769AA]/20 text-[#4B9FE1] border border-[#1769AA]/40'
                                  : 'text-[#94A3B8] hover:bg-[#17355C] hover:text-[#F8FAFC]'
                              }`}
                            >
                              <FolderGit2 className="w-4 h-4 text-[#4B9FE1] shrink-0" />
                              <span>{localize(profile.language, 'Workspace', 'مساحة العمل')}</span>
                              {showWorkspace && <span className="ms-auto text-[#4B9FE1] text-xs">✓</span>}
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>

                    <div className={`relative w-full rounded-3xl bg-[#112C4F] border-2 border-[#24476F] focus-within:border-[#1769AA] transition-all p-1 flex flex-col justify-between ${isListening ? 'ring-2 ring-rose-500/50' : ''}`}>
                      
                      {/* Two rows (Esraa, 17 Dec): the field takes the full width of the
                          composer on its own line - beside four buttons it was squeezed to
                          57px. The controls wrap under it on one 48px line. */}
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        {/* Tools button: opens the panel that holds attach, listen to the
                            last answer, teaching style, quick tools and the workspace
                            (min 44x44px target) */}
                        <button
                          ref={toolsButtonRef}
                          type="button"
                          onClick={() => setShowToolsPanel(!showToolsPanel)}
                          aria-expanded={showToolsPanel}
                          aria-controls="chat-tools-panel"
                          aria-label={localize(profile.language, 'Chat tools', 'أدوات المحادثة')}
                          title={localize(profile.language, 'Chat tools', 'أدوات المحادثة')}
                          className={`order-2 w-11 h-11 min-w-[44px] rounded-full flex items-center justify-center transition-colors focus-visible:ring-2 focus-visible:ring-[#7DD3FC] cursor-pointer ${
                            showToolsPanel ? 'bg-[#1769AA]/20 text-[#4B9FE1]' : 'text-[#64748B] hover:text-[#F8FAFC] hover:bg-[#17355C]'
                          }`}
                        >
                          <Sparkles className="w-4 h-4" />
                        </button>

                        {/* Message Input Textarea */}
                        <textarea
                          id="chat-composer"
                          name="chat-composer"
                          rows={1}
                          aria-label={getTranslation(profile.language, 'typeMessage')}
                          placeholder={isListening ? (localize(profile.language, "Listening...", 'جاري الاستماع...')) : (localize(profile.language, "Type a message...", "اكتب رسالتك..."))}
                          value={input + (interimTranscript ? (input ? " " : "") + interimTranscript : "")}
                          onChange={(e) => setInput(e.target.value)}
                          onInput={(e) => {
                            // Grow with the text up to four lines, then scroll inside the box.
                            const el = e.currentTarget;
                            const sc = scrollRef.current;
                            // Growing the composer steals height from the conversation, so keep
                            // the view pinned to the newest message when it already was.
                            const wasPinned = !!sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 40;
                            el.style.height = 'auto';
                            const next = Math.min(el.scrollHeight, 120);
                            el.style.height = next + 'px';
                            el.style.overflowY = el.scrollHeight > 112 ? 'auto' : 'hidden';
                            if (wasPinned && sc) requestAnimationFrame(() => { sc.scrollTop = sc.scrollHeight; });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              if (!isLoading && (input.trim() || selectedFiles.length > 0)) handleSubmit();
                            }
                          }}
                          disabled={isLoading}
                          className="order-1 basis-full w-full min-w-0 bg-transparent text-[#F8FAFC] placeholder-[#64748B] border-0 px-2.5 py-2.5 outline-none resize-none min-h-[48px] max-h-[112px] text-sm leading-relaxed custom-scrollbar disabled:opacity-50"
                        />

                        {/* Microphone Button (min 44x44px target) */}
                        <button
                          type="button"
                          onClick={toggleListening}
                          aria-label={isListening ? localize(profile.language, "Stop voice input", "إيقاف الإدخال الصوتي") : localize(profile.language, "Start voice input", "بدء الإدخال الصوتي")}
                          title={isListening ? "Listening... (Tap to stop)" : "Tap to Speak (Voice Input)"}
                          className={`order-3 w-10 h-10 min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center transition-all focus-visible:ring-2 focus-visible:ring-[#7DD3FC] cursor-pointer ${
                            isListening 
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 animate-pulse' 
                              : 'text-[#64748B] hover:text-[#F8FAFC] hover:bg-[#17355C]'
                          }`}
                        >
                          {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                        </button>

                        {/* Listen to the latest answer (icon only, beside the input) */}
                        {'speechSynthesis' in window && (() => {
                          const lastAnswer = [...messages].reverse().find(
                            (m) => m.role !== 'user' && m.id !== 'welcome' && !!m.content
                          );
                          const isSpeaking = !!lastAnswer && speakingMessageId === lastAnswer.id;
                          return (
                            <button
                              type="button"
                              disabled={!lastAnswer}
                              onClick={() => lastAnswer && handleSpeak(lastAnswer)}
                              aria-label={
                                isSpeaking
                                  ? localize(profile.language, 'Stop reading the last answer', 'إيقاف قراءة آخر إجابة')
                                  : localize(profile.language, 'Listen to the last answer', 'استماع لآخر إجابة')
                              }
                              title={
                                isSpeaking
                                  ? localize(profile.language, 'Stop', 'إيقاف')
                                  : localize(profile.language, 'Listen', 'استماع')
                              }
                              className={`order-4 w-[44px] h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition-all focus-visible:ring-2 focus-visible:ring-[#7DD3FC] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                isSpeaking
                                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 animate-pulse'
                                  : 'text-[#64748B] hover:text-[#F8FAFC] hover:bg-[#17355C]'
                              }`}
                            >
                              {isSpeaking ? <Square className="w-3.5 h-3.5 fill-current" /> : <Volume2 className="w-4 h-4" />}
                            </button>
                          );
                        })()}

                        {/* Send or Stop Generation Button */}
                        {isLoading ? (
                          <button
                            type="button"
                            onClick={() => { stopRef.current = true; abortRef.current?.abort(); }}
                            title={localize(profile.language, "Stop generating", "إيقاف التوليد")}
                            aria-label={localize(profile.language, "Stop generating", "إيقاف التوليد")}
                            className="order-5 ms-auto w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-[#0D4564] text-[#F8FAFC] hover:bg-[#17355C] border border-[#24476F] flex items-center justify-center transition-all focus-visible:ring-2 focus-visible:ring-[#7DD3FC] cursor-pointer"
                          >
                            <Square className="w-3.5 h-3.5 fill-current" />
                          </button>
                        ) : (
                          <button
                            type="submit"
                            disabled={!input.trim() && selectedFiles.length === 0}
                            aria-label={localize(profile.language, "Send message", "إرسال")}
                            className="order-5 ms-auto w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-[#1769AA] hover:bg-[#4B9FE1] text-[#F8FAFC] disabled:bg-[#43566B] disabled:text-[#64748B] disabled:cursor-not-allowed flex items-center justify-center transition-all shadow-md active:scale-95 focus-visible:ring-2 focus-visible:ring-[#7DD3FC] cursor-pointer"
                          >
                            <Send className="w-4 h-4" />
                          </button>
                        )}
                      </div>


                    </div>
                  </form>

                </div>
              </div>

            </div>
          </div>

        </div>

        {/* Right Column: Context & Citations Panel */}
        <div className={`shrink-0 z-30 transition-all ${
          showContext 
            ? 'fixed inset-y-0 end-0 xl:static flex h-full' 
            : 'hidden'
        }`}>
          <div 
            className="fixed inset-0 bg-black/60 backdrop-blur-sm xl:hidden -z-10" 
            onClick={() => setShowContext(false)} 
          />
          <ChatContextPanel
            profile={profile}
            studentState={studentState}
            isOpen={showContext}
            onClose={() => setShowContext(false)}
            onCiteSource={handleCiteSource}
            messageCount={messages.length}
          />
        </div>
      </div>

      {/* Bookmarks Drawer */}
      <ChatBookmarksDrawer
        isOpen={isBookmarksOpen}
        onClose={() => setIsBookmarksOpen(false)}
        bookmarks={bookmarkedInsights}
        onRemoveBookmark={handleRemoveBookmark}
        onJumpToMessage={handleJumpToMessage}
        language={profile.language}
      />

    </div>
  );
});

export default ChatInterface;
