import { hashPassword, passwordBytes } from '../crypto/passwords';
import { SANITIZER_VERSION } from '../helpers/auditSanitizer';
import { randomBytes } from 'crypto';
import { readFile, stat } from 'fs/promises';
import { mongo } from 'mongoose';
import { parseArgs } from 'util';
import { DecryptionError, secretKey } from '../crypto/envelope';
import { allInstances, freshInstances, FRESH_MS } from '../crypto/instances';
import {
  KEY_FORMAT,
  KeyringError,
  KEYS,
  masterKeyMaterial,
  MasterKeyMaterial,
  newKeyId,
  STATE,
  STATE_ID,
  unwrapKey,
  verifyKeyring,
  wrapKey,
} from '../crypto/keyring';
import {
  ALGORITHMS,
  clearKeys,
  decryptSecret,
  encryptSecret,
  installKeys,
  LoadedKey,
  Purpose,
  takeUsage,
} from '../crypto/keys';
import {
  MASTER_KEY_VARIABLE,
  MasterKeyError,
  takeMasterKey,
} from '../crypto/masterKey';
import {
  buildPasswordIndex,
  INDEX_SOURCES,
  IndexSource,
  PASSWORD_INDEX,
} from '../crypto/passwordIndex';
import { keyIdOf, SECRET_COLLECTIONS } from '../crypto/storedSecrets';

/**
 * tower-keys: offline administration of the keyring
 * (docs/cryptography-4.0.md, section 9). Commands that change the keyring
 * run only while no instance of Tower runs. Output has counts, key ids and
 * record ids, never key material or values.
 */

export interface KeysIo {
  env: NodeJS.ProcessEnv;
  out: (line: string) => void;
  err: (line: string) => void;
  // A secret typed on a terminal, not shown; undefined without a terminal
  readSecret?: (question: string) => Promise<string>;
  // Tests: what happens right after maintenance started
  maintenanceStarted?: () => Promise<void>;
}

export class CliError extends Error {
  constructor(
    message: string,
    readonly exitCode = 1,
  ) {
    super(message);
    this.name = 'CliError';
  }
}

export const USAGE = `Usage: node dist/cli/keys.js <command> [options]

Reads DATABASE_URL and TOWER_MASTER_KEY from the environment (or .env).
Commands that change the keyring need every instance of Tower stopped.

Commands:
  auth-status               Provider IDs and local admin state, no credentials
  auth-reset-admin          Reset protected local admin password at terminal
  auth-disable-provider <id> Disable one provider and end its human sessions
  status                    Keys, their use, maintenance, running instances
  verify [--all]            Unwraps every key, decrypts a sample (or all) of
                            the stored secrets
  rotate-master-key         Wraps the keys with a new master key, read from
                            --new-master-key-file <file> or typed
  rotate-jwt-key            New key for access tokens; the old one still
                            verifies them until it is revoked
  rotate-data-key           Re-encrypts every stored secret, history included,
                            with a new data key; can be run again to continue.
                            --accept-unreadable activates it although some
                            values cannot be decrypted
  revoke-jwt-key <key id>   Tokens signed with that retired key stop working
  rebuild-password-index    Computes again the fingerprints of the passwords
                            of the latest versions, for Find variable
  rotate-search-key         New key for those fingerprints; the index is built
                            again with it
  destroy-key <key id>      Erases a retired data key no value uses any more,
                            or a retired search key
  abort                     Ends an incomplete operation

Options:
  --json                    Output as JSON
  --assume-stopped          Run although instances sent a heartbeat in the
                            last minute (only once they are surely stopped)
`;

const OPTIONS = {
  json: { type: 'boolean' },
  all: { type: 'boolean' },
  'assume-stopped': { type: 'boolean' },
  'accept-unreadable': { type: 'boolean' },
  'new-master-key-file': { type: 'string' },
  help: { type: 'boolean', short: 'h' },
} as const;

type Options = {
  json?: boolean;
  all?: boolean;
  'assume-stopped'?: boolean;
  'accept-unreadable'?: boolean;
  'new-master-key-file'?: string;
  help?: boolean;
};

interface Context {
  client: mongo.MongoClient;
  db: mongo.Db;
  io: KeysIo;
  options: Options;
  args: string[];
}

// A command's result: lines for people, an object for --json
interface Result {
  lines: string[];
  json: object;
  exitCode?: number;
}

const SAMPLE_SIZE = 100;
const LISTED = 100;

//====================================================
// Keyring
//====================================================

const stateOf = async (db: mongo.Db) => {
  const state = await db.collection<any>(STATE).findOne({ _id: STATE_ID });
  if (!state) {
    throw new CliError(
      'This database has no keyring: start Tower once to create it',
    );
  }
  return state;
};

const masterKeyOf = (io: KeysIo) => {
  try {
    return takeMasterKey(io.env);
  } catch (e) {
    throw new CliError(e instanceof MasterKeyError ? e.message : 'error');
  }
};

/**
 * The keyring opened with the master key of the environment, also during an
 * operation of tower-keys.
 */
const openWithMasterKey = async (db: mongo.Db, io: KeysIo) => {
  const state = await stateOf(db);
  const masterKey = masterKeyOf(io);
  const material = masterKeyMaterial(masterKey);
  masterKey.fill(0);
  try {
    const keys = await verifyKeyring(db, material, state, {
      maintenance: true,
    });
    return { state, material, keys };
  } catch (e) {
    material.kek.fill(0);
    throw e instanceof KeyringError ? new CliError(e.message) : e;
  }
};

const operationId = () => `op_${randomBytes(12).toString('base64url')}`;

/**
 * Starts an operation that changes the keyring: only while no instance runs,
 * and only one at a time. An incomplete operation of the same kind is
 * continued.
 */
