import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/sequelize';
import type { Request } from 'express';
import { User } from '../database/models/user.model';
import type { AccessTokenPayload } from './auth.types';

const USER_LOOKUP_ATTRIBUTES = ['id', 'email', 'role', 'disabledAt'] as const;

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    @InjectModel(User) private readonly users: typeof User,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: AccessTokenPayload }>();
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException();
    }
    try {
      const payload = this.jwt.verify<AccessTokenPayload & { purpose?: string }>(
        header.slice('Bearer '.length),
      );
      if (payload.purpose === 'oidc' || !payload.sub || !payload.email || !payload.role) {
        throw new UnauthorizedException();
      }
      const user = await this.users.findByPk(payload.sub, {
        attributes: [...USER_LOOKUP_ATTRIBUTES],
      });
      if (!user || user.disabledAt) {
        throw new UnauthorizedException();
      }
      request.user = {
        sub: user.id,
        email: user.email,
        role: user.role,
      };
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new UnauthorizedException();
    }
  }
}
