import * as http from "node:http";
import { URL } from "node:url";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { exportAgentUsage, parseAgentUsage, unknownAgentUsage, type AgentCredits } from "../shared/agent-usage.js";
import { usageSample } from "../shared/agent-collection.js";
import { withMeasurementRun } from "../shared/measurement-ledger.js";
import { ResponseUsageObserver } from "./usage-observer.js";
import { SafeJevClient } from "../shared/typesafe-client.js";
import { recordTelemetryEvent, TelemetryCollector } from "../shared/telemetry.js";
import { decideRoute } from "./router.js";
import type { ProxyAgentTarget, ProxyOptions, ProxyServerInstance, RoutingDecision } from "./types.js";

const DEFAULT_PORTS: Record<ProxyAgentTarget, number> = {
  codex: 8790,
  claude: 8789,
  opencode: 8791,
  gemini: 8788,
  generic: 8790,
};

const DEFAULT_UPSTREAMS: Record<ProxyAgentTarget, string> = {
  codex: "https://api.openai.com",
  claude: "https://api.anthropic.com",
  opencode: "https://api.openai.com",
  gemini: "https://generativelanguage.googleapis.com",
  generic: "https://api.openai.com",
};

/**
 * Start the local Reverse Proxy HTTP server
 */
export async function startProxyServer(options: ProxyOptions = {}): Promise<ProxyServerInstance> {
  const target: ProxyAgentTarget = options.target || "generic";
  const port = options.port ?? DEFAULT_PORTS[target] ?? 8790;
  const upstreamBaseUrl =
    options.upstreamBaseUrl ||
    process.env.JEV_UPSTREAM_BASE_URL ||
    DEFAULT_UPSTREAMS[target] ||
    "https://api.openai.com";
  const quiet = options.quiet ?? false;
  const routingEnabled = options.routing !== false;
  const provider = new URL(upstreamBaseUrl).hostname;
  const platform = options.platform || (typeof options.usageMetadata?.harness === "string" ? options.usageMetadata.harness : undefined)
    || ({ codex: "Codex", claude: "Claude", gemini: "Gemini", opencode: "OpenCode", generic: "Proxy Gateway" })[target];
  if (Boolean(options.usageMetadata) !== Boolean(options.usageOutputPath)) throw new Error("Provide usageMetadata and usageOutputPath together");
  if (options.usageMetadata && routingEnabled && options.usageMetadata.jevCallsObserved !== true) throw new Error("A measured baseline must use --no-routing; declare Jev enabled otherwise");
  if (options.usageOutputPath && fs.existsSync(options.usageOutputPath)) throw new Error("Usage export already exists");
  const usageEvents: Array<Record<string, unknown>> = [];
  const usageStartedAt = new Date().toISOString();
  if (options.usageMetadata) parseAgentUsage({ ...options.usageMetadata,
    schemaVersion: 1, kind: "agent_usage", status: "completed", startedAt: usageStartedAt, endedAt: usageStartedAt,
    events: [{ requestId: "validate-metadata", provider: "unknown", format: "normalized", usage: null }] });

  const jevClient = new SafeJevClient({
    timeoutMs: options.timeoutMs || 4000,
  });

  const server = http.createServer(async (req, res) => {
    // 1. Health / status check
    const reqUrl = req.url || "/";
    if (reqUrl === "/health" || reqUrl === "/status") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          status: "ok",
          target,
          upstream: upstreamBaseUrl,
          routing: routingEnabled,
          provider: jevClient.provider,
        })
      );
      return;
    }

    // 2. Read incoming body
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", async () => {
      const requestId = randomUUID();
      const decisions = new TelemetryCollector();
      let captured = { usage: unknownAgentUsage(), costUsd: undefined as number | undefined, credits: null as AgentCredits | null };
      let decision: RoutingDecision | undefined;
      let requestModelMatches = true;
      try {
        const rawBody = Buffer.concat(chunks).toString("utf-8");
        let parsedBody: any = null;
        let isJson = false;

        try {
          if (rawBody.trim().startsWith("{") || rawBody.trim().startsWith("[")) {
            parsedBody = JSON.parse(rawBody);
            isJson = true;
          }
        } catch {
          // Non-JSON or streaming input
        }

        let modifiedBody = rawBody;

        if (isJson && parsedBody) {
          if (options.includeUsage && req.method === "POST" && parsedBody.stream === true &&
              /\/chat\/completions\/?$/.test(reqUrl.split("?")[0]!) && Array.isArray(parsedBody.messages)) {
            const stream = parsedBody.stream_options;
            if (stream === undefined || (stream && typeof stream === "object" && !Array.isArray(stream)
                && !Object.hasOwn(stream, "include_usage"))) {
              parsedBody.stream_options = { ...stream, include_usage: true };
              modifiedBody = JSON.stringify(parsedBody);
            }
          }
          // Ask Jev to decide
          const requestModel = parsedBody.model ?? /\/models\/([^/:?]+)/.exec(reqUrl)?.[1];
          requestModelMatches = !options.usageMetadata || requestModel === options.usageMetadata.model;
          decision = await withMeasurementRun(options.measurementRunId,
            () => decideRoute(parsedBody, target, jevClient, routingEnabled), decisions);

          if (decision.mode === "forced" && decision.tool) {
            if (target === "codex" && parsedBody.input) {
              parsedBody.tool_choice = { type: "function", name: decision.tool };
            } else {
              parsedBody.tool_choice = {
                type: "function",
                function: { name: decision.tool },
              };
            }
            modifiedBody = JSON.stringify(parsedBody);
          } else if (decision.mode === "none") {
            parsedBody.tool_choice = "none";
            modifiedBody = JSON.stringify(parsedBody);
          } else if (decision.mode === "hint" && decision.tool) {
            // Claude hint injection
            const hintText = `\n[Jev Router Hint: Tool '${decision.tool}' strongly matches this turn.]`;
            if (Array.isArray(parsedBody.messages) && parsedBody.messages.length > 0) {
              const lastMsg = parsedBody.messages[parsedBody.messages.length - 1];
              if (typeof lastMsg.content === "string") {
                lastMsg.content += hintText;
              }
            }
            modifiedBody = JSON.stringify(parsedBody);
          }

          if (!quiet) {
            const timeStr = new Date().toLocaleTimeString();
            console.log(
              `[${timeStr}] [jev-proxy:${target}] ${req.method} ${reqUrl} -> mode: ${decision.mode.toUpperCase()}${
                (decision as any).tool ? ` (${(decision as any).tool})` : ""
              } [${decision.latencyMs}ms]`
            );
          }
        }

        // 3. Forward request to upstream
        const targetUrl = new URL(reqUrl, upstreamBaseUrl).toString();
        const forwardHeaders: Record<string, string> = {};

        for (const [key, value] of Object.entries(req.headers)) {
          if (!value || key === "host" || key === "content-length") continue;
          forwardHeaders[key] = Array.isArray(value) ? value.join(", ") : value;
        }

        forwardHeaders["content-length"] = Buffer.byteLength(modifiedBody).toString();

        const upstreamRes = await fetch(targetUrl, {
          method: req.method || "POST",
          headers: forwardHeaders,
          body: req.method !== "GET" && req.method !== "HEAD" ? modifiedBody : undefined,
        });

        // 4. Pipe upstream response back to agent client
        const resHeaders: Record<string, string> = {};
        upstreamRes.headers.forEach((val, key) => {
          resHeaders[key] = val;
        });

        res.writeHead(upstreamRes.status, resHeaders);
        const observer = decision || options.usageMetadata ? new ResponseUsageObserver(
          upstreamRes.headers.get("content-type")?.includes("text/event-stream") ?? false) : undefined;

        if (upstreamRes.body) {
          const reader = upstreamRes.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            observer?.push(value);
            res.write(value);
          }
        }
        if (observer && upstreamRes.ok && requestModelMatches) {
          const result = observer.finish(provider);
          if (!options.usageMetadata || !result.model || result.model === options.usageMetadata.model) {
            captured = { usage: result.usage, costUsd: result.costUsd, credits: result.credits ?? null };
          }
        }
        res.end();
      } catch (err) {
        if (!quiet) {
          console.error(`[jev-proxy error] ${(err as Error).message}`);
        }
        if (!res.headersSent) {
          res.writeHead(502, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Bad Gateway", message: (err as Error).message }));
        }
      } finally {
        const event = { requestId, provider, format: "normalized" as const, ...captured, costUsd: captured.costUsd ?? null };
        if (options.usageMetadata) usageEvents.push(event);
        if (decision) {
          recordTelemetryEvent({
            type: "proxy_turn", agent: target, mode: decision.mode, platform,
            tool: decision.tool, confidence: decision.confidence, latencyMs: decision.latencyMs ?? 0,
            harness: `Proxy (${target})`, provider: decision.provider || jevClient.provider,
            decisionMetrics: decisions.getMetrics(), agentUsage: usageSample("proxy", event),
          });
        }
      }
    });
  });

  return new Promise((resolve, reject) => {
    server.listen(port, "127.0.0.1", () => {
      if (!quiet) {
        console.log(`\n======================================================`);
        console.log(`        🔮 JEV REVERSE PROXY GATEWAY ACTIVE           `);
        console.log(`======================================================`);
        console.log(`  Target Agent:    ${target.toUpperCase()}`);
        console.log(`  Local Gateway:   http://127.0.0.1:${port}`);
        console.log(`  Upstream Target: ${upstreamBaseUrl}`);
        console.log(`  AI Provider:     ${jevClient.provider.toUpperCase()} (${jevClient.modelName})`);
        console.log(`  Routing:         ${routingEnabled ? "ENABLED (Jev System One)" : "PASSTHROUGH ONLY"}`);
        console.log(`======================================================\n`);
      }

      resolve({
        port: (server.address() as { port: number }).port,
        target,
        upstreamBaseUrl,
        close: () =>
          new Promise<void>((resClose, rejectClose) => {
            server.close(() => {
              try {
                if (options.usageOutputPath) exportAgentUsage(options.usageOutputPath, { ...options.usageMetadata,
                  schemaVersion: 1, kind: "agent_usage", status: "completed", startedAt: usageStartedAt,
                  endedAt: new Date().toISOString(), events: usageEvents });
                resClose();
              } catch (error) { rejectClose(error); }
            });
          }),
      });
    });

    server.on("error", (err) => reject(err));
  });
}