const beginMaintenance = async (
  context: Context,
  operation: string,
): Promise<{ id: string; checkpoint: any; resumed: boolean }> => {
  const { db, options, io } = context;

  let told = false;
  const running = async () => {
    const fresh = await freshInstances(db);
    if (fresh.length === 0) {
      return false;
    }
    if (options['assume-stopped']) {
      if (told) {
        return false;
      }
      told = true;
      io.err(
        `Assumed stopped: ${fresh.length} instance(s) sent a heartbeat in the last ${FRESH_MS / 1000} seconds (${fresh
          .map((el) => el._id)
          .join(', ')})`,
      );
      return false;
    }
    return fresh;
  };

  const before = await running();
  if (before) {
    throw new CliError(
      `${before.length} instance(s) of Tower ran in the last ${FRESH_MS / 1000} seconds (${before
        .map((el) => el._id)
        .join(
          ', ',
        )}): stop every instance and try again. If they are surely stopped, use --assume-stopped`,
    );
  }

  const state = await stateOf(db);
  if (state.maintenance) {
    if (state.maintenance.operation === operation) {
      io.err(
        `Continuing ${operation} started ${new Date(state.maintenance.startedAt).toISOString()}`,
      );
      return {
        id: state.maintenance.operationId,
        checkpoint: state.maintenance.checkpoint ?? {},
        resumed: true,
      };
    }
    throw new CliError(
      `${state.maintenance.operation} is incomplete: run it again to finish it, or tower-keys abort`,
    );
  }

  const id = operationId();
  const started = await db.collection<any>(STATE).updateOne(
    { _id: STATE_ID, maintenance: null },
    {
      $set: {
        maintenance: {
          operation,
          operationId: id,
          startedAt: new Date(),
          checkpoint: {},
        },
      },
      // Instances that loaded the keyring before stop at their next heartbeat
      $inc: { revision: 1 },
    },
  );
  if (started.modifiedCount !== 1) {
    throw new CliError('Another tower-keys operation has just started');
  }

  await io.maintenanceStarted?.();

  // An instance that started meanwhile has recorded itself before checking
  // the keyring: either it saw the maintenance, or it is seen here
  const after = await running();
  if (after) {
    await endMaintenance(db, id);
    throw new CliError(
      `An instance of Tower started meanwhile (${after
        .map((el) => el._id)
        .join(', ')}): stop every instance and try again`,
    );
  }

  return { id, checkpoint: {}, resumed: false };
};

const endMaintenance = (
  db: mongo.Db,
  id: string,
  session?: mongo.ClientSession,
) =>
  db
    .collection<any>(STATE)
    .updateOne(
      { _id: STATE_ID, 'maintenance.operationId': id },
      { $set: { maintenance: null } },
      session ? { session } : {},
    );

const inTransaction = async (
  client: mongo.MongoClient,
  fn: (session: mongo.ClientSession) => Promise<void>,
) => {
  const session = client.startSession();
  try {
    await session.withTransaction(() => fn(session));
  } finally {
    await session.endSession();
  }
};

const keyDoc = (purpose: Purpose) => ({
  _id: newKeyId(),
  purpose,
  algorithm: ALGORITHMS[purpose],
  format: KEY_FORMAT,
});

//====================================================
// New master key
//====================================================

const NEW_KEY_TEXT = /^[A-Za-z0-9+/]{43}=$/;

const parseNewMasterKey = (text: string) => {
  const key = Buffer.from(text, 'base64');
  if (
    !NEW_KEY_TEXT.test(text) ||
    key.length !== 32 ||
    key.toString('base64') !== text
  ) {
    key.fill(0);
    throw new CliError(
      'The new master key must be 32 bytes in standard Base64 (44 characters, ending with =): generate one with openssl rand -base64 32',
    );
  }
  return key;
};

const newMasterKey = async (context: Context) => {
  const file = context.options['new-master-key-file'];
  if (file) {
    const info = await stat(file).catch(() => {
      throw new CliError(`Cannot read ${file}`);
    });
    if ((info.mode & 0o077) !== 0) {
      throw new CliError(
        `${file} can be read by other users: allow only its owner (chmod 600)`,
      );
    }
    const text = (await readFile(file, 'utf8')).replace(/\r?\n$/, '');
    return parseNewMasterKey(text);
  }

  if (!context.io.readSecret) {
    throw new CliError(
      'Give the new master key with --new-master-key-file, or run on a terminal to type it',
    );
  }
  const typed = await context.io.readSecret('New master key: ');
  const again = await context.io.readSecret('New master key again: ');
  if (typed !== again) {
    throw new CliError('The two entries differ');
  }
  return parseNewMasterKey(typed.trim());
};

//====================================================
// Commands
//====================================================

const date = (value: unknown) =>
  value ? new Date(value as any).toISOString() : '-';

