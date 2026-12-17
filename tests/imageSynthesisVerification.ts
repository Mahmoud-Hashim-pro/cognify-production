import {
  isImageGenerationRequest,
  extractImageSubject,
  buildImageUrl,
  hasMarkdownImage,
  ensureImageInResponse,
} from '../api/_lib/imageSynthesis.js';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`❌ FAIL: ${message}`);
    process.exit(1);
  }
  console.log(`  ✅ PASS: ${message}`);
}

async function run() {
  console.log('\n============================================================');
  console.log('🎨 VERIFYING IMAGE SYNTHESIS & VISUAL FULFILLMENT');
  console.log('============================================================\n');

  // 1. Direct Request Detection
  console.log('--- 1. Request Detection ---');
  assert(
    isImageGenerationRequest('yes naruto uzumaki just give me an image of it'),
    'Detects user request: "yes naruto uzumaki just give me an image of it"'
  );
  assert(
    isImageGenerationRequest('give me an image of a red sports car'),
    'Detects user request: "give me an image of a red sports car"'
  );
  assert(
    isImageGenerationRequest('عايز صورة لبرج إيفل في باريس'),
    'Detects Arabic image request: "عايز صورة لبرج إيفل في باريس"'
  );
  assert(
    isImageGenerationRequest('ارسم لي شجرة عائلة'),
    'Detects Arabic drawing request: "ارسم لي شجرة عائلة"'
  );
  assert(
    isImageGenerationRequest('where', 'Here is an image of Naruto Uzumaki for you:'),
    'Detects follow-up "where" after assistant promised an image'
  );
  assert(
    !isImageGenerationRequest('how does quicksort work?'),
    'Rejects standard conceptual text query'
  );

  // 2. Subject Extraction
  console.log('\n--- 2. Subject Extraction ---');
  const subject1 = extractImageSubject('yes naruto uzumaki just give me an image of it');
  assert(
    subject1.toLowerCase().includes('naruto uzumaki'),
    `Extracted subject correctly from user prompt: "${subject1}"`
  );

  const subject2 = extractImageSubject('give me an image of the solar system planets');
  assert(
    subject2.toLowerCase().includes('solar system planets'),
    `Extracted subject: "${subject2}"`
  );

  const subject3 = extractImageSubject('عايز صورة لبرج القاهرة');
  assert(
    subject3.includes('برج القاهرة'),
    `Extracted Arabic subject: "${subject3}"`
  );

  const history = [
    { role: 'user', content: 'yes naruto uzumaki just give me an image of it' },
    { role: 'assistant', content: 'Okay, Mahmoud! Here is an image of Naruto Uzumaki for you:' },
  ];
  const subjectWhere = extractImageSubject('where', history[1].content, history);
  assert(
    subjectWhere.toLowerCase().includes('naruto uzumaki'),
    `Extracted subject on "where" follow-up: "${subjectWhere}"`
  );

  // 3. Image URL Generation
  console.log('\n--- 3. URL Construction ---');
  const url = buildImageUrl('naruto uzumaki');
  assert(
    url.startsWith('https://image.pollinations.ai/prompt/'),
    'URL points to Pollinations API'
  );
  assert(
    url.includes('naruto%20uzumaki'),
    'URL encodes subject properly'
  );
  assert(
    url.includes('nologo=true'),
    'URL includes clean rendering flag'
  );

  // 4. Fulfillment & Attachment Safety
  console.log('\n--- 4. Fulfillment & Attachment Safety ---');
  const userPrompt = 'yes naruto uzumaki just give me an image of it';
  const hallucinatedOutput = 'Okay, Mahmoud! Here is an image of Naruto Uzumaki for you:';
  const fulfilled = ensureImageInResponse(userPrompt, hallucinatedOutput, []);

  assert(
    !hasMarkdownImage(fulfilled.text),
    'Answer text carries no markdown image tag'
  );
  assert(
    !fulfilled.text.includes('http'),
    'Answer text carries no image URL in the prose'
  );
  assert(
    fulfilled.text === hallucinatedOutput,
    'Answer text is left exactly as the model wrote it'
  );
  assert(
    fulfilled.attachment !== undefined,
    'Response generates attachment object'
  );
  assert(
    fulfilled.attachment?.type === 'image/jpeg',
    'Attachment has valid MIME type'
  );
  assert(
    fulfilled.attachment?.url.includes('naruto%20uzumaki'),
    'Attachment URL matches generated image'
  );

  console.log('\n--- 5. Vision Answer Hygiene (currency, colour, OCR) ---');
  const { cleanVisionDescription, stripGeneratedImageLinks } = await import('../src/lib/visionCleaner.js');
  const visionAnswer =
    'ميتين جنيه مصرية. ![بدقة بالغة واذكر فوراً](https://image.pollinations.ai/prompt/%D8%A8%D8%AF%D9%82%D8%A9%20high%20quality%20detailed%20masterpiece%20sharp%20focus?width=1024&height=1024&nologo=true)';
  const cleanedVision = cleanVisionDescription(visionAnswer, 'ar');
  assert(!cleanedVision.includes('pollinations'), 'Vision answer drops the image URL');
  assert(!cleanedVision.includes('!['), 'Vision answer drops the markdown image tag');
  assert(cleanedVision.includes('ميتين جنيه مصرية'), 'Vision answer keeps the spoken content');

  // The OCR tab renders lastDescription in the extracted-text panel and the copy
  // button writes that same string to the clipboard, so this covers both.
  const ocrAnswer = 'النصوص المكتوبة هي: فريش ميلك وان لتر. ![أمامه](https://image.pollinations.ai/prompt/x?width=1024&nologo=true)';
  const copied = cleanVisionDescription(ocrAnswer, 'ar');
  assert(!/https?:\/\//.test(copied), 'Copied OCR text carries no image URL');
  assert(copied.includes('فريش ميلك وان لتر'), 'Copied OCR text keeps the page content');
  assert(
    cleanVisionDescription('زور الموقع https://rafiqi-ai.vercel.app/help للتفاصيل', 'ar').includes('rafiqi-ai.vercel.app'),
    'A URL printed on the page survives OCR'
  );
  assert(
    !cleanVisionDescription('صورة: https://image.pollinations.ai/prompt/abc?width=1024', 'ar').includes('pollinations'),
    'A bare generated-image URL is dropped'
  );

  // Exact production OCR answer: the alt text and the URL both contain
  // parentheses, which used to leave a percent-encoded tail behind.
  const prodOcr = 'لا توجد مخاطر في الصورة. النصوص المكتوبة هي كالتالي: فريش ميلك وان لتر. بيست بي فور: 2027-03-14. كيب ريفريجيريتيد أت فور سي. ![أمامه (كتاب، ورقة، شاشة، لافتة، منتج، أو مستند)](https://image.pollinations.ai/prompt/%D8%A3%D9%85%D8%A7%D9%85%D9%87%20(%D9%83%D8%AA%D8%A7%D8%A8%D8%8C%20%D9%88%D8%B1%D9%82%D8%A9%D8%8C%20%D8%B4%D8%A7%D8%B4%D8%A9%D8%8C%20%D9%84%D8%A7%D9%81%D8%AA%D8%A9%D8%8C%20%D9%85%D9%86%D8%AA%D8%AC%D8%8C%20%D8%A3%D9%88%20%D9%85%D8%B3%D8%AA%D9%86%D8%AF)%20high%20quality%20detailed%20masterpiece%20sharp%20focus?width=1024&height=1024&nologo=true)';
  const prodCopied = cleanVisionDescription(prodOcr, 'ar');
  assert(!/https?:\/\/|pollinations|%20high/.test(prodCopied), 'Production OCR answer leaves no URL fragment behind');
  assert(prodCopied.endsWith('كيب ريفريجيريتيد أت فور سي.'), 'Production OCR answer ends on its last real line');

  // The chat answer copy button writes stripGeneratedImageLinks(m.content) to the
  // clipboard: the generated-image URL goes, the answer's own words and markdown stay.
  const chatAnswer = 'Here is an image of Naruto Uzumaki for you:\n\n**Bold** text stays.\n\n![Naruto Uzumaki](https://image.pollinations.ai/prompt/naruto%20uzumaki%20high%20quality%20detailed%20masterpiece%20sharp%20focus?width=1024&height=1024&nologo=true)';
  const chatCopied = stripGeneratedImageLinks(chatAnswer);
  assert(!/https?:\/\//.test(chatCopied), 'Copied chat answer carries no image URL');
  assert(chatCopied.includes('**Bold** text stays.'), 'Copied chat answer keeps its markdown');
  assert(chatCopied.includes('Here is an image of Naruto Uzumaki'), 'Copied chat answer keeps its words');
  assert(stripGeneratedImageLinks('see [the docs](https://example.com/x)') === 'see the docs', 'A Markdown link is copied as its words');

  console.log('\n--- 6. Spoken Name Hygiene ---');
  const { safeDisplayName } = await import('../api/_lib/displayName.js');
  assert(safeDisplayName({ name: 'guest.test', email: 'guest.test@rafiqi.local' }) === '', 'Account handle is never spoken');
  assert(safeDisplayName({ name: '', email: 'esraa@example.com' }) === '', 'E-mail local part is never spoken');
  assert(safeDisplayName({ name: 'user1234' }) === '', 'Id-shaped names are never spoken');
  assert(safeDisplayName({ name: 'guest' }) === '', 'Generic guest label is never spoken');
  assert(safeDisplayName({ name: 'Esraa Hosni' }) === 'Esraa Hosni', 'A real display name is spoken');
  assert(safeDisplayName({ name: 'محمود' }) === 'محمود', 'An Arabic display name is spoken');

  const { buildPersona } = await import('../api/_lib/ai.js');
  const baseProfile = { level: 'Basic', role: 'Student', field: 'General', language: 'Arabic', accessibilityMode: 'Visual' };
  const guestPersona = buildPersona({ ...baseProfile, uid: 'guest-explorer', name: 'guest.test', email: 'guest.test@rafiqi.local' } as any, '', undefined, '');
  assert(!guestPersona.includes('guest.test'), 'The persona never carries the account handle');
  const namedPersona = buildPersona({ ...baseProfile, uid: 'u1', name: 'Esraa Hosni', email: 'esraa@example.com' } as any, '', undefined, '');
  assert(namedPersona.includes('Esraa Hosni'), 'A real display name reaches the persona');

  console.log('\n============================================================');
  console.log('🎉 IMAGE SYNTHESIS & ANSWER HYGIENE: ALL ASSERTIONS PASSED');
  console.log('============================================================\n');
}

run().catch((e) => {
  console.error('Fatal test error:', e);
  process.exit(1);
});
