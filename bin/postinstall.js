import path from "node:path";
import { fileURLToPath } from "node:url";

// An npm dependency install, CI build or npx cache fill must not change editor settings.
const prefix = process.env.npm_config_global_prefix;
const root = fileURLToPath(new URL("../", import.meta.url));
const expected = prefix && path.join(prefix, process.platform === "win32" ? "" : "lib", "node_modules", "jev-dev-harness");
if (process.env.npm_config_global === "true" && !process.env.CI && expected &&
    path.relative(expected, root) === "" && process.env.JEV_AUTO_CONFIGURE_USAGE !== "0") {
  try {
    const { syncAgentUsage } = await import("../dist/cli/agents.js");
    syncAgentUsage();
  } catch {
    console.warn("Jev agent settings could not be synchronized. Check jev-dev doctor after installation.");
  }
}