const status = async ({ db, io }: Context): Promise<Result> => {
  const state = await stateOf(db);
  const keys = await db
    .collection<any>(KEYS)
    .find({}, { projection: { wrapped: 0 } })
    .sort({ purpose: 1, createdAt: 1 })
    .toArray();
  const instances = await allInstances(db);
  const fresh = new Set((await freshInstances(db)).map((el) => el._id));
  const index = await passwordIndexOf(
    db,
    keys.find(
      (el) => el.purpose === 'password-search' && el.status === 'active',
    )?._id,
  );

  let masterKeyMatches: boolean | undefined;
  if (io.env[MASTER_KEY_VARIABLE]) {
    const masterKey = masterKeyOf(io);
    const material = masterKeyMaterial(masterKey);
    masterKey.fill(0);
    material.kek.fill(0);
    masterKeyMatches = material.id === state.mkId;
  }

  const json = {
    keyring: {
      format: state.format,
      masterKeyId: state.mkId,
      masterKeyMatches,
      createdAt: state.createdAt,
      maintenance: state.maintenance
        ? {
            operation: state.maintenance.operation,
            operationId: state.maintenance.operationId,
            startedAt: state.maintenance.startedAt,
          }
        : null,
    },
    keys: keys.map((el) => ({
      id: el._id,
      purpose: el.purpose,
      algorithm: el.algorithm,
      status: el.status,
      createdAt: el.createdAt,
      activatedAt: el.activatedAt,
      retiredAt: el.retiredAt,
      destroyedAt: el.destroyedAt,
      rotatedFrom: el.rotatedFrom,
      encryptions:
        el.usage?.encryptions !== undefined
          ? Number(el.usage.encryptions)
          : undefined,
    })),
    passwordIndex: index,
    instances: instances.map((el) => ({
      id: el._id,
      host: el.host,
      startedAt: el.startedAt,
      heartbeatAt: el.heartbeatAt,
      running: fresh.has(el._id),
    })),
  };

  const lines = [
    `Keyring: format ${state.format}, master key ${state.mkId}${
      masterKeyMatches === undefined
        ? ''
        : masterKeyMatches
          ? ' (TOWER_MASTER_KEY matches)'
          : ' (TOWER_MASTER_KEY does NOT match)'
    }`,
    `Maintenance: ${
      state.maintenance
        ? `${state.maintenance.operation} since ${date(state.maintenance.startedAt)} (incomplete: run it again, or tower-keys abort)`
        : 'none'
    }`,
    '',
    'Keys:',
    ...json.keys.map(
      (el) =>
        `  ${el.id}  ${el.purpose.padEnd(15)}  ${el.status.padEnd(9)}  created ${date(el.createdAt)}${
          el.retiredAt ? `, retired ${date(el.retiredAt)}` : ''
        }${el.destroyedAt ? `, destroyed ${date(el.destroyedAt)}` : ''}${
          el.encryptions !== undefined ? `, ${el.encryptions} encryptions` : ''
        }`,
    ),
    '',
    indexLine(index),
    '',
    `Instances:${json.instances.length === 0 ? ' none' : ''}`,
    ...json.instances.map(
      (el) =>
        `  ${el.id}${el.host ? ` (${el.host})` : ''}  heartbeat ${date(el.heartbeatAt)}${
          el.running ? '  RUNNING' : '  stale'
        }`,
    ),
  ];

  return { lines, json };
};

interface Failure {
  collection: string;
  id: string;
  what: string;
  reason: string;
}

const verify = async ({ db, io, options }: Context): Promise<Result> => {
  const { state, material, keys } = await openWithMasterKey(db, io);
  material.kek.fill(0);
  installKeys(keys);
  try {
    const known = new Set(keys.map((el) => el.id));
    const collections: Array<{
      collection: string;
      documents: number;
      values: number;
      unreadable: number;
    }> = [];
    const byKey: Record<string, number> = {};
    const failures: Failure[] = [];

    for (const { name, filter, secretsOf } of SECRET_COLLECTIONS) {
      const cursor = options.all
        ? db.collection<any>(name).find(filter)
        : db
            .collection<any>(name)
            .aggregate([
              { $match: filter },
              { $sample: { size: SAMPLE_SIZE } },
            ]);
      const counts = {
        collection: name,
        documents: 0,
        values: 0,
        unreadable: 0,
      };
      for await (const doc of cursor) {
        counts.documents++;
        for (const secret of secretsOf(doc)) {
          counts.values++;
          const keyId = keyIdOf(secret.value);
          if (keyId) {
            byKey[keyId] = (byKey[keyId] ?? 0) + 1;
          }
          try {
            decryptSecret(secret.aad, secret.value);
          } catch (e) {
            counts.unreadable++;
            failures.push({
              collection: name,
              id: `${doc._id}`,
              what: secret.label,
              reason:
                keyId && !known.has(keyId)
                  ? 'unknown key'
                  : e instanceof DecryptionError
                    ? e.reason
                    : 'error',
            });
          }
        }
      }
      collections.push(counts);
    }

    // The password index: every entry with the active search key and, when
    // everything was read, one entry per readable password of a latest version
    const index = await passwordIndexOf(
      db,
      keys.find(
        (el) => el.purpose === 'password-search' && el.status === 'active',
      )?.id,
    );
    const latest = options.all
      ? collections
          .filter((el) =>
            INDEX_SOURCES.some(({ source }) => source === el.collection),
          )
          .reduce((sum, el) => sum + el.values - el.unreadable, 0)
      : undefined;
    const indexProblem =
      index.otherKey > 0
        ? `${index.otherKey} entries of the password index have another search key: run tower-keys rebuild-password-index`
        : latest !== undefined && latest !== index.entries
          ? `The password index has ${index.entries} entries for ${latest} readable passwords of latest versions: run tower-keys rebuild-password-index`
          : undefined;

    const json = {
      masterKeyId: state.mkId,
      keys: keys.length,
      scope: options.all ? 'all' : `sample of ${SAMPLE_SIZE} per collection`,
      collections,
      valuesByKey: byKey,
      unreadable: failures,
      passwordIndex: {
        ...index,
        latestPasswords: latest,
        problem: indexProblem,
      },
    };
    const lines = [
      `Master key matches; ${keys.length} keys unwrapped.`,
      `Stored secrets (${json.scope}):`,
      ...collections.map(
        (el) =>
          `  ${el.collection.padEnd(20)} ${el.documents} documents, ${el.values} values, ${el.unreadable} unreadable`,
      ),
      'Values by key:',
      ...Object.entries(byKey).map(([id, count]) => `  ${id}  ${count}`),
      ...(failures.length > 0
        ? [
            `${failures.length} values cannot be decrypted:`,
            ...failures
              .slice(0, LISTED)
              .map(
                (el) =>
                  `  ${el.collection} ${el.id}: ${el.what} (${el.reason})`,
              ),
            ...(failures.length > LISTED
              ? [`  … and ${failures.length - LISTED} more (see --json)`]
              : []),
          ]
        : ['Every value read can be decrypted.']),
      indexProblem ?? indexLine(index),
    ];
    return {
      lines,
      json,
      exitCode: failures.length > 0 || indexProblem ? 1 : 0,
    };
  } finally {
    clearKeys();
  }
};

