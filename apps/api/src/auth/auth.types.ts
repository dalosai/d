import type { Role } from '@cryptoarm/contracts';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: Role;
}
