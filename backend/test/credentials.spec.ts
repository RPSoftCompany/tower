import { Types } from 'mongoose';
import { publicConnection } from '../src/modules/connections/credentials';
import { encryptCredential, encryptVaultToken } from '../src/crypto/secrets';
import { clearKeys, useTestKeys } from './testKeys';

// Reads of connections never return credentials; they say whether each is
// saved, and when it cannot be decrypted (docs/cryptography-4.0.md, 10)
describe('Credentials of connections in reads', () => {
  beforeEach(() => useTestKeys());
  afterEach(() => clearKeys());

  const vault = () => {
    const connection: any = {
      _id: new Types.ObjectId(),
      system: 'Vault',
      url: 'https://vault.example',
    };
    connection.globalToken = encryptCredential(
      connection,
      'globalToken',
      'global',
    );
    connection.tokens = [
      { base: 'Project', name: 'a', token: 'token-a' },
      { base: 'Project', name: 'b', token: 'token-b' },
    ].map((el) => ({ ...el, token: encryptVaultToken(connection, el) }));
    return connection;
  };

  it('says which saved values cannot be decrypted', () => {
    const connection = vault();
    expect(publicConnection(connection)).toEqual({
      _id: connection._id,
      system: 'Vault',
      url: 'https://vault.example',
      globalTokenConfigured: true,
      tokens: [
        { base: 'Project', name: 'a', tokenConfigured: true },
        { base: 'Project', name: 'b', tokenConfigured: true },
      ],
    });

    // Moved to another server, and a token swapped between base values
    const moved = { ...connection, url: 'https://other.example' };
    expect(publicConnection(moved)).toMatchObject({
      globalTokenConfigured: true,
      globalTokenState: 'unreadable',
    });
    const swapped = {
      ...connection,
      tokens: [connection.tokens[0], { ...connection.tokens[1], name: 'c' }],
    };
    expect(publicConnection(swapped).tokens).toEqual([
      { base: 'Project', name: 'a', tokenConfigured: true },
      {
        base: 'Project',
        name: 'c',
        tokenConfigured: true,
        tokenState: 'unreadable',
      },
    ]);
    expect(JSON.stringify(publicConnection(swapped))).not.toContain('tv3.');
  });

  it('does not tell from a read of some fields only', () => {
    const { url, ...partial } = vault();
    expect(url).toBeDefined();
    expect(publicConnection(partial, true)).not.toHaveProperty(
      'globalTokenState',
    );
  });
});
