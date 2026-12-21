import { useTranslation } from 'react-i18next';
import type { IconName } from '../components/Icon';
import { MenuDropdown, MenuDropdownItem } from '../components/MenuDropdown';
import { type ThemePreference, useTheme } from '../theme/ThemeProvider';
import { useDropdownPlacement } from './DropdownPlacementContext';

function themeMenuIcon(preference: ThemePreference, resolved: 'light' | 'dark'): IconName {
  if (preference === 'system') {
    return 'desktop_windows';
  }
  return resolved === 'dark' ? 'dark_mode' : 'light_mode';
}

export function ThemeControls() {
  const { t } = useTranslation();
  const { preference, resolvedTheme, setPreference } = useTheme();
  const { preferMenuRight } = useDropdownPlacement();
  const themeIcon = themeMenuIcon(preference, resolvedTheme);

  return (
    <div className="theme-controls">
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
