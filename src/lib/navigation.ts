/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Rafiqi Inclusive Platform — Central Navigation, Routing & History Orchestrator
 * (Phase 5: Seamless Navigation, Android/Browser Back Sync, Session Restoration)
 */
import { L } from './translations';

import { AppView, isAccessibilityUser, homeViewFor } from './access';
import { UserProfile } from '../types';
import { ProductSectionId, getProductSection } from './sections';

export type DisabilityTab =
  | 'hub'
  | 'chat'
  | 'settings'
  | 'video'
  | 'studio'
  | 'bridge'
  | 'org'
  | 'vision'
  | 'radar'
  | 'caregiver'
  | 'deaf'
  | 'progress'
  | 'admin';

export interface RouteState {
  view: AppView;
  tab?: DisabilityTab;
  section?: ProductSectionId;
  params?: Record<string, string>;
}

export const VALID_VIEWS: readonly AppView[] = [
  'disability', 'video', 'chat', 'profile', 'settings', 'book_studio', 'audio_document_intelligence', 'productivity', 'mobility', 'communication', 'admin', 'support', 'privacy_security', // Removed (Esraa, Dec 2026): toolkit page deleted; old #toolkit links fall back home
 'privacy', 'intelligence', 'blind_home', // 'gym' removed (Esraa, Dec 2026): الصالة المعرفية deleted; old #gym links fall back home
  'voice_navigation', 'daily_aids', 'known_people', // Removed (Esraa, Dec 2026): goals/analytics/planner had no screen; old links fall back home
  'privacy_policy', 'terms', 'tools',
] as const;

export const VALID_DISABILITY_TABS: readonly DisabilityTab[] = [
  'hub', 'chat', 'vision', 'deaf', 'caregiver', 'org', 'settings', 'video', 'studio', 'bridge', 'radar', 'progress', 'admin'
] as const;

export const STORAGE_KEYS = {
  RETURN_DESTINATION: 'rafiqi_return_destination',
  SESSION_EXPIRED: 'rafiqi_session_expired',
  DEFAULT_TAB: 'rafiqi_default_disability_tab',
  CHAT_DRAFT: 'rafiqi_chat_draft_input',
  VISION_OBSERVATION: 'rafiqi_vision_last_observation',
  DOC_STUDIO_DRAFT: 'rafiqi_doc_studio_active',
} as const;

/**
 * Parses an arbitrary hash or URL path into a canonical RouteState.
 * Supports deep links such as:
 * - #disability/vision, #disability/hub, #disability/deaf, #disability/chat
 * - Friendly shorthands: #vision, #hub, #caregiver
 * - Aliases: #privacy -> privacy_security, #intelligence -> profile
 */
