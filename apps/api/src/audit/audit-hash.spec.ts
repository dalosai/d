import { canonicalJsonStringify, computeAuditHash } from './audit-hash';

describe('audit-hash', () => {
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
    const base = {
      occurredAt: '2026-01-01T00:00:00.000Z',
      actorUserId: null,
      actorEmail: null,
      action: 'test',
      objectType: null,
      objectId: null,
    };
    const first = computeAuditHash(null, {
      ...base,
      metadata: { c: 3, a: 1, b: 2 },
    });
    const second = computeAuditHash(null, {
      ...base,
      metadata: { a: 1, b: 2, c: 3 },
    });
    expect(first).toBe(second);
  });
});
