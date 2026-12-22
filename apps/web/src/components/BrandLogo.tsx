import logoUrl from '../assets/cryptoarm-server-logo.svg';

type BrandLogoProps = {
  size?: number;
  className?: string;
};

export function BrandLogo({ size = 28, className }: BrandLogoProps) {
  return (
    <img
      src={logoUrl}
      alt=""
      width={size}
      height={size}
      className={className}
      aria-hidden
      decoding="async"
    />
  );
}
