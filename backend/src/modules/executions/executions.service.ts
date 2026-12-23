import { Snapshot, effective } from '../sso/mappings';
import { UNREADABLE_SECRET, UnreadableSecretError } from '../../crypto/secrets';
import {
  BadRequestException,
  forwardRef,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Interval } from '@nestjs/schedule';
import { randomUUID } from 'node:crypto';
import { Connection, Model, Types } from 'mongoose';
import { Execution, ExecutionDocument } from './execution.schema';
import { ConnectionsService } from '../connections/connections.service';
import { HookError, HooksService } from '../hooks/hooks.service';
import {
  configurationBasesOf,
  deliveryErrorOf,
  DeliveryOutcome,
  DeliveryTrigger,
} from '../connections/delivery';
import {
  getHiddenModels,
  MODEL_ROLE,
  MODEL_VIEW_ROLE,
  modelAccessError,
} from '../../helpers/modelRestrictions';
import {
  executionContract,
  filterTranslator,
  prepareAggregateArray,
} from '../../helpers/filterTranslator';
import { Statement } from '../../helpers/clauses';
import { messageForLog } from '../../helpers/errorForLog';

// How long an instance holds a destination without renewing it
export const LEASE_MS = 120_000;
// How often pending deliveries left by other instances are looked for
const POLL_MS = 5_000;
const MAX_LIMIT = 1000;

type Outcome = { outcome: DeliveryOutcome; error?: string };

// What a record shows: not the instance that ran it
const PUBLIC = { instance: 0 };

/**
 * Deliveries of configurations to SCP and Kubernetes destinations, as
 * records that are also their queue.
 *
 * Ordering: a destination (destinationKey) gets its deliveries in the order
 * they were started, also with several instances. Sequences are numbered in
 * a transaction, so that one destination's records are committed in their
 * order. An instance runs a destination only while it holds its lease (a
 * document per destination, renewed while it runs); a running record whose
 * lease ran out is unknown: it may or may not have arrived.
 */
