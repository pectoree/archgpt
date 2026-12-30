import "dotenv/config";
import { startSupergateway } from "supergateway";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { parseBearer, secretFingerprint } from "./scripts/auth.mjs";
import { chmod, mkdir, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createGitHubVariableUpdater } from "./scripts/github-variable.mjs";
import { ensureNgrokBinary, ngrokOriginFromOutput, ngrokTunnelArgs } from "./scripts/ngrok.mjs";
import { appendLog, initializeLogFile, installConsoleLogCapture } from "./scripts/log-capture.mjs";

const APP_DIR = path.dirname(fileURLToPath(import.meta.url));
const LOG_FILE = path.join(APP_DIR, "logs.txt");
initializeLogFile(LOG_FILE);
process.env.ARCHANTUM_LOG_FILE = LOG_FILE;
installConsoleLogCapture(LOG_FILE, "BOT");
process.on("uncaughtExceptionMonitor", (error, origin) => {
  appendLog(LOG_FILE, "PROCESS", `${origin}: ${error?.stack || error}`);
});
const FILE_TOOLS_ARCH = process.arch === "arm64" ? "arm64" : process.arch === "x64" ? "amd64" : "";
const BUNDLED_FILE_TOOLS = FILE_TOOLS_ARCH
  ? path.join(APP_DIR, "bin", `mcp-file-tools_linux_${FILE_TOOLS_ARCH}`)
  : "";
if (!process.env.SAMP_MCP_FILE_TOOLS_COMMAND && BUNDLED_FILE_TOOLS && existsSync(BUNDLED_FILE_TOOLS)) {
  process.env.SAMP_MCP_FILE_TOOLS_COMMAND = BUNDLED_FILE_TOOLS;
}
const MCP_API_KEY = process.env.MCP_API_KEY?.trim();
const MCP_PATH_SECRET = process.env.MCP_PATH_SECRET?.trim();
const HOST = "127.0.0.1";
const PUBLIC_HOST = "0.0.0.0";
const PORT = Number(process.env.PORT || process.env.SERVER_PORT || 3000);
const INTERNAL_PORT = Number(process.env.MCP_INTERNAL_PORT || (PORT === 65535 ? 3000 : PORT + 1));
const MCP_PATH = "/mcp";
const HEALTH_PATH = "/health";
const TOOL_BIN = path.join(APP_DIR, "node_modules", ".bin", "samp-mcp");
const LOCAL_TOOL_ENTRY = path.join(APP_DIR, "samp", "dist", "index.js");
const CLOUDFLARED_PATH = path.join(APP_DIR, ".cache", "cloudflared");
const TEXTDRAW_PREVIEW_PORT_FILE = path.join(APP_DIR, ".cache", "textdraw-preview-port");
const QUICK_TUNNEL = (process.env.CLOUDFLARE_TUNNEL || "quick").toLowerCase() !== "off";
const PERMANENT_TUNNEL_TOKEN = process.env.CLOUDFLARE_TUNNEL_TOKEN?.trim();
const PERMANENT_TUNNEL_URL = process.env.CLOUDFLARE_TUNNEL_URL?.trim();
const NGROK_AUTHTOKEN = process.env.NGROK_AUTHTOKEN?.trim();
const TUNNEL_PROVIDER = (process.env.TUNNEL_PROVIDER || (NGROK_AUTHTOKEN ? "ngrok" : "cloudflare")).trim().toLowerCase();
const MIN_SECRET_LENGTH = 32;
const syncGitHubEndpoint = createGitHubVariableUpdater({
  token: process.env.GITHUB_TOKEN,
  repository: process.env.GITHUB_REPO,
});

function safeEqual(actual, expected) {
  const a = Buffer.from(actual || "");
  const b = Buffer.from(expected || "");
  return a.length === b.length && timingSafeEqual(a, b);
}

