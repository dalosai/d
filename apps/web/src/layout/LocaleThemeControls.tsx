import { useTranslation } from 'react-i18next';
import { Icon } from '../components/Icon';
import { useTheme } from '../theme/ThemeProvider';

export function LocaleThemeControls() {
  const { t, i18n } = useTranslation();
  const { theme, toggle } = useTheme();
  const isRu = i18n.language.startsWith('ru');
  const themeLabel = theme === 'dark' ? t('theme.toLight') : t('theme.toDark');

  return (
    <div className="locale-theme-controls">
      <button
        type="button"
        className={`icon-btn${isRu ? ' active' : ''}`}
        onClick={() => void i18n.changeLanguage('ru')}
        aria-label={t('lang.ru')}
        title={t('lang.ru')}
      >
        <Icon name="language" size={22} />
        <span className="lang-chip" aria-hidden="true">
          RU
        </span>
      </button>
      <button
        type="button"
        className={`icon-btn${!isRu ? ' active' : ''}`}
        onClick={() => void i18n.changeLanguage('en')}
        aria-label={t('lang.en')}
        title={t('lang.en')}
      >
        <Icon name="translate" size={22} />
        <span className="lang-chip" aria-hidden="true">
          EN
        </span>
      </button>
      <button
        type="button"
        className="icon-btn"
        onClick={toggle}
        aria-label={themeLabel}
        title={themeLabel}
      >
        <Icon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} size={22} />
      </button>
    </div>
  );
}