const rotateMasterKey = async (context: Context): Promise<Result> => {
  const { db, client, io } = context;
  const { material } = await openWithMasterKey(db, io);
  let next: MasterKeyMaterial | undefined;
  try {
    const newKey = await newMasterKey(context);
    next = masterKeyMaterial(newKey);
    newKey.fill(0);
    if (next.id === material.id) {
      throw new CliError('The new master key is the current one');
    }

    const operation = await beginMaintenance(context, 'rotate-master-key');
    const docs = await db
      .collection<any>(KEYS)
      .find({ status: { $ne: 'destroyed' } })
      .toArray();

    // Wrapped again, and checked, before anything is written
    const rewrapped = docs.map((doc) => {
      const key = unwrapKey(material, doc);
      const wrapped = wrapKey(next!, doc, key);
      const check = unwrapKey(next!, { ...doc, wrapped });
      const same = check.equals(key);
      key.fill(0);
      check.fill(0);
      if (!same) {
        throw new CliError(`Key ${doc._id} could not be wrapped again`);
      }
      return { id: doc._id, wrapped };
    });

    await inTransaction(client, async (session) => {
      for (const el of rewrapped) {
        await db.collection<any>(KEYS).updateOne(
          { _id: el.id },
          { $set: { wrapped: el.wrapped } },
          {
            session,
          },
        );
      }
      const switched = await db.collection<any>(STATE).updateOne(
        {
          _id: STATE_ID,
          mkId: material.id,
          'maintenance.operationId': operation.id,
        },
        {
          $set: {
            mkId: next!.id,
            mkCheck: next!.check,
            masterKeyRotatedAt: new Date(),
            maintenance: null,
          },
        },
        { session },
      );
      if (switched.modifiedCount !== 1) {
        throw new CliError('The keyring changed during the operation');
      }
    });

    // Opens with the new master key, as Tower will
    const state = await stateOf(db);
    material.kek.fill(0);
    try {
      await verifyKeyring(db, next, state);
    } catch (e) {
      throw new CliError(
        `The keyring was wrapped again but does not open with the new master key: ${e.message}`,
      );
    }

    return {
      lines: [
        `Master key rotated: ${rewrapped.length} keys wrapped with ${next.id} (was ${material.id}).`,
        'Start Tower with the new TOWER_MASTER_KEY.',
        'Keep the old master key as long as backups made before now are kept: they need it.',
      ],
      json: {
        masterKeyId: next.id,
        previousMasterKeyId: material.id,
        keys: rewrapped.length,
      },
    };
  } finally {
    material.kek.fill(0);
    next?.kek.fill(0);
  }
};

const rotateJwtKey = async (context: Context): Promise<Result> => {
  const { db, client, io } = context;
  const { material, keys } = await openWithMasterKey(db, io);
  try {
    const current = keys.find(
      (el) => el.purpose === 'jwt-signing' && el.status === 'active',
    ) as LoadedKey;
    const operation = await beginMaintenance(context, 'rotate-jwt-key');

    const doc = keyDoc('jwt-signing');
    const bytes = randomBytes(32);
    const wrapped = wrapKey(material, doc, bytes);
    bytes.fill(0);
    const now = new Date();

    await inTransaction(client, async (session) => {
      await db
        .collection<any>(KEYS)
        .updateOne(
          { _id: current.id, status: 'active' },
          { $set: { status: 'retired', retiredAt: now } },
          { session },
        );
      await db.collection<any>(KEYS).insertOne(
        {
          ...doc,
          status: 'active',
          wrapped,
          createdAt: now,
          activatedAt: now,
          rotatedFrom: current.id,
        },
        { session },
      );
      await endMaintenance(db, operation.id, session);
    });

    return {
      lines: [
        `New JWT key ${doc._id} is active; ${current.id} is retired.`,
        'Start Tower again. Tokens signed with the retired key keep working until:',
        `  tower-keys revoke-jwt-key ${current.id}`,
      ],
      json: { active: doc._id, retired: current.id },
    };
  } finally {
    material.kek.fill(0);
  }
};

/**
 * Erases a retired key: its wrapped material leaves the database (only older
 * backups keep it).
 */
const destroy = async (
  context: Context,
  purpose: Purpose,
  operationName: string,
  check?: (id: string) => Promise<void>,
): Promise<string> => {
  const { db, client, io, args } = context;
  const id = args[0];
  if (!id) {
    throw new CliError(
      `Give the id of the key: tower-keys ${operationName} <key id>`,
      2,
    );
  }
  const { material } = await openWithMasterKey(db, io);
  material.kek.fill(0);

  const doc = await db.collection<any>(KEYS).findOne({ _id: id });
  if (!doc || doc.purpose !== purpose) {
    throw new CliError(`There is no ${purpose} key ${id}`);
  }
  if (doc.status !== 'retired') {
    throw new CliError(
      `Key ${id} is ${doc.status}: only a retired key can be ${operationName === 'revoke-jwt-key' ? 'revoked' : 'destroyed'}`,
    );
  }

  const operation = await beginMaintenance(context, operationName);
  try {
    await check?.(id);
  } catch (e) {
    await endMaintenance(db, operation.id);
    throw e;
  }

  await inTransaction(client, async (session) => {
    await db.collection<any>(KEYS).updateOne(
      { _id: id, status: 'retired' },
      {
        $set: { status: 'destroyed', destroyedAt: new Date() },
        $unset: { wrapped: '' },
      },
      { session },
    );
    await endMaintenance(db, operation.id, session);
  });
  return id;
};

const revokeJwtKey = async (context: Context): Promise<Result> => {
  const id = await destroy(context, 'jwt-signing', 'revoke-jwt-key');
  return {
    lines: [
      `JWT key ${id} is revoked: tokens it signed no longer work once Tower starts again.`,
      'Technical tokens it signed must be issued again.',
    ],
    json: { revoked: id },
  };
};

const valuesUsing = async (db: mongo.Db, keyId: string) => {
  const counts: Record<string, number> = {};
  for (const { name, filter, secretsOf } of SECRET_COLLECTIONS) {
    for await (const doc of db.collection<any>(name).find(filter)) {
      for (const secret of secretsOf(doc)) {
        if (keyIdOf(secret.value) === keyId) {
          counts[name] = (counts[name] ?? 0) + 1;
        }
      }
    }
  }
  return counts;
};

