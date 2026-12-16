import { useTestKeys } from './testKeys';
import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { TowerAuthGuard } from '../src/auth/towerAuthGuard';
import {
  configurationContract,
  CONTRACTS,
  filterTranslator,
  prepareAggregateArray,
} from '../src/helpers/filterTranslator';
import { Types } from 'mongoose';
import { testUserRegExp } from '../src/helpers/regexHelper';
import { hookRequest } from '../src/modules/hooks/hookRequest';
import { MembersService } from '../src/modules/members/members.service';
import { V1Service } from '../src/modules/v1/v1.service';

// Unit test: no database or running backend needed.
const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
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
});

describe('filters', () => {
  const contract = configurationContract(['Env', 'App name']);
  const translate = (filter: any) => filterTranslator(filter, contract);

  it.each([
    [{ Env: { like: '(' } }],
    [{ Env: { ilike: 'a'.repeat(1001) } }],
    [{ Env: { $regex: '(' } }],
    [{ Env: { $regex: 'a'.repeat(1001) } }],
    // Operators that run code or compute
    [{ $where: 'while(true){}' }],
    [{ or: [{ Env: 'a' }, { $expr: { $function: {} } }] }],
    [{ $expr: { $eq: [{ $toInt: '$Env' }, 1] } }],
    [{ and: [{ $or: [{ $expr: true }] }] }],
    [{ $nor: [{ $nor: [{ $expr: true }] }] }],
    [{ variables: { $elemMatch: { $expr: true } } }],
    [{ variables: { $elemMatch: { name: { $expr: true } } } }],
    [{ Env: { $not: { $where: 'true' } } }],
    [{ Env: { $in: [{ $where: 'true' }] } }],
    [{ Env: { $eq: { $function: {} } } }],
    [{ $jsonSchema: {} }],
    [{ $text: { $search: 'a' } }],
    [{ $comment: 'a' }],
    [{ $unknown: 1 }],
    [{ Env: { $unknown: 1 } }],
    // Fields that are not of the contract, at any depth
    [{ unknown: 1 }],
    [{ 'variables.value': 'a' }],
    [{ variables: { $elemMatch: { name: 'a', value: 'b' } } }],
    [{ variables: { $elemMatch: { $or: [{ value: 'b' }] } } }],
    [{ variables: [{ name: 'a' }] }],
    [{ variables: { name: 'a' } }],
    [{ 'variables.0.value': 'a' }],
    [{ __metadata: { Env: 'a' } }],
    [{ '__metadata.Other': 'a' }],
    [{ or: [{ and: [{ 'createdBy.password': 'a' }] }] }],
    [{ constructor: 'a' }],
    [{ Env: { toString: 'a' } }],
    // Not conditions
    [{ or: [] }],
    [{ or: { Env: 'a' } }],
    [{ Env: {} }],
    [{ Env: [{ $gt: '' }] }],
    [{ version: { $mod: [0, 0] } }],
    [{ Env: { $options: 'i' } }],
    ['Env'],
    [['Env']],
  ])('refuse the condition %j', (where: any) => {
    expect(() => translate({ where })).toThrow(
      expect.objectContaining({ status: 400 }),
    );
  });

  it.each([
    ['admin'],
    [['admin']],
    [5],
    [{ order: 'variables ASC' }],
    [{ order: 'variables.value DESC' }],
    [{ order: 'unknown' }],
    [{ order: { version: { $meta: 'textScore' } } }],
    [{ order: ['version'] }],
    [{ fields: { unknown: true } }],
    [{ fields: { 'createdBy.password': true } }],
    [{ limit: -1 }],
    [{ limit: 1.5 }],
    [{ skip: { $gt: 0 } }],
  ])('refuse the filter %j', (filter: any) => {
    expect(() => translate(filter)).toThrow(
      expect.objectContaining({ status: 400 }),
    );
  });

  it('are refused when nested too deeply', () => {
    let where: any = { Env: 'a' };
    for (let i = 0; i < 50; i++) {
      where = { or: [where] };
    }
    expect(() => translate({ where })).toThrow('too deeply');
  });

  it('keep what the contract allows', () => {
    const id = new Types.ObjectId();
    expect(
      translate({
        where: {
          _id: id,
          Env: { like: '^(a|b)\\.' },
          '__metadata.App name': { $eq: null },
          version: { $gt: 1, $lte: 9 },
          variables: { $elemMatch: { name: 'a', type: { $in: ['text'] } } },
          or: [{ promoted: true }],
          and: [{ 'App name': 'x' }, { $nor: [{ 'variables.name': 'b' }] }],
        },
        order: 'App name DESC',
        limit: '5',
        skip: 0,
        fields: { variables: true, version: true, Env: false },
      }),
    ).toEqual({
      lookup: contract.lookup,
      where: {
        _id: id,
        Env: /^(a|b)\./,
        '__metadata.App name': { $eq: null },
        version: { $gt: 1, $lte: 9 },
        variables: { $elemMatch: { name: 'a', type: { $in: ['text'] } } },
        $and: [
          { $or: [{ promoted: true }] },
          {
            $and: [{ 'App name': 'x' }, { $nor: [{ 'variables.name': 'b' }] }],
          },
        ],
      },
      order: { 'App name': -1 },
      limit: 5,
      skip: undefined,
      fields: ['variables', 'version'],
    });
  });

  it('never name credentials', () => {
    for (const [name, el] of Object.entries(CONTRACTS)) {
      const all = [
        ...el.fields,
        ...((el as any).items ?? []),
        ...((el as any).returned ?? []),
      ];
      expect([
        name,
        all.filter(
          (field) =>
            /passw|secret|token$|credential|key$|subject/i.test(field) &&
            field !== 'hostKey',
        ),
      ]).toEqual([name, name === 'connection' ? ['useGlobalToken'] : []]);
    }
  });

  it('are evaluated after the restriction of the server', () => {
    const hidden = { $nor: [{ Env: 'prod' }] };
    const stages = prepareAggregateArray(hidden, {
      lookup: contract.lookup,
      where: {
        Env: 'prod',
        comment: 'c',
        version: { $gt: 1 },
        $or: [{ Env: 'x' }],
      },
      order: { version: -1 },
      skip: 1,
      limit: 2,
    });
    expect(stages).toEqual([
      // Only equality of what identifies a record is together with it
      { $match: { $and: [{ Env: 'prod' }, hidden] } },
      { $limit: Number.MAX_SAFE_INTEGER },
      {
        $match: { comment: 'c', version: { $gt: 1 }, $or: [{ Env: 'x' }] },
      },
      { $sort: { version: -1 } },
      { $skip: 1 },
      { $limit: 2 },
    ]);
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

  it('sends its headers only to its own server', async () => {
    const received: any[] = [];
    const other = createServer((req, res) => {
      received.push(req.headers);
      res.end('ok');
    });
    await new Promise<void>((resolve) => other.listen(0, resolve));
    const same = createServer((req, res) => {
      if (req.url === '/end') {
        received.push(req.headers);
        return res.end('ok');
      }
      res.writeHead(307, {
        location:
          req.url === '/same'
            ? '/end'
            : `http://localhost:${(other.address() as AddressInfo).port}/`,
      });
      res.end();
    });
    await new Promise<void>((resolve) => same.listen(0, resolve));
    const start = `http://localhost:${(same.address() as AddressInfo).port}`;
    const headers = { 'X-Token': 'fict', 'Content-Type': 'text/plain' };
    try {
      for (const path of ['/same', '/other']) {
        await hookRequest({
          url: `${start}${path}`,
          method: 'POST',
          data: 'body',
          headers,
        });
      }
    } finally {
      other.close();
      same.close();
    }

    expect(received.map((el) => el['x-token'])).toEqual(['fict', undefined]);
    expect(received[1]['content-type']).toBe('text/plain');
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
  beforeAll(() => {
    useTestKeys();
  });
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
