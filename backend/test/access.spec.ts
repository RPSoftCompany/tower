import { useTestKeys } from './testKeys';
import { model } from 'mongoose';
import { TowerAuthGuard } from '../src/auth/towerAuthGuard';
import {
  clearSessionCookie,
  getSessionToken,
  setSessionCookie,
} from '../src/auth/sessionCookie';
import {
  getHiddenModels,
  MODEL_VIEW_ROLE,
} from '../src/helpers/modelRestrictions';
import { ConfigurationsController } from '../src/modules/configurations/configurations.controller';
import { ConfigurationsService } from '../src/modules/configurations/configurations.service';
import { MemberSchema } from '../src/modules/members/member.schema';
import { MembersController } from '../src/modules/members/members.controller';
import { V1Service } from '../src/modules/v1/v1.service';

// Unit test: no database or running backend needed.
describe('restrictions of models', () => {
  const roles = ['PROD', 'v1.2', 'a.b.c'].map((name) => ({
    name: `configurationModel.Env.${name}.view`,
  }));

  it('work when the name contains dots', () => {
    expect(roles.every(({ name }) => MODEL_VIEW_ROLE.test(name))).toBe(true);
    expect(getHiddenModels(roles, [])).toEqual([
      { base: 'Env', name: 'PROD' },
      { base: 'Env', name: 'v1.2' },
      { base: 'Env', name: 'a.b.c' },
    ]);
    expect(
      getHiddenModels(roles, ['configurationModel.Env.v1.2.view']).map(
        (el) => el.name,
      ),
    ).toEqual(['PROD', 'a.b.c']);
    expect(getHiddenModels(roles, ['admin'])).toEqual([]);
  });

  it.each([
    'configurationModel.view',
    'configurationModel.Env.PROD.modify',
    'constantVariable.Env.PROD.modify',
  ])('are not created by the role %s', (role) => {
    expect(MODEL_VIEW_ROLE.test(role)).toBe(false);
  });

  it('are used by the search of variables, before fields are removed', async () => {
    const aggregate = jest.fn((_: any[]) => ({ exec: async () => [] }));
    const service: any = Object.create(ConfigurationsService.prototype);
    service.baseConfigurationModel = { find: async () => [{ name: 'Env' }] };
    service.rolesModel = { find: async () => roles };
    service.maxConfiguration = { aggregate };
    service.maxConstantVariable = { aggregate };

    await service.findVariable(['configuration.view'], {
      target: 'name',
      match: 'exact',
      text: 'x',
    });

    expect(aggregate).toHaveBeenCalledTimes(2);
    for (const [pipeline] of aggregate.mock.calls) {
      expect(pipeline[0]).toEqual({
        $match: { $nor: [{ Env: 'PROD' }, { Env: 'v1.2' }, { Env: 'a.b.c' }] },
      });
      expect(
        pipeline.some((stage: any) => stage.$addFields?.variables?.$map),
      ).toBe(false);
      expect(
        pipeline.find((stage: any) => stage.$project)?.$project.variables
          .$filter.cond,
      ).toEqual({
        $eq: ['$$variable.name', 'x'],
      });
      expect(pipeline[1]).toEqual({
        $match: { variables: { $elemMatch: { name: 'x' } } },
      });
    }
  });

  it('only converts values for value searches and keeps conversion in the variable predicate', async () => {
    const calls: any[] = [];
    const aggregate = jest.fn((pipeline: any[]) => {
      calls.push(pipeline);
      return { exec: async () => [] };
    });
    const service: any = Object.create(ConfigurationsService.prototype);
    service.baseConfigurationModel = { find: async () => [{ name: 'Env' }] };
    service.rolesModel = { find: async () => [] };
    service.maxConfiguration = { aggregate };
    service.maxConstantVariable = { aggregate };

    await service.findVariable(['admin'], {
      target: 'type',
      match: 'exact',
      text: 'string',
    });
    await service.findVariable(['admin'], {
      target: 'value',
      match: 'contains',
      text: 'needle',
    });

    const typePipeline = calls[0];
    const typeCondition = typePipeline.find((stage) => stage.$project)?.$project
      .variables.$filter.cond;
    expect(typeCondition).toEqual({ $eq: ['$$variable.type', 'string'] });
    expect(JSON.stringify(typeCondition)).not.toContain('$convert');
    expect(typePipeline[1]).toEqual({
      $match: { variables: { $elemMatch: { type: 'string' } } },
    });

    const valueCondition = calls[2].find((stage) => stage.$project)?.$project
      .variables.$filter.cond;
    expect(valueCondition.$cond.else.$let.vars.stringVariable).toHaveProperty(
      '$cond',
    );
    expect(JSON.stringify(valueCondition)).toContain('$convert');
    expect(JSON.stringify(valueCondition)).toContain('$$variable.value');
  });
});

it('promoting requires the modify role', () => {
  expect(
    Reflect.getMetadata(
      'roles',
      ConfigurationsController.prototype.promoteConfiguration,
    ),
  ).toContain('configuration.modify');
});

