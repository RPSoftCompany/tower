import * as http from 'http';
import axios from 'axios';
import { MembersService } from '../src/modules/members/members.service';
import { GroupsService } from '../src/modules/groups/groups.service';
import { beforeAllHelper } from './helpers/beforeAllHelper';
import { BaseConfigurationsModule } from '../src/modules/base-configurations/base-configurations.module';
import { BaseConfigurationsService } from '../src/modules/base-configurations/base-configurations.service';
import { ConfigurationModelsModule } from '../src/modules/configuration-models/configuration-models.module';
import { ConfigurationModelsService } from '../src/modules/configuration-models/configuration-models.service';
import { RolesModule } from '../src/modules/roles/roles.module';
import { RolesService } from '../src/modules/roles/roles.service';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection, Types } from 'mongoose';
import { encryptCredential, encryptHeader } from '../src/crypto/secrets';
import { useServerKeys } from './testKeys';

// Records of deliveries, their views and redelivery, through the API. The
// cluster refuses connections, so every delivery fails, quickly.
describe('Deliveries of configurations (e2e)', () => {
  const HOST = process.env.HOST ? process.env.HOST : 'localhost';
  const PORT = process.env.PORT ? process.env.PORT : '3000';
  const axiosHost = `http://${HOST}:${PORT}`;

  let token = null;
  let membersService: MembersService;
  let groupsService: GroupsService;
  let userId: string;
  let groupId: string;
  let bases: BaseConfigurationsService;
  let models: ConfigurationModelsService;
  let roles: RolesService;
  let db: Connection;
  const roleIds: string[] = [];
  const connectionId = new Types.ObjectId();

  const request = (method: 'get' | 'post', path: string, body?: any) =>
    axios.request({
      method,
      url: `${axiosHost}${path}`,
      data: body,
      headers: { Authorization: `Bearer ${token}` },
      validateStatus: () => true,
    });

  const removeSaved = async () => {
    const scope = {
      $or: [
        { Project: { $in: ['shop', 'vault'] } },
        { 'bases.Project': { $in: ['shop', 'vault'] } },
      ],
    };
    for (const name of [
      'configuration',
      'maxConfiguration',
      'constantVariable',
      'maxConstantVariable',
      'execution',
    ]) {
      await db.collection(name).deleteMany(scope);
    }
    await db.collection('connection').deleteOne({ _id: connectionId });
  };

  // Until no delivery of the project is pending or running
  const settled = async () => {
    for (let i = 0; i < 200; i++) {
      const open = await db.collection('execution').countDocuments({
        'bases.Project': { $in: ['shop', 'vault'] },
        outcome: { $in: ['pending', 'running'] },
      });
      if (open === 0) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('Deliveries did not end in time');
  };

  const save = (Project: string, basedOnVersion: number) =>
    request('post', '/configurations', {
      Project,
      Environment: 'dev',
      basedOnVersion,
      variables: [{ name: 'color', value: 'blue', type: 'string' }],
    });

  beforeAll(async () => {
    const all = await beforeAllHelper(
      [BaseConfigurationsModule, ConfigurationModelsModule, RolesModule],
      [
        'configurationModel.view',
        'configuration.view',
        'configuration.modify',
        'constantVariable.view',
        'constantVariable.modify',
      ],
    );
    membersService = all.membersService;
    groupsService = all.groupsService;
    userId = all.userId;
    groupId = all.groupId;
    bases = all.module.get(BaseConfigurationsService);
    models = all.module.get(ConfigurationModelsService);
    roles = all.module.get(RolesService);
    db = all.module.get(getConnectionToken());
    await removeSaved();

    for (const base of await bases.findAll()) {
      await bases.remove(base._id.toString());
    }
    await bases.create({ name: 'Project', sequenceNumber: 0, icon: 'TEST' });
    await bases.create({ name: 'Environment', sequenceNumber: 1, icon: 'T' });
    for (const [base, name] of [
      ['Project', 'shop'],
      ['Project', 'vault'],
      ['Environment', 'dev'],
    ]) {
      await models.create({
        name,
        base,
        rules: [],
        restrictions: [],
        options: { hasRestrictions: false },
      });
    }
    // The user may not see the vault project
    roleIds.push(
      (
        (await roles.create({
          name: 'configurationModel.Project.vault.view',
        })) as any
      )._id.toString(),
    );

    // Encrypted as the backend does, with its keys
    await useServerKeys();
    const cluster = {
      _id: connectionId,
      system: 'KubernetesConnection',
      url: 'http://127.0.0.1:1',
    };
    await db.collection('connection').insertOne({
      ...cluster,
      enabled: true,
      namespace: 'shop',
      token: encryptCredential(cluster, 'token', 'test-cluster-token'),
      items: [
        {
          Project: null,
          Environment: 'dev',
          __mode__: 'Full',
          __secretName__: 'settings',
        },
      ],
    });

    const login = await axios.post(`${axiosHost}/members/login`, {
      username: 'localTest',
      password: 'localTest',
    });
    token = login.data.id;
  });

  afterAll(async () => {
    await removeSaved();
    await membersService.deleteUser(userId);
    await groupsService.remove(groupId);
    for (const id of roleIds) {
      await roles.remove(id);
    }
    for (const model of await models.find(['admin'])) {
      await models.remove(['admin'], (model as any)._id.toString());
    }
    for (const base of await bases.findAll()) {
      await bases.remove(base._id.toString());
    }
  });

  it('are recorded when a configuration is saved, and run in the background', async () => {
    const response = await save('shop', 0);

    expect(response.status).toBe(201);
    expect(response.data.__delivery).toHaveLength(1);
    const [started] = response.data.__delivery;
    expect(started).toMatchObject({
      trigger: 'configuration',
      integration: 'KubernetesConnection',
      destination: 'shop/settings',
      version: 1,
      revision: expect.stringMatching(/^1\.\d+$/),
      bases: { Project: 'shop', Environment: 'dev' },
      outcome: 'pending',
      sequence: expect.any(Number),
    });
    expect(started.instance).toBeUndefined();

    await settled();
    const list = await request(
      'get',
      `/executions?filter=${JSON.stringify({ where: { 'bases.Project': 'shop' } })}`,
    );
    expect(list.status).toBe(200);
    expect(list.data).toHaveLength(1);
    expect(list.data[0]).toMatchObject({
      _id: started._id,
      outcome: 'failed',
      error: 'Could not connect (ECONNREFUSED)',
      user: 'localTest',
    });
    expect(list.data[0].startedAt).toBeDefined();
    expect(list.data[0].endedAt).toBeDefined();
    expect(JSON.stringify(list.data)).not.toContain('test-cluster-token');
    expect(JSON.stringify(list.data)).not.toContain('blue');
  });

  it('show the destinations of a configuration, with their latest delivery', async () => {
    const response = await request(
      'get',
      `/executions/destinations?bases=${JSON.stringify({ Project: 'shop', Environment: 'dev' })}`,
    );

    expect(response.status).toBe(200);
    expect(response.data.configuration).toMatchObject({
      version: 1,
      revision: expect.stringMatching(/^1\.\d+$/),
    });
    expect(response.data.destinations).toHaveLength(1);
    expect(response.data.destinations[0]).toMatchObject({
      integration: 'KubernetesConnection',
      destination: 'shop/settings',
      latest: { outcome: 'failed', version: 1 },
      lastSuccess: null,
    });
  });

  it('can be started again, to one destination or all, without a new version', async () => {
    const destinations = await request(
      'get',
      `/executions/destinations?bases=${JSON.stringify({ Project: 'shop', Environment: 'dev' })}`,
    );
    const { destinationKey } = destinations.data.destinations[0];

    let response = await request('post', '/executions/redeliver', {
      bases: { Project: 'shop', Environment: 'dev' },
      destinationKey,
    });
    expect(response.status).toBe(201);
    expect(response.data).toHaveLength(1);
    expect(response.data[0]).toMatchObject({
      trigger: 'redelivery',
      version: 1,
      outcome: 'pending',
    });

    response = await request('post', '/executions/redeliver', {
      bases: { Project: 'shop', Environment: 'dev' },
    });
    expect(response.status).toBe(201);
    expect(response.data).toHaveLength(1);

    response = await request('post', '/executions/redeliver', {
      bases: { Project: 'shop', Environment: 'dev' },
      destinationKey: 'another',
    });
    expect(response.status).toBe(400);

    await settled();
    // Earlier records stay; the sequence of the destination keeps growing
    const records = await db
      .collection('execution')
      .find({ 'bases.Project': 'shop' })
      .sort({ sequence: 1 })
      .toArray();
    expect(records.map((el) => el.trigger)).toEqual([
      'configuration',
      'redelivery',
      'redelivery',
    ]);
    // Delivered again, as the first time: the cluster cannot be reached
    expect(
      records.map((el) => [el.trigger, el.outcome, el.error, el.version]),
    ).toEqual([
      ['configuration', 'failed', 'Could not connect (ECONNREFUSED)', 1],
      ['redelivery', 'failed', 'Could not connect (ECONNREFUSED)', 1],
      ['redelivery', 'failed', 'Could not connect (ECONNREFUSED)', 1],
    ]);
    expect(new Set(records.map((el) => el.configurationId)).size).toBe(1);
    expect(
      await db.collection('configuration').countDocuments({ Project: 'shop' }),
    ).toBe(1);
    const count = await request(
      'get',
      `/executions/count?filter=${JSON.stringify({ where: { 'bases.Project': 'shop' } })}`,
    );
    expect(count.data).toEqual({ count: 3 });
  });

  it('of configurations the user cannot see are not shown', async () => {
    // Saved by an admin directly: the user cannot see the vault project
    await db.collection('execution').insertOne({
      correlationId: 'test',
      trigger: 'configuration',
      integration: 'KubernetesConnection',
      connectionId: `${connectionId}`,
      definition: 1,
      destination: 'shop/settings',
      configurationId: `${new Types.ObjectId()}`,
      version: 1,
      bases: { Project: 'vault', Environment: 'dev' },
      outcome: 'failed',
      createdAt: new Date(),
    });

    const list = await request(
      'get',
      `/executions?filter=${JSON.stringify({ where: { 'bases.Project': 'vault' } })}`,
    );
    expect(list.status).toBe(200);
    expect(list.data).toEqual([]);

    const destinations = await request(
      'get',
      `/executions/destinations?bases=${JSON.stringify({ Project: 'vault', Environment: 'dev' })}`,
    );
    expect(destinations.status).toBe(403);

    const again = await request('post', '/executions/redeliver', {
      bases: { Project: 'vault', Environment: 'dev' },
    });
    expect(again.status).toBe(403);
  });

  it('cannot be started again for a configuration that does not exist', async () => {
    const response = await request('post', '/executions/redeliver', {
      bases: { Project: 'shop', Environment: null },
    });
    expect(response.status).toBe(404);
  });

  it('are started for the saved versions when constant variables change', async () => {
    const latest = await db
      .collection('maxConfiguration')
      .findOne({ Project: 'shop', Environment: 'dev' });
    const saved = await save('shop', latest?.version ?? 0);
    expect(saved.status).toBe(201);
    await settled();

    const constants = await db
      .collection('maxConstantVariable')
      .findOne({ Project: 'shop' });
    const response = await request('post', '/constantVariables', {
      Project: 'shop',
      basedOnVersion: constants?.version ?? 0,
      variables: [
        {
          name: 'region',
          value: 'eu',
          type: 'string',
          forced: false,
          addIfAbsent: true,
        },
      ],
    });
    expect(response.status).toBe(201);

    // Started in the background, after the answer
    const started = { trigger: 'constantVariables', 'bases.Project': 'shop' };
    for (let i = 0; i < 100; i++) {
      if ((await db.collection('execution').countDocuments(started)) > 0) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    // The record of the configuration, not of its latest version's copy
    const records = await db.collection('execution').find(started).toArray();
    expect(records.length).toBeGreaterThan(0);
    for (const record of records) {
      expect(record.configurationId).toBe(`${saved.data._id}`);
      expect(record.version).toBe(saved.data.version);
    }

    await settled();
    const ended = await db
      .collection('execution')
      .find({ trigger: 'constantVariables', 'bases.Project': 'shop' })
      .toArray();
    for (const record of ended) {
      // The cluster cannot be reached: it got as far as trying
      expect(record.error).not.toBe('The configuration no longer exists');
      expect(record.error).toMatch(/connect/i);
    }

    // Inherited by the configurations of the next tests otherwise
    for (const name of ['constantVariable', 'maxConstantVariable']) {
      await db.collection(name).deleteMany({ Project: 'shop' });
    }
  });

  it('call afterCreate Hooks of configurations through the queue, with their record', async () => {
    const received: any[] = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        received.push({ headers: req.headers, body });
        res.end('ok');
      });
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    const url = `http://127.0.0.1:${(server.address() as any).port}/hook`;
    const hooks = db.collection('hook');
    const filter = { model: 'Configuration', method: 'afterCreate' };

    try {
      const event = await hooks.findOne(filter);
      await hooks.updateOne(filter, {
        $push: {
          hooks: {
            _id: 'deliveries-hook',
            method: 'POST',
            url,
            template: '{{ variables | json }}',
            payload: 'nonSensitive',
            headers: [
              {
                name: 'Authorization',
                sensitive: true,
                value: encryptHeader(
                  {
                    hookId: `${event._id}`,
                    hookObjectId: 'deliveries-hook',
                    url,
                  },
                  'Authorization',
                  'Bearer hook-token',
                ),
              },
            ],
          },
        } as any,
      });

      const latest = await db
        .collection('maxConfiguration')
        .findOne({ Project: 'shop', Environment: 'dev' });
      const response = await request('post', '/configurations', {
        Project: 'shop',
        Environment: 'dev',
        basedOnVersion: latest?.version ?? 0,
        variables: [
          { name: 'color', value: 'green', type: 'string' },
          { name: 'db', value: 'hook-password', type: 'password' },
        ],
      });
      expect(response.status).toBe(201);
      const hook = response.data.__delivery.find(
        (el) => el.integration === 'Hook',
      );
      expect(hook).toMatchObject({
        destination: `POST ${url}`,
        destinationKey: JSON.stringify(['hook', 'POST', url]),
        outcome: 'pending',
      });

      await settled();
      const [record] = (
        await request(
          'get',
          `/executions?filter=${JSON.stringify({ where: { _id: hook._id } })}`,
        )
      ).data;
      expect(record.outcome).toBe('succeeded');

      expect(received).toHaveLength(1);
      expect(received[0].headers.authorization).toBe('Bearer hook-token');
      expect(JSON.parse(received[0].body)).toEqual([
        { name: 'color', value: 'green', type: 'string' },
      ]);
    } finally {
      await hooks.updateOne(filter, {
        $pull: { hooks: { _id: 'deliveries-hook' } } as any,
      });
      server.close();
    }
  });

  it('never show values that a destination repeats in its error', async () => {
    const values = ['leaked-text-5d2c', 'leaked-password-88e1', '740318265'];
    const received: string[] = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        if (req.method === 'GET') {
          return res.end('{}');
        }
        received.push(body);
        res.writeHead(422, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: `invalid data: ${body}` }));
      });
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    const url = `http://127.0.0.1:${(server.address() as any).port}`;
    const hooks = db.collection('hook');
    const hook = {
      _id: 'leaking-hook',
      method: 'POST',
      url: `${url}/hook`,
      template: '{{ variables | json }}',
      payload: 'all',
      headers: [],
    };
    const event = (method: string) => ({ model: 'Configuration', method });
    const cluster = {
      _id: new Types.ObjectId(),
      system: 'KubernetesConnection',
      url,
    };
    const saveValues = async () => {
      const latest = await db
        .collection('maxConfiguration')
        .findOne({ Project: 'shop', Environment: 'dev' });
      return request('post', '/configurations', {
        Project: 'shop',
        Environment: 'dev',
        basedOnVersion: latest?.version ?? 0,
        variables: [
          { name: 'text', value: values[0], type: 'string' },
          { name: 'password', value: values[1], type: 'password' },
          { name: 'number', value: Number(values[2]), type: 'number' },
        ],
      });
    };
    const expectNoValues = (data: unknown) => {
      const text = JSON.stringify(data);
      expect(values.filter((el) => text.includes(el))).toEqual([]);
    };

    try {
      await db.collection('connection').insertOne({
        ...cluster,
        enabled: true,
        namespace: 'leaks',
        token: encryptCredential(cluster, 'token', 'test-cluster-token'),
        items: [
          {
            Project: null,
            Environment: 'dev',
            __mode__: 'Full',
            __secretName__: 'settings',
          },
        ],
      });
      await hooks.updateOne(event('afterCreate'), {
        $push: { hooks: hook } as any,
      });

      const saved = await saveValues();
      expect(saved.status).toBe(201);
      await settled();

      const { correlationId } = saved.data.__delivery[0];
      const records = await db
        .collection('execution')
        .find({ correlationId, connectionId: { $ne: `${connectionId}` } })
        .toArray();
      expect(records.map((el) => el.integration).sort()).toEqual([
        'Hook',
        'KubernetesConnection',
      ]);
      for (const record of records) {
        expect(record.outcome).toBe('failed');
        expect(record.error).toBe('Rejected with 422 (Unprocessable Entity)');
      }
      expectNoValues(records);
      // They were sent
      for (const body of received) {
        for (const value of values) {
          expect(body).toContain(value);
        }
      }
      expect(received).toHaveLength(2);

      const list = await request(
        'get',
        `/executions?filter=${JSON.stringify({ where: { 'bases.Project': 'shop' } })}`,
      );
      expect(list.data.length).toBeGreaterThan(1);
      expectNoValues(list.data);

      // A Hook before saving refuses it, in the answer
      await hooks.updateOne(event('beforeCreate'), {
        $push: { hooks: hook } as any,
      });
      const refused = await saveValues();
      expect(refused.status).toBe(400);
      expect(refused.data.message).toBe(
        'Error executing Configuration beforeCreate hook: Rejected with 422 (Unprocessable Entity)',
      );
      expectNoValues(refused.data);
      // Not in the errors of the audit log either
      expectNoValues(
        await db
          .collection('audit')
          .find({ errorDescription: { $ne: null } })
          .project({ errorDescription: 1 })
          .toArray(),
      );
    } finally {
      for (const method of ['afterCreate', 'beforeCreate']) {
        await hooks.updateOne(event(method), {
          $pull: { hooks: { _id: 'leaking-hook' } } as any,
        });
      }
      await db.collection('connection').deleteOne({ _id: cluster._id });
      server.close();
    }
  });
});
