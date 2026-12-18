import { parseAgentCapture } from "../shared/agent-collection.js";
import { recordTelemetryEvent } from "../shared/telemetry.js";

export async function captureAgentUsage(options: { platform?: string }) {
  try {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      size += chunk.length;
      if (size > 1024 * 1024) throw new Error("Oversized hook input");
      chunks.push(chunk);
    }
    const { platform, sample } = parseAgentCapture(JSON.parse(Buffer.concat(chunks).toString("utf8")), options.platform);
    const event = recordTelemetryEvent({ type: "agent_usage", platform, agentUsage: sample,
      provider: sample.provider, latencyMs: 0 });
    if (!event) throw new Error("Failed to store counters");
    console.log(sample.source === "antigravity" ? JSON.stringify({ decision: "allow" }) : "{}");
  } catch {
    // JSON errors and filesystem exceptions can contain prompts or private paths.
    console.error("Jev could not capture usage. Check hook input, session identifiers and local telemetry permissions.");
    process.exitCode = 1;
  }
}
