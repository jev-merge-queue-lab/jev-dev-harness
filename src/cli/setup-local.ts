import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { isDeepStrictEqual, parseEnv } from "node:util";
import ignore from "ignore";
import { getAgentRuleContent } from "./doctor.js";
import { readSettings, saveSettings, isSystemDirectory } from "./settings-file.js";
import { ensureGitignoreJevCache } from "../shared/ignore.js";

export class LocalSetupError extends Error {}

export function readProjectSettings() {
  const dir = fs.realpathSync(process.cwd());
  if (isSystemDirectory(dir) || [os.homedir(), os.tmpdir()].some(root => path.relative(fs.realpathSync(root), dir) === "")) {
    throw new LocalSetupError("Choose a project directory for --local. Run jev-dev setup without --local for global settings.");
  }
  const file = path.join(dir, ".env");
  const github = fs.lstatSync(path.join(dir, ".github"), { throwIfNoEntry: false });
  if (github && !github.isDirectory()) throw new LocalSetupError("Expected a regular .github directory.");

  for (let base = dir; ; base = path.dirname(base)) {
    if (fs.existsSync(path.join(base, ".git"))) {
      const tracked = execFileSync("git", ["ls-files", "--", ".env"], { cwd: dir, encoding: "utf8", stdio: "pipe" });
      if (tracked.trim()) throw new LocalSetupError("The project's .env is tracked by Git. Choose an untracked .env or use global setup.");
      break;
    }
    if (base === path.dirname(base)) break;
  }
  const before = readSettings(file);
  return { dir, file, before, values: parseEnv(before ?? "") };
}

function mergeEnv(before: string, values: Record<string, string>) {
  const newline = before.includes("\r\n") ? "\r\n" : "\n";
  const original = parseEnv(before);
  let text = before;
  for (const [key, value] of Object.entries(values)) {
    if (original[key] === value) continue;
    if (/[\r\n\0]/.test(value)) throw new LocalSetupError("Expected single-line provider settings.");
    const entry = key + "=" + value;
    const pattern = new RegExp("^([\\t ]*(?:export[\\t ]+)?)" + key + "[\\t ]*=[^\\r\\n]*", "gm");
    if (pattern.test(text)) text = text.replace(pattern, (_, prefix) => prefix + entry);
    else text += (text && !text.endsWith("\n") ? newline : "") + entry + newline;
  }
  // Refuse ambiguous edits, including a matching line inside another multiline value.
  if (!isDeepStrictEqual({ ...parseEnv(text) }, { ...original, ...values })) {
    throw new LocalSetupError("Cannot safely update this .env. Check quoted or multiline settings.");
  }
  return text;
}

export function saveProjectSettings(project: ReturnType<typeof readProjectSettings>, values: Record<string, string>) {
  const { dir, file, before } = project;
  const content = mergeEnv(before ?? "", values);
  const ignoreFile = path.join(dir, ".gitignore");
  const rules = readSettings(ignoreFile);
  if (!ignore().add(rules ?? "").ignores(".env")) {
    const newline = rules?.includes("\r\n") ? "\r\n" : "\n";
    saveSettings(ignoreFile, rules, (rules ?? "") + (rules && !rules.endsWith("\n") ? newline : "") + "/.env" + newline);
  }
  if (!ensureGitignoreJevCache(dir).ignored) throw new LocalSetupError("Cannot update the project's .gitignore.");
  saveSettings(file, before, content);
  console.log("  ✓ Updated local .env at " + file);

  const ruleContent = getAgentRuleContent();
  fs.mkdirSync(path.join(dir, ".github"), { recursive: true });
  for (const name of ["CODEX.md", "CLAUDE.md", "GEMINI.md", ".clinerules", ".cursorrules",
    ".windsurfrules", ".github/copilot-instructions.md"]) {
    const target = path.join(dir, name);
    if (fs.existsSync(target)) continue;
    fs.writeFileSync(target, ruleContent, { flag: "wx" });
    console.log("  ✓ Created " + name);
  }
}