@Injectable()
export class ExecutionsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ExecutionsService.name);
  private readonly instance = randomUUID();
  // Destinations this instance is running
  private readonly active = new Set<string>();
  private stopped = false;

  constructor(
    @InjectModel(Execution.name)
    private executionModel: Model<ExecutionDocument>,
    @InjectConnection() private db: Connection,
    @Inject(forwardRef(() => ConnectionsService))
    private readonly connectionsService: ConnectionsService,
    private readonly hooksService: HooksService,
  ) {}

  /**
   * What saving a configuration delivers: the definitions of connections
   * that match it, then its afterCreate Hooks.
   */
  private async planOf(configuration: any, allBases: any[]) {
    const plan = await this.connectionsService.planDelivery(
      configuration,
      allBases,
    );
    const hooks = this.hooksService
      ? await this.hooksService.planHooks('Configuration', 'afterCreate')
      : [];
    return { ...plan, operations: [...plan.operations, ...hooks] } as any;
  }

  async onModuleInit() {
    const days = Number(process.env.EXECUTION_TTL) || 30;
    this.executionModel.schema.index(
      { createdAt: 1 },
      { expireAfterSeconds: Math.round(days * 86400) },
    );
    await this.executionModel.syncIndexes();
  }

  onModuleDestroy() {
    this.stopped = true;
  }

  private get destinationDocs() {
    return this.db.collection<any>('executionDestination');
  }

  //====================================================
  // Starting deliveries
  //====================================================

  /**
   * Records the deliveries of configurations, pending, and starts them. A
   * delivery that cannot run (no valid destination, a disabled connection)
   * is recorded with its outcome and does not run.
   *
   * @param only - The destinationKey of the one destination to deliver to.
   */
  async enqueue(
    configurations: any[],
    trigger: DeliveryTrigger,
    userId?: string,
    only?: string,
    membership?: Snapshot,
  ): Promise<any[]> {
    const allBases = await this.allBases();
    const correlationId = randomUUID();
    const records: any[] = [];

    for (const configuration of configurations) {
      const plan = await this.planOf(configuration, allBases);
      const revision = await this.revisionOf(configuration, allBases);
      const bases = configurationBasesOf(allBases, configuration);

      for (const { result } of plan.operations) {
        if (only !== undefined && result.destinationKey !== only) {
          continue;
        }

        const now = new Date();
        records.push({
          correlationId,
          membership,
          trigger,
          integration: result.integration,
          connectionId: result.connectionId,
          definition: result.definition,
          destination: result.destination,
          destinationKey: result.destinationKey,
          configurationId: `${configuration._id}`,
          version: configuration.version,
          revision,
          bases,
          userId: userId ? `${userId}` : undefined,
          outcome: result.outcome,
          error: result.error,
          createdAt: now,
          endedAt: result.outcome === 'pending' ? undefined : now,
        });
      }
    }

    if (records.length === 0) {
      return [];
    }

    let saved: any[] = [];
    const session = await this.db.startSession();
    try {
      await session.withTransaction(async () => {
        const toSave = records.map((el) => ({ ...el }));
        for (const record of toSave) {
          if (record.outcome === 'pending') {
            const counter = await this.destinationDocs.findOneAndUpdate(
              { _id: `seq:${record.destinationKey}` },
              { $inc: { sequence: 1 } },
              { upsert: true, returnDocument: 'after', session },
            );
            record.sequence = counter.sequence;
          }
        }
        saved = await this.executionModel.insertMany(toSave, { session });
      });
    } finally {
      await session.endSession();
    }

    this.kick();

    return saved.map((el) => this.publicOf(el.toObject()));
  }

  //====================================================
  // Running deliveries
  //====================================================

  private kick() {
    setImmediate(() =>
      this.drain().catch((e) =>
        this.logger.error(`Deliveries could not run: ${messageForLog(e)}`),
      ),
    );
  }

  @Interval(POLL_MS)
  async poll() {
    await this.drain().catch((e) =>
      this.logger.error(`Deliveries could not run: ${messageForLog(e)}`),
    );
  }

  /**
   * Runs the destinations with pending deliveries, or with a delivery left
   * running by an instance that stopped, that no instance holds.
   */
  async drain() {
    if (this.stopped) {
      return;
    }

    const keys: string[] = await this.executionModel.distinct(
      'destinationKey',
      { outcome: { $in: ['pending', 'running'] } },
    );

    await Promise.all(
      keys
        .filter((key) => key && !this.active.has(key))
        .map(async (key) => {
          this.active.add(key);
          try {
            await this.drainDestination(key);
          } finally {
            this.active.delete(key);
          }
        }),
    );
  }

  private async drainDestination(key: string) {
    if (!(await this.acquire(key))) {
      return;
    }

    const renewal = setInterval(
      () => this.renew(key).catch(() => undefined),
      LEASE_MS / 4,
    );
    let ran = false;
    try {
      // Held by no one: what is still running was left by a stopped instance
      await this.executionModel.updateMany(
        { destinationKey: key, outcome: 'running' },
        {
          $set: {
            outcome: 'unknown',
            error: 'The instance that sent it stopped before it ended',
            endedAt: new Date(),
          },
        },
      );

      while (!this.stopped) {
        const record = await this.executionModel
          .findOneAndUpdate(
            { destinationKey: key, outcome: 'pending' },
            {
              $set: {
                outcome: 'running',
                startedAt: new Date(),
                instance: this.instance,
              },
            },
            { sort: { sequence: 1 }, new: true },
          )
          .select('+membership')
          .lean();

        if (!record) {
          break;
        }

        ran = true;
        const result = await this.run(record);
        await this.executionModel.updateOne(
          { _id: record._id },
          {
            $set: { ...result, endedAt: new Date() },
            ...(result.error ? {} : { $unset: { error: 1 } }),
          },
        );
      }
    } finally {
      clearInterval(renewal);
      await this.release(key);
    }

    // Started while this one was ending
    if (
      ran &&
      (await this.executionModel.exists({
        destinationKey: key,
        outcome: 'pending',
      }))
    ) {
      this.kick();
    }
  }

  private async acquire(key: string) {
    const now = Date.now();
    try {
      const lease = await this.destinationDocs.findOneAndUpdate(
        {
          _id: `lock:${key}`,
          $or: [{ leaseUntil: null }, { leaseUntil: { $lt: new Date(now) } }],
        },
        {
          $set: {
            instance: this.instance,
            leaseUntil: new Date(now + LEASE_MS),
          },
        },
        { upsert: true, returnDocument: 'after' },
      );
      return !!lease;
    } catch (e) {
      // Held by another instance: the upsert found the document taken
      if (e?.code === 11000) {
        return false;
      }
      throw e;
    }
  }

  private async renew(key: string) {
    await this.destinationDocs.updateOne(
      { _id: `lock:${key}`, instance: this.instance },
      { $set: { leaseUntil: new Date(Date.now() + LEASE_MS) } },
    );
  }

  private async release(key: string) {
    await this.destinationDocs.updateOne(
      { _id: `lock:${key}`, instance: this.instance },
      { $set: { leaseUntil: null } },
    );
  }

  /**
   * Runs one delivery: the user who started it must still be allowed to
   * deliver the configuration, and the definition must still apply to it.
   * The configuration is the version saved; constant variables and secrets
   * are resolved as they are now.
   */
  async run(record: any): Promise<Outcome> {
    try {
      const roles = await this.rolesOf(record.userId, record.membership);
      if (!roles) {
        return {
          outcome: 'refused',
          error: 'The user who started it no longer exists or is blocked',
        };
      }

      const refusal = await this.refusalOf(roles, record.trigger, record.bases);
      if (refusal) {
        return { outcome: 'refused', error: refusal };
      }

      const configuration = Types.ObjectId.isValid(record.configurationId)
        ? await this.db
            .collection('configuration')
            .findOne({ _id: new Types.ObjectId(record.configurationId) })
        : null;
      if (!configuration) {
        return {
          outcome: 'failed',
          error: 'The configuration no longer exists',
        };
      }

      const allBases = await this.allBases();
      try {
        await this.connectionsService.checkSecretReferences(
          roles,
          allBases,
          configuration,
        );
      } catch (e) {
        return { outcome: 'refused', error: deliveryErrorOf(e) };
      }

      const plan = await this.planOf(configuration as any, allBases);
      const operation = plan.operations.find(
        ({ result }) =>
          result.connectionId === record.connectionId &&
          result.definition === record.definition &&
          result.destinationKey === record.destinationKey,
      );
      if (!operation) {
        return {
          outcome: 'skipped',
          error: 'The definition changed or was removed after it was started',
        };
      }
      if (operation.hookObject) {
        return await this.runHook(
          operation.hookObject,
          roles,
          allBases,
          configuration,
        );
      }
      if (operation.result.outcome !== 'pending') {
        return {
          outcome: operation.result.outcome,
          error: operation.result.error,
        };
      }

      const [result] = await this.connectionsService.executeDelivery(
        { operations: [operation], allBases: plan.allBases },
        roles,
        configuration as any,
      );
      return { outcome: result.outcome, error: result.error };
    } catch (e) {
      if (e instanceof UnreadableSecretError) {
        return { outcome: 'refused', error: UNREADABLE_SECRET };
      }
      return { outcome: 'failed', error: deliveryErrorOf(e) };
    }
  }

  /**
   * Calls a Hook with the configuration and the constant variables the user
   * who started it can see.
   */
  private async runHook(
    hookObject: any,
    roles: string[],
    allBases: any[],
    configuration: any,
  ): Promise<Outcome> {
    try {
      const includeSensitive = hookObject.payload === 'all';
      const effective = await this.connectionsService.withConstants(
        roles,
        allBases,
        configuration,
        includeSensitive,
      );
      await this.hooksService.runHook(hookObject, effective);
      return { outcome: 'succeeded' };
    } catch (e) {
      // Not called: a secret of the configuration or of the Hook could not
      // be decrypted
      if (
        e instanceof UnreadableSecretError ||
        (e instanceof HookError && e.unreadable)
      ) {
        return { outcome: 'refused', error: UNREADABLE_SECRET };
      }
      return {
        outcome: e instanceof HookError && e.ambiguous ? 'unknown' : 'failed',
        error: e instanceof HookError ? e.message : deliveryErrorOf(e),
      };
    }
  }

  /**
   * Why the user may not deliver the configuration of these base values now,
   * or undefined when they may.
   */
  private async refusalOf(
    roles: string[],
    trigger: DeliveryTrigger,
    bases: Record<string, unknown>,
  ) {
    if (roles.includes('admin')) {
      return undefined;
    }

    const needed =
      trigger === 'constantVariables'
        ? 'constantVariable.modify'
        : 'configuration.modify';
    if (!roles.includes(needed)) {
      return `The user who started it no longer has the role ${needed}`;
    }

    const error = modelAccessError(await this.modelRoles(), roles, bases, true);
    return error
      ? `The user who started it is no longer allowed: ${error}`
      : undefined;
  }

  /**
   * The roles a user has now, from their groups; null for a user who no
   * longer exists or is blocked.
   */
  async rolesOf(
    userId?: string,
    snapshot?: Snapshot,
  ): Promise<string[] | null> {
    if (!userId || !Types.ObjectId.isValid(userId)) {
      return null;
    }

    const member: any = await this.db
      .collection('member')
      .findOne({ _id: new Types.ObjectId(userId) });
    if (!member || member.blocked || member.temporaryBlocked) {
      return null;
    }
    if (member.type === 'openId' && !snapshot) {
      const identity = await this.db
        .collection('externalIdentity')
        .findOne({ _id: member._id });
      if (!identity?.providerId) return null;
      snapshot = { providerId: identity.providerId, securityRevision: 0 };
    }
    if (snapshot) {
      try {
        return (await effective(this.db.db, member, snapshot)).roles;
      } catch {
        return null;
      }
    }
    if (member.isAdmin) {
      return ['admin'];
    }

    const groups = await this.db
      .collection('group')
      .find({ name: { $in: member.groups ?? [] } })
      .toArray();
    return [...new Set(groups.flatMap((el: any) => el.roles ?? []))];
  }

  private async modelRoles(): Promise<string[]> {
    return (
      await this.db
        .collection('Role')
        .find({ name: MODEL_ROLE }, { projection: { name: 1 } })
        .toArray()
    ).map((el: any) => el.name);
  }

  private async allBases(): Promise<any[]> {
    return this.db
      .collection('baseConfiguration')
      .find()
      .sort({ sequenceNumber: 1 })
      .toArray();
  }

  /**
   * The version of a configuration, and the number of changes of the
   * constant variables that apply to it, which only grows: each change is a
   * new version of the constant variables of some base values.
   */
  async revisionOf(configuration: any, allBases: any[]) {
    const and = allBases.map((base) => {
      const value = configuration[base.name];
      return value
        ? { $or: [{ [base.name]: value }, { [base.name]: null }] }
        : { [base.name]: null };
    });
    const constants = await this.db
      .collection('maxConstantVariable')
      .find(and.length > 0 ? { $and: and } : {}, {
        projection: { version: 1 },
      })
      .toArray();
    const changes = constants.reduce(
      (sum, el: any) => sum + (Number(el.version) || 0),
      0,
    );

    return `${configuration.version}.${changes}`;
  }

  //====================================================
  // Reading
  //====================================================

  private publicOf(record: any, users?: Map<string, string>) {
    const { instance, ...rest } = record;
    delete rest.membership;
    void instance;
    return {
      ...rest,
      _id: `${record._id}`,
      ...(users ? { user: users.get(record.userId) } : {}),
    };
  }

  // Ids and times given as texts, which an aggregation compares as texts
  private castOf(where?: any) {
    try {
      return where && this.executionModel.find(where).cast(this.executionModel);
    } catch {
      throw new BadRequestException('Invalid filter');
    }
  }

  private async contract() {
    return executionContract((await this.allBases()).map((el) => el.name));
  }

  // A condition that leaves out records of configurations the user may not
  // see, or undefined when they may see all
  private async hiddenFrom(userRoles: string[]) {
    const viewRoles = (
      await this.db
        .collection('Role')
        .find({ name: MODEL_VIEW_ROLE }, { projection: { name: 1 } })
        .toArray()
    ).map((el: any) => ({ name: el.name }));
    const hidden = getHiddenModels(viewRoles, userRoles).map(
      ({ base, name }) => ({ [`bases.${base}`]: name }),
    );
    return hidden.length > 0 ? { $nor: hidden } : undefined;
  }

  private async usernames(records: any[]) {
    const ids = [
      ...new Set(
        records
          .map((el) => el.userId)
          .filter((el) => el && Types.ObjectId.isValid(el)),
      ),
    ];
    const members = await this.db
      .collection('member')
      .find(
        { _id: { $in: ids.map((el) => new Types.ObjectId(el)) } },
        { projection: { username: 1 } },
      )
      .toArray();
    return new Map(members.map((el: any) => [`${el._id}`, el.username]));
  }

  /**
   * Records of configurations the user may see, the newest first unless
   * ordered otherwise.
   */
  async find(userRoles: string[], filter?: Statement) {
    const translated = filterTranslator(filter, await this.contract());
    const pipeline = prepareAggregateArray(await this.hiddenFrom(userRoles), {
      lookup: translated.lookup,
      where: this.castOf(translated.where),
      order: translated.order ?? { createdAt: -1, sequence: -1 },
      skip: translated.skip,
      limit: Math.min(translated.limit ?? 100, MAX_LIMIT),
    });

    const records = await this.executionModel
      .aggregate([...pipeline, { $project: PUBLIC }])
      .exec();

    const users = await this.usernames(records);
    return records.map((el) => this.publicOf(el, users));
  }

  async count(userRoles: string[], filter?: Statement) {
    const { where, lookup } = filterTranslator(filter, await this.contract());
    const [result] = await this.executionModel
      .aggregate([
        ...prepareAggregateArray(await this.hiddenFrom(userRoles), {
          lookup,
          where: this.castOf(where),
        }),
        { $count: 'count' },
      ])
      .exec();
    return result?.count ?? 0;
  }

  // The latest version of the configuration of these base values
  private async latestConfiguration(
    userRoles: string[],
    bases: Record<string, unknown>,
    modify: boolean,
  ) {
    const allBases = await this.allBases();
    const query: Record<string, unknown> = {};
    for (const base of allBases) {
      const value = bases?.[base.name];
      if (value !== undefined && value !== null && typeof value !== 'string') {
        throw new BadRequestException('Values of bases must be strings');
      }
      query[base.name] = value ? value : null;
    }

    const error = modelAccessError(
      await this.modelRoles(),
      userRoles,
      query,
      modify,
    );
    if (error) {
      throw new ForbiddenException(error);
    }

    const configuration = await this.db
      .collection('maxConfiguration')
      .findOne(query);

    return { configuration, allBases, bases: query };
  }

  /**
   * The destinations of the latest version of a configuration, as its
   * definitions match it now, with the latest delivery to each and the latest
   * that succeeded.
   */
  async destinations(userRoles: string[], bases: Record<string, unknown>) {
    const { configuration, allBases } = await this.latestConfiguration(
      userRoles,
      bases,
      false,
    );
    if (!configuration) {
      return { configuration: null, destinations: [] };
    }

    const plan = await this.planOf(configuration as any, allBases);
    const identity = Object.fromEntries(
      Object.entries(configurationBasesOf(allBases, configuration as any)).map(
        ([base, value]) => [`bases.${base}`, value],
      ),
    );

    const destinations = [];
    for (const { result } of plan.operations) {
      const same = {
        ...identity,
        connectionId: result.connectionId,
        definition: result.definition,
        ...(result.destinationKey
          ? { destinationKey: result.destinationKey }
          : {}),
      };
      const [latest] = await this.executionModel
        .find(same, PUBLIC)
        .sort({ createdAt: -1, sequence: -1 })
        .limit(1)
        .lean();
      const [lastSuccess] = await this.executionModel
        .find({ ...same, outcome: 'succeeded' }, PUBLIC)
        .sort({ createdAt: -1, sequence: -1 })
        .limit(1)
        .lean();
      const users = await this.usernames([latest, lastSuccess].filter(Boolean));

      destinations.push({
        integration: result.integration,
        connectionId: result.connectionId,
        definition: result.definition,
        destination: result.destination,
        destinationKey: result.destinationKey,
        // A delivery now would not run: why
        blocked:
          result.outcome === 'pending'
            ? undefined
            : { outcome: result.outcome, error: result.error },
        latest: latest ? this.publicOf(latest, users) : null,
        lastSuccess: lastSuccess ? this.publicOf(lastSuccess, users) : null,
      });
    }

    return {
      configuration: {
        _id: `${configuration._id}`,
        version: configuration.version,
        revision: await this.revisionOf(configuration, allBases),
      },
      destinations,
    };
  }

  /**
   * Delivers the latest version of a configuration again, to one destination
   * or to all of them, as the definitions match it now. No version is
   * created; earlier records stay.
   */
  async redeliver(
    userRoles: string[],
    userId: string,
    bases: Record<string, unknown>,
    destinationKey?: string,
    membership?: Snapshot,
  ) {
    if (destinationKey !== undefined && typeof destinationKey !== 'string') {
      throw new BadRequestException('destinationKey must be a string');
    }

    const latest = await this.latestConfiguration(userRoles, bases, true);
    const { allBases } = latest;
    // The version itself: its copy among the latest versions has another
    // _id, and deliveries read the version by its _id
    const configuration =
      latest.configuration &&
      (await this.db.collection('configuration').findOne({
        ...latest.bases,
        version: latest.configuration.version,
      }));
    if (!configuration) {
      throw new NotFoundException('No configuration has these base values');
    }

    const plan = await this.planOf(configuration as any, allBases);
    if (
      destinationKey !== undefined &&
      !plan.operations.some((el) => el.result.destinationKey === destinationKey)
    ) {
      throw new BadRequestException(
        'This destination does not apply to the configuration',
      );
    }

    // Refused before anything is recorded, as a save would be
    await this.connectionsService.checkSecretReferences(
      userRoles,
      allBases,
      configuration,
    );

    return this.enqueue(
      [configuration],
      'redelivery',
      userId,
      destinationKey,
      membership,
    );
  }
}
