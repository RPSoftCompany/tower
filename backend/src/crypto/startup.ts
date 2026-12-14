import mongoose from 'mongoose';
import { KeyringError, openKeyring, STATE, STATE_ID } from './keyring';
import { installKeys } from './keys';
import { recordInstance, removeInstance, setLoadedRevision } from './instances';
import { MasterKeyError, takeMasterKey } from './masterKey';

/**
 * Loads the keyring before anything else starts. Tower does not start
 * without it (docs/cryptography-4.0.md, section 6).
 */
export const loadKeyring = async (databaseUrl: string | undefined) => {
  const masterKey = takeMasterKey();
  if (!databaseUrl) {
    masterKey.fill(0);
    throw new KeyringError('DATABASE_URL is not set');
  }

  const connection = await mongoose
    .createConnection(databaseUrl, { serverSelectionTimeoutMS: 30000 })
    .asPromise();
  try {
    // Recorded before the keyring is verified: tower-keys either sees this
    // instance, or this instance sees its maintenance (section 9.2)
    await recordInstance(connection.db);
    // Read before the keys: a change in between stops this instance later
    const state = await connection.db
      .collection<any>(STATE)
      .findOne({ _id: STATE_ID }, { projection: { revision: 1 } });
    setLoadedRevision(state?.revision);
    installKeys(
      await openKeyring(connection.getClient(), connection.db, masterKey),
    );
  } catch (e) {
    await removeInstance(connection.db).catch(() => undefined);
    throw e;
  } finally {
    masterKey.fill(0);
    await connection.close();
  }
};

/**
 * What to log when the keyring cannot be loaded: messages of Tower's own
 * errors, only the type of others, which could contain anything.
 */
export const startupErrorOf = (e: unknown) =>
  e instanceof KeyringError || e instanceof MasterKeyError
    ? e.message
    : `The keyring could not be loaded (${
        (e as any)?.name ?? 'unknown error'
      })`;
