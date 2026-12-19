import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

// Creates only fictional data in a new, disposable localhost replica set.
// It refuses to modify a database that already contains any collection.
if (process.env.TOWER_PERF_DISPOSABLE !== '1') throw new Error('Set TOWER_PERF_DISPOSABLE=1');
const sizeOf = (name, fallback, minimum) => {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < minimum) throw new Error(`${name} must be an integer >= ${minimum}`);
  return value;
};
const paths = sizeOf('TOWER_PERF_PATHS', 2500, 3);
const versionsPerPath = sizeOf('TOWER_PERF_VERSIONS', 8, 1);
const variablesPerConfiguration = sizeOf('TOWER_PERF_VARIABLES', 20, 20);
const passwordVariablesPerConfiguration = sizeOf('TOWER_PERF_PASSWORDS', 2, 0);
if (passwordVariablesPerConfiguration > variablesPerConfiguration) throw new Error('TOWER_PERF_PASSWORDS exceeds TOWER_PERF_VARIABLES');
const database = process.env.TOWER_PERF_DATABASE ?? 'towerPerfDisposable41';
if (!/^towerPerfDisposable41[A-Za-z0-9_-]*$/.test(database)) throw new Error('TOWER_PERF_DATABASE must start with towerPerfDisposable41 and contain only letters, digits, _ or -');
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongodb');
const { openKeyring } = require('./dist/crypto/keyring.js');
const keys = require('./dist/crypto/keys.js');
const { encryptVariables } = require('./dist/crypto/secrets.js');
const { hashPassword } = require('./dist/crypto/passwords.js');

const uri = `mongodb://127.0.0.1:27217/${database}?replicaSet=rsperf41`;
const client = new MongoClient(uri);
await client.connect();
try {
  const db = client.db(database);
  if ((await db.listCollections().toArray()).length) throw new Error('Fixture database is not empty');
  const master = createHash('sha256').update('tower-4.1-disposable-only-fixture').digest();
  try {
    keys.installKeys(await openKeyring(client, db, master));
  } finally {
    master.fill(0);
  }
  const memberId = new ObjectId();
  await db.collection('member').insertOne({ _id: memberId, username: 'synthetic-benchmark-user', type: 'local', display: 'Fictional User', groups: [], blocked: false, newUser: false, technicalUser: false });
  await db.collection('group').insertOne({ name: 'fictional-viewers', roles: ['configuration.view'] });
  await db.collection('Role').insertOne({ name: 'configurationModel.Environment.production.view' });
  await db.collection('member').insertOne({ username: 'fictional-viewer', password: await hashPassword('fictional-benchmark-viewer-password'), type: 'local', display: 'Fictional Viewer', groups: ['fictional-viewers'], blocked: false, newUser: false, technicalUser: false });
  await db.collection('baseConfiguration').insertMany([
    { name: 'Environment', sequenceNumber: 0 },
    { name: 'Project', sequenceNumber: 1 },
    { name: 'Application', sequenceNumber: 2 },
  ]);
  await db.collection('configurationModel').insertOne({
    base: 'Application', name: 'fictional-app-0', rules: [], restrictions: [],
    options: { hasRestrictions: false, templateEnabled: true, forceComment: false },
    template: [false, true, true], deleted: false,
  });
  const configs = db.collection('configuration');
  const latest = db.collection('maxConfiguration');
  let batch = [];
  let latestBatch = [];
  const started = Date.now();
  for (let path = 0; path < paths; path++) {
    const metadata = {
      Environment: path % 100 === 0 ? '' : ['development', 'staging', 'production'][path % 3],
      Project: `fictional-project-${Math.floor(path / 50)}`,
      Application: `fictional-app-${path % 50}`,
    };
    for (let version = 1; version <= versionsPerPath; version++) {
      const variables = Array.from({ length: variablesPerConfiguration }, (_, i) => ({
        name: `FICTIONAL_SETTING_${i}`,
        type: i < passwordVariablesPerConfiguration ? 'password' : i === 4 ? 'list' : i === 5 ? 'boolean' : i % 7 === 0 ? 'number' : 'string',
        value: i < passwordVariablesPerConfiguration ? `fictional-secret-${path}-${version}-${i}`
          : i === 2 && path % 100 === 0 ? ''
          : i === 3 && path % 101 === 0 ? null
          : i === 4 ? ['fictional-a', 'fictional-b']
          : i === 5 ? path % 2 === 0
          : i % 7 === 0 ? i + version
          : `fictional-setting-${path}-${version}-${i}-${'x'.repeat(32)}`,
      }));
      encryptVariables('configuration', metadata, variables);
      const record = {
        _id: new ObjectId(), ...metadata, __metadata: metadata, variables,
        effectiveDate: new Date(Date.UTC(2020, 0, version)), version,
        createdBy: memberId, promoted: version === versionsPerPath,
        comment: `Synthetic version ${version} for fictional path ${path}`,
      };
      batch.push(record);
      if (version === versionsPerPath) latestBatch.push({ ...record, _id: new ObjectId() });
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
  const constantMetadata = { Environment: '' };
  for (let version = 1; version <= 2; version++) {
    const variables = [{ name: 'FICTIONAL_CONSTANT', type: 'string', value: version === 1 ? '' : 'fictional-default' }, { name: 'FICTIONAL_CONSTANT_PASSWORD', type: 'password', value: `fictional-constant-secret-${version}` }];
    encryptVariables('constant', constantMetadata, variables);
    const record = { _id: new ObjectId(), __metadata: constantMetadata, Environment: '', variables, version, effectiveDate: new Date(Date.UTC(2020, 0, version)), createdBy: memberId };
    await db.collection('constantVariable').insertOne(record);
    if (version === 2) await db.collection('maxConstantVariable').insertOne({ ...record, _id: new ObjectId() });
  }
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
  await db.collection('perfFixture').insertOne({ _id: 'tower-4.1-phase1', synthetic: true, paths, versions: versionsPerPath, variables: variablesPerConfiguration, passwords: passwordVariablesPerConfiguration });
  const stats = await db.command({ dbStats: 1, scale: 1 });
  console.log(JSON.stringify({ paths, configurations: await configs.countDocuments(), latest: await latest.countDocuments(), variablesPerConfiguration, passwordVariablesPerConfiguration, seedSeconds: +((Date.now() - started) / 1000).toFixed(1), storageMiB: +(stats.storageSize / 1024 / 1024).toFixed(1), indexesMiB: +(stats.indexSize / 1024 / 1024).toFixed(1) }));
} finally {
  keys.clearKeys();
  await client.close();
}