function textdrawAccessToken() {
  return createHmac("sha256", MCP_PATH_SECRET || "")
    .update("archantum-textdraw-editor-v1", "utf8")
    .digest("base64url");
}

function parseInternalMcpBody(body, contentType) {
  if (!body.trim()) return null;
  if (contentType.includes("text/event-stream")) {
    const messages = [];
    for (const line of body.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try { messages.push(JSON.parse(data)); } catch {}
    }
    return messages.at(-1) || null;
  }
  return JSON.parse(body);
}

async function postInternalMcp(payload, sessionId = "") {
  const response = await fetch(`http://127.0.0.1:${INTERNAL_PORT}${MCP_PATH}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-03-26",
      ...(sessionId ? { "mcp-session-id": sessionId } : {}),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Internal MCP HTTP ${response.status}: ${body.slice(0, 300)}`);
  const parsed = parseInternalMcpBody(body, response.headers.get("content-type") || "");
  if (parsed?.error) throw new Error(`Internal MCP JSON-RPC ${parsed.error.code}: ${parsed.error.message || "request failed"}`);
  return {
    payload: parsed,
    sessionId: response.headers.get("mcp-session-id") || sessionId,
  };
}

async function waitForTextDrawEditor(timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const port = Number((await readFile(TEXTDRAW_PREVIEW_PORT_FILE, "utf8").catch(() => "")).trim());
    if (Number.isInteger(port) && port > 0 && port < 65536) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1200) });
        if (response.ok) return port;
      } catch {}
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error("preview server did not publish a reachable port");
}

async function bootstrapInternalMcpSession() {
  const initialized = await postInternalMcp({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "archantum-editor-bootstrap", version: "1.0.0" },
    },
  });
  if (!initialized.payload?.result) throw new Error("internal MCP initialize returned no result");
  internalMcpSession = initialized.sessionId;
  if (!internalMcpSession) throw new Error("internal MCP did not issue a stateful session");
  await postInternalMcp({ jsonrpc: "2.0", method: "notifications/initialized" }, internalMcpSession);
  return waitForTextDrawEditor();
}

async function keepEditorSessionAlive() {
  if (!internalMcpSession || internalMcpKeepAliveInFlight || closing) return;
  internalMcpKeepAliveInFlight = true;
  const activeSession = internalMcpSession;
  try {
    const heartbeat = await postInternalMcp(
      { jsonrpc: "2.0", id: ++internalMcpPingId, method: "ping" },
      activeSession,
    );
    if (!heartbeat.payload?.result) throw new Error("internal MCP heartbeat returned no result");
  } catch (error) {
    const message = error?.message || "unknown error";
    console.warn(`[Archantum MCP] TextDraw editor heartbeat failed: ${message}`);
    if (activeSession === internalMcpSession && /HTTP 404|session not found/i.test(message)) {
      internalMcpSession = "";
      try {
        const port = await bootstrapInternalMcpSession();
        console.log(`[Archantum MCP] TextDraw editor session recovered on 127.0.0.1:${port}.`);
        await logTextDrawEditorUrl();
      } catch (recoveryError) {
        console.error(`[Archantum MCP] TextDraw editor session recovery failed: ${recoveryError?.message || "unknown error"}`);
      }
    }
  } finally {
    internalMcpKeepAliveInFlight = false;
  }
}

async function logTextDrawEditorUrl() {
  const origin = process.env.MCP_PUBLIC_ORIGIN?.replace(/\/$/, "");
  if (!origin) return;
  const port = Number((await readFile(TEXTDRAW_PREVIEW_PORT_FILE, "utf8").catch(() => "")).trim());
  if (!Number.isInteger(port) || port < 1 || port > 65535) return;
  try {
    const response = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1200) });
    if (!response.ok) return;
    const editorUrl = `${origin}/textdraw/${textdrawAccessToken()}/`;
    if (editorUrl !== editorUrlLogged) {
      editorUrlLogged = editorUrl;
      console.log(`[Archantum MCP] TextDraw editor URL: ${editorUrl}`);
    }
  } catch {}
}

