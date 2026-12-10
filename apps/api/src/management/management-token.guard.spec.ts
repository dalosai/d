import { UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { AppConfigService } from '../config/app-config.service';
import { ManagementTokenGuard } from './management-token.guard';

function contextWithAuth(header: string | undefined): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization: header } }),
    }),
  } as ExecutionContext;
}

describe('ManagementTokenGuard', () => {
  const config = {
    env: { MANAGEMENT_TOKEN: 'expected-management-token' },
  } as AppConfigService;
  const guard = new ManagementTokenGuard(config);

  it('rejects a missing, wrong, or unset management token', () => {
    const unset = new ManagementTokenGuard({ env: {} } as AppConfigService);
    expect(() => unset.canActivate(contextWithAuth(undefined))).toThrow(UnauthorizedException);
    expect(() => unset.canActivate(contextWithAuth('Bearer expected-management-token'))).toThrow(
      UnauthorizedException,
    );

    expect(() => guard.canActivate(contextWithAuth(undefined))).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(contextWithAuth('Bearer short'))).toThrow(
      UnauthorizedException,
    );
    expect(() => guard.canActivate(contextWithAuth('Bearer wrong-management-token'))).toThrow(
      UnauthorizedException,
    );
  });

  it('accepts a matching bearer token', () => {
    expect(guard.canActivate(contextWithAuth('Bearer expected-management-token'))).toBe(true);
  });
});