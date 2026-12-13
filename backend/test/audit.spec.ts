import { of, throwError, lastValueFrom } from 'rxjs';
import { AuditInterceptor } from '../src/audit-interceptor/audit-interceptor.interceptor';
import { TowerAuthGuard } from '../src/auth/towerAuthGuard';
import { serializeForAudit } from '../src/helpers/auditHelper';
import { runInBackground } from '../src/helpers/backgroundHelper';

describe('serializeForAudit', () => {
  const clean = (value: any) => JSON.parse(serializeForAudit(value).value);

  it('masks secrets', () => {
    expect(
      clean({
        access_token: 'x',
        newPassword: 'x',
        clientSecret: 'x',
        bindCredentials: 'x',
        secretAccessKey: 'x',
        key: 'x',
        globalToken: 'x',
        searchText: 'x',
        headers: [{ name: 'Authorization', value: 'x' }],
        nested: [{ token: 'x', name: 'n' }],
      }),
    ).toEqual({
      access_token: '[REDACTED]',
      newPassword: '[REDACTED]',
      clientSecret: '[REDACTED]',
      bindCredentials: '[REDACTED]',
      secretAccessKey: '[REDACTED]',
      key: '[REDACTED]',
      globalToken: '[REDACTED]',
      searchText: '[REDACTED]',
      headers: '[REDACTED]',
      nested: [{ token: '[REDACTED]', name: 'n' }],
    });
  });

  it('masks values of secret variables only', () => {
    expect(
      clean({
        variables: [
          { name: 'a', type: 'password', value: 'x' },
          { name: 'DB_PASSWORD', type: 'string', value: 'x' },
          { name: 'port', type: 'number', value: 80 },
        ],
      }).variables.map((el) => el.value),
    ).toEqual(['[REDACTED]', '[REDACTED]', 80]);
  });

  it('masks secrets in serialized filters', () => {
    expect(clean({ filter: '{"where":{"password":"x","name":"n"}}' })).toEqual({
      filter: '{"where":{"password":"[REDACTED]","name":"n"}}',
    });
  });

  it('keeps everything else', () => {
    const value = { name: 'n', useGlobalToken: true, list: [1, null, 'a'] };
    expect(clean(value)).toEqual(value);
    expect(serializeForAudit(undefined).value).toBeUndefined();
  });
});

describe('failed audit writes', () => {
  const request = {
    _parsedUrl: { pathname: '/members/login' },
    method: 'POST',
    query: {},
    headers: {},
    rawHeaders: [],
  };
  const context = {
    getHandler: () => ({}),
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({ statusCode: 200 }),
    }),
  } as any;
  const model = { create: jest.fn() } as any;
  const unhandled = jest.fn();

  beforeEach(() => {
    model.create.mockReset().mockRejectedValue(new Error('db is down'));
    unhandled.mockReset();
    process.on('unhandledRejection', unhandled);
  });

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });

  const intercept = async (result: any) => {
    const interceptor = new AuditInterceptor(model);
    (interceptor as any).logger.error = jest.fn();
    return lastValueFrom(
      await interceptor.intercept(context, { handle: () => result }),
    );
  };

  it('do not break a successful request', async () => {
    expect(await intercept(of('ok'))).toBe('ok');
    expect(model.create).toHaveBeenCalled();
  });

  it('do not hide the error of a failed request', async () => {
    await expect(
      intercept(throwError(() => new Error('original'))),
    ).rejects.toThrow('original');
  });

  it('do not change the response of an unauthorized request', async () => {
    const secret = process.env.SECRET;
    process.env.SECRET = 'x'.repeat(32);
    process.env.TOKEN_HEADERS ??= '[]';
    const guard = new TowerAuthGuard(
      model,
      {} as any,
      {} as any,
      {} as any,
      { get: () => [] } as any,
    );
    (guard as any).logger.error = jest.fn();
    try {
      await expect(guard.canActivate(context)).rejects.toMatchObject({
        status: 401,
      });
    } finally {
      process.env.SECRET = secret;
    }
  });

  it('do not matter for other background tasks either', async () => {
    const logger = { error: jest.fn() } as any;
    runInBackground(logger, async () => {
      throw new Error('x');
    });
    await new Promise((resolve) => setTimeout(resolve, 130));
    expect(logger.error).toHaveBeenCalled();
  });
});
