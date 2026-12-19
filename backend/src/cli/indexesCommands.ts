import { randomUUID } from 'crypto';
import { mongo } from 'mongoose';
import { parseArgs } from 'util';
import {
  desiredDynamicIndexes,
  INDEX_CATALOG,
  INDEX_LEASES,
  sameIndexDefinition,
} from '../modules/configurations/dynamic-indexes.service';

const LEASE_ID = 'dynamic-index-reconciliation';
const LEASE_MS = 30_000;

const COLLECTIONS = [
  'configuration',
  'maxConfiguration',
  'maxConstantVariable',
];
const OPTION_KEYS = [
  'unique',
  'sparse',
  'expireAfterSeconds',
  'partialFilterExpression',
  'collation',
  'hidden',
  'wildcardProjection',
];

const relevantOptions = (value: Record<string, any> = {}) => {
  const result: Record<string, unknown> = {};
  for (const key of OPTION_KEYS)
    if (value[key] !== undefined) result[key] = value[key];
  return result;
};

const staticDefinitions: Record<
  string,
  Array<{ key: Record<string, 1 | -1>; options?: Record<string, unknown> }>
> = {
  configuration: [
    { key: { effectiveDate: -1 } },
    { key: { version: -1 } },
    { key: { __metadata: 1, version: 1 }, options: { unique: true } },
  ],
  maxConfiguration: [
    { key: { effectiveDate: -1 } },
    { key: { version: -1 } },
    { key: { __metadata: 1 } },
    { key: { 'variables.name': 1 } },
  ],
  maxConstantVariable: [
    { key: { effectiveDate: -1 } },
    { key: { version: -1 } },
    { key: { __metadata: 1, version: 1 }, options: { unique: true } },
    { key: { 'variables.name': 1 } },
  ],
};

const isStaticDefinition = (collection: string, index: any) =>
  (staticDefinitions[collection] ?? []).some(
    (definition) =>
      JSON.stringify(Object.entries(definition.key)) ===
        JSON.stringify(Object.entries(index.key ?? {})) &&
      JSON.stringify(relevantOptions(definition.options)) ===
        JSON.stringify(relevantOptions(index)),
  );

const legacyIndexPattern = (index: any) => {
  if (!index?.name || index.name === '_id_') return false;
  const generated = Object.entries(index.key ?? {})
    .map(([key, direction]) => `${key}_${direction}`)
    .join('_');
  if (index.name !== generated) return false;
  const keys = Object.entries(index.key ?? {});
  if (!keys.length) return false;
  const metadataOnly =
    keys.length === 1 && `${keys[0][0]}`.startsWith('__metadata.');
  const last = keys[keys.length - 1];
  const hierarchy =
    keys.every(([, direction]) => direction === 1) ||
    (last[0] === 'version' &&
      last[1] === -1 &&
      keys.slice(0, -1).every(([, direction]) => direction === 1));
  return metadataOnly || hierarchy;
};

