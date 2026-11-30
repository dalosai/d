import {
  SERVER_SETTINGS,
  SETTING_GROUPS,
  getSetting,
  maskSecret,
  validateSettingValue,
} from '@cryptoarm/contracts';

describe('server settings catalog', () => {
  it('has unique keys and known groups', () => {
    const keys = SERVER_SETTINGS.map((item) => item.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const item of SERVER_SETTINGS) {
      expect(SETTING_GROUPS).toContain(item.group);
      expect(item.secret).toBe(item.type === 'secret');
      if (item.type === 'enum') {
        expect(item.enumValues?.length).toBeGreaterThan(0);
      }
    }
  });

  it('covers the v1.5.1 env example and how each value is applied', () => {
    expect(getSetting('TRUSTED_LICENSE')).toMatchObject({
      secret: true,
      apply: 'entrypoint',
      inExample: true,
    });
    expect(getSetting('PORT')).toMatchObject({ apply: 'restart', defaultValue: '3037' });
    expect(getSetting('STAMP_COLOR')).toMatchObject({ apply: 'hot' });
    expect(getSetting('TSL_URL')?.defaultValue).toContain('e-trust.gosuslugi.ru');
    expect(getSetting('CRYPTOPRO_PFX_INSTALL_MODE')?.origin).toBe('example-only');
    expect(getSetting('CRYPTOPRO_PFX_INSTALL_CHAIN')?.inExample).toBe(false);
    expect(getSetting('API_KEYS')?.secret).toBe(true);
    const exampleKeys = SERVER_SETTINGS.filter((item) => item.inExample).map((item) => item.key);
    expect(exampleKeys).toEqual(
      expect.arrayContaining([
        'CRYPTOPRO_LICENSE',
        'AUTH_MODE',
        'LOG_LEVEL',
        'SIGN_REPORTS',
        'DOCS_CONVERT_SERVICE_TYPE',
        'QUALIFIED_CERT_CHECK',
        'TSL_AUTO_UPDATE_ENABLED',
        'CRYPTOPRO_PFX_CACHE_SIZE',
      ]),
    );
  });

  it('validates typed values and masks secrets', () => {
    const mode = getSetting('AUTH_MODE')!;
    const scale = getSetting('STAMP_SCALE')!;
    const color = getSetting('STAMP_COLOR')!;
    const tsp = getSetting('TSP_SERVICE_ADDRESS')!;
    expect(validateSettingValue(mode, 'apikey')).toEqual({ ok: true });
    expect(validateSettingValue(mode, 'basic')).toEqual({ ok: false, code: 'enum' });
    expect(validateSettingValue(scale, '0.4')).toEqual({ ok: true });
    expect(validateSettingValue(scale, '2')).toEqual({ ok: false, code: 'range' });
    expect(validateSettingValue(color, '#4c40d2')).toEqual({ ok: true });
    expect(validateSettingValue(color, 'blue')).toEqual({ ok: false, code: 'format' });
    expect(validateSettingValue(tsp, 'http://qs.cryptopro.ru/tsp/tsp.srf')).toEqual({ ok: true });
    expect(validateSettingValue(tsp, '')).toEqual({ ok: true });
    expect(maskSecret('super-secret')).toBe('••••••••');
    expect(maskSecret('')).toBe('');
  });
});
