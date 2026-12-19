import {
  canonicalJsonStringify,
  computeAuditHash,
  computeAuditHashLegacyCanonical,
  computeAuditHashLegacyRaw,
  storedHashMatchesRow,
} from './audit-hash';

describe('audit-hash', () => {
  const baseBody = {
    occurredAt: '2026-01-01T00:00:00.000Z',
    actorUserId: 'user-1',
    actorEmail: 'u@example.com',
    action: 'auth.login',
    objectType: 'user',
    objectId: 'user-1',
    metadata: {},
  };

  it('serializes metadata with recursively sorted keys', () => {
    const a = canonicalJsonStringify({
      metadata: { zebra: 1, alpha: 2, nested: { z: 1, a: 2 } },
      action: 'test',
    });
    const b = canonicalJsonStringify({
      action: 'test',
      metadata: { alpha: 2, nested: { a: 2, z: 1 }, zebra: 1 },
    });
    expect(a).toBe(b);
  });

  it('produces the same hash for equivalent metadata key order', () => {
    const first = computeAuditHash(null, {
      ...baseBody,
      metadata: { c: 3, a: 1, b: 2 },
      ip: null,
      userAgent: null,
    });
    const second = computeAuditHash(null, {
      ...baseBody,
      metadata: { a: 1, b: 2, c: 3 },
      ip: null,
      userAgent: null,
    });
    expect(first).toBe(second);
  });

  it('includes ip and userAgent in the current hash', () => {
    const without = computeAuditHash(null, { ...baseBody, ip: null, userAgent: null });
    const withClient = computeAuditHash(null, {
      ...baseBody,
      ip: '203.0.113.1',
      userAgent: 'Mozilla/5.0',
    });
    expect(without).not.toBe(withClient);
    const legacy = computeAuditHashLegacyCanonical(null, baseBody);
    expect(legacy).not.toBe(without);
  });

  it('verifies legacy canonical rows and rejects tampered legacy payloads', () => {
    const legacyHash = computeAuditHashLegacyCanonical(null, baseBody);
    const payload = { ...baseBody, ip: null, userAgent: null };
    expect(storedHashMatchesRow(legacyHash, null, payload)).toBe(true);

    const tampered = { ...payload, action: 'auth.login.tampered' };
    expect(storedHashMatchesRow(legacyHash, null, tampered)).toBe(false);
  });

  it('verifies raw-metadata legacy rows and rejects tampering', () => {
    const metadata = { b: 2, a: 1 };
    const legacyHash = computeAuditHashLegacyRaw(null, {
      ...baseBody,
      metadata,
    });
    const payload = {
      ...baseBody,
      metadata: { ...metadata },
      ip: null,
      userAgent: null,
    };
    expect(storedHashMatchesRow(legacyHash, null, payload)).toBe(true);

    const tampered = { ...payload, metadata: { a: 1, b: 3 } };
    expect(storedHashMatchesRow(legacyHash, null, tampered)).toBe(false);
  });

  it('does not accept a legacy hash when ip or userAgent is set on the row', () => {
    const legacyHash = computeAuditHashLegacyCanonical(null, baseBody);
    expect(
      storedHashMatchesRow(legacyHash, null, {
        ...baseBody,
        ip: '203.0.113.1',
        userAgent: null,
      }),
    ).toBe(false);
    expect(
      storedHashMatchesRow(legacyHash, null, {
        ...baseBody,
        ip: null,
        userAgent: 'InjectedAgent/1.0',
      }),
    ).toBe(false);
  });

  it('rejects ip tampering on rows signed with the current format', () => {
    const signed = computeAuditHash(null, {
      ...baseBody,
      ip: '203.0.113.2',
      userAgent: 'Agent/1',
    });
    const payload = { ...baseBody, ip: '203.0.113.99', userAgent: 'Agent/1' };
    expect(storedHashMatchesRow(signed, null, payload)).toBe(false);
  });
});
