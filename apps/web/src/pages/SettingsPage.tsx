import { SETTING_GROUPS, SERVER_SETTINGS } from '@cryptoarm/contracts';
import { useTranslation } from 'react-i18next';

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('en') ? 'en' : 'ru';

  return (
    <section>
      <h1>{t('settings.title')}</h1>
      <p className="muted">{t('settings.lead')}</p>
      {SETTING_GROUPS.map((group) => {
        const items = SERVER_SETTINGS.filter((item) => item.group === group);
        return (
          <section className="setting-group" key={group}>
            <h2>{t(`groups.${group}`)}</h2>
            {items.map((item) => (
              <article className="setting" key={item.key}>
                <code>{item.key}</code>
                <div className="badges">
                  <span className="badge">{t(`apply.${item.apply}`)}</span>
                  {item.secret ? <span className="badge">{t('settings.secret')}</span> : null}
                  {!item.inExample ? (
                    <span className="badge">{t('settings.notInExample')}</span>
                  ) : null}
                  {item.origin === 'example-only' ? (
                    <span className="badge">{t('settings.exampleOnly')}</span>
                  ) : null}
                </div>
                <p className="hint">{item.description[lang]}</p>
                <p className="hint">
                  {t('settings.default')}: {item.defaultValue || t('settings.unset')}
                </p>
              </article>
            ))}
          </section>
        );
      })}
    </section>
  );
}
