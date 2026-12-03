import React, { useState } from 'react';
import { Compass, RefreshCw, Volume2 } from 'lucide-react';
import { L } from '../lib/translations';
import { speak, stopSpeaking } from '../lib/tts';
import { getAuthHeaders } from '../services/gemini';
import { bearingDegrees, describeDirection, describeDistance, distanceMeters } from '../lib/aroundMe';

type Item = { name: string; lat: number; lon: number; wheelchair: string | null; meters: number; bearing: number };

/** Read the phone compass for a moment. Returns null if the device gives none. */
function readHeading(): Promise<number | null> {
  return new Promise((resolve) => {
    let last: number | null = null;
    const onAbs = (e: any) => {
      if (typeof e.alpha === 'number' && e.absolute) last = (360 - e.alpha) % 360;
    };
    const onIos = (e: any) => {
      if (typeof e.webkitCompassHeading === 'number') last = e.webkitCompassHeading;
      else if (typeof e.alpha === 'number' && e.absolute) last = (360 - e.alpha) % 360;
    };
    window.addEventListener('deviceorientationabsolute', onAbs as any, true);
    window.addEventListener('deviceorientation', onIos as any, true);
    window.setTimeout(() => {
      window.removeEventListener('deviceorientationabsolute', onAbs as any, true);
      window.removeEventListener('deviceorientation', onIos as any, true);
      resolve(last);
    }, 1500);
  });
}

