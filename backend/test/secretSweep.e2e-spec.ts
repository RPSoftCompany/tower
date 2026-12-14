import axios from 'axios';
import { randomBytes } from 'crypto';
import { readFile } from 'fs/promises';
import http from 'http';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection, mongo } from 'mongoose';
import { MembersService } from '../src/modules/members/members.service';
import { GroupsService } from '../src/modules/groups/groups.service';
import { beforeAllHelper } from './helpers/beforeAllHelper';
import { BaseConfigurationsModule } from '../src/modules/base-configurations/base-configurations.module';
import { BaseConfigurationsService } from '../src/modules/base-configurations/base-configurations.service';
import { KEYS } from '../src/crypto/keyring';
import { SECRET_COLLECTIONS } from '../src/crypto/storedSecrets';

/**
 * Canary sweep (docs/cryptography-4.0.md, sections 10 and 12): a unique value
 * for every kind of secret is saved through the API and used on every path
 * that handles it. Afterwards no response, log line or stored document holds
 * one of them where it does not belong, and every stored ciphertext is at a
 * path of the map of stored secrets (crypto/storedSecrets.ts), which
 * tower-keys verifies and rotates.
 *
 * The server log is scanned when TOWER_LOG_FILE names the file it writes to.
 */
// Read before anything removes it from the environment
const MASTER_KEY = process.env.TOWER_MASTER_KEY;

