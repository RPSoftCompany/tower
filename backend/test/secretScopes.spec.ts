import { decryptVaultToken, encryptVaultToken } from '../src/crypto/secrets';
import { useTestKeys } from './testKeys';
import { ConnectionsService } from '../src/modules/connections/connections.service';
import { mergeVaultTokens } from '../src/modules/connections/credentials';
import {
  allowsSecret,
  prefixesOf,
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
    // A prefix, not a pattern: "dev" also allows "development"
    [['dev'], 'development/db', true],
  ])('%j allows %s: %s', (prefixes, reference, allowed) => {
    expect(allowsSecret(prefixes, reference)).toBe(allowed);
  });

  it('are saved trimmed, without empty ones and duplicates', () => {
    expect(prefixesOf([' dev/ ', '', 'dev/', 'shared/'], 'p')).toEqual([
      'dev/',
      'shared/',
    ]);
    expect(prefixesOf(null, 'p')).toEqual([]);
    expect(prefixesOf(undefined, 'p')).toBeUndefined();
    expect(() => prefixesOf('dev/', 'p')).toThrow('p must be a list');
    expect(() => prefixesOf([1], 'p')).toThrow('p must be a list');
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

describe('Secrets a configuration refers to', () => {
  const allBases: any = [{ name: 'Project' }, { name: 'Environment' }];
  const dev = { Project: 'billing', Environment: 'dev' };

  const serviceOf = ({ vault = null, aws = [], azure = [] }: any) => {
    const service: any = Object.create(ConnectionsService.prototype);
    service.connectionModel = { findOne: async () => vault };
    service.getAWSConnections = async () => aws;
    service.getAzureConnections = async () => azure;
    return service;
  };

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
        { name: 'db', type: 'Vault', value: 'anything' },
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
      service.getVaultVariable({ Environment: 'dev' }, 'prod/db'),
    ).rejects.toThrow('The secret "prod/db" is not among');
    expect(service.requestVault).not.toHaveBeenCalled();
    await expect(
      service.getVaultVariable({ Environment: 'dev' }, 'dev/db'),
    ).resolves.toBe('secret-value');

    await expect(
      service.getAWSSMVariable(
        [{ items: [{ Environment: null, __prefixes__: ['dev-'] }] }],
        { Environment: 'dev' },
        'prod-key',
      ),
    ).rejects.toThrow('The secret "prod-key" is not among');
  });
});
