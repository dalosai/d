import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { AppConfigService } from '../config/app-config.service';
import type { User } from '../database/models/user.model';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const users = new Map<string, Pick<User, 'id' | 'email' | 'passwordHash' | 'role'>>();

  const model = {
    findOne: jest.fn(async ({ where }: { where: { email: string } }) => {
      return users.get(where.email) ?? null;
    }),
    create: jest.fn(
      async (data: { email: string; passwordHash: string; role: 'ADMIN' | 'OPERATOR' }) => {
        const user = { id: 'user-1', ...data };
        users.set(user.email, user);
        return user;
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
    },
  } as AppConfigService;

  const service = new AuthService(model as unknown as typeof User, jwt, config);

  beforeEach(() => {
    users.clear();
  });

  it('creates the bootstrap admin once and issues a token', async () => {
    await service.onModuleInit();
    await service.onModuleInit();
    expect(users.size).toBe(1);
    const result = await service.login('Admin@Example.com', 'ChangeMe123!');
    expect(result).toEqual({ accessToken: 'signed-token', tokenType: 'Bearer', expiresIn: 900 });
    const stored = users.get('admin@example.com');
    expect(stored?.role).toBe('ADMIN');
    expect(stored?.passwordHash).not.toContain('ChangeMe123!');
    await expect(argon2.verify(stored!.passwordHash, 'ChangeMe123!')).resolves.toBe(true);
  });

  it('rejects an unknown user and a wrong password', async () => {
    await service.onModuleInit();
    await expect(service.login('missing@example.com', 'ChangeMe123!')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(service.login('admin@example.com', 'wrong-password')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
