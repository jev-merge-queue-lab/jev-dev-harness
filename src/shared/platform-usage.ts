import type { TelemetryEvent } from "./telemetry.js";
import { roundUsageAmount } from "./efficiency.js";
import type { AgentSample } from "./agent-collection.js";

export function hasAgentCounters(sample: AgentSample) {
  return Object.values(sample.usage).some(value => value != null) ||
    sample.costUsd != null || sample.credits != null;
}

export function platformLabel(platform?: string) {
  return platform?.toLowerCase() === "trae" ? "Trae" : platform || "Unknown";
}

function usageRow(platform: string, source: string, provider: string, creditUnit: string | null) {
  return {
    platform, source, provider, creditUnit, records: 0, partialRecords: 0, calls: 0, validated: 0,
    tokens: null as number | null, tokenRecords: 0, costUsd: null as number | null, costRecords: 0,
    estimatedCostUsd: null as number | null, estimatedRequests: 0,
    credits: null as number | null, creditRecords: 0,
    inputTokens: null as number | null, inputRecords: 0,
    cachedInputTokens: null as number | null, cachedRecords: 0,
    outputTokens: null as number | null, outputRecords: 0,
    lastCollectedAt: null as string | null,
    standardCredits: null as number | null, standardRecords: 0,
  };
}

/** Newest events first. Keep Jev, provider and SDK observations separate even for the same client. */
export function summarizePlatformUsage(events: TelemetryEvent[]) {
  const groups = new Map<string, ReturnType<typeof usageRow>>();
  const seen = new Set<string>();
  function group(platform: string, source: string, provider: string, unit: string | null = null) {
    const key = JSON.stringify([platform, source, provider, unit]);
    let row = groups.get(key);
    if (!row) {
      row = usageRow(platform, source, provider, unit);
      groups.set(key, row);
    }
    row.records++;
    return row;
  }
  for (const event of events) {
    const platform = platformLabel(event.platform);
    const metrics = event.decisionMetrics;
    if (metrics?.newModelCalls !== undefined) {
      const row = group(platform, "jev", metrics.provider ?? event.provider ?? "unknown");
      row.calls += metrics.newModelCalls;
      row.validated += metrics.validatedResponses ?? 0;
      if (metrics.validatedResponses && (metrics.tokensSent != null || metrics.tokensReceived != null || metrics.costedRequests)) {
        row.lastCollectedAt ??= event.timestamp;
        if (metrics.tokensSent != null) {
          row.inputTokens = (row.inputTokens ?? 0) + metrics.tokensSent;
          row.inputRecords++;
        }
        if (metrics.tokensReceived != null) {
          row.outputTokens = (row.outputTokens ?? 0) + metrics.tokensReceived;
          row.outputRecords++;
        }
      }
      if (metrics.tokensSent != null && metrics.tokensReceived != null
          && (!metrics.newModelCalls || metrics.validatedResponses)) {
        row.tokens = (row.tokens ?? 0) + metrics.tokensSent + metrics.tokensReceived;
        row.tokenRecords++;
      }
      if (metrics.newModelCalls !== metrics.validatedResponses || metrics.tokensSent == null || metrics.tokensReceived == null) row.partialRecords++;
      if (metrics.costedRequests && metrics.reportedCostUsd != null) {
        row.costUsd = roundUsageAmount((row.costUsd ?? 0) + metrics.reportedCostUsd);
        row.costRecords += metrics.costedRequests;
      }
      if (metrics.estimatedRequests && metrics.estimatedCostUsd != null) {
        row.estimatedCostUsd = roundUsageAmount((row.estimatedCostUsd ?? 0) + metrics.estimatedCostUsd);
        row.estimatedRequests += metrics.estimatedRequests;
      }
    }
    const sample = event.agentUsage;
    if (!sample) continue;
    const key = JSON.stringify([platform, sample.source, sample.provider, sample.key]);
    if (seen.has(key)) continue;
    seen.add(key);
    const row = group(platform, sample.source, sample.provider, sample.credits?.unit ?? null);
    if (hasAgentCounters(sample)) row.lastCollectedAt ??= event.timestamp;
    const { inputTokens, cachedInputTokens, outputTokens } = sample.usage;
    if (inputTokens != null) {
      row.inputTokens = (row.inputTokens ?? 0) + inputTokens;
      row.inputRecords++;
    }
    if (cachedInputTokens != null) {
      row.cachedInputTokens = (row.cachedInputTokens ?? 0) + cachedInputTokens;
      row.cachedRecords++;
    }
    if (outputTokens != null) {
      row.outputTokens = (row.outputTokens ?? 0) + outputTokens;
      row.outputRecords++;
    }
    if (!sample.complete || sample.usage.totalTokens === null) row.partialRecords++;
    if (sample.usage.totalTokens !== null) {
      row.tokens = (row.tokens ?? 0) + sample.usage.totalTokens;
      row.tokenRecords++;
    }
    if (sample.costUsd !== null) {
      row.costUsd = roundUsageAmount((row.costUsd ?? 0) + sample.costUsd);
      row.costRecords++;
    }
    if (sample.credits) {
      row.credits = roundUsageAmount((row.credits ?? 0) + sample.credits.amount);
      row.creditRecords++;
    }
    if (sample.standardCredits !== null) {
      row.standardCredits = roundUsageAmount((row.standardCredits ?? 0) + sample.standardCredits);
      row.standardRecords++;
    }
  }
  return { eventWindow: events.length, rows: [...groups.values()] };
}
