import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Connection, ClientSession, Types } from 'mongoose';
import { Provider, check, fields } from './provider';
import { guid, identifier } from './membership';

type Db = Connection['db'];
export interface Mapping {
  _id: string;
  providerId: string;
  externalId: string;
  groupId: Types.ObjectId;
  displayName?: string;
  // Rotate this capability on reassignment. Stable administrative IDs never authorize.
  grant: string;
}
export interface Snapshot {
  providerId: string;
  securityRevision: number;
  grants?: string[];
}
export const mappings = (db: Db) =>
  db.collection<Mapping>('externalGroupMapping');
export async function changeMapping(
  db: Db,
  p: Provider,
  action: string,
  body: unknown,
  session: ClientSession,
) {
  const remove = action === 'removeMapping';
  fields(
    body,
    remove
      ? ['revision', 'mappingId']
      : ['revision', 'mappingId', 'externalId', 'groupId', 'displayName'],
  );
  check(p.type === 'oidc' || p.type === 'entra');
  const store = mappings(db);
  const providerId = p._id;
  const id = body.mappingId;
  check(id === undefined ? !remove : typeof id === 'string' && guid.test(id));
  const existing = id
    ? await store.findOne({ _id: id, providerId }, { session })
    : null;
  if (id && !existing) throw new ConflictException();
  if (remove) {
    await store.deleteOne({ _id: id, providerId }, { session });
    return { mappingId: id };
  }
  check(
    identifier(body.externalId) &&
      typeof body.groupId === 'string' &&
      /^[a-f0-9]{24}$/i.test(body.groupId),
  );
  check(body.displayName === undefined || identifier(body.displayName));
  const groupId = new Types.ObjectId(body.groupId);
  check(
    await db
      .collection('group')
      .findOne({ _id: groupId }, { session, projection: { _id: 1 } }),
  );
  if (p.type === 'entra') check(guid.test(body.externalId));
  const externalId =
    p.type === 'entra' ? body.externalId.toLowerCase() : body.externalId;
  const grant =
    existing?.groupId.equals(groupId) && existing.externalId === externalId
      ? existing.grant
      : randomUUID();
  const row = {
    _id: id ?? randomUUID(),
    providerId,
    externalId,
    groupId,
    displayName: body.displayName,
    grant,
  };
  if (existing)
    await store.replaceOne({ _id: id, providerId }, row, { session });
  else await store.insertOne(row, { session });
  return { mappingId: row._id, groupId, created: !existing };
}

// Only internal grant references travel with a session or queued delivery.
// Re-read both mapping edges and actual group IDs. Never translate to names
// and re-query, which could grant a deleted group's rights to its namesake.
export async function effective(
  db: Db,
  member: any,
  snapshot: Snapshot,
  session?: ClientSession,
) {
  const p = await db
    .collection<Provider>('authenticationProvider')
    .findOne(
      { _id: snapshot.providerId, enabled: true, schemaVersion: 1 },
      {
        session,
        projection: { securityRevision: 1, 'configuration.membership': 1 },
      },
    );
  if (
    !p ||
    (p.securityRevision ?? 0) !== snapshot.securityRevision ||
    !member ||
    member.type !== 'openId' ||
    member.isAdmin ||
    member.technicalUser ||
    member.blocked ||
    member.temporaryBlocked
  )
    throw new UnauthorizedException();
  const policy = p.configuration?.membership?.policy;
  if (
    (p.configuration?.membership &&
      !['combined', 'externalOnly'].includes(policy)) ||
    !!policy !== Array.isArray(snapshot.grants)
  )
    throw new UnauthorizedException();
  const edges = policy
    ? await mappings(db)
        .find(
          { providerId: p._id, grant: { $in: snapshot.grants } },
          { session, projection: { groupId: 1 } },
        )
        .toArray()
    : [];
  const groups = await db
    .collection('group')
    .find(
      {
        $or: [
          { _id: { $in: edges.map((e) => e.groupId) } },
          {
            name: {
              $in: policy === 'externalOnly' ? [] : (member.groups ?? []),
            },
          },
        ],
      },
      { session },
    )
    .toArray();
  return {
    groups: groups.map((g) => g.name),
    // Those granted by a mapping, to show where a membership comes from
    external: groups
      .filter((g) => edges.some((e) => e.groupId.equals(g._id)))
      .map((g) => g.name),
    roles: [...new Set<string>(groups.flatMap((g) => g.roles ?? []))],
  };
}
