/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Rafiqi (رفيقي) — Phase 10: Move & Explore — Mobility and Place Assistance Workspace
 * 
 * Accessible, safety-first mobility assistant for blind and visually impaired users:
 * 1. Place Description: Environment overview, relative clock-face landmarks, uncertainty disclosures, follow-up Q&A.
 * 2. Sign & Direction Reader: Verbatim OCR text separated from inferred directions, room/floor/exit signage.
 * 3. Entrance & Door Assistance: Door locations with clock angles, qualitative distances, verified accessibility notes.
 * 4. Public Transport Assistant: Route & destination reader, uncertainty warnings, live telemetry disclosures.
 * 5. Accessible Places Directory: Filterable directory of verified accessible facilities with data provenance.
 * 6. Navigation Integration: GPS permission handling, accuracy evaluation, and external navigation app launch (Google Maps, Apple Maps, Waze, OSM).
 * 7. Indoor Navigation Boundary: Transparent infrastructure boundary disclosures without fake positioning.
 */

import HeaderMenu, { ToolSwitcherSlot } from './HeaderMenu';
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Compass,
  Leaf,
  Eye,
  MapPin,
  Navigation,
  Bus,
  Signpost,
  DoorOpen,
  Building,
  Volume2,
  VolumeX,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  ArrowLeft,
  Menu,
  ExternalLink,
  HelpCircle,
  Sparkles,
  Phone,
  Clock,
  Layers,
  ChevronRight,
  Radio,
  Search,
  Check,
} from 'lucide-react';
import { UserProfile } from '../types';
import { localize, isArabicLocale, L } from '../lib/translations';
import { getAuthHeaders } from '../services/gemini';
import { speak, cancelSpeech } from '../lib/tts';
import { toast } from './Toast';
import MobilityCameraTool, { MobilityCameraKind } from './MobilityCameraTool';
import { AdaptiveEnvironmentPanel } from './AdaptiveEnvironmentPanel';
import {
  getMobilitySafetyAdvisory,
  MOBILITY_SAFETY_DISCLAIMER_AR,
  MOBILITY_SAFETY_DISCLAIMER_EN,
  analyzePlaceEnvironment,
  PlaceLandmark,
  RelativeClockPosition,
  formatClockPosition,
  parseDirectionalSign,
  ParsedSignResult,
  evaluateDoorwayAssistance,
  DoorAssistanceResult,
  parseTransitSign,
  TransitMatchResult,
  VERIFIED_ACCESSIBLE_PLACES,
  AccessiblePlaceItem,
  buildNavigationProviderUrl,
  getIndoorNavigationBoundary,
  classifyPlaceNameConfidence,
  PlaceNameConfidence,
} from '../lib/mobilityEngine';

export type MobilityToolId =
  | 'place_desc'
  | 'sign_reader'
  | 'entrance_door'
  | 'transit_assistant'
  | 'gps_nav'
  | 'environment';

const VALID_MOBILITY_TOOLS: readonly MobilityToolId[] = ['place_desc', 'sign_reader', 'entrance_door', 'transit_assistant', 'gps_nav', 'environment'];


interface AccessibleMobilityWorkspaceViewProps {
  profile: UserProfile;
  onNavigateBack: () => void;
  onMenuClick?: () => void;
  initialTool?: MobilityToolId;
  isDarkMode?: boolean;
}

