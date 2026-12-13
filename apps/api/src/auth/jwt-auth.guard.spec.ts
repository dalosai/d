import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import { User } from '../database/models/user.model';
import { JwtAuthGuard } from './jwt-auth.guard';

function contextWithAuth(header: string | undefined): ExecutionContext {
  const request: { headers: { authorization?: string }; user?: unknown } = { headers: {} };
  if (header !== undefined) {
    request.headers.authorization = header;
  }
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  const jwt = new JwtService({ secret: 'unit-test-secret-must-be-32-characters' });
  let guard: JwtAuthGuard;
  let findByPk: jest.Mock;

  beforeEach(async () => {
    findByPk = jest.fn();
    const moduleRef = await Test.createTestingModule({
      providers: [
        JwtAuthGuard,
        { provide: JwtService, useValue: jwt },
        { provide: getModelToken(User), useValue: { findByPk } },
      ],
    }).compile();
    guard = moduleRef.get(JwtAuthGuard);
  });

  it('rejects a missing bearer token', async () => {
    await expect(guard.canActivate(contextWithAuth(undefined))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('uses the role from the database instead of the JWT', async () => {
    findByPk.mockResolvedValue({
      id: 'user-1',
      email: 'person@example.com',
      role: 'OPERATOR',
      disabledAt: null,
    });
    const token = jwt.sign({
      sub: 'user-1',
      email: 'person@example.com',
      role: 'ADMIN',
    });
    const ctx = contextWithAuth(`Bearer ${token}`);
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(findByPk).toHaveBeenCalledWith('user-1', {
      attributes: ['id', 'email', 'role', 'disabledAt'],
    });
    const request = ctx.switchToHttp().getRequest<{ user?: { role: string } }>();
    expect(request.user?.role).toBe('OPERATOR');
  });

  it('rejects a disabled user and a missing user', async () => {
    const token = jwt.sign({
      sub: 'user-1',
      email: 'person@example.com',
      role: 'ADMIN',
    });
    findByPk.mockResolvedValue({
      id: 'user-1',
      email: 'person@example.com',
      role: 'ADMIN',
      disabledAt: new Date(),
    });
    await expect(guard.canActivate(contextWithAuth(`Bearer ${token}`))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    findByPk.mockResolvedValue(null);
    await expect(guard.canActivate(contextWithAuth(`Bearer ${token}`))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