export function parseRoute(hashString: string): RouteState {
  if (!hashString) {
    return { view: 'disability', tab: 'hub' };
  }

  // Strip leading '#', '/', '?'
  const clean = hashString.replace(/^[#/]+/, '').trim();
  if (!clean) {
    return { view: 'disability', tab: 'hub' };
  }

  // Handle direct aliases
  if (clean === 'tools' || clean === 'all_tools' || clean === 'all-tools') return { view: 'tools' };
  if (clean === 'privacy') return { view: 'privacy_security' };
  if (clean === 'privacy-policy' || clean === 'privacy_policy' || clean === 'policy') return { view: 'privacy_policy' };
  if (clean === 'terms' || clean === 'terms-of-service' || clean === 'terms_of_service') return { view: 'terms' };
  if (clean === 'intelligence') return { view: 'profile' };
  if (clean === 'admin' || clean === 'users' || clean === 'database') return { view: 'admin' };
  if (clean === 'audio_document_intelligence' || clean.startsWith('audio_document_intelligence/')) {
    const subTool = clean.split('/')[1] as any;
    return { view: 'audio_document_intelligence', tab: subTool, params: subTool ? { tool: subTool } : undefined };
  }
  if (clean === 'productivity' || clean.startsWith('productivity/')) {
    const subTool = clean.split('/')[1] as any;
    return { view: 'productivity', tab: subTool, params: subTool ? { tool: subTool } : undefined };
  }
  if (clean === 'mobility' || clean.startsWith('mobility/')) {
    const subTool = clean.split('/')[1] as any;
    return { view: 'mobility', tab: subTool, params: subTool ? { tool: subTool } : undefined };
  }
  if (clean.startsWith('communicate/') || clean.startsWith('communication/')) {
    const subTool = clean.split('/')[1] as any;
    const tab = (subTool === 'workspace' || subTool === 'main' || subTool === 'hub') ? undefined : subTool;
    return { view: 'communication', tab, section: 'communicate', params: tab ? { tool: tab } : undefined };
  }
  if (['communication', 'communicate_workspace', 'communicate-workspace', 'communicate_assistant'].includes(clean)) {
    return { view: 'communication', section: 'communicate' };
  }
  if (clean === 'settings' || clean.startsWith('settings/')) {
    const subTool = clean.split('/')[1] as any;
    return { view: 'settings', tab: subTool, params: subTool ? { tool: subTool, tab: subTool } : undefined };
  }

  // ── Six Official Product Sections Routes (Deep Linking & Refresh Support) ──
  // Matches: #see_understand, #read_learn, #work_create, #move_explore, #communicate, #personalize
  // Also supports prefixes #sections/..., #section/..., kebab-case, and shorthands
  const secClean = clean.toLowerCase().replace(/^(sections?|section)[/_]/, '');
  if (['see_understand', 'see-understand', 'see_and_understand', 'see', 'vision_section'].includes(secClean)) {
    return { view: 'disability', tab: 'hub', section: 'see_understand', params: { section: 'see_understand' } };
  }
  if (['read_learn', 'read-learn', 'read_and_learn', 'readlearn'].includes(secClean)) {
    return { view: 'disability', tab: 'hub', section: 'read_learn', params: { section: 'read_learn' } };
  }
  if (['work_create', 'work-create', 'work_and_create', 'workcreate'].includes(secClean)) {
    return { view: 'disability', tab: 'hub', section: 'work_create', params: { section: 'work_create' } };
  }
  if (['move_explore', 'move-explore', 'move_and_explore', 'moveexplore'].includes(secClean)) {
    return { view: 'disability', tab: 'hub', section: 'move_explore', params: { section: 'move_explore' } };
  }
  if (['communicate', 'communicate_express'].includes(secClean)) {
    return { view: 'disability', tab: 'hub', section: 'communicate', params: { section: 'communicate' } };
  }
  if (['personalize', 'personalize_passport', 'passport_section', 'personalize_settings', 'passport'].includes(secClean)) {
    return { view: 'disability', tab: 'hub', section: 'personalize', params: { section: 'personalize' } };
  }

  // Handle direct visual tool shortcuts (e.g. #currency, #cash, #money, #color, #object, #ocr, #face)
  if (['currency', 'cash', 'money', 'banknotes'].includes(clean)) {
    return { view: 'disability', tab: 'vision', params: { tool: 'currency' } };
  }
  if (['color', 'colors', 'outfit'].includes(clean)) {
    return { view: 'disability', tab: 'vision', params: { tool: 'color' } };
  }
  if (['object', 'objects', 'locator', 'items'].includes(clean)) {
    return { view: 'disability', tab: 'vision', params: { tool: 'object' } };
  }
  if (['face', 'person', 'faces', 'people'].includes(clean)) {
    return { view: 'disability', tab: 'vision', params: { tool: 'face' } };
  }
  if (['read', 'ocr', 'text', 'signs'].includes(clean)) {
    return { view: 'disability', tab: 'vision', params: { tool: 'read' } };
  }
  if (clean === 'scene') {
    return { view: 'disability', tab: 'vision', params: { tool: 'scene' } };
  }

  // Handle direct disability tab shorthands (e.g. #vision, #deaf, #hub, #progress, #book_studio, #toolkit)
  // صفحة الأدوات أُزيلت من الواجهة: روابط السكانر والملصقات القديمة تفتح أدوات الرؤية الحقيقية مباشرة
  if (clean === 'scanner') return { view: 'disability', tab: 'vision', params: { tool: 'read' } };
  if (clean === 'stickers') return { view: 'disability', tab: 'vision', params: { tool: 'product' } };
  if (clean === 'studio' || clean === 'book_studio' || clean === 'book-studio' || clean === 'books') return { view: 'book_studio' };
  if (clean === 'vision') return { view: 'disability', tab: 'vision' };
  // The deaf/hearing suite was removed; old links land on the hub.
  if (clean === 'deaf' || clean === 'hearing') return { view: 'disability', tab: 'hub' };
  if (clean === 'hub') return { view: 'disability', tab: 'hub' };
  if (clean === 'caregiver') return { view: 'disability', tab: 'caregiver' };
  if (clean === 'progress' || clean === 'my_progress' || clean === 'my-progress') return { view: 'profile', tab: 'progress' };

  // Split view and sub-tab if formatted as view/tab (e.g. disability/vision)
  const segments = clean.split('/').filter(Boolean);
  const rawView = segments[0];
  if (rawView === 'vision') {
    const subTool = segments[1] || 'scene';
    return { view: 'disability', tab: 'vision', params: { tool: subTool } };
  }
  const primaryView = rawView as AppView;

  if (primaryView === 'disability') {
    const rawTab = segments[1] as DisabilityTab | undefined;
    if (rawTab && (rawTab === 'deaf' || rawTab === 'bridge' || rawTab === 'radar')) {
      // The deaf/hearing suite was removed; old links land on the hub.
      return { view: 'disability', tab: 'hub' };
    }
    if (rawTab && (VALID_DISABILITY_TABS as readonly string[]).includes(rawTab)) {
      if (rawTab === 'vision' && segments[2]) {
        return { view: 'disability', tab: 'vision', params: { tool: segments[2] } };
      }
      return { view: 'disability', tab: rawTab };
    }
    return { view: 'disability', tab: 'hub' };
  }

  if (primaryView === 'video') {
    return { view: 'disability', tab: 'hub' };
  }

  if ((VALID_VIEWS as readonly string[]).includes(primaryView)) {
    return { view: primaryView };
  }

  // Fallback for unknown or malformed routes
  return { view: 'disability', tab: 'hub' };
}

/**
 * Builds a canonical URL hash from a RouteState.
 */
export function buildHash(route: RouteState): string {
  const sectionId = route.section || route.params?.section;
  if (route.view === 'disability' && sectionId) {
    return `#${sectionId}`;
  }
  if (route.view === 'disability') {
    if (route.tab && route.tab !== 'hub') {
      if (route.tab === 'vision' && route.params?.tool && route.params.tool !== 'scene') {
        return `#disability/vision/${route.params.tool}`;
      }
      return `#disability/${route.tab}`;
    }
    return '#disability/hub';
  }
  if (route.view === 'mobility' && route.tab) {
    return `#mobility/${route.tab}`;
  }
  if (route.view === 'communication' || route.view === 'communicate') {
    return route.tab ? `#communication/${route.tab}` : '#communication';
  }
  if (route.view === 'settings') {
    return route.tab ? `#settings/${route.tab}` : '#settings';
  }
  if (route.view === 'productivity' || route.view === 'audio_document_intelligence') {
    return route.tab ? `#${route.view}/${route.tab}` : `#${route.view}`;
  }
  return `#${route.view}`;
}

export interface ReturnDestination {
  view: AppView;
  tab?: DisabilityTab;
  section?: ProductSectionId;
  hash: string;
  timestamp: number;
}

/**
 * Stores the user's current destination before redirecting to login or auth challenge.
 */
export function saveReturnDestination(route: RouteState, explicitHash?: string): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    const payload: ReturnDestination = {
      view: route.view,
      tab: route.tab,
      hash: explicitHash || buildHash(route),
      timestamp: Date.now(),
    };
    sessionStorage.setItem(STORAGE_KEYS.RETURN_DESTINATION, JSON.stringify(payload));
  } catch (err) {
    console.warn('[Rafiqi Nav] Failed to save return destination:', err);
  }
}

