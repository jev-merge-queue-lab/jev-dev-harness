import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { EventEmitter } from "events";
import type { compareCodexRuns } from "./usage-comparison.js";
import { roundUsd, type estimateContext } from "./efficiency.js";
import type { DecisionUsage } from "./typesafe-client.js";
import type { AgentSample } from "./agent-collection.js";
import { currentDecisionMetrics } from "./measurement-ledger.js";
import { summarizePlatformUsage } from "./platform-usage.js";
import type { inspectMcpRuntime } from "./version.js";

export type TelemetryEventType =
  | "context_rank"
  | "guard_check"
  | "patch_review"
  | "lint_semantic"
  | "tool_rank"
  | "proxy_turn"
  | "agent_usage"
  | "usage_comparison";

export interface BaseTelemetryEvent {
  id: string;
  timestamp: string; // ISO 8601 string
  type: TelemetryEventType;
  latencyMs: number;
  harness?: string;  // e.g. "Context Ranker", "Tool Guard", "Patch Reviewer", "Tool Ranker", "Proxy (codex)"
  provider?: string; // e.g. "typesafe", "vercel", "openrouter", "offline"
  platform?: string; // e.g. "Codex", "Claude", "Gemini", "Antigravity", "Cursor", "Trae", "Terminal CLI"
  decisionMetrics?: TelemetryMetrics;
  agentUsage?: AgentSample;
  mcpRuntime?: ReturnType<typeof inspectMcpRuntime>;
}

export interface ContextRankEvent extends BaseTelemetryEvent {
  type: "context_rank";
  task: string;
  initialCandidates: number;
  selectedFiles: number;
  /** @deprecated Legacy estimate, never a measured saving. */
  tokensSaved?: number;
  reductionPct: number;
}

export interface GuardCheckEvent extends BaseTelemetryEvent {
  type: "guard_check";
  command: string;
  category: string;
  allowed: boolean;
  riskLevel: string;
  reason?: string;
}

export interface PatchReviewEvent extends BaseTelemetryEvent {
  type: "patch_review";
  task: string;
  status: string; // 'APPROVED' | 'ESCALATE_REVIEWER' | 'BLOCK_HUMAN_REQUIRED'
  riskScore: number;
  filesCount: number;
  additions: number;
  deletions: number;
}

export interface LintSemanticEvent extends BaseTelemetryEvent {
  type: "lint_semantic";
  status: string;
  passed: boolean;
  violationsCount: number;
}

export interface ToolRankEvent extends BaseTelemetryEvent {
  type: "tool_rank";
  task: string;
  initialTools: number;
  selectedTools: number;
  /** @deprecated Legacy estimate, never a measured saving. */
  tokensSaved?: number;
  reductionPct: number;
}

export interface ProxyTurnEvent extends BaseTelemetryEvent {
  type: "proxy_turn";
  agent: string; // "codex" | "claude" | "opencode" | "gemini" | "generic"
  mode: string;  // "forced" | "hint" | "direct" | "none" | "passthrough"
  tool?: string;
  /** @deprecated Legacy estimate, never a measured saving. */
  tokensSaved?: number;
  confidence?: number;
}

export type TelemetryEvent =
  | AgentUsageEvent
  | ContextRankEvent
  | GuardCheckEvent
  | PatchReviewEvent
  | LintSemanticEvent
  | ToolRankEvent
  | ProxyTurnEvent
  | UsageComparisonEvent;

export interface AgentUsageEvent extends BaseTelemetryEvent {
  type: "agent_usage";
  agentUsage: AgentSample;
}

export interface UsageComparisonEvent extends BaseTelemetryEvent {
  type: "usage_comparison";
  comparison: ReturnType<typeof compareCodexRuns>;
}

