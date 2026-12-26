import React, { useEffect, useRef, useState } from 'react';
import { Volume2, Square } from 'lucide-react';
import { L } from '../lib/translations';
import { cancelSpeech, isSpeaking } from '../lib/tts';
import { frOf, type UiLang } from '../lib/translations';

/**
 * A listen button that turns into a stop button while its own audio plays.
 * Same size and place; the icon and label change. Stopping cancels the browser
 * voice and the remote voice fallback.
 */
export default function ListenButton({
  onSpeak,
  isAr,
  lang,
  label,
  className = '',
  iconClassName = 'w-4 h-4',
  ariaLabel,
  testId,
  iconOnly = false,
  onStop,
}: {
  onSpeak: () => void;
  /** Called after the voice is cancelled, so the page can clear its own
   *  reading state (highlight, progress, "reading aloud" flag). Esraa, Dec 2026. */
  onStop?: () => void;
  isAr?: boolean;
  lang?: UiLang;
  label: React.ReactNode;
  className?: string;
  iconClassName?: string;
  ariaLabel?: string;
  testId?: string;
  iconOnly?: boolean;
}) {
  const [active, setActive] = useState(false);
  const startedRef = useRef(false);
  const sinceRef = useRef(0);

  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => {
      const speaking = isSpeaking();
      if (speaking) startedRef.current = true;
      else if (startedRef.current || Date.now() - sinceRef.current > 5000) setActive(false);
    }, 200);
    return () => window.clearInterval(id);
  }, [active]);

  useEffect(() => () => { /* leaving the page keeps playback decisions with the caller */ }, []);

  const stopText = (lang ?? (isAr ? 'ar' : 'en')) === 'ar' ? 'إيقاف الصوت' : (lang === 'fr' ? frOf('Stop audio') : L('Stop audio'));
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={active ? stopText : ariaLabel}
      onClick={() => {
        if (active) {
          cancelSpeech();
          onStop?.();
          setActive(false);
          return;
        }
        startedRef.current = false;
        sinceRef.current = Date.now();
        setActive(true);
        onSpeak();
      }}
      className={`${className} min-h-[48px] ${iconOnly ? 'min-w-[48px] flex items-center justify-center' : ''} ${active ? '!bg-[#B42318] !border-[#B42318] !text-white' : ''}`}
    >
      {active ? <Square className={`${iconClassName} fill-current`} aria-hidden="true" /> : <Volume2 className={iconClassName} aria-hidden="true" />}
      {!iconOnly && <span>{active ? stopText : label}</span>}
    </button>
  );
}
