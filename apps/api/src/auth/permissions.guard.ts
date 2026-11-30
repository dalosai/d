import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES, hasPermission, type Permission, type Role } from '@cryptoarm/contracts';
import type { AccessTokenPayload } from './auth.types';
import { REQUIRED_PERMISSION } from './require-permission.decorator';

function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const permission = this.reflector.getAllAndOverride<Permission | undefined>(
      REQUIRED_PERMISSION,
      [context.getHandler(), context.getClass()],
    );
    if (!permission) {
      return true;
    }
    const request = context.switchToHttp().getRequest<{ user?: AccessTokenPayload }>();
    const role = request.user?.role;
    if (!isRole(role) || !hasPermission(role, permission)) {
      throw new ForbiddenException();
    }
    return true;
  }
}