const destroyKey = async (context: Context): Promise<Result> => {
  const found = context.args[0]
    ? await context.db
        .collection<any>(KEYS)
        .findOne({ _id: context.args[0] }, { projection: { purpose: 1 } })
    : null;
  if (found?.purpose === 'password-search') {
    const id = await destroy(
      context,
      'password-search',
      'destroy-key',
      async (keyId) => {
        const entries = await context.db
          .collection(PASSWORD_INDEX)
          .countDocuments({ keyId });
        if (entries > 0) {
          throw new CliError(
            `${entries} entries of the password index still use key ${keyId}: run tower-keys rebuild-password-index`,
          );
        }
      },
    );
    return {
      lines: [`Search key ${id} is destroyed.`],
      json: { destroyed: id },
    };
  }
  if (found?.purpose === 'jwt-signing') {
    throw new CliError(
      `Key ${context.args[0]} is a JWT key: tower-keys revoke-jwt-key ${context.args[0]}`,
    );
  }
  const id = await destroy(
    context,
    'data-encryption',
    'destroy-key',
    async (keyId) => {
      const counts = await valuesUsing(context.db, keyId);
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      if (total > 0) {
        throw new CliError(
          `${total} stored values still use key ${keyId} (${Object.entries(
            counts,
          )
            .map(([name, count]) => `${name}: ${count}`)
            .join(', ')}): rotate-data-key re-encrypts them`,
        );
      }
    },
  );
  return {
    lines: [`Data key ${id} is destroyed.`],
    json: { destroyed: id },
  };
};

//====================================================
// Data key rotation
//====================================================

const BATCH = 100;
// Values that cannot be decrypted, kept in the checkpoint to report them
const KEPT_FAILURES = 1000;

interface RotationCheckpoint {
  newKeyId?: string;
  // _id of the last document done, per collection
  done?: Record<string, unknown>;
  reencrypted?: number;
  skipped?: number;
  failures?: Failure[];
  failureCount?: number;
}

const saveCheckpoint = (
  db: mongo.Db,
  id: string,
  checkpoint: RotationCheckpoint,
  session?: mongo.ClientSession,
) =>
  db
    .collection<any>(STATE)
    .updateOne(
      { _id: STATE_ID, 'maintenance.operationId': id },
      { $set: { 'maintenance.checkpoint': checkpoint } },
      session ? { session } : {},
    );

// Encryptions of the batch, added to the keyring (section 4.2)
const flushUsage = async (db: mongo.Db) => {
  const usage = takeUsage();
  if (usage.length > 0) {
    await db.collection<any>(KEYS).bulkWrite(
      usage.map(([id, count]) => ({
        updateOne: {
          filter: { _id: id },
          update: { $inc: { 'usage.encryptions': count } },
        },
      })),
    );
  }
};

