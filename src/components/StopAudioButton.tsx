import React, { useEffect, useState } from 'react';
import { Square } from 'lucide-react';
import { L } from '../lib/translations';
import { cancelSpeech, isSpeaking } from '../lib/tts';

/**
 * One stop control for every read-aloud button in the app. It appears only
 * while something is being spoken and stops it (browser voice or the remote
 * voice fallback). Sits between the two corner buttons, above the safe area.
 */
const StopAudioButton: React.FC<{ isArabic: boolean }> = ({ isArabic }) => {
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = isSpeaking();
      setPlaying((prev) => (prev === now ? prev : now));
    }, 300);
    return () => window.clearInterval(id);
  }, []);
  if (!playing) return null;
  return (
    <div
      className="fixed inset-x-0 z-[61] flex justify-center pointer-events-none"
      style={{ bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' }}
    >
      <button
        type="button"
        data-testid="stop-audio"
        onClick={() => { cancelSpeech(); setPlaying(false); }}
        aria-label={isArabic ? 'إيقاف الصوت' : L('Stop audio')}
        className="pointer-events-auto min-h-[48px] px-5 rounded-full bg-[#B42318] text-white text-sm font-bold flex items-center gap-2 shadow-lg border border-white/40"
      >
        <Square className="w-4 h-4 fill-current" aria-hidden="true" />
        <span>{isArabic ? 'إيقاف الصوت' : L('Stop audio')}</span>
      </button>
    </div>
  );
};

export default StopAudioButton;
