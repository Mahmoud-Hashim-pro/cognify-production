/**
 * The name the assistant is allowed to speak in an answer.
 *
 * The profile `name` field does not always hold a person's name. Guest and test
 * accounts carry their account handle there ("guest.test"), and older profiles
 * fall back to the e-mail local part. Both are account identifiers, and the
 * persona tells the model to greet the user by name, so an identifier put in
 * this field ends up spoken in the middle of a natural-language answer
 * ("المسار مفتوح وآمن أمامك يا guest.test").
 *
 * Only a value that reads like a human display name is returned. Anything that
 * looks like an identifier (handle, e-mail, uid, digits) returns an empty string,
 * and the persona then greets the user without a name instead.
 *
 * Keep this in step with api/_lib/displayName.ts (the server twin).
 */
export interface DisplayNameProfile {
  name?: string | null;
  displayName?: string | null;
  email?: string | null;
  uid?: string | null;
}

const GENERIC_NAMES = /^(guest|user|student|admin|test|unknown|anonymous|default|زائر|مستخدم|طالب|مجهول)$/iu;

export function safeDisplayName(profile?: DisplayNameProfile | null): string {
  if (!profile) return '';

  // Deliberately no e-mail fallback: an e-mail local part is an identifier.
  const raw = String(profile.name || profile.displayName || '').trim();
  if (!raw || raw.length > 40) return '';

  const lower = raw.toLowerCase();
  const email = String(profile.email || '').trim().toLowerCase();
  const uid = String(profile.uid || '').trim().toLowerCase();

  if (uid && lower === uid) return '';
  if (email && (lower === email || email.startsWith(`${lower}@`))) return '';

  if (/[@._]/.test(raw)) return ''; // handles, e-mails, uid-shaped values, "guest.test"
  if (/\d/.test(raw)) return ''; // ids, phone numbers, "user1234"
  if (!/\p{L}/u.test(raw)) return ''; // must contain at least one letter
  if (GENERIC_NAMES.test(raw)) return '';

  return raw;
}
