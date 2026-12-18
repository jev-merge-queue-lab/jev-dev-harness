import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { TelemetryCollector } from "./telemetry.js";
import type { DecisionUsage } from "./typesafe-client.js";

const context = new AsyncLocalStorage<{ runId?: string; collector?: TelemetryCollector }>();

export function currentDecisionMetrics() {
  return context.getStore()?.collector?.getMetrics();
}

export function measurementPath(runId: string): string {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(runId)) throw new Error("Invalid measurement run ID");
  const dir = process.env.JEV_MEASUREMENT_DIR || path.join(os.homedir(), ".jev-dev", "measurements");
  return path.join(dir, `${runId}.jsonl`);
}

function append(runId: string, record: Record<string, unknown>): void {
  const file = measurementPath(runId);
  if (!fs.existsSync(file)) throw new Error("Begin the measurement run before collecting usage");
  const last = fs.readFileSync(file, "utf8").trim().split("\n").at(-1);
  if (last && JSON.parse(last).kind === "run_finished") throw new Error("Measurement run already finished");
  fs.appendFileSync(file, JSON.stringify({ ...record, runId, timestamp: new Date().toISOString() }) + "\n");
}

export function beginMeasurement(runId: string): string {
  const file = measurementPath(runId);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, kind: "run_started", runId,
    timestamp: new Date().toISOString() }) + "\n", { flag: "wx" });
  return file;
}

export function finishMeasurement(runId: string): string {
  const rows = fs.readFileSync(measurementPath(runId), "utf8").trim().split("\n").map(line => JSON.parse(line));
  const pending = new Set<string>();
  for (const row of rows) {
    if (row.kind === "request_started") pending.add(row.requestId);
    if (row.kind === "request_completed") pending.delete(row.requestId);
  }
  if (pending.size) throw new Error("Wait for pending model calls before finishing measurement");
  append(runId, { kind: "run_finished" });
  return measurementPath(runId);
}

export function withMeasurementRun<T>(runId: string | undefined, action: () => Promise<T>, collector?: TelemetryCollector): Promise<T> {
  if (runId) measurementPath(runId);
  return context.run({ runId, collector }, action);
}

/** MCP counters are request-local. Only explicitly enabled ledgers persist requests. */
export function startUsageMeasurement(provider: string, model: string) {
  const scope = context.getStore();
  const runId = scope?.runId || process.env.JEV_MEASUREMENT_RUN_ID;
  const collector = scope?.collector;
  if (!runId && !collector) return undefined;
  const requestId = runId ? randomUUID() : undefined;
  if (runId) append(runId, { kind: "request_started", requestId, provider, model });
  if (collector) {
    collector.newModelCalls++;
    collector.setProvider(provider);
  }
  return (usage: DecisionUsage | null, resolvedModel = model) => {
    if (collector && usage) {
      collector.decisionModels.add(resolvedModel);
      collector.recordResponse(usage);
    }
    if (runId) append(runId, { kind: "request_completed", requestId, provider, model,
      usage: usage && { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, costUsd: usage.costUsd },
      coverage: "validated_response_only; unreported retries excluded" });
  };
}
