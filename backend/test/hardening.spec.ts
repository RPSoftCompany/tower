import { createCipheriv, randomBytes } from 'crypto';
import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { model, Types } from 'mongoose';
import { TowerAuthGuard } from '../src/auth/towerAuthGuard';
import {
  decryptIfEncrypted,
  decryptPassword,
  encryptIfPlain,
  encryptPassword,
} from '../src/helpers/encryptionHelper';
import { filterTranslator } from '../src/helpers/filterTranslator';
import { testUserRegExp } from '../src/helpers/regexHelper';
import { ConnectionSchema } from '../src/modules/connections/connections.schema';
import { VaultConnectionSchema } from '../src/modules/connections/VaultConnection.schema';
import { hookRequest } from '../src/modules/hooks/hookRequest';
import { MembersService } from '../src/modules/members/members.service';
import { V1Service } from '../src/modules/v1/v1.service';

// Unit test: no database or running backend needed.
const env = { ...process.env };
beforeEach(() => {
  process.env.SECRET = 'x'.repeat(32);
});
afterEach(() => {
  process.env = { ...env };
});

// The format of Tower < 3.8
const encryptOld = (text: string) => {
  const iv = randomBytes(16);
  const cipher = createCipheriv('aes-256-cbc', process.env.SECRET, iv);
  const reversed = iv.toString('hex').split('').reverse().join('');
  return `${reversed}:${cipher.update(text, 'utf8', 'hex')}${cipher.final('hex')}`;
};

describe('encryption', () => {
  it.each([
    ['old', encryptOld],
    ['new', encryptPassword],
  ])('reads the %s format', (_, encrypt) => {
    const encrypted = encrypt('secret ż');
    expect(encrypted).not.toContain('secret');
    expect(decryptPassword(encrypted)).toBe('secret ż');
    expect(encryptIfPlain(encrypted)).toBe(encrypted);
    expect(decryptIfEncrypted(encrypted)).toBe('secret ż');

    process.env.SECRET = 'y'.repeat(32);
    expect(decryptPassword(encrypted)).not.toBe('secret ż');
  });

  it('reads a value saved by Tower 3.7', () => {
    // Must never change
    expect(
      decryptPassword(
        'f88b43717eac6c832b03e5388cb63377:2c8128f9bd646608f7c9d81d1f0f58d6',
      ),
    ).toBe('from 3.7');
  });

  it('writes the new format, different each time', () => {
    expect(encryptPassword('x')).toMatch(/^v2:/);
    expect(encryptPassword('x')).not.toBe(encryptPassword('x'));
    expect(encryptPassword('')).toBe('');
  });

  it('detects a modified value', () => {
    const data = Buffer.from(encryptPassword('secret').slice(3), 'base64');
    data[data.length - 1] ^= 1;
    expect(decryptPassword(`v2:${data.toString('base64')}`)).toBe('');
  });

  it('does not encrypt or decrypt twice', () => {
    const encrypted = encryptIfPlain('secret');
    expect(encryptIfPlain(encrypted)).toBe(encrypted);
    expect(decryptIfEncrypted(decryptIfEncrypted(encrypted))).toBe('secret');
  });

  it.each(['abc:def', `${'a'.repeat(32)}:${'b'.repeat(32)}`, 'v2:x'])(
    'encrypts a plain text that looks encrypted: %s',
    (text) => {
      const encrypted = encryptIfPlain(text);
      expect(encrypted).not.toBe(text);
      expect(decryptPassword(encrypted)).toBe(text);
    },
  );

  it('does not remove a password that starts like an encrypted value', () => {
    expect(decryptIfEncrypted('v2:x')).toBe('v2:x');
  });
});

describe('regular expressions', () => {
  it('does not hang on a complex rule', () => {
    const start = Date.now();
    expect(() => testUserRegExp('^(a+)+$', 'a'.repeat(40) + '!')).toThrow(
      'too complex',
    );
    expect(Date.now() - start).toBeLessThan(3000);
  });

  it('tests rules', () => {
    expect(testUserRegExp('^a.c$', 'abc')).toBe(true);
    expect(testUserRegExp('^a.c$', 'abcd')).toBe(false);
    expect(testUserRegExp('^5$', 5)).toBe(true);
    expect(() => testUserRegExp('(', 'a')).toThrow('Invalid');
  });

  it.each([
    { name: { like: '(' } },
    { name: { ilike: 'a'.repeat(1001) } },
    { $where: 'while(true){}' },
    { or: [{ a: 1 }, { $expr: { $function: {} } }] },
  ])('rejects the filter %p', (where: any) => {
    expect(() => filterTranslator({ where })).toThrow(
      expect.objectContaining({ status: 400 }),
    );
  });

  it('keeps regular expressions and operators in filters', () => {
    expect(
      filterTranslator({
        where: { name: { like: '^(a|b)\\.' }, or: [{ v: { $gt: 1 } }] },
      } as any).where,
    ).toEqual({ name: /^(a|b)\./, $or: [{ v: { $gt: 1 } }] });
  });
});

