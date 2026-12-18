import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

export function isSystemDirectory(dir: string): boolean {
  if (path.parse(dir).root === dir) return true;
  const protectedDirs = process.platform === "win32"
    ? [process.env.SystemRoot, process.env.WINDIR, process.env.ProgramFiles, process.env["ProgramFiles(x86)"],
        process.env.ProgramData, path.join(path.parse(dir).root, "Windows")]
    : ["/etc", "/private/etc", "/usr", "/bin", "/sbin", "/boot", "/dev", "/proc", "/sys", "/System", "/Library"];
  return protectedDirs.some(root => {
    if (!root) return false;
    const relative = path.relative(root, dir);
    return relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative);
  });
}

export function readSettings(file: string): string | undefined {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return undefined;
  if (!stat.isFile() || stat.nlink !== 1) throw new Error("Expected a regular settings file");
  return fs.readFileSync(file, "utf8");
}

// Avoid partial settings files and preserve restrictive permissions on replacement.
export function saveSettings(file: string, before: string | undefined, content: string) {
  if (before === content) return;
  if (isSystemDirectory(fs.realpathSync(path.dirname(file)))) throw new Error("Protected settings directory");
  const temp = file + "." + randomUUID() + ".tmp";
  const body = before?.startsWith("\uFEFF") && !content.startsWith("\uFEFF") ? "\uFEFF" + content : content;
  fs.writeFileSync(temp, body, { flag: "wx", mode: 0o600 });
  try {
    if (readSettings(file) !== before) throw new Error("Settings changed while configuring");
    if (before !== undefined) fs.chmodSync(temp, fs.statSync(file).mode & 0o777);
    fs.renameSync(temp, file);
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
}
