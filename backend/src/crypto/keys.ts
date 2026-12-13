import { Logger } from '@nestjs/common';
import { KeyObject } from 'crypto';
import { open, seal, secretBytes } from './envelope';

/**
 * The keys of the keyring, unwrapped at startup and only kept in memory
 * (docs/cryptography-4.0.md, sections 3 and 7). Mongoose hooks use them too,
 * so they are held here rather than in a provider.
 */

export type Purpose = 'data-encryption' | 'jwt-signing' | 'password-search';

export const PURPOSES: Purpose[] = [
  'data-encryption',
  'jwt-signing',
  'password-search',
];

export const ALGORITHMS: Record<Purpose, string> = {
  'data-encryption': 'AES-256-GCM',
  'jwt-signing': 'HS256',
  'password-search': 'HMAC-SHA-256',
};

export interface LoadedKey {
  id: string;
  purpose: Purpose;
  status: 'active' | 'retired' | 'pending';
  key: KeyObject;
  // Encryptions recorded in the keyring when it was loaded
  encryptions: number;
}

// Random nonces: the chance of a repeated nonce stays negligible below 2^32
// encryptions with one key (NIST SP 800-38D). Tower stops well before
export const WARN_ENCRYPTIONS = 2 ** 30;
export const MAX_ENCRYPTIONS = 2 ** 31;

export class KeysUnavailableError extends Error {
  constructor() {
    super('The keyring is not loaded');
    this.name = 'KeysUnavailableError';
  }
}

export class KeyLimitError extends Error {
  constructor() {
    super(
      'The data encryption key reached its limit of encryptions: rotate it with tower-keys rotate-data-key',
    );
    this.name = 'KeyLimitError';
  }
}

const logger = new Logger('Keyring');

let keys: Map<string, LoadedKey> | null = null;
let active: Partial<Record<Purpose, LoadedKey>> = {};
// Encryptions of this instance not yet added to the keyring, by key
const pending = new Map<string, number>();
let warned = false;

export const installKeys = (loaded: LoadedKey[]) => {
  keys = new Map(loaded.map((el) => [el.id, el]));
  active = {};
  for (const key of loaded) {
    if (key.status === 'active') {
      active[key.purpose] = key;
    }
  }
  pending.clear();
  warned = false;
};

export const clearKeys = () => {
  keys = null;
  active = {};
  pending.clear();
};

export const keysLoaded = () => keys !== null;

const activeKey = (purpose: Purpose) => {
  const key = active[purpose];
  if (!keys || !key) {
    throw new KeysUnavailableError();
  }
  return key;
};

const keyOf = (purpose: Purpose) => (id: string) => {
  if (!keys) {
    throw new KeysUnavailableError();
  }
  const key = keys.get(id);
  return key?.purpose === purpose ? key.key : undefined;
};

const countEncryption = (key: LoadedKey) => {
  const count = key.encryptions + (pending.get(key.id) ?? 0) + 1;
  if (count > MAX_ENCRYPTIONS) {
    throw new KeyLimitError();
  }
  if (count > WARN_ENCRYPTIONS && !warned) {
    warned = true;
    logger.warn(
      `The data encryption key ${key.id} is close to its limit of encryptions: rotate it with tower-keys rotate-data-key`,
    );
  }
  pending.set(key.id, (pending.get(key.id) ?? 0) + 1);
};

/**
 * Encrypts a secret with the active data key, bound to its context.
 */
export const encryptSecret = (aad: Buffer, value: unknown): string => {
  const bytes = secretBytes(value);
  const key = activeKey('data-encryption');
  countEncryption(key);
  try {
    return seal(key.key, key.id, aad, bytes);
  } finally {
    bytes.fill(0);
  }
};

/**
 * Decrypts a stored secret, with any data key of the keyring. Throws a
 * DecryptionError when it cannot.
 */
export const decryptSecret = (aad: Buffer, value: unknown): string =>
  open(keyOf('data-encryption'), aad, value).toString('utf8');

/**
 * Encryptions since the last call, to be added to the keyring.
 */
export const takeUsage = (): Array<[string, number]> => {
  const result = [...pending.entries()].filter(([, count]) => count > 0);
  pending.clear();
  for (const [id, count] of result) {
    const key = keys?.get(id);
    if (key) {
      key.encryptions += count;
    }
  }
  return result;
};

/**
 * Usage that could not be saved, counted again.
 */
export const restoreUsage = (usage: Array<[string, number]>) => {
  for (const [id, count] of usage) {
    const key = keys?.get(id);
    if (key) {
      key.encryptions -= count;
    }
    pending.set(id, (pending.get(id) ?? 0) + count);
  }
};

export const jwtSigningKey = () => {
  const key = activeKey('jwt-signing');
  return { id: key.id, key: key.key };
};

/**
 * A key that verifies tokens: the active JWT key or a retired one.
 */
export const jwtVerificationKey = (id: unknown): KeyObject | undefined =>
  typeof id === 'string' ? keyOf('jwt-signing')(id) : undefined;

export const passwordSearchKey = () => {
  const key = activeKey('password-search');
  return { id: key.id, key: key.key };
};
