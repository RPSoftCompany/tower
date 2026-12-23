import { createHmac, randomBytes } from 'crypto';
import { sign } from 'jsonwebtoken';
import {
  aadOf,
  combinationOf,
  configurationVariableAad,
  constantVariableAad,
} from '../src/crypto/aad';
import {
  DecryptionError,
  InvalidSecretError,
  open,
  parseValue,
  seal,
  secretKey,
} from '../src/crypto/envelope';
import { masterKeyMaterial, unwrapKey, wrapKey } from '../src/crypto/keyring';
import {
  decryptSecret,
  encryptSecret,
  installKeys,
  jwtSigningKey,
  KeyLimitError,
  LoadedKey,
  MAX_ENCRYPTIONS,
  restoreUsage,
  takeUsage,
} from '../src/crypto/keys';
import {
  MasterKeyError,
  parseMasterKey,
  takeMasterKey,
} from '../src/crypto/masterKey';
import {
  assertReadable,
  decryptCredential,
  decryptEffectiveConfigurationPasswords,
  decryptPasswordVariable,
  decryptHeader,
  decryptVariables,
  decryptVaultToken,
  encryptCredential,
  encryptHeader,
  encryptVariables,
  getPasswordDecryptionCount,
  resetPasswordDecryptionCount,
  encryptVaultToken,
  UNREADABLE,
  UnreadableSecretError,
  withCombination,
} from '../src/crypto/secrets';
import { AccessTokenService } from '../src/modules/access-token/access-token.service';
import { clearKeys, useTestKeys } from './testKeys';

// Unit tests: no database or running backend needed.

const MASTER_KEY = 'q2mZQf1uS2kIiN4H0F7m7nq0yC1Wc6l9uJb0m5x8B3A=';

afterAll(() => clearKeys());

