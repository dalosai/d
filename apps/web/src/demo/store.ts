import {
  CERTIFICATE_IMPORT_CA_FORBIDDEN_CODE,
  CERTIFICATE_IMPORT_PAYLOAD_TOO_LARGE_CODE,
  CERT_STORES,
  canImportCertificateToStore,
  certificateImportPayloadTooLarge,
  clampPageLimit,
  emptyCertStoreCounts,
  emptyRoleCounts,
  hasPermission,
  maskSecret,
  SERVER_SETTINGS,
  validateSettingValue,
  type AuthUser,
  type CertStore,
  type ConsoleUser,
  type CursorPage,
  type DashboardStats,
  type Permission,
  type Role,
  type StoredCertificate,
} from '@cryptoarm/contracts';
import type { AuditListItem } from '../api/audit-types';
import type {
  SettingHistoryItem,
  SettingSnapshotItem,
  SettingsSnapshot,
} from '../api/settings-types';
import { DEMO_PASSWORD, DEMO_USERS, demoAccessToken, parseDemoAccessToken } from './constants';
import { readDemoSessionUserId, writeDemoSessionUserId } from './demoSession';
import { bytesFromBase64, sha1Hex, sha256Hex, sha256HexFromString } from './crypto';

type SettingValueRow = { value: string };

function newId(): string {
  return crypto.randomUUID();
}

function seedCertificates(): StoredCertificate[] {
  const samples: Omit<StoredCertificate, 'thumbprintSha1' | 'thumbprintSha256'>[] = [
    {
      store: 'ROOT',
      subject: 'CN=Demo Root CA, O=CryptoARM Demo, C=RU',
      issuer: 'CN=Demo Root CA, O=CryptoARM Demo, C=RU',
      serial: '1A2B3C4D5E6F708090',
      signatureAlgorithmOid: '1.2.643.7.1.1.1.1',
      notBefore: '2024-06-01T00:00:00.000Z',
      notAfter: '2029-05-31T23:59:59.000Z',
      keyUsage: ['keyCertSign', 'cRLSign'],
      hasPrivateKey: false,
      status: 'valid',
      revokedAt: null,
    },
    {
      store: 'MY',
      subject: 'CN=Иванов Иван Иванович, SNILS=123-456-789 01',
      issuer: 'CN=Demo Issuing CA, O=CryptoARM Demo, C=RU',
      serial: '00AABBCCDDEEFF001122',
      signatureAlgorithmOid: '1.2.643.7.1.1.1.1',
      notBefore: '2025-03-15T00:00:00.000Z',
      notAfter: '2026-03-14T23:59:59.000Z',
      keyUsage: ['digitalSignature', 'nonRepudiation'],
      hasPrivateKey: true,
      status: 'expiring',
      revokedAt: null,
    },
    {
      store: 'MY',
      subject: 'CN=Petrov Petr, E=petrov@example.com',
      issuer: 'CN=Demo Issuing CA, O=CryptoARM Demo, C=RU',
      serial: '77889900AABBCCDD',
      signatureAlgorithmOid: '1.2.643.7.1.1.1.1',
      notBefore: '2023-01-01T00:00:00.000Z',
      notAfter: '2024-12-31T23:59:59.000Z',
      keyUsage: ['digitalSignature'],
      hasPrivateKey: true,
      status: 'expired',
      revokedAt: null,
    },
  ];
  const thumbprints = [
    { sha1: 'a1b2c3d4e5f6789012345678abcdef1234567890ab', sha256: 'aa'.repeat(32) },
    { sha1: 'b2c3d4e5f6789012345678abcdef1234567890abcd', sha256: 'bb'.repeat(32) },
    { sha1: 'c3d4e5f6789012345678abcdef1234567890abcdef', sha256: 'cc'.repeat(32) },
  ];
  return samples.map((row, index) => {
    const prints = thumbprints[index]!;
    return { ...row, thumbprintSha1: prints.sha1, thumbprintSha256: prints.sha256 };
  });
}

function seedSettingsValues(): Map<string, SettingValueRow> {
  const map = new Map<string, SettingValueRow>();
  for (const definition of SERVER_SETTINGS) {
    const raw = definition.defaultValue ?? '';
    if (raw) {
      map.set(definition.key, { value: raw });
    }
  }
  map.set('STAMP_COLOR', { value: '#1D4ED8' });
  map.set('MANAGEMENT_TOKEN', { value: 'demo-management-token' });
  return map;
}

