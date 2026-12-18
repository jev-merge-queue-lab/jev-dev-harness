import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseUsageEvent, unknownAgentUsage } from "./agent-usage.js";
import { readCodexSnapshot } from "./usage-comparison.js";
import { roundUsageAmount } from "./efficiency.js";

// Standard speed reference, 2026-12-18. https://learn.chatgpt.com/docs/pricing
// Neither account balances nor subscription quota percentages are request charges.
const codexRates = new Map<string, [number, number, number]>([
  ["gpt-6.3-astra", [200, 10, 1000]], ["gpt-6.2-astra", [200, 10, 1000]],
  ["gpt-6.2-sol", [50, 2.5, 250]], ["gpt-6.1-sol", [50, 2.5, 250]],
  ["gpt-6.1-terra", [25, 1.25, 125]], ["gpt-6-astra", [250, 25, 1250]],
  ["gpt-6-sol", [50, 5, 250]], ["gpt-6-luna", [2.5, 0.25, 12.5]],
]);

type Source = "codex" | "proxy" | "hook" | "antigravity";
const fingerprint = (id: string) => createHash("sha256").update(id).digest("hex");

export function usageSample(source: Source, event: ReturnType<typeof parseUsageEvent>,
    complete = true, standardCredits: number | null = null) {
  return {
    source, key: fingerprint(event.requestId), provider: event.provider, complete,
    usage: event.usage, costUsd: event.costUsd, credits: event.credits, standardCredits,
  };
}

export type AgentSample = ReturnType<typeof usageSample>;

function sessionsRoot() {
  return path.join(process.env.CODEX_HOME || path.join(os.homedir(), ".codex"), "sessions");
}

function codexSample(file: string, session: string, turn?: string): AgentSample {
  const real = fs.realpathSync(file);
  const relative = path.relative(fs.realpathSync(sessionsRoot()), real);
  if (path.isAbsolute(relative) || relative.startsWith("..") || !/^rollout-.*\.jsonl$/.test(path.basename(real))
      || !fs.statSync(real).isFile()) throw new Error("Expected a local Codex rollout");
  const { id, usage, model, complete } = readCodexSnapshot(real, session, turn);
  const rates = codexRates.get(model);
  const cached = usage.cachedInputTokens;
  const estimate = rates ? roundUsageAmount(((usage.inputTokens - cached) * rates[0]
    + cached * rates[1] + usage.outputTokens * rates[2]) / 1_000_000) : null;
  return usageSample("codex", { requestId: JSON.stringify([session, id]), provider: "openai",
    format: "normalized", usage, costUsd: null, credits: null }, complete, estimate);
}

/** Opt-in in-process snapshots only for the host's current UUIDv7 session. Never scan other chats. */
export function activeCodexUsage(platform: string): AgentSample | undefined {
  const id = process.env.CODEX_THREAD_ID;
  if (platform !== "Codex" || process.env.JEV_CODEX_USAGE !== "1" || !id
      || !/^[a-f\d]{8}-[a-f\d]{4}-7[a-f\d]{3}-[a-f\d]{4}-[a-f\d]{12}$/i.test(id)) return;
  const start = new Date(parseInt(id.replaceAll("-", "").slice(0, 12), 16));
  const local = new Date(start.getTime() - start.getTimezoneOffset() * 60_000);
  for (const day of new Set([local.toISOString().slice(0, 10), start.toISOString().slice(0, 10)])) {
    const dir = path.join(sessionsRoot(), ...day.split("-"));
    try {
      const names = fs.readdirSync(dir).filter(name => name.startsWith("rollout-") && name.endsWith(`-${id}.jsonl`));
      if (names.length === 1) return codexSample(path.join(dir, names[0]!), id);
    } catch {
      // A running rollout may still be incomplete. Never fail an MCP tool over telemetry.
    }
  }
  return undefined;
}

// The native App/CLI transcript separates new input and cache reads. SDK totals use a different format.
function antigravitySample(raw: Record<string, unknown>): AgentSample {
  const id = raw.conversationId;
  if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id) || typeof raw.transcriptPath !== "string"
      || !path.isAbsolute(raw.transcriptPath)) throw new Error("Missing Antigravity identifiers");
  const root = fs.realpathSync(path.join(os.homedir(), ".gemini"));
  const file = fs.realpathSync(raw.transcriptPath);
  const relative = path.relative(root, file);
  if (!["antigravity", "antigravity-cli", "antigravity-ide"].some(app =>
    relative === path.join(app, "brain", id, ".system_generated", "logs", "transcript.jsonl"))) {
    throw new Error("Unexpected Antigravity transcript");
  }
  const stat = fs.statSync(file);
  if (!stat.isFile() || stat.size > 128 * 1024 * 1024) throw new Error("Invalid Antigravity transcript");
  let start: number | undefined;
  const steps = new Map<number, Record<string, unknown>>();
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const step = JSON.parse(line);
    if (!Number.isSafeInteger(step.step_index) || step.step_index < 0) continue;
    if (step.type === "USER_INPUT" && step.source === "USER_EXPLICIT") {
      start = step.step_index;
      steps.clear();
    } else if (start !== undefined && step.step_index > start && step.type === "PLANNER_RESPONSE" && step.source === "MODEL") {
      steps.set(step.step_index, step);
    }
  }
  if (start === undefined) throw new Error("No Antigravity turn boundary");
  let input = 0, cached = 0, output = 0, observed = 0;
  for (const step of steps.values()) {
    const { input_tokens: fresh, cache_read_tokens: read, output_tokens: generated } = step;
    if (step.status !== "DONE" || typeof fresh !== "number" || typeof read !== "number" ||
        typeof generated !== "number" || ![fresh, read, generated].every(n => Number.isSafeInteger(n) && n >= 0)) continue;
    input += fresh + read;
    cached += read;
    output += generated;
    observed++;
  }
  const usage = observed ? { ...unknownAgentUsage(), inputTokens: input, cachedInputTokens: cached,
    outputTokens: output, totalTokens: input + output } : null;
  return usageSample("antigravity", parseUsageEvent({ requestId: id + "-" + start,
    provider: "antigravity", format: "normalized", usage }),
    observed > 0 && observed === steps.size && raw.fullyIdle === true && raw.terminationReason === "NO_TOOL_CALL");
}

/** Accept native Stop events or one provider completion from an SDK/extension. */
export function parseAgentCapture(input: unknown, platform?: string) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Expected a usage event");
  const raw = input as Record<string, unknown>;
  if (raw.hookEventName === "Stop" && platform === "Antigravity") {
    return { platform, sample: antigravitySample(raw) };
  }
  if (raw.hook_event_name === "Stop") {
    if (typeof raw.transcript_path !== "string" || typeof raw.session_id !== "string"
        || typeof raw.turn_id !== "string" || !raw.turn_id) throw new Error("Missing Codex Stop identifiers");
    return { platform: "Codex", sample: codexSample(raw.transcript_path, raw.session_id, raw.turn_id) };
  }
  if (!platform || !/^[\w .-]{1,64}$/.test(platform) || !platform.trim()) throw new Error("Specify --platform");
  const event = parseUsageEvent(raw);
  if (!/^[\w.-]{1,128}$/.test(event.provider)) throw new Error("Expected a provider identifier");
  return { platform: platform.trim(), sample: usageSample("hook", event) };
}
