import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { normalizeAgentUsage, importAgentUsage, exportAgentUsage, parseAgentUsage } from "../../src/shared/agent-usage.js";
import { compareUsageRuns } from "../../src/shared/usage-comparison.js";
import { parseAgentCapture } from "../../src/shared/agent-collection.js";
import { recordTelemetryEvent, getTelemetrySummary, TelemetryCollector } from "../../src/shared/telemetry.js";
import { createCli } from "../../src/cli/index.js";
import { efficiencyStatus } from "../../src/cli/usage-status.js";
import { createMcpServer } from "../../src/mcp/server.js";
import { CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import * as updates from "../../src/shared/update-checker.js";

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "jev-agent-usage-")); vi.stubEnv("JEV_TELEMETRY_FILE", path.join(dir, "telemetry")); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); fs.rmSync(dir, { recursive: true, force: true }); });
const write = (name: string, value: unknown) => { const file = path.join(dir, name); fs.writeFileSync(file, JSON.stringify(value)); return file; };
const run = (sessionId = "base", harness = "cursor", input = 100) => ({
  schemaVersion: 1, kind: "agent_usage", status: "completed", coverage: "complete", includesJevUsage: false,
  sessionId, turnId: "task", harness, initialRevision: "abc123", model: "same-model", effort: "high",
  startedAt: "2026-09-30T10:00:00Z", endedAt: "2026-09-30T10:01:00Z", jevCallsObserved: sessionId !== "base",
  secret: "PRIVATE KEY", events: [{ requestId: sessionId, provider: "actual-provider", format: "openai-chat",
    usage: { prompt_tokens: input, completion_tokens: 20, total_tokens: input + 20, secret: "PRIVATE PROMPT" } }],
});
function pair(harness: string) {
  for (const id of ["base", "jev"]) {
    write(`${id}.json`, run(id, harness, id === "base" ? 100 : 60));
    write(`${id}-validation.json`, { taskId: "task", criterionId: "same-tests", passed: true,
      runIds: [`${id}:task`], evidenceReference: "validation-log" });
  }
  const manifest = { schemaVersion: 1, taskId: "task", initialRevision: "abc123", environmentId: "same-environment",
    allRelatedSessionsIncluded: true,
    baseline: { rollouts: [{ path: "base.json", format: "agent_usage_v1" }], jevDisabled: true, validationReceipt: "base-validation.json" },
    withJev: { rollouts: [{ path: "jev.json", format: "agent_usage_v1" }], validationReceipt: "jev-validation.json" },
  };
  return { manifest, file: write("comparison.json", manifest) };
}
describe("Provider usage normalization", () => {
  it.each(["Codex", "Antigravity", "Trae"])("reports signed %s deltas with independent runs, Jev overhead and receipts", async harness => {
    vi.spyOn(os, "homedir").mockReturnValue(dir);
    vi.stubEnv("CODEX_HOME", path.join(dir, ".codex"));
    vi.stubEnv("APPDATA", path.join(dir, "app"));
    const { manifest, file } = pair(harness);
    for (const id of ["base", "jev"]) {
      const raw = run(id, harness, id === "base" ? 100 : 60);
      write(id + ".json", { ...raw, events: [{ ...raw.events[0], credits: { amount: id === "base" ? 0.2 : 0.3, unit: "plan" } }] });
    }
    const ledgerPath = path.join(dir, "ledger.jsonl");
    fs.writeFileSync(ledgerPath, [
      { kind: "run_started" }, { kind: "request_started", requestId: "r" },
      { kind: "request_completed", requestId: "r", usage: { inputTokens: 11, outputTokens: 4 } },
      { kind: "run_finished" },
    ].map(row => JSON.stringify({ ...row, runId: "pair" })).join("\n"));
    const withJev = { ...manifest.withJev, ledgerPath, measurementRunId: "pair", allJevCallsRecorded: true };
    write("comparison.json", { ...manifest, withJev });
    const comparison = compareUsageRuns(file);
    expect(comparison.moneyDeltaUsd).toBeNull();
    const receipt = (fingerprint: string, amount: number) => ({ runFingerprint: fingerprint,
      currency: "USD", amount, coverage: "all_agent_and_jev_costs", sourceReference: "test receipt" });
    write("baseline-billing.json", receipt(comparison.baseline.fingerprint, 0.02));
    write("jev-billing.json", receipt(comparison.withJev.fingerprint, 0.015));
    write("comparison.json", { ...manifest, baseline: { ...manifest.baseline, billingReceipt: "baseline-billing.json" },
      withJev: { ...withJev, billingReceipt: "jev-billing.json" } });
    vi.spyOn(console, "log").mockImplementation(() => {});
    await createCli().parseAsync(["node", "jev-dev", "efficiency", "compare", "--manifest", file, "--json"]);
    expect(efficiencyStatus().latestComparison).toMatchObject({
      taskId: "task", harness, agentTokenDelta: 40, pipelineTokenDelta: 25,
      agentCreditDelta: { unit: "plan", amount: -0.1 }, moneyDeltaUsd: 0.005,
    });
  });

  it("normalizes Antigravity SDK turn counters and keeps repeated observations out of totals", () => {
    const raw = { provider: "google", requestId: "private-request", format: "antigravity-sdk", usage: {
      prompt_token_count: 100, cached_content_token_count: 80, candidates_token_count: 12,
      thoughts_token_count: 8, total_token_count: 120, text: "PRIVATE",
    }, credits: { unit: "plan-a", amount: 0.25 } };
    const { sample } = parseAgentCapture(raw, "Antigravity");
    expect(sample.usage).toMatchObject({ inputTokens: 100, cachedInputTokens: 80, outputTokens: 20, totalTokens: 120 });
    expect(JSON.stringify(sample)).not.toMatch(/PRIVATE|private-request/);
    for (const platform of ["Antigravity", "Antigravity", "Trae"]) {
      recordTelemetryEvent({ type: "agent_usage", latencyMs: 0, agentUsage: sample, platform });
    }
    const decisions = new TelemetryCollector();
    decisions.newModelCalls = 1;
    decisions.recordResponse({ inputTokens: 12, outputTokens: 3, costUsd: 0 });
    recordTelemetryEvent({ type: "guard_check", category: "network", allowed: true, command: "test",
      riskLevel: "low", platform: "Trae", latencyMs: 25, decisionMetrics: decisions.getMetrics() });
    const summary = getTelemetrySummary();
    expect(summary.platformUsage.rows).toMatchObject([
      { platform: "Trae", source: "jev", calls: 1, tokens: 15, costUsd: 0, credits: null },
      { platform: "Trae", source: "hook", tokens: 120, credits: 0.25, creditUnit: "plan-a" },
      { platform: "Antigravity", source: "hook", tokens: 120, credits: 0.25, creditUnit: "plan-a" },
    ]);
    expect(summary.avgLatencyMs).toBe(25);
    expect(summary.totalTokensSaved).toBeNull();
    expect(() => parseAgentCapture({ ...raw, usage: { ...raw.usage, total_token_count: 110 } }, "Antigravity")).toThrow();
  });
  it("keeps OpenAI cache and reasoning inside primary counters", () => {
    expect(normalizeAgentUsage("openai-responses", { input_tokens: 100, output_tokens: 20, total_tokens: 120,
      input_tokens_details: { cached_tokens: 80 }, output_tokens_details: { reasoning_tokens: 10 } })).toMatchObject({ totalTokens: 120, cachedInputTokens: 80, reasoningOutputTokens: 10 });
  });
  it("adds Anthropic exclusive cache read/write counters exactly once", () => {
    expect(normalizeAgentUsage("anthropic", { input_tokens: 10, output_tokens: 20,
      cache_read_input_tokens: 70, cache_creation_input_tokens: 30 })).toMatchObject({ inputTokens: 110, totalTokens: 130 });
    expect(normalizeAgentUsage("anthropic", { input_tokens: 10, output_tokens: 20 }).totalTokens).toBeNull();
  });
  it("uses Gemini reported total including thinking and supports total-only SDK observations", () => {
    expect(normalizeAgentUsage("gemini", { promptTokenCount: 100, candidatesTokenCount: 20,
      thoughtsTokenCount: 30, totalTokenCount: 150, cachedContentTokenCount: 70 })).toMatchObject({ totalTokens: 150, outputTokens: 50 });
    expect(normalizeAgentUsage("normalized", { totalTokens: 150 }).inputTokens).toBeNull();
    expect(() => normalizeAgentUsage("gemini", { promptTokenCount: 10, totalTokenCount: 20, toolUsePromptTokenCount: 3 })).toThrow("tool-use");
  });
  it("uses Cursor charged cents, not nominal model price or request credits", () => {
    const raw = run();
    raw.events[0] = { ...raw.events[0]!, format: "cursor-event", usage: {
      isTokenBasedCall: true, tokenUsage: { inputTokens: 10, outputTokens: 20, cacheReadTokens: 70, cacheWriteTokens: 30, totalCents: 10 }, chargedCents: 12,
    } as any };
    expect(parseAgentUsage(raw)).toMatchObject({ usage: { totalTokens: 130 }, reportedCostUsd: 0.12 });
    expect(normalizeAgentUsage("cursor-event", { isTokenBasedCall: false, chargedCents: 2 }).totalTokens).toBeNull();
  });
  it("rejects negative, fractional, overflowing, contradictory and unsupported counters", () => {
    for (const amount of [-1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) expect(() => normalizeAgentUsage("normalized", { totalTokens: amount })).toThrow();
    expect(() => normalizeAgentUsage("openai-chat", { prompt_tokens: 10, completion_tokens: 20, total_tokens: 31 })).toThrow();
    expect(() => normalizeAgentUsage("unsupported" as any, null)).toThrow();
  });
});
describe("Cross-harness import and comparison", () => {
  it("preserves reported credits through export and compares only matching complete agent records", () => {
    const { file } = pair("cursor");
    const credited = (id: string, amount: number, unit = "plan-a", provider = "actual-provider") => {
      const raw = run(id);
      return { ...raw, events: [{ ...raw.events[0], provider, credits: { amount, unit, private: "PRIVATE" } }] };
    };
    const exported = path.join(dir, "exported.json");
    exportAgentUsage(exported, credited("base", 0.3));
    const base = importAgentUsage(exported);
    expect(base.agentCredits).toEqual({ provider: "actual-provider", amount: 0.3, unit: "plan-a" });
    expect(JSON.stringify(base)).not.toContain("PRIVATE");
    write("base.json", base);
    for (const raw of [run("jev"), credited("jev", 0.2, "plan-b"), credited("jev", 0.2, "plan-a", "other"),
      { ...credited("jev", 0.2), coverage: "partial" }]) {
      write("jev.json", raw);
      expect(compareUsageRuns(file).agentCreditDelta).toBeNull();
    }
    for (const [amount, delta] of [[0, 0.3], [0.2, 0.1], [0.3, 0], [0.4, -0.1]] as const) {
      write("jev.json", credited("jev", amount));
      expect(compareUsageRuns(file)).toMatchObject({
        agentCreditDelta: { unit: "plan-a", amount: delta }, moneyDeltaUsd: null,
      });
    }
    const partial = credited("base", 1);
    expect(parseAgentUsage({ ...partial, events: [...partial.events, ...run("other").events] }))
      .toMatchObject({ agentCredits: null, creditCoverage: { creditedRequests: 1, requests: 2 } });
    expect(() => parseAgentUsage(credited("base", -1))).toThrow("credits");
    expect(() => parseAgentUsage(credited("base", 1, "<img>"))).toThrow("credits");
  });
  it.each(["antigravity", "trae", "cursor", "vscode-extension", "custom-cli"])("compares %s reported exports without inference", harness => {
    const report = compareUsageRuns(pair(harness).file);
    expect(report.agentTokenDelta).toBe(40);
    expect(report.pipelineTokenDelta).toBeNull();
    expect(report.moneyDeltaUsd).toBeNull();
    expect(report.baseline.runs[0]?.harness).toBe(harness);
    expect(JSON.stringify(report)).not.toContain("PRIVATE");
  });
  it("keeps unknown breakdowns/costs and incomplete coverage unknown", () => {
    const { file } = pair("trae");
    const raw = { ...run("jev", "trae"), coverage: "partial" };
    write("jev.json", raw);
    expect(compareUsageRuns(file)).toMatchObject({ agentTokenDelta: null, pipelineTokenDelta: null, savingsStatus: "not_measured" });
    raw.coverage = "complete"; raw.events[0]!.usage = null as any;
    write("jev.json", raw);
    expect(compareUsageRuns(file).agentTokenDelta).toBeNull();
  });
  it("does not add missing cache/reasoning or cost as zero", () => {
    const result = parseAgentUsage(run());
    expect(result.usage.cachedInputTokens).toBeNull();
    expect(result.usage.reasoningOutputTokens).toBeNull();
    expect(result.reportedCostUsd).toBeNull();
  });
  it("normalizes IEEE-754 drift when summing reported request costs", () => {
    const raw = run();
    raw.events = [
      { ...raw.events[0]!, requestId: "r1", costUsd: 0.0001 } as any,
      { ...raw.events[0]!, requestId: "r2", costUsd: 0.0002 } as any,
    ];
    expect(parseAgentUsage(raw).reportedCostUsd).toBe(0.0003);
  });
  it("rejects duplicate streamed snapshots and reuse of provider requests", () => {
    const raw = run(); raw.events.push(raw.events[0]!);
    expect(() => parseAgentUsage(raw)).toThrow("Duplicate");
    const { file } = pair("cursor");
    const other = run("jev"); other.events[0]!.requestId = "base"; write("jev.json", other);
    expect(() => compareUsageRuns(file)).toThrow("same provider request");
  });
  it("rejects incomplete runs and overlap with Jev accounting", () => {
    expect(() => parseAgentUsage({ ...run(), status: "running" })).toThrow("incomplete");
    expect(() => parseAgentUsage({ ...run(), includesJevUsage: true })).toThrow("exclude");
    expect(() => parseAgentUsage({ ...run(), events: [] })).toThrow("not zero");
  });
  it("sanitizes exports, retains numeric provenance and refuses overwrite", () => {
    const file = path.join(dir, "clean.json"); exportAgentUsage(file, run());
    expect(fs.readFileSync(file, "utf8")).not.toContain("PRIVATE");
    expect(importAgentUsage(file).usage.totalTokens).toBe(120);
    expect(importAgentUsage(file).source.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(() => exportAgentUsage(file, run())).toThrow();
  });
  it("exposes imports through CLI and MCP without prompt content", async () => {
    const file = write("input.json", run("base", "vscode-extension"));
    vi.spyOn(updates, "checkForUpdates").mockResolvedValue({ ...updates.unavailableUpdate("test"), notice: null });
    vi.spyOn(updates, "createUpdateNotifier").mockReturnValue(async () => null);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await createCli().parseAsync(["efficiency", "import", "--input", file], { from: "user" });
    expect(JSON.parse(log.mock.calls[0]![0]).usage.totalTokens).toBe(120);
    const server = createMcpServer();
    // @ts-expect-error internal MCP handler used to exercise the public tool
    const handler = server._requestHandlers.get(CallToolRequestSchema.shape.method.value);
    const response = await handler({ method: "tools/call", params: { name: "jev_import_usage", arguments: { inputPath: file } } });
    expect(response.isError).not.toBe(true);
    expect(JSON.parse(response.content[0].text).usage.totalTokens).toBe(120);
    expect(response.content[0].text).not.toContain("PRIVATE");
  });
});
