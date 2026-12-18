import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { fileURLToPath } from "node:url";
import { parse } from "smol-toml";

type Config = Record<string, unknown>;
type Mode = "setup" | "sync" | "inspect" | "remove";
type Collection = "codex-stop" | "antigravity-stop" | "jev-only" | "disabled" | "not-configured" | "needs-review";
type Target = { name: string; platform: string; path: string };
export type AgentStatus = Target & { detected: boolean; configured: boolean; collection: Collection };

function object(value: unknown): Config {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected a configuration object");
  return value as Config;
}

function targets(): Target[] {
  const home = os.homedir();
  const app = process.platform === "win32" ? process.env.APPDATA || path.join(home, "AppData", "Roaming")
    : process.platform === "darwin" ? path.join(home, "Library", "Application Support") : path.join(home, ".config");
  const extension = (id: string) => path.join(app, "Code", "User", "globalStorage", id, "settings", "cline_mcp_settings.json");
  const codex = process.env.CODEX_HOME || path.join(home, ".codex");
  const google = path.join(home, ".gemini");
  const current = path.join(google, "config", "mcp_config.json");
  const legacy = ["antigravity", "antigravity-ide"].map(dir => path.join(google, dir, "mcp_config.json"));
  const list: Target[] = [
    { name: "Codex Desktop", platform: "Codex", path: path.join(codex, "config.toml") },
    { name: "Antigravity", platform: "Antigravity", path: current },
    { name: "Claude Desktop", platform: "Claude", path: path.join(app, "Claude", "claude_desktop_config.json") },
    { name: "Cursor", platform: "Cursor", path: path.join(home, ".cursor", "mcp.json") },
    { name: "Windsurf", platform: "Windsurf", path: path.join(home, ".codeium", "windsurf", "mcp_config.json") },
    { name: "Trae", platform: "Trae", path: path.join(home, ".trae", "mcp.json") },
    { name: "VSCode (Cline)", platform: "Cline", path: extension("saoudrizwan.claude-dev") },
    { name: "VSCode (Roo Code)", platform: "Roo Code", path: extension("rooveterinaryinc.roo-cline") },
    { name: "VSCode (Continue)", platform: "Continue", path: path.join(home, ".continue", "config.json") },
  ];
  for (const file of legacy) {
    if (fs.existsSync(file) || (!fs.existsSync(path.dirname(current)) && fs.existsSync(path.dirname(file)))) {
      list.push({ name: "Antigravity (legacy)", platform: "Antigravity", path: file });
    }
  }
  return list;
}

function read(file: string): string | undefined {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return undefined;
  if (!stat.isFile() || stat.nlink !== 1) throw new Error("Expected a regular settings file");
  return fs.readFileSync(file, "utf8");
}