it('password hashes are not sent', () => {
  const Member = model('MemberTest', MemberSchema.clone());
  const member = new Member({ username: 'x', password: 'hash' } as any);
  const sent = JSON.parse(JSON.stringify([member]))[0];
  expect(sent.username).toBe('x');
  expect(sent).not.toHaveProperty('password');
  expect((member as any).password).toBe('hash');
});

describe('session of the UI', () => {
  const UI = { 'x-requested-with': 'Tower' };

  it('needs the header that other websites cannot send', () => {
    const cookie = 'a=1; tower_session=tok; b=2';
    expect(getSessionToken({ headers: { cookie, ...UI } } as any)).toBe('tok');
    expect(getSessionToken({ headers: { cookie } } as any)).toBeNull();
    expect(getSessionToken({ headers: UI } as any)).toBeNull();
    expect(
      getSessionToken({
        headers: { cookie: 'xtower_session=t', ...UI },
      } as any),
    ).toBeNull();
  });

  it('cookie cannot be read by scripts', () => {
    const cookie = jest.fn();
    const clearCookie = jest.fn();
    const protection = { httpOnly: true, sameSite: 'strict', secure: true };
    setSessionCookie({ cookie } as any, 'tok', 60, true);
    clearSessionCookie({ clearCookie } as any, true);
    expect(cookie.mock.calls[0][2]).toMatchObject({
      ...protection,
      maxAge: 60000,
    });
    expect(clearCookie.mock.calls[0][1]).toMatchObject(protection);
  });

  it.each([
    [UI, true],
    [{}, false],
  ])('login with headers %p', async (headers, ui) => {
    const controller = new MembersController(
      { login: async () => ({ id: 'tok', ttl: 60, userId: 'u' }) } as any,
      {} as any,
      {} as any,
    );
    const cookie = jest.fn();
    const setHeader = jest.fn();
    const output = await controller.login(
      { username: 'a', password: 'b' },
      'ip',
      { headers, secure: false } as any,
      { cookie, setHeader } as any,
    );
    expect(cookie).toHaveBeenCalledTimes(ui ? 1 : 0);
    // Never cached, with the token or without it
    expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(output.id).toBe(ui ? undefined : 'tok');
  });

  it.each([
    [{}, true, 'cookie'],
    [{ blocked: true }, false, 'cookie'],
    [{ temporaryBlocked: true }, false, 'cookie'],
    [{}, true, 'query'],
    [{ blocked: true }, false, 'query'],
    [{ temporaryBlocked: true }, false, 'query'],
  ])('of a user %p is accepted: %s, by %s', async (user, accepted, by) => {
    useTestKeys();
    process.env.ALLOW_QUERY_TOKEN = 'true';
    process.env.TOKEN_HEADERS = '[]';
    const guard = new TowerAuthGuard(
      { create: jest.fn() } as any,
      {
        verifyJWTToken: () => ({ nonce: 'n' }),
        validateToken: async () => ({
          _id: 'n',
          userId: { isAdmin: true, ...user },
        }),
      } as any,
      {} as any,
      {} as any,
      { get: () => [] } as any,
    );
    const request: any = {
      query: by === 'query' ? { access_token: 'tok' } : {},
      headers: by === 'query' ? {} : { ...UI, cookie: 'tower_session=tok' },
      rawHeaders: [],
      _parsedUrl: { pathname: '/x' },
    };
    const result = guard
      .canActivate({
        getHandler: () => ({}),
        switchToHttp: () => ({ getRequest: () => request }),
      } as any)
      .catch(() => false);
    expect(await result).toBe(accepted);
    // Needed by the logout
    expect(request.__accessToken).toBe('n');
  });
});

describe('version of a configuration', () => {
  const get = async (version?: any) => {
    const find = jest.fn(async () => [{ version: 2 }]);
    const findLatest = jest.fn(async () => ({ version: 5 }));
    const service = new V1Service(
      { find: async () => [{ url: '{Env}' }] } as any,
      { find: async () => [{ name: 'Env' }] } as any,
      { countDocuments: async () => 1 } as any,
      { find, findLatest } as any,
      {} as any,
      {} as any,
    );
    service.compileConfiguration = (async (_, configuration) =>
      configuration) as any;
    const output: any = await service.matchUrl(['r'], '/v1/PROD', undefined, {
      version,
    });
    return { output, find };
  };

  it('is the latest one by default', async () => {
    expect((await get()).output.version).toBe(5);
  });

  it('can be chosen', async () => {
    const { output, find } = await get('2');
    expect(output.version).toBe(2);
    expect(find).toHaveBeenCalledWith(
      ['r'],
      { where: { '__metadata.Env': 'PROD', version: 2 } },
      false,
    );
  });

  it.each(['abc', '-1', ['1', '2'], { $gt: '0' }])(
    'cannot be %p',
    async (version) => {
      await expect(get(version)).rejects.toMatchObject({ status: 400 });
    },
  );
});
