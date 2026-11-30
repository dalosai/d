import {
  REFRESH_COOKIE_NAME,
  readCookie,
  refreshCookieClearOptions,
  refreshCookieOptions,
} from './refresh-cookie';

describe('refresh cookie', () => {
  it('reads the named cookie and ignores the rest', () => {
    expect(readCookie(`a=1; ${REFRESH_COOKIE_NAME}=abc%2B; b=2`, REFRESH_COOKIE_NAME)).toBe('abc+');
    expect(readCookie(undefined, REFRESH_COOKIE_NAME)).toBeUndefined();
    expect(readCookie('refresh_token', REFRESH_COOKIE_NAME)).toBeUndefined();
  });

  it('stays httpOnly and is secure only in production', () => {
    const dev = refreshCookieOptions('test', 10);
    expect(dev).toMatchObject({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/api/auth',
      maxAge: 10_000,
    });
    expect(refreshCookieOptions('production', 10).secure).toBe(true);
    expect(refreshCookieClearOptions('production')).toMatchObject({
      httpOnly: true,
      secure: true,
      path: '/api/auth',
    });
    expect(refreshCookieClearOptions('production').maxAge).toBeUndefined();
  });
});
