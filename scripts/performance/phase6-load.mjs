import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { createRequire } from "node:module";

// Disposable-only HTTP tests for bounded-memory streaming, concurrency,
// backpressure, and disconnect cleanup. This uses synthetic fixture data only.
if (process.env.TOWER_PERF_DISPOSABLE !== "1")
  throw new Error("Set TOWER_PERF_DISPOSABLE=1");
const outIndex = process.argv.indexOf("--out");
const outPath = outIndex >= 0 ? process.argv[outIndex + 1] : undefined;
if (!outPath?.startsWith("/tmp/"))
  throw new Error("Provide --out /tmp/phase6-load.json");
const database = process.env.TOWER_PERF_DATABASE ?? "towerPerfDisposable41";
if (!/^towerPerfDisposable41[A-Za-z0-9_-]*$/.test(database))
  throw new Error("TOWER_PERF_DATABASE must name a disposable benchmark DB");
const mongoHost = process.env.TOWER_PERF_MONGO_HOST ?? "127.0.0.1";
const mongoPort = Number(process.env.TOWER_PERF_MONGO_PORT ?? 27217);
const replicaSet = process.env.TOWER_PERF_REPLICA_SET ?? "rsperf41";
const databaseUrl = `mongodb://${mongoHost}:${mongoPort}/${database}?replicaSet=${replicaSet}`;
const port = Number(process.env.TOWER_PERF_HTTP_PORT ?? 32149);
const concurrency = Number(process.env.TOWER_PERF_LOAD_CONCURRENCY ?? 3);
const slowDelayMs = Number(process.env.TOWER_PERF_SLOW_DELAY_MS ?? 5);
const externalHttp = process.env.TOWER_PERF_EXTERNAL_HTTP === "1";
const externalPid = externalHttp ? Number(process.env.TOWER_PERF_EXTERNAL_PID) : null;
if (
  externalHttp &&
  (!Number.isSafeInteger(externalPid) || externalPid <= 1)
) {
  throw new Error("TOWER_PERF_EXTERNAL_PID must identify the external backend");
}
if (!Number.isInteger(concurrency) || concurrency < 2 || concurrency > 20)
  throw new Error("TOWER_PERF_LOAD_CONCURRENCY must be from 2 to 20");
if (!Number.isInteger(slowDelayMs) || slowDelayMs < 0 || slowDelayMs > 1000)
  throw new Error("TOWER_PERF_SLOW_DELAY_MS must be from 0 to 1000");
const origin = `http://127.0.0.1:${port}`;
const require = createRequire(
  new URL("../../backend/package.json", import.meta.url),
);
const { MongoClient } = require("mongodb");
const mongo = new MongoClient(databaseUrl);
await mongo.connect();
let fixture;
try {
  const db = mongo.db(database);
  fixture = await db
    .collection("perfFixture")
    .findOne({ _id: "tower-4.1-phase1" });
  assert.equal(fixture?.synthetic, true, "not the disposable fixture");
  assert.equal(
    await db.collection("configuration").countDocuments(),
    fixture.paths * fixture.versions,
    "fixture size changed",
  );
  // An isolated fictional endpoint enables /v1 resolution during mixed load.
  await db.collection("restConfiguration").updateOne(
    { url: "{Project}/{Environment}/{Application}" },
    {
      $set: {
        returnType: "plain text",
        template: "{{ Project }}|{{ Environment }}|{{ Application }}",
        sequenceNumber: -100,
      },
    },
    { upsert: true },
  );
  await db.collection("configurationModel").bulkWrite(
    [
      ["Environment", "staging"],
      ["Project", "fictional-project-0"],
      ...Array.from({ length: 50 }, (_, index) => [
        "Application",
        `fictional-app-${index}`,
      ]),
    ].map(([base, name]) => ({
      updateOne: {
        filter: { base, name },
        update: {
          $setOnInsert: {
            base,
            name,
            rules: [],
            restrictions: [],
            options: {
              hasRestrictions: false,
              templateEnabled: true,
              forceComment: false,
            },
            template: [false, true, true],
            deleted: false,
          },
        },
        upsert: true,
      },
    })),
  );
} finally {
  await mongo.close();
}
const bearerToken = process.env.TOWER_PERF_BEARER_TOKEN;
if (bearerToken && !/^[A-Za-z0-9._-]+$/.test(bearerToken))
  throw new Error("TOWER_PERF_BEARER_TOKEN must be a URL-safe synthetic token");
const auth = bearerToken
  ? `Bearer ${bearerToken}`
  : `Basic ${Buffer.from("admin:fictional-benchmark-admin-password").toString("base64")}`;
const master = createHash("sha256")
  .update("tower-4.1-disposable-only-fixture")
  .digest("base64");
