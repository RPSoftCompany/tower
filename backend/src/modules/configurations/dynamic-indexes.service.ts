import { createHash, randomUUID } from 'crypto';
import { InjectConnection } from '@nestjs/mongoose';
import { Injectable, Logger } from '@nestjs/common';
import { Connection } from 'mongoose';

/** Index catalogue and lease are private Tower metadata, not domain data. */
export const INDEX_CATALOG = '_towerIndexCatalog';
export const INDEX_LEASES = '_towerIndexLeases';
const LEASE_ID = 'dynamic-index-reconciliation';
const LEASE_MS = 30_000;
const RENEW_MS = 8_000;
const LEASE_WAIT_LOG_MS = 15_000;

export type IndexDefinition = {
  collection: string;
  name: string;
  key: Record<string, 1 | -1>;
  options: Record<string, unknown>;
};

const normalizedOptions = (options: Record<string, any> = {}) => {
  const result: Record<string, unknown> = {};
  for (const key of [
    'unique',
    'sparse',
    'expireAfterSeconds',
    'partialFilterExpression',
    'collation',
    'hidden',
    'wildcardProjection',
  ]) {
    if (options[key] !== undefined) result[key] = options[key];
  }
  return result;
};

export const sameIndexDefinition = (
  actual: Record<string, any>,
  expected: IndexDefinition,
) =>
  actual.name === expected.name &&
  JSON.stringify(Object.entries(actual.key ?? {})) ===
    JSON.stringify(Object.entries(expected.key)) &&
  JSON.stringify(normalizedOptions(actual)) ===
    JSON.stringify(normalizedOptions(expected.options));

const sameQueryDefinition = (
  actual: Record<string, any>,
  expected: IndexDefinition,
) =>
  JSON.stringify(Object.entries(actual.key ?? {})) ===
    JSON.stringify(Object.entries(expected.key)) &&
  JSON.stringify(normalizedOptions(actual)) ===
    JSON.stringify(normalizedOptions(expected.options));

const indexName = (collection: string, key: Record<string, 1 | -1>) => {
  const digest = createHash('sha256')
    .update(JSON.stringify([collection, Object.entries(key)]))
    .digest('hex')
    .slice(0, 20);
  return `tower_d_${digest}`;
};

const add = (
  out: Map<string, IndexDefinition>,
  collection: string,
  key: Record<string, 1 | -1>,
) => {
  const name = indexName(collection, key);
  out.set(`${collection}:${name}`, { collection, name, key, options: {} });
};

export const desiredDynamicIndexes = (
  baseNames: string[],
): IndexDefinition[] => {
  const result = new Map<string, IndexDefinition>();
  for (const collection of [
    'configuration',
    'maxConfiguration',
    'maxConstantVariable',
  ]) {
    for (const name of baseNames)
      add(result, collection, { [`__metadata.${name}`]: 1 });
  }
  if (baseNames.length) {
    const hierarchy = baseNames.slice(0, 32);
    add(
      result,
      'configuration',
      Object.fromEntries(hierarchy.map((n) => [n, 1])) as Record<string, 1>,
    );
    add(
      result,
      'maxConfiguration',
      Object.fromEntries(hierarchy.map((n) => [n, 1])) as Record<string, 1>,
    );
    add(
      result,
      'maxConstantVariable',
      Object.fromEntries(hierarchy.map((n) => [n, 1])) as Record<string, 1>,
    );
    const history = Object.fromEntries(
      baseNames.slice(0, 31).map((n) => [n, 1]),
    ) as Record<string, 1 | -1>;
    history.version = -1;
    add(result, 'configuration', history);
  }
  return [...result.values()];
};

@Injectable()
export class DynamicIndexesService {
  private readonly logger = new Logger(DynamicIndexesService.name);
  private startupReady = false;
  private lastFailure?: string;

  constructor(@InjectConnection() private readonly connection: Connection) {}

  isReady() {
    return this.startupReady;
  }
  failure() {
    return this.lastFailure;
  }

