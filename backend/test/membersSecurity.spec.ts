import { hashSync } from 'bcrypt';
import { ConfigurationsController } from '../src/modules/configurations/configurations.controller';
import { LoginLimiter } from '../src/modules/members/loginLimiter';
import { MembersService } from '../src/modules/members/members.service';

// Unit test: no database or running backend needed.
const tokens = { endSessions: jest.fn(), createAccessToken: jest.fn() };

const serviceFor = (member: any, model: any = {}) =>
  new MembersService(
    {
      findOne: () => ({ exec: async () => member }),
      findById: async () => member,
      find: async () => (member ? [member] : []),
      updateOne: jest.fn(),
      ...model,
    } as any,
    { find: async () => [] } as any,
    tokens as any,
  );

const memberWith = (password = hashSync('secret', 4)) =>
  ({
    id: 'id',
    username: 'user',
    type: 'local',
    groups: [],
    password,
    save: jest.fn(async function () {
      return this;
    }),
  }) as any;

const env = { ...process.env };
beforeEach(() => jest.clearAllMocks());
afterEach(() => {
  process.env = { ...env };
  jest.restoreAllMocks();
});

describe('login limit', () => {
  const login = (service, username: string, ip = '1.1.1.1', password = 'bad') =>
    service
      .login({ username, password }, false, undefined, ip)
      .then(() => 200)
      .catch((e) => e.status ?? e);

  it('rejects an unknown username with 401', async () => {
    expect(await login(serviceFor(null), 'nobody')).toBe(401);
  });

  it('limits failures from one address, also for different usernames', async () => {
    process.env.LOGIN_FAILURES_LIMIT = '3';
    const service = serviceFor(null);
    const statuses = [];
    for (const name of ['a', 'b', 'c', 'd']) {
      statuses.push(await login(service, name));
    }
    expect(statuses).toEqual([401, 401, 401, 429]);
    expect(await login(service, 'a', '2.2.2.2')).toBe(401);
  });

  it('does not count successful logins or limit users who already logged in', async () => {
    process.env.LOGIN_FAILURES_LIMIT = '1';
    const service = serviceFor(memberWith());
    expect(await login(service, 'user', '1.1.1.1', 'secret')).toBe(200);
    expect(await login(service, 'other')).toBe(401);
    expect(await login(service, 'other')).toBe(429);
    expect(await login(service, 'user', '1.1.1.1', 'secret')).toBe(200);
  });

  it('ends after 15 minutes and can be disabled', () => {
    process.env.LOGIN_FAILURES_LIMIT = '1';
    const limiter = new LoginLimiter();
    limiter.failure('ip');
    expect(() => limiter.check('ip', 'a')).toThrow();

    process.env.LOGIN_FAILURES_LIMIT = '0';
    expect(() => limiter.check('ip', 'a')).not.toThrow();

    process.env.LOGIN_FAILURES_LIMIT = '1';
    const now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now + 16 * 60 * 1000);
    expect(() => limiter.check('ip', 'a')).not.toThrow();
  });
});

describe('password change', () => {
  it.each(['upsert', 'replace', 'update'])(
    '%s saves the member, so that the password is hashed, and ends sessions',
    async (method) => {
      const member = memberWith();
      await serviceFor(member)[method]('id', { password: 'new' });
      expect(member.password).toBe('new');
      expect(member.save).toHaveBeenCalled();
      expect(tokens.endSessions).toHaveBeenCalledWith('id', undefined);
    },
  );

  it('keeps the session that changed the password', async () => {
    await serviceFor(memberWith()).upsert('id', { password: 'new' }, 'token');
    expect(tokens.endSessions).toHaveBeenCalledWith('id', 'token');
  });

  it.each([{ display: 'x' }, { password: 'secret' }])(
    'keeps all sessions when the password stays the same: %p',
    async (values) => {
      await serviceFor(memberWith()).upsert('id', values);
      expect(tokens.endSessions).not.toHaveBeenCalled();
    },
  );

  it('ends sessions when the old password was not hashed', async () => {
    await serviceFor(memberWith('plain')).upsert('id', { password: 'new' });
    expect(tokens.endSessions).toHaveBeenCalled();
  });
});

describe('startup', () => {
  it('saves members with a plain text password only', async () => {
    const plain = memberWith('plain');
    const hashed = memberWith();
    const find = jest
      .fn()
      .mockResolvedValueOnce([plain, hashed])
      .mockResolvedValue([hashed]);
    await serviceFor(null, { find, create: jest.fn() }).onModuleInit();
    expect(plain.save).toHaveBeenCalled();
    expect(hashed.save).not.toHaveBeenCalled();
  });

  const createdAdmin = async () => {
    const create = jest.fn();
    await serviceFor(null, { create }).checkIfAdminUserExists();
    return create.mock.calls[0][0];
  };

  it('creates admin with a random password and prints it', async () => {
    delete process.env.ADMIN_PASSWORD;
    const log = jest.spyOn(console, 'log').mockImplementation();
    const { password } = await createdAdmin();
    expect(password).toMatch(/^[\w-]{24}$/);
    expect(log).toHaveBeenCalledWith(expect.stringContaining(password));
  });

  it('creates admin with ADMIN_PASSWORD and does not print it', async () => {
    process.env.ADMIN_PASSWORD = 'from-env';
    const log = jest.spyOn(console, 'log').mockImplementation();
    expect((await createdAdmin()).password).toBe('from-env');
    expect(log).not.toHaveBeenCalled();
  });

  it('does not let anyone choose the encryption key', async () => {
    const getInitialized = jest.fn(async () => ({ booted: true }));
    const controller = new ConfigurationsController(
      { getInitialized } as any,
      {} as any,
    );
    delete process.env.ALLOW_HTTP_INITIALIZATION;
    await expect(controller.initialize('x'.repeat(32))).rejects.toMatchObject({
      status: 403,
    });
    expect(getInitialized).not.toHaveBeenCalled();

    process.env.ALLOW_HTTP_INITIALIZATION = 'true';
    await expect(controller.initialize('x'.repeat(32))).rejects.toMatchObject({
      status: 400,
    });
    expect(getInitialized).toHaveBeenCalled();
  });
});
