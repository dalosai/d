import { Injectable, Logger, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/sequelize';
import * as argon2 from 'argon2';
import type { AuthUser, LoginResponse, Role } from '@cryptoarm/contracts';
import { AppConfigService } from '../config/app-config.service';
import { User } from '../database/models/user.model';
import type { AccessTokenPayload } from './auth.types';

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);
  private dummyHash = '';

  constructor(
    @InjectModel(User) private readonly users: typeof User,
    private readonly jwt: JwtService,
    private readonly config: AppConfigService,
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

  async login(email: string, password: string): Promise<LoginResponse> {
    const user = await this.users.findOne({ where: { email: email.toLowerCase() } });
    const hash = user?.passwordHash ?? this.dummyHash;
    const matches = await argon2.verify(hash, password);
    if (!user || !matches) {
      throw new UnauthorizedException('Invalid credentials');
    }
    return this.issue(user);
  }

  private async issue(user: User): Promise<LoginResponse> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      role: user.role as Role,
    };
    const accessToken = await this.jwt.signAsync(payload);
    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: this.config.env.JWT_ACCESS_TTL_SECONDS,
    };
  }

  toAuthUser(payload: AccessTokenPayload): AuthUser {
    return { id: payload.sub, email: payload.email, role: payload.role };
  }
}
