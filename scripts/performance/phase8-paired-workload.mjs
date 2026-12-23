import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";

if (process.env.TOWER_PERF_DISPOSABLE !== "1")
  throw new Error("Set TOWER_PERF_DISPOSABLE=1");
const database = process.env.TOWER_PERF_DATABASE;
if (!/^towerPerfDisposable41Pair(404|404One|404Two|41)$/.test(database ?? ""))
  throw new Error("Use only a dedicated 4.0.4 or 4.1 pair fixture database");
const origin = process.env.TOWER_PERF_HTTP_ORIGIN;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin ?? ""))
  throw new Error("TOWER_PERF_HTTP_ORIGIN must be a loopback disposable endpoint");
const bearer = process.env.TOWER_PERF_BEARER_TOKEN;
if (!/^[A-Za-z0-9._-]+$/.test(bearer ?? ""))
  throw new Error("Provide a synthetic TOWER_PERF_BEARER_TOKEN");
const externalPid = Number(process.env.TOWER_PERF_EXTERNAL_PID);
if (!Number.isSafeInteger(externalPid) || externalPid < 2)
  throw new Error("Provide the disposable backend host PID");
const concurrency = 3;
const runId = process.env.TOWER_PERF_RUN_ID ?? "acceptance";
if (!/^[A-Za-z0-9_-]{1,32}$/.test(runId))
  throw new Error("TOWER_PERF_RUN_ID must be a short synthetic identifier");
const clockTicksPerSecond = Number(process.env.TOWER_PERF_CLK_TCK ?? 100);
if (!Number.isFinite(clockTicksPerSecond) || clockTicksPerSecond < 1)
  throw new Error("TOWER_PERF_CLK_TCK must be positive");
const scenario = process.env.TOWER_PERF_PAIRED_SCENARIO ?? "all";
if (!["all", "baseline", "downloads", "writes"].includes(scenario))
  throw new Error("TOWER_PERF_PAIRED_SCENARIO must be all, baseline, downloads, or writes");
const v1Path = "/v1/fictional-project-0/staging/fictional-app-1";
const auth = { Authorization: `Bearer ${bearer}`, "Accept-Encoding": "identity" };
const require = createRequire(new URL("../../backend/package.json", import.meta.url));
const { MongoClient } = require("mongodb");
const mongoHost = process.env.TOWER_PERF_MONGO_HOST ?? "127.0.0.1";
const mongoPort = Number(process.env.TOWER_PERF_MONGO_PORT ?? 27219);
const replicaSet = process.env.TOWER_PERF_REPLICA_SET ?? "rsphase8";
const client = new MongoClient(
  `mongodb://${mongoHost}:${mongoPort}/${database}?replicaSet=${replicaSet}`,
);
await client.connect();
let fixture;
let stage = "warmup";
try {
  const db = client.db(database);
  fixture = await db.collection("perfFixture").findOne({ _id: "tower-4.1-phase1" });
  assert.equal(fixture?.synthetic, true);
  assert.equal(await db.collection("configuration").countDocuments(), fixture.paths * fixture.versions);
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
      ...Array.from({ length: 50 }, (_, index) => ["Application", `fictional-app-${index}`]),
    ].map(([base, name]) => ({
      updateOne: {
        filter: { base, name },
        update: {
          $setOnInsert: {
            base,
            name,
            rules: [],
            restrictions: [],
            options: { hasRestrictions: false, templateEnabled: true, forceComment: false },
            template: [false, true, true],
            deleted: false,
          },
        },
        upsert: true,
      },
    })),
  );
} finally {
  await client.close();
}

const percentile = (values, rate) =>
  +[...values].sort((a, b) => a - b)[
    Math.min(values.length - 1, Math.ceil(values.length * rate) - 1)
  ].toFixed(1);
