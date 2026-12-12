import { useTranslation } from 'react-i18next';
import { isDemoMode } from '../demo/isDemoMode';

export function DemoBadge() {
  const { t } = useTranslation();
  if (!isDemoMode()) {
    return null;
  }
  return (
    <span className="demo-badge" title={t('demo.badgeHint')}>
      {t('demo.badge')}
    </span>
  );
}
