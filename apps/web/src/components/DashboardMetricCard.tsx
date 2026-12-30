import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export function DashboardMetricCard({
  icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: IconName;
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: 'default' | 'warning' | 'danger' | 'success';
}) {
  const toneClass =
    tone && tone !== 'default' ? `dashboard-metric--${tone}` : 'dashboard-metric--default';

  return (
    <article className={`dashboard-metric panel-card ${toneClass}`}>
      <div className="dashboard-metric-icon">
        <Icon name={icon} size={22} aria-hidden />
      </div>
      <p className="dashboard-metric-label">{label}</p>
      <p className="dashboard-metric-value">{value}</p>
      {hint ? <p className="dashboard-metric-hint muted">{hint}</p> : null}
    </article>
  );
}
