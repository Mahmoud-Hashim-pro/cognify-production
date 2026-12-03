/**
 * Blind-first offline guard for AI actions.
 *
 * Every action that needs the network says so out loud the moment it is
 * tapped while the device is offline, instead of failing silently or
 * spinning. Called from the single entry point of each AI engine so all
 * buttons that use AI are covered the same way.
 */
import { speak } from './tts';
import { toast } from '../components/Toast';

export function isDeviceOffline(): boolean {
  try {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  } catch {
    return false;
  }
}

function uiIsArabic(): boolean {
  try {
    return (document.documentElement.lang || '').toLowerCase().startsWith('ar');
  } catch {
    return false;
  }
}

/**
 * Speaks and shows the "needs internet" notice. Returns false so callers can
 * stop the action in one line: `if (!isDeviceOffline() || notifyOffline(...))`.
 */
export function notifyOffline(whatAr: string, whatEn: string): false {
  const ar = uiIsArabic();
  const msg = ar
    ? `${whatAr} محتاج إنترنت. الجهاز مش متصل بالنت دلوقتي.`
    : `${whatEn} needs an internet connection. The device is offline right now.`;
  try {
    speak(msg, ar ? 'Arabic' : 'English');
  } catch {
    /* speech is best effort */
  }
  toast.warning(msg, ar ? 'محتاج إنترنت' : 'Needs internet');
  return false;
}
