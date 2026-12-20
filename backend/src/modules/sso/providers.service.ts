import {
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import { writeAudit } from '../../helpers/auditHelper';
import { Audit } from '../audits/audits.schema';
import {
  AdminReauthentication,
  AdminRequest,
} from '../system-settings/adminReauthentication';
import {
  associate,
  identities,
  migrateMembers,
  reviewInventory,
} from './identities';
import {
  check,
  complete,
  configuration,
  description,
  fields,
  legacyKeys,
  legacyProviders,
  newProvider,
  Provider,
} from './provider';
import { getBaseUrl, route } from './sso.urls';
import { deploymentTrust } from './trust';

export interface LoginAttempt {
  _id: string;
  challenge: string;
  nonce: string;
  expires: Date;
  providerId: string;
  revision: number;
  tester?: Types.ObjectId;
}
const marker = { _id: 'authenticationMigration' };
@Injectable()
export class ProvidersService implements OnModuleInit {
  private readonly logger = new Logger(ProvidersService.name);
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Audit.name) private readonly audit: Model<Audit>,
    private readonly auth: AdminReauthentication,
  ) {}
  private get db() {
    return this.connection.db;
  }
  private get store() {
    return this.db.collection<Provider>('authenticationProvider');
  }
  private get attempts() {
    return this.db.collection<LoginAttempt>('ssoTransaction');
  }

  private async transaction<T>(work: (session: ClientSession) => Promise<T>) {
    try {
      return await this.connection.transaction(work, {
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
      });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (error?.code === 11000) throw new ConflictException();
      throw new ServiceUnavailableException();
    }
  }

  private event(
    session: ClientSession,
    action: string,
    actor: object,
    summary: object,
  ) {
    return writeAudit(
      this.audit,
      {
        _parsedUrl: { pathname: '/authenticationProviders/' + action },
        method: 'POST',
        query: {},
        __userData: actor,
        __auditBody: summary,
      },
      { status: 'SUCCESS', statusCode: 200 },
      session,
    );
  }

  async onModuleInit() {
    try {
      getBaseUrl();
      deploymentTrust();
      await identities(this.db).createIndex(
        { providerId: 1, subject: 1 },
        {
          unique: true,
          partialFilterExpression: { providerId: { $exists: true } },
        },
      );
      await this.attempts.createIndex(
        { expires: 1 },
        { expireAfterSeconds: 0 },
      );
      const settings = this.db.collection<{
        _id: string;
        schemaVersion: number;
        completedAt: Date;
      }>('systemSetting');
      const done = async (session?: ClientSession) => {
        const row = await settings.findOne(marker, { session });
        if (row)
          check(row.schemaVersion === 1 && row.completedAt instanceof Date);
        return !!row;
      };
      if (!(await done())) {
        try {
          await this.transaction(async (session) => {
            if (await done(session)) return;
            await settings.insertOne(
              { ...marker, schemaVersion: 1, completedAt: new Date() },
              { session },
            );
            // Never merge an unmarked database with legacy deployment inputs.
            check(
              !(await this.store.findOne({}, { session })) &&
                !(await identities(this.db).findOne({}, { session })),
            );
            const imported = legacyProviders();
            if (imported.length)
              await this.store.insertMany(imported, { session });
            const review = await migrateMembers(this.db, imported, session);
            await this.event(
              session,
              'migration',
              { username: 'system' },
              { providers: imported.map((p) => p.type), review },
            );
          });
        } catch (error) {
          // Another process may have committed the unique marker first.
          if (!(await done())) throw error;
        }
      }
      const remaining = legacyKeys.filter((k) => process.env[k]);
      if (remaining.length)
        this.logger.warn(
          'Imported settings are authoritative. Remove ' + remaining.join(', '),
        );
      if (await identities(this.db).findOne({ review: true }))
        this.logger.warn(
          'Legacy SSO associations require administrator review',
        );
    } catch {
      throw new Error(
        'Authentication startup failed. Check deployment trust, callback origin, legacy settings and migration state.',
      );
    }
  }

  async methods() {
    if (!getBaseUrl()) return [];
    const rows = await this.store
      .find(
        { enabled: true, schemaVersion: 1 },
        { projection: { alias: 1, 'active.name': 1, type: 1 } },
      )
      .toArray();
    return rows.map((p) => ({
      id: p._id,
      type: p.type,
      name: p.active.name,
      alias: p.alias,
      loginPath: route(p) + '/login',
    }));
  }
  lookup(key: string) {
    return this.store.findOne({
      schemaVersion: 1,
      ...(['sso', 'google', 'github'].includes(key)
        ? { alias: key as Provider['alias'] }
        : { _id: key, alias: { $exists: false } }),
    });
  }

  async list(req: AdminRequest) {
    await this.auth.requireAdmin(req);
    return {
      providers: (await this.store.find({ schemaVersion: 1 }).toArray()).map(
        description,
      ),
      review: await reviewInventory(this.db),
    };
  }
  async reauthenticate(req: AdminRequest, body: unknown) {
    fields(body, ['password']);
    check(typeof body.password === 'string' && body.password);
    await this.auth.verifyLocal(req, body.password);
    return { verified: true };
  }
  async change(
    req: AdminRequest,
    action: string,
    id: string | null,
    body: unknown,
  ) {
    const draft = action === 'draft';
    const bind = action === 'associate';
    fields(body, [
      'revision',
      ...(!id ? ['identity'] : []),
      ...(draft ? ['configuration'] : []),
      ...(bind ? ['memberId', 'verifiedSubject'] : []),
    ]);
    check(Number.isSafeInteger(body.revision) && body.revision >= 0);
    return this.transaction(async (session) => {
      const actor = await this.auth.requireAdmin(
        req,
        session,
        !draft || body.configuration?.credentials !== undefined,
      );
      const p = id
        ? await this.store.findOne({ _id: id, schemaVersion: 1 }, { session })
        : newProvider(body.identity);
      if (!p || p.revision !== body.revision) throw new ConflictException();
      const previous = p.revision++;
      switch (action) {
        case 'draft':
          p.draft = configuration(p, body.configuration);
          p.tested = false;
          break;
        case 'activate':
          check(p.draft && p.tested);
          complete(p, p.draft);
          p.active = p.draft;
          delete p.draft;
          delete p.tested;
          p.enabled = true;
          break;
        case 'disable':
        case 'delete':
          p.enabled = false;
          break;
        case 'associate':
          await associate(
            this.db,
            p,
            body.memberId,
            body.verifiedSubject,
            session,
          );
          break;
        default:
          check(false);
      }
      if (!draft && !bind)
        await this.db
          .collection('AccessToken')
          .deleteMany({ providerId: p._id, ttl: { $gt: 0 } }, { session });
      if (!id) await this.store.insertOne(p, { session });
      else {
        const filter = { _id: id, revision: previous };
        if (action === 'delete') {
          if (!(await this.store.deleteOne(filter, { session })).deletedCount)
            throw new ConflictException();
        } else if (
          !(await this.store.replaceOne(filter, p, { session })).matchedCount
        )
          throw new ConflictException();
      }
      await this.event(session, action, actor, {
        providerId: p._id,
        revision: p.revision,
        ...(bind ? { memberId: body.memberId } : {}),
        ...(draft ? { fields: Object.keys(body.configuration) } : {}),
      });
      return action === 'delete' ? { deleted: true } : description(p);
    });
  }

  async forTest(req: AdminRequest, id: string, body: unknown) {
    fields(body, ['revision']);
    const actor = await this.auth.requireAdmin(req, undefined, true);
    const p = await this.store.findOne({ _id: id, schemaVersion: 1 });
    if (!p || p.revision !== body.revision) throw new ConflictException();
    complete(p, p.draft);
    return { p, tester: actor._id };
  }
  async tested(p: Provider, tester: Types.ObjectId) {
    await this.transaction(async (session) => {
      const result = await this.store.updateOne(
        { _id: p._id, revision: p.revision, 'draft.name': { $exists: true } },
        { $set: { tested: true }, $inc: { revision: 1 } },
        { session },
      );
      if (!result.matchedCount) throw new ConflictException();
      await this.event(
        session,
        'test',
        { _id: tester },
        { providerId: p._id, revision: p.revision + 1 },
      );
    });
  }
  async remember(attempt: LoginAttempt) {
    await this.attempts.insertOne(attempt);
  }
  consume(p: Provider, state: string, challenge: string) {
    return this.attempts.findOneAndDelete({
      _id: state,
      challenge,
      providerId: p._id,
      revision: p.revision,
      $expr: { $gt: ['$expires', '$$NOW'] },
    });
  }
  async login<T>(p: Provider, work: (session: ClientSession) => Promise<T>) {
    return this.transaction(async (session) => {
      // Serialize issuance with disable/delete/activation. Never issue from
      // an outdated callback after the revocation transaction has committed.
      const current = await this.store.updateOne(
        { _id: p._id, revision: p.revision, enabled: true },
        { $currentDate: { lastLoginAt: true } },
        { session },
      );
      if (!current.matchedCount) throw new UnauthorizedException();
      return work(session);
    });
  }
}
