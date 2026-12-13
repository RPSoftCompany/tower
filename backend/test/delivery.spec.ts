import { createServer, IncomingMessage, Server } from 'http';
import { AddressInfo } from 'net';
import {
  decryptVariables,
  encryptCredential,
  encryptVariables,
} from '../src/crypto/secrets';
import { useTestKeys } from './testKeys';
import { ConnectionsService } from '../src/modules/connections/connections.service';
import {
  configurationBasesOf,
  deliveryErrorOf,
  destinationKeyOf,
  isAmbiguousError,
  kubernetesNamespaceError,
  kubernetesSecretName,
  kubernetesSecretsUrl,
  matchesDefinition,
  MATCHING_VERSION,
  migratedDefinition,
} from '../src/modules/connections/delivery';
import { V1Service } from '../src/modules/v1/v1.service';

// Unit test: no database or running backend needed. The cluster is a fake
// Kubernetes API, so the requests Tower sends are checked as they are.

const TOKEN = 'k8s-token-7d1f9e-unique';
const DB_PASSWORD = 'db-password-41c2-unique';

interface Request {
  method: string;
  url: string;
  authorization: string;
  contentType: string;
  body: any;
}

const startCluster = async () => {
  const requests: Request[] = [];
  // Secrets that exist, by URL
  const existing = new Set<string>();
  // Answers by URL
  const failures = new Map<string, number>();

  const server: Server = createServer((req: IncomingMessage, res) => {
    let data = '';
    req.on('data', (chunk) => (data += chunk));
    req.on('end', () => {
      requests.push({
        method: req.method,
        url: req.url,
        authorization: `${req.headers.authorization}`,
        contentType: `${req.headers['content-type']}`,
        body: data ? JSON.parse(data) : undefined,
      });

      const failure = failures.get(req.url);
      if (failure) {
        res.writeHead(failure, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ message: 'secrets is forbidden' }));
      }

      if (req.method === 'GET' && !existing.has(req.url)) {
        res.writeHead(404);
        return res.end('{}');
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );

  return {
    server,
    requests,
    existing,
    failures,
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
  };
};

const BASES = [{ name: 'Environment' }, { name: 'Project' }];

const template = {
  _id: 'template',
  template:
    '{ {%- for var in variables -%}"{{ var.name }}":"{{ var.value }}"{%- if forloop.last != true -%},{%- endif -%}{%- endfor -%} }',
  returnType: 'json',
};

// A configuration as saving it returns: passwords are still encrypted
// As stored: passwords encrypted
const stored = () => {
  const configuration = {
    _id: 'configuration',
    version: 3,
    Environment: 'PROD',
    Project: 'billing',
    __metadata: { Environment: 'PROD', Project: 'billing' },
    variables: [
      { name: 'host', type: 'string', value: 'db.local' },
      { name: 'password', type: 'password', value: DB_PASSWORD },
      { name: 'quote', type: 'string', value: 'say "hi"' },
      { name: 'port', type: 'number', value: 5432 },
    ],
  };
  encryptVariables(
    'configuration',
    configuration.__metadata,
    configuration.variables,
  );
  return configuration;
};

// A configuration just saved, as the delivery queue reads it
const justSaved = () => decryptVariables('configuration', stored());

// The same, as read with the models: passwords are decrypted
const asRead = () => ({
  ...stored(),
  variables: stored().variables.map((el) =>
    el.type === 'password' ? { ...el, value: DB_PASSWORD } : el,
  ),
});

const CONSTANTS = [
  // Forced: replaces the value of the configuration
  { name: 'host', type: 'string', value: 'forced.local', forced: true },
  // Added, the configuration does not have it
  { name: 'region', type: 'string', value: 'eu', addIfAbsent: true },
  // Neither forced nor added: the configuration keeps its own
  { name: 'port', type: 'number', value: 1, forced: false },
  { name: 'unused', type: 'string', value: 'x', addIfAbsent: false },
];

describe('Delivery of configurations', () => {
  let cluster: Awaited<ReturnType<typeof startCluster>>;
  let service: any;
  let v1: any;
  let connections: any[];
  let constants: any[];

  beforeAll(async () => {
    useTestKeys();
    cluster = await startCluster();
  });

  afterAll(() => cluster.server.close());

  // As stored: the token encrypted
  const kubernetes = (items: any[], extra: any = {}) => {
    const connection = {
      _id: 'k8s-1',
      system: 'KubernetesConnection',
      enabled: true,
      url: cluster.url,
      namespace: 'billing',
      token: undefined,
      items,
      ...extra,
    };
    connection.token = encryptCredential(connection, 'token', TOKEN);
    return connection;
  };

  beforeEach(() => {
    cluster.requests.length = 0;
    cluster.existing.clear();
    cluster.failures.clear();
    constants = [...CONSTANTS];

    v1 = Object.create(V1Service.prototype);
    v1.constantVariablesService = {
      findByDate: async () => constants.map((el) => ({ ...el })),
    };
    v1.connectionsService = {
      getVaultVariable: async (_: any, path: string) => `vault:${path}`,
    };

    service = Object.create(ConnectionsService.prototype);
    service.logger = { error: jest.fn(), debug: jest.fn() };
    service.v1Service = v1;
    service.baseConfigurationModel = { find: async () => BASES };
    service.connectionModel = {
      find: async () => connections,
      collection: { updateOne: jest.fn() },
    };
    service.restModel = {
      findOne: async ({ _id }: any) => (_id === 'template' ? template : null),
      findById: async (id: string) => (id === 'template' ? template : null),
    };
  });

  // As a delivery runs: planned, then executed; the trigger does not matter
  const deliver = async (configuration: any, _trigger?: string) =>
    service.executeDelivery(
      await service.planDelivery(configuration),
      [],
      configuration,
    );

  const writes = () =>
    cluster.requests
      .filter((el) => el.method !== 'GET')
      .map((el) => ({
        method: el.method,
        url: el.url,
        data: el.body?.stringData,
        name: el.body?.metadata?.name,
      }));

  describe('effective configuration', () => {
    it('applies forced and added constant variables, without changing the configuration', async () => {
      const configuration = asRead();
      const before = JSON.stringify(configuration);

      const effective = await v1.incorporateAll([], BASES, configuration);

      expect(effective.variables).toEqual([
        { name: 'host', type: 'string', value: 'forced.local' },
        { name: 'password', type: 'password', value: DB_PASSWORD },
        { name: 'quote', type: 'string', value: 'say "hi"' },
        { name: 'port', type: 'number', value: 5432 },
        { name: 'region', type: 'string', value: 'eu' },
      ]);
      expect(JSON.stringify(configuration)).toBe(before);
    });

    it('without constant variables, is the configuration', async () => {
      constants = [];
      const effective = await v1.incorporateAll([], BASES, asRead());

      expect(effective.variables).toEqual(asRead().variables);
    });

    it('is the same for a configuration just saved and one read', async () => {
      const saved = await v1.incorporateAll([], BASES, justSaved());
      const read = await v1.incorporateAll([], BASES, asRead());

      expect(saved.variables).toEqual(read.variables);
    });

    it('resolving twice gives the same, also with Vault variables', async () => {
      const configuration: any = asRead();
      configuration.variables.push({
        name: 'vault',
        type: 'Vault',
        value: 'secret/app/key',
      });

      const first = await v1.incorporateAll([], BASES, configuration);
      const second = await v1.incorporateAll([], BASES, configuration);

      expect(second.variables).toEqual(first.variables);
      expect(first.variables.at(-2).value).toBe('vault:secret/app/key');
    });

    it('rendering does not change the configuration rendered', async () => {
      const effective = await v1.incorporateAll([], BASES, asRead());
      const first = await v1.renderConfiguration(effective, template);
      const second = await v1.renderConfiguration(effective, template);

      expect(second).toEqual(first);
      expect(JSON.parse(first.template).quote).toBe('say "hi"');
    });
  });

  describe('Kubernetes', () => {
    it('saving a configuration and saving constant variables write the same', async () => {
      connections = [
        kubernetes([
          { Environment: 'PROD', Project: null, __mode__: 'Full' },
          {
            Environment: null,
            Project: 'billing',
            __mode__: 'Variable',
            __secretName__: 'app-config',
            __variableName__: 'config.json',
            __template__: 'template',
          },
        ]),
      ];

      await deliver(justSaved(), 'configuration');
      const afterConfiguration = writes();
      cluster.requests.length = 0;
      await deliver(asRead(), 'constantVariables');

      expect(writes()).toEqual(afterConfiguration);
      expect(afterConfiguration).toEqual([
        {
          method: 'POST',
          url: '/api/v1/namespaces/billing/secrets',
          name: 'billing',
          data: {
            host: 'forced.local',
            password: DB_PASSWORD,
            quote: 'say "hi"',
            port: '5432',
            region: 'eu',
          },
        },
        {
          method: 'POST',
          url: '/api/v1/namespaces/billing/secrets',
          name: 'app-config',
          data: {
            'config.json':
              '{"host":"forced.local","password":"db-password-41c2-unique","quote":"say \\"hi\\"","port":"5432","region":"eu"}',
          },
        },
      ]);
    });

    it('replaces an existing Secret, and merges one key into it', async () => {
      connections = [
        kubernetes([
          { Environment: 'PROD', Project: 'billing', __mode__: 'Full' },
          {
            Environment: 'PROD',
            Project: 'billing',
            __mode__: 'Variable',
            __variableName__: 'config.json',
            __template__: 'template',
          },
        ]),
      ];
      cluster.existing.add('/api/v1/namespaces/billing/secrets/billing');

      const results = await deliver(asRead());

      expect(writes().map((el) => [el.method, el.url])).toEqual([
        ['PUT', '/api/v1/namespaces/billing/secrets/billing'],
        ['PATCH', '/api/v1/namespaces/billing/secrets/billing'],
      ]);
      const patch = cluster.requests.find((el) => el.method === 'PATCH');
      expect(patch.contentType).toBe('application/merge-patch+json');
      expect(Object.keys(patch.body.stringData)).toEqual(['config.json']);
      expect(cluster.requests.every((el) => el.authorization)).toBe(true);
      expect(results.map((el) => el.outcome)).toEqual([
        'succeeded',
        'succeeded',
      ]);
    });

    it('runs every matching definition of every connection, in order', async () => {
      connections = [
        kubernetes([
          {
            Environment: 'PROD',
            Project: null,
            __mode__: 'Full',
            __secretName__: 'a',
          },
          {
            Environment: 'DEV',
            Project: null,
            __mode__: 'Full',
            __secretName__: 'b',
          },
          {
            Environment: null,
            Project: null,
            __mode__: 'Full',
            __secretName__: 'c',
          },
        ]),
        kubernetes(
          [
            {
              Environment: null,
              Project: 'billing',
              __mode__: 'Full',
              __secretName__: 'a',
            },
          ],
          { _id: 'k8s-2', namespace: 'other' },
        ),
      ];

      const results = await deliver(asRead());

      expect(writes().map((el) => el.url + ' ' + el.name)).toEqual([
        '/api/v1/namespaces/billing/secrets a',
        '/api/v1/namespaces/billing/secrets c',
        '/api/v1/namespaces/other/secrets a',
      ]);
      expect(
        results.map((el) => [el.connectionId, el.definition, el.destination]),
      ).toEqual([
        ['k8s-1', 1, 'billing/a'],
        ['k8s-1', 3, 'billing/c'],
        ['k8s-2', 1, 'other/a'],
      ]);
    });

    it('a failed write does not stop the next, and is reported without the token', async () => {
      connections = [
        kubernetes([
          {
            Environment: null,
            Project: null,
            __mode__: 'Full',
            __secretName__: 'denied',
          },
          {
            Environment: null,
            Project: null,
            __mode__: 'Full',
            __secretName__: 'allowed',
          },
        ]),
      ];
      cluster.failures.set('/api/v1/namespaces/billing/secrets', 403);
      cluster.failures.set('/api/v1/namespaces/billing/secrets/denied', 403);

      const results = await deliver(asRead());

      expect(results.map((el) => el.outcome)).toEqual(['failed', 'failed']);
      expect(results[0].error).toBe(
        'The access token is not allowed to do this (403 Forbidden): secrets is forbidden',
      );
      expect(JSON.stringify(results)).not.toContain(TOKEN);
      expect(JSON.stringify(results)).not.toContain(DB_PASSWORD);
      expect(results.map((el) => el.destination)).toEqual([
        'billing/denied',
        'billing/allowed',
      ]);
    });

    it('a disabled connection is skipped; one saved without the flag is not', async () => {
      const item = {
        Environment: null,
        Project: null,
        __mode__: 'Full',
        __secretName__: 's',
      };
      connections = [
        kubernetes([item], { enabled: false }),
        kubernetes([item], { _id: 'k8s-2', enabled: undefined }),
      ];

      const results = await deliver(asRead());

      expect(results.map((el) => el.outcome)).toEqual(['skipped', 'succeeded']);
      expect(writes()).toHaveLength(1);
    });

    it('sends nothing for names that are not valid in Kubernetes', async () => {
      connections = [
        kubernetes([
          {
            Environment: null,
            Project: null,
            __mode__: 'Full',
            __secretName__: '../../x',
          },
          {
            Environment: null,
            Project: null,
            __mode__: 'Full',
            __secretName__: 'a?b#c',
          },
          {
            Environment: null,
            Project: null,
            __mode__: 'Full',
            __secretName__: 'a%2Fb',
          },
        ]),
        kubernetes(
          [
            {
              Environment: null,
              Project: null,
              __mode__: 'Full',
              __secretName__: 'ok',
            },
          ],
          { _id: 'k8s-2', namespace: 'kube/system' },
        ),
      ];

      const results = await deliver(asRead());

      expect(cluster.requests).toEqual([]);
      expect(results.map((el) => el.outcome)).toEqual([
        'failed',
        'failed',
        'failed',
        'failed',
      ]);
      expect(results[0].error).toContain(
        '"../../x" is not a valid Secret name',
      );
      expect(results[3].error).toContain(
        '"kube/system" is not a valid namespace',
      );
    });

    it('nothing is written when no definition matches', async () => {
      connections = [
        kubernetes([{ Environment: 'DEV', Project: null, __mode__: 'Full' }]),
      ];

      expect(await deliver(asRead())).toEqual([]);
      expect(cluster.requests).toEqual([]);
    });

    it('a template that no longer exists is a failure', async () => {
      connections = [
        kubernetes([
          {
            Environment: null,
            Project: null,
            __mode__: 'Variable',
            __variableName__: 'k',
            __template__: 'removed',
          },
        ]),
      ];

      const [result] = await deliver(asRead());

      expect(result.outcome).toBe('failed');
      expect(result.error).toBe(
        'The template of the definition no longer exists',
      );
      expect(writes()).toEqual([]);
    });
  });

  describe('plan', () => {
    it('is what is then run, with the outcome pending', async () => {
      connections = [
        kubernetes([{ Environment: 'PROD', Project: null, __mode__: 'Full' }]),
      ];

      const plan = await service.planDelivery(justSaved());

      expect(plan.operations.map((el) => el.result)).toEqual([
        {
          integration: 'KubernetesConnection',
          connectionId: 'k8s-1',
          definition: 1,
          destination: 'billing/billing',
          destinationKey: JSON.stringify([
            'k8s',
            cluster.url,
            'billing',
            'billing',
          ]),
          configurationId: 'configuration',
          version: 3,
          outcome: 'pending',
        },
      ]);
      expect(
        JSON.stringify(plan.operations.map((el) => el.result)),
      ).not.toContain(TOKEN);
    });
  });
});

describe('Matching definitions', () => {
  const bases = configurationBasesOf(
    [{ name: 'Environment' }, { name: 'Project' }, { name: 'Region' }],
    { Environment: 'PROD', Project: 'billing' },
  );

  it('bases a configuration does not use are null, never undefined', () => {
    expect(bases).toEqual({
      Environment: 'PROD',
      Project: 'billing',
      Region: null,
    });
  });

  // Configuration: Environment PROD, Project billing, no Region
  it.each([
    ['the same values', { Environment: 'PROD', Project: 'billing' }, true],
    [
      'any value (null), with or without a value',
      { Environment: null, Project: null, Region: null },
      true,
    ],
    [
      'another value',
      { Environment: 'DEV', Project: 'billing', Region: null },
      false,
    ],
    // Saved before Region was added: keeps matching configurations without it
    [
      'empty value only (missing)',
      { Environment: 'PROD', Project: 'billing' },
      true,
    ],
    [
      'empty value only (empty string)',
      { Environment: 'PROD', Project: 'billing', Region: '' },
      true,
    ],
    [
      'empty value only, for a base with a value',
      { Environment: 'PROD', Region: null },
      false,
    ],
    [
      'a value of a base the configuration does not use',
      { Environment: 'PROD', Project: 'billing', Region: 'eu' },
      false,
    ],
    // A removed base is not a base any more
    [
      'a removed base',
      { Environment: 'PROD', Project: 'billing', Region: null, Old: 'x' },
      true,
    ],
  ])('%s', (_, item, matches) => {
    expect(matchesDefinition(item, bases)).toBe(matches);
  });
});

describe('Matching rules before 4.0.0', () => {
  const names = ['Environment', 'Project', 'Region'];

  it('SCP: null meant no value, it becomes missing', () => {
    expect(
      migratedDefinition(
        'SCP',
        {
          Environment: 'PROD',
          Project: null,
          path: '/a',
          template: { id: 't' },
        },
        names,
      ),
    ).toEqual({ Environment: 'PROD', path: '/a', template: { id: 't' } });
  });

  it.each(['AWSConnection', 'AzureConnection'])(
    '%s: missing or empty meant any value, it becomes null',
    (system) => {
      expect(
        migratedDefinition(system, { Environment: 'PROD', Project: '' }, names),
      ).toEqual({ Environment: 'PROD', Project: null, Region: null });
    },
  );

  it('Kubernetes: unchanged', () => {
    const item = { Environment: null, __mode__: 'Full' };
    expect(migratedDefinition('KubernetesConnection', item, names)).toEqual(
      item,
    );
  });

  it('keeps what it matched, with the current rules', () => {
    const bases = configurationBasesOf(
      names.map((name) => ({ name })),
      { Environment: 'PROD' },
    );
    // AWS: any Project, any Region
    const aws = migratedDefinition(
      'AWSConnection',
      { Environment: 'PROD' },
      names,
    );
    expect(matchesDefinition(aws, bases)).toBe(true);
    expect(
      matchesDefinition(aws, { ...bases, Project: 'billing', Region: 'eu' }),
    ).toBe(true);
    // SCP: exactly no Project and no Region
    const scp = migratedDefinition(
      'SCP',
      { Environment: 'PROD', Project: null, Region: null },
      names,
    );
    expect(matchesDefinition(scp, bases)).toBe(true);
    expect(matchesDefinition(scp, { ...bases, Project: 'billing' })).toBe(
      false,
    );
  });
});

describe('Migration of matching rules at startup', () => {
  // A collection that applies $set when the filter's matching is still old
  const collectionOf = (docs: any[]) => ({
    find: (filter: any) => ({
      toArray: async () =>
        docs.filter(
          (el) =>
            filter.system.$in.includes(el.system) &&
            el.matching !== filter.matching.$ne,
        ),
    }),
    updateOne: async (filter: any, update: any) => {
      const doc = docs.find(
        (el) => el._id === filter._id && el.matching !== filter.matching.$ne,
      );
      if (doc) {
        Object.assign(doc, update.$set);
      }
    },
  });

  const serviceOf = (docs: any[]) => {
    const service: any = Object.create(ConnectionsService.prototype);
    service.logger = { log: jest.fn() };
    service.baseConfigurationModel = {
      find: async () => [{ name: 'Environment' }, { name: 'Project' }],
    };
    service.connectionModel = { collection: collectionOf(docs) };
    return service;
  };

  it('rewrites old connections once, and only those', async () => {
    const docs: any[] = [
      {
        _id: 1,
        system: 'SCP',
        items: [{ Environment: 'PROD', Project: null }],
      },
      { _id: 2, system: 'AWSConnection', items: [{ Environment: 'PROD' }] },
      // Saved with the current rules: null is any value, left as it is
      {
        _id: 3,
        system: 'SCP',
        matching: MATCHING_VERSION,
        items: [{ Environment: null }],
      },
      { _id: 4, system: 'LDAP' },
    ];
    const service = serviceOf(docs);

    await service.migrateMatching();
    await service.migrateMatching();

    expect(docs[0]).toEqual({
      _id: 1,
      system: 'SCP',
      matching: MATCHING_VERSION,
      items: [{ Environment: 'PROD' }],
    });
    expect(docs[1].items).toEqual([{ Environment: 'PROD', Project: null }]);
    expect(docs[2].items).toEqual([{ Environment: null }]);
    expect(docs[3]).toEqual({ _id: 4, system: 'LDAP' });
    expect(service.logger.log).toHaveBeenCalledTimes(1);
  });
});

describe('Kubernetes names and URLs', () => {
  const bases = { Environment: 'PROD', Project: 'Billing' };

  it.each([
    [{}, 'billing'],
    [{ __secretName__: 'app' }, 'app'],
    [{ __secretName__: '{Project}-{Environment}' }, 'billing-prod'],
    [{ __secretName__: '{Project}.{Project}' }, 'billing.billing'],
  ])('%j is written to %s', (item, name) => {
    expect(kubernetesSecretName(item, bases)).toEqual({ name });
  });

  it('the name of the last base used, when the definition has none', () => {
    expect(
      kubernetesSecretName({}, { Environment: 'PROD', Project: null }),
    ).toEqual({ name: 'prod' });
  });

  it.each([
    [{ __secretName__: '{Region}' }, 'has no value'],
    [{ __secretName__: '{Project}-{Unknown}' }, 'is not a valid Secret name'],
    [{ __secretName__: 'a/b' }, 'is not a valid Secret name'],
    [{ __secretName__: 'a?b' }, 'is not a valid Secret name'],
    [{ __secretName__: 'a#b' }, 'is not a valid Secret name'],
    [{ __secretName__: 'a%2Fb' }, 'is not a valid Secret name'],
    [{ __secretName__: 'zażółć' }, 'is not a valid Secret name'],
    [{ __secretName__: '-a' }, 'is not a valid Secret name'],
    [{ __secretName__: 'a'.repeat(254) }, 'is not a valid Secret name'],
  ])('%j is not written', (item, error) => {
    expect(
      kubernetesSecretName(item, { ...bases, Region: null }).error,
    ).toContain(error);
  });

  it('a configuration without base values has no name', () => {
    expect(
      kubernetesSecretName({}, { Environment: null, Project: null }).error,
    ).toContain('No Secret name');
  });

  it.each([
    ['billing', undefined],
    ['a'.repeat(63), undefined],
    ['a'.repeat(64), 'is not a valid namespace'],
    ['kube.system', 'is not a valid namespace'],
    ['Billing', 'is not a valid namespace'],
    ['a/b', 'is not a valid namespace'],
    ['', 'The namespace is empty'],
  ])('namespace %s', (namespace, error) => {
    const result = kubernetesNamespaceError(namespace);
    if (error) {
      expect(result).toContain(error);
    } else {
      expect(result).toBeUndefined();
    }
  });

  it('keeps the URL of the cluster, with its path and port', () => {
    expect(
      kubernetesSecretsUrl('https://proxy.local:8443/k8s/prod', 'a', 'b'),
    ).toBe('https://proxy.local:8443/k8s/prod/api/v1/namespaces/a/secrets/b');
    expect(kubernetesSecretsUrl('https://c.local', 'a')).toBe(
      'https://c.local/api/v1/namespaces/a/secrets',
    );
  });

  it('encodes the namespace and the name as path segments, once', () => {
    expect(kubernetesSecretsUrl('https://c', 'a/b?c', 'd%2F#')).toBe(
      'https://c/api/v1/namespaces/a%2Fb%3Fc/secrets/d%252F%23',
    );
  });
});

describe('Destinations', () => {
  it('are the same whichever way the cluster or the server is written', () => {
    const key = (url: string) =>
      destinationKeyOf(
        'KubernetesConnection',
        { url, namespace: 'n' },
        {},
        's',
      );
    expect(key('https://K8S.example.com/')).toBe(
      key('https://k8s.example.com:443'),
    );
    expect(key('https://k8s.example.com/a/')).toBe(
      key('https://k8s.example.com:443/a'),
    );
    expect(key('https://k8s.example.com')).not.toBe(
      key('http://k8s.example.com'),
    );
    expect(
      destinationKeyOf('KubernetesConnection', { url: 'x' }, {}, undefined),
    ).toBeUndefined();

    const scp = (host: string, port?: number) =>
      destinationKeyOf('SCP', { host, port }, { path: '/etc/app.json' });
    expect(scp('Server.example.com')).toBe(scp('server.example.com', 22));
    expect(scp('server.example.com', 2222)).not.toBe(scp('server.example.com'));
  });

  it('may have received a request without an answer', () => {
    expect(isAmbiguousError({ code: 'ECONNABORTED' })).toBe(true);
    expect(isAmbiguousError({ code: 'ECONNRESET' })).toBe(true);
    expect(isAmbiguousError({ message: 'socket hang up' })).toBe(true);
    // Never sent, or answered
    expect(isAmbiguousError({ code: 'ECONNREFUSED' })).toBe(false);
    expect(isAmbiguousError({ code: 'ENOTFOUND' })).toBe(false);
    expect(
      isAmbiguousError({ code: 'ECONNABORTED', response: { status: 500 } }),
    ).toBe(false);
  });
});

describe('Errors of deliveries', () => {
  it.each([
    [
      { response: { status: 401 } },
      'The access token was not accepted (401 Unauthorized)',
    ],
    [{ code: 'ECONNREFUSED' }, 'Could not connect (ECONNREFUSED)'],
    [{ code: 'ECONNABORTED' }, 'No answer in time'],
    [
      { response: { status: 422, data: { message: 'invalid' } } },
      'Rejected with 422: invalid',
    ],
  ])('%j', (error, message) => {
    expect(deliveryErrorOf(error)).toBe(message);
  });

  it('removes the secrets given', () => {
    expect(
      deliveryErrorOf(new Error(`token ${TOKEN} refused`), [TOKEN, undefined]),
    ).toBe('token *** refused');
  });
});
