import { createHmac, hkdfSync } from 'crypto';
import { secretBytes } from './envelope';
import { keysLoaded, passwordSearchKey } from './keys';

/**
 * Comparison tags of passwords (docs/cryptography-4.0.md, D-12): reads carry
 * one for each password instead of its value, so that versions can be
 * compared without it. Equal values have equal tags. The key is derived from
 * the active search key with a label of its own, so a tag is never a
 * fingerprint of the password index; tags are computed for responses and
 * never stored.
 */

const TAG_FORMAT = 'ct1';
const LABEL = 'tower/password-compare/v1';

let derived: { id: string; key: Buffer } | null = null;

const tagKey = () => {
  const search = passwordSearchKey();
  if (derived?.id !== search.id) {
    derived = {
      id: search.id,
      key: Buffer.from(hkdfSync('sha256', search.key.export(), '', LABEL, 32)),
    };
  }
  return derived.key;
};

/**
 * The tag of a password, or undefined when it cannot have one: no keys, or
 * a value that is not text.
 */
export const comparisonTag = (value: unknown): string | undefined => {
  if (typeof value !== 'string' || !keysLoaded()) {
    return undefined;
  }
  let bytes: Buffer;
  try {
    bytes = secretBytes(value);
  } catch {
    return undefined;
  }
  try {
    const mac = createHmac('sha256', tagKey()).update(bytes).digest();
    return `${TAG_FORMAT}.${mac.subarray(0, 16).toString('base64url')}`;
  } catch {
    return undefined;
  } finally {
    bytes.fill(0);
  }
};
