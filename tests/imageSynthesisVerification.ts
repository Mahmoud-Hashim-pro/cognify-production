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
  const { cleanVisionDescription } = await import('../src/lib/visionCleaner.js');
  const visionAnswer =
    'ميتين جنيه مصرية. ![بدقة بالغة واذكر فوراً](https://image.pollinations.ai/prompt/%D8%A8%D8%AF%D9%82%D8%A9%20high%20quality%20detailed%20masterpiece%20sharp%20focus?width=1024&height=1024&nologo=true)';
  const cleanedVision = cleanVisionDescription(visionAnswer, 'ar');
  assert(!cleanedVision.includes('pollinations'), 'Vision answer drops the image URL');
  assert(!cleanedVision.includes('!['), 'Vision answer drops the markdown image tag');
  assert(cleanedVision.includes('ميتين جنيه مصرية'), 'Vision answer keeps the spoken content');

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