const sample = { rssMiB: 0, peakMiB: 0, cpuTicks: null };
let initialCpuTicks = null;
let done = false;
const sampler = (async () => {
  while (!done) {
    try {
      const status = await readFile(`/proc/${externalPid}/status`, "utf8");
      const get = (name) => Number(new RegExp(`^${name}:\\s+(\\d+) kB`, "m").exec(status)?.[1] ?? 0);
      sample.rssMiB = +(get("VmRSS") / 1024).toFixed(1);
      sample.peakMiB = Math.max(sample.peakMiB, +(get("VmHWM") / 1024).toFixed(1));
      const stat = await readFile(`/proc/${externalPid}/stat`, "utf8");
      const fields = stat.slice(stat.lastIndexOf(")") + 2).trim().split(/\s+/);
      sample.cpuTicks = Number(fields[11]) + Number(fields[12]);
      initialCpuTicks ??= sample.cpuTicks;
    } catch {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
})();
const request = async (path, method = "GET", body) =>
  fetch(`${origin}${path}`, {
    method,
    headers: { ...auth, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const latencies = [];
const failures = [];
const runV1 = async (count) => {
  const start = performance.now();
  for (let i = 0; i < count; i++) {
    const tick = performance.now();
    try {
      const response = await request(v1Path);
      const body = await response.text();
      if (response.status !== 200 || body !== "fictional-project-0|staging|fictional-app-1")
        failures.push(`v1:${response.status}`);
      latencies.push(performance.now() - tick);
    } catch (error) {
      failures.push(`v1:${error?.name ?? "network"}`);
      break;
    }
  }
  return +(performance.now() - start).toFixed(1);
};
const digestResponse = async (response) => {
  const bytes = Buffer.from(await response.arrayBuffer());
  const text = bytes.toString("utf8");
  assert(!text.includes("tv3."), "ciphertext leaked");
  assert(!text.includes("fictional-secret-"), "password leaked");
  const records = JSON.parse(text);
  assert.equal(records.length, fixture.paths * fixture.versions);
  for (const record of records)
    for (const variable of record.variables ?? [])
      if (variable.type === "password") {
        assert(!Object.hasOwn(variable, "value"));
        assert.equal(variable.valueConfigured, true);
      }
  const canonical = (value) => {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === "object")
      return Object.fromEntries(
        Object.keys(value).filter((key) => key !== "valueTag").sort()
          .map((key) => [key, canonical(value[key])]),
      );
    return value;
  };
  return {
    records: records.length,
    bytes: bytes.length,
    digestWithoutApprovedValueTag: createHash("sha256").update(JSON.stringify(canonical(records))).digest("hex"),
  };
};

try {
  for (let i = 0; i < 5; i++) {
    const response = await request(v1Path);
    assert.equal(response.status, 200);
    await response.arrayBuffer();
  }
  const baselineDurationMs = await runV1(30);
  const baseline = {
    requests: latencies.length,
    durationMs: baselineDurationMs,
    p50Ms: percentile(latencies, 0.5),
    p95Ms: percentile(latencies, 0.95),
    p99Ms: percentile(latencies, 0.99),
    throughputPerSecond: +(30 / (baselineDurationMs / 1000)).toFixed(1),
    errors: failures.length,
  };
  if (scenario === "baseline") {
    done = true;
    await sampler;
    console.log(JSON.stringify({ database, scenario, baseline, memory: { lastRssMiB: sample.rssMiB, peakRssMiB: sample.peakMiB }, backendCpuTicks: sample.cpuTicks }, null, 2));
    process.exit(0);
  }

  let equivalence = null;
  let mixed = null;
  if (scenario === "all" || scenario === "downloads") {
    stage = "complete baseline configuration retrieval";
    const list = await request("/configurations");
    assert.equal(list.status, 200);
    equivalence = await digestResponse(list);

    latencies.length = 0;
    failures.length = 0;
    stage = "three concurrent full downloads and /v1";
    const mixedStart = performance.now();
    const downloads = Array.from({ length: concurrency }, async () => {
      try {
        const response = await request("/configurations");
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await digestResponse(response);
      } catch (error) {
        failures.push(`download:${error?.name ?? "network"}`);
        return null;
      }
    });
    const v1Promise = runV1(30);
    const downloadResults = await Promise.all(downloads);
    const v1DurationMs = await v1Promise;
    const mixedDurationMs = +(performance.now() - mixedStart).toFixed(1);
    mixed = {
      v1Requests: latencies.length,
      durationMs: mixedDurationMs,
      p50Ms: latencies.length ? percentile(latencies, 0.5) : null,
      p95Ms: latencies.length ? percentile(latencies, 0.95) : null,
      p99Ms: latencies.length ? percentile(latencies, 0.99) : null,
      throughputPerSecond: +(latencies.length / (v1DurationMs / 1000)).toFixed(1),
      downloadClients: concurrency,
      successfulDownloads: downloadResults.filter(Boolean).length,
      downloadsEquivalent: downloadResults.filter(Boolean).every((x) => x.digestWithoutApprovedValueTag === equivalence.digestWithoutApprovedValueTag),
      errors: failures,
    };
  }

  let writes = null;
  if (scenario === "all" || scenario === "writes") {
    latencies.length = 0;
    failures.length = 0;
    const writeStart = performance.now();
    stage = "twelve concurrent configuration saves and /v1";
    const writeClient = new MongoClient(
      `mongodb://${mongoHost}:${mongoPort}/${database}?replicaSet=${replicaSet}`,
    );
    await writeClient.connect();
    let writePaths;
    try {
      const pathFields = Object.fromEntries(
        ["Environment", "Project", "Application", "version"].map((name) => [name, 1]),
      );
      writePaths = await writeClient.db(database)
        .collection("maxConfiguration")
        .find({ Environment: "staging", Project: "fictional-project-0" }, { projection: pathFields })
        .sort({ _id: 1 })
        .limit(12)
        .toArray();
    } finally {
      await writeClient.close();
    }
    assert.equal(writePaths.length, 12, "write fixture paths are missing");
    const saves = writePaths.map(async (path, index) => {
      try {
        const response = await request("/configurations", "POST", {
          Environment: path.Environment,
          Project: path.Project,
          Application: path.Application,
          basedOnVersion: path.version,
          variables: [{ name: "WRITE_ACCEPTANCE", type: "string", value: `synthetic-${runId}-${index}` }],
        });
      if (response.status !== 201) throw new Error(`HTTP ${response.status}`);
      await response.arrayBuffer();
    } catch (error) {
      failures.push(`save:${error?.name ?? "network"}`);
    }
    });
    const writesV1Promise = runV1(30);
    await Promise.all(saves);
    const writesV1DurationMs = await writesV1Promise;
    const writesDurationMs = +(performance.now() - writeStart).toFixed(1);
    writes = {
      v1Requests: latencies.length,
      durationMs: writesDurationMs,
      p50Ms: latencies.length ? percentile(latencies, 0.5) : null,
      p95Ms: latencies.length ? percentile(latencies, 0.95) : null,
      p99Ms: latencies.length ? percentile(latencies, 0.99) : null,
      throughputPerSecond: +(latencies.length / (writesV1DurationMs / 1000)).toFixed(1),
      concurrentConfigurationSaves: 12,
      errors: failures,
    };
  }
  done = true;
  await sampler;
  const report = {
    database,
    scenario,
    origin,
    returnedConfigurations: equivalence?.records ?? null,
    returnedBytes: equivalence?.bytes ?? null,
    responseDigestWithoutApprovedValueTag: equivalence?.digestWithoutApprovedValueTag ?? null,
    baseline,
    concurrentDownloadsAndV1: mixed,
    concurrentWritesAndV1: writes,
    memory: { lastRssMiB: sample.rssMiB, peakRssMiB: sample.peakMiB },
    backendCpuTicks: sample.cpuTicks,
    backendCpuSeconds: sample.cpuTicks === null || initialCpuTicks === null
      ? null
      : +((sample.cpuTicks - initialCpuTicks) / clockTicksPerSecond).toFixed(3),
    warmupRequests: 5,
    failures: failures.length,
  };
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  done = true;
  await sampler;
  console.error(JSON.stringify({ database, stage, error: error?.name ?? "Error", message: String(error?.message ?? error), lastRssMiB: sample.rssMiB, peakRssMiB: sample.peakMiB, backendCpuTicks: sample.cpuTicks, backendCpuSeconds: sample.cpuTicks === null || initialCpuTicks === null ? null : +((sample.cpuTicks - initialCpuTicks) / clockTicksPerSecond).toFixed(3) }));
  process.exitCode = 1;
}
