import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import {
  performance,
  PerformanceObserver,
  monitorEventLoopDelay,
} from "node:perf_hooks";

// Diagnostic only. Read-only queries against the local, disposable fixture.
// Requires a built backend and `node --expose-gc`.
const require = createRequire(
  new URL("../../backend/package.json", import.meta.url),
);
const mongoose = require("mongoose");
const {
  masterKeyMaterial,
  verifyKeyring,
  STATE,
  STATE_ID,
} = require("./dist/crypto/keyring.js");
const keys = require("./dist/crypto/keys.js");
const { withoutPasswordValues } = require("./dist/crypto/passwordVariables.js");
const {
  ConfigurationSchema,
} = require("./dist/modules/configurations/configuration.schema.js");
const { MemberSchema } = require("./dist/modules/members/member.schema.js");

const scenario = process.argv[2];
if (!["native", "hydrated", "lean", "stream"].includes(scenario)) {
  throw new Error("Choose native, hydrated, lean or stream");
}
if (process.env.TOWER_PERF_DISPOSABLE !== "1")
  throw new Error("Set TOWER_PERF_DISPOSABLE=1");
if (typeof global.gc !== "function")
  throw new Error("Run with node --expose-gc");

const mongoPort = Number(process.env.TOWER_PERF_MONGO_PORT ?? 27217);
const mongoHost = process.env.TOWER_PERF_MONGO_HOST ?? "127.0.0.1";
const database = process.env.TOWER_PERF_DATABASE ?? "towerPerfDisposable41";
const replicaSet = process.env.TOWER_PERF_REPLICA_SET ?? "rsperf41";
if (!/^towerPerfDisposable41[A-Za-z0-9_-]*$/.test(database))
  throw new Error("Invalid TOWER_PERF_DATABASE");
const uri = `mongodb://${mongoHost}:${mongoPort}/${database}?replicaSet=${replicaSet}`;
const connection = await mongoose
  .createConnection(uri, {
    maxPoolSize: 10,
  })
  .asPromise();
const fixture = await connection.db
  .collection("perfFixture")
  .findOne({ _id: "tower-4.1-phase1" });
if (!fixture?.synthetic) throw new Error("Not the expected synthetic fixture");
const master = createHash("sha256")
  .update("tower-4.1-disposable-only-fixture")
  .digest();
try {
  const state = await connection.db
    .collection(STATE)
    .findOne({ _id: STATE_ID });
  if (!state) throw new Error("No keyring in the selected database");
  const material = masterKeyMaterial(master);
  keys.installKeys(await verifyKeyring(connection.db, material, state));
} finally {
  master.fill(0);
}

connection.model("Member", MemberSchema);
const Configuration = connection.model("Configuration", ConfigurationSchema);
let decryptions = 0;
const realDecrypt = keys.decryptSecret;
keys.decryptSecret = (...args) => {
  decryptions++;
  return realDecrypt(...args);
};

let gcMs = 0;
const gcObserver = new PerformanceObserver((entries) => {
  for (const entry of entries.getEntries()) gcMs += entry.duration;
});
gcObserver.observe({ entryTypes: ["gc"] });
const loopDelay = monitorEventLoopDelay({ resolution: 20 });
loopDelay.enable();

const mib = (bytes) => +(bytes / 1024 / 1024).toFixed(1);
const memory = () => {
  const { rss, heapUsed, heapTotal, external } = process.memoryUsage();
  return {
    rssMiB: mib(rss),
    heapUsedMiB: mib(heapUsed),
    heapTotalMiB: mib(heapTotal),
    externalMiB: mib(external),
  };
};
const stages = [];
const stage = async (name, action) => {
  const before = process.cpuUsage();
  const start = performance.now();
  const result = await action();
  stages.push({
    name,
    wallMs: +(performance.now() - start).toFixed(1),
    cpuMs: +(
      (process.cpuUsage(before).user + process.cpuUsage(before).system) /
      1000
    ).toFixed(1),
    memory: memory(),
    decryptions,
  });
  return result;
};

global.gc();
const baseline = memory();
let records;
let bytes = 0;
let count = 0;
if (scenario === "stream") {
  await stage("native cursor + per-record sanitize and JSON", async () => {
    const cursor = connection.db
      .collection("configuration")
      .find({}, { batchSize: 250 });
    try {
      for await (const record of cursor) {
        const safe = withoutPasswordValues(record);
        bytes += Buffer.byteLength(JSON.stringify(safe));
        count++;
      }
    } finally {
      await cursor.close();
    }
  });
} else {
  records = await stage(
    "query + cursor transfer + decode + hooks + population",
    () => {
      if (scenario === "native") {
        return connection.db
          .collection("configuration")
          .find({}, { batchSize: 250 })
          .toArray();
      }
      const query = Configuration.find({}).populate("createdBy", [
        "username",
        "type",
        "display",
      ]);
      return (scenario === "lean" ? query.lean() : query).exec();
    },
  );
  count = records.length;
  const safe = await stage("response sanitizer", () =>
    withoutPasswordValues(records),
  );
  bytes = await stage("final JSON serialization", () =>
    Buffer.byteLength(JSON.stringify(safe)),
  );
}
await new Promise((resolve) => setTimeout(resolve, 50));
const beforeRelease = memory();
records = undefined;
global.gc();
const afterRelease = memory();
loopDelay.disable();
gcObserver.disconnect();
console.log(
  JSON.stringify(
    {
      scenario,
      count,
      responseMiB: mib(bytes),
      baseline,
      stages,
      beforeRelease,
      afterRelease,
      gcMs: +gcMs.toFixed(1),
      eventLoopDelayP95Ms: +(loopDelay.percentile(95) / 1e6).toFixed(1),
    },
    null,
    2,
  ),
);
keys.decryptSecret = realDecrypt;
await connection.close();
