import { auditEventToCsvRow, guardCsvFormula } from './audit-csv';

describe('audit CSV export', () => {
  it('prefixes spreadsheet formula starters', () => {
    expect(guardCsvFormula('=1+1')).toBe("'=1+1");
    expect(guardCsvFormula('+cmd')).toBe("'+cmd");
    expect(guardCsvFormula('-10')).toBe("'-10");
    expect(guardCsvFormula('@sum')).toBe("'@sum");
    expect(guardCsvFormula('|cmd')).toBe("'|cmd");
    expect(guardCsvFormula('\tfoo')).toBe("'\tfoo");
    expect(guardCsvFormula('\rfoo')).toBe("'\rfoo");
    expect(guardCsvFormula(' \tfoo')).toBe("' \tfoo");
  });

  it('prefixes formula starters after leading spaces', () => {
    expect(guardCsvFormula(' =CMD|')).toBe("' =CMD|");
    const row = auditEventToCsvRow({
      id: 'id-1',
      occurredAt: '2026-01-01T00:00:00.000Z',
      actorUserId: null,
      actorEmail: ' =evil@example.com',
      action: 'test',
      objectType: null,
      objectId: null,
      ip: null,
      userAgent: null,
      metadata: {},
    });
    expect(row).toContain("' =evil@example.com");
  });

  it('stringifies nested metadata for CSV cells', () => {
    const row = auditEventToCsvRow({
      id: 'id-2',
      occurredAt: '2026-01-01T00:00:00.000Z',
      actorUserId: null,
      actorEmail: null,
      action: 'server.sign',
      objectType: 'server.event',
      objectId: 'evt-1',
      ip: '203.0.113.1',
      userAgent: null,
      metadata: { request: { format: 'pades' }, statusCode: 200 },
    });
    expect(row).toContain('pades');
    expect(row).toContain('statusCode');
    expect(row).not.toContain('[object Object]');
  });

  it('quotes fields that contain commas and escapes formula cells', () => {
    const row = auditEventToCsvRow({
      id: 'id-1',
      occurredAt: '2026-01-01T00:00:00.000Z',
      actorUserId: null,
      actorEmail: '=evil@example.com',
      action: 'test',
      objectType: 'note',
      objectId: 'obj,1',
      ip: null,
      userAgent: null,
      metadata: { note: 'plain' },
    });
    expect(row).toContain("'=evil@example.com");
    expect(row).toContain('"obj,1"');
  });
});
