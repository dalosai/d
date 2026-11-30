import { useTranslation } from 'react-i18next';
import { useTheme } from '../theme/ThemeProvider';

export function LocaleThemeControls() {
  const { t, i18n } = useTranslation();
  const { theme, toggle } = useTheme();

  return (
    <div className="toolbar">
      <button
        type="button"
        className={i18n.language.startsWith('ru') ? 'active' : ''}
        onClick={() => void i18n.changeLanguage('ru')}
      >
        {t('lang.ru')}
      </button>
      <button
        type="button"
        className={i18n.language.startsWith('en') ? 'active' : ''}
        onClick={() => void i18n.changeLanguage('en')}
      >
        {t('lang.en')}
      </button>
      <button
        type="button"
        onClick={toggle}
        aria-label={theme === 'dark' ? t('theme.toLight') : t('theme.toDark')}
      >
        {theme === 'dark' ? t('theme.toLight') : t('theme.toDark')}
      </button>
    </div>
  );
}
