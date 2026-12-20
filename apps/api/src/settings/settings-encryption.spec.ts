import { createHash, randomBytes } from 'node:crypto';
import {
  decryptSettingValue,
  encryptSettingValue,
  decodeSettingsEncryptionKey,
  ENCRYPTED_VALUE_PREFIX,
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
});
