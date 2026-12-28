import { appendFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { format } from "node:util";

export const MAX_LOG_BYTES = 1024 * 1024;

const SECRET_NAME = /(?:password|passwd|secret|token|api[_-]?key)/i;
const METHODS = ["log", "info", "warn", "error", "debug"];

export function redactLogText(value, env = process.env) {
  let text = String(value ?? "");
  for (const [name, secret] of Object.entries(env)) {
    if (SECRET_NAME.test(name) && typeof secret === "string" && secret.length >= 8) {
      text = text.split(secret).join("[REDACTED]");
    }
  }
  text = text.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]");
  text = text.replace(
    /((?:"|')?(?:password|passwd|secret|token|api[_-]?key)(?:"|')?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
    (match, prefix) => {
      const rawValue = match.slice(prefix.length);
      const quote = rawValue.startsWith('"') ? '"' : rawValue.startsWith("'") ? "'" : "";
      return `${prefix}${quote}[REDACTED]${quote}`;
    },
  );
  text = text.replace(/(https?:\/\/[^:\s/@]+:)[^@\s/]+@/gi, "$1[REDACTED]@");
  return text;
}

export function initializeLogFile(filePath) {
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(
    filePath,
    `Archantum Bot console log
Generated automatically. Sensitive values are redacted.
Started: ${new Date().toISOString()}

`,
    "utf8",
  );
}

export function appendLog(filePath, source, value, env = process.env) {
  if (!filePath) return;
  try {
    mkdirSync(path.dirname(filePath), { recursive: true });
    const safeText = redactLogText(value, env).replace(/\r/g, "\n");
    const lines = safeText.split("\n");
    const timestamp = new Date().toISOString();
    const output = lines
      .filter((line, index) => line.length > 0 || index < lines.length - 1)
      .map((line) => `[${timestamp}] [${source}] ${line}\n`)
      .join("");
    if (output) appendFileSync(filePath, output, "utf8");

    const stats = statSync(filePath);
    if (stats.size > MAX_LOG_BYTES) {
      const data = readFileSync(filePath);
      const tail = data.subarray(Math.max(0, data.length - MAX_LOG_BYTES));
      const newline = tail.indexOf(0x0a);
      writeFileSync(filePath, newline >= 0 ? tail.subarray(newline + 1) : tail);
    }
  } catch {
    // Logging must never interrupt the Bot or MCP transport.
  }
}

export function installConsoleLogCapture(filePath, source) {
  const marker = Symbol.for("archantum.console-log-capture");
  if (console[marker]) return;
  Object.defineProperty(console, marker, { value: true, configurable: false });

  for (const method of METHODS) {
    const original = console[method].bind(console);
    console[method] = (...args) => {
      try {
        appendLog(filePath, source, format(...args));
      } catch {
        // Preserve the original console behavior if file logging fails.
      }
      original(...args);
    };
  }
}
