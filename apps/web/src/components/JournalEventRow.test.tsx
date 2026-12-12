import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AuditListItem } from '../api/audit-types';
import { JournalEventRow } from './JournalEventRow';

const item: AuditListItem = {
  id: '1',
  occurredAt: '2026-01-15T10:00:00.000Z',
  actorUserId: 'u1',
  actorEmail: 'admin@example.com',
  action: 'auth.login',
  objectType: 'session',
  objectId: null,
  metadata: {},
};

describe('JournalEventRow', () => {
  it('renders the action once and shows actor metadata separately', () => {
    const { container } = render(<JournalEventRow item={item} />);
    expect(screen.getByText('auth.login')).toBeInTheDocument();
    expect(screen.getAllByText(/auth\.login/)).toHaveLength(1);
    expect(container.textContent).toContain('admin@example.com');
    expect(container.textContent).toContain('session');
  });
});