describe('master key', () => {
  it('accepts 32 bytes in canonical Base64', () => {
    expect(parseMasterKey(MASTER_KEY)).toHaveLength(32);
    expect(parseMasterKey(randomBytes(32).toString('base64'))).toHaveLength(32);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['too short', randomBytes(31).toString('base64')],
    ['too long', randomBytes(33).toString('base64')],
    ['a passphrase', 'correct horse battery staple, 32ch'],
    ['URL-safe Base64', '-'.repeat(43) + '='],
    ['without padding', MASTER_KEY.slice(0, 43)],
    ['with spaces', ` ${MASTER_KEY}`],
  ])('refuses a key that is %s, without showing it', (_, text) => {
    let error: unknown;
    try {
      parseMasterKey(text);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(MasterKeyError);
    if (text) {
      expect((error as Error).message).not.toContain(text.trim());
    }
  });

  it('refuses a non-canonical encoding of the same bytes', () => {
    // The last character carries 2 unused bits: B and A decode alike
    const other = MASTER_KEY.slice(0, 42) + 'B=';
    expect(Buffer.from(other, 'base64')).toEqual(
      Buffer.from(MASTER_KEY, 'base64'),
    );
    expect(() => parseMasterKey(other)).toThrow(MasterKeyError);
  });

  it('is removed from the environment once read', () => {
    const env: NodeJS.ProcessEnv = { TOWER_MASTER_KEY: MASTER_KEY };
    expect(takeMasterKey(env)).toHaveLength(32);
    expect(env.TOWER_MASTER_KEY).toBeUndefined();

    const invalid: NodeJS.ProcessEnv = { TOWER_MASTER_KEY: 'x' };
    expect(() => takeMasterKey(invalid)).toThrow(MasterKeyError);
    expect(invalid.TOWER_MASTER_KEY).toBeUndefined();
  });
});

describe('AAD', () => {
  it('cannot be forged with separators', () => {
    expect(aadOf('a', 'b')).not.toEqual(aadOf('a,b'));
    expect(aadOf('a', ['b'])).not.toEqual(aadOf('a', 'b'));
    expect(aadOf('a"', 'b')).not.toEqual(aadOf('a', '"b'));
    expect(aadOf('x').toString()).toBe('["tower/aad/v1","x"]');
  });

  it('only contains strings, integers and lists', () => {
    expect(() => aadOf(1.5)).toThrow(TypeError);
    expect(() => aadOf({ a: 1 } as any)).toThrow(TypeError);
    expect(() => aadOf(null as any)).toThrow(TypeError);
  });

  it('describes a combination in a fixed order, without empty bases', () => {
    expect(
      combinationOf({ Project: 'X', Environment: 'PROD', Region: null }),
    ).toEqual([
      ['Environment', 'PROD'],
      ['Project', 'X'],
    ]);
    expect(() => combinationOf(undefined)).toThrow(TypeError);
  });

  it('differs for configurations and constants of the same combination', () => {
    const metadata = { Environment: 'PROD' };
    expect(configurationVariableAad(metadata, 'p')).not.toEqual(
      constantVariableAad(metadata, 'p'),
    );
  });

  it('differs by depth and for the value Empty', () => {
    expect(configurationVariableAad({ A: 'x' }, 'p')).not.toEqual(
      configurationVariableAad({ A: 'x', B: '__NONE__' }, 'p'),
    );
  });
});

describe('tv3 values', () => {
  const key = secretKey(randomBytes(32));
  const keyId = `k_${randomBytes(16).toString('base64url')}`;
  const keyOf = (id: string) => (id === keyId ? key : undefined);
  const aad = aadOf('test');

  it('are decrypted with the same key and AAD', () => {
    const value = seal(key, keyId, aad, Buffer.from('secret ż'));
    expect(value).toMatch(/^tv3\.k_[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]+$/);
    expect(value).not.toContain('secret');
    expect(open(keyOf, aad, value).toString()).toBe('secret ż');
  });

  it('are different each time', () => {
    const plaintext = Buffer.from('x');
    expect(seal(key, keyId, aad, plaintext)).not.toBe(
      seal(key, keyId, aad, plaintext),
    );
  });

  it('hide the length of short values', () => {
    const lengthOf = (text: string) =>
      seal(key, keyId, aad, Buffer.from(text)).length;
    expect(lengthOf('')).toBe(lengthOf('a'.repeat(28)));
    expect(lengthOf('a'.repeat(29))).toBeGreaterThan(lengthOf(''));
  });

  it('keep an empty value', () => {
    const value = seal(key, keyId, aad, Buffer.alloc(0));
    expect(open(keyOf, aad, value)).toHaveLength(0);
  });

  it('cannot be moved to another context', () => {
    const value = seal(key, keyId, aad, Buffer.from('secret'));
    expect(() => open(keyOf, aadOf('other'), value)).toThrow(
      new DecryptionError('authentication-failed'),
    );
  });

  it('detect a modification', () => {
    const value = seal(key, keyId, aad, Buffer.from('secret'));
    const payload = Buffer.from(value.split('.')[2], 'base64url');
    payload[payload.length - 1] ^= 1;
    const modified = `tv3.${keyId}.${payload.toString('base64url')}`;
    expect(() => open(keyOf, aad, modified)).toThrow(
      new DecryptionError('authentication-failed'),
    );
  });

  it('need a key of the keyring', () => {
    const other = `k_${randomBytes(16).toString('base64url')}`;
    const value = seal(key, other, aad, Buffer.from('secret'));
    expect(() => open(keyOf, aad, value)).toThrow(
      new DecryptionError('unknown-key'),
    );
  });

  it.each([
    ['a Tower 3.x value', 'v2:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'],
    [
      'a Tower 3.7 value',
      'f88b43717eac6c832b03e5388cb63377:2c8128f9bd646608f7c9d81d1f0f58d6',
    ],
    ['plain text', 'secret'],
    ['an empty text', ''],
    ['a number', 5],
    ['another version', 'tv4.k_AAAAAAAAAAAAAAAAAAAAAA.AAAA'],
    ['a short payload', 'tv3.k_AAAAAAAAAAAAAAAAAAAAAA.AAAA'],
    ['padding', 'tv3.k_AAAAAAAAAAAAAAAAAAAAAA.' + 'A'.repeat(43) + '='],
    ['an extra part', 'tv3.k_AAAAAAAAAAAAAAAAAAAAAA.AAAA.AAAA'],
  ])('refuse %s', (_, value) => {
    expect(() => parseValue(value)).toThrow(new DecryptionError('malformed'));
  });

  it('refuse a non-canonical payload', () => {
    // 92 bytes: the last character has 2 unused bits
    const alphabet =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const payload = randomBytes(92).toString('base64url');
    const last = alphabet.indexOf(payload.slice(-1));
    const changed =
      payload.slice(0, -1) + alphabet[last % 4 === 3 ? last - 1 : last + 1];
    expect(Buffer.from(changed, 'base64url')).toEqual(
      Buffer.from(payload, 'base64url'),
    );
    expect(() => parseValue(`tv3.${keyId}.${payload}`)).not.toThrow();
    expect(() => parseValue(`tv3.${keyId}.${changed}`)).toThrow(
      new DecryptionError('malformed'),
    );
  });

  it('never contain the value in an error', () => {
    try {
      open(keyOf, aadOf('other'), seal(key, keyId, aad, Buffer.from('s3cr')));
    } catch (e) {
      expect(`${e.message} ${e.stack}`).not.toContain('s3cr');
    }
  });
});

describe('keys in memory', () => {
  let keys: LoadedKey[];
  beforeEach(() => {
    keys = useTestKeys();
  });

  it('encrypt texts only, which are stored as given', () => {
    const aad = aadOf('x');
    expect(decryptSecret(aad, encryptSecret(aad, 'Ünïcode 🔑'))).toBe(
      'Ünïcode 🔑',
    );
    expect(decryptSecret(aad, encryptSecret(aad, ''))).toBe('');
    expect(() => encryptSecret(aad, 5)).toThrow(InvalidSecretError);
    expect(() => encryptSecret(aad, null)).toThrow(InvalidSecretError);
    expect(() => encryptSecret(aad, 'a\uD800b')).toThrow(InvalidSecretError);
  });

  it('read values of retired data keys and write with the active one', () => {
    const aad = aadOf('x');
    const old = encryptSecret(aad, 'old');
    const active = {
      ...keys[0],
      id: `k_${randomBytes(16).toString('base64url')}`,
      key: secretKey(randomBytes(32)),
    };
    installKeys([{ ...keys[0], status: 'retired' }, active, ...keys.slice(1)]);

    expect(decryptSecret(aad, old)).toBe('old');
    expect(parseValue(encryptSecret(aad, 'new')).keyId).toBe(active.id);
  });

  it('do not use a key of another purpose', () => {
    const jwt = keys.find((el) => el.purpose === 'jwt-signing');
    const value = seal(jwt.key, jwt.id, aadOf('x'), Buffer.from('s'));
    expect(() => decryptSecret(aadOf('x'), value)).toThrow(
      new DecryptionError('unknown-key'),
    );
  });

  it('stop encrypting at the limit of the data key', () => {
    installKeys([
      { ...keys[0], encryptions: MAX_ENCRYPTIONS - 1 },
      ...keys.slice(1),
    ]);
    encryptSecret(aadOf('x'), 'last');
    expect(() => encryptSecret(aadOf('x'), 'one too many')).toThrow(
      KeyLimitError,
    );
  });

  it('count encryptions until they are saved', () => {
    encryptSecret(aadOf('x'), 'a');
    encryptSecret(aadOf('x'), 'b');
    const usage = takeUsage();
    expect(usage).toEqual([[keys[0].id, 2]]);
    expect(takeUsage()).toEqual([]);
    restoreUsage(usage);
    expect(takeUsage()).toEqual([[keys[0].id, 2]]);
  });
});

describe('keyring', () => {
  const masterKey = parseMasterKey(MASTER_KEY);
  const doc = {
    _id: `k_${randomBytes(16).toString('base64url')}`,
    purpose: 'data-encryption' as const,
    algorithm: 'AES-256-GCM',
    format: 1,
  };

  it('identifies the master key without revealing it', () => {
    const one = masterKeyMaterial(masterKey);
    const other = masterKeyMaterial(randomBytes(32));
    expect(one.id).toMatch(/^mk_[A-Za-z0-9_-]{16}$/);
    expect(one.id).not.toBe(other.id);
    expect(one.check).not.toEqual(other.check);
    expect(one.kek).not.toEqual(masterKey);
    expect(masterKeyMaterial(masterKey).check).toEqual(one.check);
  });

  it('wraps keys bound to their identity and purpose', () => {
    const material = masterKeyMaterial(masterKey);
    const key = randomBytes(32);
    const wrapped = wrapKey(material, doc, key);
    expect(wrapped.startsWith(`tv3.${material.id}.`)).toBe(true);
    expect(unwrapKey(material, { ...doc, wrapped })).toEqual(key);

    expect(() =>
      unwrapKey(material, { ...doc, _id: 'k_' + 'A'.repeat(22), wrapped }),
    ).toThrow('cannot be unwrapped');
    expect(() =>
      unwrapKey(material, {
        ...doc,
        purpose: 'password-search',
        algorithm: 'HMAC-SHA-256',
        wrapped,
      }),
    ).toThrow('cannot be unwrapped');
    expect(() =>
      unwrapKey(masterKeyMaterial(randomBytes(32)), { ...doc, wrapped }),
    ).toThrow('cannot be unwrapped');
    expect(() =>
      unwrapKey(material, { ...doc, algorithm: 'AES-128-GCM', wrapped }),
    ).toThrow('not supported');
  });
});

describe('secrets of records', () => {
  beforeEach(() => {
    useTestKeys();
    resetPasswordDecryptionCount();
  });

  const variables = () => [
    { name: 'db', type: 'password', value: 'pw' },
    { name: 'url', type: 'string', value: 'x' },
    { name: 'empty', type: 'password', value: '' },
  ];

  it('decrypts only the requested password and counts operations without values', () => {
    const saved = variables();
    const metadata = { Environment: 'PROD' };
    encryptVariables('configuration', metadata, saved);
    const record = {
      __metadata: metadata,
      variables: saved.map((el) => ({ ...el })),
    };

    // A metadata-only read leaves both ciphertexts untouched and performs no
    // decryption. Reveal decrypts only the requested password.
    expect(getPasswordDecryptionCount()).toBe(0);
    decryptPasswordVariable('configuration', record, 'db');
    expect(getPasswordDecryptionCount()).toBe(1);
    expect(record.variables[0].value).toBe('pw');
    expect(record.variables[2].value).toMatch(/^tv3\./);
  });

  it('does not decrypt a configuration password replaced by a forced constant', () => {
    const metadata = { Environment: 'PROD' };
    const saved = [
      { name: 'replaced', type: 'password', value: 'unused-old-secret' },
      { name: 'kept', type: 'password', value: 'needed-secret' },
    ];
    encryptVariables('configuration', metadata, saved);
    const original = {
      __metadata: metadata,
      variables: saved.map((el) => ({ ...el })),
    };
    const effective = {
      __metadata: metadata,
      variables: [
        { name: 'replaced', type: 'password', value: 'constant-secret' },
        { ...saved[1] },
      ],
    };

    decryptEffectiveConfigurationPasswords(original, effective);
    expect(getPasswordDecryptionCount()).toBe(1);
    expect(effective.variables.map((el) => el.value)).toEqual([
      'constant-secret',
      'needed-secret',
    ]);
  });

  it('are decrypted only in their own configuration', () => {
    const metadata = { Environment: 'PROD' };
    const saved = variables();
    encryptVariables('configuration', metadata, saved);
    expect(saved[0].value).toMatch(/^tv3\./);
    expect(saved[1].value).toBe('x');
    expect(saved[2].value).toMatch(/^tv3\./);

    const read = decryptVariables('configuration', {
      __metadata: metadata,
      variables: saved.map((el) => ({ ...el })),
    });
    expect(read.variables.map((el) => el.value)).toEqual(['pw', 'x', '']);

    for (const other of [
      { kind: 'configuration', metadata: { Environment: 'DEV' } },
      { kind: 'constant', metadata },
      { kind: 'configuration', metadata: { ...metadata, Project: 'X' } },
    ]) {
      const moved = decryptVariables(other.kind as any, {
        __metadata: other.metadata,
        variables: saved.map((el) => ({ ...el })),
      });
      expect(moved.variables[0]).toMatchObject({
        value: null,
        valueState: UNREADABLE,
      });
      expect(() => assertReadable(moved.variables)).toThrow(
        UnreadableSecretError,
      );
    }
  });

  it('are bound to the name of the variable', () => {
    const saved = variables();
    encryptVariables('constant', { A: 'x' }, saved);
    const renamed = decryptVariables('constant', {
      __metadata: { A: 'x' },
      variables: [{ ...saved[0], name: 'other' }],
    });
    expect(renamed.variables[0].valueState).toBe(UNREADABLE);
  });

  it('are never saved empty instead of an unreadable password', () => {
    expect(() =>
      encryptVariables('configuration', { A: 'x' }, [
        { name: 'p', type: 'password', value: null, valueState: UNREADABLE },
      ]),
    ).toThrow('cannot be decrypted');
  });

  it('refuse a password that is not a text', () => {
    expect(() =>
      encryptVariables('configuration', { A: 'x' }, [
        { name: 'p', type: 'password', value: 5 },
      ]),
    ).toThrow('must be a text');
  });

  it('are read with the combination of their record', () => {
    expect(withCombination(['variables', 'version'])).toEqual([
      'variables',
      'version',
      '__metadata',
    ]);
    expect(withCombination(['version'])).toEqual(['version']);
    expect(withCombination(undefined)).toBeUndefined();
  });

  it('of connections are bound to where they are sent', () => {
    const connection = {
      _id: 'c1',
      system: 'SCP',
      host: 'a.example.com',
      port: 22,
      username: 'u',
    };
    const password = encryptCredential(connection, 'password', 'pw');
    expect(decryptCredential({ ...connection, password }, 'password')).toBe(
      'pw',
    );
    expect(decryptCredential({ ...connection, password: '' }, 'password')).toBe(
      undefined,
    );

    for (const changed of [
      { host: 'evil.example.com' },
      { port: 2222 },
      { username: 'root' },
      { _id: 'c2' },
    ]) {
      expect(() =>
        decryptCredential({ ...connection, ...changed, password }, 'password'),
      ).toThrow(UnreadableSecretError);
    }
    expect(() =>
      decryptCredential({ ...connection, key: password }, 'key'),
    ).toThrow(UnreadableSecretError);
  });

  it('of Vault tokens are bound to their base value and server', () => {
    const connection = { _id: 'v', system: 'Vault', url: 'https://vault:8200' };
    const token = { base: 'Env', name: 'PROD', token: 't' };
    const saved = { ...token, token: encryptVaultToken(connection, token) };
    expect(decryptVaultToken(connection, saved)).toBe('t');
    // The path of the URL does not matter, its origin does
    expect(
      decryptVaultToken({ ...connection, url: 'https://vault:8200/x' }, saved),
    ).toBe('t');
    expect(() =>
      decryptVaultToken({ ...connection, url: 'https://evil:8200' }, saved),
    ).toThrow(UnreadableSecretError);
    expect(() =>
      decryptVaultToken(connection, { ...saved, name: 'DEV' }),
    ).toThrow(UnreadableSecretError);
  });

  it('of Hooks are bound to the Hook and its origin', () => {
    const context = {
      hookId: 'h',
      hookObjectId: 'o',
      url: 'https://hooks.example.com/a',
    };
    const header = {
      name: 'Authorization',
      value: encryptHeader(context, 'Authorization', 'Bearer t'),
    };
    expect(decryptHeader(context, header)).toBe('Bearer t');
    expect(
      decryptHeader({ ...context, url: 'https://hooks.example.com/b' }, header),
    ).toBe('Bearer t');
    for (const changed of [
      { url: 'https://evil.example.com/a' },
      { hookObjectId: 'p' },
      { hookId: 'g' },
    ]) {
      expect(() => decryptHeader({ ...context, ...changed }, header)).toThrow(
        UnreadableSecretError,
      );
    }
    expect(() =>
      decryptHeader(context, { ...header, name: 'X-Other' }),
    ).toThrow(UnreadableSecretError);
  });
});

describe('access tokens', () => {
  const service = new AccessTokenService({} as any);

  beforeEach(() => {
    useTestKeys();
  });

  it('are signed with the JWT key of the keyring, which they name', async () => {
    const token = await service.signTechnicalAccessToken('id');
    const header = JSON.parse(
      Buffer.from(token.split('.')[0], 'base64url').toString(),
    );
    expect(header).toEqual({
      alg: 'HS256',
      typ: 'JWT',
      kid: jwtSigningKey().id,
    });
    expect(service.verifyJWTToken(token)).toMatchObject({
      nonce: 'id',
      iss: 'Tower',
    });
  });

  it('are refused without Tower as their issuer', async () => {
    const { id, key } = jwtSigningKey();
    const signed = (payload: object) =>
      sign(payload, key, { algorithm: 'HS256', keyid: id });
    expect(service.verifyJWTToken(signed({ nonce: 'x' }))).toBe(false);
    expect(service.verifyJWTToken(signed({ nonce: 'x', iss: 'Other' }))).toBe(
      false,
    );
    expect(
      service.verifyJWTToken(signed({ nonce: 'x', iss: 'Tower' })),
    ).toBeTruthy();
  });

  it('are refused when signed with another key or algorithm', async () => {
    const { id, key } = jwtSigningKey();
    const valid = sign({ nonce: 'x', iss: 'Tower' }, key, {
      algorithm: 'HS256',
      keyid: id,
    });
    expect(service.verifyJWTToken(valid)).toBeTruthy();

    // The SECRET of Tower 3.x, or no key at all
    expect(
      service.verifyJWTToken(
        sign({ nonce: 'x' }, 'x'.repeat(32), { algorithm: 'HS256', keyid: id }),
      ),
    ).toBe(false);
    expect(
      service.verifyJWTToken(
        sign({ nonce: 'x' }, 'x'.repeat(32), { algorithm: 'HS256' }),
      ),
    ).toBe(false);
    const none = `${Buffer.from(
      JSON.stringify({ alg: 'none', typ: 'JWT', kid: id }),
    ).toString('base64url')}.${Buffer.from('{"nonce":"x"}').toString(
      'base64url',
    )}.`;
    expect(service.verifyJWTToken(none)).toBe(false);
    // HS512 with the right key
    const [, payload] = valid.split('.');
    const head = Buffer.from(
      JSON.stringify({ alg: 'HS512', typ: 'JWT', kid: id }),
    ).toString('base64url');
    const hs512 = `${head}.${payload}.${createHmac('sha512', key.export())
      .update(`${head}.${payload}`)
      .digest('base64url')}`;
    expect(service.verifyJWTToken(hs512)).toBe(false);
  });

  it('are refused after their key is gone from the keyring', async () => {
    const token = await service.signTechnicalAccessToken('id');
    useTestKeys();
    expect(service.verifyJWTToken(token)).toBe(false);
  });
});
