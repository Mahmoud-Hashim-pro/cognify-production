import { localize, isArabicLocale, getTranslation, L } from '../lib/translations';
import React, { useState, useEffect, useRef } from "react";
import { UserProfile, CognitiveLevel, UserRole, ChatThread } from "../types";
import { 
  User, 
  Settings, 
  MessageSquare, 
  AlertCircle, 
  Database, 
  LogOut, 
  Plus, 
  X, 
  Moon, 
  Sun, 
  Mic, 
  Sparkles, 
  Shield, 
  Eye, 
  Ear, 
  Layers, 
  ShieldCheck, 
  Zap, 
  BookOpen, 
  LayoutDashboard, 
  Headphones, 
  Compass, 
  Briefcase, 

  Home,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  Sliders,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw
} from "lucide-react";
import { logout, db, cleanDataForFirestore } from "../lib/firebase";
import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { createPortal } from "react-dom";
import { isAdminUser } from "../lib/roles";
import { AppView } from "../lib/access";
import type { DisabilityTab } from "./DisabilityModeView";
import { BrandLogo } from "./ui/BrandLogo";
import { PRODUCT_SECTIONS, ProductSectionId, getSectionIconComponent } from "../lib/sections";

export interface SidebarProps {
  profile: UserProfile;
  setProfile: (profile: UserProfile) => void;
  currentView: AppView;
  setCurrentView: (view: any) => void;
  activeDisabilityTab?: DisabilityTab;
  onSelectDisabilityTab?: (tab: DisabilityTab) => void;
  currentSection?: ProductSectionId | null;
  onSelectSection?: (section: ProductSectionId | null) => void;
  isDarkMode: boolean;
  toggleTheme: () => void;
  onClose?: () => void;
  onLogout?: () => void;
}

