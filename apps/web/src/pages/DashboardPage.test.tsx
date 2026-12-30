import { render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import { statsApi } from '../api/statsApi';
import { DashboardPage } from './DashboardPage';

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    token: 'token',
    user: { id: '1', email: 'admin@example.com', role: 'ADMIN' as const },
  }),
}));

vi.mock('../api/statsApi', () => ({
  statsApi: { get: vi.fn() },
}));

function renderPage() {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('DashboardPage', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ru');
    vi.mocked(statsApi.get).mockResolvedValue({
      generatedAt: new Date().toISOString(),
      certificates: {
        total: 3,
        byStore: { ROOT: 1, CA: 0, MY: 2 },
        expiringWithin30Days: 1,
        expired: 1,
        revoked: 0,
      },
      journal: { last24Hours: 2, last7Days: 4 },
      settings: { revision: 3 },
      server: { configured: true, linkState: 'reachable', appliedRevision: 3 },
      users: { total: 2, active: 2, byRole: { ADMIN: 1, OPERATOR: 1 } },
      recentEvents: [
        {
          id: '550e8400-e29b-41d4-a716-446655440000',
          occurredAt: new Date().toISOString(),
          actorUserId: null,
          actorEmail: null,
          action: 'auth.login',
          objectType: 'user',
          objectId: null,
          ip: null,
          userAgent: null,
          metadata: {},
        },
      ],
    });
  });

  it('renders metric cards and recent events', async () => {
    renderPage();
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Дашборд' })).toBeInTheDocument(),
    );
    expect(screen.getByText('ROOT 1 · CA 0 · MY 2')).toBeInTheDocument();
    expect(screen.getByText('auth.login')).toBeInTheDocument();
    expect(statsApi.get).toHaveBeenCalled();
  });
});
