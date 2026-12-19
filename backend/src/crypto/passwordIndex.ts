import { createHmac, KeyObject } from 'crypto';
import { mongo } from 'mongoose';
import { secretBytes } from './envelope';
import { decryptSecret, passwordSearchKey } from './keys';
import {
  recordPasswordDecryption,
  variableAad,
  VariableKind,
} from './secrets';

/**
 * Fingerprints of the passwords of the latest versions, for searching them
 * by value without decrypting them (docs/cryptography-4.0.md, section 7.3).
 * History is never indexed.
 */

export const PASSWORD_INDEX = 'passwordIndex';

export type IndexSource = 'maxConfiguration' | 'maxConstantVariable';

export const INDEX_SOURCES: Array<{ source: IndexSource; kind: VariableKind }> =
  [
    { source: 'maxConfiguration', kind: 'configuration' },
    { source: 'maxConstantVariable', kind: 'constant' },
  ];

const kindOf = (source: IndexSource): VariableKind =>
  INDEX_SOURCES.find((el) => el.source === source).kind;

export interface IndexEntry {
  source: IndexSource;
  record: mongo.ObjectId;
  name: string;
  keyId: string;
  fingerprint: string;
}

export interface SearchKey {
  id: string;
  key: KeyObject;
}

/**
 * The fingerprint of a password. Throws InvalidSecretError for text that
 * cannot be a password (unpaired surrogates).
 */
export const fingerprint = (key: SearchKey, value: unknown): string => {
  const bytes = secretBytes(value);
  try {
    return createHmac('sha256', key.key).update(bytes).digest('base64url');
  } finally {
    bytes.fill(0);
  }
};

/**
 * Entries of a latest version as stored, its passwords encrypted. A password
 * that cannot be decrypted has no entry. The search key is needed only when
 * there are passwords.
 */
export const indexEntriesOf = (
  source: IndexSource,
  doc: any,
  searchKey?: SearchKey,
): { entries: IndexEntry[]; unreadable: number } => {
  let key = searchKey;
  const entries: IndexEntry[] = [];
  let unreadable = 0;
  for (const variable of doc?.variables ?? []) {
    if (variable?.type !== 'password') {
      continue;
    }
    let value: string;
    try {
      recordPasswordDecryption();
      value = decryptSecret(
        variableAad(kindOf(source), doc.__metadata, variable.name),
        variable.value,
      );
    } catch {
      unreadable++;
      continue;
    }
    key ??= passwordSearchKey();
    entries.push({
      source,
      record: doc._id,
      name: variable.name,
      keyId: key.id,
      fingerprint: fingerprint(key, value),
    });
  }
  return { entries, unreadable };
};

/**
 * Replaces the entries of one latest version, in the transaction that saved it.
 */
export const updatePasswordIndex = async (
  db: mongo.Db,
  source: IndexSource,
  doc: any,
  session?: mongo.ClientSession,
) => {
  const index = db.collection<IndexEntry>(PASSWORD_INDEX);
  await index.deleteMany({ source, record: doc._id }, { session });
  const { entries } = indexEntriesOf(source, doc);
  if (entries.length > 0) {
    await index.insertMany(entries, { session });
  }
};

export const createIndexIndexes = async (db: mongo.Db) => {
  const index = db.collection(PASSWORD_INDEX);
  await index.createIndex({ fingerprint: 1 });
  await index.createIndex({ source: 1, record: 1 });
  await index.createIndex({ keyId: 1 });
};

const PASSWORDS = { 'variables.type': 'password' };
const BATCH = 1000;

/**
 * Recomputes every entry with the given search key. Documents are read in
 * batches by `_id`, from `after` on; `progress` is told after each batch.
 */
export const buildPasswordIndex = async (
  db: mongo.Db,
  key: SearchKey,
  options: {
    after?: Partial<Record<IndexSource, mongo.ObjectId>>;
    // Told after each batch, with the counts of this run so far
    progress?: (
      source: IndexSource,
      lastId: mongo.ObjectId,
      counts: { indexed: number; unreadable: number },
    ) => Promise<void>;
  } = {},
) => {
  const index = db.collection<IndexEntry>(PASSWORD_INDEX);
  let indexed = 0;
  let unreadable = 0;
  for (const { source } of INDEX_SOURCES) {
    let lastId = options.after?.[source];
    for (;;) {
      const docs = await db
        .collection(source)
        .find(lastId ? { ...PASSWORDS, _id: { $gt: lastId } } : PASSWORDS, {
          projection: { __metadata: 1, variables: 1 },
        })
        .sort({ _id: 1 })
        .limit(BATCH)
        .toArray();
      if (docs.length === 0) {
        break;
      }
      const entries: IndexEntry[] = [];
      for (const doc of docs) {
        const out = indexEntriesOf(source, doc, key);
        entries.push(...out.entries);
        unreadable += out.unreadable;
      }
      await index.deleteMany({
        source,
        record: { $in: docs.map((el) => el._id) },
      });
      if (entries.length > 0) {
        await index.insertMany(entries);
      }
      indexed += entries.length;
      lastId = docs[docs.length - 1]._id;
      await options.progress?.(source, lastId, { indexed, unreadable });
    }
  }
  return { indexed, unreadable };
};

/**
 * Whether password search can be trusted: every entry has the active key.
 */
export const passwordSearchAvailable = async (
  db: mongo.Db,
  key: SearchKey = passwordSearchKey(),
) =>
  !(await db
    .collection(PASSWORD_INDEX)
    .findOne({ keyId: { $ne: key.id } }, { projection: { _id: 1 } }));

// Set when the latest versions were rebuilt at startup: the entries name
// records that no longer exist
let stale = false;

export const markPasswordIndexStale = () => {
  stale = true;
};

/**
 * Whether the index has to be built at startup: the latest versions were
 * rebuilt, or it is empty while there are passwords.
 */
export const passwordIndexNeeded = async (db: mongo.Db) => {
  if (stale) {
    return true;
  }
  if (await db.collection(PASSWORD_INDEX).findOne({})) {
    return false;
  }
  for (const { source } of INDEX_SOURCES) {
    if (
      await db.collection(source).findOne(PASSWORDS, { projection: { _id: 1 } })
    ) {
      return true;
    }
  }
  return false;
};

export const passwordIndexBuilt = () => {
  stale = false;
};