  async reconcile(baseNames: string[], heldBy?: string): Promise<void> {
    const db = (this.connection as any).db;
    if (!db) throw new Error('MongoDB database is not connected');
    const catalog = db.collection(INDEX_CATALOG);
    const leaseCollection = db.collection(INDEX_LEASES);
    const holder = heldBy ?? randomUUID();
    if (!heldBy) await this.acquireLease(leaseCollection, holder);
    const renewer = heldBy
      ? undefined
      : this.startRenewal(leaseCollection, holder);
    try {
      await this.assertLease(leaseCollection, holder);
      const desired = desiredDynamicIndexes(baseNames);
      for (const definition of desired) {
        await this.assertLease(leaseCollection, holder);
        const collection = db.collection(definition.collection);
        const actual = await collection.indexes();
        const id = `${definition.collection}:${definition.name}`;
        const old = await catalog.findOne({ _id: id });
        const sameName = actual.find(
          (index: any) => index.name === definition.name,
        );
        if (sameName && !sameIndexDefinition(sameName, definition)) {
          throw new Error(
            `Index-name or catalog definition conflict at ${definition.collection}.${definition.name}; existing definition was preserved`,
          );
        }
        if (sameName) {
          if (
            old?.ownership === 'catalog-dynamic' &&
            ['creating', 'failed'].includes(old.state)
          ) {
            // A restart cannot prove whether DDL completed before the catalog
            // commit. Keep the exact existing index useful, but unowned.
            await catalog.updateOne(
              { _id: id, state: old.state },
              {
                $set: {
                  state: 'satisfied-unowned',
                  ownership: 'unadopted',
                  updatedAt: new Date(),
                },
              },
            );
          } else if (
            old?.state === 'owned' &&
            old.ownership !== 'catalog-dynamic'
          ) {
            throw new Error(`Catalog ownership conflict at ${id}`);
          } else if (
            old?.state === 'legacy-adopted' &&
            old.ownership !== 'explicit-legacy-adoption'
          ) {
            throw new Error(`Catalog ownership conflict at ${id}`);
          }
          continue;
        }
        const equivalent = actual.find((index: any) =>
          sameQueryDefinition(index, definition),
        );
        if (equivalent) {
          // An equivalent differently-named index is useful but is not owned.
          if (
            old?.ownership === 'catalog-dynamic' &&
            old.state === 'creating'
          ) {
            await catalog.updateOne(
              { _id: id, state: 'creating' },
              {
                $set: {
                  state: 'satisfied-unowned',
                  ownership: 'unadopted',
                  updatedAt: new Date(),
                },
              },
            );
          } else if (
            old?.state === 'owned' &&
            old.ownership === 'catalog-dynamic'
          ) {
            await catalog.deleteOne({ _id: id, state: 'owned' });
          }
          continue;
        }
        if (old?.state === 'creating') {
          // The intent existed before this retry and the exact named index is
          // absent. This process now performs and verifies the creation.
          await collection.createIndex(definition.key, {
            ...definition.options,
            name: definition.name,
          });
          const verified = (await collection.indexes()).find(
            (x: any) => x.name === definition.name,
          );
          if (!verified || !sameIndexDefinition(verified, definition))
            throw new Error(`Could not verify index ${id}`);
          await this.assertLease(leaseCollection, holder);
          await catalog.updateOne(
            { _id: id, state: 'creating', ownership: 'catalog-dynamic' },
            { $set: { state: 'owned', updatedAt: new Date() } },
          );
          continue;
        }
        if (old && ['owned', 'failed'].includes(old.state)) {
          if (old.ownership !== 'catalog-dynamic') {
            throw new Error(`Catalog ownership conflict at ${id}`);
          }
          if (
            JSON.stringify(Object.entries(old.key ?? {})) !==
            JSON.stringify(Object.entries(definition.key))
          ) {
            throw new Error(`Catalog definition conflict at ${id}`);
          }
          await catalog.updateOne(
            { _id: id, state: old.state },
            { $set: { state: 'creating', updatedAt: new Date() } },
          );
        } else if (!old) {
          await catalog.insertOne({
            _id: id,
            ...definition,
            state: 'creating',
            ownership: 'catalog-dynamic',
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        } else if (old.state !== 'creating') {
          // Explicitly unowned/conflicted catalog records never gain ownership
          // merely because Tower later needs an equivalent query index.
          await collection.createIndex(definition.key, {
            ...definition.options,
            name: definition.name,
          });
          const verified = (await collection.indexes()).find(
            (x: any) => x.name === definition.name,
          );
          if (!verified || !sameIndexDefinition(verified, definition))
            throw new Error(`Could not verify index ${id}`);
          continue;
        }
        // Never reinterpret a pre-existing catalog record with a changed definition.
        const intent = await catalog.findOne({ _id: id });
        if (
          !intent ||
          JSON.stringify(Object.entries(intent.key ?? {})) !==
            JSON.stringify(Object.entries(definition.key))
        ) {
          throw new Error(`Catalog definition conflict at ${id}`);
        }
        try {
          await collection.createIndex(definition.key, {
            ...definition.options,
            name: definition.name,
          });
          const verified = (await collection.indexes()).find(
            (x: any) => x.name === definition.name,
          );
          if (!verified || !sameIndexDefinition(verified, definition))
            throw new Error(`Could not verify index ${id}`);
          await this.assertLease(leaseCollection, holder);
          await catalog.updateOne(
            { _id: id, state: 'creating' },
            { $set: { state: 'owned', updatedAt: new Date() } },
          );
        } catch (error) {
          await catalog.updateOne(
            { _id: id, state: 'creating' },
            {
              $set: {
                state: 'failed',
                failure: `${(error as Error).message}`,
                updatedAt: new Date(),
              },
            },
          );
          throw error;
        }
      }

      const desiredIds = new Set(
        desired.map(({ collection, name }) => `${collection}:${name}`),
      );
      const owned = await catalog
        .find({ state: { $in: ['owned', 'legacy-adopted', 'deleting'] } })
        .toArray();
      for (const entry of owned) {
        const ownershipValid =
          (entry.state === 'owned' && entry.ownership === 'catalog-dynamic') ||
          (entry.state === 'legacy-adopted' &&
            entry.ownership === 'explicit-legacy-adoption') ||
          (entry.state === 'deleting' &&
            ['catalog-dynamic', 'explicit-legacy-adoption'].includes(
              entry.ownership,
            ));
        if (!ownershipValid) {
          this.logger.error(
            `Invalid index ownership metadata at ${entry.collection}.${entry.name}; index preserved`,
          );
          continue;
        }
        if (desiredIds.has(entry._id)) continue;
        await this.assertLease(leaseCollection, holder);
        const collection = db.collection(entry.collection);
        const actual = (await collection.indexes()).find(
          (x: any) => x.name === entry.name,
        );
        if (!actual) {
          await catalog.deleteOne({ _id: entry._id, state: entry.state });
          continue;
        }
        const expected = entry as IndexDefinition;
        if (!sameIndexDefinition(actual, expected)) {
          const message = `Ownership conflict at ${entry.collection}.${entry.name}; index preserved`;
          this.logger.error(message);
          await catalog.updateOne(
            { _id: entry._id },
            {
              $set: {
                state: 'conflict',
                failure: message,
                updatedAt: new Date(),
              },
            },
          );
          continue;
        }
        await catalog.updateOne(
          { _id: entry._id, state: entry.state },
          { $set: { state: 'deleting', updatedAt: new Date() } },
        );
        await this.assertLease(leaseCollection, holder);
        await collection.dropIndex(entry.name);
        await catalog.deleteOne({ _id: entry._id, state: 'deleting' });
      }
      this.lastFailure = undefined;
      this.startupReady = true;
    } catch (error) {
      this.lastFailure = (error as Error).message;
      this.startupReady = false;
      throw error;
    } finally {
      if (!heldBy) {
        clearInterval(renewer);
        await leaseCollection
          .deleteOne({ _id: LEASE_ID, holder })
          .catch(() => undefined);
      }
    }
  }

  /** Serialize a base-model write with reconciliation across all Tower instances. */
  async withExclusive<T>(
    operation: (reconcile: (names: string[]) => Promise<void>) => Promise<T>,
  ): Promise<T> {
    const db = (this.connection as any).db;
    const leases = db.collection(INDEX_LEASES);
    const holder = randomUUID();
    await this.acquireLease(leases, holder);
    const renewer = this.startRenewal(leases, holder);
    try {
      await this.assertLease(leases, holder);
      return await operation((names) => this.reconcile(names, holder));
    } finally {
      clearInterval(renewer);
      await leases.deleteOne({ _id: LEASE_ID, holder }).catch(() => undefined);
    }
  }

  private startRenewal(leases: any, holder: string) {
    let renewing = false;
    const timer = setInterval(() => {
      if (renewing) return;
      renewing = true;
      void this.renewLease(leases, holder)
        .catch((error) => {
          this.lastFailure = `Index lease renewal failed: ${error.message}`;
        })
        .finally(() => {
          renewing = false;
        });
    }, RENEW_MS);
    timer.unref?.();
    return timer;
  }

  private async acquireLease(collection: any, holder: string) {
    let nextNotice = Date.now() + LEASE_WAIT_LOG_MS;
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
        if (lease?.holder === holder && lease.expiresAt > now) return lease;
      } catch (error: any) {
        if (error?.code !== 11000) throw error;
      }
      if (Date.now() >= nextNotice) {
        this.logger.warn(
          'Waiting for another Tower instance to finish dynamic-index reconciliation',
        );
        nextNotice = Date.now() + LEASE_WAIT_LOG_MS;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  private async renewLease(collection: any, holder: string) {
    const now = new Date();
    const result = await collection.updateOne(
      { _id: LEASE_ID, holder, expiresAt: { $gt: now } },
      {
        $set: { expiresAt: new Date(now.getTime() + LEASE_MS), renewedAt: now },
      },
    );
    if (!result.matchedCount)
      throw new Error('Lease ownership expired or changed');
  }

  private async assertLease(collection: any, holder: string) {
    const now = new Date();
    const lease = await collection.findOne({
      _id: LEASE_ID,
      holder,
      expiresAt: { $gt: now },
    });
    if (!lease)
      throw new Error(
        'Index reconciliation lease was lost; no further index changes will be issued',
      );
  }
}
