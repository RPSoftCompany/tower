import http from 'node:http';
import { AddressInfo } from 'node:net';
import { BadRequestException } from '@nestjs/common';
import { SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { SecretClient } from '@azure/keyvault-secrets';
import { awsValueOf, V1Service } from '../src/modules/v1/v1.service';
import {
  decryptVaultToken,
  encryptCredential,
  encryptVaultToken,
} from '../src/crypto/secrets';
import { useTestKeys } from './testKeys';
import { ConnectionsService } from '../src/modules/connections/connections.service';
import { mergeVaultTokens } from '../src/modules/connections/credentials';
import {
  allowsSecret,
  isSameVaultSecret,
  parseSecretReference,
  prefixesOf,
  SecretType,
  vaultSecretUrl,
  VaultReference,
} from '../src/modules/connections/secretScopes';

// Keys of the whole file: values below are encrypted when it is loaded
useTestKeys();

describe('Prefixes of secrets', () => {
  it.each([
    [undefined, 'prod/db', true],
    [[], 'prod/db', true],
    [['dev/'], 'dev/db', true],
    [['dev/', 'shared/'], 'shared/key', true],
    [['dev/'], 'prod/db', false],
    // Whole parts of the path: "dev" does not allow "development"
    [['dev'], 'development/db', false],
    [['dev'], 'dev/db', true],
    [['secret/data/dev'], 'secret/data/dev/team/db/password', true],
    [['secret/data/dev'], 'secret/data/dev-old/db/password', false],
    [['secret/data/dev/'], 'secret/data/devil/password', false],
    // With "/" at the end, only what is below it
    [['secret/data/dev'], 'secret/data/dev', true],
    [['secret/data/dev/'], 'secret/data/dev', false],
    // One value of one secret
    [['secret/data/dev/db/user'], 'secret/data/dev/db/user', true],
    [['secret/data/dev/db/user'], 'secret/data/dev/db/password', false],
    // Vault paths distinguish the case
    [['dev/'], 'DEV/db', false],
    // Saved before they were validated, or not a list: they allow nothing
    [['dev/../'], 'dev/db', false],
    [['/dev/'], 'dev/db', false],
    [['*'], 'dev/db', false],
    [[''], 'dev/db', false],
    [[null], 'dev/db', false],
    ['dev/', 'dev/db', false],
    [{}, 'dev/db', false],
    [['../', 'dev/'], 'dev/db', true],
  ])('%j allows %s: %s', (prefixes, reference, allowed) => {
    expect(
      allowsSecret(prefixes, parseSecretReference('Vault', reference)),
    ).toBe(allowed);
  });

  it.each<[SecretType, string[], string, boolean]>([
    // Beginnings of names, as documented
    ['AWS SM', ['prod/'], 'prod/billing/db', true],
    ['AWS SM', ['billing-dev-'], 'billing-dev-key', true],
    ['AWS SM', ['billing-dev-'], 'billing-prod-key', false],
    // Names in Secrets Manager are text, "/" and "." mean nothing there
    ['AWS SM', ['prod/'], 'prod/../dev', true],
    ['AWS SM', ['prod/'], 'PROD/db', false],
    // A name never allows ARNs, and an ARN never allows names
    [
      'AWS SM',
      ['a'],
      `arn:aws:secretsmanager:eu-west-1:123456789012:secret:b`,
      false,
    ],
    [
      'AWS SM',
      ['arn'],
      `arn:aws:secretsmanager:eu-west-1:123456789012:secret:b`,
      false,
    ],
    ['AWS SM', ['arn'], 'arnold', true],
    [
      'AWS SM',
      ['arn:aws:secretsmanager:eu-west-1:123456789012:secret:prod/'],
      'arn:aws:secretsmanager:eu-west-1:123456789012:secret:prod/db-AbCdEf',
      true,
    ],
    [
      'AWS SM',
      ['arn:aws:secretsmanager:eu-west-1:123456789012:secret:prod/'],
      'arn:aws:secretsmanager:eu-west-1:999999999999:secret:prod/db-AbCdEf',
      false,
    ],
    ['AZURE keyVault', ['billing-'], 'billing-db-password', true],
    ['AZURE keyVault', ['billing-'], 'payroll-db', false],
    // The same secret in Key Vault
    ['AZURE keyVault', ['billing-'], 'Billing-DB', true],
  ])('%s: %j allows %s: %s', (type, prefixes, reference, allowed) => {
    expect(allowsSecret(prefixes, parseSecretReference(type, reference))).toBe(
      allowed,
    );
  });

  it('are saved trimmed, without duplicates', () => {
    expect(prefixesOf('Vault', [' dev/ ', 'dev/', 'shared/'], 'p')).toEqual([
      'dev/',
      'shared/',
    ]);
    expect(prefixesOf('Vault', null, 'p')).toEqual([]);
    expect(prefixesOf('Vault', undefined, 'p')).toBeUndefined();
    expect(() => prefixesOf('Vault', 'dev/', 'p')).toThrow('p must be a list');
    expect(() => prefixesOf('Vault', [1], 'p')).toThrow('p must be a list');
  });

  it.each<[SecretType, string]>([
    // Alone, an empty one would mean any secret
    ['Vault', ''],
    ['Vault', '  '],
    ['Vault', '/'],
    ['Vault', '/secret/data/dev/'],
    ['Vault', 'secret//data'],
    ['Vault', 'secret/data/dev//'],
    ['Vault', 'secret/data/dev/../'],
    ['Vault', './secret'],
    ['Vault', 'secret/data/%64ev/'],
    ['Vault', 'secret\\data'],
    ['Vault', 'secret/data/dev/*'],
    ['Vault', 'secret/data/dev?x'],
    ['AWS SM', 'prod/*'],
    ['AWS SM', 'prod db'],
    ['AWS SM', 'prod:'],
    ['AZURE keyVault', 'prod/'],
    ['AZURE keyVault', 'prod_'],
    ['AZURE keyVault', '*'],
  ])('are refused when not valid, %s: "%s"', (type, prefix) => {
    expect(() => prefixesOf(type, ['dev', prefix], 'p')).toThrow(
      'p has a prefix that is not valid',
    );
  });

  it('of a Vault token are kept when the token is', () => {
    const saved = [
      { base: 'Environment', name: 'dev', token: 'enc', prefixes: ['dev/'] },
    ];
    expect(
      mergeVaultTokens(
        {},
        saved,
        [{ base: 'Environment', name: 'dev' }],
        false,
      ),
    ).toEqual([saved[0]]);
    expect(
      mergeVaultTokens(
        {},
        saved,
        [{ base: 'Environment', name: 'dev', prefixes: ['other/'] }],
        false,
      )[0].prefixes,
    ).toEqual(['other/']);
  });

  it('of a Vault token: a token is kept only on the same server', () => {
    const vault = { _id: 'v', system: 'Vault', url: 'https://vault:8200' };
    const [token] = mergeVaultTokens(
      vault,
      [],
      [{ base: 'Environment', name: 'dev', token: 't' }],
      false,
    );
    expect(token.token).toMatch(/^tv3\./);
    expect(decryptVaultToken(vault, token)).toBe('t');

    expect(() =>
      mergeVaultTokens(
        { ...vault, url: 'https://other:8200' },
        [token],
        [{ base: 'Environment', name: 'dev' }],
        true,
      ),
    ).toThrow('enter it again');
  });
});

// References whose meaning depends on who reads them
const UNSAFE_VAULT = [
  'dev/../prod/db',
  'dev/./db',
  '../dev/db',
  'dev/..',
  'dev/%2e%2e/prod/db',
  'dev/%2E./prod/db',
  'dev/%252e%252e/prod/db',
  'dev%2f..%2fprod/db',
  'dev/..\\prod/db',
  'dev\\db',
  'dev/.\t./prod/db',
  'dev/..\n/prod/db',
  'dev/db\0',
  'dev/\u200b../db',
  'dev/\ud800/db',
  'dev//db',
  '/dev/db',
  'dev/db/',
  'dev/ ../prod/db',
  ' dev/db',
  'dev/db?list=true/key',
  'dev/db#/key',
  'dev',
  '',
];

describe('References to secrets', () => {
  it.each(UNSAFE_VAULT)('of Vault are refused: %j', (value) => {
    expect(() => parseSecretReference('Vault', value, 'db')).toThrow(
      /^Variable db has a reference to a secret of Vault that is not valid: /,
    );
  });

  it.each([undefined, null, 1, true, ['dev/db'], { a: 1 }])(
    'that are not text are refused: %j',
    (value) => {
      for (const type of ['Vault', 'AWS SM', 'AZURE keyVault'] as const) {
        expect(() => parseSecretReference(type, value)).toThrow(
          'is not a text',
        );
      }
    },
  );

  it.each<[SecretType, string]>([
    ['AWS SM', ''],
    ['AWS SM', ' prod/db'],
    ['AWS SM', 'prod\\db'],
    ['AWS SM', 'prod%2fdb'],
    ['AWS SM', 'prod/db\n'],
    ['AWS SM', 'arn:aws:s3:::bucket'],
    ['AWS SM', 'arn:aws:secretsmanager:eu-west-1:1:secret:x'],
    ['AZURE keyVault', ''],
    ['AZURE keyVault', '..'],
    ['AZURE keyVault', 'name/version'],
    ['AZURE keyVault', 'name?x=1'],
    ['AZURE keyVault', 'name\n'],
    ['AZURE keyVault', 'a'.repeat(128)],
  ])('of %s are refused: %j', (type, value) => {
    expect(() => parseSecretReference(type, value)).toThrow('is not valid');
  });

  it.each<[SecretType, string]>([
    ['Vault', 'secret/data/billing/db/password'],
    ['Vault', 'team/kv/data/a.b..c/my app/pass word'],
    ['Vault', 'secret/data/user@example.com/a+b:c;d,e=f&g'],
    ['Vault', 'secret/data/zażółć/hasło'],
    ['AWS SM', 'prod/billing/db'],
    ['AWS SM', 'rds!db-0a1b2c'],
    ['AWS SM', 'arn:aws:secretsmanager:eu-west-1:123456789012:secret:x-AbCdEf'],
    ['AWS SM', 'arn:aws-cn:secretsmanager:cn-north-1:123456789012:secret:x'],
    ['AZURE keyVault', 'billing-db-password'],
  ])('of %s are kept as they are: %s', (type, value) => {
    expect(parseSecretReference(type, value).reference).toBe(value);
  });

  it('that are refused are not repeated: they can be secrets', () => {
    expect(() =>
      parseSecretReference('AZURE keyVault', 'hunter2!pass', 'db'),
    ).toThrow(expect.not.objectContaining({ message: /hunter2/ }));
    try {
      parseSecretReference('Vault', 'hunter2', 'db');
    } catch (e) {
      expect(e.message).not.toContain('hunter2');
    }
  });

  it('become the URL that was authorized', () => {
    const of = (value: string) =>
      parseSecretReference('Vault', value) as VaultReference;

    expect(vaultSecretUrl('https://v:8200', of('secret/data/a b/ł/k'))).toBe(
      'https://v:8200/v1/secret/data/a%20b/%C5%82',
    );
    // The path of a proxy stays; "/" at its end is not doubled
    expect(vaultSecretUrl('https://p/vault/', of('a/b/k'))).toBe(
      'https://p/vault/v1/a/b',
    );
    for (const server of [
      '',
      'v:8200/x',
      'ftp://v',
      'https://v?a=',
      'https://v/#x',
    ]) {
      expect(vaultSecretUrl(server, of('a/b/k'))).toBeNull();
    }
  });

  it('are followed only to the same secret on the same server', () => {
    const secret = parseSecretReference('Vault', 'a/b/k') as VaultReference;
    const from = 'https://p/vault/v1/a/b';
    const same = (to: string, start = from) =>
      isSameVaultSecret(start, to, secret);

    expect(same('https://p/vault/v1/a/b')).toBe(true);
    expect(same('https://p/v1/a/b')).toBe(true);
    expect(same('https://p:443/v1/a/b')).toBe(true);
    expect(same('https://p/v1/a/c')).toBe(false);
    expect(same('https://p/v1/a/b?x=1')).toBe(false);
    expect(same('http://p/v1/a/b')).toBe(false);
    // Another server gets nothing, also for the same secret: not even the
    // active server of a cluster
    expect(same('https://active:8200/v1/a/b')).toBe(false);
    expect(same('https://active/vault/v1/a/b')).toBe(false);
    expect(same('https://p:8200/v1/a/b')).toBe(false);
    expect(same('https://P.evil/v1/a/b')).toBe(false);
    // From http to https on the same host only
    expect(same('https://p:8200/v1/a/b', 'http://p:8200/v1/a/b')).toBe(true);
    expect(same('https://p/v1/a/b', 'http://p:8200/v1/a/b')).toBe(true);
    expect(same('https://q/v1/a/b', 'http://p:8200/v1/a/b')).toBe(false);
  });
});

describe('Secrets a configuration refers to', () => {
  const allBases: any = [{ name: 'Project' }, { name: 'Environment' }];
  const dev = { Project: 'billing', Environment: 'dev' };

  const serviceOf = ({ vault = null, aws = [], azure = [] }: any) => {
    const service: any = Object.create(ConnectionsService.prototype);
    service.connectionModel = { findOne: async () => vault };
    service.openReads = new Set();
    service.getAWSConnections = async () => aws;
    service.getAzureConnections = async () => azure;
    service.logger = { warn: jest.fn(), error: jest.fn(), log: jest.fn() };
    return service;
  };

  const { signal } = new AbortController();

  // As stored: tokens encrypted
  const vault: any = {
    _id: 'vault',
    system: 'Vault',
    enabled: true,
    useGlobalToken: false,
    url: 'http://vault',
  };
  vault.tokens = [
    { base: 'Environment', name: 'dev', token: 't1', prefixes: ['dev/'] },
    { base: 'Environment', name: 'prod', token: 't2', prefixes: [] },
  ].map((el) => ({ ...el, token: encryptVaultToken(vault, el) }));

  const check = (service: any, configuration: any, variables: any[]) =>
    service.checkConstantSecretReferences(
      allBases,
      variables.map((el) => ({ ...el, forced: true })),
      [{ ...configuration, variables: [] }],
    );

  it('are refused outside the prefixes of the Vault token used', async () => {
    const service = serviceOf({ vault });
    await expect(
      check(service, dev, [{ name: 'db', type: 'Vault', value: 'prod/db' }]),
    ).rejects.toThrow(
      'Variable db refers to "prod/db", which is not among the secrets allowed',
    );
    await expect(
      check(service, dev, [{ name: 'db', type: 'Vault', value: 'dev/db' }]),
    ).resolves.toBeUndefined();
    // A token without prefixes reads what it can, as before
    await expect(
      check(service, { ...dev, Environment: 'prod' }, [
        { name: 'db', type: 'Vault', value: 'any/secret' },
      ]),
    ).resolves.toBeUndefined();
  });

  it('use the prefixes of the shared Vault token', async () => {
    const service = serviceOf({
      vault: {
        ...vault,
        useGlobalToken: true,
        globalToken: 'g',
        globalTokenPrefixes: ['shared/'],
      },
    });
    await expect(
      check(service, dev, [{ name: 'db', type: 'Vault', value: 'dev/db' }]),
    ).rejects.toThrow('not among the secrets allowed');
  });

  it('use the prefixes of the first matching AWS and Azure rule', async () => {
    const service = serviceOf({
      aws: [
        { enabled: false, items: [{ Project: null, Environment: null }] },
        {
          items: [
            {
              Project: null,
              Environment: 'dev',
              __prefixes__: ['billing-dev-'],
            },
            { Project: null, Environment: null },
          ],
        },
      ],
      azure: [{ items: [{ Project: null, Environment: null }] }],
    });
    await expect(
      check(service, dev, [
        { name: 'key', type: 'AWS SM', value: 'billing-prod-key' },
      ]),
    ).rejects.toThrow('Variable key refers to "billing-prod-key"');
    await expect(
      check(service, dev, [
        { name: 'key', type: 'AWS SM', value: 'billing-dev-key' },
        { name: 'other', type: 'AZURE keyVault', value: 'any-name' },
      ]),
    ).resolves.toBeUndefined();
  });

  it('are not checked where no credential would read them', async () => {
    await expect(
      check(serviceOf({}), dev, [
        { name: 'db', type: 'Vault', value: 'prod/db' },
        { name: 'key', type: 'AWS SM', value: 'prod-key' },
      ]),
    ).resolves.toBeUndefined();
  });

  it('come from constants only where they apply', async () => {
    const service = serviceOf({ vault });
    // The configuration has its own variable: a constant not forced keeps it
    await expect(
      service.checkConstantSecretReferences(
        allBases,
        [{ name: 'db', type: 'Vault', value: 'prod/db', addIfAbsent: true }],
        [{ ...dev, variables: [{ name: 'db', type: 'string', value: 'x' }] }],
      ),
    ).resolves.toBeUndefined();
  });

  it('are refused when read, outside the prefixes', async () => {
    const service = serviceOf({ vault });
    service.requestVault = jest.fn(async () => 'secret-value');
    await expect(
      service.getVaultVariable(
        vault,
        { Environment: 'dev' },
        'prod/db',
        undefined,
        signal,
      ),
    ).rejects.toThrow('The secret "prod/db" is not among');
    expect(service.requestVault).not.toHaveBeenCalled();
    await expect(
      service.getVaultVariable(
        vault,
        { Environment: 'dev' },
        'dev/db',
        undefined,
        signal,
      ),
    ).resolves.toBe('secret-value');

    await expect(
      service.getAWSSMVariable(
        [{ items: [{ Environment: null, __prefixes__: ['dev-'] }] }],
        { Environment: 'dev' },
        'prod-key',
        undefined,
        signal,
      ),
    ).rejects.toThrow('The secret "prod-key" is not among');
  });

  it('are refused when saved, if not valid, also without a credential', async () => {
    for (const service of [serviceOf({ vault }), serviceOf({})]) {
      await expect(
        check(service, dev, [
          { name: 'db', type: 'Vault', value: 'dev/../prod/db' },
        ]),
      ).rejects.toThrow('Variable db has a reference to a secret of Vault');
      // Constants, also when they apply to no configuration yet
      await expect(
        service.checkConstantSecretReferences(
          allBases,
          [{ name: 'key', type: 'AZURE keyVault', value: '../keys' }],
          [],
        ),
      ).rejects.toThrow('Variable key has a reference to a secret of Azure');
    }
  });

  it('are requested from Vault only as authorized', async () => {
    const requests: Array<{ url: string; token: unknown }> = [];
    const answers: Record<string, any> = {
      '/v1/dev': { data: { data: { db: 'dev-secret' } } },
      '/v1/dev/a%20b': { data: { data: { db: 'spaced' } } },
      '/v1/prod': { data: { data: { db: 'PROD-SECRET' } } },
    };
    // Another server, which answers for any secret
    const other = http.createServer((req, res) => {
      requests.push({
        url: `other ${req.url}`,
        token: req.headers['x-vault-token'],
      });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ data: { data: { db: 'from another' } } }));
    });
    await new Promise<void>((resolve) => other.listen(0, '127.0.0.1', resolve));
    const otherPort = (other.address() as AddressInfo).port;

    const server = http.createServer((req, res) => {
      requests.push({ url: req.url, token: req.headers['x-vault-token'] });
      if (req.url === '/v1/dev/moved') {
        res.writeHead(307, { location: '/v1/prod' });
        return res.end();
      }
      if (req.url === '/v1/dev/away') {
        res.writeHead(307, {
          location: `http://localhost:${otherPort}/v1/dev/away`,
        });
        return res.end();
      }
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(answers[req.url] ?? {}));
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );

    try {
      const real: any = {
        ...vault,
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      };
      real.tokens = [
        { base: 'Environment', name: 'dev', token: 't1', prefixes: ['dev'] },
      ].map((el) => ({ ...el, token: encryptVaultToken(real, el) }));
      const service = serviceOf({ vault: real });
      const read = (value: string) =>
        service.getVaultVariable(
          real,
          { Environment: 'dev' },
          value,
          'db',
          signal,
        );

      await expect(read('dev/db')).resolves.toBe('dev-secret');
      await expect(read('dev/a b/db')).resolves.toBe('spaced');
      expect(requests).toEqual([
        { url: '/v1/dev', token: 't1' },
        { url: '/v1/dev/a%20b', token: 't1' },
      ]);

      // Saved before references were validated: refused, nothing is sent
      requests.length = 0;
      for (const value of [...UNSAFE_VAULT, 'prod/db', 'development/db']) {
        await expect(read(value)).rejects.toThrow('Variable db');
      }
      expect(requests).toEqual([]);

      // A redirect to another secret is not followed
      await expect(read('dev/moved/db')).rejects.toThrow('is not available');
      expect(requests.map((el) => el.url)).toEqual(['/v1/dev/moved']);

      // Nor one to another server, for the same secret: it gets no token
      requests.length = 0;
      await expect(read('dev/away/db')).rejects.toThrow('is not available');
      expect(requests).toEqual([{ url: '/v1/dev/away', token: 't1' }]);
      const warned = service.logger.warn.mock.calls.flat().join('\n');
      expect(warned).toContain(`redirected to http://localhost:${otherPort}`);
      expect(warned).not.toMatch(/t1|dev\/away/);

      // Not a value of the secret
      await expect(read('dev/constructor')).rejects.toThrow('does not exist');
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await new Promise((resolve) => other.close(resolve));
    }
  });

  it('are not requested from AWS and Azure when refused', async () => {
    const aws = jest
      .spyOn(SecretsManagerClient.prototype, 'send')
      .mockImplementation(async () => ({ SecretString: '{}' }) as never);
    const azure = jest
      .spyOn(SecretClient.prototype, 'getSecret')
      .mockImplementation(async () => ({ value: 'v' }) as never);
    const item = (prefixes: string[]) => ({
      Environment: null,
      __prefixes__: prefixes,
    });
    const awsConnection: any = {
      _id: 'aws',
      system: 'AWSConnection',
      region: 'eu-west-1',
      authType: 'environment',
      items: [item(['dev-'])],
    };
    const azureConnection: any = {
      _id: 'azure',
      system: 'AzureConnection',
      tenantId: 'tenant',
      clientId: 'client',
      url: 'https://kv.example',
      items: [item(['dev-'])],
    };
    azureConnection.clientSecret = encryptCredential(
      azureConnection,
      'clientSecret',
      's',
    );

    try {
      const service = serviceOf({});
      const bases = { Environment: 'dev' };
      for (const value of ['prod-key', '..', 'dev-key/../x?', 'dev-key%', '']) {
        await expect(
          service.getAWSSMVariable(
            [awsConnection],
            bases,
            value,
            'key',
            signal,
          ),
        ).rejects.toThrow('Variable key');
        await expect(
          service.getAzureKeyVaultVariable(
            [azureConnection],
            bases,
            value,
            'key',
            signal,
          ),
        ).rejects.toThrow('Variable key');
      }
      expect(aws).not.toHaveBeenCalled();
      expect(azure).not.toHaveBeenCalled();

      await service.getAWSSMVariable(
        [awsConnection],
        bases,
        'dev-key',
        undefined,
        signal,
      );
      await service.getAzureKeyVaultVariable(
        [azureConnection],
        bases,
        'dev-key',
        undefined,
        signal,
      );
      expect((aws.mock.calls[0][0] as any).input.SecretId).toBe('dev-key');
      expect(azure.mock.calls[0][0]).toBe('dev-key');
    } finally {
      aws.mockRestore();
      azure.mockRestore();
    }
  });

  it('are all checked before the first one is read', async () => {
    const connections = serviceOf({ vault });
    connections.requestVault = jest.fn(async () => 'secret-value');
    const v1: any = Object.create(V1Service.prototype);
    v1.connectionsService = connections;
    v1.constantVariablesService = { findByDate: async () => [] };
    const configuration = (...values: string[]) => ({
      ...dev,
      variables: values.map((value, i) => ({
        name: `v${i}`,
        type: 'Vault',
        value,
      })),
    });

    await expect(
      v1.incorporateAll([], allBases, configuration('dev/a', 'dev/../prod/b')),
    ).rejects.toThrow('Variable v1 has a reference');
    expect(connections.requestVault).not.toHaveBeenCalled();

    // The configuration itself is never changed
    const saved = configuration('dev/a');
    const resolved = await v1.incorporateAll([], allBases, saved);
    expect(resolved.variables[0].value).toBe('secret-value');
    expect(saved.variables[0].value).toBe('dev/a');
  });

  it('of AWS that are not JSON are never repeated in an error', () => {
    for (const text of ['hunter2-secret', undefined, 'null']) {
      expect(() => awsValueOf(text, 'password', 'db')).toThrow(
        new BadRequestException(
          'The AWS secret of the variable db is not JSON',
        ),
      );
    }
    expect(awsValueOf('{"password":"p"}', 'password', 'db')).toBe('p');
    expect(awsValueOf('{"password":"p"}', 'constructor', 'db')).toBeUndefined();
  });
});
