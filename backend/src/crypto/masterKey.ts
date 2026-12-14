/**
 * TOWER_MASTER_KEY: 32 random bytes in standard Base64, for example from
 * `openssl rand -base64 32`. It only wraps the keys of the keyring (see
 * docs/cryptography-4.0.md). It is never logged and never part of an error.
 */

export const MASTER_KEY_VARIABLE = 'TOWER_MASTER_KEY';

const BASE64_32_BYTES = /^[A-Za-z0-9+/]{43}=$/;

export class MasterKeyError extends Error {}

/**
 * The master key from its text, or an error that says what is wrong with it
 * without containing it.
 */
export const parseMasterKey = (text: unknown): Buffer => {
  if (text === undefined || text === null || text === '') {
    throw new MasterKeyError(
      `${MASTER_KEY_VARIABLE} is not set. Generate one with: openssl rand -base64 32`,
    );
  }

  if (typeof text !== 'string' || !BASE64_32_BYTES.test(text)) {
    throw new MasterKeyError(
      `${MASTER_KEY_VARIABLE} must be 32 bytes in standard Base64 (44 characters, ending with =). Generate one with: openssl rand -base64 32`,
    );
  }

  const key = Buffer.from(text, 'base64');
  // Other texts can decode to the same bytes: only the canonical one is valid
  if (key.length !== 32 || key.toString('base64') !== text) {
    key.fill(0);
    throw new MasterKeyError(
      `${MASTER_KEY_VARIABLE} is not a canonical Base64 encoding of 32 bytes`,
    );
  }

  return key;
};

/**
 * Reads the master key from the environment and removes it from there, so
 * that code which lists the environment cannot reveal it.
 */
export const takeMasterKey = (env: NodeJS.ProcessEnv = process.env): Buffer => {
  const text = env[MASTER_KEY_VARIABLE];
  delete env[MASTER_KEY_VARIABLE];

  return parseMasterKey(text);
};
