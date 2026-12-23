import axios from 'axios';
import { readFile } from 'fs/promises';
import http from 'http';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection, mongo } from 'mongoose';
import { MembersService } from '../src/modules/members/members.service';
import { GroupsService } from '../src/modules/groups/groups.service';
import { beforeAllHelper } from './helpers/beforeAllHelper';
import { BaseConfigurationsModule } from '../src/modules/base-configurations/base-configurations.module';
import { BaseConfigurationsService } from '../src/modules/base-configurations/base-configurations.service';

/**
 * Secrets that cannot be decrypted (docs/cryptography-4.0.md, section 10):
 * nothing is served, delivered or sent in their place.
 */
describe('Secrets that cannot be decrypted (e2e)', () => {
  const HOST = process.env.HOST ? process.env.HOST : 'localhost';
  const PORT = process.env.PORT ? process.env.PORT : '3000';
  const url = `http://${HOST}:${PORT}`;

  let membersService: MembersService;
  let groupsService: GroupsService;
  let bases: BaseConfigurationsService;
  let db: Connection;
  let userId: string;
  let groupId: string;
  let token: string;
  let hookServer: http.Server;
  let restId: string;
  let clusterId: string;
  const received: http.IncomingHttpHeaders[] = [];
  const AT = { Project: 'unread', Environment: 'unreaddev' };

  const request = (method: string, path: string, data?: unknown) =>
    axios.request({
      method,
      url: `${url}${path}`,
      data,
      headers: { Authorization: `Bearer ${token}` },
      validateStatus: () => true,
    });

  // Another value of the same length: no longer authenticates
  const corrupt = (value: string) =>
    `${value.slice(0, -4)}${value.endsWith('AAAA') ? 'BBBB' : 'AAAA'}`;

  const settled = async () => {
    for (let i = 0; i < 200; i++) {
      const open = await db.collection('execution').countDocuments({
        'bases.Project': 'unread',
        outcome: { $in: ['pending', 'running'] },
      });
      if (open === 0) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('Deliveries did not end in time');
  };

  const latestRecords = async (integration: string) =>
    db
      .collection('execution')
      .find({ 'bases.Project': 'unread', integration })
      .sort({ sequence: -1 })
      .toArray();

  const removeSaved = async () => {
    for (const name of ['configuration', 'maxConfiguration', 'execution']) {
      await db.collection(name).deleteMany({
        $or: [{ Project: 'unread' }, { 'bases.Project': 'unread' }],
      });
    }
    await db.collection('configurationModel').deleteMany({ name: /^unread/ });
    await db
      .collection('hook')
      .updateMany({}, { $pull: { hooks: { _id: 'unread-hook' } } } as any);
  };

  beforeAll(async () => {
    const all = await beforeAllHelper([BaseConfigurationsModule]);
    membersService = all.membersService;
    groupsService = all.groupsService;
    userId = all.userId;
    groupId = all.groupId;
    bases = all.module.get(BaseConfigurationsService);
    db = all.module.get(getConnectionToken());
    await removeSaved();
    for (const base of await bases.findAll()) {
      await bases.remove(base._id.toString());
    }
    await bases.create({ name: 'Project', sequenceNumber: 0, icon: 'T' });
    await bases.create({ name: 'Environment', sequenceNumber: 1, icon: 'T' });

    hookServer = http.createServer((req, res) => {
      received.push(req.headers);
      req.resume();
      req.on('end', () => res.end('ok'));
    });
    await new Promise<void>((resolve) =>
      hookServer.listen(0, '127.0.0.1', resolve),
    );

    token = (
      await axios.post(`${url}/members/login`, {
        username: 'localTest',
        password: 'localTest',
      })
    ).data.id;

    for (const [base, name] of [
      ['Project', 'unread'],
      ['Environment', 'unreaddev'],
    ]) {
      await request('post', '/configurationModels', {
        base,
        name,
        rules: [],
        restrictions: [],
        options: { hasRestrictions: false, forceComment: false },
      });
    }
    clusterId = (
      await request('patch', '/connections', {
        system: 'KubernetesConnection',
        enabled: true,
        url: 'http://127.0.0.1:1',
        namespace: 'unread',
        token: 'unread-cluster-token',
        items: [
          {
            Project: 'unread',
            Environment: null,
            __mode__: 'Full',
            __secretName__: 'unread',
          },
        ],
      })
    ).data._id;
    const [hook] = (
      await request(
        'get',
        `/hooks?filter=${encodeURIComponent(
          JSON.stringify({
            where: { model: 'Configuration', method: 'afterCreate' },
          }),
        )}`,
      )
    ).data;
    await request('post', `/hooks/${hook._id}/hookObject`, {
      _id: 'unread-hook',
      url: `http://127.0.0.1:${(hookServer.address() as any).port}/hook`,
      template: '{}',
      method: 'POST',
      payload: 'all',
      headers: [
        { name: 'Authorization', value: 'unread-header', sensitive: true },
      ],
    });
    restId = (
      await request('post', '/restConfigurations', {
        url: '{Project}/{Environment}',
        template: '{% for v in variables %}{{v.name}}={{v.value}};{% endfor %}',
        returnType: 'plain text',
        sequenceNumber: 98,
      })
    ).data._id;

    const saved = await request('post', '/configurations', {
      ...AT,
      basedOnVersion: 0,
      variables: [
        { name: 'DB', type: 'password', value: 'unread-password' },
        { name: 'S', type: 'string', value: 'plain-value' },
      ],
    });
    expect(saved.status).toBe(201);
    await settled();
    expect(received).toHaveLength(1);

    // The password of the version and of the latest version
    for (const name of ['configuration', 'maxConfiguration']) {
      const doc = await db.collection(name).findOne(AT);
      await db
        .collection(name)
        .updateOne(
          { _id: doc._id },
          { $set: { 'variables.0.value': corrupt(doc.variables[0].value) } },
        );
    }
  });

  afterAll(async () => {
    await removeSaved();
    await db
      .collection('connection')
      .deleteOne({ _id: new mongo.ObjectId(clusterId) });
    await db
      .collection('restConfiguration')
      .deleteOne({ _id: new mongo.ObjectId(restId) });
    await membersService.deleteUser(userId);
    await groupsService.remove(groupId);
    for (const base of await bases.findAll()) {
      await bases.remove(base._id.toString());
    }
    await new Promise((resolve) => hookServer.close(resolve));
  });

  it('serves nothing of a configuration with one', async () => {
    const response = await request('get', '/v1/unread/unreaddev');
    expect(response.status).toBe(500);
    expect(JSON.stringify(response.data)).not.toContain('plain-value');
    expect(response.data.message).toBe('Internal Server Error');
  });

  it('refuses to deliver a configuration with one', async () => {
    const response = await request('post', '/executions/redeliver', {
      bases: AT,
    });
    expect(response.status).toBe(201);
    await settled();
    for (const integration of ['KubernetesConnection', 'Hook']) {
      const [latest] = await latestRecords(integration);
      expect(latest).toMatchObject({
        trigger: 'redelivery',
        outcome: 'refused',
        error: 'a secret could not be decrypted',
      });
    }
    // The Hook was not called
    expect(received).toHaveLength(1);
  });

  it('does not call a Hook whose sensitive header is one', async () => {
    const hook = await db
      .collection('hook')
      .findOne({ 'hooks._id': 'unread-hook' });
    const index = hook.hooks.findIndex((el) => el._id === 'unread-hook');
    await db.collection('hook').updateOne(
      { _id: hook._id },
      {
        $set: {
          [`hooks.${index}.headers.0.value`]: corrupt(
            hook.hooks[index].headers[0].value,
          ),
        },
      },
    );

    const saved = await request('post', '/configurations', {
      ...AT,
      basedOnVersion: 1,
      variables: [
        { name: 'DB', type: 'password', value: 'unread-password-2' },
        { name: 'S', type: 'string', value: 'plain-value' },
      ],
    });
    expect(saved.status).toBe(201);
    await settled();
    expect(received).toHaveLength(1);
    const [record] = await latestRecords('Hook');
    expect(record).toMatchObject({
      trigger: 'configuration',
      outcome: 'refused',
      error: 'a secret could not be decrypted',
    });

    if (process.env.TOWER_LOG_FILE) {
      const log = await readFile(process.env.TOWER_LOG_FILE, 'utf8');
      expect(log).toMatch(/Authorization/);
      expect(log).toContain('unread-hook');
    }
  });

  it('says a connection credential has to be entered again', async () => {
    const before = await request('get', `/connections/${clusterId}`);
    expect(before.data.tokenConfigured).toBe(true);
    expect(before.data).not.toHaveProperty('tokenState');

    const cluster = await db
      .collection('connection')
      .findOne({ _id: new mongo.ObjectId(clusterId) });
    await db
      .collection('connection')
      .updateOne(
        { _id: cluster._id },
        { $set: { token: corrupt(cluster.token) } },
      );
    const one = await request('get', `/connections/${clusterId}`);
    expect(one.status).toBe(200);
    expect(one.data).toMatchObject({
      tokenConfigured: true,
      tokenState: 'unreadable',
    });
    const all = await request('get', '/connections');
    expect(all.data.find((el) => el._id === clusterId)).toMatchObject({
      tokenState: 'unreadable',
    });
    expect(JSON.stringify(all.data)).not.toContain('tv3.');

    // A delivery to it is refused
    const saved = await request('post', '/configurations', {
      ...AT,
      basedOnVersion: 2,
      variables: [{ name: 'S', type: 'string', value: 'plain-value' }],
    });
    expect(saved.status).toBe(201);
    await settled();
    const [latest] = await latestRecords('KubernetesConnection');
    expect(latest).toMatchObject({
      trigger: 'configuration',
      outcome: 'refused',
      error: 'a secret could not be decrypted',
    });
  });
});
