import { createHash } from "node:crypto";
import { createRequire } from "node:module";

// Creates only fictional data in a new, disposable localhost replica set.
// It refuses to modify a database that already contains any collection.
if (process.env.TOWER_PERF_DISPOSABLE !== "1")
  throw new Error("Set TOWER_PERF_DISPOSABLE=1");
const sizeOf = (name, fallback, minimum) => {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < minimum)
    throw new Error(`${name} must be an integer >= ${minimum}`);
  return value;
};
const paths = sizeOf("TOWER_PERF_PATHS", 2500, 3);
const versionsPerPath = sizeOf("TOWER_PERF_VERSIONS", 8, 1);
const variablesPerConfiguration = sizeOf("TOWER_PERF_VARIABLES", 20, 1);
const passwordVariablesPerConfiguration = sizeOf("TOWER_PERF_PASSWORDS", 2, 0);
const selectivePercent = Number(process.env.TOWER_PERF_MATCH_PERCENT ?? 0);
if (
  !Number.isFinite(selectivePercent) ||
  selectivePercent < 0 ||
  selectivePercent > 100
)
  throw new Error("TOWER_PERF_MATCH_PERCENT must be from 0 to 100");
const matchingVariables = sizeOf("TOWER_PERF_MATCHING_VARIABLES", 1, 1);
if (matchingVariables > variablesPerConfiguration)
  throw new Error("TOWER_PERF_MATCHING_VARIABLES exceeds TOWER_PERF_VARIABLES");
const selectivePaths = Math.ceil((paths * selectivePercent) / 100);
const constantContexts = sizeOf("TOWER_PERF_CONSTANT_CONTEXTS", 1, 1);
const typeProfile = process.env.TOWER_PERF_TYPE_PROFILE ?? "default";
if (!["default", "strings", "password-heavy"].includes(typeProfile))
  throw new Error(
    "TOWER_PERF_TYPE_PROFILE must be default, strings or password-heavy",
  );
const actualPasswordsPerConfiguration =
  typeProfile === "password-heavy"
    ? Math.max(
        passwordVariablesPerConfiguration,
        Math.ceil(variablesPerConfiguration * 0.25),
      )
    : passwordVariablesPerConfiguration;
const viewScopePercent =
  process.env.TOWER_PERF_VIEW_VISIBLE_PERCENT === undefined
    ? null
    : Number(process.env.TOWER_PERF_VIEW_VISIBLE_PERCENT);
if (
  viewScopePercent !== null &&
  (!Number.isFinite(viewScopePercent) ||
    viewScopePercent < 0 ||
    viewScopePercent > 100)
)
  throw new Error("TOWER_PERF_VIEW_VISIBLE_PERCENT must be from 0 to 100");
const visibleApps =
  viewScopePercent === null ? 50 : Math.ceil((50 * viewScopePercent) / 100);
if (passwordVariablesPerConfiguration > variablesPerConfiguration)
  throw new Error("TOWER_PERF_PASSWORDS exceeds TOWER_PERF_VARIABLES");
const database = process.env.TOWER_PERF_DATABASE ?? "towerPerfDisposable41";
if (!/^towerPerfDisposable41[A-Za-z0-9_-]*$/.test(database))
  throw new Error(
    "TOWER_PERF_DATABASE must start with towerPerfDisposable41 and contain only letters, digits, _ or -",
  );
const require = createRequire(
  new URL("../../backend/package.json", import.meta.url),
);
const { MongoClient, ObjectId } = require("mongodb");
const { openKeyring } = require("./dist/crypto/keyring.js");
const keys = require("./dist/crypto/keys.js");
const { encryptVariables } = require("./dist/crypto/secrets.js");
const { hashPassword } = require("./dist/crypto/passwords.js");
const fixtureId = (name) =>
  new ObjectId(
    createHash("sha256")
      .update(`tower-perf-fixture:${name}`)
      .digest("hex")
      .slice(0, 24),
  );

