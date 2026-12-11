/**
 * Client-Side AES-256-GCM Encryption at Rest with Device-Bound Key Storage for Rafiqi 2.0
 * 
 * Provides robust client-side confidentiality for sensitive student data:
 *  - Chat Threads (/users/{uid}/threads/{threadId})
 *  - Spatial Memory Objects (/users/{uid}/spatialObjects/{objectId})
 *  - Vision Memories and Sensitive Notes
 * 
 * Architecture & Key Derivation (Device-Bound Random Vault + KEK/DEK):
 *  1. Native Web Crypto API (crypto.subtle) - Zero npm dependencies, hardware-accelerated.
 *  2. Device-Bound Random Vault Secret:
 *     Instead of predictable key derivation from UID alone, each device generates
 *     a cryptographically secure 256-bit random vault secret (`crypto.getRandomValues`)
 *     persisted in device storage (`rafiqi_device_vault_${userId}`).
 *  3. Key Derivation:
 *     PBKDF2-HMAC-SHA256 with 100,000 iterations combines the device-bound secret with
 *     the user UID, or an optional user-held passphrase (KEK -> DEK pattern).
 *     Without access to the client device vault or the user's secret passphrase, an attacker
 *     who only knows the user's UID and the open-source code cannot derive the encryption key.
 *  4. Cipher: AES-256-GCM with unique 96-bit (12-byte) initialization vector per encryption
 *     and built-in 128-bit authentication tag verification.
 *  5. Storage at rest in Firestore:
 *     {
 *       "encrypted": true,
 *       "version": 1,
 *       "iv": "<base64>",
 *       "ciphertext": "<base64>",
 *       "updatedAt": "<iso>"
 *     }
 *  6. Backward Compatibility: Transparently detects and parses legacy unencrypted
 *     records, automatically re-encrypting them on next persistence.
 */

import type { Message, SpatialObjectRecord, VisionMemory } from '../types';
import { L, isArabicActive } from './translations';

export interface EncryptedPayload {
  encrypted: true;
  version: number;
  iv: string;
  ciphertext: string;
  updatedAt?: string;
}

export interface EncryptedThreadDoc extends EncryptedPayload {
  threadId?: string;
  messageCount?: number;
}

export interface EncryptedSpatialDoc extends EncryptedPayload {
  id: string;
  category?: string;
}

// In-memory key cache to prevent redundant PBKDF2 executions during a session
const userKeyCache = new Map<string, CryptoKey>();

// User-held custom passphrases (optional KEK)
const userPassphraseCache = new Map<string, string>();

/**
 * Sets an optional user-held passphrase for client-side encryption.
 * When set, the encryption key is derived from the user's passphrase (KEK -> DEK),
 * providing end-to-end user-sovereign protection across devices.
 */
export function setUserCustomPassphrase(userId: string, passphrase: string): void {
  if (!userId) return;
  userPassphraseCache.set(userId, passphrase);
  for (const key of userKeyCache.keys()) {
    if (key.startsWith(`${userId}:`)) {
      userKeyCache.delete(key);
    }
  }
}

/**
 * Clears the user's custom passphrase from memory.
 */
export function clearUserCustomPassphrase(userId?: string): void {
  if (userId) {
    userPassphraseCache.delete(userId);
    for (const key of userKeyCache.keys()) {
      if (key.startsWith(`${userId}:`)) {
        userKeyCache.delete(key);
      }
    }
  } else {
    userPassphraseCache.clear();
    userKeyCache.clear();
  }
}

/**
 * Checks whether an active custom passphrase is set for this user.
 */
export function hasUserCustomPassphrase(userId: string): boolean {
  return !!userPassphraseCache.get(userId);
}

/**
 * Gets the active custom passphrase for this user, if set.
 */
export function getUserCustomPassphrase(userId: string): string | undefined {
  return userPassphraseCache.get(userId);
}

// In-memory fallback for environments without localStorage (e.g., Node test runner)
const nodeVaultStore = new Map<string, string>();

/**
 * Helper to get the active SubtleCrypto interface safely across
 * browser and Node test environments.
 */