/**
 * Retrieves the saved return destination if valid and within 24 hours.
 */
export function getReturnDestination(): ReturnDestination | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEYS.RETURN_DESTINATION);
    if (!raw) return null;
    const data: ReturnDestination = JSON.parse(raw);
    if (Date.now() - data.timestamp > 86400000) {
      sessionStorage.removeItem(STORAGE_KEYS.RETURN_DESTINATION);
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

/**
 * Clears the saved return destination after successful restoration.
 */
export function clearReturnDestination(): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.removeItem(STORAGE_KEYS.RETURN_DESTINATION);
  } catch {}
}

/**
 * Records that an active session expired unexpectedly.
 */
export function markSessionExpired(): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(STORAGE_KEYS.SESSION_EXPIRED, 'true');
  } catch {}
}

/**
 * Checks if a session expiration notice is pending. Consumes the flag.
 */
export function checkAndClearSessionExpired(): boolean {
  if (typeof sessionStorage === 'undefined') return false;
  try {
    const expired = sessionStorage.getItem(STORAGE_KEYS.SESSION_EXPIRED) === 'true';
    if (expired) {
      sessionStorage.removeItem(STORAGE_KEYS.SESSION_EXPIRED);
    }
    return expired;
  } catch {
    return false;
  }
}

/**
 * Checks whether two RouteStates are identical to prevent duplicate history pushes.
 */
