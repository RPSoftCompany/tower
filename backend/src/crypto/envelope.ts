import {
  createCipheriv,
  createDecipheriv,
  createSecretKey,
  KeyObject,
  randomBytes,
} from 'crypto';

/**
 * The tv3 format of encrypted values (docs/cryptography-4.0.md, section 4):
 *
 *   tv3.<keyId>.<base64url of nonce(12) | ciphertext | tag(16)>
 *
 * AES-256-GCM with a random nonce and the AAD of the value's context. The
 * plaintext is padded, so that the length of a value is hidden up to 32
 * bytes: length (4 bytes, big-endian) | bytes | zeros.
 */

export const FORMAT = 'tv3';
export const KEY_ID = /^k_[A-Za-z0-9_-]{22}$/;
export const MASTER_KEY_ID = /^mk_[A-Za-z0-9_-]{16}$/;

const NONCE = 12;
const TAG = 16;
const BLOCK = 32;
const PAYLOAD = /^[A-Za-z0-9_-]+$/;

export type DecryptionFailure =
  'malformed' | 'unknown-key' | 'authentication-failed';

/**
 * A stored value that cannot be decrypted. It says why, never what the value
 * is: neither the ciphertext nor a part of it.
 */
export class DecryptionError extends Error {
  constructor(readonly reason: DecryptionFailure) {
    super(
      reason === 'malformed'
        ? 'The stored value is not a valid encrypted value'
        : reason === 'unknown-key'
          ? 'The stored value was encrypted with a key that is not in the keyring'
          : 'The stored value cannot be authenticated',
    );
    this.name = 'DecryptionError';
  }
}

/**
 * A value that cannot be encrypted faithfully: not a string, or a string
 * with unpaired surrogates, which have no UTF-8 encoding.
 */
export class InvalidSecretError extends Error {
  constructor(message = 'A secret value must be a text') {
    super(message);
    this.name = 'InvalidSecretError';
  }
}

export interface ParsedValue {
  keyId: string;
  nonce: Buffer;
  ciphertext: Buffer;
  tag: Buffer;
}

/**
 * Splits a stored value into its parts, accepting nothing but the canonical
 * form.
 */
export const parseValue = (
  value: unknown,
  keyIdFormat: RegExp = KEY_ID,
): ParsedValue => {
  if (typeof value !== 'string') {
    throw new DecryptionError('malformed');
  }

  const parts = value.split('.');
  if (
    parts.length !== 3 ||
    parts[0] !== FORMAT ||
    !keyIdFormat.test(parts[1]) ||
    !PAYLOAD.test(parts[2])
  ) {
    throw new DecryptionError('malformed');
  }

  const payload = Buffer.from(parts[2], 'base64url');
  if (
    payload.length < NONCE + TAG + 4 ||
    payload.toString('base64url') !== parts[2]
  ) {
    throw new DecryptionError('malformed');
  }

  return {
    keyId: parts[1],
    nonce: payload.subarray(0, NONCE),
    ciphertext: payload.subarray(NONCE, payload.length - TAG),
    tag: payload.subarray(payload.length - TAG),
  };
};

const pad = (bytes: Buffer) => {
  const length = 4 + bytes.length;
  const padded = Buffer.alloc(Math.ceil(length / BLOCK) * BLOCK);
  padded.writeUInt32BE(bytes.length, 0);
  bytes.copy(padded, 4);
  return padded;
};

const unpad = (padded: Buffer) => {
  if (padded.length < 4 || padded.length % BLOCK !== 0) {
    throw new DecryptionError('malformed');
  }
  const length = padded.readUInt32BE(0);
  if (length > padded.length - 4) {
    throw new DecryptionError('malformed');
  }
  for (let i = 4 + length; i < padded.length; i++) {
    if (padded[i] !== 0) {
      throw new DecryptionError('malformed');
    }
  }
  return padded.subarray(4, 4 + length);
};

/**
 * Encrypts bytes with a key, as a tv3 value.
 */
export const seal = (
  key: KeyObject,
  keyId: string,
  aad: Buffer,
  plaintext: Buffer,
): string => {
  const nonce = randomBytes(NONCE);
  const cipher = createCipheriv('aes-256-gcm', key, nonce, {
    authTagLength: TAG,
  });
  cipher.setAAD(aad);
  const padded = pad(plaintext);
  const ciphertext = Buffer.concat([cipher.update(padded), cipher.final()]);
  padded.fill(0);

  return `${FORMAT}.${keyId}.${Buffer.concat([
    nonce,
    ciphertext,
    cipher.getAuthTag(),
  ]).toString('base64url')}`;
};

/**
 * Decrypts a tv3 value with the key its identity names.
 */
export const open = (
  keyOf: (keyId: string) => KeyObject | undefined,
  aad: Buffer,
  value: unknown,
  keyIdFormat: RegExp = KEY_ID,
): Buffer => {
  const parsed = parseValue(value, keyIdFormat);
  const key = keyOf(parsed.keyId);
  if (!key) {
    throw new DecryptionError('unknown-key');
  }

  const decipher = createDecipheriv('aes-256-gcm', key, parsed.nonce, {
    authTagLength: TAG,
  });
  decipher.setAAD(aad);
  decipher.setAuthTag(parsed.tag);

  let padded: Buffer;
  try {
    padded = Buffer.concat([
      decipher.update(parsed.ciphertext),
      decipher.final(),
    ]);
  } catch {
    throw new DecryptionError('authentication-failed');
  }

  return unpad(padded);
};

/**
 * The bytes of a secret given as text.
 */
export const secretBytes = (value: unknown): Buffer => {
  if (typeof value !== 'string') {
    throw new InvalidSecretError();
  }
  const bytes = Buffer.from(value, 'utf8');
  // Unpaired surrogates become U+FFFD: the text would not be the one stored
  if (bytes.toString('utf8') !== value) {
    bytes.fill(0);
    throw new InvalidSecretError(
      'A secret value contains characters that cannot be stored (unpaired surrogates)',
    );
  }

  return bytes;
};

export const secretKey = (bytes: Buffer): KeyObject => {
  if (bytes.length !== 32) {
    throw new TypeError('A key has 32 bytes');
  }
  return createSecretKey(bytes);
};
