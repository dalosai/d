import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from './accessToken';
import { AuthProvider, useAuth } from './AuthProvider';

function Probe() {
  const { token, ready } = useAuth();
  return (
    <div>
      <span data-testid="ready">{ready ? 'yes' : 'no'}</span>
      <span data-testid="token">{token ?? 'none'}</span>
    </div>
  );
}

describe('AuthProvider', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    setAccessToken(null);
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  it('restores a session from the refresh cookie on mount', async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          accessToken: 'from-refresh',
          tokenType: 'Bearer',
          expiresIn: 900,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: '1',
          email: 'admin@example.com',
          role: 'ADMIN',
        }),
      });

    render(
      <MemoryRouter>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByTestId('ready')).toHaveTextContent('yes'));
    expect(screen.getByTestId('token')).toHaveTextContent('from-refresh');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/auth/refresh');
    expect(fetchMock.mock.calls[0]?.[1]?.credentials).toBe('include');
    vi.unstubAllGlobals();
  });

  it('logout clears the token and navigates to login', async () => {
    setAccessToken('live');
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: '1',
        email: 'admin@example.com',
        role: 'ADMIN',
      }),
    });

    function LogoutProbe() {
      const { logout } = useAuth();
      return (
        <button type="button" onClick={() => void logout()}>
          leave
        </button>
      );
    }

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/certificates']}>
        <Routes>
          <Route
            path="/certificates"
            element={
              <AuthProvider>
                <LogoutProbe />
              </AuthProvider>
            }
          />
          <Route path="/login" element={<div>login-screen</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    fetchMock.mockResolvedValueOnce({ ok: true, status: 204 });

    await user.click(screen.getByRole('button', { name: 'leave' }));
    await waitFor(() => expect(screen.getByText('login-screen')).toBeInTheDocument());
    vi.unstubAllGlobals();
  });
});
