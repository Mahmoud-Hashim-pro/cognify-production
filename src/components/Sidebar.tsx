import { localize, isArabicLocale, getTranslation, L } from '../lib/translations';
import React, { useState, useEffect } from "react";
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
  PanelLeftOpen
} from "lucide-react";
import { logout, db, cleanDataForFirestore } from "../lib/firebase";
import { deleteDoc, doc, setDoc } from "firebase/firestore";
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

  // Destructive chat-history actions ask first and can be undone. Deleting a
  // conversation used to remove it instantly, silently, with no way back.
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [pendingClearAll, setPendingClearAll] = useState<boolean>(false);
  const [undoSnapshot, setUndoSnapshot] = useState<{ threads: ChatThread[]; activeThreadId?: string; label: string } | null>(null);

  useEffect(() => {
    if (!undoSnapshot) return;
    const timer = window.setTimeout(() => setUndoSnapshot(null), 15000);
    return () => window.clearTimeout(timer);
  }, [undoSnapshot]);

  const performDeleteThread = (thread: ChatThread) => {
    const previousThreads = profile.chatThreads || [];
    const updated = previousThreads.filter((item) => item.id !== thread.id);
    const nextActive = thread.id === profile.activeThreadId
      ? (updated.length ? updated[updated.length - 1].id : undefined)
      : profile.activeThreadId;
    setUndoSnapshot({ threads: previousThreads, activeThreadId: profile.activeThreadId, label: t('Conversation deleted', 'تم حذف المحادثة') });
    setProfile({ ...profile, chatThreads: updated, activeThreadId: nextActive });
    setPendingDeleteId(null);
    if (profile.uid) deleteDoc(doc(db, `users/${profile.uid}/threads/${thread.id}`)).catch((er) => console.error(er));
  };

  const performClearAllThreads = () => {
    const previousThreads = profile.chatThreads || [];
    setUndoSnapshot({ threads: previousThreads, activeThreadId: profile.activeThreadId, label: t('All conversations deleted', 'تم مسح جميع المحادثات') });
    setProfile({ ...profile, chatThreads: [], activeThreadId: undefined });
    setPendingClearAll(false);
    if (profile.uid) {
      previousThreads.forEach((thread) => {
        deleteDoc(doc(db, `users/${profile.uid}/threads/${thread.id}`)).catch((e) => console.error(e));
      });
    }
  };

  const undoDelete = () => {
    if (!undoSnapshot) return;
    const restored = undoSnapshot;
    setProfile({ ...profile, chatThreads: restored.threads, activeThreadId: restored.activeThreadId });
    setUndoSnapshot(null);
    if (profile.uid) {
      restored.threads.forEach((thread) => {
        setDoc(doc(db, `users/${profile.uid}/threads/${thread.id}`), cleanDataForFirestore(thread)).catch((e) => console.error(e));
      });
    }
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
    `group flex items-center ${isCollapsed ? 'justify-center px-2' : 'gap-3 px-3'} w-full min-h-[48px] py-2 rounded-xl text-[13px] font-medium text-start transition-all relative select-none focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:outline-none cursor-pointer ${
      active
        ? isDarkMode
          ? 'bg-[#1769AA]/20 border border-[#1769AA]/50 text-white font-bold shadow-xs'
          : 'bg-[#1769AA]/10 border border-[#1769AA]/30 text-rafiqi-primary-dark font-bold shadow-xs'
        : isDarkMode
          ? 'text-slate-300 hover:bg-[#17355C] hover:text-white border border-transparent hover:border-[#24476F]'
          : 'text-slate-700 hover:bg-[#1769AA]/5 hover:text-slate-950 border border-transparent hover:border-[#1769AA]/20'
    }`;

  const navIcon = (active: boolean) => 
    `w-[18px] h-[18px] shrink-0 transition-transform group-hover:scale-105 group-focus-visible:scale-105 ${
      active ? 'text-[#1769AA] dark:text-[#4B9FE1]' : 'text-slate-500 dark:text-slate-400 group-hover:text-[#1769AA] dark:group-hover:text-[#4B9FE1]'
    }`;

  const userInitial = (profile.name || profile.email || 'U').trim().charAt(0).toUpperCase();

  return (
    <aside 
      aria-label={t('Main Navigation Sidebar', 'شريط التنقل الجانبي الرئيسي')}
      className={`${
        isCollapsed ? 'w-[74px]' : 'w-[280px]'
      } max-w-[85vw] h-full shrink-0 ${
        isDarkMode 
          ? 'bg-[#0E2745] text-slate-200 border-[#1E2E44]' 
          : 'bg-white text-slate-800 border-slate-200'
      } border-e backdrop-blur-2xl flex flex-col px-3 py-4 select-none transition-[width] duration-200`}
    >
      {/* ── Brand Logo Header & Mobile Close ── */}
      <div className="flex items-center justify-between px-1 pb-1">
        {isCollapsed ? (
          <button
            type="button"
            onClick={toggleCollapse}
            className="w-10 h-10 mx-auto rounded-xl bg-gradient-to-tr from-[#0D4778] to-[#1769AA] flex items-center justify-center text-white shadow-xs font-black text-base cursor-pointer focus-visible:ring-2 focus-visible:ring-[#1769AA] outline-none"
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
            className={`lg:hidden p-1.5 rounded-xl ${
              isDarkMode ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            } transition-colors shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:outline-none`}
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
            className={`hidden lg:flex p-1.5 rounded-xl ${
              isDarkMode ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            } transition-colors shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:outline-none`}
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
          className={`w-full min-h-[48px] flex items-center justify-center gap-2 py-2 px-2.5 rounded-xl bg-rafiqi-primary hover:bg-rafiqi-primary-dark active:bg-[#09355B] text-white font-bold text-xs uppercase tracking-wider shadow-sm shadow-[#1769AA]/20 active:scale-[0.98] transition-all cursor-pointer focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:outline-none`}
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
            <div className={`text-xs font-bold ${isDarkMode ? 'text-slate-500' : 'text-slate-400'} tracking-wider px-3 pb-1 uppercase`}>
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

        {/* ── 2. OFFICIAL SECTIONS (EXACTLY SIX) ── */}
        <div className="pt-2 pb-0.5">
          {!isCollapsed && (
            <div className={`text-xs font-bold ${isDarkMode ? 'text-slate-500' : 'text-slate-400'} tracking-wider px-3 pb-1 uppercase flex items-center justify-between`}>
              <span>{t('Official Sections', 'أقسام رفيقي الستة')}</span>
              <span className="text-xs font-mono text-[#1769AA] dark:text-[#4B9FE1] font-bold">1–6</span>
            </div>
          )}

          <div className="flex flex-col gap-0.5">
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
                      <span className="w-1.5 h-1.5 rounded-full bg-[#1769AA] dark:bg-[#4B9FE1] shrink-0" />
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
            <div className={`text-xs font-bold ${isDarkMode ? 'text-slate-500' : 'text-slate-400'} tracking-wider px-3 pb-1 uppercase`}>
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
                    <span className={`ms-auto text-xs font-bold ${isDarkMode ? 'text-sky-300 bg-sky-950/40 border-sky-800' : 'text-sky-800 bg-sky-50 border-sky-300'} border px-1.5 py-0.5 rounded`}>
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
              <span className={`text-xs font-bold ${isDarkMode ? 'text-slate-500' : 'text-slate-400'} tracking-wider uppercase`}>
                {getTranslation(profile.language, 'chatHistory')}
              </span>
              <button
                type="button"
                onClick={() => setPendingClearAll(true)}
                aria-label={t('Clear all chats', 'مسح جميع المحادثات')}
                className="text-xs font-semibold text-rose-500 hover:text-rose-600 transition-colors cursor-pointer focus-visible:ring-1 focus-visible:ring-rose-400 focus:outline-none rounded"
                title={t('Clear all chats', 'مسح جميع المحادثات')}
              >
                {getTranslation(profile.language, 'clearAll')}
              </button>
            </div>
            {pendingClearAll && (
              <div role="alertdialog" aria-label={t('Confirm clearing all chats', 'تأكيد مسح جميع المحادثات')} className={`mx-3 mb-2 rounded-xl border p-3 space-y-2 ${isDarkMode ? 'bg-[#0E2745] border-rose-500/40' : 'bg-rose-50 border-rose-200'}`}>
                <p className={`text-xs font-semibold ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                  {t('This deletes every conversation in this list. You can undo it for 15 seconds.', 'هذا يمسح كل المحادثات في القائمة. تقدر ترجعها خلال 15 ثانية.')}
                </p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setPendingClearAll(false)} className="flex-1 min-h-[44px] rounded-lg border border-slate-300 dark:border-[#33404E] text-xs font-bold">
                    {t('Keep them', 'إلغاء')}
                  </button>
                  <button type="button" onClick={performClearAllThreads} className="flex-1 min-h-[44px] rounded-lg bg-rose-600 text-white text-xs font-bold">
                    {t('Yes, delete all', 'نعم، امسح الكل')}
                  </button>
                </div>
              </div>
            )}
            {undoSnapshot && (
              <div role="status" aria-live="polite" className={`mx-3 mb-2 rounded-xl border p-2 flex items-center justify-between gap-2 ${isDarkMode ? 'bg-[#0E2745] border-[#24476F]' : 'bg-slate-50 border-slate-200'}`}>
                <span className={`text-xs font-semibold ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{undoSnapshot.label}</span>
                <button type="button" onClick={undoDelete} className="min-h-[44px] px-3 rounded-lg bg-[#1769AA] text-white text-xs font-bold">
                  {t('Undo', 'تراجع')}
                </button>
              </div>
            )}
            {profile.chatThreads?.slice().reverse().map((th) => {
              const active = profile.activeThreadId === th.id;
              return (
                <div key={th.id} className={`group flex items-center gap-1 rounded-xl transition-all ${
                  active 
                    ? isDarkMode ? 'bg-[#1769AA]/20 border border-[#1769AA]/50' : 'bg-[#1769AA]/10 border border-[#1769AA]/30'
                    : isDarkMode ? 'hover:bg-[#17355C] border border-transparent' : 'hover:bg-slate-100 border border-transparent'
                }`}>
                  <button
                    type="button"
                    onClick={() => switchThread(th.id)}
                    className="flex flex-col flex-1 items-start justify-center gap-0.5 px-3 min-h-[48px] py-1 text-start overflow-hidden min-w-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:outline-none rounded-xl"
                    aria-current={active ? 'true' : undefined}
                  >
                    <span className={`text-xs font-semibold truncate w-full max-w-[190px] ${isDarkMode ? 'text-slate-200' : 'text-slate-900'}`}>{th.title === 'New Chat' ? t('New Chat', 'محادثة جديدة') : th.title}</span>
                    <span className={`text-xs truncate w-full max-w-[190px] ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>{th.lastMessageSnippet || t('No messages yet', 'لا توجد رسائل بعد')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPendingDeleteId(th.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 min-w-[32px] min-h-[32px] flex items-center justify-center p-1.5 me-1 text-slate-400 hover:text-rose-500 focus-visible:text-rose-500 rounded-xl transition-all cursor-pointer focus-visible:ring-2 focus-visible:ring-rose-400 focus:outline-none"
                    title={t('Delete chat', 'حذف المحادثة')}
                    aria-label={t('Delete chat', 'حذف المحادثة')}
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  {pendingDeleteId === th.id && (
                    <div role="alertdialog" aria-label={t('Confirm deleting this chat', 'تأكيد حذف هذه المحادثة')} className="w-full px-2 pb-2 space-y-2">
                      <p className={`text-xs font-semibold ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                        {t('Delete this conversation? You can undo it for 15 seconds.', 'تحذف المحادثة دي؟ تقدر ترجعها خلال 15 ثانية.')}
                      </p>
                      <div className="flex gap-2">
                        <button type="button" onClick={(e) => { e.stopPropagation(); setPendingDeleteId(null); }} className="flex-1 min-h-[44px] rounded-lg border border-slate-300 dark:border-[#33404E] text-xs font-bold">
                          {t('Keep it', 'إلغاء')}
                        </button>
                        <button type="button" onClick={(e) => { e.stopPropagation(); performDeleteThread(th); }} className="flex-1 min-h-[44px] rounded-lg bg-rose-600 text-white text-xs font-bold">
                          {t('Yes, delete', 'نعم، احذف')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </nav>

      {/* ── Footer: Profile Chip, Captions + Logout ── */}
      <div className={`border-t ${isDarkMode ? 'border-[#1E2E44]' : 'border-slate-200'} mt-1 pt-3 flex flex-col gap-2.5 shrink-0`}>
        {/* Profile Card & Settings Quick Trigger */}
        <div className={`flex items-center ${isCollapsed ? 'justify-center p-1' : 'gap-2.5 px-2.5'} w-full min-h-[48px] py-1 rounded-2xl border ${
          isDarkMode ? 'bg-[#112C4F] border-[#24476F]' : 'bg-slate-50 border-slate-200'
        } backdrop-blur-md transition-all ${
          currentView === 'profile' || currentView === 'settings' 
            ? 'border-[#1769AA] shadow-xs'
            : isDarkMode ? 'hover:border-slate-700' : 'hover:border-[#1769AA]/40'
        }`}>
          <button 
            type="button"
            onClick={() => {
              onClose?.();
              setCurrentView('profile');
              window.location.hash = '#profile';
            }} 
            className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-2.5 flex-1'} min-w-0 min-h-[48px] text-start group cursor-pointer focus-visible:ring-2 focus-visible:ring-[#1769AA] focus:outline-none rounded-xl`} 
            title={t('View Profile', 'الملف الشخصي وجواز الإتاحة')}
            aria-label={t('View Profile and Accommodation Passport', 'الملف الشخصي وجواز الإتاحة')}
          >
            <div className="relative shrink-0">
              <div className="w-[32px] h-[32px] rounded-xl flex items-center justify-center text-white font-black text-xs shrink-0 overflow-hidden shadow-xs bg-gradient-to-br from-[#0D4778] to-[#1769AA] group-hover:scale-105 transition-transform ring-1 ring-[#1769AA]/30">
                {profile.photoURL ? <img src={profile.photoURL} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" /> : userInitial}
              </div>
              <span className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ${isDarkMode ? 'ring-[#0E2745]' : 'ring-white'}`} aria-hidden="true" />
            </div>
            {!isCollapsed && (
              <div className="leading-tight overflow-hidden flex-1">
                <div className={`text-xs font-bold ${isDarkMode ? 'text-slate-100' : 'text-slate-900'} truncate`}>
                  {profile.name || profile.email?.split('@')[0] || 'User'}
                </div>
                <div className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-500'} truncate`}>
                  {(() => {
                    const raw = profile.disabilityType || profile.accessibilityMode || '';
                    if (!raw || raw === 'None') return t('Assistive Learning', 'التعلم الميسر');
                    const key = raw.trim().toLowerCase();
                    if (/visual|بصري/.test(key)) return t('Visual', 'إعاقة بصرية');
                    if (/motor|حركي/.test(key)) return t('Motor', 'إعاقة حركية');
                    if (/cognit|ذهني/.test(key)) return t('Cognitive', 'إعاقة ذهنية');
                    return raw;
                  })()}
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
            className={`flex items-center justify-center min-w-[44px] min-h-[44px] p-2.5 rounded-xl border ${
              isDarkMode 
                ? 'border-rose-900/40 bg-rose-950/20 text-rose-400 hover:bg-rose-950/40' 
                : 'border-rose-200 bg-rose-50/50 text-rose-600 hover:bg-rose-100'
            } text-xs font-semibold transition-all cursor-pointer focus-visible:ring-2 focus-visible:ring-rose-400 focus:outline-none`} 
            title={getTranslation(profile.language, 'logout')} 
            aria-label={getTranslation(profile.language, 'logout')}
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </aside>
  );
}