export interface TelemetrySummary {
  latestContextEstimate: (NonNullable<TelemetryMetrics["contextEstimate"]> & {
    timestamp: string; platform?: string; scanPartial: boolean;
  }) | null;
  platformUsage: ReturnType<typeof summarizePlatformUsage>;
  totalEvents: number;
  /** @deprecated No valid baseline exists; unknown, not zero. */
  totalTokensSaved: null;
  estimatedDollarsSaved: null;
  savingsStatus: "not_measured";
  latestComparison: ReturnType<typeof compareCodexRuns> | null;
  usage: {
    scope: "context_rank_validated_responses";
    eventsWithUsage: number;
    eventsWithoutUsage: number;
    newModelCalls: number;
    validatedResponses: number;
    inputTokens: number | null;
    outputTokens: number | null;
    reportedCostUsd: number | null;
    costedRequests: number;
    estimatedCostUsd: number | null;
    estimatedDiscountUsd: number | null;
    estimatedRequests: number;
  };
  avgLatencyMs: number;
  p95LatencyMs: number;
  byType: {
    context_rank: number;
    guard_check: number;
    patch_review: number;
    lint_semantic: number;
    tool_rank: number;
    proxy_turn: number;
    usage_comparison: number;
    agent_usage: number;
  };
  guardStats: {
    totalChecked: number;
    blocked: number;
    allowed: number;
  };
  patchStats: {
    totalAudited: number;
    approved: number;
    escalated: number;
    blocked: number;
    avgRiskScore: number;
  };
  contextStats: {
    totalRankings: number;
    avgReductionPct: number;
  };
  toolStats: {
    totalRankings: number;
    toolsPruned: number;
    avgReductionPct: number;
  };
  proxyStats: {
    totalTurns: number;
    routed: number;
    passthrough: number;
  };
}

export interface TelemetryMetrics {
  contextEstimate?: ReturnType<typeof estimateContext>;
  evaluatedCandidates?: number;
  /** Logical systemOne calls; transport retries are not counted here. */
  newModelCalls?: number;
  validatedResponses?: number;
  evaluatedByLlm?: number;
  decisionModels?: string[];
  reportedCostUsd?: number;
  costedRequests?: number;
  estimatedCostUsd?: number;
  estimatedDiscountUsd?: number;
  estimatedRequests?: number;
  cachedInputTokens?: number;
  cachedInputRequests?: number;
  initialCandidates: number;
  filteredCandidates: number;
  scanPartial?: boolean;
  scanBudgetMs?: number;
  scanElapsedMs?: number;
  evaluatedByJev: number;
  tokensSent: number | null;
  tokensReceived: number | null;
  inputTokenRequests?: number;
  outputTokenRequests?: number;
  latencyMs: number;
  selectedCount: number;
  confidence: number;
  cacheHits: number;
  cacheMisses: number;
  errors: number;
  fallbackUsed: boolean;
  fallbackReason?: string;
  provider?: string;
}

export class TelemetryCollector {
  evaluatedCandidates = 0;
  newModelCalls = 0;
  validatedResponses = 0;
  evaluatedByLlm = 0;
  decisionModels = new Set<string>();
  reportedCostUsd = 0;
  costedRequests = 0;
  estimatedCostUsd = 0;
  estimatedDiscountUsd = 0;
  estimatedRequests = 0;
  cachedInputTokens = 0;
  cachedInputRequests = 0;
  private startTime: number = Date.now();
  private endTime?: number;

  initialCandidates = 0;
  filteredCandidates = 0;
  scanPartial = false;
  scanBudgetMs?: number;
  scanElapsedMs?: number;
  evaluatedByJev = 0;
  tokensSent: number | null = 0;
  tokensReceived: number | null = 0;
  inputTokenRequests = 0;
  outputTokenRequests = 0;
  selectedCount = 0;
  confidences: number[] = [];
  cacheHits = 0;
  cacheMisses = 0;
  errors = 0;
  fallbackUsed = false;
  fallbackReason?: string;
  provider?: string;

  start(): void {
    this.startTime = Date.now();
    this.endTime = undefined;
  }

  stop(): void {
    this.endTime = Date.now();
  }

  addConfidence(val: number): void {
    if (typeof val === "number" && !isNaN(val)) {
      this.confidences.push(val);
    }
  }

