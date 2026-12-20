import { cleanScannedBook } from '../src/lib/scannedTextCleaner.js';

let failed = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}`);
  if (!ok) failed++;
}

const pages = [1, 2, 3, 4, 5].map((n) => ({
  page: n,
  text: `كتاب الفيزياء\nمقدمة ${'أ'.repeat(n)} هذه جملة طويلة من الكتاب رقم ${n}\nوتكمل في السطر التالي\n| ~ _\nانتهت الجملة.\nجملة ${'ب'.repeat(n)} جديدة\nكلمة ${'ج'.repeat(n)} ختام\n${n}`,
}));
const { pages: out, stats } = cleanScannedBook(pages);
check('running header removed on every page', out.every((p) => !p.text.includes('كتاب الفيزياء')));
check('page number removed', out.every((p) => !/\n\d$/.test(p.text)) && stats.pageNumbersRemoved === 5);
check('noise line removed', stats.noiseLinesRemoved === 5 && out.every((p) => !p.text.includes('~')));
check('broken sentence joined', out[0].text.includes('رقم 1 وتكمل في السطر التالي'));
check('sentence end keeps a break', out[0].text.includes('انتهت الجملة.\nجملة ب جديدة'));
check('real body numbers inside text stay', out[0].text.includes('رقم 1'));

const few = cleanScannedBook([{ page: 1, text: 'عنوان\nنص\n5' }, { page: 2, text: 'عنوان\nنص آخر\n6' }]);
check('header not guessed with fewer than 4 pages', few.pages[0].text.includes('عنوان'));
check('arabic-indic page number removed', cleanScannedBook([{ page: 1, text: 'نص\n١٢' }]).pages[0].text === 'نص');
check('english hyphen join', cleanScannedBook([{ page: 1, text: 'infor-\nmation here' }]).pages[0].text === 'information here');
check('empty input is safe', cleanScannedBook([{ page: 1, text: '' }]).pages[0].text === '');

if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log('Scanned text cleaner: all passed');
