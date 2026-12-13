import mongoose from 'mongoose';
import { KeyringError, openKeyring } from './keyring';
import { installKeys } from './keys';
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
    installKeys(
      await openKeyring(connection.getClient(), connection.db, masterKey),
    );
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
