import { Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import * as process from 'process';

const logger = new Logger('Encryption');

// Old format: reversed IV and AES-256-CBC. Only read, written by Tower < 3.8
const V1_FORMAT = /^[0-9a-f]{32}:(?:[0-9a-f]{32})+$/;

// New format: AES-256-GCM, which also detects modified values
const V2_PREFIX = 'v2:';
// At least an IV and an authentication tag, 28 bytes
const V2_FORMAT = /^v2:[A-Za-z0-9+/]{38,}={0,2}$/;

const getV2Key = () =>
  Buffer.from(
    crypto.hkdfSync('sha256', process.env.SECRET, '', 'tower-aes-256-gcm', 32),
  );

/**
 * Encrypt password
 *
 * @param {string} password password to encrypt
 *
 * @return {string} encrypted password
 */
export const encryptPassword = (password) => {
  if (!password) {
    return '';
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getV2Key(), iv);
  const encrypted = Buffer.concat([
    cipher.update(`${password}`),
    cipher.final(),
  ]);

  return (
    V2_PREFIX +
    Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64')
  );
};

const tryDecrypt = (password: string): string => {
  if (V2_FORMAT.test(password)) {
    const data = Buffer.from(password.slice(V2_PREFIX.length), 'base64');
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getV2Key(),
      data.subarray(0, 12),
      { authTagLength: 16 },
    );
    decipher.setAuthTag(data.subarray(12, 28));

    return Buffer.concat([
      decipher.update(data.subarray(28)),
      decipher.final(),
    ]).toString();
  }

  const textParts = password.split(':');
  const ivText = textParts.shift().split('').reverse().join('');
  const iv = Buffer.from(ivText, 'hex');
  const encryptedText = Buffer.from(textParts.join(':'), 'hex');
  const decipher = crypto.createDecipheriv(
    'aes-256-cbc',
    Buffer.from(process.env.SECRET),
    iv,
  );

  return Buffer.concat([
    decipher.update(encryptedText),
    decipher.final(),
  ]).toString();
};

/**
 * Decrypt password
 *
 * @param {string} password password to decrypt
 *
 * @return {string} decrypted password
 */
export const decryptPassword = (password) => {
  if (!password) {
    return '';
  }

  try {
    return tryDecrypt(password);
  } catch (e) {
    logger.error(
      'Cannot decrypt a stored secret, an empty value is used instead. Was SECRET changed?',
    );
    return '';
  }
};

const looksEncrypted = (value) =>
  typeof value === 'string' && (V1_FORMAT.test(value) || V2_FORMAT.test(value));

/**
 * Decrypts a value, unless it was already decrypted.
 */
export const decryptIfEncrypted = (value) =>
  looksEncrypted(value) ? decryptPassword(value) : value;

/**
 * Encrypts a value, unless it was already encrypted.
 */
export const encryptIfPlain = (value) => {
  if (looksEncrypted(value)) {
    try {
      tryDecrypt(value);
      return value;
    } catch (e) {
      // Only looked like an encrypted value
    }
  }

  return encryptPassword(value);
};