function getSubtle(): SubtleCrypto {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
    return window.crypto.subtle;
  }
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
    return globalThis.crypto.subtle;
  }
  throw new Error('[userCryptoEngine] Web Crypto API (crypto.subtle) is not supported in this environment.');
}

/**
 * Converts ArrayBuffer to Base64 string
 */
function bufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Converts Base64 string to Uint8Array
 */
function base64ToBuffer(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(base64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Retrieves or initializes a 256-bit cryptographically secure device-bound vault secret.
 * Stored locally in device storage (`rafiqi_device_vault_${userId}`).
 */
export function getDeviceVaultSecret(userId: string): Uint8Array {
  const storageKey = `rafiqi_device_vault_${userId}`;
  let storedBase64: string | null = null;

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      storedBase64 = window.localStorage.getItem(storageKey);
    } catch {}
  } else {
    storedBase64 = nodeVaultStore.get(storageKey) || null;
  }

  if (storedBase64) {
    try {
      return base64ToBuffer(storedBase64);
    } catch {
      // Regenerate if corrupted
    }
  }

  // Generate 256-bit (32-byte) cryptographically secure random secret
  const secretBytes = new Uint8Array(32);
  if (typeof window !== 'undefined' && window.crypto) {
    window.crypto.getRandomValues(secretBytes);
  } else if (typeof globalThis !== 'undefined' && globalThis.crypto) {
    globalThis.crypto.getRandomValues(secretBytes);
  } else {
    throw new Error('[userCryptoEngine] Secure random source unavailable.');
  }

  const encoded = bufferToBase64(secretBytes);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(storageKey, encoded);
    } catch {}
  } else {
    nodeVaultStore.set(storageKey, encoded);
  }

  return secretBytes;
}

/**
 * Generates a stable salt for key derivation.
 * - In passphrase mode (KEK), generates a deterministic salt derived from userId and domain seed,
 *   enabling identical key derivation across different devices (Device A and Device B).
 * - In device-bound mode (no passphrase), binds salt to the device random secret and userId.
 */
async function getUserSalt(userId: string, isPassphraseMode: boolean = false): Promise<Uint8Array> {
  const subtle = getSubtle();
  const encoder = new TextEncoder();

  if (isPassphraseMode) {
    const seed = encoder.encode(`rafiqi_kek_salt_v11_${userId}_portable`);
    const hashBuffer = await subtle.digest('SHA-256', seed);
    return new Uint8Array(hashBuffer).slice(0, 16);
  }

  const deviceSecret = getDeviceVaultSecret(userId);
  const uidBytes = encoder.encode(`rafiqi_device_salt_v11_${userId}`);
  const combined = new Uint8Array(deviceSecret.length + uidBytes.length);
  combined.set(deviceSecret, 0);
  combined.set(uidBytes, deviceSecret.length);

  const hashBuffer = await subtle.digest('SHA-256', combined);
  return new Uint8Array(hashBuffer).slice(0, 16);
}

/**
 * Exports the device-bound vault secret as a portable recovery string (Base64).
 * Allows a user to back up their device key or sync it to a secondary device.
 */
export function exportDeviceVaultRecoveryKey(userId: string): string {
  if (!userId) {
    throw new Error('[userCryptoEngine] Cannot export vault key without userId');
  }
  const secret = getDeviceVaultSecret(userId);
  return bufferToBase64(secret);
}

/**
 * Imports a portable recovery key into the local device vault.
 * Overwrites the local device secret for this user and invalidates any cached keys.
 */
export function importDeviceVaultRecoveryKey(userId: string, recoveryKey: string): void {
  if (!userId || !recoveryKey) {
    throw new Error('[userCryptoEngine] Invalid userId or recoveryKey');
  }
  const trimmed = recoveryKey.trim();
  const secretBytes = base64ToBuffer(trimmed);
  if (secretBytes.length !== 32) {
    throw new Error('[userCryptoEngine] Invalid recovery key length. Expected 32 bytes (256-bit).');
  }

  const storageKey = `rafiqi_device_vault_${userId}`;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(storageKey, trimmed);
    } catch {}
  } else {
    nodeVaultStore.set(storageKey, trimmed);
  }

  // Invalidate any cached CryptoKeys for this user
  for (const key of userKeyCache.keys()) {
    if (key.startsWith(`${userId}:`)) {
      userKeyCache.delete(key);
    }
  }
}

