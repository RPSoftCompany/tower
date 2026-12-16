import axios from 'axios';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { MembersService } from '../src/modules/members/members.service';
import { GroupsService } from '../src/modules/groups/groups.service';
import { beforeAllHelper } from './helpers/beforeAllHelper';

// What Tower authorizes is what it requests: a Vault of the test records every
// request, and a refused reference must not cause any
describe('References to secrets (e2e)', () => {
  const HOST = process.env.HOST ? process.env.HOST : 'localhost';
  const PORT = process.env.PORT ? process.env.PORT : '3000';
  const axiosHost = `http://${HOST}:${PORT}`;
  const scope = { RefProject: 'refs', RefEnvironment: 'dev' };
  const metadata = {
    '__metadata.RefProject': 'refs',
    '__metadata.RefEnvironment': 'dev',
  };
  const PROD_SECRET = 'fict-prod-secret-Tz81';
  const UNSAFE = [
    'secret/data/dev/../prod/db',
    'secret/data/dev/%2e%2e/prod/db',
    'secret/data/dev/..\\prod/db',
    'secret/data/dev/.\t./prod/db',
  ];

  const requested: string[] = [];
  const vault = http.createServer((req, res) => {
    requested.push(req.url);
    res.setHeader('Content-Type', 'application/json');
    const data = {
      '/v1/secret/data/dev': { db: 'dev-value' },
      '/v1/secret/data/prod': { db: PROD_SECRET },
    }[req.url];
    res.end(JSON.stringify(data ? { data: { data } } : {}));
  });

  let token = null;
  let membersService: MembersService;
  let groupsService: GroupsService;
  let userId: string;
  let groupId: string;
  let db: Connection;
  let savedVault: any;

  const request = (method: string, path: string, data?: any) =>
    axios({
      method,
      url: `${axiosHost}${path}`,
      data,
      headers: { Authorization: `Bearer ${token}` },
      validateStatus: () => true,
      transformResponse: (el) => el,
    });

  const latest = async (collection: string, filter: any) =>
    ((await db.collection(collection).findOne(filter)) as any)?.version ?? 0;

  const save = async (value: string) =>
    request('post', '/configurations', {
      ...scope,
      basedOnVersion: await latest('maxConfiguration', scope),
      variables: [{ name: 'db', value, type: 'Vault' }],
    });

  const saveConstant = async (value: string) =>
    request('post', '/constantVariables', {
      RefProject: 'refs',
      basedOnVersion: await latest('maxConstantVariable', {
        RefProject: 'refs',
      }),
      variables: [
        {
          name: 'shared',
          value,
          type: 'Vault',
          forced: true,
          addIfAbsent: true,
        },
      ],
    });

  const remove = async () => {
    for (const name of [
      'configuration',
      'maxConfiguration',
      'constantVariable',
      'maxConstantVariable',
    ]) {
      await db.collection(name).deleteMany({ RefProject: 'refs' });
    }
    await db
      .collection('baseConfiguration')
      .deleteMany({ name: /^Ref(Project|Environment)$/ });
    await db
      .collection('configurationModel')
      .deleteMany({ base: /^Ref(Project|Environment)$/ });
    await db.collection('restConfiguration').deleteMany({ url: /^refs-e2e/ });
  };

  beforeAll(async () => {
    await new Promise<void>((resolve) => vault.listen(0, '127.0.0.1', resolve));
    const all = await beforeAllHelper([], ['admin']);
    membersService = all.membersService;
    groupsService = all.groupsService;
    userId = all.userId;
    groupId = all.groupId;
    db = all.module.get(getConnectionToken());
    await remove();

    token = (
      await axios.post(`${axiosHost}/members/login`, {
        username: 'localTest',
        password: 'localTest',
      })
    ).data.id;

    for (const [name, value] of [
      ['RefProject', 'refs'],
      ['RefEnvironment', 'dev'],
    ]) {
      const base = await request('post', '/baseConfigurations', {
        name,
        sequenceNumber: 90,
        icon: 'TEST',
      });
      expect(base.status).toBe(201);
      const model = await request('post', '/configurationModels', {
        name: value,
        base: name,
        rules: [],
        restrictions: [],
        options: { hasRestrictions: false },
      });
      expect(model.status).toBe(201);
    }

    const endpoint = await request('post', '/restConfigurations', {
      url: 'refs-e2e/{RefProject}/{RefEnvironment}',
      sequenceNumber: 90,
      returnType: 'plain text',
      template: '{% for v in variables %}{{v.name}}={{v.value}};{% endfor %}',
    });
    expect(endpoint.status).toBe(201);

    savedVault = await db.collection('connection').findOne({ system: 'Vault' });
    const connection = await request('patch', '/connections', {
      _id: `${savedVault?._id}`,
      system: 'Vault',
      enabled: true,
      useGlobalToken: false,
      url: `http://127.0.0.1:${(vault.address() as AddressInfo).port}`,
      tokens: [
        {
          base: 'RefEnvironment',
          name: 'dev',
          token: 'fict-token',
          prefixes: ['secret/data/dev'],
        },
      ],
    });
    expect(connection.status).toBe(200);
  });

  beforeEach(() => {
    requested.length = 0;
  });

  afterAll(async () => {
    if (savedVault) {
      await db
        .collection('connection')
        .replaceOne({ system: 'Vault' }, savedVault);
    }
    await remove();
    await membersService.deleteUser(userId);
    await groupsService.remove(groupId);
    await new Promise((resolve) => vault.close(resolve));
  });

  const read = (query = '') => request('get', `/v1/refs-e2e/refs/dev${query}`);

  it('within the allowed paths are saved and read', async () => {
    const saved = await save('secret/data/dev/db');
    expect(saved.status).toBe(201);
    expect(requested).toEqual([]);

    const response = await read();
    expect(response.status).toBe(200);
    expect(response.data).toBe('db=dev-value;');
    expect(requested).toEqual(['/v1/secret/data/dev']);
  });

  // Saving is also how an import, a restored version and a promotion are saved
  it.each([...UNSAFE, 'secret/data/prod/db', 'secret/data/development/db'])(
    'are refused when saved: %j',
    async (value) => {
      const configuration = await save(value);
      expect(configuration.status).toBe(400);
      expect(configuration.data).toContain('Variable db');

      const constant = await saveConstant(value);
      expect(constant.status).toBe(400);
      expect(constant.data).toContain('Variable shared');
      expect(requested).toEqual([]);
    },
  );

  it.each([[['secret/data/dev/../']], [['']], [['secret/data/dev/*']]])(
    'cannot be limited by a scope that is not valid: %j',
    async (prefixes) => {
      const response = await request('patch', '/connections', {
        _id: 'vault',
        system: 'Vault',
        tokens: [{ base: 'RefEnvironment', name: 'dev', prefixes }],
      });
      expect(response.status).toBe(400);
      const stored: any = await db
        .collection('connection')
        .findOne({ system: 'Vault' });
      expect(stored.tokens[0].prefixes).toEqual(['secret/data/dev']);
    },
  );

  describe('saved before they were validated', () => {
    const store = async (value: string) => {
      for (const name of ['configuration', 'maxConfiguration']) {
        await db
          .collection(name)
          .updateMany(metadata, { $set: { 'variables.0.value': value } });
      }
    };

    it.each(UNSAFE)('are not requested: %j', async (value) => {
      await store(value);

      // The latest version, and one of the history
      for (const query of ['', '?version=1']) {
        const response = await read(query);
        expect(response.status).toBe(400);
        expect(response.data).toContain('Variable db has a reference');
        expect(response.data).not.toContain(PROD_SECRET);
      }

      const again = await request('post', '/executions/redeliver', {
        bases: scope,
      });
      expect(again.status).toBe(400);
      expect(requested).toEqual([]);

      // Still there, as saved
      const stored: any = await db
        .collection('configuration')
        .findOne(metadata);
      expect(stored.variables[0].value).toBe(value);
    });

    it('are not requested when they come from constants', async () => {
      await store('secret/data/dev/db');
      expect((await saveConstant('secret/data/dev/db')).status).toBe(201);
      expect((await read()).data).toContain('shared=dev-value');

      requested.length = 0;
      for (const name of ['constantVariable', 'maxConstantVariable']) {
        await db
          .collection(name)
          .updateMany(
            { RefProject: 'refs' },
            { $set: { 'variables.0.value': UNSAFE[0] } },
          );
      }
      const response = await read();
      expect(response.status).toBe(400);
      expect(response.data).toContain('Variable shared');
      // Not even the valid one of the same configuration
      expect(requested).toEqual([]);

      const audits = await db
        .collection('audit')
        .find({})
        .sort({ _id: -1 })
        .limit(60)
        .toArray();
      expect(JSON.stringify(audits)).not.toContain(PROD_SECRET);
    });
  });
});