export default function Sidebar({ 
  profile, 
  setProfile, 
  currentView, 
  setCurrentView, 
  activeDisabilityTab,
  onSelectDisabilityTab,
  currentSection,
  onSelectSection,
  isDarkMode, 
  toggleTheme, 
  onClose,
  onLogout,
}: SidebarProps) {
  // Collapsible sidebar state for desktop
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('rafiqi_sidebar_collapsed');
      // First visit on a wide screen: start slim so the page has room (the Sections menu in the top bar covers navigation)
      if (stored === null) return typeof window !== 'undefined' && window.innerWidth >= 1280;
      return stored === 'true';
    } catch {
      return false;
    }
  });

  const toggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('rafiqi_sidebar_collapsed', String(next));
      } catch {}
      return next;
    });
  };

  const handleChange = (key: keyof UserProfile, value: string) => {
    const updated = { ...profile, [key]: value };
    setProfile(updated);
    if (profile.uid && db) {
      setDoc(doc(db, `users/${profile.uid}`), cleanDataForFirestore({ [key]: value }), { merge: true }).catch(() => {});
    }
  };

  const isAdmin = isAdminUser(profile);
  const isAr = isArabicLocale(profile.language);
  const t = (en: string, ar: string) => (isAr ? ar : L(en));

  const navigateToDisabilityTab = (tab: DisabilityTab) => {
    onClose?.();
    try {
      localStorage.setItem('rafiqi_default_disability_tab', tab);
    } catch {}
    if (onSelectDisabilityTab) {
      onSelectDisabilityTab(tab);
    }
    setCurrentView('disability');
  };

  const startNewChat = () => {
    onClose?.();
    const existingNewChat = profile.chatThreads?.find((t) => (t.title === 'New Chat' || t.title === 'محادثة جديدة') && !t.lastMessageSnippet);
    if (existingNewChat) {
      setProfile({ ...profile, activeThreadId: existingNewChat.id });
      setCurrentView('chat');
      return;
    }
    const newThread: ChatThread = { id: Date.now().toString(), title: t('New Chat', 'محادثة جديدة'), updatedAt: new Date().toISOString() };
    setProfile({ ...profile, chatThreads: [...(profile.chatThreads || []), newThread], activeThreadId: newThread.id });
    setCurrentView('chat');
  };

  const switchThread = (threadId: string) => {
    onClose?.();
    setProfile({ ...profile, activeThreadId: threadId });
    setCurrentView('chat');
  };

  // ── Deleting a conversation is a two-step action with an undo ──
  // Before this, «حذف المحادثة» and «مسح جميع المحادثات» deleted on the first
  // click, said nothing, and could not be undone. Now the click opens a
  // confirmation that names what will go, the result is announced, and the
  // conversation (with its stored messages) can be put back.
  const [pendingDelete, setPendingDelete] = useState<{ kind: 'single' | 'all'; threads: ChatThread[] } | null>(null);
  const [deleteAnnouncement, setDeleteAnnouncement] = useState<string>('');
  const [undoAvailable, setUndoAvailable] = useState<boolean>(false);
  const undoRef = useRef<{ threads: ChatThread[]; docs: Record<string, any>; activeThreadId?: string } | null>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (pendingDelete) cancelDeleteRef.current?.focus();
  }, [pendingDelete]);

  const threadTitle = (thread: ChatThread) =>
    !thread.title || thread.title === 'New Chat' || thread.title === 'محادثة جديدة'
      ? t('New Chat', 'محادثة جديدة')
      : thread.title;

  const confirmDeleteThreads = async () => {
    if (!pendingDelete) return;
    const { kind, threads } = pendingDelete;
    const ids = new Set(threads.map((thread) => thread.id));
    const remaining = (profile.chatThreads || []).filter((thread) => !ids.has(thread.id));
    const nextActive = profile.activeThreadId && ids.has(profile.activeThreadId)
      ? (remaining.length ? remaining[remaining.length - 1].id : undefined)
      : profile.activeThreadId;

    // Keep the stored documents so undo restores the messages, not just the row.
    const docs: Record<string, any> = {};
    if (profile.uid) {
      for (const thread of threads) {
        try {
          const snapshot = await getDoc(doc(db, `users/${profile.uid}/threads/${thread.id}`));
          if (snapshot.exists()) docs[thread.id] = snapshot.data();
        } catch (err) {
          console.warn('Could not read the conversation before deleting it:', err);
        }
      }
    }

    undoRef.current = { threads, docs, activeThreadId: profile.activeThreadId };
    setUndoAvailable(true);
    setPendingDelete(null);
    setProfile({ ...profile, chatThreads: remaining, activeThreadId: nextActive });
    if (profile.uid) {
      threads.forEach((thread) => {
        deleteDoc(doc(db, `users/${profile.uid}/threads/${thread.id}`)).catch((err) => console.error(err));
      });
    }

    const message = kind === 'single'
      ? (isAr
          ? `اتحذفت المحادثة «${threadTitle(threads[0])}». تقدر ترجعها بزرار التراجع.`
          : L(`Deleted the conversation "${threadTitle(threads[0])}". You can undo this.`))
      : (isAr
          ? `اتحذفت ${threads.length} محادثات. تقدر ترجعهم بزرار التراجع.`
          : L(`Deleted ${threads.length} conversations. You can undo this.`));
    setDeleteAnnouncement(message);
  };

  const undoDelete = async () => {
    const snapshot = undoRef.current;
    if (!snapshot) return;
    const restored = [...snapshot.threads, ...(profile.chatThreads || [])];
    setProfile({
      ...profile,
      chatThreads: restored,
      activeThreadId: snapshot.activeThreadId || profile.activeThreadId,
    });
    if (profile.uid) {
      for (const thread of snapshot.threads) {
        const path = doc(db, `users/${profile.uid}/threads/${thread.id}`);
        const data = snapshot.docs[thread.id];
        if (data) {
          setDoc(path, data).catch((err) => console.error(err));
        }
      }
    }
    undoRef.current = null;
    setUndoAvailable(false);
    const message = isAr
      ? `رجعت ${snapshot.threads.length} محادثة زي ما كانت.`
      : L(`Restored ${snapshot.threads.length} conversation(s).`);
    setDeleteAnnouncement(message);
  };

  // ── GROUP 1: MAIN NAVIGATION (HOME ONLY) ──
  // Note: Visual Assistant (المساعد البصري) is primary feature of Section 1 (See & Understand)
  const isHomeActive = currentView === 'disability' && !currentSection && (activeDisabilityTab === 'hub' || !activeDisabilityTab);
  const handleHomeClick = () => {
    onClose?.();
    if (onSelectSection) onSelectSection(null);
    navigateToDisabilityTab('hub');
    window.location.hash = '#disability/hub';
  };

  // ── GROUP 2: OFFICIAL SIX PRODUCT SECTIONS (1 TO 6) ──
  const primarySectionItems = PRODUCT_SECTIONS.map((sec) => ({
    id: sec.id,
    numericOrder: sec.numericOrder,
    label: isAr ? `${sec.numericOrder}. ${sec.titleAr}` : `${sec.numericOrder}. ${L(sec.titleEn)}`,
    shortTitle: isAr ? sec.titleAr : L(sec.titleEn),
    icon: getSectionIconComponent(sec.iconName),
    action: () => {
      onClose?.();
      if (onSelectSection) {
        // The app owns the destination: it opens the section's first tool and
        // writes the matching hash. Writing `#<section>` here afterwards used
        // to overwrite that route, so the tap landed back on the section grid.
        onSelectSection(sec.id);
        return;
      }
      setCurrentView('disability');
      window.location.hash = `#${sec.id}`;
    },
    active: (currentView === 'disability' && currentSection === sec.id) || (sec.id === 'personalize' && (currentView === 'settings' || (currentView === 'disability' && !currentSection && activeDisabilityTab === 'settings'))),
  }));

  // Removed (Esraa, Dec 2026): الدعم والمساعدة drawer entry duplicated the support
  // center's real home inside التخصيص والإعدادات (دائرة الرعاية). One door only.

  const navBtn = (active: boolean) =>
    `group flex items-center ${isCollapsed ? 'justify-center px-2' : 'gap-3 px-3'} w-full min-h-[48px] py-2 rounded-[12px] text-[13px] font-medium text-start transition-all relative select-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:outline-none cursor-pointer ${
      active
        ? isDarkMode
          ? 'bg-[#C9A227]/20 border border-[#C9A227]/50 text-white font-bold shadow-xs'
          : 'bg-[#C9A227]/10 border border-[#C9A227]/30 text-rafiqi-primary-dark font-bold shadow-xs'
        : isDarkMode
          ? 'text-[#D6D3CB] hover:bg-[#1A1A1F] hover:text-white border border-transparent hover:border-[#232327]'
          : 'text-[#3A3A40] hover:bg-[#C9A227]/5 hover:text-[#08080A] border border-transparent hover:border-[#C9A227]/20'
    }`;

  const navIcon = (active: boolean) => 
    `w-[18px] h-[18px] shrink-0 transition-transform group-hover:scale-105 group-focus-visible:scale-105 ${
      active ? 'text-[#C9A227] dark:text-[#E4C766]' : 'text-[#6E6E75] dark:text-[#A7A7AD] group-hover:text-[#C9A227] dark:group-hover:text-[#E4C766]'
    }`;

  const userInitial = (profile.name || profile.email || 'U').trim().charAt(0).toUpperCase();

  return (
    <aside 
      aria-label={t('Main Navigation Sidebar', 'شريط التنقل الجانبي الرئيسي')}
      className={`rf-chrome ${
        isCollapsed ? 'w-[74px]' : 'w-[280px]'
      } max-w-[85vw] h-full shrink-0 ${
        isDarkMode 
          ? 'bg-[#141419] text-[#D6D3CB] border-[#1A1A1F]' 
          : 'bg-white text-[#1A1A1F] border-[#E4C766]'
      } border-e backdrop-blur-2xl flex flex-col px-3 py-4 select-none transition-[width] duration-200`}
    >
      {/* ── Brand Logo Header & Mobile Close ── */}
      <div className="flex items-center justify-between px-1 pb-1">
        {isCollapsed ? (
          <button
            type="button"
            onClick={toggleCollapse}
            className="w-10 h-10 mx-auto rounded-[12px] bg-gradient-to-tr from-[#B08F1F] to-[#C9A227] flex items-center justify-center text-white shadow-xs font-black text-base cursor-pointer focus-visible:ring-2 focus-visible:ring-[#C9A227] outline-none"
            title={t('Expand sidebar', 'توسيع القائمة')}
            aria-label={t('Expand sidebar', 'توسيع القائمة')}
          >
            R
          </button>
        ) : (
          <BrandLogo
            variant="horizontal"
            size="md"
            badgeText="A11y"
            subtitle={t('Your Everyday Companion', 'رفيقك اليومي للإتاحة')}
          />
        )}

        {/* Mobile Close Button */}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className={`lg:hidden p-1.5 rounded-[12px] ${
              isDarkMode ? 'text-[#A7A7AD] hover:text-white hover:bg-[#141419]' : 'text-[#6E6E75] hover:text-[#08080A] hover:bg-[#F4F1EA]'
            } transition-colors shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:outline-none`}
            aria-label={t('Close navigation drawer', 'إغلاق القائمة')}
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        )}

        {/* Desktop Collapse Toggle Button (When expanded) */}
        {!isCollapsed && (
          <button
            type="button"
            onClick={toggleCollapse}
            className={`hidden lg:flex p-1.5 rounded-[12px] ${
              isDarkMode ? 'text-[#A7A7AD] hover:text-white hover:bg-[#141419]' : 'text-[#6E6E75] hover:text-[#08080A] hover:bg-[#F4F1EA]'
            } transition-colors shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:outline-none`}
            title={t('Collapse sidebar', 'طي الشريط الجانبي')}
            aria-label={t('Collapse sidebar', 'طي الشريط الجانبي')}
          >
            <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* ── Primary Action: New Assistive Chat ── */}
      <div className="mt-2.5">
        <button
          type="button"
          onClick={startNewChat}
          title={getTranslation(profile.language, 'newThread')}
          className={`w-full min-h-[48px] flex items-center justify-center gap-2 py-2 px-2.5 rounded-[12px] bg-rafiqi-primary hover:bg-rafiqi-primary-dark active:bg-[#1A1A1F] text-white font-bold text-xs uppercase tracking-wider shadow-sm shadow-[#C9A227]/20 active:scale-[0.98] transition-all cursor-pointer focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:outline-none`}
        >
          <Plus className="w-4 h-4 text-white shrink-0" aria-hidden="true" />
          {!isCollapsed && <span>{getTranslation(profile.language, 'newThread')}</span>}
        </button>
      </div>

      {/* ── Scrollable Navigation Container ── */}
      <nav className="flex-1 overflow-y-auto custom-scrollbar -mx-1 my-2.5 px-1 flex flex-col gap-1">
        
        {/* ── 1. MAIN (HOME ONLY) ── */}
        <div className="flex flex-col gap-0.5">
          {!isCollapsed && (
            <div className={`text-xs font-bold ${isDarkMode ? 'text-[#6E6E75]' : 'text-[#A7A7AD]'} tracking-wider px-3 pb-1 uppercase`}>
              {t('Main', 'الرئيسية')}
            </div>
          )}
          <button
            type="button"
            onClick={handleHomeClick}
            className={navBtn(isHomeActive)}
            aria-current={isHomeActive ? 'page' : undefined}
            title={t('Home', 'الرئيسية')}
          >
            <Home className={navIcon(isHomeActive)} aria-hidden="true" />
            {!isCollapsed && <span className="truncate">{t('Home', 'الرئيسية')}</span>}
          </button>
        </div>

        {/* ── 2. OFFICIAL SECTIONS (EXACTLY SIX) ──
            Hidden while the home page is open (Esraa, Dec 2026): the home page IS the
            index of the six sections, so listing them here as well made a screen
            reader hear all six twice. The conversation list below stays, because that
            is how she reopens a chat. */}
        <div className={`pt-2 pb-0.5 ${isHomeActive ? 'hidden' : ''}`}>
          {!isCollapsed && (
            <div className={`text-xs font-bold ${isDarkMode ? 'text-[#6E6E75]' : 'text-[#A7A7AD]'} tracking-wider px-3 pb-1 uppercase flex items-center justify-between`}>
              <span>{t('Official Sections', 'أقسام رفيقي الستة')}</span>
              <span className="text-xs font-mono text-[#C9A227] dark:text-[#E4C766] font-bold">1–6</span>
            </div>
          )}

          <div className="flex flex-col gap-2">
            {primarySectionItems.map((sec) => (
              <button
                type="button"
                key={sec.id}
                onClick={sec.action}
                className={navBtn(sec.active)}
                aria-current={sec.active ? 'page' : undefined}
                title={sec.label}
              >
                <sec.icon className={navIcon(sec.active)} aria-hidden="true" />
                {!isCollapsed && (
                  <>
                    <span className="truncate flex-1">{sec.label}</span>
                    {sec.active && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#C9A227] dark:bg-[#E4C766] shrink-0" />
                    )}
                  </>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* ── 4. SUPPORT & SYSTEM (HELP, SETTINGS, ADMIN) ── */}
        <div className="pt-2 pb-0.5">
          {!isCollapsed && isAdmin && (
            <div className={`text-xs font-bold ${isDarkMode ? 'text-[#6E6E75]' : 'text-[#A7A7AD]'} tracking-wider px-3 pb-1 uppercase`}>
              {t('Support & System', 'الدعم والنظام')}
            </div>
          )}

          <div className="flex flex-col gap-0.5">
            {/* Admin Portal (Staff Only) */}
            {isAdmin && (
              <button
                type="button"
                onClick={() => { 
                  onClose?.(); 
                  setCurrentView('admin'); 
                  window.location.hash = '#admin';
                }}
                className={navBtn(currentView === 'admin' || (currentView === 'disability' && activeDisabilityTab === 'admin')) + ' relative mt-0.5'}
                aria-current={currentView === 'admin' || (currentView === 'disability' && activeDisabilityTab === 'admin') ? 'page' : undefined}
                title={t('Users & Database', 'إدارة المستخدمين وقاعدة البيانات')}
              >
                <Database className={navIcon(currentView === 'admin')} aria-hidden="true" />
                {!isCollapsed && (
                  <>
                    <span className="truncate">{t('Users & Database', 'إدارة المستخدمين وقاعدة البيانات')}</span>
                    <span className={`ms-auto text-xs font-bold ${isDarkMode ? 'text-[#E4C766] bg-[#141419] border-[#232327]' : 'text-[#C9A227] bg-[#C9A227]/10 border-[#C9A227]/40'} border px-1.5 py-0.5 rounded-[10px]`}>
                      {t('Admin', 'مشرف')}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* ── RECENT ASSISTIVE CHATS (When expanded) ── */}
        {!isCollapsed && (profile.chatThreads?.length || 0) > 0 && (
          <div className="pt-2 pb-2 max-h-[32vh] overflow-y-auto custom-scrollbar flex flex-col gap-1 shrink-0">
            <div className="flex items-center justify-between px-3 pb-1">
              <span className={`text-xs font-bold ${isDarkMode ? 'text-[#6E6E75]' : 'text-[#A7A7AD]'} tracking-wider uppercase`}>
                {getTranslation(profile.language, 'chatHistory')}
              </span>
              <button
                type="button"
                onClick={() => {
                  const threadsToDelete = profile.chatThreads || [];
                  if (!threadsToDelete.length) return;
                  setPendingDelete({ kind: 'all', threads: threadsToDelete });
                }}
                aria-label={t('Clear all chats', 'مسح جميع المحادثات')}
                className="text-xs font-semibold text-[#E58F99] hover:text-[#E58F99] transition-colors cursor-pointer focus-visible:ring-1 focus-visible:border-[#C43D4D] focus:outline-none rounded-[10px]"
                title={t('Clear all chats', 'مسح جميع المحادثات')}
              >
                {getTranslation(profile.language, 'clearAll')}
              </button>
            </div>
            {profile.chatThreads?.slice().reverse().map((th) => {
              const active = profile.activeThreadId === th.id;
              return (
                <div key={th.id} className={`group flex items-center gap-1 rounded-[12px] transition-all ${
                  active 
                    ? isDarkMode ? 'bg-[#C9A227]/20 border border-[#C9A227]/50' : 'bg-[#C9A227]/10 border border-[#C9A227]/30'
                    : isDarkMode ? 'hover:bg-[#1A1A1F] border border-transparent' : 'hover:bg-[#F4F1EA] border border-transparent'
                }`}>
                  <button
                    type="button"
                    onClick={() => switchThread(th.id)}
                    className="flex flex-col flex-1 items-start justify-center gap-0.5 px-3 min-h-[48px] py-1 text-start overflow-hidden min-w-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:outline-none rounded-[12px]"
                    aria-current={active ? 'true' : undefined}
                  >
                    <span className={`text-xs font-semibold truncate w-full max-w-[190px] ${isDarkMode ? 'text-[#D6D3CB]' : 'text-[#08080A]'}`}>{th.title === 'New Chat' ? t('New Chat', 'محادثة جديدة') : th.title}</span>
                    <span className={`text-xs truncate w-full max-w-[190px] ${isDarkMode ? 'text-[#A7A7AD]' : 'text-[#6E6E75]'}`}>{th.lastMessageSnippet || t('No messages yet', 'لا توجد رسائل بعد')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPendingDelete({ kind: 'single', threads: [th] });
                    }}
                    className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 min-w-[44px] min-h-[44px] flex items-center justify-center p-1.5 me-1 text-[#A7A7AD] hover:text-[#E58F99] focus-visible:text-[#E58F99] rounded-[12px] transition-all cursor-pointer focus-visible:ring-2 focus-visible:border-[#C43D4D] focus:outline-none"
                    title={t('Delete chat', 'حذف المحادثة')}
                    aria-label={t('Delete chat', 'حذف المحادثة')}
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </nav>

      {/* Undo lives outside the history list: after «مسح جميع المحادثات» the list
          itself is gone, and the undo has to stay reachable. */}
      {undoAvailable && !isCollapsed && (
        <button
          type="button"
          onClick={() => { void undoDelete(); }}
          className={`mx-3 mt-1 min-h-[44px] px-3 rounded-[12px] text-xs font-bold flex items-center gap-2 border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] ${
            isDarkMode
              ? 'bg-[#1A1A1F] border-[#232327] text-[#A7A7AD] hover:text-white'
              : 'bg-[#F4F1EA] border-[#232327] text-[#3A3A40] hover:text-[#08080A]'
          }`}
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{t('Undo delete', 'تراجع عن الحذف')}</span>
        </button>
      )}

      {/* ── Footer: Profile Chip, Captions + Logout ── */}
      <div className={`border-t ${isDarkMode ? 'border-[#1A1A1F]' : 'border-[#232327]'} mt-1 pt-3 flex flex-col gap-2.5 shrink-0`}>
        {/* Profile Card & Settings Quick Trigger */}
        <div className={`flex items-center ${isCollapsed ? 'justify-center p-1' : 'gap-2.5 px-2.5'} w-full min-h-[48px] py-1 rounded-[16px] border-0 bg-transparent transition-all ${
          currentView === 'profile' || currentView === 'settings' 
            ? 'border-[#C9A227] shadow-xs'
            : isDarkMode ? 'hover:border-[#232327]' : 'hover:border-[#C9A227]/40'
        }`}>
          <button 
            type="button"
            onClick={() => {
              onClose?.();
              setCurrentView('profile');
              window.location.hash = '#profile';
            }} 
            className={`rf-account-control flex items-center ${isCollapsed ? 'justify-center' : 'gap-2.5 flex-1'} min-w-0 min-h-[48px] text-start group cursor-pointer focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:outline-none rounded-[12px]`} 
            title={t('View Profile', 'الملف الشخصي وجواز الإتاحة')}
            aria-label={t('View Profile and Accommodation Passport', 'الملف الشخصي وجواز الإتاحة')}
          >
            <div className="relative shrink-0">
              <div className="w-[32px] h-[32px] rounded-[12px] flex items-center justify-center text-[#08080A] dark:text-white font-black text-xs shrink-0 overflow-hidden bg-transparent group-hover:scale-105 transition-transform">
                {profile.photoURL ? <img src={profile.photoURL} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" /> : userInitial}
              </div>
              <span className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#C9A227] ring-2 ${isDarkMode ? 'ring-[#141419]' : 'ring-white'}`} aria-hidden="true" />
            </div>
            {!isCollapsed && (
              <div className="leading-tight overflow-hidden flex-1">
                <div className={`text-xs font-bold ${isDarkMode ? 'text-[#F4F1EA]' : 'text-[#08080A]'} truncate`}>
                  {profile.name || profile.email?.split('@')[0] || 'User'}
                </div>
              </div>
            )}
          </button>

        </div>

        {/* Logout row */}
        <div className={`flex ${isCollapsed ? 'flex-col' : 'flex-row'} gap-1.5`}>


          <button 
            type="button"
            onClick={async () => {
              onClose?.();
              if (onLogout) {
                onLogout();
              } else {
                await logout();
              }
            }} 
            className="flex items-center justify-center min-w-[44px] min-h-[44px] p-2.5 rounded-[12px] border-0 bg-transparent text-[#E58F99] hover:text-[#E58F99] text-xs font-semibold transition-all cursor-pointer focus-visible:ring-2 focus-visible:border-[#C43D4D] focus:outline-none" 
            title={getTranslation(profile.language, 'logout')} 
            aria-label={getTranslation(profile.language, 'logout')}
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Announced results: every deletion and undo is spoken, not just shown. */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only" data-testid="chat-delete-announcer">
        {deleteAnnouncement}
      </div>

      {/* ── CONFIRMATION BEFORE DELETING CONVERSATIONS ── */}
      {pendingDelete && typeof document !== 'undefined' && createPortal((
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => setPendingDelete(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-chat-title"
            aria-describedby="delete-chat-body"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                setPendingDelete(null);
              }
            }}
            className={`w-full max-w-md rounded-[16px] p-6 space-y-4 text-start shadow-2xl border-2 ${
              isDarkMode ? 'bg-[#1A1A1F] border-[#C43D4D]' : 'bg-white border-[#C43D4D]'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-[16px] bg-[#C43D4D] text-[#E58F99] shrink-0">
                <AlertCircle className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <h3 id="delete-chat-title" className={`text-lg font-black ${isDarkMode ? 'text-[#F4F1EA]' : 'text-[#08080A]'}`}>
                  {pendingDelete.kind === 'single'
                    ? t('Delete this conversation?', 'حذف المحادثة دي؟')
                    : t('Delete all conversations?', 'حذف كل المحادثات؟')}
                </h3>
                <span className="text-xs font-bold text-[#E58F99]">
                  {t('Action confirmation required', 'مطلوب تأكيد صريح')}
                </span>
              </div>
            </div>

            <div id="delete-chat-body" className={`text-sm leading-relaxed ${isDarkMode ? 'text-[#D6D3CB]' : 'text-[#3A3A40]'}`}>
              {pendingDelete.kind === 'single' ? (
                <p>
                  {t('This deletes the conversation', 'هيتحذف المحادثة')}{' '}
                  <strong className={isDarkMode ? 'text-white' : 'text-[#08080A]'}>«{threadTitle(pendingDelete.threads[0])}»</strong>{' '}
                  {t('and its messages.', 'ورسايلها.')}
                </p>
              ) : (
                <>
                  <p>
                    {t('This deletes', 'هيتحذف')}{' '}
                    <strong className={isDarkMode ? 'text-white' : 'text-[#08080A]'}>
                      {pendingDelete.threads.length}
                    </strong>{' '}
                    {t('conversations and their messages:', 'محادثة ورسايلهم:')}
                  </p>
                  <ul className="mt-2 space-y-1 max-h-40 overflow-y-auto custom-scrollbar list-disc ps-5">
                    {pendingDelete.threads.map((thread) => (
                      <li key={thread.id} className="truncate">«{threadTitle(thread)}»</li>
                    ))}
                  </ul>
                </>
              )}
              <p className="mt-3">
                {t('You can undo this right after, from the chat history list.', 'تقدر ترجعهم بعدها على طول من زرار التراجع في قائمة المحادثات.')}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch gap-3 pt-2 border-t border-[#232327]/60">
              <button
                ref={cancelDeleteRef}
                type="button"
                onClick={() => setPendingDelete(null)}
                className={`flex-1 min-h-[48px] px-4 rounded-[12px] text-sm font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] ${
                  isDarkMode
                    ? 'bg-[#1A1A1F] text-[#A7A7AD] hover:text-white'
                    : 'bg-[#F4F1EA] text-[#3A3A40] hover:text-[#08080A]'
                }`}
              >
                {t('Cancel (keep it)', 'إلغاء (سيبها زي ما هي)')}
              </button>
              <button
                type="button"
                onClick={() => { void confirmDeleteThreads(); }}
                className="flex-1 min-h-[48px] px-4 rounded-[12px] bg-[#C43D4D] hover:bg-[#C43D4D] text-white text-sm font-black cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:border-[#C43D4D]"
              >
                {pendingDelete.kind === 'single'
                  ? t('Yes, delete it', 'أيوه، احذفها')
                  : t('Yes, delete them all', 'أيوه، احذفهم كلهم')}
              </button>
            </div>
          </div>
        </div>
      ), document.body)}
    </aside>
  );
}