const rotateDataKey = async (context: Context): Promise<Result> => {
  const { db, client, io, options } = context;
  const { material, keys } = await openWithMasterKey(db, io);
  try {
    const operation = await beginMaintenance(context, 'rotate-data-key');
    const checkpoint: RotationCheckpoint = {
      done: {},
      reencrypted: 0,
      skipped: 0,
      failures: [],
      failureCount: 0,
      ...operation.checkpoint,
    };
    const current = keys.find(
      (el) => el.purpose === 'data-encryption' && el.status === 'active',
    ) as LoadedKey;

    // The new key: created once, found again when continuing
    let newKey = keys.find(
      (el) =>
        el.purpose === 'data-encryption' &&
        el.status === 'pending' &&
        (!checkpoint.newKeyId || el.id === checkpoint.newKeyId),
    );
    if (!newKey) {
      const doc = keyDoc('data-encryption');
      const bytes = randomBytes(32);
      const wrapped = wrapKey(material, doc, bytes);
      checkpoint.newKeyId = doc._id;
      await inTransaction(client, async (session) => {
        await db.collection<any>(KEYS).insertOne(
          {
            ...doc,
            status: 'pending',
            wrapped,
            createdAt: new Date(),
            rotatedFrom: current.id,
            usage: { encryptions: 0 },
          },
          { session },
        );
        await saveCheckpoint(db, operation.id, checkpoint, session);
      });
      newKey = {
        id: doc._id,
        purpose: 'data-encryption',
        status: 'pending',
        key: secretKey(bytes),
        encryptions: 0,
      };
      bytes.fill(0);
    }
    checkpoint.newKeyId = newKey.id;
    const newKeyId = newKey.id;

    // Encrypts with the new key, decrypts with any
    installKeys([
      ...keys
        .filter((el) => el.id !== newKeyId)
        .map((el) =>
          el.purpose === 'data-encryption' && el.status === 'active'
            ? { ...el, status: 'retired' as const }
            : el,
        ),
      { ...newKey, status: 'active' },
    ]);

    try {
      for (const { name, filter, secretsOf } of SECRET_COLLECTIONS) {
        for (;;) {
          const last = checkpoint.done?.[name];
          const docs = await db
            .collection<any>(name)
            .find(
              last === undefined
                ? filter
                : { $and: [filter, { _id: { $gt: last } }] },
            )
            .sort({ _id: 1 })
            .limit(BATCH)
            .toArray();
          if (docs.length === 0) {
            break;
          }
          for (const doc of docs) {
            const changes: Record<string, string> = {};
            for (const secret of secretsOf(doc)) {
              if (keyIdOf(secret.value) === newKeyId) {
                checkpoint.skipped!++;
                continue;
              }
              let plaintext: string;
              try {
                plaintext = decryptSecret(secret.aad, secret.value);
              } catch (e) {
                checkpoint.failureCount!++;
                if (checkpoint.failures!.length < KEPT_FAILURES) {
                  checkpoint.failures!.push({
                    collection: name,
                    id: `${doc._id}`,
                    what: secret.label,
                    reason: e instanceof DecryptionError ? e.reason : 'error',
                  });
                }
                continue;
              }
              changes[secret.path] = encryptSecret(secret.aad, plaintext);
              checkpoint.reencrypted!++;
            }
            if (Object.keys(changes).length > 0) {
              await db
                .collection<any>(name)
                .updateOne({ _id: doc._id }, { $set: changes });
            }
          }
          checkpoint.done![name] = docs[docs.length - 1]._id;
          await flushUsage(db);
          await saveCheckpoint(db, operation.id, checkpoint);
        }
      }

      // Every value read again: under the new key, or known to be unreadable
      const failed = new Set(
        (checkpoint.failures ?? []).map(
          (el) => `${el.collection} ${el.id} ${el.what}`,
        ),
      );
      let remaining = 0;
      for (const { name, filter, secretsOf } of SECRET_COLLECTIONS) {
        for await (const doc of db.collection<any>(name).find(filter)) {
          for (const secret of secretsOf(doc)) {
            if (keyIdOf(secret.value) === newKeyId) {
              try {
                decryptSecret(secret.aad, secret.value);
              } catch {
                remaining++;
              }
            } else if (!failed.has(`${name} ${doc._id} ${secret.label}`)) {
              remaining++;
            }
          }
        }
      }
      if (
        remaining > 0 &&
        remaining > (checkpoint.failureCount ?? 0) - failed.size
      ) {
        throw new CliError(
          `${remaining} values are not under the new key after the rotation: run rotate-data-key again`,
        );
      }
    } finally {
      clearKeys();
    }

    const failures = checkpoint.failures ?? [];
    const failureCount = checkpoint.failureCount ?? 0;
    const report = (title: string) => [
      title,
      `  ${checkpoint.reencrypted} values re-encrypted, ${checkpoint.skipped} already under the new key, ${failureCount} cannot be decrypted.`,
      ...failures
        .slice(0, LISTED)
        .map((el) => `  ${el.collection} ${el.id}: ${el.what} (${el.reason})`),
      ...(failureCount > LISTED
        ? [`  … and ${failureCount - LISTED} more (see --json)`]
        : []),
    ];
    const json = {
      newKey: newKeyId,
      previousKey: current.id,
      reencrypted: checkpoint.reencrypted,
      skipped: checkpoint.skipped,
      unreadable: failureCount,
      failures,
    };

    if (failureCount > 0 && !options['accept-unreadable']) {
      return {
        lines: [
          ...report(
            `Not activated: ${failureCount} values cannot be decrypted.`,
          ),
          'Either:',
          '  tower-keys abort, start Tower, replace or remove those values, then rotate again; or',
          '  tower-keys rotate-data-key --accept-unreadable, which activates the new key and keeps',
          `  ${current.id} retired for them (it cannot be destroyed while they exist).`,
        ],
        json: { ...json, activated: false },
        exitCode: 1,
      };
    }

    const now = new Date();
    await inTransaction(client, async (session) => {
      await db
        .collection<any>(KEYS)
        .updateOne(
          { _id: current.id, status: 'active' },
          { $set: { status: 'retired', retiredAt: now } },
          { session },
        );
      const activated = await db
        .collection<any>(KEYS)
        .updateOne(
          { _id: newKeyId, status: 'pending' },
          { $set: { status: 'active', activatedAt: now } },
          { session },
        );
      if (activated.modifiedCount !== 1) {
        throw new CliError('The new key could not be activated');
      }
      await endMaintenance(db, operation.id, session);
    });

    return {
      lines: [
        ...report(`Data key ${newKeyId} is active; ${current.id} is retired.`),
        failureCount > 0
          ? `${current.id} stays retired for the values that cannot be decrypted.`
          : `Once backups made before now are no longer needed: tower-keys destroy-key ${current.id}`,
        'Start Tower again.',
      ],
      json: { ...json, activated: true },
    };
  } finally {
    material.kek.fill(0);
  }
};

//====================================================
// Password index
//====================================================

const INDEX_OPERATIONS = ['rebuild-password-index', 'rotate-search-key'];

interface IndexCheckpoint {
  newKeyId?: string;
  // The index was emptied: done once, before the first batch
  cleared?: boolean;
  done?: Partial<Record<IndexSource, mongo.ObjectId>>;
  indexed?: number;
  unreadable?: number;
}

/**
 * Entries of the password index, by search key.
 */
const passwordIndexOf = async (db: mongo.Db, activeId: string | undefined) => {
  const byKey: Record<string, number> = {};
  for await (const el of db
    .collection(PASSWORD_INDEX)
    .aggregate<{ _id: string; count: number }>([
      { $group: { _id: '$keyId', count: { $sum: 1 } } },
    ])) {
    byKey[el._id] = el.count;
  }
  const entries = Object.values(byKey).reduce((a, b) => a + b, 0);
  return {
    activeKey: activeId,
    entries,
    entriesByKey: byKey,
    otherKey: entries - (byKey[activeId] ?? 0),
  };
};

const indexLine = (index: Awaited<ReturnType<typeof passwordIndexOf>>) =>
  `Password index: ${index.entries} entries${
    index.otherKey > 0
      ? `, ${index.otherKey} with another search key (password search unavailable: run tower-keys rebuild-password-index)`
      : index.entries > 0
        ? ', all with the active search key'
        : ''
  }`;

/**
 * Builds the index again with a search key, in batches: run again, it
 * continues from the last batch.
 */
const rebuildIndex = async (
  context: Context,
  operation: { id: string },
  checkpoint: IndexCheckpoint,
  keys: LoadedKey[],
  searchKey: { id: string; key: any },
) => {
  const { db } = context;
  // Decrypts with any data key
  installKeys(keys);
  try {
    if (!checkpoint.cleared) {
      await db.collection(PASSWORD_INDEX).deleteMany({});
      checkpoint.cleared = true;
      checkpoint.done = {};
      checkpoint.indexed = 0;
      checkpoint.unreadable = 0;
      await saveCheckpoint(db, operation.id, checkpoint as any);
    }
    // A continued run adds its counts to those of the earlier runs
    const before = {
      indexed: checkpoint.indexed ?? 0,
      unreadable: checkpoint.unreadable ?? 0,
    };
    await buildPasswordIndex(db, searchKey, {
      after: checkpoint.done,
      progress: async (source, lastId, counts) => {
        checkpoint.done = { ...checkpoint.done, [source]: lastId };
        checkpoint.indexed = before.indexed + counts.indexed;
        checkpoint.unreadable = before.unreadable + counts.unreadable;
        await saveCheckpoint(db, operation.id, checkpoint as any);
      },
    });
  } finally {
    clearKeys();
  }
};

