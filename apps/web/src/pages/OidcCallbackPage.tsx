import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { authApi } from '../api/client';
import { useAuth } from '../auth/AuthProvider';

export function OidcCallbackPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { completeOidc } = useAuth();

  useEffect(() => {
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    if (!code || !state) {
      navigate('/login?error=oidc', { replace: true });
      return;
    }
    const controller = new AbortController();
    void authApi
      .oidcCallback(code, state, controller.signal)
      .then(async (session) => {
        await completeOidc(session.accessToken);
        navigate('/certificates', { replace: true });
      })
      .catch(() => {
        navigate('/login?error=oidc', { replace: true });
      });
    return () => controller.abort();
  }, [completeOidc, navigate, searchParams]);

  return (
    <div className="login-screen">
      <p className="muted">{t('login.oidcCompleting')}</p>
    </div>
  );
}
