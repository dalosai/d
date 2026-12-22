import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ApiError, authApi } from '../api/client';
import { withAppBase } from '../api/withAppBase';
import { useAuth } from '../auth/AuthProvider';
import { BrandLogo } from '../components/BrandLogo';
import { DemoBadge } from '../components/DemoBadge';
import { Icon } from '../components/Icon';
import { DEMO_PASSWORD, DEMO_USERS } from '../demo/constants';
import { isDemoMode } from '../demo/isDemoMode';
import { LocaleThemeControls } from '../layout/LocaleThemeControls';

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { login, token, ready } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [oidcEnabled, setOidcEnabled] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (ready && token) {
      navigate('/certificates', { replace: true });
    }
  }, [ready, token, navigate]);

  useEffect(() => {
    if (searchParams.get('error') === 'oidc') {
      setError(t('login.oidcFailed'));
    }
  }, [searchParams, t]);

  useEffect(() => {
    if (isDemoMode()) {
      setOidcEnabled(false);
      return;
    }
    void authApi
      .providers()
      .then((providers) => setOidcEnabled(providers.oidc))
      .catch(() => setOidcEnabled(false));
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
      <form className="card login-card" onSubmit={onSubmit}>
        <div className="login-card-toolbar">
          <LocaleThemeControls />
        </div>
        <header className="login-brand">
          <BrandLogo size={54} className="login-brand-logo" />
          <p className="login-brand-title">{t('app.title')}</p>
          <p className="login-brand-subtitle muted">{t('app.subtitle')}</p>
          <DemoBadge />
          <h1 className="login-page-title">{t('login.title')}</h1>
        </header>
        <p className="muted login-brand-lead">{t('login.lead')}</p>
        <label>
          {t('login.email')}
          <span className="input-with-icon">
            <Icon name="mail" size={20} className="input-icon" aria-hidden />
            <input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </span>
        </label>
        <label>
          {t('login.password')}
          <span className="input-with-icon">
            <Icon name="lock" size={20} className="input-icon" aria-hidden />
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </span>
        </label>
        {error ? (
          <p className="alert" role="alert">
            <Icon name="error" size={18} aria-hidden /> {error}
          </p>
        ) : null}
        <button className="primary login-submit" type="submit" disabled={pending}>
          <Icon name="login" size={20} aria-hidden />
          {t('login.submit')}
        </button>
        {isDemoMode() ? (
          <div className="demo-credentials" data-testid="demo-credentials">
            <p className="demo-credentials-title">{t('demo.credentialsTitle')}</p>
            <ul>
              <li>
                {t('demo.credentialsAdmin', {
                  email: DEMO_USERS.admin.email,
                  password: DEMO_PASSWORD,
                })}
              </li>
              <li>
                {t('demo.credentialsOperator', {
                  email: DEMO_USERS.operator.email,
                  password: DEMO_PASSWORD,
                })}
              </li>
            </ul>
          </div>
        ) : null}
        <p className="hint">
          {oidcEnabled ? (
            <a className="oidc-link btn-tonal" href={withAppBase('/api/auth/oidc/start')}>
              <Icon name="key" size={20} aria-hidden />
              {t('login.oidc')}
            </a>
          ) : (
            <>
              <button type="button" disabled>
                <Icon name="key" size={20} aria-hidden />
                {t('login.oidc')}
              </button>
              <span> {t('login.oidcOff')}</span>
            </>
          )}
        </p>
      </form>
    </div>
  );
}
