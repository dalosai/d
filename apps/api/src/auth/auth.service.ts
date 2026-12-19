import { Inject, Injectable, Logger, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectConnection, InjectModel } from '@nestjs/sequelize';
import * as argon2 from 'argon2';
import { Transaction } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import type { AuthUser, LoginResponse, Role } from '@cryptoarm/contracts';
import { auditClientFields, type AuditClientContext } from '../audit/audit-request-context';
import { AUDIT_RECORDER, type AuditRecorder } from '../audit/audit-recorder';
import { AppConfigService } from '../config/app-config.service';
import { RefreshToken } from '../database/models/refresh-token.model';
import { User } from '../database/models/user.model';
import type { AccessTokenPayload } from './auth.types';
import { hashRefreshToken, newRefreshToken } from './refresh-token';

export interface IssuedSession {
  body: LoginResponse;
  refreshToken: string;
  refreshTokenId: string;
}

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);
  private dummyHash = '';

  constructor(
    @InjectModel(User) private readonly users: typeof User,
    @InjectModel(RefreshToken) private readonly refreshTokens: typeof RefreshToken,
    @InjectConnection() private readonly sequelize: Sequelize,
    private readonly jwt: JwtService,
    private readonly config: AppConfigService,
    @Inject(AUDIT_RECORDER) private readonly audit: AuditRecorder,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyHash = await argon2.hash('not-a-real-password', { type: argon2.argon2id });
    await this.ensureBootstrapAdmin();
  }

  async ensureBootstrapAdmin(): Promise<void> {
    const email = this.config.env.ADMIN_EMAIL?.toLowerCase();
    const password = this.config.env.ADMIN_PASSWORD;
    if (!email || !password) {
      return;
    }
    const existing = await this.users.findOne({ where: { email } });
    if (existing) {
      return;
    }
    await this.users.create({
      email,
      passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
      role: 'ADMIN',
    });
    this.logger.log(`Bootstrap admin created for ${email}`);
  }

  async login(
    email: string,
    password: string,
    client: AuditClientContext = {},
  ): Promise<IssuedSession> {
    const normalized = email.toLowerCase();
    const user = await this.users.findOne({ where: { email: normalized } });
    const hash = user?.passwordHash ?? this.dummyHash;
    const matches = await argon2.verify(hash, password);
    if (!user || !user.passwordHash || !matches || user.disabledAt) {
      await this.audit.record({
        action: 'auth.login.failed',
        actorUserId: user?.id ?? null,
        actorEmail: normalized,
        metadata: {},
        ...auditClientFields(client),
      });
      throw new UnauthorizedException('Invalid credentials');
    }
    return this.sequelize.transaction(async (transaction) => {
      const session = await this.issue(user, transaction);
      await this.audit.record(
        {
          action: 'auth.login',
          actorUserId: user.id,
          actorEmail: user.email,
          objectType: 'user',
          objectId: user.id,
          metadata: {},
          ...auditClientFields(client),
        },
        { transaction },
      );
      return session;
    });
  }

  async loginWithOidcIdentity(
    input: {
      subject: string;
      email: string;
      role: Role;
    },
    client: AuditClientContext = {},
  ): Promise<IssuedSession> {
    const email = input.email.toLowerCase();
    const existing = await this.users.findOne({ where: { externalSubject: input.subject } });
    if (!existing) {
      if (!this.config.env.OIDC_AUTO_CREATE) {
        throw new UnauthorizedException();
      }
      const emailOwner = await this.users.findOne({ where: { email } });
      if (emailOwner) {
        throw new UnauthorizedException();
      }
      const created = await this.users.create({
        email,
        passwordHash: null,
        role: input.role,
        externalSubject: input.subject,
      });
      return this.sequelize.transaction(async (transaction) => {
        const session = await this.issue(created, transaction);
        await this.audit.record(
          {
            action: 'auth.login',
            actorUserId: created.id,
            actorEmail: created.email,
            objectType: 'user',
            objectId: created.id,
            metadata: { provider: 'oidc' },
            ...auditClientFields(client),
          },
          { transaction },
        );
        return session;
      });
    }
    if (existing.disabledAt) {
      throw new UnauthorizedException();
    }
    existing.role = input.role;
    if (existing.email !== email) {
      const taken = await this.users.findOne({ where: { email } });
      if (taken && taken.id !== existing.id) {
        throw new UnauthorizedException();
      }
      existing.email = email;
    }
    await existing.save();
    return this.sequelize.transaction(async (transaction) => {
      const session = await this.issue(existing, transaction);
      await this.audit.record(
        {
          action: 'auth.login',
          actorUserId: existing.id,
          actorEmail: existing.email,
          objectType: 'user',
          objectId: existing.id,
          metadata: { provider: 'oidc' },
          ...auditClientFields(client),
        },
        { transaction },
      );
      return session;
    });
  }

  async refresh(rawToken: string | undefined): Promise<IssuedSession> {
    if (!rawToken) {
      throw new UnauthorizedException();
    }
    const tokenHash = hashRefreshToken(rawToken);
    const session = await this.sequelize.transaction(async (transaction) => {
      const existing = await this.refreshTokens.findOne({
        where: { tokenHash },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!existing) {
        return null;
      }
      if (existing.revokedAt) {
        if (existing.replacedById) {
          await this.revokeDescendants(existing.replacedById, transaction);
        }
        return null;
      }
      if (existing.expiresAt.getTime() <= Date.now()) {
        return null;
      }
      const user = await this.users.findByPk(existing.userId, { transaction });
      if (!user || user.disabledAt) {
        return null;
      }
      const issued = await this.issue(user, transaction);
      existing.revokedAt = new Date();
      existing.replacedById = issued.refreshTokenId;
      await existing.save({ transaction });
      return issued;
    });
    if (!session) {
      throw new UnauthorizedException();
    }
    return session;
  }

  async logout(rawToken: string | undefined, client: AuditClientContext = {}): Promise<void> {
    if (!rawToken) {
      return;
    }
    const tokenHash = hashRefreshToken(rawToken);
    await this.sequelize.transaction(async (transaction) => {
      const row = await this.refreshTokens.findOne({
        where: { tokenHash, revokedAt: null },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!row) {
        return;
      }
      row.revokedAt = new Date();
      await row.save({ transaction });
      const user = await this.users.findByPk(row.userId, { transaction });
      await this.audit.record(
        {
          action: 'auth.logout',
          actorUserId: user?.id ?? null,
          actorEmail: user?.email ?? null,
          objectType: 'user',
          objectId: user?.id ?? null,
          metadata: {},
          ...auditClientFields(client),
        },
        { transaction },
      );
    });
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    client: AuditClientContext = {},
  ): Promise<void> {
    const user = await this.users.findByPk(userId);
    const matches = user?.passwordHash
      ? await argon2.verify(user.passwordHash, currentPassword)
      : false;
    if (!user || !matches) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
    await this.sequelize.transaction(async (transaction) => {
      user.passwordHash = passwordHash;
      await user.save({ transaction });
      await this.revokeActive(user.id, transaction);
      await this.audit.record(
        {
          action: 'auth.password_changed',
          actorUserId: user.id,
          actorEmail: user.email,
          objectType: 'user',
          objectId: user.id,
          metadata: {},
          ...auditClientFields(client),
        },
        { transaction },
      );
    });
  }

  toAuthUser(payload: AccessTokenPayload): AuthUser {
    return { id: payload.sub, email: payload.email, role: payload.role };
  }

  private async revokeDescendants(startId: string, transaction: Transaction): Promise<void> {
    let nextId: string | null = startId;
    const seen = new Set<string>();
    while (nextId && !seen.has(nextId)) {
      seen.add(nextId);
      const row: RefreshToken | null = await this.refreshTokens.findByPk(nextId, {
        transaction,
        lock: Transaction.LOCK.UPDATE,
      });
      if (!row) {
        return;
      }
      nextId = row.replacedById;
      if (!row.revokedAt) {
        row.revokedAt = new Date();
        await row.save({ transaction });
      }
    }
  }

  private async revokeActive(userId: string, transaction: Transaction): Promise<void> {
    await this.refreshTokens.update(
      { revokedAt: new Date() },
      { where: { userId, revokedAt: null }, transaction },
    );
  }

  private async issue(user: User, transaction?: Transaction): Promise<IssuedSession> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      role: user.role as Role,
    };
    const accessToken = await this.jwt.signAsync(payload);
    const refreshToken = newRefreshToken();
    const row = await this.refreshTokens.create(
      {
        userId: user.id,
        tokenHash: hashRefreshToken(refreshToken),
        expiresAt: new Date(Date.now() + this.config.env.JWT_REFRESH_TTL_SECONDS * 1000),
      },
      { transaction },
    );
    return {
      body: {
        accessToken,
        tokenType: 'Bearer',
        expiresIn: this.config.env.JWT_ACCESS_TTL_SECONDS,
      },
      refreshToken,
      refreshTokenId: row.id,
    };
  }
}
