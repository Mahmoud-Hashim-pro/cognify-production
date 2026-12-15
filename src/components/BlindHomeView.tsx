import React, { useEffect, useRef } from 'react';
import { L } from '../lib/translations';
import { Camera, BookOpen, Footprints, ChevronLeft, ChevronRight, Mic } from 'lucide-react';
import { UserProfile } from '../types';
import { AppView } from '../lib/access';
import { DisabilityTab } from '../lib/navigation';
import { speak } from '../lib/tts';
import { VISION_AUTOSTART_KEY } from './GlobalVoiceControls';

export interface BlindHomeViewProps {
  profile: UserProfile;
  isArabic: boolean;
  onNavigate: (view: AppView, tab?: DisabilityTab) => void;
  /** Asks the shell's global microphone to start. One mic, not a second one. */
  onStartListening?: () => void;
}

/**
 * Blind-first home: one voice-first screen with three huge buttons and spoken
 * guidance from the first moment. No visual navigation required at all.
 */
const BlindHomeView: React.FC<BlindHomeViewProps> = ({ profile, isArabic, onNavigate, onStartListening }) => {
  const welcomedRef = useRef(false);

  useEffect(() => {
    if (welcomedRef.current) return;
    welcomedRef.current = true;
    let alreadyWelcomed = false;
    try {
      alreadyWelcomed = sessionStorage.getItem('rafiqi_blind_home_welcomed') === '1';
      sessionStorage.setItem('rafiqi_blind_home_welcomed', '1');
    } catch { /* noop */ }
    const name = (profile?.name || '').split(' ')[0];
    const msg = isArabic
      ? alreadyWelcomed
        ? 'رجعت للشاشة الرئيسية. قول الأمر اللي تحبه أو اختار من الأزرار الثلاثة.'
        : `أهلاً بيك${name ? ' يا ' + name : ''} في رفيقي. ثلاث اختيارات كبيرة: وصف المشهد، قراءة نص، وتنقل. وفي أي شاشة، دوس مطولا على الميكروفون واتكلم.`
      : alreadyWelcomed
        ? 'Back to the home screen. Say a command or pick one of the three buttons.'
        : `Welcome to Rafiqi${name ? ', ' + name : ''}. Three big choices: describe scene, read text, and navigate. On any screen, press and hold the microphone and talk.`;
    const timer = window.setTimeout(() => {
      speak(msg, isArabic ? 'Arabic' : 'English');
    }, 400);
    return () => window.clearTimeout(timer);
  }, [isArabic, profile?.name]);

  const openVision = (tool: 'scene' | 'read') => {
    try { sessionStorage.setItem(VISION_AUTOSTART_KEY, tool); } catch { /* noop */ }
    onNavigate('disability', 'vision');
  };

  const buttons: Array<{
    key: string;
    labelAr: string;
    labelEn: string;
    hintAr: string;
    hintEn: string;
    icon: React.ReactNode;
    className: string;
    onClick: () => void;
  }> = [
    {
      key: 'scene',
      labelAr: 'وصف المشهد',
      labelEn: 'Describe the scene',
      hintAr: 'الكاميرا تشوفلك اللي قدامك',
      hintEn: 'The camera sees what is in front of you',
      icon: <Camera aria-hidden="true" />,
      className: 'bg-[#C9A227] hover:bg-[#C9A227] focus-visible:ring-[#C9A227]/40',
      onClick: () => openVision('scene'),
    },
    {
      key: 'read',
      labelAr: 'قراءة نص',
      labelEn: 'Read text',
      hintAr: 'يقرالك أي ورقة أو لافتة',
      hintEn: 'Reads any paper or sign aloud',
      icon: <BookOpen aria-hidden="true" />,
      className: 'bg-[#C9A227] hover:bg-[#C9A227] focus-visible:ring-[#C9A227]/40',
      onClick: () => openVision('read'),
    },
    {
      key: 'nav',
      labelAr: 'تنقل',
      labelEn: 'Navigate',
      hintAr: 'مشي بإرشاد صوتي خطوة بخطوة',
      hintEn: 'Walking directions, spoken step by step',
      icon: <Footprints aria-hidden="true" />,
      className: 'bg-[#C9A227] hover:bg-[#C9A227] focus-visible:ring-[#C9A227]/40',
      onClick: () => onNavigate('voice_navigation'),
    },
  ];

  return (
    <div className="noc-bloom flex-1 w-full h-full overflow-y-auto" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="mx-auto w-full max-w-[430px] px-[26px] pt-10 pb-8 flex flex-col min-h-full">
        <p className="noc-eyebrow">{isArabic ? 'رفيقي · الصوت أولاً' : L('Rafiqi · voice first')}</p>

        <h1 className="noc-display noc-display-xl mt-5">
          {isArabic ? 'رفيقي معاك' : L('Rafiqi is with you')}
        </h1>

        <p className="noc-sub mt-4" aria-live="polite">
          {isArabic
            ? 'أقرا لك إيه الليلة، أو أوصفلك اللي حواليك، أو أكتب رسالة؟'
            : L('What should I read to you, describe, or write tonight?')}
        </p>

        <button
          type="button"
          onClick={() => onStartListening?.()}
          className="noc-cta mt-8"
        >
          <Mic className="w-[18px] h-[18px]" aria-hidden="true" />
          {isArabic ? 'ابدأ الاستماع' : L('Start listening')}
        </button>

        <div className="mt-9 flex flex-col">
          {buttons.map((b) => (
            <button
              key={b.key}
              type="button"
              onClick={b.onClick}
              aria-label={`${isArabic ? b.labelAr : L(b.labelEn)}. ${isArabic ? b.hintAr : L(b.hintEn)}`}
              className="noc-row min-h-[64px] focus:outline-none"
            >
              <span className="text-[#A7A7AD] shrink-0 [&>svg]:w-6 [&>svg]:h-6" aria-hidden="true">
                {b.icon}
              </span>
              <span className="flex flex-col items-start text-start min-w-0">
                <span className="noc-row-title text-[18.5px]">{isArabic ? b.labelAr : L(b.labelEn)}</span>
                <span className="noc-row-sub">{isArabic ? b.hintAr : L(b.hintEn)}</span>
              </span>
              {isArabic
                ? <ChevronLeft className="w-4 h-4 ms-auto text-[#3A3A40] shrink-0" aria-hidden="true" />
                : <ChevronRight className="w-4 h-4 ms-auto text-[#3A3A40] shrink-0" aria-hidden="true" />}
            </button>
          ))}
        </div>

        <p className="noc-meta mt-auto pt-10">
          {isArabic ? 'في أي شاشة · اضغط مطولا على الميكروفون' : L('Any screen · press and hold the microphone')}
        </p>
      </div>
    </div>
  );
};

export default BlindHomeView;
