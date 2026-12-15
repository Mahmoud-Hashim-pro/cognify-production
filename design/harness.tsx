/**
 * Nocturne verification harness (design-time only).
 *
 * Mounts one real screen at a time with a stand-in profile, so the restyled
 * screens can be rendered at 390x844 without signing in. Not part of the app
 * bundle: it is only reachable at /design/harness.html in the dev server.
 *
 *   /design/harness.html?s=home|work|privacy|tutor
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../src/index.css';
import BlindHomeView from '../src/components/BlindHomeView';
import AccessibleProductivityWorkspaceView from '../src/components/AccessibleProductivityWorkspaceView';
import PrivacySecurityCenter from '../src/components/PrivacySecurityCenter';
import ChatInterface from '../src/components/ChatInterface';
import type { UserProfile } from '../src/types';

const profile = {
  uid: 'harness',
  email: 'harness@example.com',
  name: 'إسراء',
  accountPath: 'Special Needs',
  level: 'Intermediate',
  role: 'Student',
  educationLevel: 'University',
  field: 'General',
  language: 'Arabic',
  accessibilityMode: 'Visual',
  voiceFirstMode: true,
  questionScore: 0,
  points: 0,
  chatThreads: [],
  accessibilityPassport: { fontSizeScale: 'normal', highContrast: false, reduceMotion: false },
} as unknown as UserProfile;

const which = new URLSearchParams(location.search).get('s') || 'home';
const noop = () => {};

function Screen() {
  switch (which) {
    case 'work':
      return (
        <AccessibleProductivityWorkspaceView
          profile={profile}
          onNavigateBack={noop}
          isDarkMode
        />
      );
    case 'privacy':
      return <PrivacySecurityCenter isArabic />;
    case 'tutor':
      return (
        <ChatInterface
          profile={profile}
          onQuestionEvaluated={noop}
          syncMessages={noop}
          onSTTStateChange={noop}
          onStreamingUpdate={noop}
          setProfile={noop}
          onNavigateBack={noop}
        />
      );
    default:
      return <BlindHomeView profile={profile} isArabic onNavigate={noop} />;
  }
}

// Diagnostic: name the element that paints the field (dev-only).
setTimeout(() => {
  const pts: Array<[number, number]> = [[200, 60], [200, 450], [200, 600]];
  const out = pts.map(([x, y]) => {
    const stack = document.elementsFromPoint(x, y);
    const painter = stack.find((e) => {
      const c = getComputedStyle(e);
      return c.backgroundColor !== 'rgba(0, 0, 0, 0)' || c.backgroundImage !== 'none';
    });
    if (!painter) return `${x},${y}: none`;
    const c = getComputedStyle(painter);
    return `${x},${y}: ${painter.tagName}.${String((painter as HTMLElement).className).slice(0, 70)} | ${c.backgroundColor} | ${c.backgroundImage.slice(0, 40)}`;
  });
  document.body.setAttribute('data-dbg', out.join('  ##  '));
}, 2500);

createRoot(document.getElementById('stage')!).render(
  <React.StrictMode>
    <div style={{ width: 390, height: 844, overflow: 'hidden', background: '#08080A' }}>
      <Screen />
    </div>
  </React.StrictMode>,
);
