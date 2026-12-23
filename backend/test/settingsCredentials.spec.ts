import { clearKeys, useTestKeys } from './testKeys';
import {
  publicCredentials,
  readCredential,
  updateCredentials,
} from '../src/crypto/settingsCredentials';
import { DecryptionError } from '../src/crypto/envelope';

describe('settings credential boundaries', () => {
  const target = {
    _id: 'one',
    type: 'entra' as const,
    issuer: 'https://test.example',
    tenantId: 'tenant',
    clientId: 'client',
  };
  beforeEach(() => {
    useTestKeys();
  });
  afterEach(clearKeys);

  it('projects only flags without the keyring and keeps omitted secrets byte-for-byte', () => {
    const credentials = updateCredentials(target, {
      clientSecret: 'fixture',
      transactionSecret: 'other',
    });
    expect(JSON.stringify(credentials)).not.toContain('fixture');
    clearKeys();
    expect(publicCredentials(credentials)).toEqual({
      clientSecretConfigured: true,
      transactionSecretConfigured: true,
    });
    expect(updateCredentials(target, {}, { target, credentials })).toEqual(
      credentials,
    );
    expect(
      updateCredentials(
        target,
        { clientSecret: null },
        { target, credentials },
      ),
    ).toEqual({ transactionSecret: credentials.transactionSecret });
  });

  it.each([
    { _id: 'two' },
    { issuer: 'https://other.example' },
    { tenantId: 'two' },
    { clientId: 'two' },
    { type: 'oidc' as const },
  ])('rejects carrying or decrypting a credential across %p', (change) => {
    const credentials = updateCredentials(target, { clientSecret: 'fixture' });
    const next = { ...target, ...change };
    expect(() => updateCredentials(next, {}, { target, credentials })).toThrow(
      'target changed',
    );
    expect(() => readCredential(next, credentials, 'clientSecret')).toThrow(
      DecryptionError,
    );
  });

  it('refuses malformed updates, ciphertext swaps and missing credentials', () => {
    for (const input of [
      { clientSecret: '' },
      { clientSecret: 3 },
      { unknown: 'bad' },
      null,
    ]) {
      expect(() => updateCredentials(target, input as any)).toThrow(TypeError);
    }
    const credentials = updateCredentials(target, { clientSecret: 'fixture' });
    expect(() =>
      readCredential(target, credentials, 'transactionSecret'),
    ).toThrow(DecryptionError);
    expect(() =>
      readCredential(
        target,
        { transactionSecret: credentials.clientSecret },
        'transactionSecret',
      ),
    ).toThrow(DecryptionError);
  });
});
