import { useTranslation } from 'react-i18next';
import { MenuDropdown, MenuDropdownItem } from '../components/MenuDropdown';
import { SUPPORTED_LOCALES, type SupportedLocaleCode } from '../i18n/supportedLocales';
import { useDropdownPlacement } from './DropdownPlacementContext';
import { ThemeControls } from './ThemeControls';

function currentLocaleCode(language: string): SupportedLocaleCode {
  return language.startsWith('en') ? 'en' : 'ru';
}

export function LocaleThemeControls() {
  const { t, i18n } = useTranslation();
  const { preferMenuRight } = useDropdownPlacement();
  const activeLocale = currentLocaleCode(i18n.language);

  return (
    <div className="locale-theme-controls">
      <MenuDropdown menuLabel={t('lang.menu')} icon="translate" preferRight={preferMenuRight}>
        {SUPPORTED_LOCALES.map((locale) => (
          <MenuDropdownItem
            key={locale.code}
            label={t(locale.labelKey)}
            selected={activeLocale === locale.code}
            onSelect={() => void i18n.changeLanguage(locale.code)}
          />
        ))}
      </MenuDropdown>
      <ThemeControls />
    </div>
  );
}