export const runIndexes = async (
  argv: string[],
  env: NodeJS.ProcessEnv,
  out: (text: string) => void,
) => {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      json: { type: 'boolean' },
      'dry-run': { type: 'boolean' },
      collection: { type: 'string' },
      name: { type: 'string' },
      'key-json': { type: 'string' },
      'options-json': { type: 'string' },
      approve: { type: 'boolean' },
    },
  });
  const command = positionals[0] ?? 'inventory';
  if (!['inventory', 'adopt'].includes(command)) {
    throw new Error(
      'Usage: tower-indexes [inventory [--json] | adopt --collection C --name N --key-json JSON --options-json JSON [--approve]]',
    );
  }
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const client = new mongo.MongoClient(env.DATABASE_URL);
  try {
    await client.connect();
    const db = client.db();
    const catalog: any = db.collection(INDEX_CATALOG);
    const bases = await db
      .collection('baseConfiguration')
      .find({}, { projection: { name: 1 } })
      .toArray();
    const desired = desiredDynamicIndexes(bases.map((base: any) => base.name));

    if (command === 'inventory') {
      const entries: any[] = [];
      for (const collectionName of COLLECTIONS) {
        const collection: any = db.collection(collectionName);
        const indexes = await collection.indexes();
        for (const index of indexes) {
          const record = await catalog.findOne({
            _id: `${collectionName}:${index.name}`,
          });
          const required = desired.some(
            (candidate) =>
              candidate.collection === collectionName &&
              JSON.stringify(Object.entries(candidate.key)) ===
                JSON.stringify(Object.entries(index.key ?? {})) &&
              JSON.stringify(relevantOptions(candidate.options)) ===
                JSON.stringify(relevantOptions(index)),
          );
          let classification = 'administrator-or-unknown';
          if (record?.ownership === 'catalog-dynamic')
            classification = `catalog-managed-${record.state}`;
          else if (record?.ownership === 'explicit-legacy-adoption')
            classification = `adopted-legacy-${record.state}`;
          else if (record?.ownership === 'unadopted')
            classification = 'unadopted-interrupted-creation';
          else if (isStaticDefinition(collectionName, index))
            classification = 'tower-managed-static-by-schema';
          else if (legacyIndexPattern(index))
            classification = 'unadopted-legacy';
          else if (record?.ownership === 'tower-static')
            classification = 'tower-managed-static';
          entries.push({
            collection: collectionName,
            name: index.name,
            key: index.key,
            options: relevantOptions(index),
            classification,
            requiredByCurrentHierarchy: required,
            satisfiesDesiredDefinition: desired.some(
              (candidate) =>
                candidate.collection === collectionName &&
                JSON.stringify(Object.entries(candidate.key)) ===
                  JSON.stringify(Object.entries(index.key)) &&
                JSON.stringify(relevantOptions(candidate.options)) ===
                  JSON.stringify(relevantOptions(index)),
            ),
            catalogState: record?.state ?? null,
          });
        }
      }
      const plan = values['dry-run']
        ? await buildPlan(db, catalog, desired)
        : undefined;
      const result = {
        mode: values['dry-run'] ? 'read-only-dry-run' : 'read-only-inventory',
        indexes: entries,
        plan,
      };
      out(
        values.json || values['dry-run']
          ? JSON.stringify(result, null, 2)
          : entries
              .map(
                (entry) =>
                  `${entry.collection}.${entry.name} ${entry.classification}${entry.requiredByCurrentHierarchy ? ' (required)' : ''}`,
              )
              .join('\n'),
      );
      return;
    }

    const collectionName = values.collection;
    const name = values.name;
    if (
      !collectionName ||
      !COLLECTIONS.includes(collectionName) ||
      !name ||
      !values['key-json'] ||
      !values['options-json']
    ) {
      throw new Error(
        'Adoption requires --collection, --name, --key-json and --options-json',
      );
    }
    const key = JSON.parse(values['key-json']);
    const options = JSON.parse(values['options-json']);
    if (
      !key ||
      typeof key !== 'object' ||
      Array.isArray(key) ||
      !options ||
      typeof options !== 'object' ||
      Array.isArray(options)
    ) {
      throw new Error('Index key and options must be JSON objects');
    }
    const desiredDefinition = {
      collection: collectionName,
      name,
      key,
      options: relevantOptions(options),
    };
    const actual = (
      await (db.collection(collectionName) as any).indexes()
    ).find((entry: any) => entry.name === name);
    if (!actual || !sameIndexDefinition(actual, desiredDefinition)) {
      throw new Error(
        'The live index does not exactly match the supplied ordered key and relevant options',
      );
    }
    if (actual.unique === true || actual.expireAfterSeconds !== undefined) {
      throw new Error(
        'Unique and TTL indexes are integrity-protecting and cannot be adopted for dynamic pruning',
      );
    }
    if (!legacyIndexPattern(actual))
      throw new Error(
        'Only exact legacy Tower-generated index patterns may be adopted',
      );
    const id = `${collectionName}:${name}`;
    const existing = await catalog.findOne({ _id: id });
    if (
      existing &&
      (existing.ownership !== 'explicit-legacy-adoption' ||
        !sameIndexDefinition(existing, desiredDefinition))
    ) {
      throw new Error(
        'A conflicting ownership catalog record exists; no changes made',
      );
    }
    const required = desired.some(
      (item) =>
        item.collection === collectionName &&
        JSON.stringify(Object.entries(item.key)) ===
          JSON.stringify(Object.entries(key)) &&
        JSON.stringify(relevantOptions(item.options)) ===
          JSON.stringify(relevantOptions(options)),
    );
    const preview = {
      action: values.approve ? 'adopt' : 'preview-only',
      effect:
        'The index becomes eligible for later reconciliation; this command never deletes it.',
      collection: collectionName,
      name,
      key,
      options: relevantOptions(options),
      currentlyRequired: required,
      laterRemovalEligible: !required,
      requiresSeparateReview:
        'Run inventory again, then reconcile Tower in a later operation.',
    };
    if (!values.approve) {
      out(JSON.stringify(preview, null, 2));
      return;
    }
    // Adoption changes the same ownership catalog used by pruning, so it must
    // serialize with Tower reconciliation. Recheck the live definition while
    // holding the lease; preview alone never grants ownership.
    const leaseCollection: any = db.collection(INDEX_LEASES);
    const holder = randomUUID();
    await acquireLease(leaseCollection, holder);
    const renewer = setInterval(() => {
      const now = new Date();
      void leaseCollection.updateOne(
        { _id: LEASE_ID, holder, expiresAt: { $gt: now } },
        {
          $set: {
            expiresAt: new Date(now.getTime() + LEASE_MS),
            renewedAt: now,
          },
        },
      );
    }, 8_000);
    renewer.unref?.();
    try {
      const now = new Date();
      const lease = await leaseCollection.findOne({
        _id: LEASE_ID,
        holder,
        expiresAt: { $gt: now },
      });
      if (!lease) throw new Error('Index reconciliation lease was lost');
      const current = (
        await (db.collection(collectionName) as any).indexes()
      ).find((entry: any) => entry.name === name);
      if (!current || !sameIndexDefinition(current, desiredDefinition)) {
        throw new Error('Live index changed since preview; adoption refused');
      }
      await catalog.updateOne(
        { _id: id },
        {
          $setOnInsert: {
            _id: id,
            ...desiredDefinition,
            ownership: 'explicit-legacy-adoption',
            state: 'legacy-adopted',
            adoptedAt: new Date(),
          },
        },
        { upsert: true },
      );
    } finally {
      clearInterval(renewer);
      await leaseCollection.deleteOne({ _id: LEASE_ID, holder });
    }
    out(JSON.stringify(preview, null, 2));
  } finally {
    await client.close();
  }
};

