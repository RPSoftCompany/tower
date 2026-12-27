import { ConsoleLogger, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AuditInterceptor } from '../src/audit-interceptor/audit-interceptor.interceptor';
import { TowerAuthGuard } from '../src/auth/towerAuthGuard';
import { V1Controller } from '../src/modules/v1/v1.controller';
import { V1Service } from '../src/modules/v1/v1.service';
import { request } from 'http';

/** Which URLs the route of /v1 matches, and that NestJS accepts its syntax */
describe('Route of /v1', () => {
  let app: INestApplication;
  let port: number;
  const warnings: string[] = [];

  beforeAll(async () => {
    class Recorder extends ConsoleLogger {
      log() {}
      warn(message: unknown) {
        warnings.push(`${message}`);
      }
    }

    const module = await Test.createTestingModule({
      controllers: [V1Controller],
      providers: [
        {
          provide: V1Service,
          useValue: {
            matchUrl: async (_: string[], url: string) => ({
              contentType: 'text/plain',
              template: url,
            }),
          },
        },
      ],
    })
      .overrideGuard(TowerAuthGuard)
      .useValue({
        canActivate: (context) => {
          context.switchToHttp().getRequest().__userData = { __roles: [] };
          return true;
        },
      })
      .overrideInterceptor(AuditInterceptor)
      .useValue({ intercept: (_, next) => next.handle() })
      .compile();

    app = module.createNestApplication({ logger: new Recorder() });
    await app.listen(0, '127.0.0.1');
    port = app.getHttpServer().address().port;
  });

  afterAll(() => app?.close());

  // Not fetch, which normalizes paths
  const get = (path: string, method = 'GET') =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      request({ host: '127.0.0.1', port, path, method }, (response) => {
        let body = '';
        response.on('data', (data) => (body += data));
        response.on('end', () =>
          resolve({ status: response.statusCode, body }),
        );
      })
        .on('error', reject)
        .end();
    });

  it.each([
    '/v1/',
    '/v1//',
    '/v1/a',
    '/V1/a',
    '/v1/a/',
    '/v1/a/b',
    '/v1/PROD/eu-west/billing-api/',
    '/v1/a//b',
    '/v1/a%2Fb/c%20d',
    '/v1/a.b/c',
  ])('matches %s, and passes it on unchanged', async (path) => {
    expect(await get(`${path}?version=1`)).toEqual({ status: 200, body: path });
  });

  it.each(['/v1', '/v1?version=1', '/v1x', '/v2/a'])(
    'does not match %s',
    async (path) => {
      expect((await get(path)).status).toBe(404);
    },
  );

  it('matches only reads', async () => {
    expect((await get('/v1/a/b', 'HEAD')).status).toBe(200);
    expect((await get('/v1/a/b', 'POST')).status).toBe(404);
  });

  it('starts without a warning about the route', () => {
    expect(warnings).toEqual([]);
  });
});