function isValidSecret(value) {
  return typeof value === "string" && value.length >= MIN_SECRET_LENGTH && /^[A-Za-z0-9_-]+$/.test(value);
}

async function sha256(file) {
  const content = await readFile(file);
  return createHash("sha256").update(content).digest("hex");
}

async function readGitCommit() {
  return new Promise((resolve) => {
    let output = "";
    let settled = false;
    let child;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      try { child?.kill("SIGTERM"); } catch {}
      finish("");
    }, 5000);
    try {
      child = spawn("git", ["rev-parse", "--verify", "HEAD"], {
        cwd: APP_DIR,
        stdio: ["ignore", "pipe", "ignore"],
      });
    } catch {
      finish("");
      return;
    }
    child.stdout?.on("data", (chunk) => {
      output = (output + chunk.toString()).slice(-128);
    });
    child.once("error", () => finish(""));
    child.once("close", (code) => {
      const commit = output.trim();
      finish(code === 0 && /^[a-f0-9]{40}$/i.test(commit) ? commit : "");
    });
  });
}

async function buildIdentity() {
  let packagedCommit = "";
  try {
    const buildInfo = JSON.parse(await readFile(path.join(APP_DIR, "build-info.json"), "utf8"));
    if (typeof buildInfo.commit === "string") packagedCommit = buildInfo.commit;
  } catch {}
  const declaredCommit = process.env.GIT_COMMIT_SHA || process.env.SOURCE_COMMIT || process.env.COMMIT_SHA || packagedCommit;
  const gitCommit = await readGitCommit();
  const commit = gitCommit || declaredCommit;
  const commitSource = gitCommit ? "git HEAD" : declaredCommit ? "deployment metadata (unverified)" : "unavailable";
  const inputs = [
    "index.js",
    "package.json",
    "scripts/auth.mjs",
    "scripts/github-variable.mjs",
    "scripts/ngrok.mjs",
    "scripts/log-capture.mjs",
    "samp/package.json",
  ];
  try {
    const runtimeFiles = await readdir(path.join(APP_DIR, "samp", "dist"), { withFileTypes: true });
    inputs.push(
      ...runtimeFiles
        .filter((entry) => entry.isFile() && entry.name.endsWith(".js"))
        .map((entry) => `samp/dist/${entry.name}`)
        .sort(),
    );
  } catch {
    inputs.push("samp/dist/unavailable");
  }
  const hashes = [];
  for (const input of inputs) {
    try { hashes.push(`${input}:${await sha256(path.join(APP_DIR, input))}`); }
    catch { hashes.push(`${input}:unavailable`); }
  }
  const combined = createHash("sha256").update(hashes.join("\n")).digest("hex");
  return { commit: commit || "unavailable", commitSource, declaredCommit, fileHash: combined, files: hashes };
}

async function verifyLocalTool() {
  const [actualEntry, expectedEntry, packageJson] = await Promise.all([
    realpath(TOOL_BIN), realpath(LOCAL_TOOL_ENTRY),
    readFile(path.join(APP_DIR, "samp", "package.json"), "utf8").then(JSON.parse),
  ]);
  if (actualEntry !== expectedEntry) throw new Error("Executable samp-mcp tidak menunjuk ke samp/dist/index.js lokal.");
  console.log(`[Archantum MCP] Tool server: ${packageJson.name}@${packageJson.version}`);
  console.log("[Archantum MCP] Tool server source: local samp/dist (verified)");
  console.log(`[Archantum MCP] Tool server entrypoint SHA-256: ${await sha256(expectedEntry)}`);
}

function cloudflaredAsset() {
  const arch = os.arch();
  const names = { x64: "amd64", arm64: "arm64", arm: "arm" };
  const asset = names[arch];
  if (!asset) throw new Error(`Arsitektur container tidak didukung cloudflared: ${arch}`);
  return `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${asset}`;
}

