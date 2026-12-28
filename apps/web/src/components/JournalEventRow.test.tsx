import { render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { describe, expect, it } from 'vitest';
import type { AuditListItem } from '../api/audit-types';
import { i18n } from '../i18n';
import { JournalEventRow } from './JournalEventRow';

const item: AuditListItem = {
  id: '1',
  occurredAt: '2026-01-15T10:00:00.000Z',
  actorUserId: 'u1',
  actorEmail: 'admin@example.com',
  action: 'auth.login',
  objectType: 'session',
  objectId: null,
  ip: null,
  userAgent: null,
  metadata: {},
};

describe('JournalEventRow', () => {
  it('renders the action once and shows actor metadata separately', () => {
    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <JournalEventRow item={item} onOpenDetails={() => {}} />
      </I18nextProvider>,
    );
    expect(screen.getByText('auth.login')).toBeInTheDocument();
    expect(screen.getAllByText(/auth\.login/)).toHaveLength(1);
    expect(container.textContent).toContain('admin@example.com');
    expect(container.textContent).toContain('session');
  });
});
