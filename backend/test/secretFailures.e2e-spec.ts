import axios from 'axios';
import { ChildProcess, execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import mongoose from 'mongoose';

/**
 * Vault, AWS Secrets Manager and Azure Key Vault that fail: a configuration
 * is neither served nor delivered without its secrets, and Tower waits only
 * for a limited time, also when it stops. Starts the build in dist, with a
 * new database next to DATABASE_URL and local servers for everything else.
 */
type Answer = (req: http.IncomingMessage, res: http.ServerResponse) => void;

// What a provider says never leaves Tower: every failure says this
const PRIVATE = 'fict-account-123456789012';
const PATH = 'team/fict-path';
const VALUE = 'fict-value-Qx71';

const json =
  (status: number, body: any, headers: Record<string, string> = {}): Answer =>
  (_, res) => {
    res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
    res.end(JSON.stringify(body));
  };
const hangs: Answer = () => undefined;
const drops: Answer = (_, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  const timer = setInterval(() => res.write(' '), 100);
  res.on('close', () => clearInterval(timer));
};
const closes: Answer = (req) => void req.socket.destroy();

const vaultHas = (data: any) => json(200, { data: { data } });
const vaultError = (status: number) => json(status, { errors: [PRIVATE] });
const awsHas = (data: any) => json(200, { SecretString: JSON.stringify(data) });
const awsError = (status: number, name: string) =>
  json(status, { __type: name, message: PRIVATE });
const azureHas = (value: string) =>
  json(200, { value, id: 'https://fict.vault.azure.net/secrets/fict-path/1' });
const azureError = (status: number, code: string) =>
  json(status, { error: { code, message: PRIVATE } });

const signedIn = json(200, {
  token_type: 'Bearer',
  expires_in: 3600,
  access_token: 'fict-entra-token',
});
const stsSignedIn: Answer = (_, res) => {
  res.writeHead(200, { 'Content-Type': 'text/xml' });
  res.end(
    `<AssumeRoleWithWebIdentityResponse xmlns="https://sts.amazonaws.com/doc/2011-06-15/"><AssumeRoleWithWebIdentityResult><Credentials><AccessKeyId>fict</AccessKeyId><SecretAccessKey>fict</SecretAccessKey><SessionToken>fict</SessionToken><Expiration>2099-01-01T00:00:00Z</Expiration></Credentials></AssumeRoleWithWebIdentityResult></AssumeRoleWithWebIdentityResponse>`,
  );
};

describe('Secrets that cannot be read (e2e)', () => {
  const name = `tower_secrets_${randomBytes(6).toString('hex')}`;
  const folder = mkdtempSync(join(tmpdir(), 'tower-secrets-'));
  const masterKey = randomBytes(32).toString('base64');
  const servers: Array<http.Server | https.Server> = [];
  const towers: ChildProcess[] = [];
  const written: any[] = [];
  const answers: Record<string, Answer> = {};
  let ports: Record<string, number>;
  let vaultId: string;
  let database: string;
  let tower: Awaited<ReturnType<typeof start>>;

  const listen = async (server: http.Server | https.Server) => {
    servers.push(server);
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    return (server.address() as AddressInfo).port;
  };

  const reset = () => {
    answers.vault = vaultHas({ key: VALUE });
    answers.aws = awsHas({ key: VALUE });
    answers.azure = azureHas(VALUE);
    answers.sts = stsSignedIn;
    answers.entra = signedIn;
  };

  const start = async (limit: string) => {
    const child = spawn(
      process.execPath,
      [
        '--require',
        join(__dirname, 'helpers', 'azureHosts.cjs'),
        join(__dirname, '..', 'dist', 'main.js'),
      ],
      {
        cwd: folder,
        env: {
          PATH: process.env.PATH,
          NODE_ENV: 'production',
          HOST: '127.0.0.1',
          PORT: '0',
          ADMIN_PASSWORD: 'fict-admin',
          DATABASE_URL: database,
          TOWER_MASTER_KEY: masterKey,
          SECRETS_TIMEOUT: limit,
          LOG_LEVEL: '["log","error","warn"]',
          NO_COLOR: '1',
          TEST_AZURE_PORT: `${ports.azure}`,
          AWS_ENDPOINT_URL_SECRETS_MANAGER: `http://127.0.0.1:${ports.aws}`,
          AWS_ENDPOINT_URL_STS: `http://127.0.0.1:${ports.sts}`,
        },
      },
    );
    towers.push(child);
    const state = { output: '', url: '', child, token: '' };
    child.stdout.on('data', (data) => (state.output += data));
    child.stderr.on('data', (data) => (state.output += data));
    for (let i = 0; i < 300 && !state.url && child.exitCode === null; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      state.url = /running on: (\S+)/.exec(state.output)?.[1] ?? '';
    }
    if (!state.url) {
      throw new Error(`Tower did not start: ${state.output}`);
    }
    state.token = (
      await axios.post(`${state.url}/members/login`, {
        username: 'admin',
        password: 'fict-admin',
      })
    ).data.id;
    return state;
  };

  const request = (method: string, path: string, data?: any, to = tower) =>
    axios({
      method,
      url: `${to.url}${path}`,
      data,
      headers: { Authorization: `Bearer ${to.token}` },
      validateStatus: () => true,
      transformResponse: (el) => el,
    });

  const created = async (path: string, data: any, method = 'post') => {
    const response = await request(method, path, data);
    if (response.status >= 300) {
      throw new Error(`${path}: ${response.status} ${response.data}`);
    }
    return response.data ? JSON.parse(response.data) : undefined;
  };

  const variable = (type: string, variableName = 'db') => ({
    name: variableName,
    type,
    value: {
      Vault: `secret/data/${PATH}/key`,
      'AWS SM': PATH,
      'AZURE keyVault': 'fict-path',
    }[type],
    ...(type === 'AWS SM' ? { valueKey: 'key' } : {}),
  });

  const versions: Record<string, number> = {};
  /** Saves a configuration, and waits for the result of its delivery */
  const deliver = async (App: string, variables: any[]) => {
    written.length = 0;
    const saved = await created('/configurations', {
      App,
      basedOnVersion: versions[App] ?? 0,
      variables,
    });
    versions[App] = saved.version;
    for (let i = 0; i < 150; i++) {
      const [execution] = JSON.parse(
        (
          await request(
            'get',
            `/executions?filter=${JSON.stringify({
              where: { 'bases.App': App, version: saved.version },
            })}`,
          )
        ).data,
      );
      if (execution && !['pending', 'running'].includes(execution.outcome)) {
        return execution;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('The delivery did not end');
  };

  const read = async (App: string, to = tower) => {
    const began = Date.now();
    const response = await request('get', `/v1/app/${App}`, undefined, to);
    return { ...response, took: Date.now() - began };
  };

  const setVault = (values: any) =>
    created(
      '/connections',
      {
        _id: vaultId,
        system: 'Vault',
        enabled: true,
        useGlobalToken: true,
        globalToken: 'fict-vault-token',
        url: `http://127.0.0.1:${ports.vault}`,
        ...values,
      },
      'patch',
    );

  beforeAll(async () => {
    reset();
    ports = {};
    for (const provider of ['vault', 'aws', 'sts']) {
      ports[provider] = await listen(
        http.createServer((req, res) => answers[provider](req, res)),
      );
    }
    ports.azure = await listen(
      http.createServer((req, res) => {
        if (`${req.headers['x-azure-host']}`.startsWith('login.')) {
          answers.entra(req, res);
        } else if (!req.headers.authorization) {
          json(
            401,
            {},
            {
              'WWW-Authenticate':
                'Bearer authorization="https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111", resource="https://vault.azure.net"',
            },
          )(req, res);
        } else {
          answers.azure(req, res);
        }
      }),
    );
    ports.cluster = await listen(
      http.createServer((req, res) => {
        let body = '';
        req.on('data', (data) => (body += data));
        req.on('end', () => {
          if (req.method !== 'GET') {
            written.push(JSON.parse(body).stringData);
          }
          json(200, {})(req, res);
        });
      }),
    );
    // A certificate nobody trusts
    execFileSync(
      'openssl',
      'req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=127.0.0.1 -keyout key.pem -out cert.pem'.split(
        ' ',
      ),
      { cwd: folder, stdio: 'ignore' },
    );
    ports.tls = await listen(
      https.createServer(
        {
          key: readFileSync(join(folder, 'key.pem')),
          cert: readFileSync(join(folder, 'cert.pem')),
        },
        vaultHas({ key: VALUE }),
      ),
    );
    writeFileSync(join(folder, 'token'), 'fict-oidc-token');

    const url = new URL(process.env.DATABASE_URL);
    url.pathname = `/${name}`;
    database = url.href;
    tower = await start('1');

    await created('/baseConfigurations', {
      name: 'App',
      sequenceNumber: 0,
      icon: 'TEST',
    });
    for (const app of ['Vault', 'AWS', 'Azure', 'Role', 'Mixed']) {
      await created('/configurationModels', {
        name: app,
        base: 'App',
        rules: [],
        restrictions: [],
        options: { hasRestrictions: false },
      });
    }
    await created('/restConfigurations', {
      url: 'app/{App}',
      sequenceNumber: 0,
      returnType: 'plain text',
      template: '{% for v in variables %}{{v.name}}={{v.value}};{% endfor %}',
    });
    vaultId = JSON.parse((await request('get', '/connections')).data).find(
      (el: any) => el.system === 'Vault',
    )._id;
    await setVault({});
    const aws = {
      system: 'AWSConnection',
      enabled: true,
      region: 'eu-west-1',
    };
    await created(
      '/connections',
      {
        ...aws,
        authType: 'accessKey',
        accessKeyId: 'fict-id',
        secretAccessKey: 'fict-key',
        items: [{ App: 'AWS' }, { App: 'Mixed' }],
      },
      'patch',
    );
    await created(
      '/connections',
      {
        ...aws,
        authType: 'webIdentity',
        roleArn: 'arn:aws:iam::123456789012:role/fict',
        webIdentityTokenFile: join(folder, 'token'),
        items: [{ App: 'Role' }],
      },
      'patch',
    );
    await created(
      '/connections',
      {
        system: 'AzureConnection',
        enabled: true,
        tenantId: '11111111-1111-1111-1111-111111111111',
        clientId: 'fict-client',
        clientSecret: 'fict-secret',
        vaultName: 'fict',
        url: 'https://fict.vault.azure.net',
        items: [{ App: 'Azure' }, { App: 'Mixed' }],
      },
      'patch',
    );
    await created(
      '/connections',
      {
        system: 'KubernetesConnection',
        enabled: true,
        url: `http://127.0.0.1:${ports.cluster}`,
        namespace: 'fict',
        token: 'fict-cluster-token',
        items: [{ App: null, __mode__: 'Full', __secretName__: '{App}' }],
      },
      'patch',
    );
  }, 60000);

  beforeEach(reset);

  afterAll(async () => {
    for (const child of towers) {
      child.kill('SIGKILL');
    }
    for (const server of servers) {
      server.closeAllConnections();
      server.close();
    }
    const connection = await mongoose.createConnection(database).asPromise();
    await connection.dropDatabase();
    await connection.close();
    rmSync(folder, { recursive: true, force: true });
  });

  const TYPES: Record<string, string> = {
    Vault: 'Vault',
    AWS: 'AWS SM',
    Role: 'AWS SM',
    Azure: 'AZURE keyVault',
  };

  const failsWith = async (App: string, status: number, reason: string) => {
    tower.output = '';
    const execution = await deliver(App, [variable(TYPES[App])]);
    expect(execution.outcome).toBe('failed');
    expect(execution.error).toContain('variable db could not be read');
    expect(execution.error).toContain(reason);
    expect(written).toEqual([]);

    const response = await read(App);
    expect(response.status).toBe(status);
    expect(JSON.parse(response.data).message).toContain(reason);

    expect(tower.output).toMatch(/Secrets not read: .+, connection \w{24}: /);
    for (const text of [PRIVATE, PATH, '127.0.0.1', 'vault.azure.net']) {
      expect(response.data).not.toContain(text);
      expect(execution.error).not.toContain(text);
      expect(tower.output).not.toContain(text);
    }
    return response;
  };

  const DENIED: [number, string] = [502, 'access was denied'];
  const UNAVAILABLE: [number, string] = [502, 'is not available'];
  const TIMEOUT: [number, string] = [504, 'did not answer in time'];
  const MISSING: [number, string] = [400, 'does not exist'];

  it.each(['Vault', 'AWS', 'Role', 'Azure'])(
    'control: %s that works is served and delivered',
    async (App) => {
      const execution = await deliver(App, [variable(TYPES[App])]);
      expect(execution.outcome).toBe('succeeded');
      expect(written).toEqual([{ db: VALUE }]);
      const response = await read(App);
      expect(response.status).toBe(200);
      expect(response.data).toBe(`db=${VALUE};`);
    },
    20000,
  );

  it.each([
    ['Vault', 'empty', '', ''],
    ['Vault', '0', 0, '0'],
    ['Vault', 'false', false, 'false'],
    ['AWS', 'empty', '', ''],
    ['AWS', '0', 0, '0'],
    ['AWS', 'false', false, 'false'],
    ['Azure', 'empty', '', ''],
  ])(
    '%s: the value %s is served and delivered',
    async (App, _, value, text) => {
      answers.vault = vaultHas({ key: value });
      answers.aws = awsHas({ key: value });
      answers.azure = azureHas(value as string);
      const execution = await deliver(App, [variable(TYPES[App])]);
      expect(execution.outcome).toBe('succeeded');
      expect(written).toEqual([{ db: text }]);
      const response = await read(App);
      expect(response.status).toBe(200);
      expect(response.data).toBe(`db=${text};`);
    },
    20000,
  );

  it.each<[string, string, Answer, [number, string]]>([
    ['Vault', 'token not accepted or not allowed', vaultError(403), DENIED],
    ['Vault', 'secret missing or deleted', vaultError(404), MISSING],
    ['Vault', 'name not in the secret', vaultHas({ other: 1 }), MISSING],
    ['Vault', 'too many requests', vaultError(429), UNAVAILABLE],
    ['Vault', 'server error', vaultError(500), UNAVAILABLE],
    ['Vault', 'sealed', vaultError(503), UNAVAILABLE],
    ['Vault', 'connection closed', closes, UNAVAILABLE],
    ['Vault', 'never answers', hangs, TIMEOUT],
    ['Vault', 'answers in drops', drops, TIMEOUT],
    ['AWS', 'not allowed', awsError(400, 'AccessDeniedException'), DENIED],
    [
      'AWS',
      'key not accepted',
      awsError(400, 'UnrecognizedClientException'),
      DENIED,
    ],
    ['AWS', 'missing', awsError(400, 'ResourceNotFoundException'), MISSING],
    ['AWS', 'deleted', awsError(400, 'InvalidRequestException'), MISSING],
    ['AWS', 'server error', awsError(500, 'InternalServiceError'), UNAVAILABLE],
    ['AWS', 'connection closed', closes, UNAVAILABLE],
    ['AWS', 'never answers', hangs, TIMEOUT],
    ['AWS', 'answers in drops', drops, TIMEOUT],
    ['Azure', 'not allowed', azureError(403, 'Forbidden'), DENIED],
    ['Azure', 'missing', azureError(404, 'SecretNotFound'), MISSING],
    ['Azure', 'never answers', hangs, TIMEOUT],
    ['Azure', 'answers in drops', drops, TIMEOUT],
  ])(
    '%s, %s: not served, not delivered',
    async (App, _, answer, [status, reason]) => {
      Object.assign(answers, { vault: answer, aws: answer, azure: answer });
      const { took } = await failsWith(App, status, reason);
      expect(took).toBeLessThan(2500);
    },
    20000,
  );

  // The retries of the SDK take longer than the limit of these tests
  it.each<[string, string, Answer]>([
    ['AWS', 'too many requests', awsError(400, 'ThrottlingException')],
    ['Azure', 'too many requests', azureError(429, 'Fict')],
    ['Azure', 'server error', azureError(500, 'Fict')],
  ])(
    '%s, %s: fails, in time',
    async (App, _, answer) => {
      Object.assign(answers, { aws: answer, azure: answer });
      const execution = await deliver(App, [variable(TYPES[App])]);
      expect(execution.outcome).toBe('failed');
      expect(written).toEqual([]);
      const response = await read(App);
      expect([502, 504]).toContain(response.status);
      expect(response.data).not.toContain(PRIVATE);
      expect(response.took).toBeLessThan(2500);
    },
    20000,
  );

  it.each<[string, () => string]>([
    ['connection refused', () => 'http://127.0.0.1:1'],
    ['certificate not valid', () => `https://127.0.0.1:${ports.tls}`],
    ['address not valid', () => `http://127.0.0.1:${ports.vault}/?a=b`],
  ])(
    'Vault, %s: not served, not delivered',
    async (_, url) => {
      try {
        await setVault({ url: url() });
        await failsWith('Vault', ...UNAVAILABLE);
      } finally {
        await setVault({});
      }
    },
    20000,
  );

  // How soon an unknown name fails depends on the DNS of the computer
  it('Vault, host name unknown: fails, in time', async () => {
    await deliver('Vault', [variable('Vault')]);
    try {
      await setVault({ url: 'http://vault.invalid' });
      const response = await read('Vault');
      expect([502, 504]).toContain(response.status);
      expect(response.took).toBeLessThan(2500);
    } finally {
      await setVault({});
    }
  }, 20000);

  it('Azure: a sign-in that is refused, and one that never answers', async () => {
    answers.entra = json(401, {
      error: 'invalid_client',
      error_description: PRIVATE,
    });
    await failsWith('Azure', ...DENIED);
    answers.entra = hangs;
    const { took } = await failsWith('Azure', ...TIMEOUT);
    expect(took).toBeLessThan(2500);
  }, 20000);

  it('AWS: a sign-in that never answers does not block later reads', async () => {
    // A new connection: the credentials of the other are kept
    await created(
      '/connections',
      {
        _id: JSON.parse((await request('get', '/connections')).data).find(
          (el: any) => el.authType === 'webIdentity',
        )._id,
        system: 'AWSConnection',
        roleSessionName: 'again',
      },
      'patch',
    );
    answers.sts = hangs;
    await failsWith('Role', ...TIMEOUT);
    answers.sts = stsSignedIn;
    const response = await read('Role');
    expect(response.status).toBe(200);
    expect(response.data).toBe(`db=${VALUE};`);
  }, 20000);

  it('one secret of many that fails stops all of it', async () => {
    const variables = [
      ...Array.from({ length: 30 }, (_, i) => variable('Vault', `v${i}`)),
      variable('AWS SM', 'aws'),
      variable('AZURE keyVault', 'azure'),
    ];
    expect((await deliver('Mixed', variables)).outcome).toBe('succeeded');
    expect(Object.keys(written[0])).toHaveLength(32);
    expect((await read('Mixed')).status).toBe(200);

    answers.azure = azureError(403, 'Forbidden');
    const execution = await deliver('Mixed', variables);
    expect(execution.outcome).toBe('failed');
    expect(execution.error).toContain('variable azure');
    expect(written).toEqual([]);

    // One limit for all, not one for each variable
    Object.assign(answers, { vault: hangs, aws: hangs, azure: hangs });
    const response = await read('Mixed');
    expect(response.status).toBe(504);
    expect(response.took).toBeLessThan(2500);
    expect(tower.output).not.toContain('MaxListenersExceededWarning');
  }, 30000);

  it('several Vault tokens: the first that reads the value is used', async () => {
    await created('/baseConfigurations', {
      name: 'Zone',
      sequenceNumber: 1,
      icon: 'TEST',
    });
    await created('/configurationModels', {
      name: 'one',
      base: 'Zone',
      rules: [],
      restrictions: [],
      options: { hasRestrictions: false },
    });
    await created('/restConfigurations', {
      url: 'zone/{App}/{Zone}',
      sequenceNumber: 1,
      returnType: 'plain text',
      template: '{% for v in variables %}{{v.name}}={{v.value}};{% endfor %}',
    });
    try {
      await setVault({
        useGlobalToken: false,
        tokens: [
          { base: 'App', name: 'Vault', token: 'fict-token-app' },
          { base: 'Zone', name: 'one', token: 'fict-token-zone' },
        ],
      });
      await created('/configurations', {
        App: 'Vault',
        Zone: 'one',
        basedOnVersion: 0,
        variables: [variable('Vault')],
      });
      const answer = (app: Answer, zone: Answer) => {
        answers.vault = (req, res) =>
          (req.headers['x-vault-token'] === 'fict-token-app' ? app : zone)(
            req,
            res,
          );
        return request('get', '/v1/zone/Vault/one');
      };

      const has = vaultHas({ key: VALUE });
      let response = await answer(vaultError(403), has);
      expect(response.data).toBe(`db=${VALUE};`);
      response = await answer(vaultHas({ key: '' }), has);
      expect(response.data).toBe('db=;');
      response = await answer(vaultError(404), vaultError(404));
      expect(response.status).toBe(400);
      response = await answer(vaultError(403), vaultError(404));
      expect(response.status).toBe(502);
    } finally {
      await setVault({});
    }
  }, 20000);

  it.each(['Vault', 'AWSConnection', 'AzureConnection'])(
    'the test of a %s connection that never answers ends',
    async (system) => {
      Object.assign(answers, { vault: hangs, aws: hangs, azure: hangs });
      const connection = JSON.parse(
        (await request('get', '/connections')).data,
      ).find((el: any) => el.system === system);
      const began = Date.now();
      const response = await request(
        'post',
        `/connections/testConnection?type=${system}`,
        connection,
      );
      expect([response.status, response.data]).toEqual([
        503,
        expect.stringContaining('No answer in time'),
      ]);
      expect(Date.now() - began).toBeLessThan(2500);
    },
    20000,
  );

  it.each(['Vault', 'AWS', 'Azure', 'Role'])(
    'Tower stops while %s does not answer, before Docker kills it',
    async (App) => {
      // Far longer than the limit when stopping
      const other = await start('60');
      Object.assign(answers, {
        vault: hangs,
        aws: hangs,
        azure: hangs,
        sts: hangs,
      });
      const pending = read(App, other);
      await new Promise((resolve) => setTimeout(resolve, 1000));

      const began = Date.now();
      const exit = new Promise((resolve) => other.child.on('exit', resolve));
      other.child.kill('SIGTERM');
      const response = await pending;
      expect(response.status).toBe(504);
      expect(await exit).toBe(0);
      expect(Date.now() - began).toBeGreaterThan(2000);
      expect(Date.now() - began).toBeLessThan(8000);
    },
    40000,
  );
});