export function isSameRoute(a: RouteState, b: RouteState): boolean {
  if (a.view !== b.view) return false;
  if (a.view === 'disability') {
    const tabA = a.tab || 'hub';
    const tabB = b.tab || 'hub';
    if (tabA !== tabB) return false;
    const secA = a.section || a.params?.section;
    const secB = b.section || b.params?.section;
    return secA === secB;
  }
  return true;
}

export interface BreadcrumbItem {
  id: string;
  label: string;
  view: AppView;
  tab?: DisabilityTab;
  section?: ProductSectionId;
  current?: boolean;
}

/**
 * Returns human-readable page title for given RouteState and locale.
 */
export function getRouteTitle(route: RouteState, lang?: string): string {
  const isArLang = lang === 'Arabic' || lang === 'Egyptian Ammiya' || lang === 'ar';
  const sectionId = (route.section || route.params?.section) as ProductSectionId | undefined;
  if (sectionId) {
    const sec = getProductSection(sectionId);
    if (sec) {
      // The announcement names the screen, not the section index: the drawer keeps the number.
      return isArLang ? sec.titleAr : L(sec.titleEn);
    }
  }
  const isAr = lang === 'Arabic' || lang === 'Egyptian Ammiya' || lang === 'ar';
  
  if (route.view === 'disability') {
    switch (route.tab) {
      case 'vision':
        return isAr ? 'الرفيق البصري' : L('Visual Companion');
      case 'deaf':
      case 'bridge':
      case 'radar':
        return isAr ? 'مركز التواصل' : L('Communication Hub');
      case 'caregiver':
        return isAr ? 'بوابة المعلم والأسرة' : L('Caregiver & Educator Hub');
      case 'chat':
        return isAr ? 'المعلم الذكي المهيأ' : L('Accessible AI Tutor');
      case 'hub':
      default:
        return isAr ? 'لوحة الميزات الرئيسية' : L('Dashboard Hub');
    }
  }

  switch (route.view) {
    case 'communication':
    case 'communicate':
      return isAr ? 'مساعد التواصل الشامل' : L('Communicate — Accessible Communication Assistant');
    case 'mobility':
      return isAr ? 'مساعد الحركة واستكشاف الأماكن' : L('Mobility & Place Assistant');
    case 'productivity':
      return isAr ? 'مساحة الإنتاجية ومساعد العمل والإبداع' : L('Productivity Workspace & Assistant');
    case 'audio_document_intelligence':
      return isAr ? 'الصوت والمستندات' : L('Audio & Documents');
    case 'book_studio':
      return isAr ? 'استوديو الكتب والمستندات' : L('Accessible Book Studio');
    case 'chat':
      return isAr ? 'المعلم الذكي المهيأ' : L('Accessible AI Tutor');
    case 'profile':
      return isAr ? 'جواز الإتاحة والملف الشخصي' : L('Accommodation Passport');
    case 'settings':
      return isAr ? 'إعدادات النظام واللغة' : L('System Settings');
    case 'privacy_security':
    case 'privacy':
      return isAr ? 'الخصوصية وأمان البيانات' : L('Privacy & Security');
    case 'privacy_policy':
      return isAr ? 'سياسة الخصوصية' : L('Privacy Policy');
    case 'terms':
      return isAr ? 'شروط الاستخدام' : L('Terms of Use');
    case 'support':
      return isAr ? 'الدعم والمساعدة' : L('Accessible Support');
    case 'admin':
      return isAr ? 'لوحة الإدارة' : L('Admin Portal');
    case 'video':
      return isAr ? 'استوديو لغة الإشارة 3D' : L('3D Sign Video Studio');
    default:
      return isAr ? 'لوحة الميزات الرئيسية' : L('Dashboard Hub');
  }
}