export default function AccessibleMobilityWorkspaceView({
  profile,
  onNavigateBack,
  onMenuClick,
  initialTool = 'place_desc',
  isDarkMode = true,
}: AccessibleMobilityWorkspaceViewProps) {
  const isAr = isArabicLocale(profile.language);
  const langKey = isAr ? 'ar' : 'en';

  const legacyKindFor = (tool: MobilityToolId): MobilityCameraKind =>
    tool === 'sign_reader' ? 'sign'
      : tool === 'entrance_door' ? 'entrance'
        : tool === 'transit_assistant' ? 'transit'
          : 'place';
  const [activeTool, setActiveTool] = useState<MobilityToolId>(() => {
    if (!VALID_MOBILITY_TOOLS.includes(initialTool)) return 'place_desc';
    // The four camera tabs are one screen now; old deep links keep working.
    return ['sign_reader', 'entrance_door', 'transit_assistant'].includes(initialTool) ? 'place_desc' : initialTool;
  });
  const [camKind, setCamKind] = useState<MobilityCameraKind>(() => legacyKindFor(initialTool));
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [showSafetyModal, setShowSafetyModal] = useState(false);

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. PLACE & SCENE DESCRIPTION STATE
  // ─────────────────────────────────────────────────────────────────────────────
  const [camText, setCamText] = useState<string | null>(null);
  useEffect(() => { setCamText(null); }, [activeTool]);

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. ACCESSIBLE PLACES DIRECTORY STATE
  // ─────────────────────────────────────────────────────────────────────────────
  const [directorySearch, setDirectorySearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const filteredPlaces = useMemo(() => {
    return VERIFIED_ACCESSIBLE_PLACES.filter((p) => {
      const matchCat = selectedCategory === 'all' || p.category === selectedCategory;
      const q = directorySearch.toLowerCase().trim();
      const matchSearch =
        !q ||
        p.nameAr.toLowerCase().includes(q) ||
        p.nameEn.toLowerCase().includes(q) ||
        p.addressAr.toLowerCase().includes(q) ||
        p.addressEn.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [selectedCategory, directorySearch]);

  // ─────────────────────────────────────────────────────────────────────────────
  // 6. GEOLOCATION & NAVIGATION INTEGRATION STATE
  // ─────────────────────────────────────────────────────────────────────────────
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsAccuracyMeters, setGpsAccuracyMeters] = useState<number | null>(null);
  const [gpsErrorState, setGpsErrorState] = useState<string | null>(null);
  const [isLocatingGps, setIsLocatingGps] = useState(false);
  const [selectedNavigationApp, setSelectedNavigationApp] = useState<'google_maps' | 'apple_maps' | 'waze' | 'osm'>('google_maps');
  const [gpsPlaceName, setGpsPlaceName] = useState<string | null>(null);
  const [gpsPlaceStatus, setGpsPlaceStatus] = useState<'idle' | 'loading' | 'done' | 'unavailable' | 'too_coarse'>('idle');
  // How far the fix can be trusted to name a street or a square. A name is only
  // spoken as fact when this is 'precise'.
  const [gpsPlaceConfidence, setGpsPlaceConfidence] = useState<PlaceNameConfidence | null>(null);
  const gpsWatchRef = useRef<number | null>(null);
  // Real places come from OpenStreetMap through the app's own proxies.
  type RealPlace = { name: string; wheelchair: string | null; lat: number | null; lon: number | null; osmUrl: string | null };
  const [realPlaces, setRealPlaces] = useState<RealPlace[]>([]);
  const [placesStatus, setPlacesStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [placesNote, setPlacesNote] = useState<string | null>(null);

  // ─────────────────────────────────────────────────────────────────────────────
  // SPEECH & TTS HANDLERS
  // ─────────────────────────────────────────────────────────────────────────────
  const speakText = useCallback(
    (text: string) => {
      cancelSpeech();
      setIsSpeaking(true);
      speak(text, isAr ? 'ar-SA' : 'en-US', {
        onEnd: () => setIsSpeaking(false),
        onError: () => setIsSpeaking(false),
      });
    },
    [isAr]
  );

  const stopSpeaking = useCallback(() => {
    cancelSpeech();
    setIsSpeaking(false);
  }, []);

  // ─────────────────────────────────────────────────────────────────────────────
  // GPS HANDLER
  // ─────────────────────────────────────────────────────────────────────────────
  const stopGpsWatch = () => {
    if (gpsWatchRef.current !== null) {
      navigator.geolocation.clearWatch(gpsWatchRef.current);
      gpsWatchRef.current = null;
    }
  };

  /** Reverse geocode through the app's own proxy: coordinates only, Arabic names. */
  const lookupPlaceName = async (lat: number, lng: number) => {
    setGpsPlaceStatus('loading');
    try {
      const headers = { ...(await getAuthHeaders()), 'Accept-Language': isAr ? 'ar' : 'en' };
      const res = await fetch(`/api/mobility/geocode?lat=${lat}&lon=${lng}`, { headers });
      if (!res.ok) {
        setGpsPlaceStatus('unavailable');
        return;
      }
      const data = await res.json();
      const addr = data?.address || {};
      const parts = [
        addr.road || addr.pedestrian || addr.footway || '',
        addr.neighbourhood || addr.suburb || addr.city_district || addr.district || '',
        addr.city || addr.town || addr.village || addr.governorate || '',
      ].filter(Boolean);
      const name =
        parts.length > 0
          ? parts.join(isAr ? '، ' : ', ')
          : String(data?.display_name || '').split(',').slice(0, 3).join(isAr ? '، ' : ', ').trim();
      if (!name) {
        setGpsPlaceStatus('unavailable');
        return;
      }
      setGpsPlaceName(name);
      setGpsPlaceStatus('done');
      // The name is never spoken from here. A name spoken on its own reads as a
      // fact; the user asks for it with the "Hear the place name" button, and
      // that button always reads the accuracy figure with it.
    } catch {
      setGpsPlaceStatus('unavailable');
    }
  };

  const handleRequestLocation = () => {
    if (!navigator.geolocation) {
      const err = isAr
        ? 'خاصية تحديد الموقع الجغرافي (GPS) غير مدعومة في هذا المتصفح.'
        : L('Geolocation API is not supported in this browser.');
      setGpsErrorState(err);
      toast.error(err);
      speakText(err);
      return;
    }

    setIsLocatingGps(true);
    setGpsErrorState(null);
    setGpsPlaceName(null);
    setGpsPlaceStatus('idle');
    setGpsPlaceConfidence(null);

    // Take several readings for a few seconds and keep the most accurate one,
    // instead of trusting a single fix.
    let best: GeolocationPosition | null = null;
    let settled = false;

    const settle = () => {
      if (settled) return;
      settled = true;
      stopGpsWatch();
      setIsLocatingGps(false);

      if (!best) {
        const messageAr = 'تعذر الحصول على الموقع الجغرافي.';
        const messageEn = 'Unable to acquire geographic location.';
        setGpsErrorState(isAr ? messageAr : messageEn);
        toast.error(isAr ? messageAr : messageEn);
        speakText(isAr ? messageAr : messageEn);
        return;
      }

      const lat = best.coords.latitude;
      const lng = best.coords.longitude;
      const accuracy = best.coords.accuracy;
      const roundedAccuracy = Math.round(accuracy);
      const confidence = classifyPlaceNameConfidence(accuracy);
      setUserCoords({ lat, lng });
      setGpsAccuracyMeters(accuracy);
      setGpsPlaceConfidence(confidence);
      setGpsPlaceName(null);

      if (confidence === 'too_coarse') {
        // A fix measured in hundreds of metres or kilometres cannot name a street
        // or a square. No name is fetched and none is spoken: a place named from
        // a fix like this invites a blind user to move on the wrong place.
        setGpsPlaceStatus('too_coarse');
        const messageAr = `اتحدد موقعك، لكن دقة الموقع ±${roundedAccuracy} متر. الدقة دي مش كفاية لأقول لك اسم الشارع أو الميدان، فمش هقول اسم مكان. جرّب في مكان مفتوح، أو افتح الخريطة بالإحداثيات.`;
        const messageEn = `Your location was found, but only to ±${roundedAccuracy} metres. That is not precise enough to name the street or the square, so no place name is given. Try again in the open, or open the map with the coordinates.`;
        toast.warning(isAr ? messageAr : L(messageEn));
        speakText(isAr ? messageAr : messageEn);
        return;
      }

      if (confidence === 'precise') {
        toast.success(isAr
          ? `تم تحديد الموقع بدقة ±${roundedAccuracy} متر.`
          : L(`Location found to ±${roundedAccuracy} metres.`));
      } else {
        toast.warning(isAr
          ? `تم تحديد الموقع بدقة ضعيفة ±${roundedAccuracy} متر.`
          : L(`Location found only to ±${roundedAccuracy} metres.`));
      }

      const placeHintAr = confidence === 'approximate'
        ? 'الاسم اللي هيظهر تقريبي، ومتعتمدش عليه في تحديد شارع بعينه.'
        : 'اسم المكان متاح تحت زرار «اسمع اسم المكان».';
      const placeHintEn = confidence === 'approximate'
        ? 'The name shown is approximate; do not rely on it to identify a street.'
        : 'The place name is available under the "Hear the place name" button.';
      speakText(isAr
        ? `اتحدد موقعك، ودقة الموقع ±${roundedAccuracy} متر. ${placeHintAr}`
        : L(`Your location was found to ±${roundedAccuracy} metres. ${placeHintEn}`));

      void lookupPlaceName(lat, lng);
    };

    try {
      gpsWatchRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          if (!best || pos.coords.accuracy < best.coords.accuracy) best = pos;
          if (pos.coords.accuracy <= 10) settle();
        },
        (err) => {
          if (best) return;
          let messageAr = 'تعذر الحصول على الموقع الجغرافي.';
          let messageEn = 'Unable to acquire geographic location.';
          if (err.code === err.PERMISSION_DENIED) {
            messageAr = 'تم رفض إذن الوصول للموقع الجغرافي. يمكنك منح الإذن من إعدادات المتصفح للاستفادة من الملاحة.';
            messageEn = 'Location access permission was denied. You can grant access in browser settings.';
          } else if (err.code === err.POSITION_UNAVAILABLE) {
            messageAr = 'إشارة GPS غير متوفرة حالياً في موقعك.';
            messageEn = 'GPS signal currently unavailable at your location.';
          } else if (err.code === err.TIMEOUT) {
            messageAr = 'انتهت مهلة انتظار استجابة إشارة الأقمار الصناعية.';
            messageEn = 'GPS satellite response request timed out.';
          }
          settled = true;
          stopGpsWatch();
          setIsLocatingGps(false);
          setGpsErrorState(isAr ? messageAr : messageEn);
          toast.error(isAr ? messageAr : messageEn);
          speakText(isAr ? messageAr : messageEn);
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    } catch {
      settle();
      return;
    }

    window.setTimeout(settle, 6000);
  };

  const handleFindNearbyPlaces = () => {
    if (!navigator.geolocation) {
      setPlacesStatus('error');
      setPlacesNote(isAr ? 'المتصفح مش بيدعم تحديد الموقع.' : L('This browser does not support location.'));
      return;
    }
    setPlacesStatus('loading');
    setPlacesNote(isAr ? 'بندور على أماكن قريبة منك...' : L('Looking for places near you...'));
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const headers = { ...(await getAuthHeaders()), 'Accept-Language': isAr ? 'ar' : 'en' };
          const res = await fetch(`/api/mobility/nearby?lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`, { headers });
          if (!res.ok) throw new Error('upstream');
          const data = await res.json();
          const items: RealPlace[] = Array.isArray(data?.items)
            ? data.items.map((it: any) => ({
                name: String(it?.name || ''),
                wheelchair: it?.wheelchair ? String(it.wheelchair) : null,
                lat: typeof it?.lat === 'number' ? it.lat : null,
                lon: typeof it?.lon === 'number' ? it.lon : null,
                osmUrl: it?.osmUrl ? String(it.osmUrl) : null,
              })).filter((p: RealPlace) => p.name)
            : [];
          setRealPlaces(items);
          setPlacesStatus('done');
          setPlacesNote(
            items.length === 0
              ? (isAr ? 'مفيش أماكن مسجلة على OpenStreetMap في حدود ٣٠٠ متر.' : L('No places recorded on OpenStreetMap within about 300 metres.'))
              : (isAr ? `لقينا ${items.length} أماكن على OpenStreetMap.` : L(`Found ${items.length} places on OpenStreetMap.`))
          );
        } catch {
          setPlacesStatus('error');
          setPlacesNote(isAr ? 'تعذر جلب الأماكن دلوقتي.' : L('Could not load places right now.'));
        }
      },
      () => {
        setPlacesStatus('error');
        setPlacesNote(isAr ? 'محتاجين إذن الموقع عشان ندور حواليك.' : L('Location permission is needed to look around you.'));
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }
    );
  };

  const handleSearchPlaces = async () => {
    const q = directorySearch.trim();
    if (!q) return;
    setPlacesStatus('loading');
    setPlacesNote(isAr ? 'بندور...' : L('Searching...'));
    try {
      const headers = { ...(await getAuthHeaders()), 'Accept-Language': isAr ? 'ar' : 'en' };
      const res = await fetch(`/api/mobility/geocode?q=${encodeURIComponent(q)}`, { headers });
      if (!res.ok) throw new Error('upstream');
      const data = await res.json();
      const results: RealPlace[] = Array.isArray(data?.results)
        ? data.results.map((r: any) => ({
            name: String(r?.displayName || '').split(',').slice(0, 3).join(isAr ? '، ' : ', '),
            wheelchair: null,
            lat: Number(r?.lat),
            lon: Number(r?.lon),
            osmUrl: `https://www.openstreetmap.org/search?query=${encodeURIComponent(String(r?.displayName || q))}`,
          })).filter((p: RealPlace) => p.name)
        : [];
      setRealPlaces(results);
      setPlacesStatus('done');
      setPlacesNote(
        results.length === 0
          ? (isAr ? 'مفيش نتائج على OpenStreetMap بالاسم ده.' : L('No OpenStreetMap results for that name.'))
          : (isAr ? `لقينا ${results.length} نتائج.` : L(`Found ${results.length} results.`))
      );
    } catch {
      setPlacesStatus('error');
      setPlacesNote(isAr ? 'تعذر البحث دلوقتي.' : L('Could not search right now.'));
    }
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // SCENE FOLLOW-UP QUESTION HANDLER
  // ─────────────────────────────────────────────────────────────────────────────

  // Tools definition
  const tools: Array<{ id: MobilityToolId; titleAr: string; titleEn: string; descAr: string; descEn: string; icon: any }> = [
    // One camera screen with a purpose switch. The four separate tabs that used to
    // sit here rendered the same screen with a different button label.
    { id: 'place_desc', titleAr: 'قراءة المكان', titleEn: 'Read the place', descAr: 'وصف المكان، اللافتات، الأبواب، والمواصلات', descEn: 'Places, signs, doors, transit', icon: Compass },
    { id: 'gps_nav', titleAr: 'الملاحة وتكامل الخرائط', titleEn: 'Navigation GPS', descAr: 'اتجاهات وملاحة صوتية', descEn: 'Voice navigation', icon: Navigation },
    // بيت مساعد البيئة الجديد بعد إزالة صفحة الأدوات المكررة (الإضاءة والضجيج)
    { id: 'environment', titleAr: 'مساعد البيئة', titleEn: 'Environment Assistant', descAr: 'إضاءة وضجيج المكان', descEn: 'Light & noise levels', icon: Leaf },
  ];

  // What the "Hear the place name" button says. The accuracy travels with the
  // name every time, and an approximate name is announced as approximate.
  const placeAnnouncement = useMemo(() => {
    if (!gpsPlaceName) return '';
    const rounded = gpsAccuracyMeters !== null ? Math.round(gpsAccuracyMeters) : null;
    const accuracyText = rounded !== null
      ? (isAr ? `دقة الموقع ±${rounded} متر.` : L(`Location accuracy is ±${rounded} metres.`))
      : '';
    if (gpsPlaceConfidence === 'approximate') {
      return isAr
        ? `الاسم الأقرب على الخريطة: ${gpsPlaceName}. الاسم ده تقريبي، ${accuracyText} ومتعتمدش عليه في تحديد شارع بعينه.`
        : L(`The nearest name on the map is ${gpsPlaceName}. That name is approximate; ${accuracyText} Do not rely on it to identify a street.`);
    }
    return isAr
      ? `أنت في ${gpsPlaceName}. ${accuracyText}`
      : L(`You are in ${gpsPlaceName}. ${accuracyText}`);
  }, [gpsPlaceName, gpsPlaceConfidence, gpsAccuracyMeters, isAr]);

  const safetyAdvisory = getMobilitySafetyAdvisory();

  return (
    <div
      className={`rf-field-page w-full min-w-0 max-w-full overflow-x-hidden min-h-screen flex flex-col ${
        isDarkMode ? 'text-white' : 'tool-light text-white'
      } font-sans selection:bg-[#1769AA]/30`}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* Screen reader live announcements */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {isSpeaking ? (isAr ? 'جاري القراءة الصوتية للإرشادات...' : L('Speaking orientation guidance...')) : ''}
      </div>

      {/* ── HEADER ── */}
      <header
        role="banner"
        className="sticky top-0 z-30 flex items-center justify-between gap-2 px-3 sm:px-6 py-2.5 bg-[#112C4F]/95 backdrop-blur-md border-b border-[#24476F] shadow-md"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onNavigateBack}
            aria-label={localize(profile.language, 'Back to Move & Explore Section', 'الرجوع لقسم الحركة والاستكشاف')}
            className="min-h-[48px] min-w-[48px] p-2.5 rounded-xl bg-[#17355C] hover:bg-[#1769AA]/20 text-[#4B9FE1] border border-[#24476F] transition-all flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#1769AA]"
          >
            <ArrowLeft className={`w-5 h-5 ${isAr ? 'rotate-180' : ''}`} />
          </button>
          {onMenuClick && (
            <button
              type="button"
              onClick={onMenuClick}
              aria-label={localize(profile.language, 'Open Main Menu', 'فتح القائمة الرئيسية')}
              className="hidden min-h-[48px] min-w-[48px] p-2.5 rounded-xl bg-[#17355C] hover:bg-[#1769AA]/20 text-[#4B9FE1] border border-[#24476F] transition-all flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#1769AA]"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}

          <div className="min-w-0">
            <div className="hidden items-center gap-2">
              <span className="text-xs font-bold text-[#4B9FE1] uppercase tracking-wider">
                {localize(profile.language, 'Section 4: Move & Explore', 'القسم 4: الحركة والاستكشاف')}
              </span>
              <span className="text-[#24476F]">•</span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded-full border border-sky-400/70">
                <ShieldAlert className="w-3 h-3" />
                {localize(profile.language, 'Safety Critical Zone', 'منطقة حساسة للأمان')}
              </span>
            </div>
            <h1 className="text-base sm:text-lg font-black text-[#F8FAFC] truncate">
              <span>{localize(profile.language, 'Mobility & Places', 'الحركة والأماكن')}</span>
              <span className="hidden">
                {localize(
                  profile.language,
                  'Mobility, Places & Public Transport Assistant',
                  'مساعد الحركة واستكشاف الأماكن والنقل الميسر'
                )}
              </span>
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <ToolSwitcherSlot />
          <HeaderMenu
            ariaLabel={localize(profile.language, 'More actions', 'المزيد')}
            isDarkMode={isDarkMode}
            items={[
              {
                key: 'safety',
                label: localize(profile.language, 'Safety Rules', 'تعليمات الأمان'),
                ariaLabel: localize(profile.language, 'View Safety Advisory', 'عرض تعليمات الأمان والسلامة'),
                icon: <ShieldAlert className="w-4 h-4 text-sky-400" />,
                onSelect: () => setShowSafetyModal(true),
              },
              isSpeaking
                ? {
                    key: 'stop',
                    label: localize(profile.language, 'Stop Audio', 'إيقاف'),
                    ariaLabel: localize(profile.language, 'Stop Voice Reading', 'إيقاف النطق الصوتي'),
                    icon: <VolumeX className="w-4 h-4" />,
                    danger: true,
                    onSelect: stopSpeaking,
                  }
                : {
                    key: 'read',
                    label: localize(profile.language, 'Read Aloud', 'قراءة صوتية'),
                    ariaLabel: localize(profile.language, 'Read content aloud', 'قراءة المحتوى بصوت واضح'),
                    icon: <Volume2 className="w-4 h-4" />,
                    onSelect: () => {
                const textToRead =
                  activeTool === 'gps_nav'
                    ? (userCoords ? (isAr ? `إحداثياتك الحالية محددة بدقة ${gpsAccuracyMeters} متراً.` : L(`Your location is set to within ${gpsAccuracyMeters} meters.`)) : (isAr ? 'فعّل زر تحديد الموقع.' : L('Turn on the locate button.')))
                    : (camText || (isAr ? 'لسه مفيش نتيجة. اختار صورة.' : L('No result yet. Choose a photo.')));
                speakText(textToRead);
                    },
                  },
            ]}
          />
        </div>
      </header>

      {/* ── PROMINENT SAFETY BANNER (MANDATORY INVARIANT) ── */}
      <aside
        role="alert"
        aria-label={localize(profile.language, 'Orientation & Mobility Safety Advisory', 'إشعار السلامة والأمان الحركي')}
        /* A notice is a surface, not an accent: the same card grey as every other
           card, with its own margin and radius instead of a full-bleed band. */
        className="rf-card-surface mx-3 sm:mx-6 my-3 rounded-2xl px-4 py-3 text-xs"
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-[#1769AA] dark:text-[#64B5EF] shrink-0 mt-0.5" />
          {/* Safety text is shown in full, never clamped: a truncated warning reads
              as a broken banner and a safety advisory must not look optional. */}
          <p className="flex-1 min-w-0 leading-relaxed font-semibold">
            {isAr ? MOBILITY_SAFETY_DISCLAIMER_AR : L(MOBILITY_SAFETY_DISCLAIMER_EN)}
          </p>
        </div>
      </aside>

      {/* ── SUB-NAV: 7 ACCESSIBLE MOBILITY TABS ── */}
      <nav
        aria-label={localize(profile.language, 'Mobility Assistant Tools', 'أدوات مساعد الحركة والاستكشاف')}
        className="px-3 sm:px-6 py-2"
      >
        {/* Tool cards: uniform size, numbered, with a short description (Esraa: كل الكروت تبقى زي بعضها، مفيش صغير وكبير) */}
        <div role="tablist" className="grid grid-cols-2 sm:grid-cols-3 gap-2 py-1 items-stretch">
          {tools.map((t, idx) => {
            const Icon = t.icon;
            const isActive = activeTool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`tool-tab-${t.id}`}
                aria-controls="tool-panel"
                aria-selected={isActive}
                onClick={() => {
                  setActiveTool(t.id);
                  speakText(isAr ? t.titleAr : L(t.titleEn));
                }}
                /* One card surface, no fill in any state: the open tool is
                   weight and ink. */
                className={`rf-card-surface relative min-w-0 w-full h-full min-h-[96px] px-2.5 py-2.5 rounded-2xl text-center transition-all flex flex-col items-center justify-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#1769AA] border-0 ${
                  idx === tools.length - 1 && tools.length % 2 === 1 ? 'col-span-2 sm:col-span-1' : ''
                }`}
              >
                <span className="relative shrink-0">
                  <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${isActive ? 'text-[#1769AA] dark:text-[#64B5EF]' : 'text-slate-500 dark:text-[#94A3B8]'}`}>
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                </span>
                <span className={`text-xs leading-snug ${isActive ? 'font-extrabold' : 'font-bold'}`}>{localize(profile.language, t.titleEn, t.titleAr)}</span>
                <span className={`text-[10px] leading-snug text-slate-600 dark:text-[#94A3B8]`}>
                  {localize(profile.language, t.descEn, t.descAr)}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* ── MAIN CONTENT ── */}
      <div
        
        role="tabpanel"
        aria-labelledby={`tool-tab-${activeTool}`}
        tabIndex={-1}
        className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-4 lg:p-5 pb-24 space-y-4"
      >
        {activeTool === 'environment' && (
          <div className="p-4">
            <AdaptiveEnvironmentPanel
              isArabic={isAr}
              isDarkMode={!!isDarkMode}
              currentA11y={profile.disabilityType ?? ''}
            />
          </div>
        )}
        {activeTool === 'place_desc' && (
          <div className="space-y-3">
            <div role="group" aria-label={localize(profile.language, 'What are you photographing?', 'بتصوّر إيه؟')} className="grid grid-cols-2 sm:grid-cols-4 gap-2 px-1">
              {([
                { id: 'place', ar: 'مكان', en: 'Place' },
                { id: 'sign', ar: 'لافتة', en: 'Sign' },
                { id: 'entrance', ar: 'باب أو مدخل', en: 'Door or entrance' },
                { id: 'transit', ar: 'مواصلات', en: 'Transit' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCamKind(opt.id)}
                  aria-pressed={camKind === opt.id}
                  className={`min-h-[44px] px-4 rounded-xl border text-xs font-bold transition-colors ${camKind === opt.id
                    ? 'bg-[#1769AA] text-white border-[#1769AA]'
                    : isDarkMode ? 'bg-[#112C4F] text-slate-200 border-[#24476F]' : 'bg-white text-slate-800 border-slate-300'}`}
                >
                  {isAr ? opt.ar : L(opt.en)}
                </button>
              ))}
            </div>
            <MobilityCameraTool isAr={isAr} kind={camKind} onResult={setCamText} />
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════════════
            6. NAVIGATION & EXTERNAL GPS TAB
           ═════════════════════════════════════════════════════════════════════ */}
        {activeTool === 'gps_nav' && (
          <section role="region"
            aria-label={localize(profile.language, 'Navigation and GPS Integration', 'الملاحة وتكامل الخرائط')}
            className="space-y-4"
          >
            <div className="bg-[#112C4F] border border-[#24476F] rounded-2xl p-4 shadow-lg space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-[#F8FAFC] flex items-center gap-2">
                    <Navigation className="w-5 h-5 text-[#1769AA]" />
                    <span>{localize(profile.language, 'My Location & Maps', 'موقعي والخرائط')}</span>
                  </h2>
                  <p className="text-xs text-[#94A3B8] mt-1">
                    {localize(
                      profile.language,
                      'Find where you are now, then pick the maps app you like.',
                      'اعرف مكانك دلوقتي، وبعدين اختار تطبيق الخرائط اللي بتحبه.'
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleRequestLocation}
                  disabled={isLocatingGps}
                  className="w-full sm:w-auto min-h-[48px] px-4 py-2 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-md disabled:opacity-50"
                >
                  <MapPin className="w-4 h-4" />
                  <span>
                    {isLocatingGps
                      ? localize(profile.language, 'Finding your location...', 'بندور على موقعك...')
                      : localize(profile.language, 'Where am I now', 'أنا فين دلوقتي')}
                  </span>
                </button>
              </div>

              {/* Current position. The accuracy figure is always shown, and a
                  place name is never printed as fact: naming a square from a
                  three-kilometre fix is what sent a blind user to the wrong place. */}
              {userCoords && gpsAccuracyMeters !== null && (
                <div className="p-4 rounded-2xl bg-[#0A2342] border border-[#24476F] space-y-2" role="status" aria-live="polite">
                  <p className="text-xs font-bold text-[#CBD5E1]" data-testid="gps-accuracy">
                    {localize(
                      profile.language,
                      `Location accuracy: ±${Math.round(gpsAccuracyMeters)} m`,
                      `دقة الموقع: ±${Math.round(gpsAccuracyMeters)} متر`
                    )}
                  </p>
                  <p className="text-base font-bold text-[#F8FAFC]" data-testid="gps-place-name">
                    {gpsPlaceStatus === 'too_coarse'
                      ? localize(
                          profile.language,
                          'That accuracy is not enough to name the street or the square, so no place name is shown.',
                          'الدقة دي مش كفاية لأقول لك اسم الشارع أو الميدان، فمفيش اسم مكان معروض.'
                        )
                      : gpsPlaceName
                        ? `${gpsPlaceConfidence === 'approximate'
                            ? localize(profile.language, 'Nearest name:', 'الاسم الأقرب:')
                            : localize(profile.language, 'You are in:', 'أنت في:')} ${gpsPlaceName}`
                        : gpsPlaceStatus === 'loading'
                          ? localize(profile.language, 'Finding the place name...', 'بندور على اسم المكان...')
                          : localize(profile.language, 'Your location was found. The place name is not available right now.', 'اتحدد موقعك. اسم المكان مش متاح دلوقتي.')}
                  </p>
                  {gpsPlaceStatus === 'too_coarse' && (
                    <p className="text-xs text-[#CBD5E1]">
                      {localize(
                        profile.language,
                        'Move to an open spot and try again, or open the map with your coordinates below.',
                        'جرّب في مكان مفتوح تاني، أو افتح الخريطة بإحداثياتك تحت.'
                      )}
                    </p>
                  )}
                  {gpsPlaceStatus === 'done' && gpsPlaceName && (
                    <button
                      type="button"
                      onClick={() => speakText(placeAnnouncement)}
                      className="w-full min-h-[48px] px-4 py-2 rounded-xl border border-[#1769AA] text-[#4B9FE1] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#1769AA]"
                    >
                      <Volume2 className="w-4 h-4" aria-hidden="true" />
                      <span>{localize(profile.language, 'Hear the place name', 'اسمع اسم المكان')}</span>
                    </button>
                  )}
                  {gpsPlaceStatus !== 'too_coarse' && (
                    <p className="text-xs text-[#94A3B8] leading-relaxed">
                      {localize(
                        profile.language,
                        'To get the place name, your position is sent to OpenStreetMap. Nothing else is sent and nothing is stored.',
                        'عشان نعرف اسم المكان، موقعك بيتبعت لـ OpenStreetMap. مفيش أي حاجة تانية بتتبعت ومفيش حاجة بتتخزن.'
                      )}
                    </p>
                  )}
                </div>
              )}

              {gpsErrorState && (
                <div role="alert" className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                  <p className="font-bold">{gpsErrorState}</p>
                </div>
              )}

              {/* Provider Selection & Launch */}
              <div className="p-4 rounded-2xl bg-[#0A2342] border border-[#24476F] space-y-3">
                <h3 className="text-xs font-bold text-[#F8FAFC]">
                  {localize(profile.language, 'Choose your maps app:', 'اختار تطبيق الخرائط:')}
                </h3>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'google_maps', label: 'Google Maps' },
                    { id: 'apple_maps', label: 'Apple Maps' },
                    { id: 'waze', label: 'Waze' },
                    { id: 'osm', label: 'OpenStreetMap' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedNavigationApp(p.id as any)}
                      className={`min-h-[48px] px-4 py-2 rounded-xl text-sm font-bold border transition-all cursor-pointer ${
                        selectedNavigationApp === p.id
                          ? 'bg-[#1769AA] text-white border-[#1769AA]'
                          : 'bg-[#112C4F] text-[#CBD5E1] border-[#24476F] hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                {userCoords ? (
                  <a
                    href={(() => {
                      const { lat, lng } = userCoords;
                      switch (selectedNavigationApp) {
                        case 'apple_maps': return `https://maps.apple.com/?ll=${lat},${lng}&q=${encodeURIComponent(isAr ? 'موقعي' : 'My location')}`;
                        case 'waze': return `https://waze.com/ul?ll=${lat},${lng}`;
                        case 'osm': return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`;
                        default: return `https://www.google.com/maps?q=${lat},${lng}`;
                      }
                    })()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[48px] px-4 py-2 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-md"
                  >
                    <MapPin className="w-4 h-4" />
                    <span>{localize(profile.language, 'Show my location on the map', 'اعرض موقعي على الخريطة')}</span>
                  </a>
                ) : (
                  <p className="text-xs text-[#94A3B8] leading-relaxed">
                    {localize(profile.language, 'Tap "Where am I now" first, then you can open your position in this app.', 'دوس على "أنا فين دلوقتي" الأول، وبعدين تقدر تفتح موقعك في التطبيق ده.')}
                  </p>
                )}
              </div>
            </div>
          </section>
        )}
      </div>

      {/* ── SAFETY MODAL ── */}
      <AnimatePresence>
        {showSafetyModal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={safetyAdvisory.titleAr}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-[#112C4F] border-2 border-sky-500 rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl space-y-5 text-start"
            >
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-2xl bg-sky-500/20 text-sky-400">
                  <ShieldAlert className="w-7 h-7" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-[#F8FAFC]">
                    {isAr ? safetyAdvisory.titleAr : L(safetyAdvisory.titleEn)}
                  </h3>
                  <span className="text-xs text-sky-400 font-bold">
                    {localize(profile.language, 'Strict Orientation & Mobility Guidelines', 'إرشادات الحركة والتوجه الإلزامية')}
                  </span>
                </div>
              </div>

              <ul className="space-y-2.5 text-xs text-[#CBD5E1] leading-relaxed">
                {(isAr ? safetyAdvisory.pointsAr : safetyAdvisory.pointsEn).map((pt, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="text-sky-400 font-bold text-sm leading-none mt-0.5">•</span>
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>

              <div className="p-3.5 rounded-xl bg-[#0A2342] border border-sky-400/70 text-xs font-semibold text-sky-200 leading-relaxed">
                {isAr ? safetyAdvisory.fullAdvisoryAr : L(safetyAdvisory.fullAdvisoryEn)}
              </div>

              <div className="flex justify-end pt-2 border-t border-[#24476F]">
                <button
                  type="button"
                  onClick={() => setShowSafetyModal(false)}
                  className="min-h-[48px] px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-sm cursor-pointer shadow-md"
                >
                  {localize(profile.language, 'I Understand & Agree', 'فهمت وأوافق على التعليمات')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
