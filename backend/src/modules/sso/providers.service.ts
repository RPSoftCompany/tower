import { mappings, changeMapping, Snapshot } from './mappings';
import { Types } from 'mongoose';
import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, Model } from 'mongoose';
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
  LegacySettingsError,
  newProvider,
  Provider,
  securitySettings,
} from './provider';
import { callbackUrl, getBaseUrl, origin, route } from './sso.urls';
import { deploymentTrust } from './trust';

import { randomUUID } from 'crypto';
import { directoryAccessToken } from './oidc';
import { DirectoryMatches, searchGraphGroups } from './graphDirectory';
import {
  live,
  LoginAttempt,
  matches,
  open,
  openDirectory,
  ownerOf,
  sealDirectory,
} from './providerTest';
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
    failed = false,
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
      failed
        ? { status: 'ERROR', statusCode: 403 }
        : { status: 'SUCCESS', statusCode: 200 },
      session,
    );
  }

  /**
   * Stops Tower with a message that says what to change. It names settings
   * and database collections, never their values, which may be secrets.
   */
  async onModuleInit() {
    const stop = (reason: string): never => {
      throw new Error(`Authentication cannot start: ${reason}`);
    };
    const databaseError = (error: unknown) =>
      (error as { codeName?: string })?.codeName ??
      (error as Error)?.name ??
      'unknown error';

    // Deployment settings, checked at every start
    const publicUrl = process.env.TOWER_PUBLIC_URL;
    if (publicUrl !== undefined) {
      try {
        origin(publicUrl, true);
      } catch {
        stop(
          'TOWER_PUBLIC_URL must be only a scheme, a host and an optional port, ' +
            'such as https://tower.example.com, without a path. ' +
            'http:// is accepted only for localhost, 127.0.0.1 and [::1].',
        );
      }
    }
    try {
      getBaseUrl();
    } catch (error) {
      stop(
        error?.message === 'Conflicting Tower callback origins'
          ? 'TOWER_PUBLIC_URL and OIDC_CALLBACK_HOST / OIDC_CALLBACK_HOST_OVERWRITE ' +
              'give different addresses. Keep TOWER_PUBLIC_URL only, or make them ' +
              'identical, port included.'
          : 'OIDC_CALLBACK_HOST must be a host (with an optional port), and ' +
              'OIDC_CALLBACK_HOST_OVERWRITE an address such as https://tower.example.com, ' +
              'both without a path. Prefer TOWER_PUBLIC_URL.',
      );
    }
    try {
      deploymentTrust();
    } catch (error) {
      stop(
        error instanceof SyntaxError
          ? 'TOWER_IDP_TRUST is not valid JSON.'
          : 'TOWER_IDP_TRUST must be a JSON array of entries such as ' +
              '{"origin": "https://id.example.com", "privateCidrs": ["10.0.0.0/8"]}: ' +
              'each origin https, without a path, listed once, with valid CIDR ranges ' +
              'and no other keys.',
      );
    }

    try {
      await mappings(this.db).createIndex(
        { providerId: 1, externalId: 1, groupId: 1 },
        { unique: true },
      );
      await mappings(this.db).createIndex({ providerId: 1, grant: 1 });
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
    } catch (error) {
      stop(
        `the database refused to create its indexes (${databaseError(error)}). ` +
          'Check that DATABASE_URL points to a writable MongoDB.',
      );
    }

    // The first start of a database with Tower 4.1 imports the old settings
    const settings = this.db.collection<{
      _id: string;
      schemaVersion: number;
      completedAt: Date;
    }>('systemSetting');
    const unknownMarker = () =>
      stop(
        'systemSetting holds an authenticationMigration record this version of ' +
          'Tower does not understand. Was this database used by a newer Tower?',
      );
    const done = async (session?: ClientSession) => {
      const row = await settings.findOne(marker, { session });
      if (row && !(row.schemaVersion === 1 && row.completedAt instanceof Date))
        unknownMarker();
      return !!row;
    };
    let reason: string | undefined;
    try {
      if (!(await done())) {
        try {
          await this.transaction(async (session) => {
            if (await done(session)) return;
            await settings.insertOne(
              { ...marker, schemaVersion: 1, completedAt: new Date() },
              { session },
            );
            // Never merge an unmarked database with legacy deployment inputs.
            const unmarked = [
              (await this.store.findOne({}, { session })) &&
                'authenticationProvider',
              (await identities(this.db).findOne({}, { session })) &&
                'externalIdentity',
            ].filter(Boolean);
            if (unmarked.length) {
              reason =
                `this database has ${unmarked.join(' and ')} records, but no record ` +
                'that Tower 4.1 imported its authentication settings ' +
                '(systemSetting authenticationMigration). They were made by an ' +
                'unreleased development build. Use a new database, or a backup ' +
                'made before that build.';
              check(false);
            }
            let imported: Provider[];
            try {
              imported = legacyProviders();
            } catch (error) {
              reason =
                error instanceof LegacySettingsError
                  ? `${error.message} They are imported once, when a database first ` +
                    'starts with Tower 4.1: complete them, or remove them and add the ' +
                    'provider in Settings, Authentication.'
                  : 'the old sign-in settings cannot be imported.';
              throw error;
            }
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
    } catch (error) {
      if (error?.message?.startsWith('Authentication cannot start'))
        throw error;
      stop(
        reason ??
          'the database could not complete the import of the authentication ' +
            'settings. MongoDB must run as a replica set, and be writable.',
      );
    }
    // Do not silently interpret an unreleased two-slot development record.
    if (await this.store.findOne({ configuration: { $exists: false } }))
      stop(
        'authenticationProvider holds records in the format of an unreleased ' +
          'development build. Use a new database, or a backup made before that build.',
      );
    const remaining = legacyKeys.filter((k) => process.env[k]);
    if (remaining.length)
      this.logger.warn(
        'Imported settings are authoritative. Remove ' + remaining.join(', '),
      );
    if (await identities(this.db).findOne({ review: true }))
      this.logger.warn('Legacy SSO associations require administrator review');
  }

  async methods() {
    if (!getBaseUrl()) return [];
    const rows = await this.store
      .find(
        { enabled: true, schemaVersion: 1 },
        { projection: { alias: 1, 'configuration.name': 1, type: 1 } },
      )
      .toArray();
    return rows.map((p) => ({
      id: p._id,
      type: p.type,
      name: p.configuration.name,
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
  async prepare(req: AdminRequest) {
    await this.auth.requireAdmin(req);
    const _id = randomUUID();
    return { id: _id, callbackUrl: callbackUrl({ _id }) };
  }

  private async proposed(id: string, body: unknown, session?: ClientSession) {
    fields(body, [
      'revision',
      'identity',
      'configuration',
      'enabled',
      'testId',
    ]);
    check(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id));
    check(
      Number.isSafeInteger(body.revision) &&
        body.revision >= 0 &&
        typeof body.enabled === 'boolean',
    );
    const saved = await this.store.findOne(
      { _id: id, schemaVersion: 1 },
      { session },
    );
    if ((saved?.revision ?? 0) !== body.revision) throw new ConflictException();
    if (saved) check(body.identity === undefined);
    else if (await identities(this.db).findOne({ providerId: id }, { session }))
      throw new ConflictException();
    const p = saved ? { ...saved } : { ...newProvider(body.identity), _id: id };
    p.configuration = configuration(p, body.configuration);
    p.enabled = body.enabled;
    const replaced = Object.keys(body.configuration.credentials ?? {}).sort();
    const sensitive =
      !saved ||
      securitySettings(saved) !== securitySettings(p) ||
      replaced.length > 0;
    return {
      p,
      replaced,
      mandatory: p.enabled && (!saved?.enabled || sensitive),
      protectedChange: sensitive || saved.enabled !== p.enabled,
    };
  }
  async change(req: AdminRequest, action: string, id: string, body: unknown) {
    check(
      ['save', 'associate', 'delete', 'mapping', 'removeMapping'].includes(
        action,
      ),
    );
    return this.transaction(async (session) => {
      const actor = await this.auth.requireAdmin(req, session);
      if (actor.newUser && action !== 'save') throw new ForbiddenException();
      let p: Provider;
      let revoke = false;
      let details: object = {};
      if (action === 'save') {
        const proposed = await this.proposed(id, body, session);
        p = proposed.p;
        if (proposed.protectedChange && actor.newUser)
          throw new ForbiddenException();
        if (p.enabled) complete(p, p.configuration);
        if (proposed.mandatory) {
          fields(body, [
            'revision',
            'identity',
            'configuration',
            'enabled',
            'testId',
          ]);
          if (typeof body.testId !== 'string')
            throw new UnprocessableEntityException();
          const proof = await this.attempts.findOne(
            {
              _id: body.testId,
              providerId: id,
              revision: p.revision,
              owner: ownerOf(req),
              purpose: { $exists: false },
              status: 'verified',
              ...live,
            },
            { session },
          );
          if (!proof || !matches(proof, p, proposed.replaced))
            throw new UnprocessableEntityException();
        }
        revoke = proposed.protectedChange;
        details = { enabled: p.enabled, replaced: proposed.replaced };
      } else {
        const mapping = action === 'mapping' || action === 'removeMapping';
        fields(
          body,
          action === 'associate'
            ? ['revision', 'memberId', 'verifiedSubject']
            : mapping
              ? [
                  'revision',
                  'mappingId',
                  'groupId',
                  'externalId',
                  'displayName',
                ]
              : ['revision'],
        );
        p = await this.store.findOne(
          { _id: id, schemaVersion: 1 },
          { session },
        );
        if (!p || p.revision !== body.revision) throw new ConflictException();
        if (mapping)
          details = await changeMapping(this.db, p, action, body, session);
        else if (action === 'associate') {
          await associate(
            this.db,
            p,
            body.memberId,
            body.verifiedSubject,
            session,
          );
          details = { memberId: body.memberId };
        } else revoke = true;
      }
      const previous = p.revision++;
      if (revoke) {
        p.securityRevision = (p.securityRevision ?? 0) + 1;
        const invalidated = await this.db
          .collection('AccessToken')
          .deleteMany({ providerId: id, ttl: { $gt: 0 } }, { session });
        details = {
          ...details,
          invalidated: invalidated.deletedCount,
          policy: p.configuration.membership?.policy ?? 'disabled',
          source: p.configuration.membership?.source,
        };
        if (action === 'delete')
          await mappings(this.db).deleteMany({ providerId: id }, { session });
      }
      const filter = { _id: id, revision: previous };
      if (!previous) await this.store.insertOne(p, { session });
      else if (action === 'delete') {
        if (!(await this.store.deleteOne(filter, { session })).deletedCount)
          throw new ConflictException();
      } else if (
        !(await this.store.replaceOne(filter, p, { session })).matchedCount
      )
        throw new ConflictException();
      await this.attempts.deleteMany({ providerId: id }, { session });
      await this.event(session, action, actor, {
        providerId: id,
        revision: p.revision,
        ...details,
      });
      return action === 'delete'
        ? { deleted: true }
        : { ...description(p), ...('mappingId' in details ? details : {}) };
    });
  }

  async targets(p: Provider) {
    return [
      ...new Set(
        (
          await mappings(this.db)
            .find({ providerId: p._id }, { projection: { externalId: 1 } })
            .toArray()
        ).map((m) => m.externalId),
      ),
    ];
  }
  async inventory(req: AdminRequest, providerId: string) {
    await this.auth.requireAdmin(req);
    return this.transaction(async (session) => {
      const p = await this.store.findOne(
        { _id: providerId },
        { session, projection: { revision: 1 } },
      );
      check(p);
      const rows = await mappings(this.db)
        .find({ providerId }, { session, projection: { grant: 0 } })
        .toArray();
      const latest = await this.db
        .collection('externalIdentity')
        .find(
          { providerId, latest: { $exists: true } },
          { session, projection: { latest: 1 } },
        )
        .toArray();
      return { revision: p.revision, mappings: rows, latest };
    });
  }
  // Everything needed to manage mappings, without the memberships of anyone
  async mappingInventory(req: AdminRequest) {
    await this.auth.requireAdmin(req);
    return this.transaction(async (session) => {
      const providers = await this.store
        .find(
          { schemaVersion: 1, type: { $in: ['oidc', 'entra'] } },
          {
            session,
            projection: {
              type: 1,
              enabled: 1,
              revision: 1,
              'configuration.name': 1,
              'configuration.membership': 1,
            },
          },
        )
        .toArray();
      const rows = await mappings(this.db)
        .find({}, { session, projection: { grant: 0 } })
        .toArray();
      const names = new Map(
        (
          await this.db
            .collection('group')
            .find(
              { _id: { $in: rows.map((m) => m.groupId) } },
              { session, projection: { name: 1 } },
            )
            .toArray()
        ).map((g) => [String(g._id), g.name as string]),
      );
      return {
        providers: providers.map((p) => ({
          id: p._id,
          name: p.configuration.name,
          type: p.type,
          enabled: p.enabled,
          revision: p.revision,
          policy: p.configuration.membership?.policy ?? null,
        })),
        mappings: rows.map((m) => ({
          id: m._id,
          providerId: m.providerId,
          externalId: m.externalId,
          displayName: m.displayName,
          groupId: m.groupId,
          // null: its group was deleted, so it grants nothing, also when
          // another group has the same name now
          groupName: names.get(String(m.groupId)) ?? null,
        })),
      };
    });
  }
  async resolutionFailed(tx: LoginAttempt) {
    await this.transaction((session) =>
      this.event(
        session,
        'membershipFailure',
        tx.owner ? { _id: tx.owner.member } : {},
        { providerId: tx.providerId, test: !!tx.owner },
        true,
      ),
    );
  }
  async snapshot(
    p: Provider,
    userId: string,
    matched: string[],
    session: ClientSession,
  ): Promise<Snapshot> {
    if (!Array.isArray(matched)) throw new UnauthorizedException();
    const refs = await mappings(this.db)
      .find({ providerId: p._id, externalId: { $in: matched } }, { session })
      .sort({ _id: 1 })
      .toArray();
    const grants = refs.map((r) => r.grant);
    const latest = {
      at: new Date(),
      revision: p.revision,
      mappings: refs.map((r) => ({
        id: r._id,
        groupId: r.groupId,
        externalId: r.externalId,
      })),
    };
    const _id = new Types.ObjectId(userId);
    const previous = await this.db
      .collection('externalIdentity')
      .findOneAndUpdate(
        { _id, providerId: p._id },
        { $set: { latest } },
        { session },
      );
    if (!previous) throw new UnauthorizedException();
    await this.event(
      session,
      'membershipResolved',
      { _id },
      {
        providerId: p._id,
        count: grants.length,
        changed:
          JSON.stringify(previous.latest?.mappings) !==
          JSON.stringify(latest.mappings),
      },
    );
    return {
      providerId: p._id,
      securityRevision: p.securityRevision ?? 0,
      grants,
    };
  }
  async forTest(req: AdminRequest, id: string, body: unknown) {
    const actor = await this.auth.requireAdmin(req);
    if (actor.newUser) throw new ForbiddenException();
    const { p, replaced } = await this.proposed(id, body);
    complete(p, p.configuration);
    return { p, owner: ownerOf(req), replaced };
  }
  private async unchanged(tx: LoginAttempt, session?: ClientSession) {
    const row = await this.store.findOne(
      { _id: tx.providerId },
      { projection: { revision: 1 }, session },
    );
    return (row?.revision ?? 0) === tx.revision;
  }
  async testResult(req: AdminRequest, id: string, body: unknown) {
    await this.auth.requireAdmin(req);
    fields(body, ['testId']);
    check(typeof body.testId === 'string');
    const tx = await this.attempts.findOne({
      _id: body.testId,
      providerId: id,
      owner: ownerOf(req),
      purpose: { $exists: false },
      ...live,
    });
    if (!tx || !(await this.unchanged(tx))) return { status: 'invalidated' };
    return { status: tx.status === 'checking' ? 'pending' : tx.status };
  }
  async testProvider(state: string) {
    const tx = await this.attempts.findOne({
      _id: state,
      purpose: { $exists: false },
      status: 'pending',
      ...live,
    });
    if (!tx || !(await this.unchanged(tx))) return null;
    return open(tx).provider;
  }
  async finish(tx: LoginAttempt, success: boolean) {
    await this.transaction(async (session) => {
      if (!(await this.unchanged(tx, session))) throw new ConflictException();
      const updated = await this.attempts.updateOne(
        {
          _id: tx._id,
          purpose: { $exists: false },
          status: 'checking',
          ...live,
        },
        success
          ? { $set: { status: 'verified' } }
          : { $set: { status: 'failed' }, $unset: { proposal: '' } },
        { session },
      );
      if (!updated.matchedCount) throw new ConflictException();
      await this.event(
        session,
        'test',
        { _id: tx.owner.member },
        { providerId: tx.providerId, revision: tx.revision, verified: success },
      );
    });
  }
  async forDirectorySearch(req: AdminRequest, id: string, body: unknown) {
    const actor = await this.auth.requireAdmin(req);
    if (actor.newUser) throw new ForbiddenException();
    fields(body, ['prefix']);
    check(
      typeof body.prefix === 'string' && !/[\x00-\x1f\x7f]/.test(body.prefix),
    );
    const prefix = body.prefix.trim();
    check(prefix.length >= 2 && prefix.length <= 100);
    const p = await this.store.findOne({
      _id: id,
      schemaVersion: 1,
      type: 'entra',
    });
    check(p);
    complete(p, p.configuration);
    return {
      p,
      owner: ownerOf(req),
      directory: { prefix, sessionId: req.__accessToken },
    };
  }

  async directoryResult(req: AdminRequest, id: string, body: unknown) {
    const actor = await this.auth.requireAdmin(req);
    if (actor.newUser) throw new ForbiddenException();
    fields(body, ['searchId']);
    check(
      typeof body.searchId === 'string' && /^[\w-]{43}$/.test(body.searchId),
    );
    const tx = await this.attempts.findOne({
      _id: body.searchId,
      providerId: id,
      owner: ownerOf(req),
      purpose: 'directory',
      ...live,
    });
    if (!tx || !(await this.unchanged(tx))) return { status: 'invalidated' };
    if (tx.status === 'verified') {
      try {
        const results = openDirectory(tx);
        if ('groups' in results) return { status: 'verified', ...results };
      } catch {
        // Do not surface decryption or database details.
      }
      throw new ServiceUnavailableException();
    }
    return { status: tx.status === 'failed' ? 'failed' : 'pending' };
  }

  async confirmDirectory(
    tx: LoginAttempt,
    p: Provider,
    verifier: string,
    code: string,
    ip: string,
  ) {
    const input = openDirectory(tx);
    if (!('prefix' in input) || callbackUrl(p) !== input.url)
      throw new ForbiddenException();
    const req = {
      __userData: { _id: tx.owner.member },
      __accessToken: input.sessionId,
      ip,
    };
    if (ownerOf(req).sessionHash !== tx.owner.sessionHash)
      throw new ForbiddenException();

    // The callback can arrive without Tower's Strict session cookie.
    // Recheck the initiating session before obtaining the delegated token.
    const actor = await this.auth.requireAdmin(req);
    if (actor.newUser || !(await this.unchanged(tx)))
      throw new ForbiddenException();

    const accessToken = await directoryAccessToken(
      p,
      input.url,
      tx._id,
      tx.nonce,
      verifier,
      code,
    );
    const current = await this.auth.requireAdmin(req);
    if (current.newUser || !(await this.unchanged(tx)))
      throw new ForbiddenException();
    const results = await searchGraphGroups(accessToken, input.prefix);
    await this.finishDirectory(tx, results);
  }

  async finishDirectory(tx: LoginAttempt, results?: DirectoryMatches) {
    await this.transaction(async (session) => {
      if (!(await this.unchanged(tx, session))) throw new ConflictException();
      const completed = await this.attempts.updateOne(
        { _id: tx._id, purpose: 'directory', status: 'checking', ...live },
        results
          ? {
              $set: {
                status: 'verified',
                proposal: sealDirectory(tx, results),
              },
            }
          : { $set: { status: 'failed' }, $unset: { proposal: '' } },
        { session },
      );
      if (!completed.matchedCount) throw new ConflictException();
      await this.event(
        session,
        'group-directory',
        { _id: tx.owner.member },
        { providerId: tx.providerId, count: results?.groups.length ?? 0 },
        !results,
      );
    });
  }

  async remember(attempt: LoginAttempt) {
    await this.attempts.insertOne(attempt);
  }
  consume(
    p: Provider,
    state: string,
    challenge: string,
    purpose: 'login' | 'test' | 'directory',
  ) {
    const filter = {
      _id: state,
      challenge,
      providerId: p._id,
      revision: p.revision,
      ...live,
    };
    return purpose !== 'login'
      ? this.attempts.findOneAndUpdate(
          {
            ...filter,
            status: 'pending',
            purpose: purpose === 'directory' ? purpose : { $exists: false },
          },
          { $set: { status: 'checking' } },
        )
      : this.attempts.findOneAndDelete({
          ...filter,
          owner: { $exists: false },
        });
  }
  async login<T>(p: Provider, work: (session: ClientSession) => Promise<T>) {
    return this.transaction(async (session) => {
      // Serialize issuance with disable/delete/save. Never issue from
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
