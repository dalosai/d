import { SetMetadata } from '@nestjs/common';
import type { Permission } from '@cryptoarm/contracts';

export const REQUIRED_PERMISSION = 'requiredPermission';

export const RequirePermission = (permission: Permission) =>
  SetMetadata(REQUIRED_PERMISSION, permission);
