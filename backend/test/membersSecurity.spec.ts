import { hashPassword } from '../src/crypto/passwords';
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

let secretHash: string;
beforeAll(async () => {
  secretHash = await hashPassword('secret');
});

const memberWith = (password = secretHash) =>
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

  it('keeps the hash when the password stays the same', async () => {
    const member = memberWith();
    await serviceFor(member).upsert('id', { password: 'secret', display: 'x' });
    expect(member.password).toBe(secretHash);
    expect(member.display).toBe('x');
  });

  it('ends sessions when the stored value is not a hash', async () => {
    await serviceFor(memberWith('new')).upsert('id', { password: 'new' });
    expect(tokens.endSessions).toHaveBeenCalled();
  });

  it.each(['x'.repeat(1025), 'a\ud800', 5])(
    'refuses a password that cannot be hashed: %p',
    async (password) => {
      const member = memberWith();
      await expect(
        serviceFor(member).upsert('id', { password } as any),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        serviceFor(null, { create: jest.fn() }).create({ password } as any),
      ).rejects.toMatchObject({ status: 400 });
      expect(member.save).not.toHaveBeenCalled();
    },
  );
});

describe('startup', () => {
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

  it('refuses an ADMIN_PASSWORD that cannot be hashed', async () => {
    process.env.ADMIN_PASSWORD = 'x'.repeat(1025);
    await expect(
      serviceFor(null, { create: jest.fn() }).checkIfAdminUserExists(),
    ).rejects.toThrow('ADMIN_PASSWORD');
  });

  it('does not let anyone set keys over HTTP', () => {
    // Keys are provisioned with the server (TOWER_MASTER_KEY) only
    const prototype = ConfigurationsController.prototype as any;
    const paths = Object.getOwnPropertyNames(prototype)
      .map((name) => Reflect.getMetadata('path', prototype[name]))
      .filter((path) => path !== undefined);
    expect(paths).toContain('initialized');
    expect(paths).not.toContain('/initialize');
    expect(paths).not.toContain('initializationAllowed');
  });
});
