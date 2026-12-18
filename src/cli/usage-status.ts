import { configureAgents, type AgentStatus } from "./agents.js";
import { getTelemetryEvents, getTelemetrySummary, type TelemetryEvent } from "../shared/telemetry.js";
import { hasAgentCounters, platformLabel } from "../shared/platform-usage.js";
import { getHarnessVersion } from "../shared/version.js";

function observation(event?: TelemetryEvent) {
  if (!event?.agentUsage) return null;
  const { source, provider, complete, usage, costUsd, credits, standardCredits } = event.agentUsage;
  return { timestamp: event.timestamp, source, provider, complete, usage, costUsd, credits, standardCredits };
}

/** Events are newest first. Evidence is per platform, never proof for a particular profile. */
export function collectionStatus(agents: AgentStatus[], events: TelemetryEvent[]) {
  return agents.filter(agent => agent.detected).map(({ name, platform, configured, collection, hookTrust }) => {
    const history = events.filter(event => platformLabel(event.platform) === platform);
    const attempt = history.find(event => event.agentUsage);
    const collected = history.find(event => event.agentUsage && hasAgentCounters(event.agentUsage));
    const stop = history.find(event => event.type === "agent_usage" &&
      (event.agentUsage?.source === "codex" || event.agentUsage?.source === "antigravity"));
    const mcp = history.find(event => event.mcpRuntime);
    const runtime = mcp?.mcpRuntime;
    const guidance: string[] = [];
    if (collection === "needs-review") guidance.push("Review the client configuration.");
    if (configured && (!runtime || runtime.restartRequired || runtime.loadedVersion !== getHarnessVersion())) {
      guidance.push("Restart the MCP client after updates and invoke Jev to confirm the loaded version.");
    }
    if (hookTrust === "disabled" || hookTrust === "review-required" || (hookTrust && !stop)) {
      guidance.push("Review the Jev Stop hook in Codex /hooks. Only Codex can verify approval.");
    }
    if (collection === "antigravity-stop" && !stop) guidance.push("Check Stop delivery after a supported App or CLI turn.");
    if (collection === "jev-only" && platform === "Trae" && !collected) {
      guidance.push("Use a provider usage hook or an explicitly configured compatible proxy for agent counters.");
    }
    if (attempt && attempt !== collected) guidance.push("The most recent capture had no counters.");
    return {
      name, platform, configured, collection, hookTrust,
      lastMcp: runtime && mcp ? { ...runtime, timestamp: mcp.timestamp } : null,
      lastStopAt: stop?.timestamp ?? null, lastAttemptAt: attempt?.timestamp ?? null,
      lastCollectedAt: collected?.timestamp ?? null, lastSample: observation(collected),
      guidance,
    };
  });
}

export function efficiencyStatus() {
  const events = getTelemetryEvents(1000);
  const { platformUsage, latestContextEstimate, latestComparison: pair } = getTelemetrySummary(events);
  return {
    version: getHarnessVersion(), agents: collectionStatus(configureAgents("inspect"), events),
    platformUsage, latestContextEstimate,
    latestComparison: pair ? {
      taskId: pair.taskId, harness: pair.baseline.runs[0]?.harness,
      agentTokenDelta: pair.agentTokenDelta, pipelineTokenDelta: pair.pipelineTokenDelta,
      agentCreditDelta: pair.agentCreditDelta, moneyDeltaUsd: pair.moneyDeltaUsd,
    } : null,
  };
}

export function printEfficiencyStatus({ json }: { json?: boolean }) {
  const report = efficiencyStatus();
  if (json) return console.log(JSON.stringify(report, null, 2));
  console.log(`Jev ${report.version} · Last ${report.platformUsage.eventWindow} events · Usage by platform across profiles`);
  for (const agent of report.agents) {
    const { lastSample: sample, lastMcp } = agent;
    console.log(`${agent.name} · ${agent.collection} · MCP version last observed ${lastMcp?.loadedVersion ?? "unknown"}`);
    if (agent.hookTrust) console.log(`  Codex approval: ${agent.hookTrust}`);
    if (agent.collection.endsWith("-stop")) console.log(`  Last Stop: ${agent.lastStopAt ?? "unobserved"}`);
    if (sample) {
      const { usage, credits, standardCredits } = sample;
      console.log(`  ${sample.timestamp} · ${sample.source} · ${sample.complete ? "complete" : "partial"} · ${usage.totalTokens ?? "?"} tokens (input ${usage.inputTokens ?? "?"}, cached ${usage.cachedInputTokens ?? "?"}, output ${usage.outputTokens ?? "?"})`);
      console.log(`  Reported USD ${sample.costUsd ?? "?"} · credits ${credits ? credits.amount + " " + credits.unit : "?"} · Standard estimate ${standardCredits ?? "?"}`);
    } else console.log("  No agent counters observed in this window.");
    for (const line of agent.guidance) console.log("  " + line);
  }
  const { latestComparison: pair, latestContextEstimate: estimate } = report;
  if (estimate) console.log(`Latest rank · ${estimate.platform} · ${estimate.timestamp} · ${estimate.scanPartial ? "partial scan · " : ""}~${estimate.potentialTokens} potential tokens if all snippets were read.`);
  if (!pair) return console.log("Savings not measured. Compare equivalent runs with efficiency compare --manifest.");
  const credits = pair.agentCreditDelta;
  console.log(`Latest comparison · ${pair.harness} · ${pair.taskId} · without minus with Jev`);
  console.log(`  Agent tokens ${pair.agentTokenDelta ?? "?"} · including Jev ${pair.pipelineTokenDelta ?? "?"} · credits ${credits ? credits.amount + " " + credits.unit : "?"} · USD ${pair.moneyDeltaUsd ?? "?"}`);
}