const child = externalHttp
  ? null
  : spawn(
  process.execPath,
  [fileURLToPath(new URL("../../backend/dist/main.js", import.meta.url))],
  {
    cwd: "/tmp",
    env: {
      PATH: process.env.PATH,
      NODE_PATH: fileURLToPath(
        new URL("../../backend/node_modules", import.meta.url),
      ),
      NODE_ENV: "development",
      DATABASE_URL: databaseUrl,
      TOWER_MASTER_KEY: master,
      ADMIN_PASSWORD: "fictional-benchmark-admin-password",
      HOST: "127.0.0.1",
      PORT: String(port),
      LOG_LEVEL: '["error"]',
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let childOutput = "";
if (child) {
  for (const stream of [child.stdout, child.stderr])
    stream.on("data", (data) => {
      childOutput = (childOutput + data.toString()).slice(-4000);
    });
}

const readMemory = async (pid) => {
  const status = await readFile(`/proc/${pid}/status`, "utf8");
  const kb = (name) =>
    Number(new RegExp(`^${name}:\\s+(\\d+) kB`, "m").exec(status)?.[1] ?? 0);
  return {
    rssMiB: +(kb("VmRSS") / 1024).toFixed(1),
    peakRssMiB: +(kb("VmHWM") / 1024).toFixed(1),
  };
};
const canonical = (value) => {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .filter((key) => key !== "valueTag")
        .sort()
        .map((key) => [key, canonical(value[key])]),
    );
  }
  return value;
};
const digestOf = (value) =>
  createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
const verifyBody = (raw) => {
  const text = raw.toString("utf8");
  assert(!text.includes("fictional-secret-"), "plaintext secret leaked");
  assert(!text.includes("fictional-constant-secret-"), "constant leaked");
  assert(!text.includes("tv3."), "ciphertext leaked");
  const body = JSON.parse(text);
  assert.equal(body.length, fixture.paths * fixture.versions);
  for (const record of body) {
    for (const variable of record.variables ?? []) {
      if (variable.type === "password") {
        assert(!Object.hasOwn(variable, "value"), "password value leaked");
        assert.equal(variable.valueConfigured, true);
      }
    }
  }
  return { count: body.length, bytes: raw.length, digest: digestOf(body) };
};
const request = (path = "/configurations") =>
  fetch(`${origin}${path}`, {
    headers: { Authorization: auth, "Accept-Encoding": "identity" },
  });
const v1Url = "/v1/fictional-project-0/staging/fictional-app-1";
const collect = async (path = "/configurations") => {
  const start = performance.now();
  const response = await request(path);
  const firstByte = performance.now();
  assert.equal(response.status, 200, `${path} status ${response.status}`);
  const raw = Buffer.from(await response.arrayBuffer());
  return {
    ...verifyBody(raw),
    totalMs: +(performance.now() - start).toFixed(1),
    ttfbMs: +(firstByte - start).toFixed(1),
  };
};
const checkAdminResponse = async (path) => {
  const response = await request(path);
  assert.equal(response.status, 200, `${path} status ${response.status}`);
  const text = await response.text();
  assert(!text.includes("fictional-secret-"), "plaintext secret leaked");
  assert(!text.includes("fictional-constant-secret-"), "constant leaked");
  assert(!text.includes("tv3."), "ciphertext leaked");
  return JSON.parse(text);
};

const sample = { rssMiB: 0, peakRssMiB: 0 };
let stopSampling = false;
const measuredPid = externalHttp ? externalPid : child.pid;
const sampler = (async () => {
  while (!stopSampling) {
    if (child && child.exitCode !== null) break;
    try {
      const current = await readMemory(measuredPid);
      sample.rssMiB = current.rssMiB;
      sample.peakRssMiB = Math.max(sample.peakRssMiB, current.peakRssMiB);
    } catch {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
})();

try {
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (child && child.exitCode !== null)
      throw new Error(`Tower exited: ${childOutput}`);
    try {
      const response = await fetch(`${origin}/configurations/initialized`);
      if (response.ok && (await response.json()) === true) {
        ready = true;
        break;
      }
    } catch {
      /* starting */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!ready) throw new Error(`Tower did not start: ${childOutput}`);

  const readV1 = async () => {
    const response = await fetch(`${origin}${v1Url}`, {
      headers: { Authorization: auth },
    });
    const body = await response.text();
    const matchesExpectedBody =
      body === "fictional-project-0|staging|fictional-app-1";
    assert.equal(response.status, 200, "unloaded /v1 status");
    assert(matchesExpectedBody, "unloaded /v1 response differs");
  };
  await readV1(); // warm the route before timing the unloaded control
  const unloadedV1Latencies = [];
  const unloadedV1Start = performance.now();
  for (let i = 0; i < 30; i++) {
    const tick = performance.now();
    await readV1();
    unloadedV1Latencies.push(performance.now() - tick);
  }
  const unloadedV1DurationMs = performance.now() - unloadedV1Start;

  const baseline = await collect();
  const startMemory = await readMemory(measuredPid);
  const parallelStart = performance.now();
  const parallel = await Promise.all(
    Array.from({ length: concurrency }, () => collect()),
  );
  const parallelDurationMs = +(performance.now() - parallelStart).toFixed(1);
  assert(
    parallel.every(({ digest, count, bytes }) =>
      digest === baseline.digest && count === baseline.count && bytes === baseline.bytes,
    ),
    "concurrent full responses differ",
  );

  const oneDownloadStart = performance.now();
  const oneDownload = collect();
  const oneDownloadV1Latencies = [];
  for (let i = 0; i < 30; i++) {
    const tick = performance.now();
    await readV1();
    oneDownloadV1Latencies.push(performance.now() - tick);
  }
  const oneDownloadResult = await oneDownload;
  assert.equal(oneDownloadResult.digest, baseline.digest);
  const oneDownloadV1DurationMs = performance.now() - oneDownloadStart;

  const mixedStart = performance.now();
  const v1Latencies = [];
  const v1Failures = [];
  let v1Errors = 0;
  const continuousV1 = (async () => {
    for (let i = 0; i < 30; i++) {
      const tick = performance.now();
      const response = await fetch(`${origin}${v1Url}`, {
        headers: { Authorization: auth },
      });
      const body = await response.text();
      if (
        response.status !== 200 ||
        body !== "fictional-project-0|staging|fictional-app-1"
      ) {
        v1Errors++;
        v1Failures.push({
          status: response.status,
          matchesExpectedBody:
            body === "fictional-project-0|staging|fictional-app-1",
        });
      }
      v1Latencies.push(performance.now() - tick);
    }
  })();
  const historyFilter = encodeURIComponent(
    JSON.stringify({
      where: {
        Environment: "staging",
        Project: "fictional-project-0",
        Application: "fictional-app-1",
      },
      order: "version DESC",
    }),
  );
  const mixedAdmin = Promise.all([
    ...Array.from({ length: concurrency }, () => collect()),
    checkAdminResponse(
      "/configurations/findVariable?target=name&match=contains&text=SETTING_17",
    ),
    checkAdminResponse(`/configurations?filter=${historyFilter}`),
    checkAdminResponse("/configurations/paths?q=fictional-project"),
  ]);
  const [, mixedResults] = await Promise.all([
    continuousV1,
    mixedAdmin,
  ]);
  const concurrentDownloads = mixedResults.slice(0, concurrency);
  const [variableSearch, deepHistory, pathSearch] = mixedResults.slice(
    concurrency,
  );
  assert(
    concurrentDownloads.every(
      ({ digest, count, bytes }) =>
        digest === baseline.digest &&
        count === baseline.count &&
        bytes === baseline.bytes,
    ),
    "mixed-load collection downloads differ",
  );
  assert.equal(deepHistory.length, fixture.versions, "history was incomplete");
  const searchVariables =
    (variableSearch.variables ?? []).reduce(
      (total, record) => total + (record.variables?.length ?? 0),
      0,
    ) +
    (variableSearch.constantVariables ?? []).reduce(
      (total, record) => total + (record.variables?.length ?? 0),
      0,
    );
  const mixedDurationMs = +(performance.now() - mixedStart).toFixed(1);

  const slowStart = performance.now();
  const slowResponse = await request();
  assert.equal(slowResponse.status, 200);
  const reader = slowResponse.body.getReader();
  const slowChunks = [];
  let slowBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    slowBytes += value.byteLength;
    slowChunks.push(Buffer.from(value));
    if (slowDelayMs > 0)
      await new Promise((resolve) => setTimeout(resolve, slowDelayMs));
  }
  const slow = verifyBody(Buffer.concat(slowChunks));
  assert.equal(slow.digest, baseline.digest);

  const beforeCursorsClient = new MongoClient(databaseUrl);
  await beforeCursorsClient.connect();
  const cursorsBefore =
    (await beforeCursorsClient.db("admin").command({ serverStatus: 1 })).metrics
      ?.cursor?.open?.total ?? null;
  await beforeCursorsClient.close();
  const abortResponse = await request();
  assert.equal(abortResponse.status, 200);
  const abortReader = abortResponse.body.getReader();
  const firstChunk = await abortReader.read();
  assert(firstChunk.value?.byteLength > 0, "stream did not produce a first chunk");
  await abortReader.cancel("synthetic benchmark disconnect");
  await new Promise((resolve) => setTimeout(resolve, 250));
  const afterCursorsClient = new MongoClient(databaseUrl);
  await afterCursorsClient.connect();
  const cursorsAfter =
    (await afterCursorsClient.db("admin").command({ serverStatus: 1 })).metrics
      ?.cursor?.open?.total ?? null;
  await afterCursorsClient.close();

  // Give cursor close and socket teardown a moment to settle before the
  // steady-state measurement following the interrupted response.
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const afterMemory = await readMemory(measuredPid);
  const percentile = (values, rate) =>
    +[...values].sort((a, b) => a - b)[
      Math.min(values.length - 1, Math.ceil(values.length * rate) - 1)
    ].toFixed(1);
  const sortedV1 = v1Latencies.sort((a, b) => a - b);
  const unloadedV1Sorted = unloadedV1Latencies.sort((a, b) => a - b);
  const oneDownloadV1Sorted = oneDownloadV1Latencies.sort((a, b) => a - b);
  const report = {
    database,
    topology: `MongoDB single-node replica set at ${mongoHost}:${mongoPort}`,
    node: process.version,
    returnedConfigurations: baseline.count,
    responseBytes: baseline.bytes,
    responseDigest: baseline.digest,
    single: baseline,
    concurrent: {
      clients: concurrency,
      parallelDurationMs,
      results: parallel.map(({ totalMs, ttfbMs }) => ({ totalMs, ttfbMs })),
      identicalCompleteResponses: true,
    },
    unloadedV1: {
      requests: unloadedV1Latencies.length,
      durationMs: +unloadedV1DurationMs.toFixed(1),
      throughputPerSecond: +(
        unloadedV1Latencies.length /
        (unloadedV1DurationMs / 1000)
      ).toFixed(1),
      p50Ms: percentile(unloadedV1Sorted, 0.5),
      p95Ms: percentile(unloadedV1Sorted, 0.95),
      p99Ms: percentile(unloadedV1Sorted, 0.99),
    },
    oneLargeDownloadV1: {
      requests: oneDownloadV1Latencies.length,
      durationMs: +oneDownloadV1DurationMs.toFixed(1),
      throughputPerSecond: +(
        oneDownloadV1Latencies.length /
        (oneDownloadV1DurationMs / 1000)
      ).toFixed(1),
      p50Ms: percentile(oneDownloadV1Sorted, 0.5),
      p95Ms: percentile(oneDownloadV1Sorted, 0.95),
      p99Ms: percentile(oneDownloadV1Sorted, 0.99),
      downloadCompleteAndEquivalent: true,
    },
    mixed: {
      durationMs: mixedDurationMs,
      v1Requests: v1Latencies.length,
      v1Errors,
      failures: v1Failures,
      v1P50Ms: percentile(sortedV1, 0.5),
      v1P95Ms: percentile(sortedV1, 0.95),
      v1P99Ms: percentile(sortedV1, 0.99),
      v1ThroughputPerSecond: +(
        v1Latencies.length /
        (mixedDurationMs / 1000)
      ).toFixed(1),
      concurrentLargeDownloads: concurrentDownloads.length,
      downloadsCompleteAndEquivalent: true,
      broadVariableMatchCount: searchVariables,
      deepHistoryRecords: deepHistory.length,
      pathSearchItems: pathSearch.items?.length ?? null,
    },
    slowClient: {
      delayPerChunkMs: slowDelayMs,
      bytes: slowBytes,
      totalMs: +(performance.now() - slowStart).toFixed(1),
      completeAndEquivalent: slow.digest === baseline.digest,
    },
    interruptedClient: {
      cancelledAfterFirstChunk: true,
      openCursorsBefore: cursorsBefore,
      openCursorsAfter: cursorsAfter,
    },
    memory: {
      initialRssMiB: startMemory.rssMiB,
      finalRssMiB: afterMemory.rssMiB,
      sampledPeakRssMiB: sample.peakRssMiB,
    },
  };
  assert.equal(
    v1Errors,
    0,
    `/v1 traffic failed during administrative load: ${JSON.stringify(v1Failures.slice(0, 3))}`,
  );
  if (cursorsBefore !== null && cursorsAfter !== null)
    assert(cursorsAfter <= cursorsBefore + 1, "MongoDB cursor was not cleaned up");
  await writeFile(outPath, JSON.stringify(report, null, 2) + "\n", {
    flag: "wx",
  });
  console.log(JSON.stringify(report, null, 2));
} finally {
  stopSampling = true;
  await sampler;
  if (child) {
    child.kill("SIGTERM");
    await new Promise((resolve) => {
      if (child.exitCode !== null) resolve();
      else child.once("exit", resolve);
    });
  }
}
