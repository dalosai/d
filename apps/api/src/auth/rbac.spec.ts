import {
  canImportCertificateToStore,
  hasPermission,
  resolveOidcRole,
  type OidcRoleMapping,
} from '@cryptoarm/contracts';

const mapping: OidcRoleMapping = {
  claim: 'permissions',
  adminValues: ['system-admin', 'admin'],
  operatorValues: ['operator', 'member'],
  defaultRole: null,
};

describe('RBAC', () => {
  it('gives admin every permission and keeps operator limited', () => {
    expect(hasPermission('ADMIN', 'settings.write')).toBe(true);
    expect(hasPermission('ADMIN', 'settings.secrets.reveal')).toBe(true);
    expect(hasPermission('ADMIN', 'certificates.delete')).toBe(true);
    expect(hasPermission('ADMIN', 'users.manage')).toBe(true);
    expect(hasPermission('ADMIN', 'journal.export')).toBe(true);

    expect(hasPermission('OPERATOR', 'settings.read')).toBe(true);
    expect(hasPermission('OPERATOR', 'certificates.export')).toBe(true);
    expect(hasPermission('OPERATOR', 'certificates.import')).toBe(true);
    expect(hasPermission('OPERATOR', 'certificates.import.ca')).toBe(false);
    expect(hasPermission('ADMIN', 'certificates.import.ca')).toBe(true);
    expect(hasPermission('OPERATOR', 'journal.read')).toBe(true);
    expect(hasPermission('OPERATOR', 'settings.write')).toBe(false);
    expect(hasPermission('OPERATOR', 'settings.secrets.reveal')).toBe(false);
    expect(hasPermission('OPERATOR', 'certificates.delete')).toBe(false);
    expect(hasPermission('OPERATOR', 'certificates.revoke')).toBe(false);
    expect(hasPermission('ADMIN', 'certificates.revoke')).toBe(true);
    expect(hasPermission('OPERATOR', 'users.manage')).toBe(false);
    expect(hasPermission('OPERATOR', 'journal.export')).toBe(false);
  });

  it('limits operator certificate import stores to ROOT and MY', () => {
    expect(canImportCertificateToStore('OPERATOR', 'ROOT')).toBe(true);
    expect(canImportCertificateToStore('OPERATOR', 'MY')).toBe(true);
    expect(canImportCertificateToStore('OPERATOR', 'CA')).toBe(false);
    expect(canImportCertificateToStore('ADMIN', 'CA')).toBe(true);
  });

  it('maps КриптоАРМ ID claim values and fails closed', () => {
    expect(resolveOidcRole(['member', 'system-admin'], mapping)).toBe('ADMIN');
    expect(resolveOidcRole('operator', mapping)).toBe('OPERATOR');
    expect(resolveOidcRole('Member', mapping)).toBe('OPERATOR');
    expect(resolveOidcRole('guest', mapping)).toBeNull();
    expect(resolveOidcRole(undefined, { ...mapping, defaultRole: 'OPERATOR' })).toBe('OPERATOR');
  });
});