const acquireLease = async (collection: any, holder: string) => {
  while (true) {
    const now = new Date();
    try {
      const result = await collection.findOneAndUpdate(
        { _id: LEASE_ID, $or: [{ expiresAt: { $lte: now } }, { holder }] },
        {
          $set: {
            holder,
            expiresAt: new Date(now.getTime() + LEASE_MS),
            renewedAt: now,
          },
        },
        { upsert: true, returnDocument: 'after' },
      );
      const lease = result?.value ?? result;
      if (lease?.holder === holder && lease.expiresAt > now) return;
    } catch (error: any) {
      if (error?.code !== 11000) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
};

const buildPlan = async (db: any, catalog: any, desired: any[]) => {
  const indexesByCollection = new Map<string, any[]>();
  for (const name of COLLECTIONS)
    indexesByCollection.set(name, await db.collection(name).indexes());
  const create: any[] = [];
  const conflicts: any[] = [];
  for (const definition of desired) {
    const indexes = indexesByCollection.get(definition.collection) ?? [];
    const equivalent = indexes.some(
      (index) =>
        JSON.stringify(Object.entries(index.key ?? {})) ===
          JSON.stringify(Object.entries(definition.key)) &&
        JSON.stringify(relevantOptions(index)) ===
          JSON.stringify(relevantOptions(definition.options)),
    );
    if (equivalent) continue;
    const named = indexes.find((index) => index.name === definition.name);
    if (named)
      conflicts.push({
        collection: definition.collection,
        name: definition.name,
        action: 'preserve-name-conflict',
      });
    else
      create.push({
        collection: definition.collection,
        name: definition.name,
        key: definition.key,
        action: 'create',
      });
  }
  const obsolete: any[] = [];
  const owned = await catalog
    .find({ state: { $in: ['owned', 'legacy-adopted', 'deleting'] } })
    .toArray();
  const desiredIds = new Set(
    desired.map(({ collection, name }) => `${collection}:${name}`),
  );
  for (const entry of owned) {
    if (desiredIds.has(entry._id)) continue;
    const index = (indexesByCollection.get(entry.collection) ?? []).find(
      (item) => item.name === entry.name,
    );
    obsolete.push({
      collection: entry.collection,
      name: entry.name,
      action:
        index &&
        sameIndexDefinition(index, entry) &&
        ((entry.state === 'owned' && entry.ownership === 'catalog-dynamic') ||
          (entry.state === 'legacy-adopted' &&
            entry.ownership === 'explicit-legacy-adoption'))
          ? 'eligible-for-prune'
          : 'preserve-and-report-conflict',
    });
  }
  const unadoptedLegacy = [];
  for (const [collection, indexes] of indexesByCollection) {
    for (const index of indexes) {
      if (!legacyIndexPattern(index)) continue;
      const record = await catalog.findOne({
        _id: `${collection}:${index.name}`,
      });
      if (record) continue;
      const required = desired.some(
        (item) =>
          item.collection === collection &&
          JSON.stringify(Object.entries(item.key)) ===
            JSON.stringify(Object.entries(index.key)) &&
          JSON.stringify(relevantOptions(item.options)) ===
            JSON.stringify(relevantOptions(index)),
      );
      if (!required)
        unadoptedLegacy.push({
          collection,
          name: index.name,
          action:
            'retain-unadopted; explicit adoption is required before pruning',
        });
    }
  }
  return { creates: create, conflicts, obsolete, unadoptedLegacy };
};