const mongoPort = sizeOf("TOWER_PERF_MONGO_PORT", 27217, 1);
const mongoHost = process.env.TOWER_PERF_MONGO_HOST ?? "127.0.0.1";
const replicaSet = process.env.TOWER_PERF_REPLICA_SET ?? "rsperf41";
const uri = `mongodb://${mongoHost}:${mongoPort}/${database}?replicaSet=${replicaSet}`;
const client = new MongoClient(uri);
await client.connect();
try {
  const db = client.db(database);
  if ((await db.listCollections().toArray()).length)
    throw new Error("Fixture database is not empty");
  const master = createHash("sha256")
    .update("tower-4.1-disposable-only-fixture")
    .digest();
  try {
    keys.installKeys(await openKeyring(client, db, master));
  } finally {
    master.fill(0);
  }
  const memberId = fixtureId("admin-member");
  await db
    .collection("member")
    .insertOne({
      _id: memberId,
      username: "synthetic-benchmark-user",
      type: "local",
      display: "Fictional User",
      groups: [],
      blocked: false,
      newUser: false,
      technicalUser: false,
    });
  await db
    .collection("group")
    .insertOne({ name: "fictional-viewers", roles: ["configuration.view"] });
  if (viewScopePercent === null) {
    await db
      .collection("Role")
      .insertOne({ name: "configurationModel.Environment.production.view" });
  } else {
    const hiddenApps = Array.from(
      { length: 50 - visibleApps },
      (_, i) => visibleApps + i,
    );
    if (hiddenApps.length) {
      await db.collection("Role").insertMany(
        hiddenApps.map((app) => ({
          name: `configurationModel.Application.fictional-app-${app}.view`,
        })),
      );
    }
  }
  await db
    .collection("member")
    .insertOne({
      _id: fixtureId("viewer-member"),
      username: "fictional-viewer",
      password: await hashPassword("fictional-benchmark-viewer-password"),
      type: "local",
      display: "Fictional Viewer",
      groups: ["fictional-viewers"],
      blocked: false,
      newUser: false,
      technicalUser: false,
    });
  await db.collection("baseConfiguration").insertMany([
    { name: "Environment", sequenceNumber: 0 },
    { name: "Project", sequenceNumber: 1 },
    { name: "Application", sequenceNumber: 2 },
  ]);
  await db.collection("configurationModel").insertOne({
    base: "Application",
    name: "fictional-app-0",
    rules: [],
    restrictions: [],
    options: {
      hasRestrictions: false,
      templateEnabled: true,
      forceComment: false,
    },
    template: [false, true, true],
    deleted: false,
  });
  const configs = db.collection("configuration");
  const latest = db.collection("maxConfiguration");
  let batch = [];
  let latestBatch = [];
  const started = Date.now();
  for (let path = 0; path < paths; path++) {
    const metadata = {
      Environment:
        path % 100 === 0
          ? ""
          : ["development", "staging", "production"][path % 3],
      Project: `fictional-project-${Math.floor(path / 50)}`,
      Application: `fictional-app-${path % 50}`,
    };
    for (let version = 1; version <= versionsPerPath; version++) {
      const variables = Array.from(
        { length: variablesPerConfiguration },
        (_, i) => {
          const type =
            i < actualPasswordsPerConfiguration
              ? "password"
              : typeProfile === "strings"
                ? "string"
                : i === 4
                  ? "list"
                  : i === 5
                    ? "boolean"
                    : i % 7 === 0
                      ? "number"
                      : "string";
          const value =
            type === "password"
              ? `fictional-secret-${path}-${version}-${i}`
              : type === "list"
                ? ["fictional-a", "fictional-b"]
                : type === "boolean"
                  ? path % 2 === 0
                  : type === "number"
                    ? i + version
                    : i === 2 && path % 100 === 0
                      ? ""
                      : i === 3 && path % 101 === 0
                        ? null
                        : `fictional-setting-${path}-${version}-${i}-${"x".repeat(32)}`;
          return {
            name:
              selectivePercent > 0 &&
              path < selectivePaths &&
              i >= variablesPerConfiguration - matchingVariables
                ? "FICTIONAL_SELECTIVE_SETTING"
                : `FICTIONAL_SETTING_${i}`,
            type,
            value,
          };
        },
      );
      encryptVariables("configuration", metadata, variables);
      const record = {
        _id: fixtureId(`configuration:${path}:${version}`),
        ...metadata,
        __metadata: metadata,
        variables,
        effectiveDate: new Date(Date.UTC(2020, 0, version)),
        version,
        createdBy: memberId,
        promoted: version === versionsPerPath,
        comment: `Synthetic version ${version} for fictional path ${path}`,
      };
      batch.push(record);
      if (version === versionsPerPath)
        latestBatch.push({
          ...record,
          _id: fixtureId(`latest:${path}:${version}`),
        });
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
  for (let context = 0; context < constantContexts; context++) {
    const constantMetadata = {
      Environment: context === 0 ? "" : `fictional-constant-context-${context}`,
    };
    for (let version = 1; version <= 2; version++) {
      const variables = [
        {
          name: "FICTIONAL_CONSTANT",
          type: "string",
          value: version === 1 ? "" : "fictional-default",
        },
        {
          name: "FICTIONAL_CONSTANT_PASSWORD",
          type: "password",
          value: `fictional-constant-secret-${context}-${version}`,
        },
      ];
      encryptVariables("constant", constantMetadata, variables);
      const record = {
        _id: fixtureId(`constant:${context}:${version}`),
        __metadata: constantMetadata,
        ...constantMetadata,
        variables,
        version,
        effectiveDate: new Date(Date.UTC(2020, 0, version)),
        createdBy: memberId,
      };
      await db.collection("constantVariable").insertOne(record);
      if (version === 2)
        await db
          .collection("maxConstantVariable")
          .insertOne({
            ...record,
            _id: fixtureId(`max-constant:${context}:${version}`),
          });
    }
  }
  // Mirror the current schema and dynamically generated index shapes for these bases.
  await configs.createIndexes([
    { key: { effectiveDate: -1 } },
    { key: { version: -1 } },
    { key: { Environment: 1, Project: 1, Application: 1 } },
    { key: { __metadata: 1, version: 1 }, unique: true },
  ]);
  await latest.createIndexes([
    { key: { effectiveDate: -1 } },
    { key: { version: -1 } },
    ...Object.keys({ Environment: 1, Project: 1, Application: 1 }).map(
      (base) => ({ key: { [`__metadata.${base}`]: 1 } }),
    ),
  ]);
  const visibleSelectivePaths = Array.from(
    { length: selectivePaths },
    (_, path) => path,
  ).filter((path) =>
    viewScopePercent === null
      ? path % 100 === 0 || path % 3 !== 2
      : path % 50 < visibleApps,
  ).length;
  await db
    .collection("perfFixture")
    .insertOne({
      _id: "tower-4.1-phase1",
      synthetic: true,
      paths,
      versions: versionsPerPath,
      variables: variablesPerConfiguration,
      passwords: actualPasswordsPerConfiguration,
      selectivityPercent: selectivePercent,
      selectivePaths,
      visibleSelectivePaths,
      matchingVariables,
      constantContexts,
      typeProfile,
      viewScopePercent,
      visibleApps,
    });
  const stats = await db.command({ dbStats: 1, scale: 1 });
  console.log(
    JSON.stringify({
      paths,
      configurations: await configs.countDocuments(),
      latest: await latest.countDocuments(),
      variablesPerConfiguration,
      passwordVariablesPerConfiguration: actualPasswordsPerConfiguration,
      selectivePercent,
      selectivePaths,
      visibleSelectivePaths,
      matchingVariables,
      constantContexts,
      typeProfile,
      viewScopePercent,
      seedSeconds: +((Date.now() - started) / 1000).toFixed(1),
      storageMiB: +(stats.storageSize / 1024 / 1024).toFixed(1),
      indexesMiB: +(stats.indexSize / 1024 / 1024).toFixed(1),
    }),
  );
} finally {
  keys.clearKeys();
  await client.close();
}
