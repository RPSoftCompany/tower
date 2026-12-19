import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { createRequire } from "node:module";

// Runs the built Tower backend only against the seeded disposable localhost DB.
// Captures hashes and performance numbers, never response bodies or credentials.
if (process.env.TOWER_PERF_DISPOSABLE !== "1")
  throw new Error("Set TOWER_PERF_DISPOSABLE=1");
const outIndex = process.argv.indexOf("--out");
const compareIndex = process.argv.indexOf("--compare");
const entryIndex = process.argv.indexOf("--entry");
const searchOnly = process.argv.includes("--search-only");
const selectivityOnly = process.argv.includes("--selectivity-only");
const collectionOnly = process.argv.includes("--collection-only");
const outPath = outIndex >= 0 ? process.argv[outIndex + 1] : undefined;
const comparePath =
  compareIndex >= 0 ? process.argv[compareIndex + 1] : undefined;
const selectedEntry =
  entryIndex >= 0 ? process.argv[entryIndex + 1] : undefined;
const database = process.env.TOWER_PERF_DATABASE ?? "towerPerfDisposable41";
if (!/^towerPerfDisposable41[A-Za-z0-9_-]*$/.test(database))
  throw new Error(
    "TOWER_PERF_DATABASE must start with towerPerfDisposable41 and contain only letters, digits, _ or -",
  );
if (!outPath) throw new Error("Provide --out /tmp/phase2-result.json");
if (
  !outPath.startsWith("/tmp/") ||
  (comparePath && !comparePath.startsWith("/tmp/"))
) {
  throw new Error("Benchmark result paths must be under /tmp");
}
const port = Number(process.env.TOWER_PERF_HTTP_PORT ?? 32141);
if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
  throw new Error("Invalid TOWER_PERF_HTTP_PORT");
const origin = `http://127.0.0.1:${port}`;
const externalHttp = process.env.TOWER_PERF_EXTERNAL_HTTP === "1";
const externalPid = externalHttp ? Number(process.env.TOWER_PERF_EXTERNAL_PID) : null;
if (
  externalHttp &&
  (!Number.isSafeInteger(externalPid) || externalPid <= 1)
) {
  throw new Error("TOWER_PERF_EXTERNAL_PID must identify the external backend");
}
const mongoPort = Number(process.env.TOWER_PERF_MONGO_PORT ?? 27217);
if (!Number.isSafeInteger(mongoPort) || mongoPort < 1 || mongoPort > 65535)
  throw new Error("Invalid TOWER_PERF_MONGO_PORT");
const replicaSet = process.env.TOWER_PERF_REPLICA_SET ?? "rsperf41";
const mongoHost = process.env.TOWER_PERF_MONGO_HOST ?? "127.0.0.1";
const databaseUrl = `mongodb://${mongoHost}:${mongoPort}/${database}?replicaSet=${replicaSet}`;
const require = createRequire(
  new URL("../../backend/package.json", import.meta.url),
);
const { MongoClient } = require("mongodb");
const mongo = new MongoClient(databaseUrl);
await mongo.connect();
let disk;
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
  const stats = await db.command({ dbStats: 1, scale: 1 });
  disk = {
    dataMiB: +(stats.storageSize / 1024 / 1024).toFixed(1),
    indexesMiB: +(stats.indexSize / 1024 / 1024).toFixed(1),
  };
} finally {
  await mongo.close();
}
const master = createHash("sha256")
  .update("tower-4.1-disposable-only-fixture")
  .digest("base64");
const entry =
  selectedEntry ??
  fileURLToPath(new URL("../../backend/dist/main.js", import.meta.url));
const monitorOutput = process.env.TOWER_PERF_MONITOR_OUT;
if (monitorOutput && !monitorOutput.startsWith("/tmp/"))
  throw new Error("TOWER_PERF_MONITOR_OUT must be under /tmp");