async function ensureCloudflared() {
  try {
    const stat = await (await import("node:fs/promises")).stat(CLOUDFLARED_PATH);
    if (stat.isFile()) return CLOUDFLARED_PATH;
  } catch { /* download on first start */ }
  await mkdir(path.dirname(CLOUDFLARED_PATH), { recursive: true });
  console.log("[Archantum MCP] Mengunduh cloudflared untuk arsitektur container...");
  const response = await fetch(cloudflaredAsset(), { redirect: "follow" });
  if (!response.ok) throw new Error(`Unduhan cloudflared gagal (HTTP ${response.status}).`);
  const binary = Buffer.from(await response.arrayBuffer());
  if (binary.length < 1024 * 1024) throw new Error("Binary cloudflared hasil unduhan tidak valid.");
  await writeFile(CLOUDFLARED_PATH, binary, { mode: 0o700 });
  await chmod(CLOUDFLARED_PATH, 0o700);
  console.log("[Archantum MCP] cloudflared siap.");
  return CLOUDFLARED_PATH;
}

function proxyToGateway(req, res) {
  const headers = { ...req.headers, host: `127.0.0.1:${INTERNAL_PORT}` };
  const upstream = httpRequest({
    host: "127.0.0.1", port: INTERNAL_PORT, method: req.method,
    path: req.url, headers,
  }, (upstreamResponse) => {
    res.writeHead(upstreamResponse.statusCode || 502, upstreamResponse.headers);
    upstreamResponse.pipe(res);
  });
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" });
    res.end("MCP gateway unavailable");
  });
  req.pipe(upstream);
  res.on("close", () => upstream.destroy());
}

