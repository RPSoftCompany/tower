import { verifyPassword } from '../src/crypto/passwords';
import { randomBytes } from 'crypto';
import { chmod, mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import mongoose from 'mongoose';
import { runKeys } from '../src/cli/keysCommands';
import { INSTANCES, instanceId } from '../src/crypto/instances';
import {
  KEYS,
  masterKeyMaterial,
  openKeyring,
  STATE,
  STATE_ID,
  wrapKey,
} from '../src/crypto/keyring';
import { clearKeys, installKeys } from '../src/crypto/keys';
import {
  readCredential,
  updateCredentials,
} from '../src/crypto/settingsCredentials';
import {
  decryptCredential,
  decryptVariables,
  encryptCredential,
  encryptHeader,
  encryptVariables,
  encryptVaultToken,
} from '../src/crypto/secrets';
import { loadKeyring } from '../src/crypto/startup';
import { passwordSearchKey } from '../src/crypto/keys';
import {
  fingerprint,
  PASSWORD_INDEX,
  updatePasswordIndex,
} from '../src/crypto/passwordIndex';

/**
 * tower-keys (docs/cryptography-4.0.md, section 9). Needs only MongoDB: each
 * test uses a new database next to DATABASE_URL and drops it.
 */
const urlOf = (name: string) => {
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = `/${name}`;
  return url.href;
};

const SECRETS = [
  'kc-password-1',
  'kc-ldap-credential',
  'kc-header',
  'kc-vault',
];

describe('tower-keys', () => {
  const connections: mongoose.Connection[] = [];
  // Everything printed, to check that no secret is
  const printed: string[] = [];

  afterAll(async () => {
    clearKeys();
    for (const connection of connections) {
      await connection.dropDatabase();
      await connection.close();
    }
    const all = printed.join('\n');
    for (const secret of SECRETS) {
      expect(all).not.toContain(secret);
    }
  });

  /**
   * A database with a keyring and one secret of each kind
   */
  const setUp = async () => {
    const url = urlOf(`tower_keys_${randomBytes(6).toString('hex')}`);
    const connection = await mongoose.createConnection(url).asPromise();
    connections.push(connection);
    const db = connection.db;
    const masterKey = randomBytes(32);
    installKeys(await openKeyring(connection.getClient(), db, masterKey));

    const metadata = { Environment: 'PROD' };
    const variables = [
      { name: 'P', type: 'password', value: 'kc-password-1' },
      { name: 'S', type: 'string', value: 'plain' },
    ];
    encryptVariables('configuration', metadata, variables);
    const configuration = {
      _id: new mongoose.Types.ObjectId(),
      ...metadata,
      __metadata: metadata,
      version: 1,
      variables,
    };
    await db.collection('configuration').insertOne(configuration);
    await db.collection('maxConfiguration').insertOne({ ...configuration });
    // As Tower keeps it
    await updatePasswordIndex(db, 'maxConfiguration', configuration);

    const ldap: any = {
      _id: new mongoose.Types.ObjectId(),
      system: 'LDAP',
      url: 'ldap://ldap.example:389',
      bindDN: 'cn=tower',
    };
    ldap.bindCredentials = encryptCredential(
      ldap,
      'bindCredentials',
      'kc-ldap-credential',
    );
    const vault: any = {
      _id: new mongoose.Types.ObjectId(),
      system: 'Vault',
      url: 'https://vault.example',
    };
    vault.tokens = [
      {
        base: 'Environment',
        name: 'PROD',
        token: encryptVaultToken(vault, {
          base: 'Environment',
          name: 'PROD',
          token: 'kc-vault',
        }),
      },
    ];
    await db.collection('connection').insertMany([ldap, vault]);

    const hookId = new mongoose.Types.ObjectId();
    const hookObject = { _id: 'h1', url: 'https://hooks.example/x' };
    await db.collection('hook').insertOne({
      _id: hookId,
      method: 'afterCreate',
      model: 'configuration',
      hooks: [
        {
          ...hookObject,
          method: 'POST',
          headers: [
            {
              name: 'Authorization',
              sensitive: true,
              value: encryptHeader(
                {
                  hookId: `${hookId}`,
                  hookObjectId: 'h1',
                  url: hookObject.url,
                },
                'Authorization',
                'kc-header',
              ),
            },
            { name: 'X-Plain', sensitive: false, value: 'plain' },
          ],
        },
      ],
    });
    clearKeys();

    const env = (key = masterKey) => ({
      DATABASE_URL: url,
      TOWER_MASTER_KEY: key.toString('base64'),
    });
    const run = async (
      args: string[],
      extra: { env?: NodeJS.ProcessEnv } & Record<string, any> = {},
    ) => {
      const out: string[] = [];
      const err: string[] = [];
      const code = await runKeys(args, {
        env: extra.env ?? env(),
        out: (line) => out.push(line),
        err: (line) => err.push(line),
        ...extra,
      });
      printed.push(...out, ...err);
      return { code, out: out.join('\n'), err: err.join('\n') };
    };

    return { connection, db, url, masterKey, env, run, configuration };
  };

  const heartbeat = (db: mongoose.mongo.Db, id = 'other-instance') =>
    db
      .collection<any>(INSTANCES)
      .updateOne(
        { _id: id },
        { $set: { heartbeatAt: new Date(), startedAt: new Date() } },
        { upsert: true },
      );

  it('requires the deployment key and stopped writers for audited authentication recovery', async () => {
    const { db, run, env } = await setUp();
    const admin = await db
      .collection('member')
      .insertOne({ isAdmin: true, type: 'local', temporaryBlocked: true });
    const providers = db.collection<any>('authenticationProvider');
    await providers.insertOne({
      _id: 'registered',
      type: 'google',
      schemaVersion: 1,
      revision: 1,
      enabled: true,
      active: { credentials: { clientSecret: 'kc-password-1' } },
    });
    const sessions = db.collection('AccessToken');
    await sessions.insertMany([
      { providerId: 'registered', ttl: 100 },
      { userId: admin.insertedId, ttl: 100 },
    ]);
    expect(
      (await run(['auth-status'], { env: env(randomBytes(32)) })).code,
    ).toBe(1);
    const mixed = await db
      .collection('member')
      .insertOne({ type: 'openId', technicalUser: true });
    const status = JSON.parse((await run(['auth-status'])).out);
    expect(status.integrationMemberIds).toEqual([String(mixed.insertedId)]);
    expect(status.providers[0]._id).toBe('registered');
    await heartbeat(db);
    const disable = ['auth-disable-provider', 'registered'];
    expect((await run(disable)).code).toBe(1);
    expect((await run([...disable, '--assume-stopped'])).code).toBe(1);
    await db.collection(INSTANCES).deleteMany({});
    expect((await run(disable)).code).toBe(0);
    expect(await providers.findOne({})).toMatchObject({
      revision: 2,
      enabled: false,
    });
    expect(await sessions.countDocuments()).toBe(1);
    expect((await run(['auth-reset-admin'])).code).toBe(1);
    expect(
      (
        await run(['auth-reset-admin'], {
          readSecret: async () => 'kc-password-1',
        })
      ).code,
    ).toBe(0);
    const account = await db.collection('member').findOne({});
    expect(
      (await verifyPassword('kc-password-1', account.password)).valid,
    ).toBe(true);
    expect(account.temporaryBlocked).toBe(false);
    expect(await sessions.countDocuments()).toBe(0);
    expect(await db.collection('audit').countDocuments({ method: 'CLI' })).toBe(
      2,
    );
    expect(
      JSON.stringify(await db.collection('audit').find().toArray()),
    ).not.toContain('kc-password-1');
  });

  it('shows the keyring, its keys and instances, without key material', async () => {
    const { db, run, masterKey } = await setUp();
    await heartbeat(db);

    const text = await run(['status']);
    expect(text.code).toBe(0);
    expect(text.out).toContain('(TOWER_MASTER_KEY matches)');
    expect(text.out).toContain('Maintenance: none');
    expect(text.out).toMatch(/data-encryption\s+active/);
    expect(text.out).toMatch(/other-instance.*RUNNING/);

    const json = await run(['status', '--json']);
    const status = JSON.parse(json.out);
    expect(status.keys).toHaveLength(3);
    expect(status.instances[0]).toMatchObject({
      id: 'other-instance',
      running: true,
    });
    expect(json.out).not.toContain('wrapped');
    expect(json.out + text.out).not.toContain(masterKey.toString('base64'));

    const wrong = await run(['status'], {
      env: { ...(await setUp()).env(randomBytes(32)) },
    });
    expect(wrong.out).toContain('does NOT match');
  });

  it('verifies every stored secret, and names those it cannot decrypt', async () => {
    const { db, run, configuration } = await setUp();

    const all = await run(['verify', '--all', '--json']);
    expect(all.code).toBe(0);
    const report = JSON.parse(all.out);
    expect(
      Object.fromEntries(
        report.collections.map((el) => [el.collection, el.values]),
      ),
    ).toEqual({
      configuration: 1,
      maxConfiguration: 1,
      constantVariable: 0,
      maxConstantVariable: 0,
      connection: 2,
      authenticationProvider: 0,
      hook: 1,
    });
    expect(report.unreadable).toEqual([]);

    const value = configuration.variables[0].value as string;
    await db.collection('configuration').updateOne(
      { _id: configuration._id },
      {
        $set: {
          'variables.0.value': `${value.slice(0, -4)}${value.endsWith('AAAA') ? 'BBBB' : 'AAAA'}`,
        },
      },
    );
    const broken = await run(['verify']);
    expect(broken.code).toBe(1);
    expect(broken.out).toContain(
      `configuration ${configuration._id}: password "P" (authentication-failed)`,
    );

    const wrongKey = await run(['verify'], {
      env: { ...(await setUp()).env(randomBytes(32)) },
    });
    expect(wrongKey.code).toBe(1);
    expect(wrongKey.err).toContain('TOWER_MASTER_KEY does not match');
  });

  it('changes nothing while an instance runs, unless assumed stopped', async () => {
    const { db, run } = await setUp();
    await heartbeat(db);

    const refused = await run(['rotate-jwt-key']);
    expect(refused.code).toBe(1);
    expect(refused.err).toContain('1 instance(s) of Tower ran in the last');
    expect(await db.collection(KEYS).countDocuments()).toBe(3);

    const forced = await run(['rotate-jwt-key', '--assume-stopped']);
    expect(forced.code).toBe(0);
    expect(forced.err).toContain('Assumed stopped');
    expect(await db.collection(KEYS).countDocuments()).toBe(4);
  });

  it('backs out when an instance starts meanwhile, and Tower does not start during maintenance', async () => {
    const { db, url, run, masterKey } = await setUp();

    const raced = await run(['rotate-jwt-key'], {
      maintenanceStarted: () => heartbeat(db, 'starting-instance'),
    });
    expect(raced.code).toBe(1);
    expect(raced.err).toContain('An instance of Tower started meanwhile');
    const state = await db.collection<any>(STATE).findOne({ _id: STATE_ID });
    expect(state.maintenance).toBeNull();
    expect(await db.collection(KEYS).countDocuments()).toBe(3);
    await db.collection(INSTANCES).deleteMany({});

    // The server records itself first, and refuses to start during an
    // operation; its record is removed again
    await db.collection<any>(STATE).updateOne(
      { _id: STATE_ID },
      {
        $set: {
          maintenance: {
            operation: 'rotate-jwt-key',
            operationId: 'op_x',
            startedAt: new Date(),
          },
        },
      },
    );
    process.env.TOWER_MASTER_KEY = masterKey.toString('base64');
    await expect(loadKeyring(url)).rejects.toThrow(
      'An offline key operation is incomplete',
    );
    expect(await db.collection(INSTANCES).countDocuments()).toBe(0);

    expect((await run(['abort'])).out).toContain('rotate-jwt-key aborted.');
    process.env.TOWER_MASTER_KEY = masterKey.toString('base64');
    await loadKeyring(url);
    clearKeys();
    expect(
      await db.collection<any>(INSTANCES).findOne({ _id: instanceId }),
    ).toBeTruthy();
    await db.collection(INSTANCES).deleteMany({});
  });

  it('wraps the keyring with a new master key', async () => {
    const { connection, db, run, env, masterKey } = await setUp();
    const directory = await mkdtemp(join(tmpdir(), 'tower-keys-'));
    try {
      const file = join(directory, 'new.key');
      const newKey = randomBytes(32);
      await writeFile(file, `${newKey.toString('base64')}\n`, { mode: 0o644 });

      const open = await run([
        'rotate-master-key',
        '--new-master-key-file',
        file,
      ]);
      expect(open.code).toBe(1);
      expect(open.err).toContain('chmod 600');

      const noTerminal = await run(['rotate-master-key']);
      expect(noTerminal.err).toContain('--new-master-key-file');

      await chmod(file, 0o600);
      const sameFile = join(directory, 'same.key');
      await writeFile(sameFile, masterKey.toString('base64'), { mode: 0o600 });
      expect(
        (await run(['rotate-master-key', '--new-master-key-file', sameFile]))
          .err,
      ).toContain('is the current one');

      const keysBefore = await db
        .collection<any>(KEYS)
        .find()
        .sort({ _id: 1 })
        .toArray();
      const rotated = await run([
        'rotate-master-key',
        '--new-master-key-file',
        file,
      ]);
      expect(rotated.code).toBe(0);
      expect(rotated.out).toContain(
        `wrapped with ${masterKeyMaterial(newKey).id}`,
      );

      // Same keys, wrapped differently; data unchanged and readable
      const keysAfter = await db
        .collection<any>(KEYS)
        .find()
        .sort({ _id: 1 })
        .toArray();
      expect(keysAfter.map((el) => el._id)).toEqual(
        keysBefore.map((el) => el._id),
      );
      expect(keysAfter[0].wrapped).not.toBe(keysBefore[0].wrapped);
      await expect(
        openKeyring(connection.getClient(), db, masterKey),
      ).rejects.toThrow('TOWER_MASTER_KEY does not match');
      expect((await run(['verify', '--all'], { env: env(newKey) })).code).toBe(
        0,
      );

      // The prompt asks twice
      const typed = randomBytes(32).toString('base64');
      const answers = [typed, typed];
      const prompted = await run(['rotate-master-key'], {
        env: env(newKey),
        readSecret: async () => answers.shift(),
      });
      expect(prompted.code).toBe(0);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('rotates the JWT key, and revokes the old one', async () => {
    const { db, run } = await setUp();
    const before = await db
      .collection<any>(KEYS)
      .findOne({ purpose: 'jwt-signing' });

    const rotated = JSON.parse((await run(['rotate-jwt-key', '--json'])).out);
    expect(rotated.retired).toBe(before._id);
    const jwtKeys = await db
      .collection<any>(KEYS)
      .find({ purpose: 'jwt-signing' })
      .toArray();
    expect(jwtKeys.map((el) => [el._id, el.status]).sort()).toEqual(
      [
        [before._id, 'retired'],
        [rotated.active, 'active'],
      ].sort(),
    );

    const active = await run(['revoke-jwt-key', rotated.active]);
    expect(active.code).toBe(1);
    expect(active.err).toContain('only a retired key');

    expect((await run(['revoke-jwt-key', before._id])).code).toBe(0);
    const revoked = await db.collection<any>(KEYS).findOne({ _id: before._id });
    expect(revoked.status).toBe('destroyed');
    expect(revoked.wrapped).toBeUndefined();
    // Tower opens the keyring without it
    expect((await run(['verify'])).code).toBe(0);
  });

  it('destroys only a retired data key that no value uses', async () => {
    const { db, run, masterKey } = await setUp();
    const active = await db
      .collection<any>(KEYS)
      .findOne({ purpose: 'data-encryption' });
    expect((await run(['destroy-key', active._id])).err).toContain(
      'only a retired key',
    );

    // The active key retired, as a rotation would leave it, and a new one
    const material = masterKeyMaterial(masterKey);
    const doc = {
      _id: `k_${randomBytes(16).toString('base64url')}`,
      purpose: 'data-encryption' as const,
      algorithm: 'AES-256-GCM',
      format: 1,
    };
    await db
      .collection<any>(KEYS)
      .updateOne({ _id: active._id }, { $set: { status: 'retired' } });
    await db.collection<any>(KEYS).insertOne({
      ...doc,
      status: 'active',
      wrapped: wrapKey(material, doc, randomBytes(32)),
      createdAt: new Date(),
    });

    const used = await run(['destroy-key', active._id]);
    expect(used.code).toBe(1);
    expect(used.err).toContain('5 stored values still use key');
    const state = await db.collection<any>(STATE).findOne({ _id: STATE_ID });
    expect(state.maintenance).toBeNull();

    for (const name of [
      'configuration',
      'maxConfiguration',
      'connection',
      'hook',
    ]) {
      await db.collection(name).deleteMany({});
    }
    expect((await run(['destroy-key', active._id])).code).toBe(0);
    expect(
      (await db.collection<any>(KEYS).findOne({ _id: active._id })).wrapped,
    ).toBeUndefined();
  });

  it('aborts an operation, keeping a new key readable', async () => {
    const { db, run, masterKey } = await setUp();
    expect((await run(['abort'])).out).toContain('No operation is incomplete');

    const material = masterKeyMaterial(masterKey);
    const doc = {
      _id: `k_${randomBytes(16).toString('base64url')}`,
      purpose: 'data-encryption' as const,
      algorithm: 'AES-256-GCM',
      format: 1,
    };
    await db.collection<any>(KEYS).insertOne({
      ...doc,
      status: 'pending',
      wrapped: wrapKey(material, doc, randomBytes(32)),
      createdAt: new Date(),
    });
    await db.collection<any>(STATE).updateOne(
      { _id: STATE_ID },
      {
        $set: {
          maintenance: {
            operation: 'rotate-data-key',
            operationId: 'op_y',
            startedAt: new Date(),
          },
        },
      },
    );
    expect((await run(['status'])).out).toContain('rotate-data-key since');
    expect((await run(['rotate-jwt-key'])).err).toContain(
      'rotate-data-key is incomplete',
    );

    const aborted = await run(['abort']);
    expect(aborted.out).toContain('1 new key(s) kept as retired');
    expect(
      (await db.collection<any>(KEYS).findOne({ _id: doc._id })).status,
    ).toBe('retired');
    expect((await run(['verify', '--all'])).code).toBe(0);
  });

  it('explains its use', async () => {
    const { run } = await setUp();
    expect((await run([])).code).toBe(2);
    expect((await run(['--help'])).out).toContain('rotate-master-key');
    expect((await run(['nonsense'])).code).toBe(2);
    expect((await run(['status'], { env: {} })).err).toBe(
      'DATABASE_URL is not set',
    );
  });

  // Corrupts the password of a saved configuration
  const corrupt = async (db: mongoose.mongo.Db, configuration: any) => {
    const value = configuration.variables[0].value as string;
    await db.collection('configuration').updateOne(
      { _id: configuration._id },
      {
        $set: {
          'variables.0.value': `${value.slice(0, -4)}${value.endsWith('AAAA') ? 'BBBB' : 'AAAA'}`,
        },
      },
    );
  };

  it('rotates both active and draft authentication credentials', async () => {
    const { connection, db, run, masterKey } = await setUp();
    installKeys(await openKeyring(connection.getClient(), db, masterKey));
    const target = {
      _id: 'fictional-provider',
      type: 'oidc' as const,
      issuer: 'https://issuer.example',
      clientId: 'fictional-client',
    };
    const providers = db.collection<any>('authenticationProvider');
    await providers.insertOne({
      ...target,
      active: {
        credentials: updateCredentials(target, { clientSecret: SECRETS[1] }),
      },
      draft: {
        credentials: updateCredentials(target, {
          transactionSecret: SECRETS[2],
        }),
      },
    });
    clearKeys();
    const rotated = await run(['rotate-data-key', '--json']);
    expect(rotated.code).toBe(0);
    const report = JSON.parse(rotated.out);
    expect(report.reencrypted).toBe(7);
    const verified = JSON.parse((await run(['verify', '--all', '--json'])).out);
    expect(verified.valuesByKey).toEqual({ [report.newKey]: 7 });
    installKeys(await openKeyring(connection.getClient(), db, masterKey));
    const saved = await providers.findOne({});
    expect(
      readCredential(target, saved.active.credentials, 'clientSecret'),
    ).toBe(SECRETS[1]);
    expect(
      readCredential(target, saved.draft.credentials, 'transactionSecret'),
    ).toBe(SECRETS[2]);
  });

  it('re-encrypts every stored secret with a new data key', async () => {
    const { connection, db, run, masterKey } = await setUp();
    const old = await db
      .collection<any>(KEYS)
      .findOne({ purpose: 'data-encryption' });

    const rotated = await run(['rotate-data-key', '--json']);
    expect(rotated.code).toBe(0);
    const report = JSON.parse(rotated.out);
    expect(report).toMatchObject({
      previousKey: old._id,
      reencrypted: 5,
      skipped: 0,
      unreadable: 0,
      activated: true,
    });

    const keys = await db
      .collection<any>(KEYS)
      .find({ purpose: 'data-encryption' })
      .toArray();
    expect(keys.map((el) => [el._id, el.status]).sort()).toEqual(
      [
        [old._id, 'retired'],
        [report.newKey, 'active'],
      ].sort(),
    );
    expect(
      Number(keys.find((el) => el._id === report.newKey).usage.encryptions),
    ).toBe(5);

    // Everything under the new key, with the same plaintext
    const verified = JSON.parse((await run(['verify', '--all', '--json'])).out);
    expect(verified.valuesByKey).toEqual({ [report.newKey]: 5 });
    installKeys(await openKeyring(connection.getClient(), db, masterKey));
    const saved = await db.collection('configuration').findOne({});
    expect(decryptVariables('configuration', saved).variables[0].value).toBe(
      'kc-password-1',
    );
    const ldap = await db.collection('connection').findOne({ system: 'LDAP' });
    expect(decryptCredential(ldap, 'bindCredentials')).toBe(
      'kc-ldap-credential',
    );
    clearKeys();

    // The old key is no longer used
    expect((await run(['destroy-key', old._id])).code).toBe(0);
    expect((await run(['verify', '--all'])).code).toBe(0);
  });

  it('activates nothing while values cannot be decrypted, unless accepted', async () => {
    const { db, run, configuration } = await setUp();
    await corrupt(db, configuration);
    const old = await db
      .collection<any>(KEYS)
      .findOne({ purpose: 'data-encryption' });

    const stopped = await run(['rotate-data-key']);
    expect(stopped.code).toBe(1);
    expect(stopped.out).toContain(
      'Not activated: 1 values cannot be decrypted.',
    );
    expect(stopped.out).toContain(
      `configuration ${configuration._id}: password "P" (authentication-failed)`,
    );
    expect((await run(['status'])).out).toContain('rotate-data-key since');

    // Run again: continues, nothing re-encrypted twice
    const accepted = JSON.parse(
      (await run(['rotate-data-key', '--accept-unreadable', '--json'])).out,
    );
    expect(accepted).toMatchObject({
      activated: true,
      reencrypted: 4,
      unreadable: 1,
    });
    const state = await db.collection<any>(STATE).findOne({ _id: STATE_ID });
    expect(state.maintenance).toBeNull();

    // The old key stays for the unreadable value
    const destroy = await run(['destroy-key', old._id]);
    expect(destroy.code).toBe(1);
    expect(destroy.err).toContain('1 stored values still use key');
  });

  it('can be aborted halfway, every value staying readable', async () => {
    const { db, run, configuration } = await setUp();
    await corrupt(db, configuration);
    const old = await db
      .collection<any>(KEYS)
      .findOne({ purpose: 'data-encryption' });

    expect((await run(['rotate-data-key'])).code).toBe(1);
    expect((await run(['abort'])).out).toContain(
      'rotate-data-key aborted. 1 new key(s) kept as retired.',
    );
    expect(
      (await db.collection<any>(KEYS).findOne({ _id: old._id })).status,
    ).toBe('active');

    const verified = JSON.parse((await run(['verify', '--all', '--json'])).out);
    expect(verified.unreadable).toHaveLength(1);
    expect(
      Object.values(verified.valuesByKey).reduce(
        (a: number, b: number) => a + b,
        0,
      ),
    ).toBe(5);

    // Fixed, then rotated again from the start
    await db.collection('configuration').deleteOne({ _id: configuration._id });
    expect((await run(['rotate-data-key'])).code).toBe(0);
  });

  it('builds the password index again, and rotates its search key', async () => {
    const { connection, db, run, masterKey } = await setUp();
    const index = db.collection<any>(PASSWORD_INDEX);
    const searchKeys = () =>
      db
        .collection<any>(KEYS)
        .find({ purpose: 'password-search' })
        .sort({ createdAt: 1 })
        .toArray();
    const [first] = await searchKeys();

    const built = await run(['rebuild-password-index', '--json']);
    expect(built.code).toBe(0);
    expect(JSON.parse(built.out)).toEqual({
      searchKey: first._id,
      indexed: 1,
      unreadable: 0,
    });
    installKeys(await openKeyring(connection.getClient(), db, masterKey));
    const print = fingerprint(passwordSearchKey(), 'kc-password-1');
    clearKeys();
    expect(
      await index.find({}, { projection: { _id: 0, record: 0 } }).toArray(),
    ).toEqual([
      {
        source: 'maxConfiguration',
        name: 'P',
        keyId: first._id,
        fingerprint: print,
      },
    ]);
    expect(
      JSON.parse((await run(['status', '--json'])).out).passwordIndex,
    ).toEqual({
      activeKey: first._id,
      entries: 1,
      entriesByKey: { [first._id]: 1 },
      otherKey: 0,
    });
    expect((await run(['verify', '--all'])).out).toContain(
      'Password index: 1 entries, all with the active search key',
    );

    // Problems verify finds
    const other = await index.insertOne({ keyId: 'k_other', fingerprint: 'x' });
    const stale = await run(['verify']);
    expect(stale.code).toBe(1);
    expect(stale.out).toContain(
      '1 entries of the password index have another search key: run tower-keys rebuild-password-index',
    );
    await index.deleteOne({ _id: other.insertedId });
    await index.deleteMany({});
    const missing = await run(['verify', '--all']);
    expect(missing.code).toBe(1);
    expect(missing.out).toContain(
      'The password index has 0 entries for 1 readable passwords of latest versions',
    );
    expect((await run(['verify'])).code).toBe(0);
    await run(['rebuild-password-index']);

    // A new search key: the index is built with it
    const rotated = JSON.parse(
      (await run(['rotate-search-key', '--json'])).out,
    );
    expect(rotated).toMatchObject({ retired: first._id, indexed: 1 });
    expect((await searchKeys()).map((el) => [el._id, el.status])).toEqual([
      [first._id, 'retired'],
      [rotated.active, 'active'],
    ]);
    expect(await index.distinct('keyId')).toEqual([rotated.active]);
    expect((await index.findOne({})).fingerprint).not.toBe(print);
    expect((await run(['verify', '--all'])).code).toBe(0);

    // The old key can be erased; an active one or a JWT key cannot
    expect((await run(['destroy-key', rotated.active])).err).toContain(
      'only a retired key can be destroyed',
    );
    const jwt = await db
      .collection<any>(KEYS)
      .findOne({ purpose: 'jwt-signing' });
    expect((await run(['destroy-key', jwt._id])).err).toContain(
      'tower-keys revoke-jwt-key',
    );
    const destroyed = await run(['destroy-key', first._id]);
    expect(destroyed.out).toBe(`Search key ${first._id} is destroyed.`);
    expect(
      await db.collection<any>(KEYS).findOne({ _id: first._id }),
    ).not.toHaveProperty('wrapped');
  });

  it('continues an interrupted index build, or empties the index when aborted', async () => {
    const { db, run } = await setUp();
    const index = db.collection<any>(PASSWORD_INDEX);
    const interrupted = {
      maintenanceStarted: () => Promise.reject(new Error('stop')),
    };

    // Interrupted rotation: run again, it finishes
    expect((await run(['rotate-search-key'], interrupted)).code).toBe(1);
    expect((await run(['status'])).out).toContain('rotate-search-key since');
    const continued = await run(['rotate-search-key']);
    expect(continued.code).toBe(0);
    expect(continued.err).toContain('Continuing rotate-search-key');
    expect(await index.countDocuments()).toBe(1);

    // Interrupted rebuild, aborted: no partial index is left
    expect((await run(['rebuild-password-index'], interrupted)).code).toBe(1);
    expect(await index.countDocuments()).toBe(1);
    const aborted = await run(['abort']);
    expect(aborted.out).toContain(
      'The password index is emptied: Tower builds it again when it starts.',
    );
    expect(await index.countDocuments()).toBe(0);
    expect(
      (await db.collection<any>(STATE).findOne({ _id: STATE_ID })).maintenance,
    ).toBeNull();
  });
});
