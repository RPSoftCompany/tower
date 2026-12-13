import { argon2, randomBytes, timingSafeEqual } from 'crypto';
import { promisify } from 'util';

/**
 * Passwords of Tower users: Argon2id (RFC 9106), stored in the PHC string
 * format. Not related to the keyring: a hash is verified without any key.
 */

const argon2id = promisify(argon2);

// 64 MiB, 3 passes, 4 lanes: the second recommended option of RFC 9106
export const PASSWORD_PARAMETERS = {
  memory: 65536,
  passes: 3,
  parallelism: 4,
  tagLength: 32,
};
const SALT_BYTES = 16;

// Longer passwords are refused: hashing must not depend on what a client sends
export const MAX_PASSWORD_BYTES = 1024;

// At most this many hashes at once, so that memory stays at 4 × 64 MiB
const CONCURRENCY = 4;

// Limits of stored parameters, so that a changed hash cannot exhaust memory
const LIMITS = {
  memory: [8192, 262144],
  passes: [1, 10],
  parallelism: [1, 16],
  bytes: [16, 64],
};

export class PasswordError extends Error {}

/**
 * Bytes of a password that can be hashed, or null: not a string, longer than
 * MAX_PASSWORD_BYTES, or not valid text (an unpaired surrogate would be
 * replaced, so different passwords would be equal).
 */
export const passwordBytes = (password: unknown): Buffer | null => {
  if (typeof password !== 'string') {
    return null;
  }

  const bytes = Buffer.from(password, 'utf8');
  if (
    bytes.length > MAX_PASSWORD_BYTES ||
    bytes.toString('utf8') !== password
  ) {
    return null;
  }

  return bytes;
};

let active = 0;
const waiting: Array<() => void> = [];

// Exported for tests
export const limited = async <T>(fn: () => Promise<T>): Promise<T> => {
  while (active >= CONCURRENCY) {
    await new Promise<void>((resolve) => waiting.push(resolve));
  }

  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
};

const derive = (
  bytes: Buffer,
  salt: Buffer,
  parameters: typeof PASSWORD_PARAMETERS,
) =>
  limited(() =>
    argon2id('argon2id', { message: bytes, nonce: salt, ...parameters }),
  );

const base64 = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '');

/**
 * The PHC string of a new hash of the password.
 *
 * @throws {PasswordError} If the password cannot be hashed (passwordBytes).
 */
export const hashPassword = async (password: string) => {
  const bytes = passwordBytes(password);
  if (!bytes) {
    throw new PasswordError('The password is too long or not valid text');
  }

  const salt = randomBytes(SALT_BYTES);
  const hash = await derive(bytes, salt, PASSWORD_PARAMETERS);
  const { memory, passes, parallelism } = PASSWORD_PARAMETERS;

  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${base64(salt)}$${base64(hash)}`;
};

const PHC =
  /^\$argon2id\$v=19\$m=(\d{1,7}),t=(\d{1,2}),p=(\d{1,2})\$([A-Za-z0-9+/]{22,86})\$([A-Za-z0-9+/]{22,86})$/;

const within = (value: number, [min, max]: number[]) =>
  value >= min && value <= max;

/**
 * Parameters, salt and hash of a stored PHC string, or null if it is not
 * one Tower can verify.
 */
const parseHash = (stored: unknown) => {
  const match = typeof stored === 'string' ? PHC.exec(stored) : null;
  if (!match) {
    return null;
  }

  const [memory, passes, parallelism] = match.slice(1, 4).map(Number);
  const salt = Buffer.from(match[4], 'base64');
  const hash = Buffer.from(match[5], 'base64');

  if (
    !within(memory, LIMITS.memory) ||
    !within(passes, LIMITS.passes) ||
    !within(parallelism, LIMITS.parallelism) ||
    memory < 8 * parallelism ||
    !within(salt.length, LIMITS.bytes) ||
    !within(hash.length, LIMITS.bytes) ||
    base64(salt) !== match[4] ||
    base64(hash) !== match[5]
  ) {
    return null;
  }

  return {
    parameters: { memory, passes, parallelism, tagLength: hash.length },
    salt,
    hash,
  };
};

/**
 * Checks a password against a stored hash. outdated: the hash was made with
 * other parameters and should be replaced, now that the password is known.
 * A stored value that is not a valid hash never matches.
 */
export const verifyPassword = async (
  password: unknown,
  stored: unknown,
): Promise<{ valid: boolean; outdated: boolean }> => {
  const bytes = passwordBytes(password);
  const parsed = parseHash(stored);

  if (!bytes || !parsed) {
    // The same work as a real check, so that the time does not tell why
    await dummyCheck(bytes ?? Buffer.alloc(0));
    return { valid: false, outdated: false };
  }

  const hash = await derive(bytes, parsed.salt, parsed.parameters);
  const valid = timingSafeEqual(hash, parsed.hash);
  const outdated = Object.entries(PASSWORD_PARAMETERS).some(
    ([key, value]) => parsed.parameters[key] !== value,
  );

  return { valid, outdated: valid && outdated };
};

const dummySalt = randomBytes(SALT_BYTES);

const dummyCheck = (bytes: Buffer) =>
  derive(bytes, dummySalt, PASSWORD_PARAMETERS);

/**
 * The work of verifying a password, for a user that does not exist or cannot
 * log in with a password, so that the time of a failed login does not tell
 * whether the username exists.
 */
export const dummyVerification = async (password: unknown) => {
  await dummyCheck(passwordBytes(password) ?? Buffer.alloc(0));
};
