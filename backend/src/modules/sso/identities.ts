import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { ClientSession, Connection, Types } from 'mongoose';
import { check, Provider } from './provider';

/** The provider's username belongs to an account not linked to this identity */
export class UsernameTakenException extends UnauthorizedException {}

interface Identity {
  _id: Types.ObjectId;
  providerId?: string;
  subject?: string;
  review?: boolean;
  legacySubject?: string;
}
export function identities(db: Connection['db']) {
  return db.collection<Identity>('externalIdentity');
}

export async function migrateMembers(
  db: Connection['db'],
  providers: Provider[],
  session: ClientSession,
) {
  const users = await db
    .collection('member')
    .find(
      { type: 'openId' },
      { session, projection: { ssoSubject: 1, technicalUser: 1 } },
    )
    .toArray();
  const counts = new Map<string, number>();
  for (const user of users)
    counts.set(user.ssoSubject, (counts.get(user.ssoSubject) ?? 0) + 1);
  const tokens = db.collection('AccessToken');
  const permanent = await tokens.distinct('userId', { ttl: -1 }, { session });
  const technical = new Set(permanent.map(String));
  const records: Identity[] = [];
  const verified = new Map(
    providers.map((p) => [p._id, [] as Types.ObjectId[]]),
  );
  const review: Types.ObjectId[] = [];
  for (const user of users) {
    const value = typeof user.ssoSubject === 'string' ? user.ssoSubject : '';
    const matches = providers.filter(
      (p) =>
        value.startsWith(p.issuer + '|') && value.length > p.issuer.length + 1,
    );
    const identity: Identity = { _id: user._id };
    if (
      matches.length === 1 &&
      counts.get(value) === 1 &&
      !user.technicalUser &&
      !technical.has(String(user._id))
    ) {
      identity.providerId = matches[0]._id;
      identity.subject = value;
      verified.get(identity.providerId).push(user._id);
    } else {
      identity.review = true;
      if (value) identity.legacySubject = value;
      review.push(user._id);
    }
    records.push(identity);
  }
  if (records.length) await identities(db).insertMany(records, { session });
  // One update per registration, not a scan of all sessions per member.
  for (const [providerId, ids] of verified) {
    if (ids.length)
      await tokens.updateMany(
        { userId: { $in: ids }, ttl: { $gt: 0 } },
        { $set: { providerId } },
        { session },
      );
  }
  // Quarantine browser sessions only. Cut over permanent credentials explicitly.
  if (review.length)
    await tokens.deleteMany(
      { userId: { $in: review }, ttl: { $gt: 0 } },
      { session },
    );
  return review.length;
}

export async function reviewInventory(db: Connection['db']) {
  const rows = await identities(db)
    .find({ review: true }, { projection: { _id: 1 } })
    .toArray();
  const permanent = new Set(
    (await db.collection('AccessToken').distinct('userId', { ttl: -1 })).map(
      String,
    ),
  );
  const members = await db
    .collection('member')
    .find(
      { _id: { $in: rows.map((r) => r._id) }, type: 'openId' },
      { projection: { username: 1, technicalUser: 1 } },
    )
    .toArray();
  return members.map((m) => ({
    memberId: m._id,
    username: m.username,
    technical: !!m.technicalUser,
    permanent: permanent.has(String(m._id)),
  }));
}

// Approval requires the stable subject independently verified in the IdP.
// A successful sign-in with that precise subject is still required.
export async function associate(
  db: Connection['db'],
  p: Provider,
  memberId: string,
  sub: string,
  session: ClientSession,
) {
  check(
    p.enabled &&
      typeof memberId === 'string' &&
      /^[a-f\d]{24}$/i.test(memberId) &&
      typeof sub === 'string' &&
      sub.trim(),
  );
  const _id = new Types.ObjectId(memberId);
  const member = await db.collection('member').findOne(
    {
      _id,
      type: 'openId',
      technicalUser: { $ne: true },
      isAdmin: { $ne: true },
    },
    { session },
  );
  if (
    !member ||
    (await db
      .collection('AccessToken')
      .findOne({ userId: _id, ttl: -1 }, { session }))
  )
    throw new ConflictException();
  const subject = p.issuer + '|' + sub;
  const updated = await identities(db).replaceOne(
    { _id, review: true },
    { subject, providerId: p._id },
    { session },
  );
  if (!updated.matchedCount) throw new ConflictException();
  await db
    .collection('member')
    .updateOne({ _id }, { $set: { ssoSubject: subject } }, { session });
}

export async function identityForLogin(
  db: Connection['db'],
  providerId: string,
  subject: string,
  session: ClientSession,
) {
  const store = identities(db);
  const found = await store.findOne({ providerId, subject }, { session });
  if (found) return found._id;
  if (
    await store.findOne({ legacySubject: subject, review: true }, { session })
  )
    throw new UnauthorizedException();
  return null;
}
