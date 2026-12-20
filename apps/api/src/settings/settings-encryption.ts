import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export const ENCRYPTED_VALUE_PREFIX = 'enc:v1';

const IV_BYTES = 12;
const KEY_BYTES = 32;

const DEV_FALLBACK_KEY = createHash('sha256')
  .update('cryptoarm-admin-settings-encryption-dev-fallback-v1', 'utf8')
  .digest();

export class SettingsEncryptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SettingsEncryptionError';
  }
}

export function decodeSettingsEncryptionKey(raw: string): Buffer {
  const trimmed = raw.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  const decoded = Buffer.from(trimmed, 'base64');
  if (decoded.length !== KEY_BYTES) {
    throw new SettingsEncryptionError(
      `SETTINGS_ENCRYPTION_KEY must be 32 bytes as base64 or ${KEY_BYTES * 2} hex characters`,
    );
  }
  return decoded;
}

export function resolveSettingsEncryptionKey(raw: string | undefined, nodeEnv: string): Buffer {
  if (!raw || raw.trim() === '') {
    if (nodeEnv === 'production') {
      throw new SettingsEncryptionError('SETTINGS_ENCRYPTION_KEY is required in production');
    }
    return DEV_FALLBACK_KEY;
  }
  return decodeSettingsEncryptionKey(raw);
}

export function isEncryptedSettingValue(stored: string): boolean {
  return stored.startsWith(`${ENCRYPTED_VALUE_PREFIX}:`);
}

export function encryptSettingValue(plaintext: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    ENCRYPTED_VALUE_PREFIX,
    iv.toString('base64url'),
    tag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join(':');
}

export function decryptSettingValue(stored: string, key: Buffer): string {
  if (!isEncryptedSettingValue(stored)) {
    return stored;
  }
  const parts = stored.split(':');
  if (parts.length !== 5 || parts[0] !== 'enc' || parts[1] !== 'v1') {
    throw new SettingsEncryptionError('Invalid encrypted setting payload');
  }
  const [, , ivPart, tagPart, ciphertextPart] = parts;
  const iv = Buffer.from(ivPart, 'base64url');
  const tag = Buffer.from(tagPart, 'base64url');
  const ciphertext = Buffer.from(ciphertextPart, 'base64url');
  if (iv.length !== IV_BYTES) {
    throw new SettingsEncryptionError('Invalid encrypted setting IV');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    throw new SettingsEncryptionError('Failed to decrypt setting value');
  }
}
