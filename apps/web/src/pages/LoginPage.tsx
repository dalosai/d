import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ApiError, authApi } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { LocaleThemeControls } from '../layout/LocaleThemeControls';

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { login, token } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [oidc, setOidc] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (token) {
      navigate('/certificates', { replace: true });
    }
  }, [token, navigate]);

  useEffect(() => {
    void authApi
      .providers()
      .then((providers) => setOidc(providers.oidc))
      .catch(() => setOidc(false));
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await login(email, password);
      navigate('/certificates');
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.status === 401 ? t('login.invalid') : t('list.error'),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="login-screen">
      <form className="card" onSubmit={onSubmit}>
        <LocaleThemeControls />
        <h1>{t('login.title')}</h1>
        <p className="muted">{t('login.lead')}</p>
        <label>
          {t('login.email')}
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label>
          {t('login.password')}
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        {error ? (
          <p className="alert" role="alert">
            {error}
          </p>
        ) : null}
        <button className="primary" type="submit" disabled={pending}>
          {t('login.submit')}
        </button>
        <p className="hint">
          <button type="button" disabled>
            {t('login.oidc')}
          </button>
          <span> {oidc ? t('login.oidcSoon') : t('login.oidcOff')}</span>
        </p>
      </form>
    </div>
  );
}