  addTokens(inputTokens: number | null = 0, outputTokens: number | null = 0): void {
    if (inputTokens !== null) this.inputTokenRequests++;
    if (outputTokens !== null) this.outputTokenRequests++;
    this.tokensSent = this.tokensSent === null || inputTokens === null ? null : this.tokensSent + inputTokens;
    this.tokensReceived = this.tokensReceived === null || outputTokens === null ? null : this.tokensReceived + outputTokens;
  }

  recordResponse(usage: DecisionUsage): void {
    this.validatedResponses++;
    this.addTokens(usage.inputTokens, usage.outputTokens);
    if (usage.costUsd !== undefined) {
      this.reportedCostUsd = roundUsd(this.reportedCostUsd + usage.costUsd);
      this.costedRequests++;
    } else if (usage.priceEstimate) {
      this.estimatedCostUsd = roundUsd(this.estimatedCostUsd + usage.priceEstimate.costUsd);
      this.estimatedDiscountUsd = roundUsd(this.estimatedDiscountUsd + usage.priceEstimate.discountUsd);
      this.estimatedRequests++;
    }
  }

  setFallback(used: boolean, reason?: string): void {
    this.fallbackUsed = used;
    this.fallbackReason = reason;
  }

  recordFallback(reason?: string): void {
    this.fallbackUsed = true;
    this.fallbackReason = reason;
  }

  setProvider(prov?: string): void {
    this.provider = prov;
  }

  toMetrics(): TelemetryMetrics {
    return this.getMetrics();
  }

  getMetrics(): TelemetryMetrics {
    const latencyMs = (this.endTime ?? Date.now()) - this.startTime;
    const avgConfidence =
      this.confidences.length > 0
        ? this.confidences.reduce((a, b) => a + b, 0) / this.confidences.length
        : 0;

    return {
      evaluatedCandidates: this.evaluatedCandidates,
      newModelCalls: this.newModelCalls,
      validatedResponses: this.validatedResponses,
      initialCandidates: this.initialCandidates,
      scanPartial: this.scanPartial,
      scanBudgetMs: this.scanBudgetMs,
      scanElapsedMs: this.scanElapsedMs,
      evaluatedByLlm: this.evaluatedByLlm,
      decisionModels: [...this.decisionModels].sort(),
      reportedCostUsd: this.costedRequests > 0 ? roundUsd(this.reportedCostUsd) : undefined,
      costedRequests: this.costedRequests,
      estimatedRequests: this.estimatedRequests,
      estimatedCostUsd: this.estimatedRequests ? this.estimatedCostUsd : undefined,
      estimatedDiscountUsd: this.estimatedRequests ? this.estimatedDiscountUsd : undefined,
      cachedInputRequests: this.cachedInputRequests,
      cachedInputTokens: this.cachedInputRequests ? this.cachedInputTokens : undefined,
      filteredCandidates: this.filteredCandidates,
      evaluatedByJev: this.evaluatedByJev,
      tokensSent: this.tokensSent,
      tokensReceived: this.tokensReceived,
      inputTokenRequests: this.inputTokenRequests,
      outputTokenRequests: this.outputTokenRequests,
      latencyMs,
      selectedCount: this.selectedCount,
      confidence: Math.round(avgConfidence * 10000) / 10000,
      cacheHits: this.cacheHits,
      cacheMisses: this.cacheMisses,
      errors: this.errors,
      fallbackUsed: this.fallbackUsed,
      fallbackReason: this.fallbackReason,
      provider: this.provider,
    };
  }
}

export const telemetryEmitter = new EventEmitter();

/**
 * Get the path to the global telemetry file ~/.jev-dev/telemetry.jsonl
 */
export function getTelemetryFilePath(createDirectory = true): string {
  if (process.env.JEV_TELEMETRY_FILE) {
    return process.env.JEV_TELEMETRY_FILE;
  }
  const homeDir = os.homedir();
  const dir = path.join(homeDir, ".jev-dev");
  if (createDirectory && !fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {
      // Ignored if unable to create directory
    }
  }
  return path.join(dir, "telemetry.jsonl");
}

