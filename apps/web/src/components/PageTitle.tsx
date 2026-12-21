import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export function PageTitle({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <h1>
      <span className="page-title-icon" aria-hidden="true">
        <Icon name={icon} size={22} />
      </span>
      {children}
    </h1>
  );
}
