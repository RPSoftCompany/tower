import { randomUUID } from 'crypto';
import { mongo } from 'mongoose';

/**
 * Running instances of Tower, so that tower-keys does not change the keyring
 * while one uses it (docs/cryptography-4.0.md, section 9.2). Each instance
 * records itself before it verifies the keyring, and renews the record every
 * 15 seconds; tower-keys refuses to run while a record is younger than 60
 * seconds.
 */

export const INSTANCES = 'instance';
export const HEARTBEAT_MS = 15_000;
export const FRESH_MS = 60_000;

// This instance
export const instanceId = randomUUID();
const startedAt = new Date();

// The revision of the keyring this instance loaded: tower-keys changes it
// with every operation, and an instance with older keys stops
let loadedRevision = 0;
export const setLoadedRevision = (revision: unknown) => {
  loadedRevision = Number(revision ?? 0);
};
export const keyringChanged = (state: any) =>
  !!state?.maintenance || Number(state?.revision ?? 0) !== loadedRevision;

export interface InstanceRecord {
  _id: string;
  startedAt: Date;
  heartbeatAt: Date;
  host?: string;
}

export const recordInstance = (db: mongo.Db, now = new Date()) =>
  db.collection<InstanceRecord>(INSTANCES).updateOne(
    { _id: instanceId },
    {
      $set: { heartbeatAt: now },
      $setOnInsert: {
        startedAt,
        host: `${process.env.HOSTNAME ?? ''}`.slice(0, 100),
      },
    },
    { upsert: true },
  );

export const removeInstance = (db: mongo.Db) =>
  db.collection<InstanceRecord>(INSTANCES).deleteOne({ _id: instanceId });

/**
 * Instances whose last heartbeat is younger than FRESH_MS: they may be
 * running.
 */
export const freshInstances = (db: mongo.Db, now = new Date()) =>
  db
    .collection<InstanceRecord>(INSTANCES)
    .find({ heartbeatAt: { $gt: new Date(now.getTime() - FRESH_MS) } })
    .sort({ heartbeatAt: -1 })
    .toArray();

export const allInstances = (db: mongo.Db) =>
  db
    .collection<InstanceRecord>(INSTANCES)
    .find()
    .sort({ heartbeatAt: -1 })
    .toArray();
