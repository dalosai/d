import type { SVGAttributes } from 'react';
import { ICON_PATHS, type IconName } from './iconPaths';

export type { IconName };

export interface IconProps extends SVGAttributes<SVGSVGElement> {
  name: IconName;
  size?: number | string;
}

export function Icon({ name, size = 24, className = '', ...props }: IconProps) {
  const path = ICON_PATHS[name];
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 -960 960 960"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden={props['aria-hidden'] ?? true}
      className={className ? `icon ${className}` : 'icon'}
      {...props}
    >
      <path d={path} />
    </svg>
  );
}
