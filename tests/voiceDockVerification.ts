import fs from 'fs';
const src = fs.readFileSync('src/components/GlobalVoiceControls.tsx', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');
const checks: Array<[string, boolean]> = [
  ['hold-to-talk pointer handlers kept', /onPointerDown=\{handlePressStart\}/.test(src) && /onPointerUp=\{handlePressEnd\}/.test(src)],
  ['SOS fully removed from the voice dock', !/useEmergencySOS|triggerEmergencySOS|devicemotion|rafiqi:trigger-sos|showEmergencyModal/.test(src)],
  ['keyboard / screen reader click toggles', /e\.detail !== 0/.test(src) && /onClick=\{handleClick\}/.test(src)],
  ['aria-pressed present', /aria-pressed=/.test(src)],
  ['aria-label mentions tap mode', /tap once to start/.test(src)],
  ['mic is a small floating corner button with no full-width bar', /data-voice-dock/.test(src) && /fixed end-3/.test(src) && /safe-area-inset-bottom/.test(src) && !/border-t border-\[#232327\]/.test(src)],
  // The dock must stay mounted after <main> inside the layout column. The old
  // assertion pinned the comment to the very next line; Nocturne now mounts the
  // phone bottom nav between them, so the invariant is "after main, still in the
  // column", not "immediately after main".
  ['dock mounted inside the layout column after main',
    app.indexOf('</main>') !== -1 &&
    app.indexOf('Global blind-first controls') > app.indexOf('</main>') &&
    /<\/main>[\s\S]*?\{\/\* Global blind-first controls[\s\S]*?<GlobalVoiceControls/.test(app)],
  ['minimum 56px target kept', /minWidth: 56, minHeight: 56/.test(src)],
];
let failed = 0;
for (const [n, ok] of checks) { console.log(`${ok ? 'PASS' : 'FAIL'} voice dock: ${n}`); if (!ok) failed++; }
console.log(`Voice dock verification: ${checks.length - failed} passed, ${failed} failed`);
if (failed) process.exit(1);
