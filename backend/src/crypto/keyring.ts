import { createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'crypto';
import { mongo } from 'mongoose';
import { keyringKeyAad } from './aad';
import {
  DecryptionError,
  MASTER_KEY_ID,
  open,
  seal,
  secretKey,
} from './envelope';
import { ALGORITHMS, LoadedKey, Purpose, PURPOSES } from './keys';

/**
 * The keyring in the database (docs/cryptography-4.0.md, sections 2, 3 and
 * 6): its state, with the identity and the check of the master key, and one
 * document per key, wrapped with a key derived from the master key.
 */

export const STATE = 'keyringState';
export const KEYS = 'keyring';
export const STATE_ID = 'keyring';
export const KEYRING_FORMAT = 1;
export const KEY_FORMAT = 1;

// Collections that hold data: without a keyring, it was made by Tower 3.x
export const DATA_COLLECTIONS = [
  'configuration',
  'constantVariable',
  'connection',
  'authenticationProvider',
  'systemSetting',
  'hook',
  'member',
  'v1',
];

/**
 * Why Tower cannot start. The message is safe to log: it never contains key
 * material.
 */
export class KeyringError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KeyringError';
  }
}

export interface MasterKeyMaterial {
  id: string;
  check: Buffer;
  kek: Buffer;
}

const derive = (masterKey: Buffer, info: string) =>
  Buffer.from(hkdfSync('sha256', masterKey, 'tower/4', info, 32));

/**
 * What the master key gives: the key that wraps the keyring, and the
 * identity and check stored to recognize the master key.
 */
export const masterKeyMaterial = (masterKey: Buffer): MasterKeyMaterial => {
  const kck = derive(masterKey, 'tower/master-key/check/v1');
  const id =
    'mk_' +
    createHmac('sha256', kck)
      .update('tower master key id')
      .digest()
      .subarray(0, 12)
      .toString('base64url');
  const check = createHmac('sha256', kck)
    .update('tower master key check v1')
    .digest();
  kck.fill(0);

  return { id, check, kek: derive(masterKey, 'tower/master-key/wrap/v1') };
};

export const newKeyId = () => `k_${randomBytes(16).toString('base64url')}`;

export const wrapKey = (
  material: MasterKeyMaterial,
  doc: { _id: string; purpose: Purpose; algorithm: string; format: number },
  key: Buffer,
) =>
  seal(
    secretKey(material.kek),
    material.id,
    keyringKeyAad(doc._id, doc.purpose, doc.algorithm, doc.format, material.id),
    key,
  );

export const unwrapKey = (material: MasterKeyMaterial, doc: any): Buffer => {
  if (
    !PURPOSES.includes(doc.purpose) ||
    doc.algorithm !== ALGORITHMS[doc.purpose as Purpose] ||
    doc.format !== KEY_FORMAT
  ) {
    throw new KeyringError(`Key ${doc._id} of the keyring is not supported`);
  }

  try {
    const key = open(
      (id) => (id === material.id ? secretKey(material.kek) : undefined),
      keyringKeyAad(
        doc._id,
        doc.purpose,
        doc.algorithm,
        doc.format,
        material.id,
      ),
      doc.wrapped,
      MASTER_KEY_ID,
    );
    if (key.length !== 32) {
      throw new DecryptionError('malformed');
    }
    return key;
  } catch (e) {
    throw new KeyringError(
      `Key ${doc._id} of the keyring cannot be unwrapped (${
        e instanceof DecryptionError ? e.reason : 'invalid'
      })`,
    );
  }
};

const isDuplicate = (e: any) =>
  e?.code === 11000 || e?.errorLabels?.includes?.('TransientTransactionError');

const holdsData = async (db: mongo.Db) => {
  for (const name of DATA_COLLECTIONS) {
    if (await db.collection(name).findOne({}, { projection: { _id: 1 } })) {
      return true;
    }
  }
  return false;
};

const createIndexes = (db: mongo.Db) =>
  db
    .collection(KEYS)
    .createIndex(
      { purpose: 1 },
      { unique: true, partialFilterExpression: { status: 'active' } },
    );

/**
 * A new keyring: one active key of each purpose. In one transaction, so that
 * of instances starting at the same time only one creates it.
 */