describe('matching of URLs', () => {
  const match = async (template: string, url: string) => {
    const service = new V1Service(
      { find: async () => [{ url: template }] } as any,
      { find: async () => [{ name: 'Env' }, { name: 'App' }] } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
    let found;
    service.matchFirstConfiguration = (async (_, toUse) => {
      found = toUse;
      return {};
    }) as any;
    service.compileConfiguration = (async () => undefined) as any;
    await service.matchUrl([], url, undefined, {});
    return found.length > 0;
  };

  it.each([
    ['{App}/{Env}', '/v1/a/b', true],
    ['{App}/{Env}', '/v1/a/b/c', false],
    ['{App}/{Env}', '/x/v1/a/b', false],
    ['{App}.json', '/v1/a.json', true],
    ['{App}.json', '/v1/axjson', false],
    ['x(/{App}', '/v1/x(/a', true],
    ['{App}/{App}', '/v1/a/a', true],
  ])('%s and %s: %s', async (template, url, expected) => {
    expect(await match(template, url)).toBe(expected);
  });
});

describe('hooks', () => {
  let server: Server;
  let url: string;

  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === '/redirect') {
        res.writeHead(302, { location: 'http://169.254.169.254/' });
      }
      res.end('ok');
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    url = `http://localhost:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  it('can call other addresses', async () => {
    expect((await hookRequest({ url })).data).toBe('ok');
  });

  it.each([
    'http://169.254.169.254/',
    'http://2852039166/',
    'http://0xa9fea9fe/',
    'http://[::ffff:169.254.169.254]/',
    'http://[fe80::1]/',
    'http://[fd00:ec2::254]/',
  ])('cannot call %s', async (blocked) => {
    await expect(hookRequest({ url: blocked })).rejects.toThrow('not allowed');
  });

  it('cannot be redirected to a blocked address', async () => {
    await expect(hookRequest({ url: `${url}/redirect` })).rejects.toThrow(
      'not allowed',
    );
  });

  it('cannot use a name that resolves to a blocked address', async () => {
    const dns = jest.requireActual('dns');
    const spy = jest
      .spyOn(dns, 'lookup')
      .mockImplementation((_: any, options: any, callback: any) =>
        options.all
          ? callback(null, [{ address: '169.254.169.254', family: 4 }])
          : callback(null, '169.254.169.254', 4),
      );
    await expect(hookRequest({ url: 'http://evil.test/' })).rejects.toThrow(
      'not allowed',
    );
    spy.mockRestore();
  });

  it('can be limited to a list of hosts', async () => {
    process.env.HOOKS_ALLOWED_HOSTS = 'example.com, LOCALHOST';
    expect((await hookRequest({ url })).status).toBe(200);
    await expect(
      hookRequest({ url: url.replace('localhost', '127.0.0.1') }),
    ).rejects.toThrow('not allowed');
  });
});

describe('admin rights', () => {
  const roles = async (member: any) => {
    const guard = new TowerAuthGuard(
      {} as any,
      {} as any,
      {} as any,
      { findWithMongoFilter: async () => [] } as any,
      {} as any,
    );
    const request = { __userData: member };
    return (guard as any).validateRoles(request, [], member);
  };

  it('do not depend on the username', async () => {
    expect(await roles({ username: 'admin', groups: [] })).toBe(false);
    expect(await roles({ username: 'x', groups: [], isAdmin: true })).toBe(
      true,
    );
  });

  it('cannot be given with the API', async () => {
    const create = jest.fn();
    const service = new MembersService(
      { create, findById: async () => null } as any,
      { find: async () => [] } as any,
      {} as any,
    );
    await service.create({ username: 'x', isAdmin: true } as any);
    await service.upsert('id', { username: 'x', isAdmin: true } as any);
    expect(create.mock.calls.map(([el]) => el.isAdmin)).toEqual([false, false]);
  });

  it('are moved from the username to the flag', async () => {
    const updateOne = jest.fn();
    const create = jest.fn();
    const service = new MembersService(
      {
        findOne: ({ username }) => ({
          exec: async () => (username ? { _id: 1, username } : null),
        }),
        collection: { updateOne },
        create,
      } as any,
      { find: async () => [] } as any,
      {} as any,
    );
    await service.checkIfAdminUserExists();
    expect(updateOne).toHaveBeenCalledWith(
      { _id: 1 },
      { $set: { isAdmin: true } },
    );
    expect(create).not.toHaveBeenCalled();
  });
});

describe('tokens in URLs', () => {
  const call = async () => {
    const validateToken = jest.fn(async () => null);
    const guard = new TowerAuthGuard(
      { create: jest.fn() } as any,
      {} as any,
      {} as any,
      {} as any,
      { get: () => [] } as any,
    );
    (guard as any).validateToken = validateToken;
    process.env.TOKEN_HEADERS = '[]';
    const request = {
      query: { access_token: 't' },
      headers: {},
      rawHeaders: [],
      _parsedUrl: { pathname: '/x' },
    };
    await guard
      .canActivate({
        getHandler: () => ({}),
        switchToHttp: () => ({ getRequest: () => request }),
      } as any)
      .catch(() => undefined);
    return validateToken.mock.calls.length;
  };

  it('are ignored by default', async () => {
    delete process.env.ALLOW_QUERY_TOKEN;
    expect(await call()).toBe(0);
    process.env.ALLOW_QUERY_TOKEN = 'true';
    expect(await call()).toBe(1);
  });
});

describe('Vault tokens', () => {
  it('are encrypted, even if they are not changed', async () => {
    const connection = model('VaultTest', ConnectionSchema.clone());
    const Vault = connection.discriminator(
      'Vault',
      VaultConnectionSchema.clone(),
    );
    // Replaces the database
    const updateOne = jest.fn(async (..._: any[]) => ({ matchedCount: 1 }));
    (Vault.collection as any).updateOne = updateOne;

    const doc: any = Vault.hydrate({
      _id: new Types.ObjectId(),
      system: 'Vault',
      enabled: true,
      tokens: [{ base: 'Env', name: 'PROD', token: 'plain' }],
    });
    await doc.save();

    const [token] = updateOne.mock.calls[0][1].$set.tokens;
    expect(token).toMatchObject({ base: 'Env', name: 'PROD' });
    expect(token.token).not.toBe('plain');
    expect(decryptPassword(token.token)).toBe('plain');
  });
});