function detectDefaultHarness(type: TelemetryEventType, eventData: any): string {
  switch (type) {
    case "context_rank":
      return "Context Ranker";
    case "usage_comparison":
      return "Usage Comparison";
    case "agent_usage":
      return "Agent Usage";
    case "guard_check":
      return "Tool Guard";
    case "patch_review":
      return "Patch Reviewer";
    case "lint_semantic":
      return "Semantic Linter";
    case "tool_rank":
      return "Tool Ranker";
    case "proxy_turn":
      return `Proxy (${eventData.agent || "generic"})`;
    default:
      return "Jev Harness";
  }
}

function detectDefaultProvider(): string {
  if (process.env.JEV_PROVIDER) {
    return process.env.JEV_PROVIDER;
  }
  try {
    const configPath = path.join(os.homedir(), ".jev-dev", "config.json");
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, "utf-8"));
      if (parsed && parsed.provider) return parsed.provider;
    }
  } catch {}
  return "typesafe";
}

/**
 * Detect which agent platform originated the execution (Codex, Claude, Gemini, Antigravity, Cursor, Trae, etc.)
 */
export function detectPlatform(extraContext?: { agent?: string; clientName?: string }): string {
  // 1. Explicit platform environment variable (e.g. injected in MCP server config)
  if (process.env.JEV_CLIENT_PLATFORM) {
    return process.env.JEV_CLIENT_PLATFORM;
  }

  // 2. Client name passed from MCP or proxy context
  if (extraContext?.clientName) {
    const cn = extraContext.clientName.toLowerCase();
    if (cn.includes("antigravity")) return "Antigravity";
    if (cn.includes("codex")) return "Codex";
    if (cn.includes("claude")) return "Claude";
    if (cn.includes("gemini")) return "Gemini";
    if (cn.includes("cursor")) return "Cursor";
    if (cn.includes("windsurf")) return "Windsurf";
    if (cn.includes("trae")) return "Trae";
    if (cn.includes("cline")) return "Cline";
    if (cn.includes("roo")) return "Roo Code";
    if (cn.includes("continue")) return "Continue";
    if (cn.includes("vscode") || cn.includes("vs code") || cn === "code") return "VS Code";
    return extraContext.clientName;
  }

  // 3. Agent name passed from options
  if (extraContext?.agent) {
    const a = extraContext.agent.toLowerCase();
    if (a.includes("antigravity")) return "Antigravity";
    if (a.includes("codex")) return "Codex";
    if (a.includes("claude")) return "Claude";
    if (a.includes("gemini")) return "Gemini";
    if (a.includes("cursor")) return "Cursor";
    if (a.includes("windsurf")) return "Windsurf";
    if (a.includes("trae")) return "Trae";
    if (a.includes("cline")) return "Cline";
    if (a.includes("roo")) return "Roo Code";
    if (a.includes("continue")) return "Continue";
    if (a.includes("vscode") || a.includes("vs code") || a === "code") return "VS Code";
    if (a.includes("opencode")) return "OpenCode";
    return extraContext.agent.charAt(0).toUpperCase() + extraContext.agent.slice(1);
  }

  // An actual thread ID takes precedence over path-based guesses.
  if (process.env.CODEX_THREAD_ID) return "Codex";

  // 4. Antigravity IDE & Gemini Code Assistant
  if (
    process.env.ANTIGRAVITY_AGENT ||
    process.env.ANTIGRAVITY ||
    process.env.ANTIGRAVITY_CONVERSATION_ID ||
    process.env.ANTIGRAVITY_PROJECT_ID ||
    process.env.ANTIGRAVITY_LS_ADDRESS ||
    process.env.ANTIGRAVITY_AGENTAPI_EXE ||
    process.env.GEMINI_CLI ||
    process.cwd().toLowerCase().includes("antigravity") ||
    process.cwd().toLowerCase().includes(".gemini")
  ) {
    return "Antigravity";
  }

  // 5. Codex Desktop
  if (process.env.CODEX_DESKTOP || (process.env.CODEX && !process.env.ANTIGRAVITY_AGENT)) {
    return "Codex";
  }

  // 6. Claude Code / Desktop
  if (process.env.CLAUDE_CODE || process.env.CLAUDE_PROJECT_DIR || (process.env.CLAUDE && !process.env.ANTIGRAVITY_AGENT)) {
    return "Claude";
  }

  // 7. Cursor
  if (process.env.CURSOR_AGENT || process.env.CURSOR_VERSION || (process.env.CURSOR && !process.env.ANTIGRAVITY_AGENT)) {
    return "Cursor";
  }

  // 8. Windsurf / Codeium
  if (process.env.WINDSURF || (process.env.CODEIUM && !process.env.ANTIGRAVITY_AGENT)) {
    return "Windsurf";
  }

  // 9. Trae
  if (process.env.TRAE || process.env.TRAE_VERSION) {
    return "Trae";
  }

  // 10. Generic VS Code
  if ((process.env.VSCODE_PID || process.env.VSCODE_INJECTION) && !process.env.ANTIGRAVITY_AGENT) {
    return "VS Code";
  }

  // 11. Script entry point inspection
  const script = (process.argv[1] || "").toLowerCase();
  if (script.includes("mcp")) return "MCP Agent";
  if (script.includes("proxy")) return "Proxy Gateway";

  // Check if ~/.gemini/antigravity exists as active configuration
  const geminiAntigravityDir = path.join(os.homedir(), ".gemini", "antigravity");
  if (fs.existsSync(geminiAntigravityDir) && fs.existsSync(path.join(geminiAntigravityDir, "mcp_config.json"))) {
    return "Antigravity";
  }

  return "Terminal CLI";
}

