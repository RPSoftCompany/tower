import { argon2, randomBytes } from 'crypto';
import { promisify } from 'util';
import {
  hashPassword,
  limited,
  MAX_PASSWORD_BYTES,
  passwordBytes,
  PasswordError,
  verifyPassword,
} from '../src/crypto/passwords';

// Unit test: no database or running backend needed.
const b64 = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '');

// A hash made with other parameters, as a stored one could be
const hashWith = async (password: string, m: number, t: number, p: number) => {
  const salt = randomBytes(16);
  const hash = await promisify(argon2)('argon2id', {
    message: Buffer.from(password),
    nonce: salt,
    memory: m,
    passes: t,
    parallelism: p,
    tagLength: 32,
  });
  return `$argon2id$v=19$m=${m},t=${t},p=${p}$${b64(salt)}$${b64(hash)}`;
};

describe('Argon2id passwords', () => {
  it('stores a PHC string with the parameters and a random salt', async () => {
    const a = await hashPassword('secret');
    const b = await hashPassword('secret');
    expect(a).toMatch(
      /^\$argon2id\$v=19\$m=65536,t=3,p=4\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/,
    );
    expect(a).not.toBe(b);
    expect(a).not.toContain('secret');
  });

  it('verifies the right password only', async () => {
    const stored = await hashPassword('secret ąę 🔑');
    expect(await verifyPassword('secret ąę 🔑', stored)).toEqual({
      valid: true,
      outdated: false,
    });
    expect((await verifyPassword('secret ąę', stored)).valid).toBe(false);
    expect((await verifyPassword('', stored)).valid).toBe(false);
  });

  it('marks a hash made with other parameters as outdated', async () => {
    const stored = await hashWith('secret', 19456, 2, 1);
    expect(await verifyPassword('secret', stored)).toEqual({
      valid: true,
      outdated: true,
    });
    expect(await verifyPassword('other', stored)).toEqual({
      valid: false,
      outdated: false,
    });
  });

  it.each([
    ['plain text', 'secret'],
    ['bcrypt', '$2b$10$abcdefghijklmnopqrstuuMkuHsqv8ZhBLjFl0rSn/jmBYEtX3Ug2'],
    ['argon2i', '$argon2i$v=19$m=65536,t=3,p=4$c2FsdHNhbHRzYWx0c2FsdA$aGFzaA'],
    ['no value', undefined],
    ['an object', { $ne: null }],
  ])(
    'never accepts a stored value that is not a hash: %s',
    async (_, stored) => {
      expect(await verifyPassword('secret', stored)).toEqual({
        valid: false,
        outdated: false,
      });
    },
  );

  it('refuses stored parameters outside the limits, without using them', async () => {
    const stored = await hashPassword('secret');
    for (const changed of [
      stored.replace('m=65536', 'm=4194304'),
      stored.replace('m=65536', 'm=16'),
      stored.replace('t=3', 't=99'),
      stored.replace('p=4', 'p=64'),
      stored.replace(/\$[^$]+$/, '$AAAA'),
      stored + '=',
    ]) {
      expect((await verifyPassword('secret', changed)).valid).toBe(false);
    }
  });

  it('refuses a stored hash with a changed byte', async () => {
    const stored = await hashPassword('secret');
    const hash = Buffer.from(stored.split('$')[5], 'base64');
    hash[0] ^= 1;
    const changed = stored.replace(/[^$]+$/, b64(hash));
    expect((await verifyPassword('secret', changed)).valid).toBe(false);
  });

  it('accepts passwords up to the limit of valid text only', async () => {
    expect(passwordBytes('x'.repeat(MAX_PASSWORD_BYTES))).toHaveLength(1024);
    expect(passwordBytes('x'.repeat(MAX_PASSWORD_BYTES + 1))).toBeNull();
    expect(passwordBytes('ą'.repeat(513))).toBeNull();
    expect(passwordBytes('a\ud800')).toBeNull();
    expect(passwordBytes('\udc00')).toBeNull();
    expect(passwordBytes(5)).toBeNull();
    expect(passwordBytes(null)).toBeNull();

    await expect(hashPassword('x'.repeat(1025))).rejects.toThrow(PasswordError);
    await expect(hashPassword('a\ud800')).rejects.toThrow(PasswordError);
    const stored = await hashPassword('x'.repeat(1024));
    expect((await verifyPassword('x'.repeat(1025), stored)).valid).toBe(false);
  });

  it('runs at most 4 hashes at once', async () => {
    let running = 0;
    let most = 0;
    const work = () =>
      limited(async () => {
        running++;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running--;
      });
    await Promise.all(Array.from({ length: 12 }, work));
    expect(most).toBe(4);

    // A failure frees its place
    await expect(
      limited(async () => {
        throw new Error('failed');
      }),
    ).rejects.toThrow('failed');
    await Promise.all(Array.from({ length: 8 }, work));
    expect(running).toBe(0);
  });
});
