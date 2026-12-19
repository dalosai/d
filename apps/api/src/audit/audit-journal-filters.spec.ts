import { BadRequestException } from '@nestjs/common';
import { Op } from 'sequelize';
import { escapeLikePattern, journalListWhere, parseJournalFilters } from './audit-journal-filters';

describe('audit journal filters', () => {
  it('escapes LIKE metacharacters in actor search', () => {
    expect(escapeLikePattern('100%_done\\')).toBe('100\\%\\_done\\\\');
  });

  it('parses interval bounds and builds parameterized actor iLike filter', () => {
    const filters = parseJournalFilters({
      action: 'auth.login',
      actor: 'ops%_1',
      objectType: 'user',
      from: '2026-01-01T00:00:00.000Z',
      to: '2026-01-31T23:59:59.000Z',
    });
    const where = journalListWhere(filters, null) as Record<string, unknown>;
    expect(where[Op.and]).toEqual(
      expect.arrayContaining([
        { action: 'auth.login' },
        { objectType: 'user' },
        { actorEmail: { [Op.iLike]: '%ops\\%\\_1%' } },
        { occurredAt: { [Op.gte]: filters.occurredFrom } },
        { occurredAt: { [Op.lte]: filters.occurredTo } },
      ]),
    );
  });

  it('matches actor by user id when the value is a uuid', () => {
    const id = '00000000-0000-4000-8000-000000000099';
    const filters = parseJournalFilters({ actor: id });
    const where = journalListWhere(filters, null);
    expect(where).toEqual({ actorUserId: id });
  });

  it('rejects invalid interval values', () => {
    expect(() => parseJournalFilters({ from: 'not-a-date' })).toThrow(BadRequestException);
  });

  it('rejects from after to', () => {
    expect(() =>
      parseJournalFilters({
        from: '2026-02-01T00:00:00.000Z',
        to: '2026-01-01T00:00:00.000Z',
      }),
    ).toThrow(BadRequestException);
  });
});
