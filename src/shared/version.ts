import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

let cachedVersion: string | null = null;
let cachedLocation: string | null = null;

export interface HarnessPackageInfo {
  version: string;
  location: string;
}

/**
 * Dynamically resolves the root package.json for jev-dev-harness
 */
export function getHarnessPackageInfo(): HarnessPackageInfo {
  if (cachedVersion && cachedLocation) {
    return { version: cachedVersion, location: cachedLocation };
  }

  try {
    let currentDir = path.dirname(fileURLToPath(import.meta.url));
    // Walk up up to 5 levels to find jev-dev-harness package.json
    for (let i = 0; i < 5; i++) {
      const candidate = path.join(currentDir, "package.json");
      if (fs.existsSync(candidate)) {
        try {
          const pkg = JSON.parse(fs.readFileSync(candidate, "utf8"));
          if (pkg.name === "jev-dev-harness") {
            cachedVersion = pkg.version;
            cachedLocation = path.dirname(candidate);
            return { version: cachedVersion!, location: cachedLocation! };
          }
        } catch {
          // Continue searching
        }
      }
      const parent = path.dirname(currentDir);
      if (parent === currentDir) break;
      currentDir = parent;
    }
  } catch {
    // Non-critical fallback
  }

  return {
    version: cachedVersion || "0.2.25",
    location: cachedLocation || process.cwd(),
  };
}

/**
 * Returns the current harness version string (e.g. "0.2.5")
 */
export function getHarnessVersion(): string {
  return getHarnessPackageInfo().version;
}

/** A long-lived MCP process can still serve the previous build after npm replaces it. */
export function inspectMcpRuntime(loaded = getHarnessPackageInfo()) {
  let diskVersion: string | null = null;
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(loaded.location, "package.json"), "utf8"));
    if (pkg.name === "jev-dev-harness" && typeof pkg.version === "string" && /^\d+\.\d+\.\d+([+-][\w.-]+)?$/.test(pkg.version)) {
      diskVersion = pkg.version;
    }
  } catch {
    // npm may temporarily remove the package during replacement.
  }
  return { loadedVersion: loaded.version, diskVersion,
    restartRequired: diskVersion === null ? null : diskVersion !== loaded.version };
}