function startPublicProxy() {
  const server = createServer((req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    if (url.pathname === "/textdraw" || url.pathname === "/textdraw/") {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
      res.end("Gunakan URL TextDraw lengkap yang dicetak setelah editor siap di console bot.");
      return;
    }
    if (url.pathname.startsWith("/textdraw/")) {
      void (async () => {
        const supplied = url.pathname.split("/")[2] || "";
        const currentToken = textdrawAccessToken();
        const legacyToken = MCP_PATH_SECRET || "";
        if (!safeEqual(supplied, currentToken) && !safeEqual(supplied, legacyToken)) {
          res.writeHead(404, { "content-type": "text/plain", "cache-control": "no-store" });
          res.end("Not Found");
          return;
        }
        const prefix = "/textdraw/" + supplied;
        const route = "/" + url.pathname.split("/").slice(3).join("/");
        const allowed = route === "/" || route === "/index.html" ||
          route === "/api/textdraws" || route === "/api/state" || route === "/api/model" ||
          route.startsWith("/assets/") || route.startsWith("/models/");
        const allowedMethod = req.method === "GET" ||
          (req.method === "POST" && (route === "/api/textdraws" || route === "/api/model"));
        if (!allowed || !allowedMethod) {
          res.writeHead(404, { "content-type": "text/plain", "cache-control": "no-store" });
          res.end("Not Found");
          return;
        }
        const portText = await readFile(path.join(APP_DIR, ".cache", "textdraw-preview-port"), "utf8").catch(() => "");
        const previewPort = Number(portText.trim());
        if (!Number.isInteger(previewPort) || previewPort < 1 || previewPort > 65535) {
          res.writeHead(503, { "content-type": "text/plain", "cache-control": "no-store" });
          res.end("TextDraw editor is not running. Start it with textdraw_preview(serve=true).");
          return;
        }
        const upstream = httpRequest({
          host: "127.0.0.1", port: previewPort, method: req.method,
          path: route + url.search,
          headers: { ...req.headers, host: "127.0.0.1:" + previewPort },
        }, (upstreamResponse) => {
          const contentType = String(upstreamResponse.headers["content-type"] || "");
          const headers = { ...upstreamResponse.headers, "cache-control": "no-store" };
          delete headers["content-length"];
          delete headers["transfer-encoding"];
          res.writeHead(upstreamResponse.statusCode || 502, headers);
          if (contentType.includes("text/html")) {
            const chunks = [];
            upstreamResponse.on("data", chunk => chunks.push(Buffer.from(chunk)));
            upstreamResponse.on("end", () => {
              let html = Buffer.concat(chunks).toString("utf8");
              for (const assetRoute of ["/api/", "/assets/", "/models/"]) {
                html = html.split(assetRoute).join(prefix + assetRoute);
              }
              res.end(html);
            });
          } else {
            upstreamResponse.pipe(res);
          }
        });
        upstream.on("error", () => {
          if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain", "cache-control": "no-store" });
          res.end("TextDraw editor unavailable");
        });
        req.pipe(upstream);
        res.on("close", () => upstream.destroy());
      })().catch(() => {
        if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain", "cache-control": "no-store" });
        res.end("TextDraw editor proxy failed");
      });
      return;
    }
    if (req.method === "GET" && url.pathname === HEALTH_PATH) {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ status: "ok" }));
      return;
    }

    if (url.pathname.startsWith(MCP_PATH + "/")) {
      const supplied = url.pathname.slice(MCP_PATH.length + 1);
      if (!isValidSecret(supplied) || !safeEqual(supplied, MCP_PATH_SECRET)) {
        const rejectedBearer = parseBearer(req.headers.authorization || "");
        const rejectedFingerprint = secretFingerprint(rejectedBearer.token);
        console.warn(`[Archantum MCP] Auth rejected: gate=path-secret endpoint=secret-path bearerFingerprint=${rejectedFingerprint}.`);
        res.writeHead(404, { "content-type": "text/plain" });
        res.end("Not Found");
        return;
      }
      // ChatGPT's "No Authentication" connection mode does not send an
      // Authorization header. The high-entropy path secret is the credential
      // for this dedicated connector route; the legacy /mcp route below
      // continues to require MCP_API_KEY as a Bearer token.
      req.url = MCP_PATH + url.search;
      proxyToGateway(req, res);
      return;
    }

    if (url.pathname === MCP_PATH) {
      const auth = req.headers.authorization || "";
      const match = /^Bearer\s+(.+)$/i.exec(auth);
      if (!match) {
        res.writeHead(404, { "content-type": "text/plain" });
        res.end("Not Found");
        return;
      }
      if (!safeEqual(match[1], MCP_API_KEY)) {
        console.warn("[Archantum MCP] Auth rejected: Bearer gate on legacy endpoint.");
        res.writeHead(401, { "www-authenticate": "Bearer", "content-type": "application/json" });
        res.end(JSON.stringify({ error: "Unauthorized" }));
        return;
      }
      req.url = MCP_PATH + url.search;
      proxyToGateway(req, res);
      return;
    }

    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not Found");
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(PORT, PUBLIC_HOST, () => {
      server.removeListener("error", reject);
      resolve(server);
    });
  });
}

let gateway;
let publicServer;
let tunnelProcess;
let tunnelStopped = false;
let tunnelTask;
let closing = false;
let quickUrlPrinted = false;
let internalMcpSession = "";
let editorUrlLogged = "";
let internalMcpKeepAliveTimer;
let internalMcpKeepAliveInFlight = false;
let internalMcpPingId = 1000;