/**
 * Safely record a telemetry event to ~/.jev-dev/telemetry.jsonl
 * Non-blocking, never throws or disrupts calling code.
 */
export function recordTelemetryEvent(
  eventData:
    | Omit<ContextRankEvent, "id" | "timestamp">
    | Omit<GuardCheckEvent, "id" | "timestamp">
    | Omit<PatchReviewEvent, "id" | "timestamp">
    | Omit<LintSemanticEvent, "id" | "timestamp">
    | Omit<ToolRankEvent, "id" | "timestamp">
    | Omit<ProxyTurnEvent, "id" | "timestamp">
    | Omit<UsageComparisonEvent, "id" | "timestamp">
    | Omit<AgentUsageEvent, "id" | "timestamp">
): TelemetryEvent | null {
  try {
    const harness = eventData.harness || detectDefaultHarness(eventData.type, eventData);
    const decisionMetrics = eventData.type === "usage_comparison" || eventData.type === "agent_usage"
      ? undefined : eventData.decisionMetrics ?? currentDecisionMetrics();
    const provider = eventData.provider || decisionMetrics?.provider || detectDefaultProvider();
    const platform = eventData.platform || detectPlatform({ agent: (eventData as any).agent });

    const fullEvent: TelemetryEvent = {
      ...eventData,
      decisionMetrics,
      harness,
      provider,
      platform,
      id: `jev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
    } as TelemetryEvent;

    const filePath = getTelemetryFilePath();
    const line = JSON.stringify(fullEvent) + "\n";
    fs.appendFileSync(filePath, line, "utf-8");

    // Emit in-process for any live SSE listener
    telemetryEmitter.emit("event", fullEvent);

    return fullEvent;
  } catch (err) {
    // Fail silently so MCP / CLI operations are never interrupted
    return null;
  }
}

/**
 * Read recent telemetry events (reverse chronological)
 */
export function getTelemetryEvents(limit = 100): TelemetryEvent[] {
  try {
    const filePath = getTelemetryFilePath(false);
    if (!fs.existsSync(filePath)) {
      return [];
    }

    const content = fs.readFileSync(filePath, "utf-8");
    const lines = content.trim().split("\n").filter((l) => l.trim().length > 0);

    const events: TelemetryEvent[] = [];
    // Read from newest to oldest
    for (let i = lines.length - 1; i >= 0 && events.length < limit; i--) {
      try {
        const line = lines[i];
        if (!line) continue;
        const parsed = JSON.parse(line);
        if (parsed && parsed.type && parsed.timestamp) {
          // Backward compatibility: ensure harness, provider, and platform exist
          if (!parsed.harness) {
            parsed.harness = detectDefaultHarness(parsed.type, parsed);
          }
          if (!parsed.provider) {
            parsed.provider = "typesafe";
          }
          if (!parsed.platform) {
            parsed.platform = detectPlatform({ agent: parsed.agent });
          }
          events.push(parsed as TelemetryEvent);
        }
      } catch {
        // Skip corrupted line
      }
    }

    return events;
  } catch {
    return [];
  }
}

/**
 * Compute aggregate metrics and summary stats from recorded telemetry
 */
export function getTelemetrySummary(events = getTelemetryEvents(1000)): TelemetrySummary {
  const lastRank = events.find(event => event.type === "context_rank");

  const usage: TelemetrySummary["usage"] = {
    scope: "context_rank_validated_responses", eventsWithUsage: 0, eventsWithoutUsage: 0,
    newModelCalls: 0, validatedResponses: 0, inputTokens: 0, outputTokens: 0,
    reportedCostUsd: null, costedRequests: 0,
    estimatedCostUsd: null, estimatedDiscountUsd: null, estimatedRequests: 0,
  };
  let totalLatency = 0;
  const latencies: number[] = [];

  const byType = {
    context_rank: 0,
    guard_check: 0,
    patch_review: 0,
    lint_semantic: 0,
    tool_rank: 0,
    proxy_turn: 0,
    usage_comparison: 0,
    agent_usage: 0,
  };

  const guardStats = {
    totalChecked: 0,
    blocked: 0,
    allowed: 0,
  };

  const patchStats = {
    totalAudited: 0,
    approved: 0,
    escalated: 0,
    blocked: 0,
    totalRiskScore: 0,
    avgRiskScore: 0,
  };

  const contextStats = {
    totalRankings: 0,
    totalReductionPct: 0,
    avgReductionPct: 0,
  };

  const toolStats = {
    totalRankings: 0,
    toolsPruned: 0,
    totalReductionPct: 0,
    avgReductionPct: 0,
  };

  const proxyStats = {
    totalTurns: 0,
    routed: 0,
    passthrough: 0,
  };

  for (const event of events) {
    if (event.type === "agent_usage") {
      byType.agent_usage++;
      continue;
    }
    totalLatency += event.latencyMs || 0;
    if (typeof event.latencyMs === "number") {
      latencies.push(event.latencyMs);
    }

    if (event.type === "context_rank") {
      byType.context_rank++;
      const metrics = event.decisionMetrics;
      if (metrics?.newModelCalls !== undefined) {
        usage.eventsWithUsage++;
        usage.newModelCalls += metrics.newModelCalls;
        usage.validatedResponses += metrics.validatedResponses ?? 0;
        usage.inputTokens = usage.inputTokens === null || metrics.tokensSent === null ? null : usage.inputTokens + metrics.tokensSent;
        usage.outputTokens = usage.outputTokens === null || metrics.tokensReceived === null ? null : usage.outputTokens + metrics.tokensReceived;
        if ((metrics.costedRequests ?? 0) > 0 && metrics.reportedCostUsd !== undefined) {
          usage.reportedCostUsd = roundUsd((usage.reportedCostUsd ?? 0) + metrics.reportedCostUsd);
          usage.costedRequests += metrics.costedRequests!;
        }
        if (metrics.estimatedRequests && metrics.estimatedCostUsd !== undefined) {
          usage.estimatedCostUsd = roundUsd((usage.estimatedCostUsd ?? 0) + metrics.estimatedCostUsd);
          usage.estimatedDiscountUsd = roundUsd((usage.estimatedDiscountUsd ?? 0) + (metrics.estimatedDiscountUsd ?? 0));
          usage.estimatedRequests += metrics.estimatedRequests;
        }
      } else usage.eventsWithoutUsage++;
      contextStats.totalRankings++;
      contextStats.totalReductionPct += event.reductionPct || 0;
    } else if (event.type === "usage_comparison") {
      byType.usage_comparison++;
    } else if (event.type === "guard_check") {
      byType.guard_check++;
      guardStats.totalChecked++;
      if (event.allowed) {
        guardStats.allowed++;
      } else {
        guardStats.blocked++;
      }
    } else if (event.type === "patch_review") {
      byType.patch_review++;
      patchStats.totalAudited++;
      patchStats.totalRiskScore += event.riskScore || 0;
      if (event.status === "APPROVED") patchStats.approved++;
      else if (event.status === "BLOCK_HUMAN_REQUIRED") patchStats.blocked++;
      else patchStats.escalated++;
    } else if (event.type === "lint_semantic") {
      byType.lint_semantic++;
    } else if (event.type === "tool_rank") {
      byType.tool_rank++;
      toolStats.totalRankings++;
      toolStats.toolsPruned += (event.initialTools - event.selectedTools);
      toolStats.totalReductionPct += event.reductionPct || 0;
    } else if (event.type === "proxy_turn") {
      byType.proxy_turn++;
      proxyStats.totalTurns++;
      if (event.mode === "forced" || event.mode === "hint" || event.mode === "direct") {
        proxyStats.routed++;
      } else {
        proxyStats.passthrough++;
      }
    }
  }

  // Calculate averages & percentiles
  const totalEvents = events.length;
  const avgLatencyMs = latencies.length ? Math.round(totalLatency / latencies.length) : 0;

  latencies.sort((a, b) => a - b);
  const p95Index = Math.floor(latencies.length * 0.95);
  const p95LatencyMs = latencies.length > 0 ? (latencies[Math.min(p95Index, latencies.length - 1)] ?? 0) : 0;

  if (patchStats.totalAudited > 0) {
    patchStats.avgRiskScore = Math.round((patchStats.totalRiskScore / patchStats.totalAudited) * 10) / 10;
  }

  if (contextStats.totalRankings > 0) {
    contextStats.avgReductionPct = Math.round((contextStats.totalReductionPct / contextStats.totalRankings) * 10) / 10;
  }

  if (toolStats.totalRankings > 0) {
    toolStats.avgReductionPct = Math.round((toolStats.totalReductionPct / toolStats.totalRankings) * 10) / 10;
  }

  return {
    totalEvents,
    platformUsage: summarizePlatformUsage(events),
    latestContextEstimate: lastRank?.decisionMetrics?.contextEstimate ? {
      ...lastRank.decisionMetrics.contextEstimate, timestamp: lastRank.timestamp,
      platform: lastRank.platform, scanPartial: lastRank.decisionMetrics.scanPartial === true,
    } : null,
    totalTokensSaved: null,
    estimatedDollarsSaved: null,
    savingsStatus: "not_measured",
    latestComparison: events.find((event): event is UsageComparisonEvent => event.type === "usage_comparison")?.comparison ?? null,
    usage,
    avgLatencyMs,
    p95LatencyMs,
    byType,
    guardStats,
    patchStats: {
      totalAudited: patchStats.totalAudited,
      approved: patchStats.approved,
      escalated: patchStats.escalated,
      blocked: patchStats.blocked,
      avgRiskScore: patchStats.avgRiskScore,
    },
    contextStats: {
      totalRankings: contextStats.totalRankings,
      avgReductionPct: contextStats.avgReductionPct,
    },
    toolStats: {
      totalRankings: toolStats.totalRankings,
      toolsPruned: toolStats.toolsPruned,
      avgReductionPct: toolStats.avgReductionPct,
    },
    proxyStats,
  };
}

/**
 * Clear all recorded telemetry events
 */
export function clearTelemetryEvents(): void {
  try {
    const filePath = getTelemetryFilePath();
    if (fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, "", "utf-8");
    }
  } catch {
    // Ignored
  }
}
