import { getConnectionToken } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { randomUUID } from 'crypto';
import { BaseConfigurationsModule } from '../src/modules/base-configurations/base-configurations.module';
import { BaseConfigurationsService } from '../src/modules/base-configurations/base-configurations.service';
import { MembersService } from '../src/modules/members/members.service';
import { GroupsService } from '../src/modules/groups/groups.service';
import {
  desiredDynamicIndexes,
  INDEX_CATALOG,
  INDEX_LEASES,
  DynamicIndexesService,
} from '../src/modules/configurations/dynamic-indexes.service';
import { runIndexes } from '../src/cli/indexesCommands';
import { beforeAllHelper } from './helpers/beforeAllHelper';

describe('Dynamic MongoDB index ownership (disposable e2e database)', () => {
  let bases: BaseConfigurationsService;
  let connection: Connection;
  let members: MembersService;
  let groups: GroupsService;
  let userId: string;
  let groupId: string;
  const suffix = () =>
    randomUUID()
      .replace(/[^a-f]/g, '')
      .slice(0, 8);

  beforeAll(async () => {
    const app = await beforeAllHelper([BaseConfigurationsModule]);
    bases = app.module.get(BaseConfigurationsService);
    connection = app.module.get<Connection>(getConnectionToken());
    members = app.membersService;
    groups = app.groupsService;
    userId = app.userId;
    groupId = app.groupId;
  });

  afterAll(async () => {
    if (bases) {
      for (const base of await bases.findAll()) {
        if (
          /^(IndexCycle|LegacyIndex|ReconcileTrigger|ConcurrentA|ConcurrentB|OrderFirst|OrderSecond|LeaseRecovery|Interrupted|NameConflict)/.test(
            base.name,
          )
        ) {
          await bases.remove(base._id.toString());
        }
      }
    }
    if (members && userId) await members.deleteUser(userId);
    if (groups && groupId) await groups.remove(groupId);
  });

  it('creates and prunes catalog-owned indexes across repeated hierarchy changes', async () => {
    const baseName = `IndexCycle${suffix()}`;
    const created = await bases.create({
      name: baseName,
      sequenceNumber: 99731,
    });
    const id = created._id.toString();
    const catalog: any = connection.collection(INDEX_CATALOG);
    const definitions = await catalog
      .find({ collection: 'configuration', state: 'owned' })
      .toArray();
    const definition = definitions.find((entry) =>
      Object.entries(entry.key).some(
        ([field, direction]) =>
          field === `__metadata.${baseName}` && direction === 1,
      ),
    );
    expect(definition).toBeTruthy();
    const name = definition.name;
    expect(
      (await connection.collection('configuration').indexes()).some(
        (i) => i.name === name,
      ),
    ).toBe(true);
    expect(
      (await connection.collection('configuration').indexes()).some(
        (index) =>
          index.unique === true &&
          JSON.stringify(Object.entries(index.key)) ===
            JSON.stringify([
              ['__metadata', 1],
              ['version', 1],
            ]),
      ),
    ).toBe(true);

    await bases.remove(id);
    expect(await catalog.findOne({ _id: definition._id })).toBeNull();
    expect(
      (await connection.collection('configuration').indexes()).some(
        (i) => i.name === name,
      ),
    ).toBe(false);

    const recreated = await bases.create({
      name: baseName,
      sequenceNumber: 99731,
    });
    await bases.remove(recreated._id.toString());
    expect(await catalog.findOne({ _id: definition._id })).toBeNull();
  });

  it('preserves an equivalent unadopted legacy index, and adoption never deletes it immediately', async () => {
    const baseName = `LegacyIndex${suffix()}`;
    const key = { [`__metadata.${baseName}`]: 1 };
    const collection = connection.collection('configuration');
    const legacyName = await collection.createIndex(key);
    const created = await bases.create({
      name: baseName,
      sequenceNumber: 99732,
    });
    await bases.remove(created._id.toString());
    expect(
      (await collection.indexes()).some((index) => index.name === legacyName),
    ).toBe(true);

    // The index is currently obsolete. Preview is read-only; explicit adoption
    // only records ownership and leaves deletion to a later reconciliation.
    const output: string[] = [];
    const args = [
      'adopt',
      '--collection',
      'configuration',
      '--name',
      legacyName,
      '--key-json',
      JSON.stringify(key),
      '--options-json',
      '{}',
    ];
    await runIndexes(args, process.env, (line) => output.push(line));
    expect(JSON.parse(output[0]).action).toBe('preview-only');
    expect(JSON.parse(output[0]).laterRemovalEligible).toBe(true);
    expect(
      await (connection.collection(INDEX_CATALOG) as any).findOne({
        _id: `configuration:${legacyName}`,
      }),
    ).toBeNull();
    const catalogCount = await (
      connection.collection(INDEX_CATALOG) as any
    ).countDocuments();
    const inventory: string[] = [];
    await runIndexes(
      ['inventory', '--dry-run', '--json'],
      process.env,
      (line) => inventory.push(line),
    );
    expect(JSON.parse(inventory[0])).toMatchObject({
      mode: 'read-only-dry-run',
    });
    expect(
      await (connection.collection(INDEX_CATALOG) as any).countDocuments(),
    ).toBe(catalogCount);

    await runIndexes([...args, '--approve'], process.env, (line) =>
      output.push(line),
    );
    expect(
      (await collection.indexes()).some((index) => index.name === legacyName),
    ).toBe(true);
    expect(
      await (connection.collection(INDEX_CATALOG) as any).findOne({
        _id: `configuration:${legacyName}`,
        ownership: 'explicit-legacy-adoption',
      }),
    ).toBeTruthy();

    const trigger = await bases.create({
      name: `ReconcileTrigger${suffix()}`,
      sequenceNumber: 99733,
    });
    await bases.remove(trigger._id.toString());
    expect(
      (await collection.indexes()).some((index) => index.name === legacyName),
    ).toBe(false);
  });

  it('serializes simultaneous reconciliation and releases its lease', async () => {
    const created = await Promise.all([
      bases.create({ name: `ConcurrentA${suffix()}`, sequenceNumber: 99734 }),
      bases.create({ name: `ConcurrentB${suffix()}`, sequenceNumber: 99735 }),
    ]);
    await Promise.all(created.map((base) => bases.remove(base._id.toString())));
    expect(
      await (connection.collection('_towerIndexLeases') as any).findOne({
        _id: 'dynamic-index-reconciliation',
      }),
    ).toBeNull();
  });

  it('rebuilds ordered hierarchy definitions before pruning the previous catalog-owned order', async () => {
    const firstName = `OrderFirst${suffix()}`;
    const secondName = `OrderSecond${suffix()}`;
    const first = await bases.create({
      name: firstName,
      sequenceNumber: 99740,
    });
    const second = await bases.create({
      name: secondName,
      sequenceNumber: 99741,
    });
    const oldOrder = { [firstName]: 1, [secondName]: 1 };
    const old = desiredDynamicIndexes([firstName, secondName]).find(
      (item) =>
        item.collection === 'configuration' &&
        JSON.stringify(Object.entries(item.key)) ===
          JSON.stringify(Object.entries(oldOrder)),
    );
    expect(old).toBeDefined();

    await bases.update(second._id.toString(), {
      _id: second._id.toString(),
      name: secondName,
      sequenceNumber: 99739,
    } as any);
    const newOrder = { [secondName]: 1, [firstName]: 1 };
    const next = desiredDynamicIndexes([secondName, firstName]).find(
      (item) =>
        item.collection === 'configuration' &&
        JSON.stringify(Object.entries(item.key)) ===
          JSON.stringify(Object.entries(newOrder)),
    );
    const indexes = await connection.collection('configuration').indexes();
    expect(indexes.some((item) => item.name === next?.name)).toBe(true);
    expect(indexes.some((item) => item.name === old?.name)).toBe(false);
    await bases.remove(first._id.toString());
    await bases.remove(second._id.toString());
  });

  it('recovers an expired lease without waiting for TTL cleanup', async () => {
    const leases: any = connection.collection(INDEX_LEASES);
    await leases.insertOne({
      _id: 'dynamic-index-reconciliation',
      holder: 'terminated-instance',
      expiresAt: new Date(Date.now() - 10_000),
    });
    const name = `LeaseRecovery${suffix()}`;
    const base = await bases.create({ name, sequenceNumber: 99750 });
    await bases.remove(base._id.toString());
    expect(
      await leases.findOne({ _id: 'dynamic-index-reconciliation' }),
    ).toBeNull();
  });

  it('recovers an interrupted create intent without inferring ownership', async () => {
    const name = `Interrupted${suffix()}`;
    const base = await bases.create({ name, sequenceNumber: 99752 });
    const definition = desiredDynamicIndexes([name]).find(
      (item) =>
        item.collection === 'configuration' &&
        Object.prototype.hasOwnProperty.call(item.key, `__metadata.${name}`),
    )!;
    const collection = connection.collection('configuration');
    const catalog: any = connection.collection(INDEX_CATALOG);
    const indexName = await collection.createIndex(definition.key, {
      name: definition.name,
    });
    await catalog.deleteOne({ _id: `configuration:${indexName}` });
    await catalog.insertOne({
      _id: `configuration:${indexName}`,
      ...definition,
      ownership: 'catalog-dynamic',
      state: 'creating',
    });

    const manager = new DynamicIndexesService(connection);
    await manager.reconcile([name]);
    const recovered = await catalog.findOne({
      _id: `configuration:${indexName}`,
    });
    expect(recovered).toMatchObject({
      state: 'satisfied-unowned',
      ownership: 'unadopted',
    });
    await bases.remove(base._id.toString());
    expect(
      (await collection.indexes()).some((item) => item.name === indexName),
    ).toBe(true);
    await collection.dropIndex(indexName);
    await catalog.deleteOne({ _id: `configuration:${indexName}` });
  });

  it('does not let an expired stale holder perform a prune', async () => {
    const name = `InterruptedDelete${suffix()}`;
    const base = await bases.create({ name, sequenceNumber: 99753 });
    const definitions = desiredDynamicIndexes([name]);
    const target = definitions.find(
      (item) =>
        item.collection === 'configuration' &&
        Object.prototype.hasOwnProperty.call(item.key, `__metadata.${name}`),
    )!;
    const collection = connection.collection('configuration');
    const indexesBefore = await collection.indexes();
    await (connection.collection(INDEX_LEASES) as any).insertOne({
      _id: 'dynamic-index-reconciliation',
      holder: 'stale-holder',
      expiresAt: new Date(Date.now() - 1),
    });

    await expect(
      new DynamicIndexesService(connection).reconcile([], 'stale-holder'),
    ).rejects.toThrow('lease was lost');
    expect(await collection.indexes()).toEqual(indexesBefore);
    expect(
      await (connection.collection(INDEX_CATALOG) as any).findOne({
        _id: `configuration:${target.name}`,
        state: 'owned',
      }),
    ).toBeTruthy();
    await bases.remove(base._id.toString());
  });

  it('recovers an interrupted deletion intent without dropping unrelated indexes', async () => {
    const name = `InterruptedDelete${suffix()}`;
    const base = await bases.create({ name, sequenceNumber: 99754 });
    const definition = desiredDynamicIndexes([name]).find(
      (item) =>
        item.collection === 'configuration' &&
        Object.prototype.hasOwnProperty.call(item.key, `__metadata.${name}`),
    )!;
    const catalog: any = connection.collection(INDEX_CATALOG);
    await catalog.updateOne(
      { _id: `configuration:${definition.name}`, state: 'owned' },
      { $set: { state: 'deleting' } },
    );
    await bases.remove(base._id.toString());
    expect(
      (await connection.collection('configuration').indexes()).some(
        (index) => index.name === definition.name,
      ),
    ).toBe(false);
    expect(
      await catalog.findOne({ _id: `configuration:${definition.name}` }),
    ).toBeNull();
  });

  it('preserves existing indexes when replacement creation fails, then recovers', async () => {
    const name = `FailedReplacement${suffix()}`;
    const collection = connection.collection('configuration');
    const originalNames = new Set((await collection.indexes()).map((x) => x.name));
    const admin = connection.db!.admin();
    await admin.command({
      configureFailPoint: 'failCommand',
      mode: { times: 1 },
      data: { failCommands: ['createIndexes'], errorCode: 11600 },
    });

    let response: any;
    try {
      await bases.create({ name, sequenceNumber: 99755 });
    } catch (error: any) {
      response = error.getResponse();
    } finally {
      await admin.command({
        configureFailPoint: 'failCommand',
        mode: 'off',
      });
    }
    expect(response).toMatchObject({
      baseModelSaved: true,
      reconciliationComplete: false,
      retryable: true,
    });
    const afterFailure = await collection.indexes();
    expect(afterFailure.map((x) => x.name)).toEqual(
      expect.arrayContaining([...originalNames]),
    );

    const allBases = (await bases.findAll()).sort(
      (a, b) => a.sequenceNumber - b.sequenceNumber,
    );
    await new DynamicIndexesService(connection).reconcile(
      allBases.map((base) => base.name),
    );
    const desired = desiredDynamicIndexes(allBases.map((base) => base.name));
    const current = await collection.indexes();
    for (const definition of desired.filter(
      (item) => item.collection === 'configuration',
    )) {
      expect(current.some((index) => index.name === definition.name)).toBe(true);
    }
    const saved = allBases.find((base) => base.name === name)!;
    await bases.remove(saved._id.toString());
  }, 60_000);

  it('reports index-count exhaustion without deleting existing indexes, then recovers', async () => {
    const name = `IndexLimit${suffix()}`;
    const collection = connection.collection('maxConstantVariable');
    const ownedBefore = new Set((await collection.indexes()).map((x) => x.name));
    const fillerNames: string[] = [];
    try {
      let current = await collection.indexes();
      while (current.length < 64) {
        const n = `towerTestIndexLimit${fillerNames.length}`;
        const created = await collection.createIndex({ [n]: 1 }, { name: n });
        fillerNames.push(created);
        current = await collection.indexes();
      }

      let response: any;
      try {
        await bases.create({ name, sequenceNumber: 99756 });
      } catch (error: any) {
        response = error.getResponse();
      }
      expect(response).toMatchObject({
        baseModelSaved: true,
        reconciliationComplete: false,
        retryable: true,
      });
      expect(
        (await collection.indexes()).map((index) => index.name),
      ).toEqual(expect.arrayContaining([...ownedBefore]));
    } finally {
      for (const indexName of fillerNames) {
        await collection.dropIndex(indexName).catch(() => undefined);
      }
      const saved = (await bases.findAll()).find((base) => base.name === name);
      if (saved) await bases.remove(saved._id.toString());
    }
  }, 60_000);

  it('preserves a conflicting named index and reports a saved base change as incomplete', async () => {
    const name = `NameConflict${suffix()}`;
    const target = desiredDynamicIndexes([name]).find(
      (item) =>
        item.collection === 'configuration' &&
        Object.prototype.hasOwnProperty.call(item.key, `__metadata.${name}`),
    );
    expect(target).toBeDefined();
    const collection = connection.collection('configuration');
    await collection.createIndex({ conflictMarker: 1 }, { name: target!.name });

    let response: any;
    try {
      await bases.create({ name, sequenceNumber: 99751 });
    } catch (error: any) {
      response = error.getResponse();
    }
    expect(response).toMatchObject({
      baseModelSaved: true,
      reconciliationComplete: false,
      retryable: true,
    });
    expect(await bases.count({ where: { name } } as any)).toBe(1);
    expect(
      (await collection.indexes()).some((item) => item.name === target!.name),
    ).toBe(true);

    const persisted = await bases.find({ where: { name } } as any);
    await bases.remove((persisted[0] as any)._id.toString());
    await collection.dropIndex(target!.name);
  });

  it('serializes reconciliation requests made by separate service instances', async () => {
    const manager = new DynamicIndexesService(connection);
    const basesNow = await bases.findAll();
    const names = basesNow
      .sort((a, b) => a.sequenceNumber - b.sequenceNumber)
      .map((base) => base.name);
    await Promise.all([
      configurationsReconcile(connection, names),
      manager.reconcile(names),
    ]);
  });

  it('renews a held lease and makes another holder wait safely', async () => {
    const first = new DynamicIndexesService(connection);
    const second = new DynamicIndexesService(connection);
    let enteredResolve!: () => void;
    const entered = new Promise<void>((resolve) => (enteredResolve = resolve));
    const one = first.withExclusive(async () => {
      enteredResolve();
      await new Promise((resolve) => setTimeout(resolve, 18_000));
    });
    await entered;
    let secondEntered = false;
    const two = second.withExclusive(async () => {
      secondEntered = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    expect(secondEntered).toBe(false);
    await Promise.all([one, two]);
    expect(secondEntered).toBe(true);
  }, 30_000);
});

const configurationsReconcile = async (
  connection: Connection,
  names: string[],
) => new DynamicIndexesService(connection).reconcile(names);
