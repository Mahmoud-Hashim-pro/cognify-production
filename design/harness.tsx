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

// Diagnostic: list every element (and pseudo-element) that paints, dev-only.
setTimeout(() => {
  const root = document.getElementById('stage');
  const out: string[] = [];
  root?.querySelectorAll('*').forEach((e) => {
    const c = getComputedStyle(e);
    const b = getComputedStyle(e, '::before');
    const a = getComputedStyle(e, '::after');
    const tag = `${e.tagName}.${String((e as HTMLElement).className).slice(0, 55)}`;
    if (c.backgroundColor !== 'rgba(0, 0, 0, 0)' || c.backgroundImage !== 'none') {
      out.push(`E ${tag} :: ${c.backgroundColor} :: ${c.backgroundImage.slice(0, 45)}`);
    }
    if (b.backgroundColor !== 'rgba(0, 0, 0, 0)' || b.backgroundImage !== 'none') {
      out.push(`B ${tag} :: ${b.backgroundColor} :: ${b.backgroundImage.slice(0, 45)}`);
    }
    if (a.backgroundColor !== 'rgba(0, 0, 0, 0)' || a.backgroundImage !== 'none') {
      out.push(`A ${tag} :: ${a.backgroundColor} :: ${a.backgroundImage.slice(0, 45)}`);
    }
  });
  document.body.setAttribute('data-dbg', out.slice(0, 14).join('  ##  '));
}, 3000);

createRoot(document.getElementById('stage')!).render(
  <React.StrictMode>
    <div style={{ width: 390, height: 844, overflow: 'hidden', background: '#08080A' }}>
      <Screen />
    </div>
  </React.StrictMode>,
);
