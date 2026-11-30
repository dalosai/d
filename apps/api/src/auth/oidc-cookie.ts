import type { CookieOptions } from 'express';

export const OIDC_TXN_COOKIE = 'oidc_txn';
export const OIDC_TXN_MAX_AGE_SECONDS = 600;

function baseOptions(nodeEnv: string): CookieOptions {
  return {
    httpOnly: true,
    secure: nodeEnv === 'production',
    sameSite: 'lax',
    path: '/api/auth/oidc',
  };
}

export function oidcTxnCookieOptions(nodeEnv: string): CookieOptions {
  return { ...baseOptions(nodeEnv), maxAge: OIDC_TXN_MAX_AGE_SECONDS * 1000 };
}

export function oidcTxnClearOptions(nodeEnv: string): CookieOptions {
  return baseOptions(nodeEnv);
}
