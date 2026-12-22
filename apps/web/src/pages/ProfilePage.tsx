import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, authApi } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { PageTitle } from '../components/PageTitle';
import { Icon } from '../components/Icon';
import { SUPPORTED_LOCALES } from '../i18n/supportedLocales';

export function ProfilePage() {
  const { t, i18n } = useTranslation();
  const { token, user } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  if (!user) {
    return <p role="status">{t('list.loading')}</p>;
  }

  const activeLocale = i18n.language.startsWith('en') ? 'en' : 'ru';

  const submitPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setSuccess(false);
    if (newPassword !== confirmPassword) {
      setFormError(t('profile.passwordMismatch'));
      return;
    }
    if (newPassword.length < 8) {
      setFormError(t('profile.passwordTooShort'));
      return;
    }
    if (!token) {
      setFormError(t('profile.passwordFailed'));
      return;
    }
    setBusy(true);
    try {
      await authApi.changePassword({ currentPassword, newPassword }, { token });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess(true);
    } catch (caught) {
      if (caught instanceof ApiError) {
        setFormError(
          caught.status === 401 ? t('profile.passwordWrong') : t('profile.passwordFailed'),
        );
      } else {
        setFormError(t('profile.passwordFailed'));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="profile-page">
      <div className="profile-page-inner">
        <header className="page-header profile-page-header">
          <div>
            <PageTitle icon="account_circle">{t('profile.title')}</PageTitle>
            <p className="muted">{user.email}</p>
          </div>
        </header>

        <div className="profile-layout">
          <article className="panel-card profile-section">
            <h2 className="profile-section-title">
              <Icon name="language" size={22} aria-hidden />
              {t('profile.languageTitle')}
            </h2>
            <p className="hint">{t('profile.languageLead')}</p>
            <label className="profile-language-field">
              {t('lang.menu')}
              <select
                className="profile-language-select"
                value={activeLocale}
                onChange={(event) => void i18n.changeLanguage(event.target.value)}
              >
                {SUPPORTED_LOCALES.map((locale) => (
                  <option key={locale.code} value={locale.code}>
                    {t(locale.labelKey)}
                  </option>
                ))}
              </select>
            </label>
          </article>

          <article className="panel-card profile-section profile-section--password">
            <h2 className="profile-section-title">
              <Icon name="lock" size={22} aria-hidden />
              {t('profile.passwordTitle')}
            </h2>
            <p className="hint">{t('profile.passwordLead')}</p>
            <form
              className="profile-password-form"
              onSubmit={(event) => void submitPassword(event)}
            >
              <label>
                {t('profile.currentPassword')}
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  disabled={busy}
                  autoComplete="current-password"
                  required
                />
              </label>
              <label>
                {t('profile.newPassword')}
                <input
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  disabled={busy}
                  autoComplete="new-password"
                  required
                  minLength={8}
                />
              </label>
              <label>
                {t('profile.confirmPassword')}
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  disabled={busy}
                  autoComplete="new-password"
                  required
                  minLength={8}
                />
              </label>
              {formError ? (
                <p className="alert" role="alert">
                  {formError}
                </p>
              ) : null}
              {success ? (
                <p className="status-banner status-banner--info" role="status">
                  <Icon name="check_circle" size={20} aria-hidden />
                  {t('profile.passwordSuccess')}
                </p>
              ) : null}
              <footer className="card-footer card-footer--flush">
                <button type="submit" className="primary" disabled={busy}>
                  <Icon name="save" size={18} aria-hidden />
                  {busy ? t('profile.passwordSaving') : t('profile.passwordSubmit')}
                </button>
              </footer>
            </form>
          </article>
        </div>
      </div>
    </section>
  );
}