function seedAuditEvents(): AuditListItem[] {
  const now = Date.now();
  return [
    {
      id: newId(),
      occurredAt: new Date(now - 1200_000).toISOString(),
      actorUserId: null,
      actorEmail: null,
      action: 'server.sign',
      objectType: 'server.event',
      objectId: 'demo-server-sign-1',
      ip: '203.0.113.44',
      userAgent: 'CryptoARM-Client/2.1 (Windows NT 10.0; x64)',
      metadata: {
        source: 'server',
        kind: 'sign',
        message: 'Документ подписан (PADES)',
        serverOccurredAt: new Date(now - 1200_000).toISOString(),
        method: 'POST',
        path: '/api/v1/sign',
        statusCode: 200,
        durationMs: 186,
        requestId: 'req-demo-sign-01',
        format: 'pades',
        request: {
          format: 'pades',
          flags: ['detach'],
          fileSizeBytes: 12840,
          filename: 'contract.pdf',
        },
        response: {
          valid: true,
          thumbprintSha1: 'a1b2c3d4e5',
          signersCount: 1,
          algorithm: 'GOST R 34.10-2012 256',
        },
      },
    },
    {
      id: newId(),
      occurredAt: new Date(now - 2400_000).toISOString(),
      actorUserId: null,
      actorEmail: null,
      action: 'server.verify',
      objectType: 'server.event',
      objectId: 'demo-server-verify-1',
      ip: '198.51.100.22',
      userAgent: 'CryptoARM-Client/2.1 (Linux; x86_64)',
      metadata: {
        source: 'server',
        kind: 'verify',
        message: 'Подпись действительна',
        serverOccurredAt: new Date(now - 2400_000).toISOString(),
        method: 'POST',
        path: '/api/v1/verify',
        statusCode: 200,
        durationMs: 94,
        requestId: 'req-demo-verify-01',
        format: 'cms',
        request: { format: 'cms', fileSizeBytes: 4096 },
        response: { valid: true, signersCount: 2 },
      },
    },
    {
      id: newId(),
      occurredAt: new Date(now - 3000_000).toISOString(),
      actorUserId: null,
      actorEmail: null,
      action: 'server.error',
      objectType: 'server.event',
      objectId: 'demo-server-error-1',
      ip: '192.0.2.17',
      userAgent: 'CryptoARM-Client/1.9 (macOS)',
      metadata: {
        source: 'server',
        kind: 'error',
        message: 'Ошибка подписи: сертификат не найден',
        serverOccurredAt: new Date(now - 3000_000).toISOString(),
        method: 'POST',
        path: '/api/v1/sign',
        statusCode: 422,
        durationMs: 41,
        requestId: 'req-demo-error-01',
        format: 'pades',
        request: { format: 'pades', thumbprintSha1: 'deadbeef' },
        error: {
          code: 'CERT_NOT_FOUND',
          message: 'Certificate not in MY store',
          cspCode: '0x80092004',
        },
      },
    },
    {
      id: newId(),
      occurredAt: new Date(now - 3600_000).toISOString(),
      actorUserId: DEMO_USERS.admin.id,
      actorEmail: DEMO_USERS.admin.email,
      action: 'auth.login',
      objectType: 'user',
      objectId: DEMO_USERS.admin.id,
      ip: null,
      userAgent: null,
      metadata: { method: 'local' },
    },
    {
      id: newId(),
      occurredAt: new Date(now - 7200_000).toISOString(),
      actorUserId: DEMO_USERS.operator.id,
      actorEmail: DEMO_USERS.operator.email,
      action: 'certificates.import',
      objectType: 'certificate',
      objectId: 'MY:aabb',
      ip: null,
      userAgent: null,
      metadata: { store: 'MY' },
    },
    {
      id: newId(),
      occurredAt: new Date(now - 86_400_000).toISOString(),
      actorUserId: DEMO_USERS.admin.id,
      actorEmail: DEMO_USERS.admin.email,
      action: 'settings.update',
      objectType: 'setting',
      objectId: 'STAMP_COLOR',
      ip: null,
      userAgent: null,
      metadata: { secret: false },
    },
  ];
}

function snapshotItem(key: string, stored: SettingValueRow | undefined): SettingSnapshotItem {
  const definition = SERVER_SETTINGS.find((item) => item.key === key);
  const secret = definition?.secret ?? false;
  const value = stored?.value ?? definition?.defaultValue ?? '';
  return {
    key,
    secret,
    value: secret ? maskSecret(value) : value,
  };
}