const monitorModule = fileURLToPath(
  new URL("./phase6-monitor.cjs", import.meta.url),
);
if (
  selectedEntry &&
  ![
    "/tmp/tower-4.1-before/backend/dist/main.js",
    "/tmp/tower-phase8-404/backend/dist/main.js",
    "/tmp/tower-phase4-baseline/backend/dist/main.js",
    "/tmp/tower-phase3-baseline/backend/dist/main.js",
  ].includes(selectedEntry)
) {
  throw new Error(
    "Only a documented disposable baseline checkout can be used as an alternate entry",
  );
}
const auth = `Basic ${Buffer.from("admin:fictional-benchmark-admin-password").toString("base64")}`;
const viewerAuth = `Basic ${Buffer.from("fictional-viewer:fictional-benchmark-viewer-password").toString("base64")}`;
const scenarios = [
  {
    name: "count",
    path: "/configurations/count",
    expected: "number",
    repeats: 7,
  },
  {
    name: "latest",
    path:
      "/configurations?filter=" +
      encodeURIComponent(
        JSON.stringify({
          where: {
            Environment: "production",
            Project: "fictional-project-0",
            Application: "fictional-app-2",
          },
          order: "version DESC",
          limit: 1,
        }),
      ),
    expected: 1,
    repeats: 7,
  },
  {
    name: "history",
    path:
      "/configurations?filter=" +
      encodeURIComponent(
        JSON.stringify({
          where: {
            Environment: "production",
            Project: "fictional-project-0",
            Application: "fictional-app-2",
          },
          order: "version DESC",
        }),
      ),
    expected: fixture.versions,
    repeats: 7,
  },
  {
    name: "variable-name",
    path: "/configurations/findVariable?target=name&match=exact&text=FICTIONAL_SETTING_17",
    expected: "search",
    repeats: 5,
  },
  ...(fixture.selectivityPercent > 0
    ? [
        {
          name: "variable-selectivity",
          path: "/configurations/findVariable?target=name&match=exact&text=FICTIONAL_SELECTIVE_SETTING",
          expected: "selective-search",
          repeats: 7,
        },
        {
          name: "variable-selectivity-viewer",
          path: "/configurations/findVariable?target=name&match=exact&text=FICTIONAL_SELECTIVE_SETTING",
          expected: "viewer-selective-search",
          auth: viewerAuth,
          repeats: 7,
        },
      ]
    : []),
  {
    name: "variable-name-contains",
    path: "/configurations/findVariable?target=name&match=contains&text=SETTING_17",
    expected: "search",
    repeats: 5,
  },
  {
    name: "variable-name-regex",
    path: "/configurations/findVariable?target=name&match=regex&text=%5EFICTIONAL_SETTING_17%24",
    expected: "search",
    repeats: 5,
  },
  {
    name: "variable-type",
    path: "/configurations/findVariable?target=type&match=exact&text=string",
    expected: "search",
    repeats: 5,
  },
  {
    name: "variable-value-contains",
    path: `/configurations/findVariable?target=value&match=contains&text=${encodeURIComponent(`fictional-setting-0-${fixture.versions}-17`)}`,
    expected: "search",
    repeats: 5,
  },
  {
    name: "variable-value-exact",
    path: `/configurations/findVariable?target=value&match=exact&text=${encodeURIComponent(`fictional-setting-0-${fixture.versions}-17-${"x".repeat(32)}`)}`,
    expected: "search",
    repeats: 5,
  },
  {
    name: "variable-password-hmac",
    method: "POST",
    path: "/configurations/findPassword",
    body: { password: `fictional-secret-0-${fixture.versions}-0` },
    expected: "search",
    repeats: 5,
  },
  { name: "constants", path: "/constantVariables", expected: 2, repeats: 5 },
  {
    name: "viewer-count",
    path: "/configurations/count",
    expected: "viewer-count",
    auth: viewerAuth,
    repeats: 5,
  },
  {
    name: "viewer-all",
    path: "/configurations",
    expected: "viewer",
    auth: viewerAuth,
    repeats: 3,
  },
  {
    name: "all",
    path: "/configurations",
    expected: fixture.paths * fixture.versions,
    repeats: 5,
  },
];
let selectedScenarios = searchOnly
  ? scenarios.filter(({ name }) => name.startsWith("variable-"))
  : scenarios;
if (selectivityOnly) {
  selectedScenarios = selectedScenarios.filter(({ name }) =>
    name.startsWith("variable-selectivity"),
  );
}
if (collectionOnly) {
  selectedScenarios = selectedScenarios.filter(({ name }) => name === "all");
}
const repeatOverride = process.env.TOWER_PERF_REPEATS;
if (repeatOverride !== undefined) {
  const repeats = Number(repeatOverride);
  if (!Number.isSafeInteger(repeats) || repeats < 5 || repeats > 100)
    throw new Error("TOWER_PERF_REPEATS must be an integer from 5 to 100");
  selectedScenarios = selectedScenarios.map((scenario) => ({
    ...scenario,
    repeats,
  }));
}
if (selectedScenarios.length === 0)
  throw new Error("No benchmark scenarios were selected");

const canonical = (value) => {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object") {
    // Phase 3 intentionally removes the old transient password comparison
    // tags. Ignore that approved field delta when checking every other
    // response field for semantic equivalence with the Phase 2 baseline.
    return Object.fromEntries(
      Object.keys(value)
        .filter((key) => key !== "valueTag")
        .sort()
        .map((key) => [key, canonical(value[key])]),
    );
  }
  return value;
};
const pct = (values, percentile) =>
  values[
    Math.min(values.length - 1, Math.ceil(values.length * percentile) - 1)
  ];
