import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/sequelize';
import { Op, UniqueConstraintError } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import {
  clampPageLimit,
  type ConsoleUser,
  type CreateConsoleUser,
  type CursorPage,
  type Role,
  type UpdateConsoleUser,
} from '@cryptoarm/contracts';
import * as argon2 from 'argon2';
import { auditClientFields, type AuditClientContext } from '../audit/audit-request-context';
import { AUDIT_RECORDER, type AuditRecorder } from '../audit/audit-recorder';
import { RefreshToken } from '../database/models/refresh-token.model';
import { User } from '../database/models/user.model';

export const LAST_ACTIVE_ADMINISTRATOR_CODE = 'last_active_administrator';

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User) private readonly users: typeof User,
    @InjectModel(RefreshToken) private readonly refreshTokens: typeof RefreshToken,
    @InjectConnection() private readonly sequelize: Sequelize,
    @Inject(AUDIT_RECORDER) private readonly audit: AuditRecorder,
  ) {}

  async create(
    input: CreateConsoleUser,
    actor?: { actorUserId: string; actorEmail: string } & AuditClientContext,
  ): Promise<ConsoleUser> {
    const email = input.email.toLowerCase();
    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    try {
      return await this.sequelize.transaction(async (transaction) => {
        const existing = await this.users.findOne({ where: { email }, transaction });
        if (existing) {
          throw new ConflictException('User with this email already exists');
        }
        const user = await this.users.create(
          {
            email,
            passwordHash,
            role: input.role,
          },
          { transaction },
        );
        const created = toConsoleUser(user);
        if (actor) {
          await this.audit.record(
            {
              action: 'user.create',
              actorUserId: actor.actorUserId,
              actorEmail: actor.actorEmail,
              objectType: 'user',
              objectId: user.id,
              metadata: {
                email: user.email,
                role: user.role,
              },
              ...auditClientFields(actor),
            },
            { transaction },
          );
        }
        return created;
      });
    } catch (error) {
      if (error instanceof ConflictException) {
        throw error;
      }
      if (error instanceof UniqueConstraintError) {
        throw new ConflictException('User with this email already exists');
      }
      throw error;
    }
  }

  async list(rawLimit: unknown, rawCursor: unknown): Promise<CursorPage<ConsoleUser>> {
    const limit = clampPageLimit(rawLimit);
    const cursor = decodeCursor(rawCursor);
    const rows = await this.users.findAll({
      where: cursor ? { id: { [Op.gt]: cursor } } : undefined,
      order: [['id', 'ASC']],
      limit: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map((user) => toConsoleUser(user)),
      nextCursor: rows.length > limit && last ? encodeCursor(last.id) : null,
    };
  }

  async update(
    id: string,
    patch: UpdateConsoleUser,
    actor?: { actorUserId: string; actorEmail: string } & AuditClientContext,
  ): Promise<ConsoleUser> {
    return this.sequelize.transaction(async (transaction) => {
      const user = await this.users.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!user) {
        throw new NotFoundException();
      }
      const previousRole = user.role;
      const wasDisabled = user.disabledAt !== null;
      const nextRole = patch.role ?? user.role;
      const nextDisabled = patch.disabled ?? user.disabledAt !== null;
      if (leavesLastAdmin(user, nextRole, nextDisabled)) {
        const others = await this.users.count({
          where: { role: 'ADMIN', disabledAt: null, id: { [Op.ne]: user.id } },
          transaction,
        });
        if (others === 0) {
          throw new ConflictException({
            code: LAST_ACTIVE_ADMINISTRATOR_CODE,
            message: 'The last active administrator cannot be changed',
          });
        }
      }
      user.role = nextRole;
      user.disabledAt = nextDisabled ? (user.disabledAt ?? new Date()) : null;
      await user.save({ transaction });
      if (nextDisabled) {
        await this.refreshTokens.update(
          { revokedAt: new Date() },
          { where: { userId: user.id, revokedAt: null }, transaction },
        );
      }
      const updated = toConsoleUser(user);
      if (actor && (nextRole !== previousRole || nextDisabled !== wasDisabled)) {
        await this.audit.record(
          {
            action: 'user.update',
            actorUserId: actor.actorUserId,
            actorEmail: actor.actorEmail,
            objectType: 'user',
            objectId: user.id,
            metadata: {
              email: user.email,
              role: nextRole,
              disabled: nextDisabled,
            },
            ...auditClientFields(actor),
          },
          { transaction },
        );
      }
      return updated;
    });
  }
}

function leavesLastAdmin(user: User, nextRole: Role, nextDisabled: boolean): boolean {
  return user.role === 'ADMIN' && user.disabledAt == null && (nextRole !== 'ADMIN' || nextDisabled);
}

function toConsoleUser(user: User): ConsoleUser {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    disabled: user.disabledAt !== null,
  };
}

function encodeCursor(id: string): string {
  return Buffer.from(id, 'utf8').toString('base64url');
}

function decodeCursor(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new BadRequestException('Invalid cursor');
  }
  const id = Buffer.from(raw, 'base64url').toString('utf8');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new BadRequestException('Invalid cursor');
  }
  return id;
}