/**
 * Generates an informative screen-reader announcement when route changes.
 */
export function getRouteAnnouncement(route: RouteState, lang?: string): string {
  const isAr = lang === 'Arabic' || lang === 'Egyptian Ammiya' || lang === 'ar';
  const isFr = lang === 'French' || lang === 'fr' || lang === 'fr-FR';
  const title = getRouteTitle(route, lang);

  if (isAr) {
    return `تم الانتقال إلى ${title}.`;
  }
  if (isFr) {
    return `Navigation vers ${title}.`;
  }
  return `Navigated to ${title}.`;
}

/**
 * Builds breadcrumbs hierarchy for deep screens.
 */
export function getRouteBreadcrumbs(route: RouteState, lang?: string): BreadcrumbItem[] {
  const isAr = lang === 'Arabic' || lang === 'Egyptian Ammiya' || lang === 'ar';
  const hubLabel = isAr ? 'لوحة الميزات' : L('Dashboard Hub');
  
  const rootBreadcrumb: BreadcrumbItem = {
    id: 'hub',
    label: hubLabel,
    view: 'disability',
    tab: 'hub',
    current: route.view === 'disability' && (!route.tab || route.tab === 'hub') && !route.section && !route.params?.section,
  };

  // If we are at the hub root, return single item
  if (route.view === 'disability' && (!route.tab || route.tab === 'hub') && !route.section && !route.params?.section) {
    return [rootBreadcrumb];
  }

  const currentTitle = getRouteTitle(route, lang);
  const currentBreadcrumb: BreadcrumbItem = {
    id: route.tab ? `${route.view}-${route.tab}` : route.view,
    label: currentTitle,
    view: route.view,
    tab: route.tab,
    current: true,
  };

  return [rootBreadcrumb, currentBreadcrumb];
}

/**
 * Safely navigates backwards using browser history if available,
 * or cleanly falls back to the specified route to prevent leaving the application.
 */
let inAppNavigationCount = 0;

export function recordInAppNavigation(): void {
  inAppNavigationCount++;
}

export function getInAppNavigationCount(): number {
  return inAppNavigationCount;
}

export function resetInAppNavigationCount(): void {
  inAppNavigationCount = 0;
}

export function smartNavigateBack(
  onNavigateFallback?: (view: AppView, tab?: DisabilityTab) => void,
  fallbackView: AppView = 'disability',
  fallbackTab: DisabilityTab = 'hub'
): void {
  // Only use browser history if we have confirmed in-app history steps to avoid navigating out or to Login
  if (typeof window !== 'undefined' && inAppNavigationCount > 0 && window.history.length > 1) {
    inAppNavigationCount--;
    window.history.back();
    return;
  }

  // Otherwise, deterministically fall back to parent/dashboard view without risking logout or external navigation
  if (onNavigateFallback) {
    onNavigateFallback(fallbackView, fallbackTab);
  } else if (typeof window !== 'undefined') {
    window.location.hash = buildHash({ view: fallbackView, tab: fallbackTab });
  }
}

