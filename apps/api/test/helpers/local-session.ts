import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import * as argon2 from 'argon2';
import request from 'supertest';
import type { Role } from '@cryptoarm/contracts';
import { User } from '../../src/database/models/user.model';

export function httpAgent(app: INestApplication) {
  return request(app.getHttpServer());
}

export async function loginAccessToken(
  app: INestApplication,
  email: string,
  password: string,
): Promise<string> {
  const response = await httpAgent(app)
    .post('/api/auth/login')
    .send({ email, password })
    .expect(201);
  return response.body.accessToken as string;
}

export async function seedLocalUser(
  app: INestApplication,
  args: { email: string; password: string; role: Role },
): Promise<void> {
  const users = app.get<typeof User>(getModelToken(User));
  await users.create({
    email: args.email.toLowerCase(),
    passwordHash: await argon2.hash(args.password, { type: argon2.argon2id }),
    role: args.role,
  });
}

export function bearer(accessToken: string): { Authorization: string } {
  return { Authorization: `Bearer ${accessToken}` };
}
