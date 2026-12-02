import { useState, useEffect, useCallback, useRef } from 'react';
import { L } from '../lib/translations';
import { UserProfile } from '../types';
import { loadContacts, makePhoneCall } from '../lib/contacts';
import { dispatchServerEmergencySOS } from '../lib/emergencyDispatcher';
import { triggerHapticAlert } from '../lib/hapticNavEngine';
import { toast } from '../components/Toast';

export interface UseEmergencySOSProps {
  profile?: Partial<UserProfile> | null;
  motorLang: 'ar' | 'en' | 'fr';
  isArabic: boolean;
  speakSafe: (text: string, overrideLang?: string) => void;
}

export type SOSDispatchStatus = 'idle' | 'sending' | 'confirmed' | 'failed';

export function useEmergencySOS({
  profile,
  motorLang,
  isArabic,
  speakSafe,
}: UseEmergencySOSProps) {
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [emergencyCountdown, setEmergencyCountdown] = useState<number | null>(null);
  const [emergencyGeoCoords, setEmergencyGeoCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [sosDispatchStatus, setSosDispatchStatus] = useState<SOSDispatchStatus>('idle');
  const [sosIncidentId, setSosIncidentId] = useState<string>('');
  const [sosDispatchedChannels, setSosDispatchedChannels] = useState<string[]>([]);
  const isMountedRef = useRef(true);
  // Guards against repeat dispatches: the countdown effect used to re-fire on every
  // parent render (unstable deps) while the countdown sat at 0, spamming identical
  // error toasts and repeat phone calls (Esraa 49729782). One trigger = one dispatch.
  const dispatchFiredRef = useRef(false);
  const speakSafeRef = useRef(speakSafe);
  speakSafeRef.current = speakSafe;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const cancelEmergencySOS = useCallback(() => {
    setShowEmergencyModal(false);
    setEmergencyCountdown(null);
    setSosDispatchStatus('idle');
    dispatchFiredRef.current = false;
  }, []);

  const triggerEmergencySOS = useCallback(
    (_source: 'eye_closure' | 'button' | 'vocal') => {
      triggerHapticAlert('danger');
      setShowEmergencyModal(true);
      setEmergencyCountdown(5);
      setSosDispatchStatus('idle');
      setSosIncidentId('');
      setSosDispatchedChannels([]);
      dispatchFiredRef.current = false;

      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            if (isMountedRef.current) {
              setEmergencyGeoCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
            }
          },
          (err) => {
            console.warn('[useEmergencySOS] Geolocation error:', err);
          },
          { timeout: 5000, enableHighAccuracy: true }
        );
      }

      const msg = isArabic
        ? 'نداء استغاثة عاجل! تم إطلاق حالة الطوارئ!'
        : motorLang === 'fr'
        ? "Alerte d'urgence ! SOS déclenché !"
        : 'Emergency SOS alert triggered!';
      speakSafe(msg);
    },
    [isArabic, motorLang, speakSafe]
  );

  useEffect(() => {
    if (emergencyCountdown === null) return;
    if (emergencyCountdown <= 0) {
      // Fire exactly once per trigger, then clear the countdown so no re-render,
      // geolocation update, or prop-identity change can dispatch again.
      if (dispatchFiredRef.current) return;
      dispatchFiredRef.current = true;
      setEmergencyCountdown(null);
      setSosDispatchStatus('sending');
      const currentContacts = loadContacts();
      const lat = emergencyGeoCoords?.lat;
      const lng = emergencyGeoCoords?.lng;
      const mapUrl = lat && lng ? `https://maps.google.com/?q=${lat},${lng}` : '';
      const primary = currentContacts.find((c) => c.isPrimaryEmergency) || currentContacts[0];
      const caregiverPhone = primary?.phone || '';
      const caregiverName = isArabic ? (primary?.nameAr || primary?.nameEn) : (primary?.nameEn || primary?.nameAr);

      const sosText = isArabic
        ? `🚨 نداء استغاثة عاجل (Emergency SOS) من مستخدم Rafiqi: أحتاج إلى مساعدة طبية فورية! ${mapUrl ? `موقعي الحالي على الخريطة: ${mapUrl}` : ''}`
        : `🚨 Emergency SOS from Rafiqi user: I need immediate medical assistance! ${mapUrl ? `Location: ${mapUrl}` : ''}`;

      dispatchServerEmergencySOS({
        uid: profile?.uid,
        studentName: profile?.name || (isArabic ? 'طالب رفيقي' : L('Rafiqi Student')),
        caregiverPhone,
        caregiverName,
        location: emergencyGeoCoords || undefined,
        source: 'eye_closure',
        text: sosText,
      }).then((res) => {
        if (!isMountedRef.current) return;
        if (res.success) {
          setSosDispatchStatus('confirmed');
          setSosIncidentId(res.incidentId || '');
          setSosDispatchedChannels(res.channels || ['server_event_bus']);
          toast.success(
            isArabic
              ? `تم استلام وتوثيق الاستغاثة بالخادم (${res.incidentId})`
              : `SOS confirmed by server (${res.incidentId})`
          );
          speakSafeRef.current(
            isArabic
              ? 'تم تأكيد وصول نداء الاستغاثة بنجاح إلى الخادم والمرافقين'
              : L('Emergency SOS confirmed and dispatched by server')
          );
        } else {
          // Failure is shown once as the SOS modal's inline status with the direct-call
          // button; no error toast (toasts are transient and stack, the modal is where
          // the user already is). The spoken warning and one direct-call fallback stay.
          setSosDispatchStatus('failed');
          speakSafeRef.current(
            isArabic
              ? 'تنبيه: تعذر الإرسال التلقائي، جاري التحويل للاتصال المباشر'
              : L('Warning: Automated dispatch failed')
          );
          if (caregiverPhone) {
            makePhoneCall(caregiverPhone);
          }
        }
      });
      return;
    }

    const timer = setTimeout(() => {
      if (isMountedRef.current) {
        setEmergencyCountdown((c) => (c !== null ? c - 1 : null));
      }
    }, 1000);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emergencyCountdown, emergencyGeoCoords, isArabic, profile?.name, profile?.uid]);

  return {
    showEmergencyModal,
    setShowEmergencyModal,
    emergencyCountdown,
    setEmergencyCountdown,
    emergencyGeoCoords,
    sosDispatchStatus,
    sosIncidentId,
    sosDispatchedChannels,
    triggerEmergencySOS,
    cancelEmergencySOS,
  };
}