async function hashSetting(value: string): Promise<string> {
  return sha256HexFromString(value);
}

function paginateByCursor<T>(
  items: T[],
  cursor: string | null,
  limit: number,
  cursorOf: (item: T) => string,
): CursorPage<T> {
  const start = cursor ? items.findIndex((item) => cursorOf(item) === cursor) + 1 : 0;
  const slice = items.slice(Math.max(0, start), Math.max(0, start) + limit);
  const last = slice[slice.length - 1];
  const nextCursor = start + limit < items.length && last ? cursorOf(last) : null;
  return { items: slice, nextCursor };
}

export class DemoStore {
  private revision = 3n;
  private settingsValues = seedSettingsValues();
  private settingChanges: SettingHistoryItem[] = [];
  private certificates = seedCertificates();
  private auditEvents = seedAuditEvents();
  private users: ConsoleUser[] = [
    { ...DEMO_USERS.admin, disabled: false },
    { ...DEMO_USERS.operator, disabled: false },
  ];
  private userPasswords = new Map(
    Object.values(DEMO_USERS).map((user) => [user.email.toLowerCase(), DEMO_PASSWORD]),
  );
  providers() {
    return { local: true as const, oidc: false };
  }

  login(email: string, password: string) {
    const normalized = email.toLowerCase();
    const expected = this.userPasswords.get(normalized) ?? DEMO_PASSWORD;
    if (password !== expected) {
      return { ok: false as const, status: 401 };
    }
    const row = this.users.find((item) => item.email === normalized);
    if (!row || row.disabled) {
      return { ok: false as const, status: 401 };
    }
    writeDemoSessionUserId(row.id);
    return {
      ok: true as const,
      body: {
        accessToken: demoAccessToken(row.id),
        tokenType: 'Bearer' as const,
        expiresIn: 3600,
      },
    };
  }

  refresh() {
    const userId = readDemoSessionUserId();
    if (!userId) {
      return { ok: false as const, status: 401 };
    }
    const user = this.users.find((row) => row.id === userId);
    if (!user || user.disabled) {
      return { ok: false as const, status: 401 };
    }
    return {
      ok: true as const,
      body: {
        accessToken: demoAccessToken(userId),
        tokenType: 'Bearer' as const,
        expiresIn: 3600,
      },
    };
  }

  logout() {
    writeDemoSessionUserId(null);
  }

  resolveAuthUser(authorization: string | null): AuthUser | null {
    const token = readBearer(authorization);
    const userId = parseDemoAccessToken(token);
    if (!userId) {
      return null;
    }
    const user = Object.values(DEMO_USERS).find((row) => row.id === userId);
    return user ?? null;
  }

  requirePermission(authorization: string | null, permission: Permission): AuthUser {
    const user = this.resolveAuthUser(authorization);
    if (!user) {
      throw { status: 401, message: 'Unauthorized' };
    }
    if (!hasPermission(user.role, permission)) {
      throw { status: 403, message: 'Forbidden' };
    }
    return user;
  }

  me(authorization: string | null): AuthUser {
    const user = this.resolveAuthUser(authorization);
    if (!user) {
      throw { status: 401, message: 'Unauthorized' };
    }
    return user;
  }

  settingsSnapshot(): SettingsSnapshot {
    const items = SERVER_SETTINGS.map((definition) =>
      snapshotItem(definition.key, this.settingsValues.get(definition.key)),
    );
    return { revision: Number(this.revision), items };
  }

  revealSetting(authorization: string | null, key: string) {
    this.requirePermission(authorization, 'settings.secrets.reveal');
    const definition = SERVER_SETTINGS.find((item) => item.key === key);
    if (!definition) {
      throw { status: 404, message: 'Setting not found' };
    }
    const stored = this.settingsValues.get(key);
    const value = stored?.value ?? definition.defaultValue ?? '';
    return { key, value };
  }

  listSettingHistory(
    authorization: string | null,
    key: string,
    limitRaw: string | null,
    cursor: string | null,
  ) {
    this.requirePermission(authorization, 'settings.read');
    const definition = SERVER_SETTINGS.find((item) => item.key === key);
    if (!definition) {
      throw { status: 404, message: 'Setting not found' };
    }
    const filtered = this.settingChanges.filter((row) => row.key === key);
    const limit = clampPageLimit(limitRaw);
    return paginateByCursor(filtered, cursor, limit, (item) => item.id);
  }