const mib = (bytes) => +(bytes / 1024 / 1024).toFixed(1);
const proc = async (pid) => {
  const [status, stat] = await Promise.all([
    readFile(`/proc/${pid}/status`, "utf8"),
    readFile(`/proc/${pid}/stat`, "utf8"),
  ]);
  const kb = (name) =>
    Number(new RegExp(`^${name}:\\s+(\\d+) kB`, "m").exec(status)?.[1] ?? 0);
  const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
  return {
    rssMiB: mib(kb("VmRSS") * 1024),
    peakRssMiB: mib(kb("VmHWM") * 1024),
    cpuTicks: Number(fields[11]) + Number(fields[12]),
  };
};
const safeResponse = (raw) => {
  const text = raw.toString("utf8");
  assert(!text.includes("fictional-secret-"), "plaintext secret leaked");
  assert(
    !text.includes("fictional-constant-secret-"),
    "constant plaintext secret leaked",
  );
  assert(!text.includes("tv3."), "ciphertext leaked");
  assert(
    !text.includes("fictional-benchmark-admin-password"),
    "credential leaked",
  );
  const body = JSON.parse(text);
  const walk = (value) => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (value === null || typeof value !== "object") return;
    if (value.type === "password" && typeof value.name === "string") {
      assert(!Object.hasOwn(value, "value"), "password value leaked");
      assert.equal(value.valueConfigured, true);
    }
    for (const nested of Object.values(value)) walk(nested);
  };
  walk(body);
  return body;
};

const child = externalHttp
  ? null
  : spawn(process.execPath, [entry], {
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
    ...(monitorOutput
      ? {
          NODE_OPTIONS: `--require=${monitorModule}`,
          TOWER_PERF_MONITOR_OUT: monitorOutput,
        }
      : {}),
  },
  stdio: ["ignore", "pipe", "pipe"],
  });
