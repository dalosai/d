import { Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import type { AuditEventInput, AuditRecorder } from '../audit/audit-recorder';
import { AppConfigService } from '../config/app-config.service';
import type { RefreshToken } from '../database/models/refresh-token.model';
import type { User } from '../database/models/user.model';
import { AuthService } from './auth.service';
import { hashRefreshToken } from './refresh-token';

interface UserRow {
  id: string;
  email: string;
  passwordHash: string | null;
  role: 'ADMIN' | 'OPERATOR';
  externalSubject: string | null;
  save: () => Promise<UserRow>;
}

interface RefreshRow {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
  save: () => Promise<RefreshRow>;
}

describe('AuthService', () => {
  const usersByEmail = new Map<string, UserRow>();
  const usersById = new Map<string, UserRow>();
  const usersBySubject = new Map<string, UserRow>();
  const tokens = new Map<string, RefreshRow>();
  const events: AuditEventInput[] = [];
  let userSeq = 0;
  let tokenSeq = 0;

  const users = {
    findOne: jest.fn(async ({ where }: { where: { email?: string; externalSubject?: string } }) => {
      if (where.externalSubject) {
        return usersBySubject.get(where.externalSubject) ?? null;
      }
      return where.email ? (usersByEmail.get(where.email) ?? null) : null;
    }),
    findByPk: jest.fn(async (id: string) => usersById.get(id) ?? null),
    create: jest.fn(
      async (data: {
        email: string;
        passwordHash: string | null;
        role: UserRow['role'];
        externalSubject?: string | null;
      }) => {
        const user: UserRow = {
          id: `user-${++userSeq}`,
          email: data.email,
          passwordHash: data.passwordHash,
          role: data.role,
          externalSubject: data.externalSubject ?? null,
          save: async () => user,
        };
        usersByEmail.set(user.email, user);
        usersById.set(user.id, user);
        if (user.externalSubject) {
          usersBySubject.set(user.externalSubject, user);
        }
        return user;
      },
    ),
  };

  const refreshTokens = {
    findOne: jest.fn(async ({ where }: { where: { tokenHash?: string; revokedAt?: null } }) => {
      if (!where.tokenHash) {
        return null;
      }
      const row = tokens.get(where.tokenHash) ?? null;
      if (!row) {
        return null;
      }
      if (where.revokedAt === null && row.revokedAt) {
        return null;
      }
      return row;
    }),
    findByPk: jest.fn(async (id: string) => {
      for (const row of tokens.values()) {
        if (row.id === id) {
          return row;
        }
      }
      return null;
    }),
    create: jest.fn(async (data: { userId: string; tokenHash: string; expiresAt: Date }) => {
      const row: RefreshRow = {
        id: `refresh-${++tokenSeq}`,
        userId: data.userId,
        tokenHash: data.tokenHash,
        expiresAt: data.expiresAt,
        revokedAt: null,
        replacedById: null,
        save: async () => row,
      };
      tokens.set(row.tokenHash, row);
      return row;
    }),
    update: jest.fn(
      async (
        values: { revokedAt?: Date },
        options: { where: { userId?: string; tokenHash?: string; revokedAt?: null } },
      ) => {
        for (const row of tokens.values()) {
          if (options.where.userId && row.userId !== options.where.userId) {
            continue;
          }
          if (options.where.tokenHash && row.tokenHash !== options.where.tokenHash) {
            continue;
          }
          if (options.where.revokedAt === null && row.revokedAt) {
            continue;
          }
          Object.assign(row, values);
        }
        return [1];
      },
    ),
  };

  const sequelize = {
    transaction: jest.fn(
      async <T>(work: (transaction: { LOCK: { UPDATE: string } }) => Promise<T>) => {
        const snapshot = new Map(
          Array.from(tokens.entries()).map(([key, row]) => [key, { ...row }]),
        );
        try {
          return await work({ LOCK: { UPDATE: 'UPDATE' } });
        } catch (error) {
          tokens.clear();
          for (const [key, row] of snapshot) {
            tokens.set(key, { ...row, save: async () => row });
          }
          throw error;
        }
      },
    ),
  };

  const jwt = {
    signAsync: jest.fn(async () => 'signed-token'),
  } as unknown as JwtService;

  const config = {
    env: {
      ADMIN_EMAIL: 'admin@example.com',
      ADMIN_PASSWORD: 'ChangeMe123!',
      JWT_ACCESS_TTL_SECONDS: 900,
      JWT_REFRESH_TTL_SECONDS: 120,
      OIDC_AUTO_CREATE: true,
    },
  } as AppConfigService;

  const audit: AuditRecorder = {
    record: jest.fn(async (event: AuditEventInput) => {
      events.push(event);
    }),
  };

  const service = new AuthService(
    users as unknown as typeof User,
    refreshTokens as unknown as typeof RefreshToken,
    sequelize as unknown as ConstructorParameters<typeof AuthService>[2],
    jwt,
    config,
    audit,
  );

  beforeEach(async () => {
    usersByEmail.clear();
    usersById.clear();
    usersBySubject.clear();
    tokens.clear();
    events.length = 0;
    config.env.ADMIN_PASSWORD = 'ChangeMe123!';
    config.env.OIDC_AUTO_CREATE = true;
    await service.onModuleInit();
  });

  it('creates the bootstrap admin once and issues a token', async () => {
    await service.onModuleInit();
    expect(usersByEmail.size).toBe(1);
    const result = await service.login('Admin@Example.com', 'ChangeMe123!');
    expect(result.body).toEqual({
      accessToken: 'signed-token',
      tokenType: 'Bearer',
      expiresIn: 900,
    });
    expect(result.refreshToken).not.toBe(hashRefreshToken(result.refreshToken));
    const stored = usersByEmail.get('admin@example.com');
    expect(stored?.role).toBe('ADMIN');
    expect(stored?.passwordHash).not.toContain('ChangeMe123!');
    await expect(argon2.verify(stored!.passwordHash, 'ChangeMe123!')).resolves.toBe(true);
    expect(tokens.get(hashRefreshToken(result.refreshToken))?.userId).toBe(stored?.id);
    expect(events).toEqual([
      expect.objectContaining({
        action: 'auth.login',
        actorEmail: 'admin@example.com',
        objectId: stored?.id,
      }),
    ]);
    expect(JSON.stringify(events)).not.toContain('ChangeMe123!');
  });

  it('rejects an unknown user and a wrong password', async () => {
    await expect(service.login('missing@example.com', 'ChangeMe123!')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(service.login('admin@example.com', 'wrong-password')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(events).toEqual([
      expect.objectContaining({
        action: 'auth.login.failed',
        actorEmail: 'missing@example.com',
      }),
      expect.objectContaining({
        action: 'auth.login.failed',
        actorEmail: 'admin@example.com',
      }),
    ]);
    expect(JSON.stringify(events)).not.toContain('ChangeMe123!');
    expect(JSON.stringify(events)).not.toContain('wrong-password');
  });

  it('rotates a refresh token and rejects reuse of the previous one', async () => {
    const otherDevice = await service.login('admin@example.com', 'ChangeMe123!');
    const first = await service.login('admin@example.com', 'ChangeMe123!');
    const second = await service.refresh(first.refreshToken);
    const third = await service.refresh(second.refreshToken);
    expect(third.refreshToken).not.toBe(second.refreshToken);
    expect(tokens.get(hashRefreshToken(first.refreshToken))).toMatchObject({
      revokedAt: expect.any(Date),
      replacedById: second.refreshTokenId,
    });
    expect(tokens.get(hashRefreshToken(third.refreshToken))?.revokedAt).toBeNull();

    await expect(service.refresh(first.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tokens.get(hashRefreshToken(third.refreshToken))?.revokedAt).toBeInstanceOf(Date);
    expect(tokens.get(hashRefreshToken(otherDevice.refreshToken))?.revokedAt).toBeNull();
    await expect(service.refresh(second.refreshToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(service.refresh(third.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
    const stillValid = await service.refresh(otherDevice.refreshToken);
    expect(stillValid.refreshToken).not.toBe(otherDevice.refreshToken);
    await expect(service.refresh(undefined)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects an expired refresh token without issuing a replacement', async () => {
    const session = await service.login('admin@example.com', 'ChangeMe123!');
    const row = tokens.get(hashRefreshToken(session.refreshToken));
    row!.expiresAt = new Date(Date.now() - 1000);
    await expect(service.refresh(session.refreshToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(tokens.size).toBe(1);
    expect(row?.revokedAt).toBeNull();
  });

  it('records ip and userAgent on login and logout', async () => {
    const ctx = { ip: '198.51.100.44', userAgent: 'AuthSpec/1.0' };
    const session = await service.login('admin@example.com', 'ChangeMe123!', ctx);
    expect(events.at(-1)).toMatchObject({
      action: 'auth.login',
      ip: '198.51.100.44',
      userAgent: 'AuthSpec/1.0',
    });
    events.length = 0;
    await service.logout(session.refreshToken, ctx);
    expect(events[0]).toMatchObject({
      action: 'auth.logout',
      ip: '198.51.100.44',
      userAgent: 'AuthSpec/1.0',
    });
  });

  it('rolls back the refresh token when the journal write fails on login', async () => {
    const record = audit.record as jest.Mock;
    const impl = record.getMockImplementation();
    record.mockImplementationOnce(async () => {
      throw new Error('journal unavailable');
    });
    try {
      await expect(
        service.login('admin@example.com', 'ChangeMe123!', { ip: '127.0.0.1' }),
      ).rejects.toThrow('journal unavailable');
      expect(tokens.size).toBe(0);
    } finally {
      record.mockImplementation(impl!);
    }
  });

  it('rolls back logout when the journal write fails', async () => {
    const session = await service.login('admin@example.com', 'ChangeMe123!');
    const record = audit.record as jest.Mock;
    const impl = record.getMockImplementation();
    record.mockImplementationOnce(async () => {
      throw new Error('journal unavailable');
    });
    try {
      await expect(service.logout(session.refreshToken)).rejects.toThrow('journal unavailable');
      expect(tokens.get(hashRefreshToken(session.refreshToken))?.revokedAt).toBeNull();
    } finally {
      record.mockImplementation(impl!);
    }
  });

  it('logout revokes the presented refresh token', async () => {
    const session = await service.login('admin@example.com', 'ChangeMe123!');
    events.length = 0;
    await service.logout(session.refreshToken);
    expect(tokens.get(hashRefreshToken(session.refreshToken))?.revokedAt).toBeInstanceOf(Date);
    expect(events).toEqual([
      expect.objectContaining({
        action: 'auth.logout',
        actorEmail: 'admin@example.com',
      }),
    ]);
    await expect(service.refresh(session.refreshToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await service.logout(undefined);
    await service.logout(session.refreshToken);
  });

  it('changes the password only when the current one matches and records an event', async () => {
    const session = await service.login('admin@example.com', 'ChangeMe123!');
    const user = usersByEmail.get('admin@example.com');
    await expect(
      service.changePassword(user!.id, 'wrong-password', 'NewPassword9!'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(events.filter((event) => event.action === 'auth.password_changed')).toEqual([]);
    expect(tokens.get(hashRefreshToken(session.refreshToken))?.revokedAt).toBeNull();

    events.length = 0;
    await service.changePassword(user!.id, 'ChangeMe123!', 'NewPassword9!');
    expect(events).toEqual([
      expect.objectContaining({
        action: 'auth.password_changed',
        actorUserId: user!.id,
        actorEmail: 'admin@example.com',
        objectType: 'user',
        objectId: user!.id,
        metadata: {},
      }),
    ]);
    expect(JSON.stringify(events)).not.toContain('ChangeMe123!');
    expect(JSON.stringify(events)).not.toContain('NewPassword9!');
    await expect(argon2.verify(user!.passwordHash, 'NewPassword9!')).resolves.toBe(true);
    expect(tokens.get(hashRefreshToken(session.refreshToken))?.revokedAt).toBeInstanceOf(Date);
    await expect(service.login('admin@example.com', 'ChangeMe123!')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    const next = await service.login('admin@example.com', 'NewPassword9!');
    expect(next.refreshToken).not.toBe(session.refreshToken);
  });

  it('does not write passwords to logs', async () => {
    const lines: unknown[] = [];
    const loggerMethods = ['log', 'warn', 'error', 'debug', 'verbose'] as const;
    const consoleMethods = ['log', 'info', 'warn', 'error', 'debug'] as const;
    const spies = [
      ...loggerMethods.map((method) =>
        jest.spyOn(Logger.prototype, method).mockImplementation((...args: unknown[]) => {
          lines.push(args);
        }),
      ),
      ...consoleMethods.map((method) =>
        jest.spyOn(console, method).mockImplementation((...args: unknown[]) => {
          lines.push(args);
        }),
      ),
    ];
    const secret = 'plaintext-password-should-not-leak';
    try {
      usersByEmail.clear();
      usersById.clear();
      usersBySubject.clear();
      tokens.clear();
      config.env.ADMIN_PASSWORD = secret;
      await service.onModuleInit();
      await service.login('admin@example.com', secret);
      await service.login('admin@example.com', 'wrong-plaintext-password').catch(() => undefined);
      const user = usersByEmail.get('admin@example.com');
      await service.changePassword(user!.id, secret, 'Replacement88!');
      await service
        .changePassword(user!.id, 'not-the-password', 'Replacement88!')
        .catch(() => undefined);
      const dumped = JSON.stringify(lines);
      expect(dumped).not.toContain(secret);
      expect(dumped).not.toContain('Replacement88!');
      expect(dumped).not.toContain('wrong-plaintext-password');
      expect(dumped).not.toContain('not-the-password');
      expect(dumped).toContain('admin@example.com');
    } finally {
      spies.forEach((spy) => spy.mockRestore());
      config.env.ADMIN_PASSWORD = 'ChangeMe123!';
    }
  });

  it('links an OIDC subject once and skips auto-create when the flag is off', async () => {
    config.env.OIDC_AUTO_CREATE = false;
    await expect(
      service.loginWithOidcIdentity({
        subject: 'oidc-subject',
        email: 'person@example.com',
        role: 'OPERATOR',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(usersBySubject.size).toBe(0);

    config.env.OIDC_AUTO_CREATE = true;
    await service.loginWithOidcIdentity({
      subject: 'oidc-subject',
      email: 'Person@Example.com',
      role: 'ADMIN',
    });
    expect(usersBySubject.get('oidc-subject')).toMatchObject({
      email: 'person@example.com',
      role: 'ADMIN',
      passwordHash: null,
    });
    await service.loginWithOidcIdentity({
      subject: 'oidc-subject',
      email: 'person@example.com',
      role: 'OPERATOR',
    });
    expect(usersByEmail.size).toBe(2);
    expect(usersBySubject.get('oidc-subject')?.role).toBe('OPERATOR');
    await expect(service.login('person@example.com', 'any-password')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