describe('Secrets stay where they belong (e2e)', () => {
  const HOST = process.env.HOST ? process.env.HOST : 'localhost';
  const PORT = process.env.PORT ? process.env.PORT : '3000';
  const url = `http://${HOST}:${PORT}`;

  const run = randomBytes(6).toString('hex');
  const CANARIES = Object.fromEntries(
    [
      'password',
      'password2',
      'constant',
      'ldap',
      'vaultGlobal',
      'vaultToken',
      'scpPassword',
      'scpKey',
      'aws',
      'azure',
      'kubernetes',
      'header',
      'user',
    ].map((kind) => [kind, `canary-${kind}-${run}`]),
  ) as Record<string, string>;
  const ALL = Object.values(CANARIES);
  const CIPHERTEXT = /tv3\.k_/;

  let membersService: MembersService;
  let groupsService: GroupsService;
  let bases: BaseConfigurationsService;
  let db: Connection;
  let userId: string;
  let groupId: string;
  let token: string;
  let hookServer: http.Server;
  const received: Array<{ headers: http.IncomingHttpHeaders; body: string }> =
    [];
  const connectionIds: string[] = [];
  // LDAP and Vault always exist: changed, then put back
  const singletons: any[] = [];
  let memberId: string;
  let restId: string;
  const readIds: string[] = [];

  // Every response, with the canaries it may hold
  const responses: Array<{ what: string; text: string; allowed: string[] }> =
    [];

  const call = async (
    method: string,
    path: string,
    data?: unknown,
    allowed: string[] = [],
    auth = true,
  ) => {
    const response = await axios.request({
      method,
      url: `${url}${path}`,
      data,
      headers: auth ? { Authorization: `Bearer ${token}` } : {},
      validateStatus: () => true,
      transformResponse: (text) => text,
    });
    const text = `${response.data ?? ''}`;
    responses.push({ what: `${method.toUpperCase()} ${path}`, text, allowed });
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: response.status, data: json, text };
  };

  const ok = async (
    method: string,
    path: string,
    data?: unknown,
    allowed: string[] = [],
  ) => {
    const response = await call(method, path, data, allowed);
    if (response.status >= 300) {
      throw new Error(
        `${method} ${path}: ${response.status} ${response.text.slice(0, 300)}`,
      );
    }
    return response.data;
  };

  const removeSaved = async () => {
    for (const name of [
      'configuration',
      'maxConfiguration',
      'constantVariable',
      'maxConstantVariable',
      'execution',
    ]) {
      await db.collection(name).deleteMany({
        $or: [{ Project: 'sweep' }, { 'bases.Project': 'sweep' }],
      });
    }
    await db.collection('configurationModel').deleteMany({ name: /^sweep/ });
    await db
      .collection('hook')
      .updateMany({}, { $pull: { hooks: { _id: 'sweep-hook' } } } as any);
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
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        received.push({ headers: req.headers, body });
        res.end('ok');
      });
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
  });

  afterAll(async () => {
    await removeSaved();
    for (const doc of singletons) {
      await db.collection('connection').replaceOne({ _id: doc._id }, doc);
    }
    for (const id of connectionIds) {
      await db
        .collection('connection')
        .deleteOne({ _id: new mongo.ObjectId(id) });
    }
    if (memberId) {
      await membersService.deleteUser(memberId);
    }
    if (restId) {
      await db
        .collection('restConfiguration')
        .deleteOne({ _id: new mongo.ObjectId(restId) });
    }
    await membersService.deleteUser(userId);
    await groupsService.remove(groupId);
    for (const base of await bases.findAll()) {
      await bases.remove(base._id.toString());
    }
    await new Promise((resolve) => hookServer.close(resolve));
  });

  it('saves and uses a secret of every kind', async () => {
    for (const [base, name] of [
      ['Project', 'sweep'],
      ['Environment', 'sweepdev'],
    ]) {
      await ok('post', '/configurationModels', {
        base,
        name,
        rules: [],
        restrictions: [],
        options: { hasRestrictions: false, forceComment: false },
      });
    }

    // Connections, one credential each
    const connection = async (body: object) => {
      const saved = await ok('patch', '/connections', body);
      connectionIds.push(saved._id);
      return saved;
    };
    const existing = async (system: string) => {
      const doc = await db.collection('connection').findOne({ system });
      singletons.push(doc);
      readIds.push(`${doc._id}`);
      return `${doc._id}`;
    };
    await ok('patch', '/connections', {
      _id: await existing('LDAP'),
      system: 'LDAP',
      enabled: false,
      url: 'ldap://127.0.0.1:1',
      bindDN: 'cn=sweep',
      searchBase: 'dc=sweep',
      usernameAttribute: 'uid',
      displayAttribute: 'cn',
      bindCredentials: CANARIES.ldap,
    });
    await ok('patch', '/connections', {
      _id: await existing('Vault'),
      system: 'Vault',
      enabled: false,
      url: 'http://127.0.0.1:1',
      useGlobalToken: true,
      globalToken: CANARIES.vaultGlobal,
      tokens: [{ base: 'Project', name: 'sweep', token: CANARIES.vaultToken }],
    });
    await connection({
      system: 'SCP',
      enabled: false,
      host: '127.0.0.1',
      port: 1,
      username: 'sweep',
      authType: 'userpass',
      password: CANARIES.scpPassword,
    });
    await connection({
      system: 'SCP',
      enabled: false,
      host: '127.0.0.2',
      port: 1,
      username: 'sweep',
      authType: 'key',
      key: CANARIES.scpKey,
    });
    await connection({
      system: 'AWSConnection',
      enabled: false,
      region: 'eu-west-1',
      authType: 'accessKey',
      accessKeyId: 'AKIASWEEPSWEEPSWEEP1',
      secretAccessKey: CANARIES.aws,
      items: [],
    });
    await connection({
      system: 'AzureConnection',
      enabled: false,
      vaultName: 'sweepkv',
      url: 'https://sweepkv.vault.azure.net',
      tenantId: '12345678-0000-4000-8000-00000000swee',
      clientId: '87654321-0000-4000-8000-00000000swee',
      clientSecret: CANARIES.azure,
      items: [],
    });
    // Enabled: a save is delivered to it, and the delivery fails
    await connection({
      system: 'KubernetesConnection',
      enabled: true,
      url: 'http://127.0.0.1:1',
      namespace: 'sweep',
      token: CANARIES.kubernetes,
      items: [
        {
          Project: 'sweep',
          Environment: null,
          __mode__: 'Full',
          __secretName__: 'sweep',
        },
      ],
    });

    // A Hook with a sensitive header, sent every variable
    const [hook] = await ok(
      'get',
      `/hooks?filter=${encodeURIComponent(
        JSON.stringify({
          where: { model: 'Configuration', method: 'afterCreate' },
        }),
      )}`,
    );
    await ok('post', `/hooks/${hook._id}/hookObject`, {
      _id: 'sweep-hook',
      url: `http://127.0.0.1:${(hookServer.address() as any).port}/hook`,
      template: '{{ variables | json }}',
      method: 'POST',
      payload: 'all',
      headers: [
        { name: 'Authorization', value: CANARIES.header, sensitive: true },
      ],
    });

    // A user with a password, who signs in
    const member = await ok('post', '/members', {
      username: `sweep${run}`,
      password: CANARIES.user,
      display: 'Sweep',
      type: 'local',
      groups: [],
      newUser: false,
      technicalUser: false,
      blocked: false,
    });
    memberId = member._id;
    const login = await call(
      'post',
      '/members/login',
      { username: `sweep${run}`, password: CANARIES.user },
      [],
      false,
    );
    expect(login.status).toBe(200);

    // Configurations: saved, kept, replaced; constant variables
    const v1 = await ok('post', '/configurations', {
      Project: 'sweep',
      Environment: 'sweepdev',
      basedOnVersion: 0,
      variables: [
        { name: 'DB', type: 'password', value: CANARIES.password },
        { name: 'S', type: 'string', value: 'plain' },
      ],
    });
    const v2 = await ok('post', '/configurations', {
      Project: 'sweep',
      Environment: 'sweepdev',
      basedOnVersion: 1,
      variables: [
        { name: 'DB', type: 'password', source: { id: v1._id, name: 'DB' } },
        { name: 'DB2', type: 'password', value: CANARIES.password2 },
        { name: 'S', type: 'string', value: 'plain' },
      ],
    });
    const constant = await ok('post', '/constantVariables', {
      Project: 'sweep',
      basedOnVersion: 0,
      variables: [
        {
          name: 'C',
          type: 'password',
          value: CANARIES.constant,
          forced: false,
          addIfAbsent: true,
        },
      ],
    });

    // Reads return no values
    const filter = encodeURIComponent(
      JSON.stringify({ where: { Project: 'sweep' } }),
    );
    const at = encodeURIComponent(
      JSON.stringify({ Project: 'sweep', Environment: 'sweepdev' }),
    );
    for (const path of [
      `/configurations?filter=${filter}`,
      `/configurations/${v1._id}`,
      `/configurations/${v2._id}`,
      `/configurations/findByDate?filter=${at}`,
      `/configurations/findVariable?searchText=DB&valueOrName=false&isRegex=false`,
      `/configurations/findVariable?target=value&match=exact&text=${CANARIES.password2}`,
      `/constantVariables?filter=${filter}`,
      `/constantVariables/${constant._id}`,
      `/constantVariables/findByDate?filter=${at}`,
      '/connections',
      ...[...connectionIds, ...readIds].map((id) => `/connections/${id}`),
      '/hooks',
      '/members',
      `/members/${memberId}`,
      '/audits/events',
    ]) {
      await ok('get', path);
    }
    // Found by its value: only where it is, never the value
    const found = await ok('post', '/configurations/findPassword', {
      password: CANARIES.password2,
    });
    expect(found.variables.length).toBeGreaterThan(0);

    // On request only: reveal, export with passwords, /v1
    expect(
      await ok('post', `/configurations/${v2._id}/reveal`, { name: 'DB' }, [
        CANARIES.password,
      ]),
    ).toEqual({ value: CANARIES.password });
    await ok(
      'post',
      `/configurations/${v2._id}/export`,
      { passwords: 'included' },
      [CANARIES.password, CANARIES.password2, CANARIES.constant],
    );
    await ok(
      'post',
      `/constantVariables/${constant._id}/reveal`,
      { name: 'C' },
      [CANARIES.constant],
    );
    const rest = await ok('post', '/restConfigurations', {
      url: '{Project}/{Environment}',
      template: '{% for v in variables %}{{v.name}}={{v.value}};{% endfor %}',
      returnType: 'plain text',
      sequenceNumber: 99,
    });
    restId = rest._id;
    const served = await ok('get', '/v1/sweep/sweepdev', undefined, [
      CANARIES.password,
      CANARIES.password2,
      CANARIES.constant,
    ]);
    expect(served).toContain(`DB=${CANARIES.password};`);

    // The deliveries of the saves end; the Hook received its header
    for (let i = 0; i < 200; i++) {
      const open = await db.collection('execution').countDocuments({
        'bases.Project': 'sweep',
        outcome: { $in: ['pending', 'running'] },
      });
      if (open === 0 && received.length >= 2) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(received.map((el) => el.headers.authorization)).toContain(
      CANARIES.header,
    );
  });

  it('takes values from clients as plain text, never as ciphertext', async () => {
    // Text that cannot be stored faithfully (decision D-2)
    const surrogate = await call('post', '/configurations', {
      Project: 'sweep',
      Environment: 'sweepdev',
      basedOnVersion: 2,
      variables: [{ name: 'DB', type: 'password', value: 'a\ud800b' }],
    });
    expect(surrogate.status).toBe(400);

    // Ciphertext sent as a value is only a value: encrypted again, and
    // revealed as the text that was sent
    const stored = await db
      .collection('configuration')
      .findOne({ Project: 'sweep', version: 2 });
    const ciphertext = stored.variables.find((el) => el.name === 'DB').value;
    const saved = await ok('post', '/configurations', {
      Project: 'sweep',
      Environment: 'sweepdev',
      basedOnVersion: 2,
      variables: [{ name: 'DB', type: 'password', value: ciphertext }],
    });
    const copy = await db
      .collection('configuration')
      .findOne({ _id: new mongo.ObjectId(saved._id) });
    expect(copy.variables[0].value).not.toBe(ciphertext);
    const revealed = await call('post', `/configurations/${saved._id}/reveal`, {
      name: 'DB',
    });
    expect(revealed.data).toEqual({ value: ciphertext });
    // Not a leak: the client sent it
    responses.pop();
  });

  it('leaves no secret in responses', () => {
    expect(responses.length).toBeGreaterThan(25);
    for (const { what, text, allowed } of responses) {
      for (const canary of ALL.filter((el) => !allowed.includes(el))) {
        if (text.includes(canary)) {
          throw new Error(`${what} returns a secret it must not`);
        }
      }
      if (CIPHERTEXT.test(text)) {
        throw new Error(`${what} returns ciphertext`);
      }
    }
  });

  it('leaves no secret in the server log', async () => {
    if (!process.env.TOWER_LOG_FILE) {
      return;
    }
    const log = await readFile(process.env.TOWER_LOG_FILE, 'utf8');
    expect(log.length).toBeGreaterThan(0);
    if (MASTER_KEY) {
      expect(log.includes(MASTER_KEY)).toBe(false);
    }
    for (const canary of ALL) {
      expect(log.includes(canary)).toBe(false);
    }
    expect(CIPHERTEXT.test(log)).toBe(false);
  });

  it('stores no secret in plain text, and ciphertext only where it is known', async () => {
    const known = new Map(SECRET_COLLECTIONS.map((el) => [el.name, el]));
    const problems: string[] = [];
    // Ciphertexts of this run found at known paths
    let mapped = 0;

    // Strings of a document with their paths
    const strings = function* (
      value: unknown,
      path: string,
    ): Generator<[string, string]> {
      if (typeof value === 'string') {
        yield [path, value];
      } else if (Array.isArray(value)) {
        for (const [i, el] of value.entries()) {
          yield* strings(el, `${path}.${i}`);
        }
      } else if (
        value &&
        typeof value === 'object' &&
        !(value instanceof Date) &&
        !(value instanceof mongo.ObjectId) &&
        !(value instanceof mongo.Binary)
      ) {
        for (const [key, el] of Object.entries(value)) {
          yield* strings(el, path ? `${path}.${key}` : key);
        }
      }
    };

    for (const { name } of await db.db.listCollections().toArray()) {
      for await (const doc of db.collection(name).find({})) {
        const secrets = new Set(
          (known.get(name)?.secretsOf(doc) ?? []).map(
            (el) => `${el.path}\u0000${el.value}`,
          ),
        );
        for (const [path, value] of strings(doc, '')) {
          if (ALL.some((canary) => value.includes(canary))) {
            problems.push(`${name} ${doc._id} ${path}: a secret in plain text`);
          }
          if (!value.includes('tv3.')) {
            continue;
          }
          const keyringKey = name === KEYS && path === 'wrapped';
          if (secrets.has(`${path}\u0000${value}`)) {
            mapped++;
          } else if (!keyringKey) {
            problems.push(
              `${name} ${doc._id} ${path}: ciphertext outside the map of stored secrets`,
            );
          }
        }
      }
    }
    expect(problems).toEqual([]);
    // Each secret saved above at least once, latest versions and history
    // counted again
    expect(mapped).toBeGreaterThanOrEqual(ALL.length - 1);
  });
});
