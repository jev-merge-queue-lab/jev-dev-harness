import { describe, expect, it } from "vitest";
import { buildContextEfficiencyReport, estimateJevPrice, roundUsd } from "../../src/shared/efficiency.js";
import { TelemetryCollector } from "../../src/shared/telemetry.js";
import { getAgentRuleContent } from "../../src/cli/doctor.js";

describe("Factual efficiency reports", () => {
  it("uses the resolved model and UTC request date for native TypeSafe price estimates", () => {
    const launch = Date.UTC(2026, 11, 16);
    const expiry = Date.UTC(2027, 0, 1);
    const price = (at: number, model = "jev-1.16.0", url = "https://api.typesafe.ai") =>
      estimateJevPrice("typesafe", url, model, 1_000_000, at);
    expect(price(launch)).toEqual({ costUsd: 0.021, discountUsd: 0.021 });
    expect(price(expiry - 1, undefined, "https://api.us.typesafe.ai/")?.costUsd).toBe(0.0231);
    expect(price(expiry)).toEqual({ costUsd: 0.042, discountUsd: 0 });
    expect(price(launch, "jev-1.14.0")?.costUsd).toBe(0.042);
    expect(price(launch, "jev-latest")).toBeUndefined();
    expect(price(launch, undefined, "https://api.typesafe.ai.example.com")).toBeUndefined();
    expect(estimateJevPrice("vercel", "https://api.typesafe.ai", "jev-1.16.0", 10, launch)).toBeUndefined();
    expect(estimateJevPrice("typesafe", "https://api.typesafe.ai", "jev-1.16.0", null, launch)).toBeUndefined();
  });
  it("keeps a reported zero separate from estimated responses, failures and cache hits", () => {
    const collector = new TelemetryCollector();
    collector.newModelCalls = 4;
    collector.cacheHits = 2;
    const usage = { inputTokens: 100, outputTokens: null, priceEstimate: { costUsd: 0.0000021, discountUsd: 0.0000021 } };
    collector.recordResponse(usage);
    collector.recordResponse({ ...usage, costUsd: 0 });
    collector.recordResponse({ inputTokens: null, outputTokens: 10 });
    expect(buildContextEfficiencyReport(collector.getMetrics())).toMatchObject({
      reportedCostUsd: 0, costCoverage: { costedRequests: 1, newModelCalls: 4 },
      priceEstimate: { costUsd: 0.0000021, discountVsStandardUsd: 0.0000021, requests: 1 },
      cacheReuse: { hitsWithInput: 0, originalInputTokens: null },
      tokenSavings: null, moneySavings: null, validatedResponses: 3,
    });
  });
  it("reports full cache without new calls, charges, savings or audits", () => {
    const collector = new TelemetryCollector();
    Object.assign(collector, { initialCandidates: 5086, filteredCandidates: 116,
      evaluatedCandidates: 15, evaluatedByJev: 15, selectedCount: 5, cacheHits: 15 });
    const report = buildContextEfficiencyReport({ ...collector.getMetrics(), latencyMs: 103 });
    expect(report).toMatchObject({ entriesFound: 5086, candidatesAfterFilters: 116,
      candidatesEvaluated: 15, selectedFiles: 5, cachedDecisions: 15, newModelCalls: 0,
      newTokens: { input: 0, output: 0 }, reportedCostUsd: null,
      costCoverage: { costedRequests: 0, newModelCalls: 0 }, tokenSavings: null,
      moneySavings: null, savingsStatus: "not_measured", commandAudit: "not_executed", diffAudit: "not_executed" });
    expect(report.summaryMessage).toContain("nenhuma chamada nova ao modelo");
    expect(report.summaryMessage).toContain("custo não informado");
    expect(report.summaryMessage).not.toMatch(/6[.,]098[.,]700|economizados|auditados|<1s/);
  });
  it("distinguishes absent cost from partially reported zero", () => {
    const collector = new TelemetryCollector();
    collector.newModelCalls = 2;
    collector.validatedResponses = 2;
    collector.addTokens(720, 95);
    expect(buildContextEfficiencyReport(collector.getMetrics()).reportedCostUsd).toBeNull();
    collector.costedRequests = 1;
    expect(buildContextEfficiencyReport(collector.getMetrics())).toMatchObject({
      reportedCostUsd: 0, costCoverage: { costedRequests: 1, newModelCalls: 2 },
      newTokens: { input: 720, output: 95 } });
  });
  it("reports partial usage coverage and fallback without implying complete usage", () => {
    const collector = new TelemetryCollector();
    Object.assign(collector, { newModelCalls: 3, validatedResponses: 2, errors: 1 });
    collector.addTokens(100, null);
    collector.recordFallback("STAGE_C_DEADLINE");
    const report = buildContextEfficiencyReport(collector.getMetrics());
    expect(report.summaryMessage).toContain("cobertura 1/0 de 2 respostas");
    expect(report.summaryMessage).toContain("Retries e falhas sem uso reportado não estão incluídos");
    expect(report.summaryMessage).toContain("fallback: sim (STAGE_C_DEADLINE); erros: 1");
    expect(report.instructionForAgent).toContain("sem inventar contagens ou causa");
    expect(report.savingsStatus).toBe("not_measured");
  });
  it("warns when scan coverage is partial", () => {
    const collector = new TelemetryCollector();
    Object.assign(collector, { scanPartial: true, scanBudgetMs: 3000, scanElapsedMs: 3004 });
    const report = buildContextEfficiencyReport(collector.getMetrics());
    expect(report).toMatchObject({ scanPartial: true, scanBudgetMs: 3000, scanElapsedMs: 3004 });
    expect(report.summaryMessage).toContain("arquivos relevantes podem não ter sido visitados");
  });
  it("does not infer new calls from old metrics or cache misses", () => {
    const { newModelCalls, ...legacy } = new TelemetryCollector().getMetrics();
    legacy.cacheMisses = 15;
    expect(buildContextEfficiencyReport(legacy).newModelCalls).toBeNull();
  });
  it("installs factual agent rules", () => {
    expect(getAgentRuleContent()).toContain("não medida sem comparação válida");
    expect(getAgentRuleContent()).not.toMatch(/Economia Estimada|Comandos e diffs auditados|<1s/);
  });
  it("normalizes IEEE-754 decimal drift and negative zero in reported USD", () => {
    expect(roundUsd(0.0001 + 0.0002)).toBe(0.0003);
    expect(Object.is(roundUsd(-0), 0)).toBe(true);
    const collector = new TelemetryCollector();
    collector.newModelCalls = 2;
    collector.validatedResponses = 2;
    collector.costedRequests = 2;
    collector.reportedCostUsd = 0.0001 + 0.0002;
    expect(buildContextEfficiencyReport(collector.getMetrics()).reportedCostUsd).toBe(0.0003);
  });
});
