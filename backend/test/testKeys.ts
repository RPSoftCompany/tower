import { randomBytes } from 'crypto';
import mongoose from 'mongoose';
import { secretKey } from '../src/crypto/envelope';
import { openKeyring } from '../src/crypto/keyring';
import {
  clearKeys,
  installKeys,
  LoadedKey,
  PURPOSES,
} from '../src/crypto/keys';
import { parseMasterKey } from '../src/crypto/masterKey';

/**
 * Random keys, one active key per purpose, for unit tests.
 */
export const useTestKeys = () => {
  const keys: LoadedKey[] = PURPOSES.map((purpose) => ({
    id: `k_${randomBytes(16).toString('base64url')}`,
    purpose,
    status: 'active',
    key: secretKey(randomBytes(32)),
    encryptions: 0,
  }));
  installKeys(keys);
  return keys;
};

export { clearKeys };

/**
 * The keys of the backend the e2e tests run against, from its database, to
 * write encrypted values directly. Needs the TOWER_MASTER_KEY it runs with.
 */
export const useServerKeys = async () => {
  const connection = await mongoose
    .createConnection(process.env.DATABASE_URL)
    .asPromise();
  try {
    installKeys(
      await openKeyring(
        connection.getClient(),
        connection.db,
        parseMasterKey(process.env.TOWER_MASTER_KEY),
      ),
    );
  } finally {
    await connection.close();
  }
};
