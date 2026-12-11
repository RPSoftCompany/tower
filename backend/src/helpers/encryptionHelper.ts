import { Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import * as process from 'process';

const logger = new Logger('Encryption');

// Old format: reversed IV and AES-256-CBC
const V1_FORMAT = /^[0-9a-f]{32}:(?:[0-9a-f]{32})+$/;

// New format: AES-256-GCM, which also detects modified values
const V2_PREFIX = 'v2:';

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

  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(
    'aes-256-cbc',
    Buffer.from(process.env.SECRET),
    iv,
  );
  let encrypted = cipher.update(`${password}`);

  encrypted = Buffer.concat([encrypted, cipher.final()]);

  const out = iv.toString('hex').split('').reverse().join('');

  return out + ':' + encrypted.toString('hex');
};

/**
 * Encrypt password in the new format. Not used yet: this version of Tower only
 * reads the new format, so that it is possible to go back to it from the next
 * version, which will write it.
 *
 * @param {string} password password to encrypt
 *
 * @return {string} encrypted password
 */
export const encryptPasswordV2 = (password) => {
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
  if (password.startsWith(V2_PREFIX)) {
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
  typeof value === 'string' &&
  (V1_FORMAT.test(value) || value.startsWith(V2_PREFIX));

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
