import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { AppConfigService } from '../config/app-config.service';

function bearerToken(header: string | undefined): string | null {
  if (!header?.startsWith('Bearer ')) {
    return null;
  }
  return header.slice('Bearer '.length);
}

function digestToken(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function tokensMatch(provided: string, expected: string): boolean {
  return timingSafeEqual(digestToken(provided), digestToken(expected));
}

@Injectable()
export class ManagementTokenGuard implements CanActivate {
  constructor(private readonly config: AppConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.config.env.MANAGEMENT_TOKEN;
    if (!expected) {
      throw new UnauthorizedException();
    }
    const request = context.switchToHttp().getRequest<Request>();
    const token = bearerToken(request.headers.authorization);
    if (!token || !tokensMatch(token, expected)) {
      throw new UnauthorizedException();
    }
    return true;
  }
}
