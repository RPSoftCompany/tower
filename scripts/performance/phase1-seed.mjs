import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

// Creates only fictional data in a new, disposable localhost replica set.
// It refuses to modify a database that already contains any collection.
if (process.env.TOWER_PERF_DISPOSABLE !== '1') throw new Error('Set TOWER_PERF_DISPOSABLE=1');
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongodb');
const { openKeyring } = require('./dist/crypto/keyring.js');
const keys = require('./dist/crypto/keys.js');
const { encryptVariables } = require('./dist/crypto/secrets.js');

const uri = 'mongodb://127.0.0.1:27217/towerPerfDisposable41?replicaSet=rsperf41';
const client = new MongoClient(uri);
await client.connect();
try {
  const db = client.db('towerPerfDisposable41');
  if ((await db.listCollections().toArray()).length) throw new Error('Fixture database is not empty');
  const master = createHash('sha256').update('tower-4.1-disposable-only-fixture').digest();
  try {
    keys.installKeys(await openKeyring(client, db, master));
  } finally {
    master.fill(0);
  }
  const memberId = new ObjectId();
  await db.collection('member').insertOne({ _id: memberId, username: 'synthetic-benchmark-user', type: 'user', display: 'Fictional User' });
  const configs = db.collection('configuration');
  const latest = db.collection('maxConfiguration');
  let batch = [];
  let latestBatch = [];
  const started = Date.now();
  for (let path = 0; path < 2500; path++) {
    const metadata = {
      Environment: ['development', 'staging', 'production'][path % 3],
      Project: `fictional-project-${Math.floor(path / 50)}`,
      Application: `fictional-app-${path % 50}`,
    };
    for (let version = 1; version <= 8; version++) {
      const variables = Array.from({ length: 20 }, (_, i) => ({
        name: `FICTIONAL_SETTING_${i}`,
        type: i < 2 ? 'password' : i % 7 === 0 ? 'number' : 'string',
        value: i < 2 ? `fictional-secret-${path}-${version}-${i}` : i % 7 === 0 ? i + version : `fictional-setting-${path}-${version}-${i}-${'x'.repeat(32)}`,
      }));
      encryptVariables('configuration', metadata, variables);
      const record = {
        _id: new ObjectId(), ...metadata, __metadata: metadata, variables,
        effectiveDate: new Date(Date.UTC(2020, 0, version)), version,
        createdBy: memberId, promoted: version === 8,
        comment: `Synthetic version ${version} for fictional path ${path}`,
      };
      batch.push(record);
      if (version === 8) latestBatch.push({ ...record, _id: new ObjectId() });
    }
    if (batch.length >= 800) {
      await configs.insertMany(batch, { ordered: true });
      batch = [];
    }
    if (latestBatch.length >= 500) {
      await latest.insertMany(latestBatch, { ordered: true });
      latestBatch = [];
    }
  }
  if (batch.length) await configs.insertMany(batch);
  if (latestBatch.length) await latest.insertMany(latestBatch);
  // Mirror the current schema and dynamically generated index shapes for these bases.
  await configs.createIndexes([
    { key: { effectiveDate: -1 } }, { key: { version: -1 } },
    { key: { Environment: 1, Project: 1, Application: 1 } },
    { key: { __metadata: 1, version: 1 }, unique: true },
  ]);
  await latest.createIndexes([
    { key: { effectiveDate: -1 } }, { key: { version: -1 } },
    ...Object.keys({ Environment: 1, Project: 1, Application: 1 }).map((base) => ({ key: { [`__metadata.${base}`]: 1 } })),
  ]);
  await db.collection('perfFixture').insertOne({ _id: 'tower-4.1-phase1', synthetic: true, paths: 2500, versions: 8, variables: 20 });
  console.log(JSON.stringify({ paths: 2500, configurations: await configs.countDocuments(), latest: await latest.countDocuments(), variablesPerConfiguration: 20, passwordVariablesPerConfiguration: 2, seedSeconds: +((Date.now() - started) / 1000).toFixed(1) }));
} finally {
  keys.clearKeys();
  await client.close();
}
