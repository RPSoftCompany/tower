/* Numeric-only process monitor for disposable Phase 6 benchmarks. */
const fs = require("node:fs");
const { monitorEventLoopDelay, PerformanceObserver } = require("node:perf_hooks");

const output = process.env.TOWER_PERF_MONITOR_OUT;
if (!output?.startsWith("/tmp/")) {
  throw new Error("TOWER_PERF_MONITOR_OUT must be under /tmp");
}

const eventLoop = monitorEventLoopDelay({ resolution: 20 });
eventLoop.enable();
const startedAt = process.hrtime.bigint();
const cpuStarted = process.cpuUsage();
const gc = { count: 0, durationMs: 0, byKind: {} };
const peak = {
  rssBytes: 0,
  heapUsedBytes: 0,
  heapTotalBytes: 0,
  externalBytes: 0,
};
let samples = 0;
const sample = () => {
  const memory = process.memoryUsage();
  samples++;
  peak.rssBytes = Math.max(peak.rssBytes, memory.rss);
  peak.heapUsedBytes = Math.max(peak.heapUsedBytes, memory.heapUsed);
  peak.heapTotalBytes = Math.max(peak.heapTotalBytes, memory.heapTotal);
  peak.externalBytes = Math.max(peak.externalBytes, memory.external);
};
sample();
const timer = setInterval(sample, 25);
timer.unref();
const observer = new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) {
    gc.count++;
    gc.durationMs += entry.duration;
    const kind = `${entry.detail?.kind ?? "unknown"}`;
    gc.byKind[kind] = (gc.byKind[kind] ?? 0) + 1;
  }
});
observer.observe({ entryTypes: ["gc"] });

process.once("exit", () => {
  sample();
  clearInterval(timer);
  observer.disconnect();
  eventLoop.disable();
  const cpu = process.cpuUsage(cpuStarted);
  const ms = (ns) => (Number(ns) / 1e6) || 0;
  const result = {
    durationMs: Number((Number(process.hrtime.bigint() - startedAt) / 1e6).toFixed(1)),
    sampleIntervalMs: 25,
    memorySampleCount: samples,
    peakRssMiB: +(peak.rssBytes / 1024 / 1024).toFixed(1),
    peakHeapUsedMiB: +(peak.heapUsedBytes / 1024 / 1024).toFixed(1),
    peakHeapTotalMiB: +(peak.heapTotalBytes / 1024 / 1024).toFixed(1),
    peakExternalMiB: +(peak.externalBytes / 1024 / 1024).toFixed(1),
    finalMemory: Object.fromEntries(
      Object.entries(process.memoryUsage()).map(([key, value]) => [
        key,
        +(value / 1024 / 1024).toFixed(1),
      ]),
    ),
    cpuMs: +((cpu.user + cpu.system) / 1000).toFixed(1),
    gc: { count: gc.count, durationMs: +gc.durationMs.toFixed(1), byKind: gc.byKind },
    eventLoopDelayMs: {
      p50: +ms(eventLoop.percentile(50)).toFixed(2),
      p95: +ms(eventLoop.percentile(95)).toFixed(2),
      p99: +ms(eventLoop.percentile(99)).toFixed(2),
      max: +ms(eventLoop.max).toFixed(2),
    },
  };
  fs.writeFileSync(output, `${JSON.stringify(result, null, 2)}\n`, {
    flag: "wx",
    mode: 0o600,
  });
});
