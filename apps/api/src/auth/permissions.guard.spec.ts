import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Controller, Get, type INestApplication, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from './jwt-auth.guard';
import { PermissionsGuard } from './permissions.guard';
import { RequirePermission } from './require-permission.decorator';

@Controller('probe')
class PermissionProbeController {
  @Get('settings-write')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission('settings.write')
  write(): { ok: true } {
    return { ok: true };
  }

  @Get('settings-read')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission('settings.read')
  read(): { ok: true } {
    return { ok: true };
  }
}

function controllerSources(): string[] {
  const root = join(__dirname, '..');
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        walk(path);
        continue;
      }
      if (name.endsWith('.controller.ts')) {
        files.push(readFileSync(path, 'utf8'));
      }
    }
  };
  walk(root);
  return files;
}

describe('PermissionsGuard', () => {
  const jwt = new JwtService({ secret: 'unit-test-secret-must-be-32-characters' });
  let app: INestApplication;

  function bearer(role: string): string {
    return jwt.sign({ sub: 'user-1', email: 'person@example.com', role });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PermissionProbeController],
      providers: [PermissionsGuard, JwtAuthGuard, { provide: JwtService, useValue: jwt }],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns 403 when the role does not include the permission', async () => {
    const operator = bearer('OPERATOR');
    await request(app.getHttpServer())
      .get('/probe/settings-write')
      .set('Authorization', `Bearer ${operator}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/probe/settings-read')
      .set('Authorization', `Bearer ${operator}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/probe/settings-write')
      .set('Authorization', `Bearer ${bearer('ADMIN')}`)
      .expect(200);
  });

  it('rejects a missing token and an unknown role', async () => {
    await request(app.getHttpServer()).get('/probe/settings-read').expect(401);
    await request(app.getHttpServer())
      .get('/probe/settings-read')
      .set('Authorization', `Bearer ${bearer('GUEST')}`)
      .expect(403);
  });

  it('does not compare role names in controllers', () => {
    const sources = controllerSources();
    expect(sources.length).toBeGreaterThan(0);
    const comparison =
      /role\s*[!=]==?\s*['"](ADMIN|OPERATOR)['"]|['"](ADMIN|OPERATOR)['"]\s*[!=]==?\s*role/;
    for (const source of sources) {
      expect(source).not.toMatch(comparison);
    }
  });
});