const createKeyring = async (
  client: mongo.MongoClient,
  db: mongo.Db,
  material: MasterKeyMaterial,
) => {
  const now = new Date();
  const docs = PURPOSES.map((purpose) => {
    const key = randomBytes(32);
    const doc = {
      _id: newKeyId(),
      purpose,
      algorithm: ALGORITHMS[purpose],
      format: KEY_FORMAT,
    };
    const wrapped = wrapKey(material, doc, key);
    key.fill(0);
    return {
      ...doc,
      status: 'active',
      wrapped,
      createdAt: now,
      activatedAt: now,
      ...(purpose === 'data-encryption' ? { usage: { encryptions: 0 } } : {}),
    };
  });

  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      await db.collection<any>(STATE).insertOne(
        {
          _id: STATE_ID,
          format: KEYRING_FORMAT,
          mkId: material.id,
          mkCheck: material.check,
          createdAt: now,
          maintenance: null,
        },
        { session },
      );
      await db.collection<any>(KEYS).insertMany(docs, { session });
    });
    return true;
  } catch (e) {
    if (isDuplicate(e)) {
      // Another instance created it
      return false;
    }
    throw e;
  } finally {
    await session.endSession();
  }
};

export interface VerifyOptions {
  // tower-keys: during its own operation, with the new key pending
  maintenance?: boolean;
}

/**
 * Checks the keyring against the master key and unwraps its keys.
 */
export const verifyKeyring = async (
  db: mongo.Db,
  material: MasterKeyMaterial,
  state: any,
  options: VerifyOptions = {},
): Promise<LoadedKey[]> => {
  if (state.format !== KEYRING_FORMAT) {
    throw new KeyringError(
      `The keyring has format ${state.format}, which this version of Tower does not support`,
    );
  }

  const check = Buffer.from(state.mkCheck?.buffer ?? state.mkCheck ?? []);
  if (
    state.mkId !== material.id ||
    check.length !== material.check.length ||
    !timingSafeEqual(check, material.check)
  ) {
    throw new KeyringError('TOWER_MASTER_KEY does not match this database');
  }

  if (state.maintenance && !options.maintenance) {
    throw new KeyringError(
      'An offline key operation is incomplete: run tower-keys status',
    );
  }

  const docs = await db
    .collection<any>(KEYS)
    .find({ status: { $ne: 'destroyed' } })
    .toArray();

  const loaded: LoadedKey[] = [];
  for (const doc of docs) {
    const statuses = options.maintenance
      ? ['active', 'retired', 'pending']
      : ['active', 'retired'];
    if (!statuses.includes(doc.status)) {
      throw new KeyringError(
        `Key ${doc._id} of the keyring has status ${doc.status}: run tower-keys status`,
      );
    }
    const bytes = unwrapKey(material, doc);
    loaded.push({
      id: doc._id,
      purpose: doc.purpose,
      status: doc.status,
      key: secretKey(bytes),
      encryptions: Number(doc.usage?.encryptions ?? 0),
    });
    bytes.fill(0);
  }

  for (const purpose of PURPOSES) {
    const count = loaded.filter(
      (el) => el.purpose === purpose && el.status === 'active',
    ).length;
    if (count !== 1) {
      throw new KeyringError(
        `The keyring has ${count} active keys for ${purpose} instead of one`,
      );
    }
  }

  return loaded;
};

/**
 * Opens the keyring of a database, creating it if the database is new.
 * Never creates keys for a database that holds data or has a keyring.
 */
export const openKeyring = async (
  client: mongo.MongoClient,
  db: mongo.Db,
  masterKey: Buffer,
): Promise<LoadedKey[]> => {
  // Creating the keyring is a transaction
  const hello = await db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== 'isdbgrid') {
    throw new KeyringError(
      'Tower is not compatible with a single node MongoDB deployment: use a replica set',
    );
  }

  const material = masterKeyMaterial(masterKey);
  try {
    for (let attempt = 0; attempt < 10; attempt++) {
      const state = await db.collection<any>(STATE).findOne({ _id: STATE_ID });
      if (state) {
        await createIndexes(db);
        return await verifyKeyring(db, material, state);
      }

      if (await holdsData(db)) {
        throw new KeyringError(
          'This database was created by Tower 3.x or has no keyring. Tower 4.0 cannot use it directly: see the upgrade guide',
        );
      }

      await createIndexes(db);
      if (await createKeyring(client, db, material)) {
        continue;
      }
      // Committed by another instance, or still being committed
      await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
    }

    throw new KeyringError('The keyring could not be created or read');
  } finally {
    material.kek.fill(0);
  }
};
