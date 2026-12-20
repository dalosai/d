import { createHash, createHmac, randomBytes } from 'node:crypto';
import {
  decryptSettingValue,
  encryptSettingValue,
  decodeSettingsEncryptionKey,
  deriveSettingSecretHashKey,
  ENCRYPTED_VALUE_PREFIX,
  hashSettingSecretValue,
  SETTING_SECRET_HASH_PREFIX,
  resolveSettingsEncryptionKey,
  SettingsEncryptionError,
} from './settings-encryption';

const sampleKey = randomBytes(32);
const otherKey = randomBytes(32);

describe('settings encryption', () => {
  it('round-trips plaintext', () => {
    const plaintext = 'license-key,api-secret';
    const stored = encryptSettingValue(plaintext, sampleKey);
    expect(stored.startsWith(`${ENCRYPTED_VALUE_PREFIX}:`)).toBe(true);
    expect(decryptSettingValue(stored, sampleKey)).toBe(plaintext);
  });

  it('uses a different IV on each encrypt', () => {
    const a = encryptSettingValue('same', sampleKey);
    const b = encryptSettingValue('same', sampleKey);
    expect(a).not.toBe(b);
    expect(decryptSettingValue(a, sampleKey)).toBe('same');
    expect(decryptSettingValue(b, sampleKey)).toBe('same');
  });

  it('returns legacy plaintext values unchanged', () => {
    expect(decryptSettingValue('legacy-plain-secret', sampleKey)).toBe('legacy-plain-secret');
  });

  it('rejects tampered ciphertext or tag', () => {
    const stored = encryptSettingValue('secret', sampleKey);
    const parts = stored.split(':');
    const tamperedCipher = `${parts[0]}:${parts[1]}:${parts[2]}:${parts[3]}:AAAA`;
    const tamperedTag = `${parts[0]}:${parts[1]}:AAAA${parts[2].slice(4)}:${parts[3]}:${parts[4]}`;
    expect(() => decryptSettingValue(tamperedCipher, sampleKey)).toThrow(SettingsEncryptionError);
    expect(() => decryptSettingValue(tamperedTag, sampleKey)).toThrow(SettingsEncryptionError);
  });

  it('rejects decryption with the wrong key', () => {
    const stored = encryptSettingValue('secret', sampleKey);
    expect(() => decryptSettingValue(stored, otherKey)).toThrow(SettingsEncryptionError);
  });

  it('parses hex and base64 keys', () => {
    const hex = sampleKey.toString('hex');
    expect(decodeSettingsEncryptionKey(hex)).toEqual(sampleKey);
    expect(decodeSettingsEncryptionKey(sampleKey.toString('base64'))).toEqual(sampleKey);
  });

  it('requires a key in production and allows a dev fallback otherwise', () => {
    expect(() => resolveSettingsEncryptionKey(undefined, 'production')).toThrow(
      SettingsEncryptionError,
    );
    const fallback = resolveSettingsEncryptionKey(undefined, 'test');
    expect(fallback).toEqual(
      createHash('sha256')
        .update('cryptoarm-admin-settings-encryption-dev-fallback-v1', 'utf8')
        .digest(),
    );
  });

  it('rejects an auth tag with the wrong length', () => {
    const stored = encryptSettingValue('secret', sampleKey);
    const parts = stored.split(':');
    const shortTag = `${parts[0]}:${parts[1]}:${parts[2]}:${Buffer.alloc(8).toString('base64url')}:${parts[4]}`;
    expect(() => decryptSettingValue(shortTag, sampleKey)).toThrow(
      'Invalid encrypted setting auth tag',
    );
  });
});

describe('setting secret HMAC hash', () => {
  const keyA = randomBytes(32);
  const keyB = randomBytes(32);
  const plaintext = 'license-key,api-secret';

  it('is deterministic for one key and value', () => {
    const first = hashSettingSecretValue(plaintext, keyA);
    const second = hashSettingSecretValue(plaintext, keyA);
    expect(first).toBe(second);
    expect(first).toMatch(new RegExp(`^${SETTING_SECRET_HASH_PREFIX}:[0-9a-f]{64}$`));
  });

  it('differs across encryption keys', () => {
    expect(hashSettingSecretValue(plaintext, keyA)).not.toBe(
      hashSettingSecretValue(plaintext, keyB),
    );
  });

  it('does not equal unsalted SHA-256 of the plaintext', () => {
    const hmac = hashSettingSecretValue(plaintext, keyA);
    const legacySha = createHash('sha256').update(plaintext, 'utf8').digest('hex');
    expect(hmac).not.toBe(legacySha);
    expect(hmac).not.toContain(plaintext);
    const subkey = deriveSettingSecretHashKey(keyA);
    expect(hmac).toBe(
      `${SETTING_SECRET_HASH_PREFIX}:${createHmac('sha256', subkey).update(plaintext, 'utf8').digest('hex')}`,
    );
  });
});