const indexReport = (checkpoint: IndexCheckpoint) => [
  `  ${checkpoint.indexed} passwords of latest versions indexed${
    checkpoint.unreadable > 0
      ? `; ${checkpoint.unreadable} cannot be decrypted and are not found by a search (tower-keys verify --all lists them)`
      : ''
  }.`,
];

const rebuildPasswordIndex = async (context: Context): Promise<Result> => {
  const { db, io } = context;
  const { material, keys } = await openWithMasterKey(db, io);
  material.kek.fill(0);
  const operation = await beginMaintenance(context, 'rebuild-password-index');
  const checkpoint: IndexCheckpoint = { ...operation.checkpoint };
  const searchKey = keys.find(
    (el) => el.purpose === 'password-search' && el.status === 'active',
  ) as LoadedKey;

  await rebuildIndex(context, operation, checkpoint, keys, searchKey);
  await endMaintenance(db, operation.id);
  return {
    lines: [
      `Password index built with search key ${searchKey.id}.`,
      ...indexReport(checkpoint),
      'Start Tower again.',
    ],
    json: {
      searchKey: searchKey.id,
      indexed: checkpoint.indexed,
      unreadable: checkpoint.unreadable,
    },
  };
};

const rotateSearchKey = async (context: Context): Promise<Result> => {
  const { db, client, io } = context;
  const { material, keys } = await openWithMasterKey(db, io);
  try {
    const operation = await beginMaintenance(context, 'rotate-search-key');
    const checkpoint: IndexCheckpoint = { ...operation.checkpoint };
    const current = keys.find(
      (el) => el.purpose === 'password-search' && el.status === 'active',
    ) as LoadedKey;

    // The new key: created once, found again when continuing
    let newKey = keys.find(
      (el) =>
        el.purpose === 'password-search' &&
        el.status === 'pending' &&
        el.id === checkpoint.newKeyId,
    );
    if (!newKey) {
      const doc = keyDoc('password-search');
      const bytes = randomBytes(32);
      const wrapped = wrapKey(material, doc, bytes);
      checkpoint.newKeyId = doc._id;
      await inTransaction(client, async (session) => {
        await db.collection<any>(KEYS).insertOne(
          {
            ...doc,
            status: 'pending',
            wrapped,
            createdAt: new Date(),
            rotatedFrom: current.id,
          },
          { session },
        );
        await saveCheckpoint(db, operation.id, checkpoint as any, session);
      });
      newKey = {
        id: doc._id,
        purpose: 'password-search',
        status: 'pending',
        key: secretKey(bytes),
        encryptions: 0,
      };
      bytes.fill(0);
    }

    await rebuildIndex(context, operation, checkpoint, keys, newKey);

    const now = new Date();
    await inTransaction(client, async (session) => {
      await db
        .collection<any>(KEYS)
        .updateOne(
          { _id: current.id, status: 'active' },
          { $set: { status: 'retired', retiredAt: now } },
          { session },
        );
      const activated = await db
        .collection<any>(KEYS)
        .updateOne(
          { _id: newKey.id, status: 'pending' },
          { $set: { status: 'active', activatedAt: now } },
          { session },
        );
      if (activated.modifiedCount !== 1) {
        throw new CliError('The new key could not be activated');
      }
      await endMaintenance(db, operation.id, session);
    });

    return {
      lines: [
        `Search key ${newKey.id} is active; ${current.id} is retired.`,
        ...indexReport(checkpoint),
        `No entry uses ${current.id} any more: tower-keys destroy-key ${current.id}`,
        'Start Tower again.',
      ],
      json: {
        active: newKey.id,
        retired: current.id,
        indexed: checkpoint.indexed,
        unreadable: checkpoint.unreadable,
      },
    };
  } finally {
    material.kek.fill(0);
  }
};

const abort = async ({ db, client }: Context): Promise<Result> => {
  const state = await stateOf(db);
  if (!state.maintenance) {
    return { lines: ['No operation is incomplete.'], json: { aborted: null } };
  }
  const { operation, operationId: id } = state.maintenance;
  let retired = 0;
  await inTransaction(client, async (session) => {
    // A key being introduced stays readable, retired: values already
    // encrypted with it keep working
    retired = (
      await db
        .collection<any>(KEYS)
        .updateMany(
          { status: 'pending' },
          { $set: { status: 'retired', retiredAt: new Date() } },
          { session },
        )
    ).modifiedCount;
    // A partial index would miss passwords without saying so: emptied, it
    // is built again when Tower starts
    if (INDEX_OPERATIONS.includes(operation)) {
      await db.collection(PASSWORD_INDEX).deleteMany({}, { session });
    }
    await endMaintenance(db, id, session);
  });
  return {
    lines: [
      `${operation} aborted.${retired > 0 ? ` ${retired} new key(s) kept as retired.` : ''}`,
      ...(INDEX_OPERATIONS.includes(operation)
        ? [
            'The password index is emptied: Tower builds it again when it starts.',
          ]
        : []),
    ],
    json: { aborted: operation, retiredKeys: retired },
  };
};

