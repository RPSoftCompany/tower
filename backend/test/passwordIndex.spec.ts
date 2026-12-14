import { createSecretKey, randomBytes } from 'crypto';
import { InvalidSecretError } from '../src/crypto/envelope';
import { clearKeys, installKeys } from '../src/crypto/keys';
import { fingerprint, indexEntriesOf } from '../src/crypto/passwordIndex';
import { encryptVariables } from '../src/crypto/secrets';

describe('Password index', () => {
  const key = { id: 'k_search', key: createSecretKey(randomBytes(32)) };

  afterEach(() => clearKeys());

  it('fingerprints the text of a password, not its encoding', () => {
    expect(fingerprint(key, 'zażółć')).toBe(fingerprint(key, 'zażółć'));
    expect(fingerprint(key, 'a')).not.toBe(fingerprint(key, 'b'));
    expect(
      fingerprint({ ...key, key: createSecretKey(randomBytes(32)) }, 'a'),
    ).not.toBe(fingerprint(key, 'a'));
    expect(fingerprint(key, 'a')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // Unpaired surrogates cannot be a stored password (decision D-2)
    expect(() => fingerprint(key, '\ud800')).toThrow(InvalidSecretError);
  });

  it('indexes the passwords of a stored record, skipping unreadable ones', () => {
    installKeys([
      {
        id: 'k_DDDDDDDDDDDDDDDDDDDDDD',
        purpose: 'data-encryption',
        status: 'active',
        key: createSecretKey(randomBytes(32)),
        encryptions: 0,
      },
    ]);
    const metadata = { Environment: 'PROD' };
    const variables = [
      { name: 'A', type: 'password', value: 'one' },
      { name: 'B', type: 'string', value: 'one' },
      { name: 'C', type: 'password', value: 'two' },
    ];
    encryptVariables('configuration', metadata, variables);
    // Encrypted for another variable: cannot be decrypted as C
    variables[2].value = variables[0].value;

    const { entries, unreadable } = indexEntriesOf(
      'maxConfiguration',
      { _id: 'id', __metadata: metadata, variables },
      key,
    );
    expect(unreadable).toBe(1);
    expect(entries).toEqual([
      {
        source: 'maxConfiguration',
        record: 'id',
        name: 'A',
        keyId: 'k_search',
        fingerprint: fingerprint(key, 'one'),
      },
    ]);
  });
});
