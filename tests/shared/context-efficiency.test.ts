import { describe, it, expect } from "vitest";
import { buildContextEfficiencyReport, estimateContext } from "../../src/shared/efficiency.js";
import { TelemetryCollector, getTelemetrySummary, recordTelemetryEvent } from "../../src/shared/telemetry.js";
import { parseAgentCapture } from "../../src/shared/agent-collection.js";

describe("Potential context vs measured agent usage", () => {
  it("excludes empty, duplicate and retained snippets and counts Unicode code points", () => {
    expect(estimateContext([{ relativePath: "empty", snippet: "  " }], [])).toBeUndefined();
    const candidates = ["retained", "retained", "abcd🌍", "abcd🌍", ""].map((snippet, i) => ({ snippet, relativePath: String(i) }));
    expect(estimateContext(candidates, [{ path: "1" }, { path: "2" }])?.potentialTokens).toBe(0);
    const estimate = estimateContext(candidates, [{ path: "1" }]);
    expect(estimate).toEqual({ candidateSnippets: 2, omittedSnippets: 1, omittedCharacters: 5,
      charactersPerToken: 4, potentialTokens: 2 });
    const metrics = { ...new TelemetryCollector().getMetrics(), contextEstimate: estimate, scanPartial: true };
    const sample = parseAgentCapture({ requestId: "private", provider: "test", format: "openai-chat",
      usage: { prompt_tokens: 100, prompt_tokens_details: { cached_tokens: 80 }, completion_tokens: 20, total_tokens: 120 },
      credits: { unit: "plan", amount: 0 } }, "Trae").sample;
    const report = buildContextEfficiencyReport(metrics, sample);
    expect(report).toMatchObject({ tokenSavings: null, moneySavings: null, savingsStatus: "not_measured",
      contextEstimate: estimate, agentUsage: { usage: { totalTokens: 120, cachedInputTokens: 80 } } });
    expect(report.summaryMessage).toContain("Entrada 100 (em cache 80), saída 20");
    expect(report.summaryMessage).toContain("plan somam 0");
    expect(JSON.stringify(report)).not.toContain("abcd");
    recordTelemetryEvent({ type: "context_rank", platform: "Trae", task: "task", decisionMetrics: metrics,
      initialCandidates: 5, selectedFiles: 1, reductionPct: 80, latencyMs: 3 });
    expect(getTelemetrySummary()).toMatchObject({ latestContextEstimate: { ...estimate, platform: "Trae", scanPartial: true },
      latestComparison: null, totalTokensSaved: null });
    recordTelemetryEvent({ type: "context_rank", platform: "Codex", task: "other",
      initialCandidates: 0, selectedFiles: 0, reductionPct: 0, latencyMs: 1 });
    expect(getTelemetrySummary().latestContextEstimate).toBeNull();
  });
});