  async patchSetting(authorization: string | null, key: string, value: string) {
    const actor = this.requirePermission(authorization, 'settings.write');
    const definition = SERVER_SETTINGS.find((item) => item.key === key);
    if (!definition) {
      throw { status: 400, message: 'Unknown setting key' };
    }
    if (definition.secret && value.trim() === '') {
      return this.settingsSnapshot();
    }
    const check = validateSettingValue(definition, value);
    if (!check.ok) {
      throw { status: 400, message: check.code };
    }
    const stored = value.trim();
    this.settingsValues.set(key, { value: stored });
    this.revision += 1n;
    this.settingChanges.unshift({
      id: newId(),
      changedAt: new Date().toISOString(),
      actorUserId: actor.id,
      actorEmail: actor.email,
      key,
      secret: definition.secret,
      value: definition.secret ? null : stored,
      valueHash: definition.secret ? await hashSetting(stored) : null,
    });
    this.auditEvents.unshift({
      id: newId(),
      occurredAt: new Date().toISOString(),
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'settings.update',
      objectType: 'setting',
      objectId: key,
      ip: null,
      userAgent: null,
      metadata: { secret: definition.secret },
    });
    return this.settingsSnapshot();
  }

  listCertificates(
    authorization: string | null,
    limitRaw: string | null,
    cursor: string | null,
    q: string | null,
    store: string | null,
  ): CursorPage<StoredCertificate> {
    this.requirePermission(authorization, 'certificates.read');
    let items = [...this.certificates];
    if (store && CERT_STORES.includes(store as CertStore)) {
      items = items.filter((item) => item.store === store);
    }
    if (q) {
      const needle = q.toLowerCase();
      items = items.filter(
        (item) =>
          item.subject.toLowerCase().includes(needle) ||
          item.serial.toLowerCase().includes(needle) ||
          item.thumbprintSha1.includes(needle),
      );
    }
    items.sort((a, b) => a.thumbprintSha1.localeCompare(b.thumbprintSha1));
    const limit = clampPageLimit(limitRaw);
    return paginateByCursor(items, cursor, limit, (item) => item.thumbprintSha1);
  }

  getCertificate(
    authorization: string | null,
    store: CertStore,
    thumbprint: string,
  ): StoredCertificate {
    this.requirePermission(authorization, 'certificates.read');
    const cert = this.findCert(store, thumbprint);
    if (!cert) {
      throw { status: 404, message: 'Certificate not found' };
    }
    return cert;
  }

  async importCertificate(
    authorization: string | null,
    body: { store: CertStore; derBase64: string; password?: string },
  ): Promise<StoredCertificate> {
    const actor = this.requirePermission(authorization, 'certificates.import');
    if (!CERT_STORES.includes(body.store)) {
      throw { status: 400, message: 'Invalid store' };
    }
    if (!canImportCertificateToStore(actor.role, body.store)) {
      throw {
        status: 403,
        message: 'Certificate import into this store is not allowed',
        code: CERTIFICATE_IMPORT_CA_FORBIDDEN_CODE,
      };
    }
    const der = bytesFromBase64(body.derBase64);
    if (der.length === 0) {
      throw { status: 400, message: 'Invalid certificate payload' };
    }
    if (certificateImportPayloadTooLarge(der.length)) {
      throw {
        status: 400,
        message: 'Certificate import payload is too large',
        code: CERTIFICATE_IMPORT_PAYLOAD_TOO_LARGE_CODE,
      };
    }
    const thumbprintSha1 = await sha1Hex(der);
    const thumbprintSha256 = await sha256Hex(der);
    const hasPrivateKey = body.password !== undefined && body.password.length > 0;
    const cert: StoredCertificate = {
      store: body.store,
      subject: `CN=imported-${body.store}-${thumbprintSha1.slice(0, 8)}`,
      issuer: 'CN=Demo Issuing CA, O=CryptoARM Demo, C=RU',
      serial: thumbprintSha1.slice(0, 16).toUpperCase(),
      thumbprintSha1,
      thumbprintSha256,
      signatureAlgorithmOid: '1.2.643.7.1.1.1.1',
      notBefore: new Date().toISOString(),
      notAfter: new Date(Date.now() + 365 * 24 * 3600_000).toISOString(),
      keyUsage: hasPrivateKey ? ['digitalSignature'] : [],
      hasPrivateKey,
      status: 'valid',
      revokedAt: null,
    };
    const existing = this.certificates.findIndex(
      (item) => item.store === cert.store && item.thumbprintSha1 === cert.thumbprintSha1,
    );
    if (existing >= 0) {
      this.certificates[existing] = cert;
    } else {
      this.certificates.push(cert);
    }
    this.auditEvents.unshift({
      id: newId(),
      occurredAt: new Date().toISOString(),
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'certificates.import',
      objectType: 'certificate',
      objectId: `${cert.store}:${cert.thumbprintSha1}`,
      ip: null,
      userAgent: null,
      metadata: { store: cert.store },
    });
    return cert;
  }

