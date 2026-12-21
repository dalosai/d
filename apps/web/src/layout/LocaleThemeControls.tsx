import { useTranslation } from 'react-i18next';
import type { IconName } from '../components/Icon';
import { MenuDropdown, MenuDropdownItem } from '../components/MenuDropdown';
import { SUPPORTED_LOCALES, type SupportedLocaleCode } from '../i18n/supportedLocales';
import { type ThemePreference, useTheme } from '../theme/ThemeProvider';
import { useDropdownPlacement } from './DropdownPlacementContext';

function currentLocaleCode(language: string): SupportedLocaleCode {
  return language.startsWith('en') ? 'en' : 'ru';
}

function themeMenuIcon(preference: ThemePreference, resolved: 'light' | 'dark'): IconName {
  if (preference === 'system') {
    return 'desktop_windows';
  }
  return resolved === 'dark' ? 'dark_mode' : 'light_mode';
}

export function LocaleThemeControls() {
  const { t, i18n } = useTranslation();
  const { preference, resolvedTheme, setPreference } = useTheme();
  const { preferMenuRight } = useDropdownPlacement();
  const activeLocale = currentLocaleCode(i18n.language);

  const themeIcon = themeMenuIcon(preference, resolvedTheme);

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
      <MenuDropdown
        menuLabel={t('theme.menu')}
        icon={themeIcon}
        placement="end"
        preferRight={preferMenuRight}
      >
        <MenuDropdownItem
          label={t('theme.light')}
          selected={preference === 'light'}
          onSelect={() => setPreference('light')}
        />
        <MenuDropdownItem
          label={t('theme.dark')}
          selected={preference === 'dark'}
          onSelect={() => setPreference('dark')}
        />
        <MenuDropdownItem
          label={t('theme.system')}
          selected={preference === 'system'}
          onSelect={() => setPreference('system')}
        />
      </MenuDropdown>
    </div>
  );
}