let childOutput = "";
if (child) {
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (data) => {
      childOutput = (childOutput + data.toString()).slice(-4000);
    });
  }
}
try {
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (child?.exitCode !== null && child !== null)
      throw new Error(`Backend exited: ${childOutput}`);
    try {
      const response = await fetch(`${origin}/configurations/initialized`);
      if (response.ok && (await response.json()) === true) {
        ready = true;
        break;
      }
    } catch {
      /* still starting */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!ready) throw new Error(`Backend did not start: ${childOutput}`);
  const measuredPid = externalHttp ? externalPid : child.pid;
  const initial = await proc(measuredPid);
  const results = {};
  for (const scenario of selectedScenarios) {
    const samples = [];
    for (let iteration = -1; iteration < scenario.repeats; iteration++) {
      const start = performance.now();
      const response = await fetch(`${origin}${scenario.path}`, {
        method: scenario.method ?? "GET",
        headers: {
          Authorization: scenario.auth ?? auth,
          "Accept-Encoding": "identity",
          ...(scenario.body ? { "Content-Type": "application/json" } : {}),
        },
        ...(scenario.body ? { body: JSON.stringify(scenario.body) } : {}),
      });
      const firstByte = performance.now();
      assert.equal(
        response.status,
        200,
        `${scenario.name}: ${response.status}`,
      );
      const raw = Buffer.from(await response.arrayBuffer());
      const done = performance.now();
      const body = safeResponse(raw);
      const count = Array.isArray(body)
        ? body.length
        : ["search", "selective-search", "viewer-selective-search"].includes(
              scenario.expected,
            )
          ? (body.variables?.length ?? -1) +
            (body.constantVariables?.length ?? -1)
          : body;
      if (typeof scenario.expected === "number")
        assert.equal(count, scenario.expected, `${scenario.name} count`);
      if (scenario.expected === "number") assert.equal(typeof body, "number");
      if (
        ["selective-search", "viewer-selective-search"].includes(
          scenario.expected,
        )
      ) {
        const expectedContexts =
          scenario.expected === "selective-search"
            ? fixture.selectivePaths
            : fixture.visibleSelectivePaths;
        assert.equal(count, expectedContexts, "selective match context count");
        const matchedVariables =
          body.variables.reduce(
            (total, record) => total + record.variables.length,
            0,
          ) +
          body.constantVariables.reduce(
            (total, record) => total + record.variables.length,
            0,
          );
        assert.equal(
          matchedVariables,
          expectedContexts * fixture.matchingVariables,
          "selective variable count",
        );
        if (scenario.expected === "viewer-selective-search") {
          if (
            fixture.viewScopePercent === null ||
            fixture.viewScopePercent === undefined
          ) {
            assert(
              body.variables.every(
                (record) => record.Environment !== "production",
              ),
              "restricted hierarchy value leaked through search",
            );
          } else {
            assert(
              body.variables.every(
                (record) =>
                  Number(record.Application.split("-").at(-1)) <
                  fixture.visibleApps,
              ),
              "restricted application leaked through search",
            );
          }
        }
      }
      if (scenario.name === "count")
        assert.equal(count, fixture.paths * fixture.versions);
      if (scenario.expected === "viewer-count")
        assert(
          count > 0 && count < fixture.paths * fixture.versions,
          "viewer count leaks restricted paths",
        );
      if (scenario.expected === "viewer") {
        assert(
          count > 0 && count < fixture.paths * fixture.versions,
          "viewer results leak restricted paths",
        );
        assert(
          body.every((record) => record.Environment !== "production"),
          "restricted hierarchy value leaked",
        );
      }
      const digest = createHash("sha256")
        .update(JSON.stringify(canonical(body)))
        .digest("hex");
      const variableCount = [
        "search",
        "selective-search",
        "viewer-selective-search",
      ].includes(scenario.expected)
        ? body.variables.reduce(
            (total, record) => total + record.variables.length,
            0,
          ) +
          body.constantVariables.reduce(
            (total, record) => total + record.variables.length,
            0,
          )
        : undefined;
      if (iteration >= 0)
        samples.push({
          totalMs: +(done - start).toFixed(1),
          ttfbMs: +(firstByte - start).toFixed(1),
          bytes: raw.length,
          count,
          variableCount,
          digest,
        });
    }
    const duration = samples
      .map((sample) => sample.totalMs)
      .sort((a, b) => a - b);
    const timeToFirstByte = samples
      .map((sample) => sample.ttfbMs)
      .sort((a, b) => a - b);
    assert(
      samples.every((sample) => sample.digest === samples[0].digest),
      `${scenario.name} response changed between repeats`,
    );
    results[scenario.name] = {
      count: samples[0].count,
      variableCount: samples[0].variableCount,
      bytes: samples[0].bytes,
      digest: samples[0].digest,
      p50Ms: pct(duration, 0.5),
      p95Ms: pct(duration, 0.95),
      p99Ms: pct(duration, 0.99),
      ttfbP50Ms: pct(timeToFirstByte, 0.5),
      ttfbP95Ms: pct(timeToFirstByte, 0.95),
      ttfbP99Ms: pct(timeToFirstByte, 0.99),
      samples: samples.map(({ totalMs, ttfbMs }) => ({ totalMs, ttfbMs })),
    };
  }
  if (
    selectedScenarios.some(({ name }) => name === "viewer-count") &&
    selectedScenarios.some(({ name }) => name === "viewer-all")
  ) {
    assert.equal(
      results["viewer-count"].count,
      results["viewer-all"].count,
      "authorized count differs from visible records",
    );
  }
  const final = await proc(measuredPid);
  const result = {
    fixture: {
      database,
      paths: fixture.paths,
      versionsPerPath: fixture.versions,
      variablesPerConfiguration: fixture.variables,
      passwordsPerConfiguration: fixture.passwords,
      selectivityPercent: fixture.selectivityPercent,
      matchingVariablesPerConfiguration: fixture.matchingVariables,
      constantContexts: fixture.constantContexts,
      typeProfile: fixture.typeProfile,
      viewerVisiblePercent: fixture.viewScopePercent,
    },
    topology: `MongoDB single-node replica set at ${mongoHost}:${mongoPort}`,
    node: process.version,
    compression: "identity",
    authentication: "Basic admin",
    concurrency: 1,
    disk,
    initialRssMiB: initial.rssMiB,
    finalRssMiB: final.rssMiB,
    peakRssMiB: final.peakRssMiB,
    processCpuSeconds: +((final.cpuTicks - initial.cpuTicks) / 100).toFixed(2),
    backendExecution: externalHttp ? "external isolated backend" : "spawned backend",
    equivalenceNormalization: "ignores removed valueTag only",
    results,
  };
  if (comparePath) {
    const before = JSON.parse(await readFile(comparePath, "utf8"));
    for (const [name, after] of Object.entries(results)) {
      const prior = before.results[name];
      assert.deepEqual(
        { count: after.count, digest: after.digest },
        { count: prior.count, digest: prior.digest },
        `${name} response equivalence`,
      );
    }
    result.equivalentTo = comparePath;
  }
  await writeFile(outPath, JSON.stringify(result, null, 2) + "\n", {
    flag: "wx",
  });
  console.log(JSON.stringify(result, null, 2));
} finally {
  if (child) {
    child.kill("SIGTERM");
    await new Promise((resolve) => {
      if (child.exitCode !== null) resolve();
      else child.once("exit", resolve);
    });
  }
}