/**
 * Derives a 256-bit AES-GCM CryptoKey using PBKDF2 with 100,000 iterations.
 * Combines UID with device-bound random secret or optional user-held passphrase.
 */
export async function deriveUserEncryptionKey(
  userId: string,
  customPassphrase?: string
): Promise<CryptoKey> {
  if (!userId) {
    throw new Error('[userCryptoEngine] Cannot derive encryption key without userId');
  }

  const effectivePassphrase = customPassphrase || getUserCustomPassphrase(userId);
  const isPassphraseMode = Boolean(effectivePassphrase);
  const cacheKey = `${userId}:${effectivePassphrase || 'device_bound'}`;
  const cachedKey = userKeyCache.get(cacheKey);
  if (cachedKey) return cachedKey;

  const subtle = getSubtle();
  const salt = await getUserSalt(userId, isPassphraseMode);
  const encoder = new TextEncoder();

  let rawKeyMaterial: Uint8Array;
  if (effectivePassphrase) {
    rawKeyMaterial = encoder.encode(`${userId}:${effectivePassphrase}:rafiqi_kek_v11`);
  } else {
    const deviceSecret = getDeviceVaultSecret(userId);
    const prefix = encoder.encode(`rafiqi_device_bound_key:${userId}:`);
    rawKeyMaterial = new Uint8Array(prefix.length + deviceSecret.length);
    rawKeyMaterial.set(prefix, 0);
    rawKeyMaterial.set(deviceSecret, prefix.length);
  }

  const baseKey = await subtle.importKey(
    'raw',
    rawKeyMaterial,
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  const derivedKey = await subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  userKeyCache.set(cacheKey, derivedKey);
  return derivedKey;
}

/**
 * Clears the user key cache (e.g. on logout)
 */
export function clearUserEncryptionCache(): void {
  userKeyCache.clear();
}

/**
 * Derives the legacy deterministic AES-256-GCM key used in earlier releases.
 * Does not depend on the randomized localStorage device vault secret, enabling
 * seamless backward compatibility for records created before the vault was introduced,
 * or across devices prior to vault synchronization.
 */
export async function deriveLegacyUserEncryptionKey(
  userId: string,
  customPassphrase?: string
): Promise<CryptoKey> {
  const effectivePassphrase = customPassphrase || getUserCustomPassphrase(userId);
  const cacheKey = `legacy_v10:${userId}:${effectivePassphrase || 'default'}`;
  const cachedKey = userKeyCache.get(cacheKey);
  if (cachedKey) return cachedKey;

  const subtle = getSubtle();
  const encoder = new TextEncoder();

  // Check if legacy salt exists in storage
  let saltBytes: Uint8Array | null = null;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const storedSalt = window.localStorage.getItem(`rafiqi_salt_${userId}`);
      if (storedSalt) saltBytes = base64ToBuffer(storedSalt);
    } catch {}
  }

  if (!saltBytes) {
    // Deterministic fallback seed
    const rawSeed = encoder.encode(`rafiqi_zero_knowledge_v10_${userId}_spatial_chat_salt`);
    const hashBuffer = await subtle.digest('SHA-256', rawSeed);
    saltBytes = new Uint8Array(hashBuffer).slice(0, 16);
  }

  const secretString = effectivePassphrase
    ? `${userId}:${effectivePassphrase}:rafiqi_e2e_v10`
    : `rafiqi_identity_vault:${userId}:device_held_secret_token_v1`;

  const rawKeyMaterial = encoder.encode(secretString);

  const baseKey = await subtle.importKey(
    'raw',
    rawKeyMaterial,
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  const derivedKey = await subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  userKeyCache.set(cacheKey, derivedKey);
  return derivedKey;
}

/**
 * Resolves candidate keys to try for decrypting a record.
 * 1. Primary active key (current device vault or passphrase).
 * 2. Deterministic legacy v10 key (for backwards compatibility).
 * 3. Alternate mode (if customPassphrase mode was active, also try device vault, and vice versa).
 */
