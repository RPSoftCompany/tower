import { Connection, Types } from 'mongoose';
import { identities } from './identities';
import { mappings } from './mappings';
import { Provider } from './provider';

interface Latest {
  at: Date;
  mappings: { id: string; groupId: Types.ObjectId; externalId: string }[];
}

// What an administrator sees about an external account. Display only: the
// permissions of its sessions come from effective(), never from here.
export async function externalAccess(
  db: Connection['db'],
  memberId: Types.ObjectId,
) {
  const identity = await identities(db).findOne({ _id: memberId });
  const p = identity?.providerId
    ? await db
        .collection<Provider>('authenticationProvider')
        .findOne(
          { _id: identity.providerId, schemaVersion: 1 },
          { projection: { type: 1, enabled: 1, configuration: 1 } },
        )
    : null;
  const latest = (identity as { latest?: Latest } | null)?.latest;
  const resolved = latest?.mappings ?? [];
  const current = new Map(
    (
      await mappings(db)
        .find(
          { _id: { $in: resolved.map((m) => m.id) } },
          { projection: { grant: 0 } },
        )
        .toArray()
    ).map((m) => [m._id, m]),
  );
  const names = new Map(
    (
      await db
        .collection('group')
        .find(
          { _id: { $in: resolved.map((m) => m.groupId) } },
          { projection: { name: 1 } },
        )
        .toArray()
    ).map((g) => [String(g._id), g.name as string]),
  );
  return {
    review: !!identity?.review,
    provider: p && {
      id: p._id,
      name: p.configuration.name,
      type: p.type,
      enabled: p.enabled,
      source: p.configuration.membership?.source ?? null,
      policy: p.configuration.membership?.policy ?? null,
    },
    // The last successful lookup, or null when there has never been one
    latest: latest
      ? {
          at: latest.at,
          memberships: resolved.map((m) => {
            const mapping = current.get(m.id);
            const groupName = names.get(String(m.groupId)) ?? null;
            return {
              mappingId: m.id,
              externalId: m.externalId,
              displayName: mapping?.displayName,
              groupId: m.groupId,
              groupName,
              status: !mapping
                ? 'mappingRemoved'
                : !mapping.groupId.equals(m.groupId) ||
                    mapping.externalId !== m.externalId
                  ? 'mappingChanged'
                  : groupName === null
                    ? 'groupDeleted'
                    : 'current',
            };
          }),
        }
      : null,
  };
}
