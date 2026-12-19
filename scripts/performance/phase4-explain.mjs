import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";

// Compares representative Phase 3 and Phase 4 search pipelines using explain;
// reads only a marked disposable fixture and writes numeric plans under /tmp.
if (process.env.TOWER_PERF_DISPOSABLE !== "1")
  throw new Error("Set TOWER_PERF_DISPOSABLE=1");
const outIndex = process.argv.indexOf("--out");
const outPath = outIndex >= 0 ? process.argv[outIndex + 1] : undefined;
if (!outPath?.startsWith("/tmp/"))
  throw new Error("Provide --out /tmp/phase4-explain.json");
const database = process.env.TOWER_PERF_DATABASE ?? "towerPerfDisposable41";
if (!/^towerPerfDisposable41[A-Za-z0-9_-]*$/.test(database))
  throw new Error("Invalid TOWER_PERF_DATABASE");
const mongoPort = Number(process.env.TOWER_PERF_MONGO_PORT ?? 27217);
const mongoHost = process.env.TOWER_PERF_MONGO_HOST ?? "127.0.0.1";
const replicaSet = process.env.TOWER_PERF_REPLICA_SET ?? "rsperf41";
const require = createRequire(
  new URL("../../backend/package.json", import.meta.url),
);
const { MongoClient } = require("mongodb");
const client = new MongoClient(
  `mongodb://${mongoHost}:${mongoPort}/${database}?replicaSet=${replicaSet}`,
);

const stringValue = {
  $cond: {
    if: { $isArray: "$$variable.value" },
    then: {
      $reduce: {
        input: "$$variable.value",
        initialValue: null,
        in: {
          $cond: {
            if: { $eq: ["$$value", null] },
            then: {
              $convert: {
                input: "$$this",
                to: "string",
                onError: "",
                onNull: "",
              },
            },
            else: {
              $concat: [
                "$$value",
                ",",
                {
                  $convert: {
                    input: "$$this",
                    to: "string",
                    onError: "",
                    onNull: "",
                  },
                },
              ],
            },
          },
        },
      },
    },
    else: {
      $convert: {
        input: "$$variable.value",
        to: "string",
        onError: "",
        onNull: "",
      },
    },
  },
};
const mapValues = {
  $map: {
    input: "$variables",
    as: "variable",
    in: { $mergeObjects: ["$$variable", { stringVariable: stringValue }] },
  },
};
const exactName = "FICTIONAL_SELECTIVE_SETTING";
const oldPipeline = [
  { $match: {} },
  { $addFields: { variables: mapValues } },
  {
    $project: {
      __metadata: "$__metadata",
      variables: {
        $filter: {
          input: "$variables",
          as: "variable",
          cond: { $eq: ["$$variable.name", exactName] },
        },
      },
    },
  },
  { $match: { $expr: { $gt: [{ $size: "$variables" }, 0] } } },
  {
    $addFields: {
      Environment: "$__metadata.Environment",
      Project: "$__metadata.Project",
      Application: "$__metadata.Application",
    },
  },
];
const optimizedPipeline = [
  { $match: {} },
  { $match: { variables: { $elemMatch: { name: exactName } } } },
  {
    $project: {
      __metadata: "$__metadata",
      variables: {
        $filter: {
          input: { $ifNull: ["$variables", []] },
          as: "variable",
          cond: { $eq: ["$$variable.name", exactName] },
        },
      },
    },
  },
  { $match: { $expr: { $gt: [{ $size: "$variables" }, 0] } } },
  {
    $addFields: {
      Environment: "$__metadata.Environment",
      Project: "$__metadata.Project",
      Application: "$__metadata.Application",
    },
  },
];

function executionStats(explain) {
  if (
    explain?.executionStats &&
    Number.isFinite(explain.executionStats.totalDocsExamined)
  )
    return explain.executionStats;
  if (Array.isArray(explain?.stages)) {
    for (const stage of explain.stages) {
      const found = executionStats(stage);
      if (found) return found;
    }
  }
  for (const value of Object.values(explain ?? {})) {
    if (value && typeof value === "object") {
      const found = executionStats(value);
      if (found) return found;
    }
  }
  return undefined;
}

await client.connect();
try {
  const db = client.db(database);
  const fixture = await db
    .collection("perfFixture")
    .findOne({ _id: "tower-4.1-phase1" });
  assert.equal(fixture?.synthetic, true, "not the disposable fixture");
  const collection = db.collection("maxConfiguration");
  const reports = {};
  for (const [label, pipeline] of [
    ["phase3", oldPipeline],
    ["phase4", optimizedPipeline],
  ]) {
    const explain = await collection
      .aggregate(pipeline)
      .explain("executionStats");
    const stats = executionStats(explain);
    assert(stats, "MongoDB execution statistics missing from explain");
    reports[label] = {
      executionTimeMillis: stats.executionTimeMillis,
      totalDocsExamined: stats.totalDocsExamined,
      totalKeysExamined: stats.totalKeysExamined,
      cursorDocumentsReturned: stats.nReturned,
      aggregateDocumentsReturned:
        explain?.stages?.at(-1)?.nReturned ?? stats.nReturned,
      collectionScans: stats.collectionScans,
      indexesUsed: stats.indexesUsed,
    };
  }
  assert.equal(
    reports.phase3.aggregateDocumentsReturned,
    reports.phase4.aggregateDocumentsReturned,
    "pipeline result counts differ",
  );
  assert.equal(
    reports.phase4.aggregateDocumentsReturned,
    fixture.selectivePaths,
    "pipeline output differs from fixture matches",
  );
  await writeFile(
    outPath,
    JSON.stringify(
      {
        fixture: {
          database,
          paths: fixture.paths,
          versionsPerPath: fixture.versions,
          variablesPerConfiguration: fixture.variables,
          selectivityPercent: fixture.selectivityPercent,
          matchingVariables: fixture.matchingVariables,
        },
        mongoVersion: await db
          .admin()
          .command({ buildInfo: 1 })
          .then(({ version }) => version),
        target: "exact variable name",
        reports,
        indexesChanged: false,
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
  console.log(JSON.stringify(reports, null, 2));
} finally {
  await client.close();
}
