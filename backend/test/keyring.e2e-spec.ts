import { randomBytes } from 'crypto';
import mongoose from 'mongoose';
import { KeyringError, openKeyring, STATE } from '../src/crypto/keyring';

/**
 * The keyring of new and existing databases. Needs only MongoDB: each test
 * uses a new database next to DATABASE_URL and drops it.
 */
const urlOf = (name: string) => {
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = `/${name}`;
  return url.href;
};

describe('Keyring', () => {
  const connections: mongoose.Connection[] = [];

  const database = async () => {
    const connection = await mongoose
      .createConnection(
        urlOf(`tower_keyring_${randomBytes(6).toString('hex')}`),
      )
      .asPromise();
    connections.push(connection);
    return connection;
  };

  const open = (connection: mongoose.Connection, masterKey: Buffer) =>
    openKeyring(connection.getClient(), connection.db, masterKey);

  afterAll(async () => {
    for (const connection of connections) {
      await connection.dropDatabase();
      await connection.close();
    }
  });

  it('is created for a new database, once, and read again', async () => {
    const connection = await database();
    const masterKey = randomBytes(32);

    const first = await open(connection, masterKey);
    expect(first.map((el) => el.purpose).sort()).toEqual([
      'data-encryption',
      'jwt-signing',
      'password-search',
    ]);

    const again = await open(connection, masterKey);
    expect(again.map((el) => el.id).sort()).toEqual(
      first.map((el) => el.id).sort(),
    );
    expect(await connection.db.collection('keyring').countDocuments()).toBe(3);
  });

  it('is the same for instances starting at the same time', async () => {
    const connection = await database();
    const masterKey = randomBytes(32);

    const all = await Promise.all(
      Array.from({ length: 5 }, () => open(connection, masterKey)),
    );
    const ids = all.map((keys) =>
      keys
        .map((el) => el.id)
        .sort()
        .join(),
    );
    expect(new Set(ids).size).toBe(1);
    expect(await connection.db.collection('keyring').countDocuments()).toBe(3);
    expect(await connection.db.collection(STATE).countDocuments()).toBe(1);
  });

  it('cannot be opened with another master key', async () => {
    const connection = await database();
    await open(connection, randomBytes(32));

    await expect(open(connection, randomBytes(32))).rejects.toThrow(
      new KeyringError('TOWER_MASTER_KEY does not match this database'),
    );
  });

  it('is never created for a database of Tower 3.x', async () => {
    const connection = await database();
    await connection.db
      .collection('v1')
      .insertOne({ booted: true, encryptionCheck: 'v2:AAAA' });
    await connection.db
      .collection('configuration')
      .insertOne({ variables: [], version: 1 });

    await expect(open(connection, randomBytes(32))).rejects.toThrow(
      'created by Tower 3.x',
    );
    expect(await connection.db.collection(STATE).countDocuments()).toBe(0);
    expect(await connection.db.collection('keyring').countDocuments()).toBe(0);
  });

  it.each(['authenticationProvider', 'systemSetting'])(
    'does not bootstrap over existing %s data',
    async (name) => {
      const connection = await database();
      await connection.db.collection(name).insertOne({ revision: 1 });
      await expect(open(connection, randomBytes(32))).rejects.toThrow(
        KeyringError,
      );
      expect(await connection.db.collection('keyring').countDocuments()).toBe(
        0,
      );
    },
  );

  it('is never replaced when it is incomplete or damaged', async () => {
    const connection = await database();
    const masterKey = randomBytes(32);
    await open(connection, masterKey);
    const keys = connection.db.collection<any>('keyring');

    const jwt = await keys.findOne({ purpose: 'jwt-signing' });
    await keys.deleteOne({ _id: jwt._id });
    await expect(open(connection, masterKey)).rejects.toThrow(
      'has 0 active keys for jwt-signing',
    );
    await keys.insertOne(jwt);

    // At most one active key per purpose, and a key moved to another
    // purpose does not unwrap
    const search = await keys.findOne({ purpose: 'password-search' });
    await keys.updateOne(
      { _id: search._id },
      {
        $set: {
          purpose: 'data-encryption',
          algorithm: 'AES-256-GCM',
          status: 'retired',
        },
      },
    );
    await expect(open(connection, masterKey)).rejects.toThrow(KeyringError);
    await keys.updateOne({ _id: search._id }, { $set: search });

    await expect(open(connection, masterKey)).resolves.toHaveLength(3);
    expect(await keys.countDocuments()).toBe(3);
  });

  it('is not used during an offline key operation', async () => {
    const connection = await database();
    const masterKey = randomBytes(32);
    await open(connection, masterKey);
    await connection.db
      .collection<any>(STATE)
      .updateOne(
        { _id: 'keyring' },
        { $set: { maintenance: { operation: 'rotate-data-key' } } },
      );

    await expect(open(connection, masterKey)).rejects.toThrow(
      'An offline key operation is incomplete',
    );
  });
});