function startTunnelProcess(binary, args, mode) {
  return new Promise((resolve) => {
    const childEnv = mode === "permanent" && PERMANENT_TUNNEL_TOKEN
      ? { ...process.env, TUNNEL_TOKEN: PERMANENT_TUNNEL_TOKEN }
      : process.env;
    const child = spawn(binary, args, { stdio: ["ignore", "pipe", "pipe"], env: childEnv });
    tunnelProcess = child;
    let resolved = false;
    let output = "";
    const onData = (chunk) => {
      const text = chunk.toString();
      appendLog(LOG_FILE, mode === "ngrok" ? "NGROK" : "CLOUDFLARED", text);
      output = (output + text).slice(-12000);
      const discoveredOrigin = mode === "ngrok"
        ? ngrokOriginFromOutput(output)
        : output.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i)?.[0] || "";
      if (discoveredOrigin && mode !== "permanent" && !quickUrlPrinted) {
        quickUrlPrinted = true;
        if (process.env.MCP_PUBLIC_ORIGIN !== discoveredOrigin) editorUrlLogged = "";
        process.env.MCP_PUBLIC_ORIGIN = discoveredOrigin;
        console.log(`[Archantum MCP] ${mode === "ngrok" ? "ngrok" : "Cloudflare Quick Tunnel"} endpoint aktif: ${discoveredOrigin}`);
        void syncGitHubEndpoint(discoveredOrigin);
        void logTextDrawEditorUrl();
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.once("error", () => { if (!resolved) { resolved = true; resolve(false); } });
    child.once("exit", (code) => {
      if (!resolved) { resolved = true; resolve(false); }
      if (!tunnelStopped && !closing) console.warn(`[Archantum MCP] Tunnel berhenti (exit ${code ?? "unknown"}); akan dicoba ulang.`);
    });
  });
}

async function runTunnelSupervisor() {
  let attempt = 0;
  let binary;
  const useNgrok = TUNNEL_PROVIDER === "ngrok";
  const ensureTunnelBinary = () => useNgrok
    ? ensureNgrokBinary({ appDir: APP_DIR })
    : ensureCloudflared();
  try { binary = await ensureTunnelBinary(); }
  catch {
    console.error(`[Archantum MCP] Agent ${useNgrok ? "ngrok" : "cloudflared"} tidak dapat disiapkan. Tunnel akan dicoba ulang.`);
  }
  while (!closing && !tunnelStopped) {
    if (!binary) {
      try { binary = await ensureTunnelBinary(); }
      catch { await new Promise(r => setTimeout(r, Math.min(60000, 2000 * (2 ** Math.min(attempt++, 5))))); continue; }
    }
    const permanent = !useNgrok && Boolean(PERMANENT_TUNNEL_TOKEN);
    if (permanent && PERMANENT_TUNNEL_URL) process.env.MCP_PUBLIC_ORIGIN = PERMANENT_TUNNEL_URL;
    const args = useNgrok
      ? ngrokTunnelArgs(PORT)
      : permanent
        ? ["tunnel", "--no-autoupdate", "--protocol", "http2", "run"]
        : ["tunnel", "--no-autoupdate", "--protocol", "http2", "--url", `http://127.0.0.1:${PORT}`];
    if (permanent && PERMANENT_TUNNEL_URL) {
      if (!quickUrlPrinted) quickUrlPrinted = true;
      if (process.env.MCP_PUBLIC_ORIGIN !== PERMANENT_TUNNEL_URL) editorUrlLogged = "";
      process.env.MCP_PUBLIC_ORIGIN = PERMANENT_TUNNEL_URL;
      void syncGitHubEndpoint(PERMANENT_TUNNEL_URL);
      void logTextDrawEditorUrl();
    }
    const mode = useNgrok ? "ngrok" : permanent ? "permanent" : "quick";
    const connected = await startTunnelProcess(binary, args, mode);
    if (closing || tunnelStopped) break;
    attempt = connected ? 1 : Math.min(attempt + 1, 6);
    const delay = Math.min(60000, 2000 * (2 ** Math.max(0, attempt - 1)));
    console.log(`[Archantum MCP] Restart tunnel dalam ${Math.round(delay / 1000)} detik.`);
    await new Promise(r => setTimeout(r, delay));
    quickUrlPrinted = permanent ? quickUrlPrinted : false;
  }
}

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535 || !Number.isInteger(INTERNAL_PORT) || INTERNAL_PORT < 1 || INTERNAL_PORT > 65535 || PORT === INTERNAL_PORT) {
  throw new Error("Konfigurasi PORT atau MCP_INTERNAL_PORT tidak valid.");
}
if (!MCP_API_KEY || MCP_API_KEY.length < MIN_SECRET_LENGTH) {
  throw new Error("MCP_API_KEY wajib diisi melalui environment variable panel hosting atau .env (minimal 32 karakter). Nilai tidak pernah ditampilkan di log.");
}
if (!isValidSecret(MCP_PATH_SECRET)) {
  throw new Error("MCP_PATH_SECRET wajib berisi minimal 32 karakter URL-safe (huruf, angka, _ atau -). Nilai tidak pernah ditampilkan di log.");
}
if (!["cloudflare", "ngrok", "off"].includes(TUNNEL_PROVIDER)) {
  throw new Error("TUNNEL_PROVIDER harus bernilai cloudflare, ngrok, atau off.");
}
if (TUNNEL_PROVIDER === "ngrok" && !NGROK_AUTHTOKEN) {
  throw new Error("NGROK_AUTHTOKEN wajib diisi melalui environment variable hosting saat TUNNEL_PROVIDER=ngrok.");
}
if (TUNNEL_PROVIDER === "cloudflare" && PERMANENT_TUNNEL_TOKEN && !PERMANENT_TUNNEL_URL) {
  throw new Error("CLOUDFLARE_TUNNEL_URL wajib diisi saat CLOUDFLARE_TUNNEL_TOKEN digunakan.");
}