export default function AroundMe({ isAr, onResult }: { isAr: boolean; onResult?: (t: string | null) => void }) {
  const loc = (en: string, ar: string) => (isAr ? ar : L(en));
  const [status, setStatus] = useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const [note, setNote] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [heading, setHeading] = useState<number | null>(null);
  const [summary, setSummary] = useState<string | null>(null);

  const speakText = (t: string) => {
    stopSpeaking();
    speak(t, isAr ? 'ar-SA' : 'en-US');
  };

  const run = async () => {
    // iOS asks for compass permission, and only inside a tap.
    const DOE: any = (window as any).DeviceOrientationEvent;
    if (DOE && typeof DOE.requestPermission === 'function') {
      try { await DOE.requestPermission(); } catch { /* compass stays off */ }
    }
    if (!navigator.geolocation) {
      setStatus('error');
      setNote(loc('This browser does not support location.', 'المتصفح مش بيدعم تحديد الموقع.'));
      return;
    }
    setStatus('working');
    setNote(null);
    setItems([]);
    setSummary(null);
    onResult?.(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const h = await readHeading();
          setHeading(h);
          const { latitude: la, longitude: lo } = pos.coords;
          const headers = { ...(await getAuthHeaders()), 'Accept-Language': isAr ? 'ar' : 'en' };
          const res = await fetch(`/api/mobility/nearby?lat=${la}&lon=${lo}`, { headers });
          if (!res.ok) throw new Error('upstream');
          const data = await res.json();
          const list: Item[] = (Array.isArray(data?.items) ? data.items : [])
            .filter((it: any) => it?.name && typeof it.lat === 'number' && typeof it.lon === 'number')
            .map((it: any) => ({
              name: String(it.name),
              lat: it.lat,
              lon: it.lon,
              wheelchair: it.wheelchair ? String(it.wheelchair) : null,
              meters: distanceMeters(la, lo, it.lat, it.lon),
              bearing: bearingDegrees(la, lo, it.lat, it.lon),
            }))
            .sort((a: Item, b: Item) => a.meters - b.meters);
          setItems(list);
          setStatus('done');
          if (list.length === 0) {
            setNote(loc('Nothing recorded on OpenStreetMap within about 300 metres. That does not mean nothing is there.', 'مفيش حاجة مسجلة على OpenStreetMap في حدود ٣٠٠ متر. ده مايعنيش إن مفيش حاجة هناك.'));
            return;
          }
          const text = list
            .slice(0, 8)
            .map((p) => `${p.name}, ${describeDistance(p.meters, isAr)}, ${describeDirection(p.bearing, h, isAr)}`)
            .join(isAr ? '. ' : '. ');
          setSummary(text);
          onResult?.(text);
          setNote(
            h === null
              ? loc('No compass reading from this phone, so directions are north, east, south and west.', 'التليفون ماادّاش اتجاه بوصلة، فالاتجاهات شمال وشرق وجنوب وغرب.')
              : loc('Directions are from where the top of your phone points. Hold it flat and steady.', 'الاتجاهات بالنسبة لاتجاه راس التليفون. امسكه مفرود وثابت.')
          );
        } catch {
          setStatus('error');
          setNote(loc('Could not load places right now.', 'تعذر جلب الأماكن دلوقتي.'));
        }
      },
      () => {
        setStatus('error');
        setNote(loc('Could not get your location. Check that location is allowed.', 'مقدرناش نحدد موقعك. اتأكد إن الموقع مسموح.'));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  return (
    <section aria-label={loc("What's around me", 'إيه اللي حواليا')} className="bg-[#112C4F] border border-[#24476F] rounded-2xl p-4 shadow-lg space-y-3 text-start">
      <h2 className="text-base font-bold text-[#F8FAFC]">{loc("What's around me", 'إيه اللي حواليا')}</h2>
      <p className="text-xs text-[#A9C4DD]">
        {loc(
          'Your location is sent once to our server and then to OpenStreetMap to find named places within about 300 metres. It is not saved.',
          'موقعك بيتبعت مرة واحدة لسيرفرنا وبعدين لـ OpenStreetMap عشان نلاقي أماكن بأسماء في حدود ٣٠٠ متر. مابيتحفظش.'
        )}
      </p>
      <p className="text-xs text-sky-300">
        {loc(
          'Map data in Egypt is incomplete and the phone compass can be off. This only lists named places. It never tells you a road or crossing is safe.',
          'بيانات الخريطة في مصر ناقصة وبوصلة التليفون ممكن تغلط. دي بس بتسرد أماكن بأسماء. ومابتقولش أبدا إن طريق أو عبور آمن.'
        )}
      </p>
      <button
        type="button"
        onClick={run}
        disabled={status === 'working'}
        className="w-full sm:w-auto min-h-[48px] px-4 py-2 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B9FE1]"
      >
        {status === 'working' ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Compass className="w-4 h-4" />}
        <span>{loc("Tell me what's around me", 'قولّي إيه اللي حواليا')}</span>
      </button>
      {status === 'idle' && <p className="text-xs text-[#94A3B8]">{loc('Nothing yet. Press the button to start.', 'لسه مفيش حاجة. دوس الزرار عشان نبدأ.')}</p>}
      {note && <p role={status === 'error' ? 'alert' : 'status'} aria-live="polite" className={`text-xs ${status === 'error' ? 'text-rose-300' : 'text-[#A9C4DD]'}`}>{note}</p>}
      {items.length > 0 && (
        <ul className="space-y-2">
          {items.slice(0, 8).map((p, i) => (
            <li key={i} className="p-4 rounded-2xl bg-[#17355C] border border-[#24476F] text-sm text-[#F8FAFC]">
              <span className="font-bold">{p.name}</span>
              <span className="block text-xs text-[#A9C4DD]">
                {describeDistance(p.meters, isAr)}, {describeDirection(p.bearing, heading, isAr)}
                {p.wheelchair ? ` · ${loc('wheelchair on OSM', 'كرسي متحرك على OSM')}: ${p.wheelchair}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      {summary && (
        <button
          type="button"
          onClick={() => speakText(summary)}
          className="w-full sm:w-auto min-h-[48px] px-4 py-2 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-all"
        >
          <Volume2 className="w-4 h-4" />
          <span>{loc('Listen', 'استمع')}</span>
        </button>
      )}
    </section>
  );
}