export async function getCandidateDecryptionKeys(
  userId: string,
  customPassphrase?: string
): Promise<Array<{ key: CryptoKey; label: string }>> {
  const candidates: Array<{ key: CryptoKey; label: string }> = [];

  // 1. Primary key (current v11 derivation)
  try {
    const primaryKey = await deriveUserEncryptionKey(userId, customPassphrase);
    candidates.push({ key: primaryKey, label: 'primary' });
  } catch {}

  // 2. Legacy deterministic v10 key
  try {
    const legacyKey = await deriveLegacyUserEncryptionKey(userId, customPassphrase);
    candidates.push({ key: legacyKey, label: 'legacy_v10' });
  } catch {}

  // 3. Fallback: if customPassphrase is supplied or configured, also try without passphrase (pure device vault)
  const effectivePassphrase = customPassphrase || getUserCustomPassphrase(userId);
  if (effectivePassphrase) {
    try {
      const vaultKey = await deriveUserEncryptionKey(userId, undefined);
      candidates.push({ key: vaultKey, label: 'device_vault_nopass' });
    } catch {}
    try {
      const legacyNoPass = await deriveLegacyUserEncryptionKey(userId, undefined);
      candidates.push({ key: legacyNoPass, label: 'legacy_v10_nopass' });
    } catch {}
  }

  // 4. Deterministic vault seed candidate (for cross-device legacy compatibility)
  try {
    const subtle = getSubtle();
    const encoder = new TextEncoder();
    const detSecret = new Uint8Array(await subtle.digest('SHA-256', encoder.encode(`rafiqi_device_seed_${userId}`)));
    const uidBytes = encoder.encode(`rafiqi_device_salt_v11_${userId}`);
    const combined = new Uint8Array(detSecret.length + uidBytes.length);
    combined.set(detSecret, 0);
    combined.set(uidBytes, detSecret.length);
    const saltBytes = new Uint8Array(await subtle.digest('SHA-256', combined)).slice(0, 16);
    const prefix = encoder.encode(`rafiqi_device_bound_key:${userId}:`);
    const rawKeyMaterial = new Uint8Array(prefix.length + detSecret.length);
    rawKeyMaterial.set(prefix, 0);
    rawKeyMaterial.set(detSecret, prefix.length);
    const baseKey = await subtle.importKey('raw', rawKeyMaterial, { name: 'PBKDF2' }, false, ['deriveKey']);
    const detKey = await subtle.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    candidates.push({ key: detKey, label: 'deterministic_vault' });
  } catch {}

  return candidates;
}

/**
 * Encrypts any JSON-serializable data with AES-256-GCM.
 */