async function start() {
  console.log("[Archantum MCP] Menyiapkan gateway...");
  console.log(`[Archantum MCP] Node ${process.version}`);
  console.log(`[Archantum MCP] Port ${PORT}`);
  console.log(`[Archantum MCP] MCP_API_KEY SHA-256 fingerprint: ${createHash("sha256").update(MCP_API_KEY, "utf8").digest("hex").slice(0, 8)}`);
  console.log("[Archantum MCP] Build: checking precompiled SA-MP runtime...");
  const runtimeFiles = [
    ["index.js", "resolveSampEndpoint"],
    ["client.js", "remote.address"],
    ["query-config.js", "DEFAULT_SAMP_QUERY_HOST"],
  ];
  for (const [file, marker] of runtimeFiles) {
    const runtimePath = path.join(APP_DIR, "samp", "dist", file);
    let source;
    try {
      source = await readFile(runtimePath, "utf8");
    } catch {
      throw new Error("Precompiled runtime missing: samp/dist/" + file + ". Build it in GitHub Actions before deploying.");
    }
    if (!source.includes(marker)) {
      throw new Error("Precompiled runtime is outdated or invalid: samp/dist/" + file + ". Rebuild it in GitHub Actions.");
    }
  }
  console.log("[Archantum MCP] Build: verified " + runtimeFiles.length + " precompiled runtime files; startup compilation skipped.");
  const identity = await buildIdentity();
  console.log(`[Archantum MCP] Commit: ${identity.commit} (${identity.commitSource})`);
  if (identity.declaredCommit && identity.commit !== identity.declaredCommit) {
    console.warn(`[Archantum MCP] Commit metadata mismatch: hosting declared ${identity.declaredCommit}; using Git HEAD.`);
  }
  console.log(`[Archantum MCP] Build hash: ${identity.fileHash}`);
  for (const item of identity.files) console.log(`[Archantum MCP] Build input: ${item}`);
  await verifyLocalTool();

  // Supergateway keeps one MCP child process per stateful client session.
  // The relay creates a fresh session per command, so each child must inherit
  // the same allowlisted source mirror instead of relying on in-memory state.
  const sourceRoot = path.resolve(
    process.env.RP_DEPLOY_ARTIFACT_DIR || path.join(process.cwd(), "artifacts"),
    "source",
  );
  if (TUNNEL_PROVIDER === "cloudflare" && PERMANENT_TUNNEL_TOKEN && PERMANENT_TUNNEL_URL) process.env.MCP_PUBLIC_ORIGIN = PERMANENT_TUNNEL_URL;
  process.env.SAMP_SERVER_ROOT = sourceRoot;
  await mkdir(sourceRoot, { recursive: true });
  process.env.TEXTDRAW_PREVIEW_PORT_FILE = TEXTDRAW_PREVIEW_PORT_FILE;
  await rm(process.env.TEXTDRAW_PREVIEW_PORT_FILE, { force: true });
  console.log(`[Archantum MCP] Pawn source root configured: ${sourceRoot}`);

  gateway = await startSupergateway(
    {
      stdio: TOOL_BIN, outputTransport: "streamableHttp", host: HOST,
      port: INTERNAL_PORT, streamableHttpPath: MCP_PATH,
      healthEndpoint: "/internal-health", healthCheck: "server",
      stateful: true, logLevel: "none",
    },
    { logger: { info: () => {}, error: () => console.error("[Archantum MCP] Gateway internal error.") } },
  );
  publicServer = await startPublicProxy();
  console.log("[Archantum MCP] Gateway HTTPS proxy aktif.");
  console.log("[Archantum MCP] Legacy endpoint /mcp: Bearer authentication.");
  console.log("[Archantum MCP] Connector endpoint /mcp/<secret>: path-secret authentication (no Bearer header required).");
  console.log("[Archantum MCP] TextDraw editor memakai URL akses khusus setelah server preview siap.");
  try {
    const previewPort = await bootstrapInternalMcpSession();
    console.log(`[Archantum MCP] TextDraw editor server siap pada 127.0.0.1:${previewPort}.`);
    internalMcpKeepAliveTimer = setInterval(() => void keepEditorSessionAlive(), 10 * 60 * 1000);
    internalMcpKeepAliveTimer.unref();
  } catch (error) {
    console.warn(`[Archantum MCP] Auto-start editor TextDraw gagal: ${error?.message || "unknown error"}`);
  }
  await logTextDrawEditorUrl();

  if (TUNNEL_PROVIDER === "off" || (TUNNEL_PROVIDER === "cloudflare" && process.env.CLOUDFLARE_TUNNEL === "off")) {
    console.warn("[Archantum MCP] Tunnel dinonaktifkan melalui konfigurasi TUNNEL_PROVIDER/CLOUDFLARE_TUNNEL.");
  } else {
    console.log(`[Archantum MCP] Tunnel provider: ${TUNNEL_PROVIDER}.`);
    tunnelTask = runTunnelSupervisor().catch(() => {
      if (!closing) console.error("[Archantum MCP] Supervisor tunnel berhenti; kredensial tidak ditampilkan.");
    });
  }
}

async function shutdown(signal) {
  if (closing) return;
  closing = true;
  tunnelStopped = true;
  console.log(`[Archantum MCP] Menerima ${signal}; menutup layanan...`);
  if (internalMcpKeepAliveTimer) clearInterval(internalMcpKeepAliveTimer);
  try { tunnelProcess?.kill("SIGTERM"); } catch {}
  try { publicServer?.close(); } catch {}
  if (internalMcpSession) {
    try {
      await fetch(`http://127.0.0.1:${INTERNAL_PORT}${MCP_PATH}`, {
        method: "DELETE",
        headers: { "mcp-session-id": internalMcpSession },
        signal: AbortSignal.timeout(3000),
      });
    } catch {}
    internalMcpSession = "";
  }
  try { await gateway?.close(); } catch { console.error("[Archantum MCP] Gagal menutup gateway."); }
  process.exit(0);
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

start().catch((error) => {
  console.error("[Archantum MCP] START FAILED:", error?.message || "unknown error");
  process.exitCode = 1;
});
