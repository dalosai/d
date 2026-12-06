import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AuthUser } from '@cryptoarm/contracts';
import { ApiError, authApi } from '../api/client';
import { getAccessToken, setAccessToken } from './accessToken';

interface AuthContextValue {
  token: string | null;
  user: AuthUser | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  completeOidc: (accessToken: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [token, setToken] = useState<string | null>(() => getAccessToken());
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const existing = getAccessToken();
    const bootstrap = existing
      ? authApi.me(existing, controller.signal).then((me) => {
          if (!controller.signal.aborted) {
            setUser(me);
          }
        })
      : authApi
          .refresh(controller.signal)
          .then((session) => {
            if (controller.signal.aborted) {
              return;
            }
            setAccessToken(session.accessToken);
            setToken(session.accessToken);
            return authApi.me(session.accessToken, controller.signal).then((me) => {
              if (!controller.signal.aborted) {
                setUser(me);
              }
            });
          });

    void bootstrap
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          setAccessToken(null);
          setToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setReady(true);
        }
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!token) {
      return;
    }
    const controller = new AbortController();
    authApi
      .me(token, controller.signal)
      .then((me) => {
        if (!controller.signal.aborted) {
          setUser(me);
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          setAccessToken(null);
          setToken(null);
          setUser(null);
        }
      });
    return () => controller.abort();
  }, [token]);

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      user,
      ready,
      login: async (email, password) => {
        const session = await authApi.login(email, password);
        setAccessToken(session.accessToken);
        setToken(session.accessToken);
        setUser(await authApi.me(session.accessToken));
      },
      completeOidc: async (accessToken) => {
        setAccessToken(accessToken);
        setToken(accessToken);
        setUser(await authApi.me(accessToken));
      },
      logout: async () => {
        try {
          await authApi.logout();
        } catch {
          /* cookie may already be gone */
        }
        setAccessToken(null);
        setToken(null);
        setUser(null);
        navigate('/login', { replace: true });
      },
    }),
    [token, user, ready, navigate],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return value;
}