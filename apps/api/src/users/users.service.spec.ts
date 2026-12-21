import { ConflictException } from '@nestjs/common';
import { UniqueConstraintError } from 'sequelize';
import type { Sequelize } from 'sequelize-typescript';
import type { RefreshToken } from '../database/models/refresh-token.model';
import type { User } from '../database/models/user.model';
import { UsersService } from './users.service';

interface Row {
  id: string;
  email: string;
  role: 'ADMIN' | 'OPERATOR';
  disabledAt: Date | null;
  save: () => Promise<Row>;
}

describe('UsersService', () => {
  const rows = new Map<string, Row>();

  const users = {
    findAll: jest.fn(async ({ limit }: { limit: number }) =>
      [...rows.values()].sort((a, b) => a.id.localeCompare(b.id)).slice(0, limit),
    ),
    findOne: jest.fn(async ({ where }: { where: { email?: string } }) => {
      if (!where.email) {
        return null;
      }
      return [...rows.values()].find((row) => row.email === where.email) ?? null;
    }),
    create: jest.fn(
      async (values: { email: string; role: 'ADMIN' | 'OPERATOR'; passwordHash: string }) => {
        const row: Row & { passwordHash?: string } = {
          id: crypto.randomUUID(),
          email: values.email,
          role: values.role,
          disabledAt: null,
          save: async function save() {
            return this;
          },
        };
        rows.set(row.id, row);
        return row;
      },
    ),
    findByPk: jest.fn(async (id: string) => rows.get(id) ?? null),
    count: jest.fn(async ({ where }: { where: { id: Record<symbol, string> } }) => {
      const excluded = Object.getOwnPropertySymbols(where.id).map((key) => where.id[key])[0];
      return [...rows.values()].filter(
        (row) => row.role === 'ADMIN' && !row.disabledAt && row.id !== excluded,
      ).length;
    }),
  };

  const sequelize = {
    transaction: async <T>(work: (transaction: { LOCK: { UPDATE: string } }) => Promise<T>) =>
      work({ LOCK: { UPDATE: 'UPDATE' } }),
  };

  const audit = { record: jest.fn(async () => undefined) };

  const service = new UsersService(
    users as unknown as typeof User,
    { update: jest.fn(async () => [0]) } as unknown as typeof RefreshToken,
    sequelize as unknown as Sequelize,
    audit,
  );

  beforeEach(() => {
    rows.clear();
  });

  it('refuses to demote or disable the last active administrator', async () => {
    rows.set('admin', {
      id: 'admin',
      email: 'admin@example.com',
      role: 'ADMIN',
      disabledAt: null,
      save: async function save() {
        return this;
      },
    });
    await expect(service.update('admin', { role: 'OPERATOR' })).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.update('admin', { disabled: true })).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(rows.get('admin')?.role).toBe('ADMIN');
  });

  it('demotes an administrator when another active administrator remains', async () => {
    const first: Row = {
      id: 'a',
      email: 'a@example.com',
      role: 'ADMIN',
      disabledAt: null,
      save: async () => first,
    };
    rows.set('a', first);
    rows.set('b', {
      id: 'b',
      email: 'b@example.com',
      role: 'ADMIN',
      disabledAt: null,
      save: async function save() {
        return this;
      },
    });
    const updated = await service.update('a', { role: 'OPERATOR' });
    expect(updated).toEqual({ id: 'a', email: 'a@example.com', role: 'OPERATOR', disabled: false });
  });

  it('creates a user with a hashed password', async () => {
    const created = await service.create({
      email: 'New@Example.com',
      password: 'Welcome123!',
      role: 'OPERATOR',
    });
    expect(created.email).toBe('new@example.com');
    expect(created.role).toBe('OPERATOR');
    expect(users.findOne).toHaveBeenCalled();
    expect(users.create).toHaveBeenCalled();
  });

  it('maps a unique constraint violation to a conflict response', async () => {
    users.findOne.mockResolvedValueOnce(null);
    users.create.mockRejectedValueOnce(
      new UniqueConstraintError({ message: 'users_email_key', errors: [], fields: {} }),
    );
    await expect(
      service.create({
        email: 'duplicate@example.com',
        password: 'Welcome123!',
        role: 'OPERATOR',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