// Avoid partial settings files and preserve restrictive permissions on replacement.
function save(file: string, before: string | undefined, content: string) {
  if (before === content) return;
  const temp = file + "." + randomUUID() + ".tmp";
  const body = before?.startsWith("\uFEFF") ? "\uFEFF" + content : content;
  fs.writeFileSync(temp, body, { flag: "wx", mode: 0o600 });
  try {
    if (read(file) !== before) throw new Error("Settings changed while configuring");
    if (before !== undefined) fs.chmodSync(temp, fs.statSync(file).mode & 0o777);
    fs.renameSync(temp, file);
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
}

function json(before: string | undefined) {
  return before === undefined ? {} : object(JSON.parse(before.replace(/^\uFEFF/, "")));
}

function jsonAgent(target: Target, mode: Mode, env: Record<string, string>, before?: string): Collection {
  const config = json(before);
  const servers = config.mcpServers === undefined ? {} : object(config.mcpServers);
  const key = ["jev-dev", "jev_dev", "jev-dev-harness", "jev-mcp"].find(k => Object.hasOwn(servers, k));
  if (!key && mode !== "setup") return "not-configured";
  const server: Config = key ? object(servers[key]) : { command: "npx", args: ["-y", "jev-dev-harness"] };
  if (typeof server.command !== "string" || !server.command || server.url || server.serverUrl) return "needs-review";
  if (mode === "remove") {
    if (key === "jev-dev") {
      delete servers[key];
      save(target.path, before, JSON.stringify(config, null, 2));
    }
    return "not-configured";
  }
  if (server.disabled === true || server.enabled === false) return "disabled";
  const current = server.env === undefined ? {} : object(server.env);
  if (mode !== "inspect") {
    // A custom launcher must never receive new credentials from the wizard.
    const managed = server.command === "npx" && isDeepStrictEqual(server.args, ["-y", "jev-dev-harness"]);
    const next = { JEV_CLIENT_PLATFORM: target.platform, ...current, ...(managed ? env : {}) };
    if (!key || !isDeepStrictEqual(current, next)) {
      servers[key ?? "jev-dev"] = { ...server, env: next };
      config.mcpServers = servers;
      save(target.path, before, JSON.stringify(config, null, 2));
    }
  }
  return "jev-only";
}

function antigravityHook(mode: Mode): Collection {
  const file = path.join(os.homedir(), ".gemini", "config", "hooks.json");
  const before = read(file);
  const config = json(before);
  const name = "jev-dev-harness-usage";
  // Never resolve an executable from an untrusted workspace or download code on each turn.
  const cli = fileURLToPath(new URL("../../bin/jev-dev.js", import.meta.url));
  if ([process.execPath, cli].some(p => /["%!`$\r\n]/.test(p))) return "needs-review";
  const command = `"${process.execPath}" "${cli}" efficiency capture --platform Antigravity`;
  const definition = { Stop: [{ type: "command", command, timeout: 10 }] };
  const existing = config[name];
  if (existing !== undefined && !isDeepStrictEqual(existing, definition)) {
    if (object(existing).enabled === false) return "disabled";
    return "needs-review";
  }
  if (mode === "remove") {
    if (existing) {
      delete config[name];
      save(file, before, JSON.stringify(config, null, 2));
    }
    return "not-configured";
  }
  if (existing) return "antigravity-stop";
  if (mode === "inspect" || process.env.JEV_AUTO_CONFIGURE_USAGE === "0") return "jev-only";
  if (before?.includes("efficiency capture")) return "needs-review";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  config[name] = definition;
  save(file, before, JSON.stringify(config, null, 2));
  return "antigravity-stop";
}

const stopHook = (server: string) => ({
  type: "mcp_tool", server, tool: "jev_capture_codex_usage",
  input: { session_id: "${session_id}", turn_id: "${turn_id}", transcript_path: "${transcript_path}" },
});

function codexHook(file: string, server: string, mode: Mode): Collection {
  const before = read(file);
  const config = json(before);
  const hooks = config.hooks === undefined ? {} : object(config.hooks);
  const stops = hooks.Stop === undefined ? [] : hooks.Stop;
  if (!Array.isArray(stops)) throw new Error("Invalid Stop hooks");
  const hook = stopHook(server);
  const groups = stops.map(group => {
    const items = object(group).hooks;
    if (!Array.isArray(items)) throw new Error("Invalid Stop group");
    return items.map(object);
  });
  if (mode === "remove") {
    if (!groups.flat().some(item => isDeepStrictEqual(item, hook))) return "not-configured";
    hooks.Stop = stops.flatMap((group, index) => {
      const original = groups[index]!;
      const remaining = original.filter(item => !isDeepStrictEqual(item, hook));
      return original.length && !remaining.length ? [] : [{ ...group, hooks: remaining }];
    });
  } else {
    if (groups.flat().some(item => isDeepStrictEqual(item, hook) ||
        (item.type === "command" && item.command === "jev-dev efficiency capture"))) return "codex-stop";
    if (groups.flat().some(item => item.tool === hook.tool || (typeof item.command === "string" &&
        item.command.includes("efficiency capture")))) return "needs-review";
    if (mode === "inspect") return "jev-only";
    hooks.Stop = [...stops, { hooks: [hook] }];
  }
  config.hooks = hooks;
  save(file, before, JSON.stringify(config, null, 2));
  return mode === "remove" ? "not-configured" : "codex-stop";
}

function codexAgent(file: string, mode: Mode, env: Record<string, string>, before?: string): Collection {
  const home = path.dirname(file);
  const hooks = path.join(home, "hooks.json");
  const text = (before ?? "").replace(/^\uFEFF/, "");
  const config = parse(text, { integersAsBigInt: true });
  const servers = config.mcp_servers === undefined ? {} : object(config.mcp_servers);
  const key = ["jev_dev", "jev-dev"].find(k => Object.hasOwn(servers, k)) ?? "jev_dev";
  const server = servers[key] === undefined ? undefined : object(servers[key]);
  const header = "mcp_servers." + key;
  if (mode === "remove") {
    codexHook(hooks, key, "remove");
    if (server && key === "jev_dev") {
      const next = text.replace(/^\[mcp_servers\.jev_dev(?:\.[^\]\r\n]+)?\][^\n]*\n?[\s\S]*?(?=^\[|(?![\s\S]))/gm, "");
      delete servers[key];
      if (!Object.keys(servers).length) delete config.mcp_servers;
      if (!isDeepStrictEqual(parse(next, { integersAsBigInt: true }), config)) return "needs-review";
      save(file, before, next);
    }
    return "not-configured";
  }
  if (!server && mode !== "setup") return "not-configured";
  if (server && (server.enabled === false || server.disabled === true)) return "disabled";
  if (server && (typeof server.command !== "string" || !server.command || server.url)) return "needs-review";
  const features = config.features === undefined ? {} : object(config.features);
  const previous = server?.env === undefined ? {} : object(server.env);
  const disabled = features.hooks === false || features.codex_hooks === false ||
    (mode !== "inspect" && process.env.JEV_AUTO_CONFIGURE_USAGE === "0") ||
    (previous.JEV_CODEX_USAGE !== undefined && previous.JEV_CODEX_USAGE !== "1");
  const additions: Config = { JEV_CLIENT_PLATFORM: "Codex", ...(!server ? env : {}) };
  if (!disabled) {
    additions.JEV_CODEX_USAGE = "1";
    if (process.env.CODEX_HOME) additions.CODEX_HOME = home;
  }
  for (const k of Object.keys(previous)) delete additions[k];
  if (mode !== "inspect" && Object.keys(additions).length) {
    const entries = Object.entries(additions).map(([k, v]) => k + " = " + JSON.stringify(v));
    const lines = entries.join("\n");
    let next = text;
    if (!server) {
      next += '\n[' + header + ']\ncommand = "npx"\nargs = ["-y", "jev-dev-harness"]\nstartup_timeout_sec = 60.0\n';
      for (const tool of ["jev_rank_context", "jev_guard_check", "jev_review_patch", "jev_lint_semantic"]) {
        next += '\n[' + header + '.tools.' + tool + ']\napproval_mode = "approve"\n';
      }
    }
    if (server?.env === undefined) {
      next += "\n[" + header + ".env]\n" + lines + "\n";
    } else {
      const section = new RegExp("^\\[mcp_servers\\." + key + "\\.env\\][ \\t]*(?:#[^\\r\\n]*)?\\r?$", "m");
      if (section.test(next)) {
        next = next.replace(section, match => match + "\n" + lines);
      } else {
        // Inline env tables cannot be re-opened. Validate the resulting document below.
        const start = text.indexOf("[" + header + "]");
        if (start < 0) return "needs-review";
        const body = text.slice(start);
        const inline = /^[ \t]*env[ \t]*=[ \t]*\{/m;
        if (!inline.test(body)) return "needs-review";
        next = text.slice(0, start) + body.replace(inline, match =>
          match + entries.join(", ") + (Object.keys(previous).length ? ", " : ""));
      }
    }
    const checked = parse(next, { integersAsBigInt: true });
    if (server) {
      server.env = Object.assign(server.env ?? parse(""), additions);
      if (!isDeepStrictEqual(checked, config)) return "needs-review";
    }
    save(file, before, next);
  }
  if (disabled) return "jev-only";
  if (config.hooks !== undefined) return "needs-review";
  return codexHook(hooks, key, mode);
}

export function configureAgents(mode: Mode, env: Record<string, string> = {}): AgentStatus[] {
  const results: AgentStatus[] = [];
  const seen = new Set<string>();
  for (const target of targets()) {
    const status: AgentStatus = { ...target, detected: false, configured: false, collection: "not-configured" };
    try {
      const file = target.path;
      const exists = fs.existsSync(file);
      status.detected = exists || fs.existsSync(path.dirname(file));
      if (exists) {
        const real = fs.realpathSync(file);
        if (seen.has(real)) continue;
        seen.add(real);
      }
      if (status.detected && path.isAbsolute(file)) {
        const before = read(file);
        status.collection = target.platform === "Codex" ? codexAgent(file, mode, env, before)
          : jsonAgent(target, mode, env, before);
        status.configured = status.collection === "codex-stop" || status.collection === "jev-only";
      }
    } catch {
      // Parse errors and paths may contain private data. Isolate each client.
      status.collection = "needs-review";
    }
    results.push(status);
  }
  const google = results.filter(agent => agent.platform === "Antigravity" && agent.configured);
  if (google.length || mode === "remove") {
    try {
      const collection = antigravityHook(mode);
      for (const agent of google) agent.collection = collection;
    } catch {
      for (const agent of google) agent.collection = "needs-review";
      if (mode === "remove") console.warn("Check the Antigravity Jev usage hook manually.");
    }
  }
  return results;
}

export function syncAgentUsage(env?: Record<string, string>) {
  if (!env && process.env.JEV_AUTO_CONFIGURE_USAGE === "0") return;
  for (const agent of configureAgents(env ? "setup" : "sync", env)) {
    if (!agent.detected) continue;
    const message = {
      "codex-stop": "Jev + Codex Stop hook registered. Review trust in /hooks after restarting Codex.",
      "antigravity-stop": "Jev + Antigravity Stop hook registered. Only available transcript counters are recorded.",
      "jev-only": "Jev usage only. Host tokens and debits require a supported usage source.",
      disabled: "Disabled settings preserved.",
      "not-configured": "No Jev MCP registration. Run jev-dev setup to register detected agents.",
      "needs-review": "Check existing settings, file permissions or hook conflicts.",
    }[agent.collection];
    console.log("  " + agent.name + " — " + message);
  }
}
