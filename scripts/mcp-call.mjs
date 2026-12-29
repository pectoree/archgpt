import { readFile, mkdir, writeFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const ALLOWED_TOOLS = new Set([
  // Read-only inspection and source mirroring. No production writes or server mutations.
  "rp_sftp_status", "rp_sftp_log_tail", "rp_github_source_sync", "set_server_root",
  "get_status", "get_players", "get_rules", "get_server_diagnostics",
  "file_read", "file_read_many", "file_grep", "file_search", "file_tree", "file_list",
  "textdraw_list", "textdraw_import", "textdraw_preview", "textdraw_screenshot", "textdraw_create", "textdraw_update",
  "txd_scan", "txd_open", "model_scan", "model_preview",
]);

const SECRET_KEY = /(pass(word)?|token|secret|api.?key|credential|authorization|private.?key)/i;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function assertAllowedTool(tool) {
  if (!ALLOWED_TOOLS.has(tool)) throw new Error("Tool tidak diizinkan oleh relay: " + String(tool));
}
export function assertTextdrawMutationArgs(tool, args) {
  if (tool !== "textdraw_create" && tool !== "textdraw_update") return;
  if (args?.project !== "assistanttest") {
    throw new Error("TextDraw mutation relay hanya boleh memakai project assistanttest.");
  }
  if (tool === "textdraw_create" && args?.name !== "AssistantProbe") {
    throw new Error("TextDraw create relay hanya boleh membuat AssistantProbe.");
  }
  if (tool === "textdraw_update" && args?.textdraw !== "AssistantProbe") {
    throw new Error("TextDraw update relay hanya boleh mengubah AssistantProbe.");
  }
}
export function assertValidId(id) {
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw new Error("ID tidak valid.");
}
export function assertSafeArgs(args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("args harus berupa object JSON.");
  const walk = (value, at = "args") => {
    if (Array.isArray(value)) return value.forEach((item, index) => walk(item, at + "[" + index + "]"));
    if (value && typeof value === "object") {
      for (const [key, item] of Object.entries(value)) {
        if (SECRET_KEY.test(key)) throw new Error("Field sensitif tidak boleh dimasukkan ke command commit: " + at + "." + key);
        if (["address", "host"].includes(key.toLowerCase())) throw new Error("Override host/address tidak diizinkan oleh relay: " + at + "." + key);
        if (key.toLowerCase() === "create" && item === true) throw new Error("Pembuatan workspace baru tidak diizinkan oleh relay: " + at + "." + key);
        if (key.toLowerCase() === "serve" && item === true) throw new Error("Preview server tidak boleh dijalankan melalui relay: " + at + "." + key);
        walk(item, at + "." + key);
      }
    }
  };
  walk(args);
}
export async function assertUniqueId(id, root) {
  assertValidId(id);
  try { await stat(path.join(root, id)); throw new Error("ID sudah pernah dieksekusi: " + id); }
  catch (error) { if (error?.code !== "ENOENT") throw error; }
}
export function sanitizeValue(value, secrets = []) {
  if (Array.isArray(value)) return value.map((v) => sanitizeValue(v, secrets));
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = SECRET_KEY.test(key) ? "[REDACTED]" : sanitizeValue(item, secrets);
    return out;
  }
  if (typeof value !== "string") return value;
  let text = value;
  for (const secret of secrets.filter((v) => typeof v === "string" && v.length >= 8)) text = text.split(secret).join("[REDACTED]");
  text = text.replace(/((?:password|passwd|token|secret|api[_-]?key|authorization|credential)\s*[:=]\s*)[^\s,;]+/gi, "$1[REDACTED]");
  text = text.replace(/(ssh-rsa|ssh-ed25519)\s+[A-Za-z0-9+/=]{40,}/g, "[SSH KEY REDACTED]");
  return text;
}
function decodeResponse(body, type) {
  if (type.includes("text/event-stream")) {
    const messages = [];
    for (const block of body.split(/\r?\n\r?\n/)) {
      const data = block.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
      if (data && data !== "[DONE]") { try { messages.push(JSON.parse(data)); } catch {} }
    }
    return messages.at(-1) || { raw: body };
  }
  try { return JSON.parse(body); } catch { return { raw: body }; }
}
async function post(endpoint, key, payload, session, timeout) {
  const headers = { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "Bearer " + key };
  if (session) headers["mcp-session-id"] = session;
  let response;
  try {
    response = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify(payload), signal: AbortSignal.timeout(timeout) });
  } catch (error) {
    throw new Error("HTTP transport error: " + (error?.name === "TimeoutError" ? "request timed out" : error?.message || "network failure"));
  }
  const body = await response.text();
  const parsed = decodeResponse(body, response.headers.get("content-type") || "");
  if (!response.ok) throw new Error("HTTP " + response.status + " " + response.statusText + ": " + JSON.stringify(parsed));
  if (parsed?.error) throw new Error("JSON-RPC error " + parsed.error.code + ": " + (parsed.error.message || JSON.stringify(parsed.error)));
  return { parsed, session: response.headers.get("mcp-session-id") || session };
}
export async function callMcpTool({ endpoint, apiKey, tool, args = {}, timeoutMs = 120000 }) {
  assertAllowedTool(tool);
  assertTextdrawMutationArgs(tool, args);
  if (!endpoint || !apiKey) throw new Error("MCP_ENDPOINT dan MCP_API_KEY wajib tersedia.");
  const url = new URL(endpoint);
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("MCP_ENDPOINT harus HTTPS.");
  const init = await post(url.href, apiKey, {
    jsonrpc: "2.0", id: 1, method: "initialize",
    params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "archantum-github-actions-relay", version: "1.0.0" } },
  }, undefined, Math.min(timeoutMs, 20000));
  if (!init.parsed?.result) throw new Error("Initialize gagal: " + JSON.stringify(init.parsed));
  if (init.session) {
    const response = await fetch(url.href, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "Bearer " + apiKey, "mcp-session-id": init.session },
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("HTTP " + response.status + " saat notifications/initialized: " + await response.text());
  }
  const called = await post(url.href, apiKey, {
    jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: tool, arguments: args },
  }, init.session, timeoutMs);
  if (!called.parsed?.result) throw new Error("tools/call gagal: " + JSON.stringify(called.parsed));
  return called.parsed.result;
}
export async function writeResult({ outputDir, id, tool, args, result, error, secrets = [], executedAt = new Date().toISOString(), apiKeyFingerprint = "unavailable" }) {
  assertValidId(id);
  await mkdir(outputDir, { recursive: true });
  const textParts = [];
  let png = null;
  for (const item of result?.content || []) {
    if (item?.type === "text" && typeof item.text === "string") textParts.push(sanitizeValue(item.text, secrets));
    if (item?.type === "image" && typeof item.data === "string") {
      const bytes = Buffer.from(item.data, "base64");
      if (item.mimeType === "image/png" && bytes.subarray(0, 8).equals(PNG_SIGNATURE)) png = bytes;
      else textParts.push("[Image tidak disimpan: hanya PNG valid yang didukung.]");
    }
  }
  const status = error ? "ERROR" : result?.isError ? "TOOL ERROR" : "SUCCESS";
  const output = [
    "# Archantum MCP Relay Result", "",
    "- ID: " + id, "- Status: " + status, "- Tool: " + tool, "- Executed at: " + executedAt,
    "- MCP_API_KEY SHA-256 fingerprint (first 8 hex): " + apiKeyFingerprint, "",
    "## Arguments (secrets redacted)", "", "~~~json",
    JSON.stringify(sanitizeValue(args, secrets), null, 2), "~~~", "",
    "## Tool output", "",
    error ? sanitizeValue(error, secrets) : (textParts.join("\n\n") || "[No text content]"),
    png ? "\nScreenshot: screenshot.png" : "", "",
  ].join("\n");
  await writeFile(path.join(outputDir, "result.md"), output, "utf8");
  if (png) await writeFile(path.join(outputDir, "screenshot.png"), png);
  return { screenshot: Boolean(png), status };
}
function parseArgs(argv) {
  const options = {};
  for (let i = 2; i < argv.length; i += 2) {
    if (!argv[i]?.startsWith("--") || argv[i + 1] === undefined) throw new Error("Argumen CLI tidak valid.");
    options[argv[i].slice(2)] = argv[i + 1];
  }
  return options;
}
async function main() {
  const options = parseArgs(process.argv);
  const command = JSON.parse(await readFile(options.command || ".archantum/command.json", "utf8"));
  assertValidId(command.id);
  assertAllowedTool(command.tool);
  assertSafeArgs(command.args);
  assertTextdrawMutationArgs(command.tool, command.args);
  const outputDir = path.join(options.output || ".archantum/results", command.id);
  const secrets = [process.env.MCP_API_KEY, process.env.MCP_PATH_SECRET, process.env.MCP_ENDPOINT];
  const apiKeyFingerprint = process.env.MCP_API_KEY
    ? createHash("sha256").update(process.env.MCP_API_KEY, "utf8").digest("hex").slice(0, 8)
    : "missing";
  process.stdout.write("MCP_API_KEY SHA-256 fingerprint (first 8 hex): " + apiKeyFingerprint + "\n");
  let result, error;
  try {
    const base = process.env.MCP_ENDPOINT;
    const secret = process.env.MCP_PATH_SECRET;
    if (!base || !secret) throw new Error("MCP_ENDPOINT dan MCP_PATH_SECRET wajib tersedia di GitHub.");
    const origin = new URL(base);
    if (origin.protocol !== "https:" || origin.pathname !== "/" || origin.search || origin.hash) throw new Error("MCP_ENDPOINT harus berupa origin HTTPS saja.");
    const endpoint = new URL("/mcp/" + encodeURIComponent(secret), origin.origin).href;
    result = await callMcpTool({ endpoint, apiKey: process.env.MCP_API_KEY, tool: command.tool, args: command.args, timeoutMs: Number(process.env.MCP_CALL_TIMEOUT_MS || 120000) });
  } catch (caught) { error = caught instanceof Error ? caught.message : String(caught); }
  const written = await writeResult({ outputDir, id: command.id, tool: command.tool, args: command.args, result, error, secrets, apiKeyFingerprint });
  process.stdout.write("Relay result written: " + command.id + " (" + written.status + ")\n");
  if (written.screenshot) process.stdout.write("PNG screenshot written.\n");
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    const safe = sanitizeValue(error instanceof Error ? error.message : String(error), [process.env.MCP_API_KEY, process.env.MCP_PATH_SECRET, process.env.MCP_ENDPOINT]);
    process.stderr.write("Relay rejected: " + safe + "\n");
    process.exitCode = 1;
  });
}
