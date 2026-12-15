// Regression guard: no sideways scrolling on phones.
// Tab and chip rows must wrap (not scroll sideways), the Admin Hub must carry its
// phone-layout and light-theme scopes, and wrapped text must be allowed to break.
import { readFileSync } from 'node:fs';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { passed++; console.log(`PASS no sideways scroll: ${name}`); }
  else { failed++; console.error(`FAIL no sideways scroll: ${name}`); }
};
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const rows = [
  'src/components/SectionToolBar.tsx',
  'src/components/ui/Tabs.tsx',
];
for (const f of rows) {
  check(`${f} has no overflow-x scroller`, !/overflow-x-(auto|scroll)/.test(read(f)));
}
const dis = read('src/components/DisabilityModeView.tsx');
check('DisabilityModeView chip row wraps', !/flex items-center gap-2 overflow-x-auto custom-scrollbar pb-1 pt-1/.test(dis));

const admin = read('src/components/AdminDashboard.tsx');
check('Admin Hub root uses admin-stack', admin.includes('admin-stack'));
check('Admin Hub header and tab pill wrap', admin.includes('flex-wrap md:flex-nowrap') && !/backdrop-blur-md overflow-x-auto/.test(admin));
check('Admin Hub has no Graduation section', !/Graduation/.test(admin));

const css = read('src/index.css');
// The admin light scope is the same rule; the navy it scopes became the Nocturne
// surface #0C0C0F in the sweep.
check('index.css has Admin Hub light scope', css.includes('.admin-light .bg-\\[\\#0C0C0F\\]'));
check('index.css stacks admin tables on phones', css.includes('.admin-stack table'));
check('index.css lets pre-wrapped text break', css.includes('.whitespace-pre-wrap, .whitespace-pre-line { overflow-wrap: anywhere; }'));

console.log(`No sideways scroll verification: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