export async function encryptData<T>(
  data: T,
  userId: string,
  customPassphrase?: string
): Promise<EncryptedPayload> {
  const subtle = getSubtle();
  const key = await deriveUserEncryptionKey(userId, customPassphrase);

  const iv = new Uint8Array(12);
  if (typeof window !== 'undefined' && window.crypto) {
    window.crypto.getRandomValues(iv);
  } else if (typeof globalThis !== 'undefined' && globalThis.crypto) {
    globalThis.crypto.getRandomValues(iv);
  } else {
    throw new Error('No secure random source available');
  }

  const encoder = new TextEncoder();
  const serialized = JSON.stringify(data);
  const plaintext = encoder.encode(serialized);

  const ciphertextBuffer = await subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintext
  );

  return {
    encrypted: true,
    version: 1,
    iv: bufferToBase64(iv),
    ciphertext: bufferToBase64(ciphertextBuffer),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Decrypts AES-256-GCM ciphertext payload back into typed object.
 * Returns payload as-is if it is not encrypted (backward compatibility).
 * Tries multiple key derivation candidates (current device vault + legacy deterministic v10)
 * to prevent data loss across devices or storage wipes.
 */
export async function decryptData<T>(
  payload: any,
  userId: string,
  customPassphrase?: string
): Promise<T> {
  if (!payload || typeof payload !== 'object') {
    return payload as T;
  }

  // If not encrypted, return as-is (legacy plaintext)
  if (!isEncryptedPayload(payload)) {
    return payload as T;
  }

  const subtle = getSubtle();
  const iv = base64ToBuffer(payload.iv);
  const ciphertext = base64ToBuffer(payload.ciphertext);

  const candidates = await getCandidateDecryptionKeys(userId, customPassphrase);

  let lastError: any = null;
  for (const candidate of candidates) {
    try {
      const decryptedBuffer = await subtle.decrypt(
        { name: 'AES-GCM', iv },
        candidate.key,
        ciphertext
      );
      const decoder = new TextDecoder();
      const jsonString = decoder.decode(decryptedBuffer);
      return JSON.parse(jsonString) as T;
    } catch (err: any) {
      lastError = err;
      // OperationError: tag check failed with this key; proceed to next candidate
    }
  }

  const failureError = new Error(`[userCryptoEngine] Decryption failed: OperationError (tried ${candidates.length} candidate keys)`);
  (failureError as any).name = 'OperationError';
  (failureError as any).triedKeyCount = candidates.length;
  (failureError as any).version = payload.version;
  throw failureError;
}

/**
 * Checks whether an incoming payload is encrypted with Rafiqi AES-256-GCM.
 */
export function isEncryptedPayload(obj: any): boolean {
  return (
    obj !== null &&
    typeof obj === 'object' &&
    obj.encrypted === true &&
    typeof obj.iv === 'string' &&
    typeof obj.ciphertext === 'string'
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CHAT THREADS ENCRYPTION ADAPTERS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Encrypts an array of chat messages into an encrypted thread document for Firestore.
 */
export async function encryptThreadMessages(
  messages: Message[],
  userId: string
): Promise<EncryptedThreadDoc> {
  const enc = await encryptData(messages, userId);
  return {
    ...enc,
    messageCount: messages.length,
  };
}

/**
 * Decrypts an incoming Firestore thread document into Message[] array.
 * Handles both legacy plaintext `{ messages: [...] }` and `{ encrypted: true, ... }`.
 * Preserves message history metadata even if encrypted on a different device.
 */
export async function decryptThreadMessages(
  rawDocData: any,
  userId: string
): Promise<Message[]> {
  if (!rawDocData) return [];

  // If already encrypted doc
  if (isEncryptedPayload(rawDocData)) {
    try {
      const decrypted = await decryptData<Message[]>(rawDocData, userId);
      return Array.isArray(decrypted) ? decrypted : [];
    } catch (err) {
      console.warn('[userCryptoEngine] Thread document encrypted with inaccessible key. Preserving conversation placeholder:', (err as any)?.message || err);
      return [
        {
          id: 'decrypt_error',
          role: 'assistant',
          content: isArabicActive()
            ? '🔒 تم تشفير سجل هذه المحادثة في جلسة أخرى أو على جهاز آخر. يمكنك مزامنة مفتاح استرداد خزنة جهازك من الإعدادات لعرض هذه المحادثة.'
            : L('🔒 Message history was encrypted in another session or on a different device. You can sync your device vault recovery key in Settings to view this conversation.'),
          timestamp: rawDocData.updatedAt || new Date().toISOString(),
        },
      ];
    }
  }

  // Legacy plaintext fallback: doc has `{ messages: [...] }`
  if (Array.isArray(rawDocData.messages)) {
    return rawDocData.messages as Message[];
  }

  return [];
}

// ─────────────────────────────────────────────────────────────────────────────
// SPATIAL MEMORY ENCRYPTION ADAPTERS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Encrypts a physical spatial object record for storage in
 * /users/{uid}/spatialObjects/{objectId}
 */
export async function encryptSpatialRecord(
  record: SpatialObjectRecord,
  userId: string
): Promise<EncryptedSpatialDoc> {
  const enc = await encryptData(record, userId);
  return {
    id: record.id,
    category: record.category,
    ...enc,
  };
}

/**
 * Decrypts an incoming spatial object document from Firestore.
 * Handles both encrypted records and legacy plaintext records.
 * If decryption fails (e.g. created on another device without synced vault key),
 * returns a safe non-destructive placeholder preserving the original encrypted payload
 * without crashing or deleting the record.
 */
let hasWarnedSpatialKeyMismatch = false;

export async function decryptSpatialRecord(
  rawDocData: any,
  userId: string
): Promise<SpatialObjectRecord | null> {
  if (!rawDocData) return null;

  if (isEncryptedPayload(rawDocData)) {
    try {
      const decrypted = await decryptData<SpatialObjectRecord>(rawDocData, userId);
      return decrypted;
    } catch (err) {
      if (!hasWarnedSpatialKeyMismatch) {
        hasWarnedSpatialKeyMismatch = true;
        console.warn('[userCryptoEngine] Spatial objects encrypted with inaccessible key. Preserving record payload.');
      }
      // Return a non-destructive locked placeholder preserving original metadata & encrypted payload
      const placeholder: SpatialObjectRecord = {
        id: rawDocData.id || `encrypted_${Date.now()}`,
        uid: userId,
        category: (rawDocData.category as any) || 'object',
        objectName: rawDocData.category
          ? `🔒 Protected ${rawDocData.category} (Encrypted on another device)`
          : '🔒 Protected Item (Encrypted on another device)',
        confidence: 1.0,
        timestamp: rawDocData.updatedAt || new Date().toISOString(),
        lastSeenTimestamp: Date.now(),
        notes: 'This object was encrypted on another device or prior session. Sync device vault key in Settings to decrypt.',
        isEncryptedPlaceholder: true,
        rawEncryptedPayload: rawDocData,
      } as any;
      return placeholder;
    }
  }

  // Legacy plaintext fallback
  if (rawDocData.id && (rawDocData.objectName || rawDocData.category)) {
    return rawDocData as SpatialObjectRecord;
  }

  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// VISION MEMORY ENCRYPTION ADAPTERS
// ─────────────────────────────────────────────────────────────────────────────

/** Firestore shape of an encrypted vision memory: non-sensitive metadata stays
 *  queryable (id, date, category); label/description/snapshot are encrypted. */
export interface EncryptedVisionMemoryDoc extends EncryptedPayload {
  id: string;
  createdAt: string;
  memoryType?: VisionMemory['memoryType'];
}

/**
 * Encrypts a Visual Companion memory ("remember this as...") before it is
 * written into the user document's visionMemories array. Same AES-256-GCM
 * device-vault key as chat threads and spatial objects.
 */
export async function encryptVisionMemory(
  memory: VisionMemory,
  userId: string
): Promise<EncryptedVisionMemoryDoc> {
  const enc = await encryptData(
    {
      label: memory.label,
      description: memory.description,
      imageUrl: memory.imageUrl ?? null,
    },
    userId
  );
  return {
    id: memory.id,
    createdAt: memory.createdAt,
    memoryType: memory.memoryType,
    ...enc,
  };
}

let hasWarnedVisionKeyMismatch = false;

/**
 * Decrypts one stored vision memory. Legacy plaintext records (saved before
 * encryption shipped) pass through unchanged so they can be migrated.
 * On key mismatch (memory saved on another device without a synced vault key)
 * returns a non-destructive locked placeholder instead of dropping the record.
 */
export async function decryptVisionMemory(
  raw: any,
  userId: string
): Promise<VisionMemory | null> {
  if (!raw) return null;

  if (isEncryptedPayload(raw)) {
    try {
      const dec = await decryptData<{ label: string; description: string; imageUrl?: string | null }>(raw, userId);
      return {
        id: raw.id,
        createdAt: raw.createdAt || new Date().toISOString(),
        memoryType: raw.memoryType,
        label: dec.label,
        description: dec.description,
        imageUrl: dec.imageUrl ?? undefined,
      };
    } catch {
      if (!hasWarnedVisionKeyMismatch) {
        hasWarnedVisionKeyMismatch = true;
        console.warn('[userCryptoEngine] Vision memories encrypted with inaccessible key. Preserving records.');
      }
      return {
        id: raw.id || `encrypted_${Date.now()}`,
        createdAt: raw.createdAt || new Date().toISOString(),
        memoryType: raw.memoryType,
        label: '🔒',
        description: 'This memory was encrypted on another device. Sync your device vault key in Settings to read it.',
      };
    }
  }

  // Legacy plaintext fallback
  if (typeof raw.label === 'string') {
    return raw as VisionMemory;
  }
  return null;
}
