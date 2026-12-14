import { spawn } from 'child_process';
import { randomBytes } from 'crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import mongoose from 'mongoose';
import { join } from 'path';

/**
 * Tower does not start without valid keys (docs/cryptography-4.0.md,
 * section 6). Starts the build in dist with a new database next to
 * DATABASE_URL: only MongoDB is needed.
 */
const urlOf = (name: string) => {
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = `/${name}`;
  return url.href;
};

const start = (
  env: Record<string, string | undefined>,
  cwd = join(__dirname, '..'),
) =>
  new Promise<{ code: number; output: string }>((resolve) => {
    const child = spawn(
      process.execPath,
      [join(__dirname, '..', 'dist', 'main.js')],
      {
        cwd,
        env: {
          PATH: process.env.PATH,
          NODE_ENV: 'production',
          HOST: 'localhost',
          PORT: '0',
          TOKEN_HEADERS: '["Authorization"]',
          LOG_LEVEL: '["error","warn"]',
          // Empty, so that they are not read from backend/.env
          SECRET: '',
          SSL_KEY_PATH: '',
          SSL_CERT_PATH: '',
          OIDC_SECRET_PRIVATE_KEY: '',
          ...env,
        },
      },
    );
    let output = '';
    child.stdout.on('data', (data) => (output += data));
    child.stderr.on('data', (data) => (output += data));
    const timer = setTimeout(() => child.kill(), 30000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });

describe('Startup', () => {
  const names: string[] = [];
  const database = () => {
    const name = `tower_startup_${randomBytes(6).toString('hex')}`;
    names.push(name);
    return urlOf(name);
  };

  afterAll(async () => {
    for (const name of names) {
      const connection = await mongoose
        .createConnection(urlOf(name))
        .asPromise();
      await connection.dropDatabase();
      await connection.close();
    }
  });

  it.each([
    ['without a master key', undefined, 'TOWER_MASTER_KEY is not set'],
    ['with a passphrase', 'my secret passphrase', 'must be 32 bytes'],
    [
      'with a key of 31 bytes',
      randomBytes(31).toString('base64'),
      'must be 32 bytes',
    ],
  ])(
    'stops %s, without showing it',
    async (_, key, message) => {
      const url = database();
      const { code, output } = await start({
        DATABASE_URL: url,
        // Empty, so that it is not read from backend/.env
        TOWER_MASTER_KEY: key ?? '',
      });

      expect(code).not.toBe(0);
      expect(output).toContain(message);
      if (key) {
        expect(output).not.toContain(key);
      }
      // Nothing was written
      const connection = await mongoose.createConnection(url).asPromise();
      expect(await connection.db.listCollections().toArray()).toEqual([]);
      await connection.close();
    },
    40000,
  );

  it('stops with the key of another database, and on a database of Tower 3.x', async () => {
    const url = database();
    const connection = await mongoose.createConnection(url).asPromise();
    await connection.db
      .collection('keyringState')
      .insertOne({
        _id: 'keyring' as any,
        format: 1,
        mkId: 'mk_x',
        mkCheck: '',
      });
    let result = await start({
      DATABASE_URL: url,
      TOWER_MASTER_KEY: randomBytes(32).toString('base64'),
    });
    expect(result.code).not.toBe(0);
    expect(result.output).toContain(
      'TOWER_MASTER_KEY does not match this database',
    );

    await connection.db.collection('keyringState').deleteMany({});
    await connection.db.collection('member').insertOne({ username: 'admin' });
    result = await start({
      DATABASE_URL: url,
      TOWER_MASTER_KEY: randomBytes(32).toString('base64'),
    });
    expect(result.code).not.toBe(0);
    expect(result.output).toContain('created by Tower 3.x');
    expect(await connection.db.collection('keyring').countDocuments()).toBe(0);
    await connection.close();
  }, 80000);

  it('reads the master key from .env', async () => {
    const url = database();
    const connection = await mongoose.createConnection(url).asPromise();
    await connection.db
      .collection('keyringState')
      .insertOne({ _id: 'keyring' as any, format: 1, mkId: 'mk_x', mkCheck: '' });
    await connection.close();

    // Read from the file, not "TOWER_MASTER_KEY is not set"
    const folder = mkdtempSync(join(tmpdir(), 'tower-env-'));
    try {
      const key = randomBytes(32).toString('base64');
      writeFileSync(
        join(folder, '.env'),
        `DATABASE_URL=${url}\nTOWER_MASTER_KEY=${key}\n`,
      );
      const { code, output } = await start(
        { DATABASE_URL: undefined, TOWER_MASTER_KEY: undefined },
        folder,
      );
      expect(code).not.toBe(0);
      expect(output).toContain('TOWER_MASTER_KEY does not match this database');
      expect(output).not.toContain(key);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }, 40000);
});
