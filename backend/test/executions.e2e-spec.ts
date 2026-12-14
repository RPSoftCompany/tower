import mongoose, { Connection, Types } from 'mongoose';
import { randomUUID } from 'node:crypto';
import {
  Execution,
  ExecutionSchema,
} from '../src/modules/executions/execution.schema';
import { ExecutionsService } from '../src/modules/executions/executions.service';

// The queue of deliveries, with two instances sharing the database. Only the
// database is real: planning and sending are fakes that record what runs.
describe('Deliveries (e2e)', () => {
  const run = randomUUID();
  let db: Connection;
  let model: any;
  const memberIds: Types.ObjectId[] = [];
  const configurationIds: Types.ObjectId[] = [];

  // What was sent, and how many deliveries to one destination ran at once
  let sent: Array<{ key: string; version: number }>;
  let running: Map<string, number>;
  let overlap: number;

  const connections = {
    planDelivery: async (configuration: any, allBases: any[]) => ({
      allBases,
      operations: (configuration.targets ?? []).map((key: string) => ({
        connection: {},
        item: {},
        result: {
          integration: 'SCP',
          connectionId: 'test-connection',
          definition: 1,
          destination: key,
          destinationKey: key,
          configurationId: `${configuration._id}`,
          version: configuration.version,
          outcome: 'pending',
        },
      })),
    }),
    executeDelivery: async (plan: any) => {
      const { result } = plan.operations[0];
      const key = result.destinationKey;
      running.set(key, (running.get(key) ?? 0) + 1);
      overlap = Math.max(overlap, running.get(key));
      await new Promise((resolve) => setTimeout(resolve, 20));
      sent.push({ key, version: result.version });
      running.set(key, running.get(key) - 1);
      return [{ ...result, outcome: 'succeeded' }];
    },
    checkSecretReferences: async () => undefined,
  };

  const instance = () => {
    const service: any = Object.create(ExecutionsService.prototype);
    service.logger = { error: jest.fn(), debug: jest.fn() };
    service.instance = randomUUID();
    service.active = new Set();
    service.stopped = false;
    service.executionModel = model;
    service.db = db;
    service.connectionsService = connections;
    return service as ExecutionsService;
  };

  const key = (name: string) => `test:${run}:${name}`;

  const member = async (fields: any) => {
    const _id = new Types.ObjectId();
    await db.collection('member').insertOne({
      _id,
      username: `executions-${randomUUID()}`,
      groups: [],
      ...fields,
    });
    memberIds.push(_id);
    return `${_id}`;
  };

  const configuration = async (version: number, targets: string[]) => {
    const _id = new Types.ObjectId();
    // Unique: configurations are unique by base values and version
    const doc = {
      _id,
      version,
      targets,
      variables: [],
      __metadata: { test: `${_id}` },
    };
    await db.collection('configuration').insertOne(doc);
    configurationIds.push(_id);
    return doc;
  };

  const settled = async (filter: any, timeout = 10_000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (
        !(await model.exists({
          ...filter,
          outcome: { $in: ['pending', 'running'] },
        }))
      ) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('Deliveries did not end in time');
  };

  beforeAll(async () => {
    db = await mongoose.createConnection(process.env.DATABASE_URL).asPromise();
    model = db.model(Execution.name, ExecutionSchema);
  });

  beforeEach(() => {
    sent = [];
    running = new Map();
    overlap = 0;
  });

  afterAll(async () => {
    await model.deleteMany({ destinationKey: new RegExp(`^test:${run}:`) });
    await db
      .collection<any>('executionDestination')
      .deleteMany({ _id: new RegExp(`^(seq|lock):test:${run}:`) });
    await db.collection('member').deleteMany({ _id: { $in: memberIds } });
    await db
      .collection('configuration')
      .deleteMany({ _id: { $in: configurationIds } });
    await db.close();
  });

  it('run in the order they were started, one at a time per destination', async () => {
    const admin = await member({ isAdmin: true });
    const first = instance();
    const second = instance();
    const a = key('a');
    const b = key('b');

    // Started from both instances, while both run them
    for (let version = 1; version <= 6; version++) {
      const from = version % 2 ? first : second;
      await from.enqueue(
        [await configuration(version, [a, b])],
        'configuration',
        admin,
      );
      void first.drain();
      void second.drain();
    }
    await settled({ destinationKey: { $in: [a, b] } });

    for (const destination of [a, b]) {
      expect(
        sent.filter((el) => el.key === destination).map((el) => el.version),
      ).toEqual([1, 2, 3, 4, 5, 6]);
    }
    expect(overlap).toBe(1);

    const records = await model
      .find({ destinationKey: a })
      .sort({ sequence: 1 })
      .lean();
    expect(records.map((el: any) => el.sequence)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(records.every((el: any) => el.outcome === 'succeeded')).toBe(true);
    expect(records.every((el: any) => el.startedAt && el.endedAt)).toBe(true);
    // The version, and changes of constant variables of no base value
    expect(records[0].revision).toMatch(/^1\.\d+$/);
  });

  it('a delivery left running by a stopped instance is unknown', async () => {
    const admin = await member({ isAdmin: true });
    const destination = key('stopped');
    const doc = await configuration(1, [destination]);
    const base = {
      correlationId: 'test',
      trigger: 'configuration',
      integration: 'SCP',
      connectionId: 'test-connection',
      definition: 1,
      destination,
      destinationKey: destination,
      configurationId: `${doc._id}`,
      version: 1,
      bases: {},
      userId: admin,
      createdAt: new Date(),
    };
    await model.insertMany([
      { ...base, sequence: 1, outcome: 'running', instance: 'gone' },
      { ...base, sequence: 2, outcome: 'pending' },
    ]);
    // Its lease ran out
    await db.collection<any>('executionDestination').insertOne({
      _id: `lock:${destination}`,
      instance: 'gone',
      leaseUntil: new Date(Date.now() - 1000),
    });

    await instance().drain();

    const records = await model
      .find({ destinationKey: destination })
      .sort({ sequence: 1 })
      .lean();
    expect(records.map((el: any) => el.outcome)).toEqual([
      'unknown',
      'succeeded',
    ]);
    expect(records[0].error).toBe(
      'The instance that sent it stopped before it ended',
    );
  });

  it('a destination held by another instance waits', async () => {
    const admin = await member({ isAdmin: true });
    const destination = key('held');
    await db.collection<any>('executionDestination').insertOne({
      _id: `lock:${destination}`,
      instance: 'other',
      leaseUntil: new Date(Date.now() + 60_000),
    });

    const service = instance();
    const [record] = await service.enqueue(
      [await configuration(1, [destination])],
      'configuration',
      admin,
    );
    await service.drain();

    expect(sent).toEqual([]);
    expect((await model.findById(record._id).lean()).outcome).toBe('pending');

    // Released: it runs
    await db
      .collection<any>('executionDestination')
      .updateOne(
        { _id: `lock:${destination}` },
        { $set: { leaseUntil: null } },
      );
    await service.drain();
    expect((await model.findById(record._id).lean()).outcome).toBe('succeeded');
  });

  it('is refused when the user may no longer deliver it', async () => {
    const group = `executions-${randomUUID()}`;
    await db
      .collection('group')
      .insertOne({ name: group, roles: ['configuration.view'] });
    const user = await member({ groups: [group] });
    const destination = key('refused');
    const service = instance();

    try {
      const [record] = await service.enqueue(
        [await configuration(1, [destination])],
        'configuration',
        user,
      );
      await service.drain();

      const saved = await model.findById(record._id).lean();
      expect(saved.outcome).toBe('refused');
      expect(saved.error).toBe(
        'The user who started it no longer has the role configuration.modify',
      );
      expect(sent).toEqual([]);
    } finally {
      await db.collection('group').deleteOne({ name: group });
    }
  });
});