// Recovery uses the same key verification, heartbeat and maintenance fence
// as key administration. There is deliberately no assume-stopped override.
const recovery =
  (command: string) =>
  async (ctx: Context): Promise<Result> => {
    const { db, args, io, client, options } = ctx;
    const disable = command === 'auth-disable-provider';
    if (
      Object.keys(options).some((k) => k !== 'json') ||
      args.length !== (disable ? 1 : 0)
    )
      throw new CliError('Invalid recovery arguments');
    const { material, state } = await openWithMasterKey(db, io);
    material.kek.fill(0);
    const providers = db.collection<any>('authenticationProvider');
    const admin = { isAdmin: true, type: 'local' };
    if (command === 'auth-status') {
      const local = await db.collection('member').findOne(admin, {
        projection: { blocked: 1, temporaryBlocked: 1, newUser: 1 },
      });
      const registrations = await providers
        .find({}, { projection: { type: 1, revision: 1, enabled: 1 } })
        .toArray();
      const review = await db
        .collection('externalIdentity')
        .countDocuments({ review: true });
      // Also usable before the cutover, when no identity rows exist yet.
      const permanent = await db
        .collection('AccessToken')
        .distinct('userId', { ttl: -1 });
      const mixed = await db
        .collection('member')
        .find(
          {
            type: 'openId',
            $or: [{ technicalUser: true }, { _id: { $in: permanent } }],
          },
          { projection: { _id: 1 } },
        )
        .toArray();
      const json = {
        local,
        providers: registrations,
        review,
        integrationMemberIds: mixed.map((m) => m._id),
      };
      return { json, lines: [JSON.stringify(json)] };
    }
    if (state.maintenance)
      throw new CliError('Complete or abort existing maintenance first');
    let password: string;
    if (!disable) {
      if (!io.readSecret)
        throw new CliError('An interactive terminal is required');
      const value = await io.readSecret('New administrator password: ');
      if (
        !value ||
        !passwordBytes(value) ||
        value !== (await io.readSecret('Repeat password: '))
      )
        throw new CliError('Invalid or mismatched passwords');
      password = await hashPassword(value);
    }
    const { id } = await beginMaintenance(ctx, command + '-' + operationId());
    try {
      await inTransaction(client, async (session) => {
        const fence = await db
          .collection<any>(STATE)
          .findOne(
            { _id: STATE_ID, 'maintenance.operationId': id },
            { session },
          );
        if (!fence || fence.revision !== Number(state.revision ?? 0) + 1)
          throw new CliError('Keyring changed. Retry recovery');
        const tokens = db.collection('AccessToken');
        if (disable) {
          const result = await providers.updateOne(
            { _id: args[0], schemaVersion: 1 },
            {
              $set: { enabled: false },
              $inc: { revision: 1, securityRevision: 1 },
            },
            { session },
          );
          if (!result.matchedCount) throw new CliError('Unknown provider');
          await tokens.deleteMany(
            { providerId: args[0], ttl: { $gt: 0 } },
            { session },
          );
        } else {
          const account = await db.collection('member').findOneAndUpdate(
            admin,
            {
              $set: {
                password,
                blocked: false,
                temporaryBlocked: false,
                invalidLoginAttempts: 0,
                newUser: false,
              },
              $unset: { lastInvalidLoginAttemptDate: '' },
            },
            { session },
          );
          if (!account) throw new CliError('Missing local administrator');
          await tokens.deleteMany({ userId: account._id }, { session });
        }
        // Only fixed metadata and an existing provider ID enter this event.
        await db.collection('audit').insertOne(
          {
            entity: 'authenticationProviders',
            method: 'CLI',
            username: 'offline-recovery',
            url: '/authenticationProviders/' + command,
            query: '{}',
            body: JSON.stringify(disable ? { providerId: args[0] } : {}),
            status: 'SUCCESS',
            statusCode: 200,
            date: new Date(),
            redaction: {
              version: SANITIZER_VERSION,
              url: false,
              body: false,
              query: false,
              errorDescription: false,
            },
          },
          { session },
        );
        if (!(await endMaintenance(db, id, session)).matchedCount)
          throw new CliError('Maintenance ownership lost');
      });
    } catch (error) {
      await endMaintenance(db, id);
      throw error;
    }
    return { json: { completed: command }, lines: [command + ' completed'] };
  };

const COMMANDS: Record<string, (context: Context) => Promise<Result>> = {
  'auth-status': recovery('auth-status'),
  'auth-reset-admin': recovery('auth-reset-admin'),
  'auth-disable-provider': recovery('auth-disable-provider'),
  status,
  verify,
  'rotate-master-key': rotateMasterKey,
  'rotate-jwt-key': rotateJwtKey,
  'rotate-data-key': rotateDataKey,
  'revoke-jwt-key': revokeJwtKey,
  'destroy-key': destroyKey,
  'rebuild-password-index': rebuildPasswordIndex,
  'rotate-search-key': rotateSearchKey,
  abort,
};

/**
 * Runs a command; the exit code is returned.
 */
export const runKeys = async (argv: string[], io: KeysIo): Promise<number> => {
  let parsed: { values: Options; positionals: string[] };
  try {
    parsed = parseArgs({
      args: argv,
      options: OPTIONS,
      allowPositionals: true,
    }) as any;
  } catch (e) {
    io.err(`${e.message}\n\n${USAGE}`);
    return 2;
  }

  const [name, ...args] = parsed.positionals;
  if (parsed.values.help || !name) {
    io.out(USAGE);
    return name || parsed.values.help ? 0 : 2;
  }
  const command = COMMANDS[name];
  if (!command) {
    io.err(`Unknown command ${name}\n\n${USAGE}`);
    return 2;
  }

  const url = io.env.DATABASE_URL;
  if (!url) {
    io.err('DATABASE_URL is not set');
    return 1;
  }

  const client = new mongo.MongoClient(url, {
    serverSelectionTimeoutMS: 30000,
  });
  try {
    await client.connect();
    const result = await command({
      client,
      db: client.db(),
      io,
      options: parsed.values,
      args,
    });
    if (parsed.values.json) {
      io.out(JSON.stringify(result.json, null, 2));
    } else {
      result.lines.forEach((line) => io.out(line));
    }
    return result.exitCode ?? 0;
  } catch (e) {
    if (e instanceof CliError) {
      io.err(e.message);
      return e.exitCode;
    }
    // Errors of the driver or of Node could contain anything
    io.err(
      `tower-keys failed (${e?.name ?? 'error'}${e?.code ? ` ${e.code}` : ''})`,
    );
    return 1;
  } finally {
    delete io.env[MASTER_KEY_VARIABLE];
    await client.close();
  }
};