  exportCertificate(authorization: string | null, store: CertStore, thumbprint: string) {
    this.requirePermission(authorization, 'certificates.export');
    const cert = this.findCert(store, thumbprint);
    if (!cert) {
      throw { status: 404, message: 'Certificate not found' };
    }
    const bytes = new Uint8Array(cert.thumbprintSha1.length / 2);
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Number.parseInt(cert.thumbprintSha1.slice(index * 2, index * 2 + 2), 16);
    }
    let binary = '';
    for (const byte of bytes) {
      binary += String.fromCharCode(byte);
    }
    return { derBase64: btoa(binary) };
  }

  deleteCertificate(authorization: string | null, store: CertStore, thumbprint: string) {
    const actor = this.requirePermission(authorization, 'certificates.delete');
    const before = this.certificates.length;
    this.certificates = this.certificates.filter(
      (item) => !(item.store === store && item.thumbprintSha1 === thumbprint.toLowerCase()),
    );
    if (this.certificates.length === before) {
      throw { status: 404, message: 'Certificate not found' };
    }
    this.auditEvents.unshift({
      id: newId(),
      occurredAt: new Date().toISOString(),
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'certificates.delete',
      objectType: 'certificate',
      objectId: `${store}:${thumbprint}`,
      ip: null,
      userAgent: null,
      metadata: { store },
    });
  }

  revokeCertificate(authorization: string | null, store: CertStore, thumbprint: string) {
    const actor = this.requirePermission(authorization, 'certificates.revoke');
    const cert = this.findCert(store, thumbprint);
    if (!cert) {
      throw { status: 404, message: 'Certificate not found' };
    }
    cert.status = 'revoked';
    cert.revokedAt = new Date().toISOString();
    this.auditEvents.unshift({
      id: newId(),
      occurredAt: new Date().toISOString(),
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'certificates.revoke',
      objectType: 'certificate',
      objectId: `${store}:${thumbprint}`,
      ip: null,
      userAgent: null,
      metadata: { store },
    });
  }

  listAudit(
    authorization: string | null,
    limitRaw: string | null,
    cursor: string | null,
    filters: Record<string, string | undefined>,
  ): CursorPage<AuditListItem> {
    this.requirePermission(authorization, 'journal.read');
    let items = [...this.auditEvents];
    if (filters.action) {
      items = items.filter((item) => item.action === filters.action);
    }
    if (filters.actor) {
      const needle = filters.actor.toLowerCase();
      items = items.filter((item) => item.actorEmail?.toLowerCase().includes(needle));
    }
    if (filters.objectType) {
      items = items.filter((item) => item.objectType === filters.objectType);
    }
    if (filters.from) {
      const from = Date.parse(filters.from);
      items = items.filter((item) => Date.parse(item.occurredAt) >= from);
    }
    if (filters.to) {
      const to = Date.parse(filters.to);
      items = items.filter((item) => Date.parse(item.occurredAt) <= to);
    }
    items.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    const limit = clampPageLimit(limitRaw);
    return paginateByCursor(items, cursor, limit, (item) => item.id);
  }

  exportAuditCsv(authorization: string | null): string {
    this.requirePermission(authorization, 'journal.export');
    const header = 'occurredAt,action,actorEmail,objectType,objectId\n';
    const rows = this.auditEvents
      .map(
        (item) =>
          `${item.occurredAt},${item.action},${item.actorEmail ?? ''},${item.objectType ?? ''},${item.objectId ?? ''}`,
      )
      .join('\n');
    return header + rows;
  }

  changePassword(authorization: string | null, currentPassword: string, newPassword: string) {
    const user = this.resolveAuthUser(authorization);
    if (!user) {
      throw { status: 401, message: 'Unauthorized' };
    }
    const expected = this.userPasswords.get(user.email.toLowerCase()) ?? DEMO_PASSWORD;
    if (currentPassword !== expected) {
      throw { status: 401, message: 'Invalid password' };
    }
    this.userPasswords.set(user.email.toLowerCase(), newPassword);
    writeDemoSessionUserId(null);
    return { changed: true as const };
  }

  createUser(
    authorization: string | null,
    body: { email: string; password: string; role: Role },
  ): ConsoleUser {
    this.requirePermission(authorization, 'users.manage');
    const email = body.email.toLowerCase();
    if (this.users.some((row) => row.email === email)) {
      throw { status: 409, message: 'User already exists' };
    }
    const created: ConsoleUser = {
      id: newId(),
      email,
      role: body.role,
      disabled: false,
    };
    this.users.push(created);
    this.userPasswords.set(email, body.password);
    return created;
  }

  stats(authorization: string | null): DashboardStats {
    const user = this.requirePermission(authorization, 'certificates.read');
    const generatedAt = new Date().toISOString();
    const payload: DashboardStats = { generatedAt };

    if (hasPermission(user.role, 'certificates.read')) {
      const now = Date.now();
      const warningEnd = now + 30 * 86_400_000;
      const byStore = emptyCertStoreCounts();
      let total = 0;
      let expiringWithin30Days = 0;
      let expired = 0;
      let revoked = 0;
      for (const cert of this.certificates) {
        if (cert.revokedAt) {
          revoked += 1;
          continue;
        }
        total += 1;
        byStore[cert.store] += 1;
        const end = new Date(cert.notAfter).getTime();
        if (!Number.isNaN(end)) {
          if (end <= now) {
            expired += 1;
          } else if (end <= warningEnd) {
            expiringWithin30Days += 1;
          }
        }
      }
      payload.certificates = {
        total,
        byStore,
        expiringWithin30Days,
        expired,
        revoked,
      };
    }

    if (hasPermission(user.role, 'journal.read')) {
      const now = Date.now();
      const dayAgo = now - 86_400_000;
      const weekAgo = now - 7 * 86_400_000;
      payload.journal = {
        last24Hours: this.auditEvents.filter((row) => Date.parse(row.occurredAt) >= dayAgo).length,
        last7Days: this.auditEvents.filter((row) => Date.parse(row.occurredAt) >= weekAgo).length,
      };
      payload.recentEvents = [...this.auditEvents]
        .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
        .slice(0, 10);
    }

    if (hasPermission(user.role, 'settings.read')) {
      payload.settings = { revision: Number(this.revision) };
      payload.server = {
        configured: true,
        linkState: 'reachable',
        appliedRevision: Number(this.revision),
      };
    }

    if (hasPermission(user.role, 'users.manage')) {
      const byRole = emptyRoleCounts();
      let active = 0;
      for (const row of this.users) {
        byRole[row.role] += 1;
        if (!row.disabled) {
          active += 1;
        }
      }
      payload.users = {
        total: this.users.length,
        active,
        byRole,
      };
    }

    return payload;
  }

  listUsers(authorization: string | null, limitRaw: string | null, cursor: string | null) {
    this.requirePermission(authorization, 'users.manage');
    const items = [...this.users].sort((a, b) => a.email.localeCompare(b.email));
    const limit = clampPageLimit(limitRaw);
    return paginateByCursor(items, cursor, limit, (item) => item.id);
  }

  updateUser(authorization: string | null, id: string, patch: { role?: Role; disabled?: boolean }) {
    this.requirePermission(authorization, 'users.manage');
    const index = this.users.findIndex((item) => item.id === id);
    if (index < 0) {
      throw { status: 404, message: 'User not found' };
    }
    const current = this.users[index]!;
    if (current.email === DEMO_USERS.admin.email && patch.disabled === true) {
      throw { status: 400, message: 'Cannot disable the last admin' };
    }
    this.users[index] = {
      ...current,
      ...(patch.role !== undefined ? { role: patch.role } : {}),
      ...(patch.disabled !== undefined ? { disabled: patch.disabled } : {}),
    };
    return this.users[index]!;
  }

  private findCert(store: CertStore, thumbprint: string): StoredCertificate | undefined {
    const normalized = thumbprint.toLowerCase();
    return this.certificates.find(
      (item) => item.store === store && item.thumbprintSha1 === normalized,
    );
  }
}

function readBearer(authorization: string | null): string | null {
  if (!authorization?.startsWith('Bearer ')) {
    return null;
  }
  return authorization.slice('Bearer '.length).trim() || null;
}

export const demoStore = new DemoStore();
