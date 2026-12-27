import "dotenv/config";
import { startSupergateway } from "supergateway";
import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP_DIR = path.dirname(fileURLToPath(import.meta.url));
const MCP_API_KEY = process.env.MCP_API_KEY?.trim();
const HOST = "0.0.0.0";
const PORT = Number(process.env.PORT || process.env.SERVER_PORT || 3000);
const MCP_PATH = "/mcp";
const HEALTH_PATH = "/health";
const TOOL_BIN = path.join(APP_DIR, "node_modules", ".bin", "samp-mcp");
const LOCAL_TOOL_ENTRY = path.join(APP_DIR, "samp", "dist", "index.js");

async function sha256(file) {
  const content = await readFile(file);
  return createHash("sha256").update(content).digest("hex");
}

async function buildIdentity() {
  const commit = process.env.GIT_COMMIT_SHA || process.env.SOURCE_COMMIT || process.env.COMMIT_SHA || "";
  const inputs = ["index.js", "samp/src/rp-sftp.ts", "samp/dist/index.js"];
  const hashes = [];
  for (const input of inputs) {
    try {
      hashes.push(`${input}:${await sha256(path.join(APP_DIR, input))}`);
    } catch {
      hashes.push(`${input}:unavailable`);
    }
  }
  const combined = createHash("sha256").update(hashes.join("\n")).digest("hex");
  return { commit: commit || "unavailable", fileHash: combined, files: hashes };
}

async function verifyLocalTool() {
  const [actualEntry, expectedEntry, packageJson] = await Promise.all([
    realpath(TOOL_BIN),
    realpath(LOCAL_TOOL_ENTRY),
    readFile(path.join(APP_DIR, "samp", "package.json"), "utf8").then(JSON.parse),
  ]);
  if (actualEntry !== expectedEntry) {
    throw new Error("Executable node_modules/.bin/samp-mcp tidak menunjuk ke samp/dist/index.js lokal.");
  }
  const digest = await sha256(expectedEntry);
  console.log(`[Archantum MCP] Tool server: ${packageJson.name}@${packageJson.version}`);
  console.log("[Archantum MCP] Tool server source: local samp/dist (verified)");
  console.log(`[Archantum MCP] Tool server entrypoint SHA-256: ${digest}`);
}

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error(`Port hosting tidak valid: ${PORT}`);
}

if (!MCP_API_KEY || MCP_API_KEY.length < 32) {
  throw new Error("MCP_API_KEY wajib diisi melalui environment variable panel hosting atau file .env di folder aplikasi (minimal 32 karakter). Nilai key tidak pernah ditampilkan di log.");
}

let gateway;
let closing = false;

async function start() {
  console.log("[Archantum MCP] Menyiapkan gateway...");
  console.log(`[Archantum MCP] Node ${process.version}`);
  console.log(`[Archantum MCP] Port ${PORT}`);
  const identity = await buildIdentity();
  console.log(`[Archantum MCP] Commit: ${identity.commit}`);
  console.log(`[Archantum MCP] Build hash (index.js + rp-sftp.ts + dist/index.js): ${identity.fileHash}`);
  for (const item of identity.files) console.log(`[Archantum MCP] Build input: ${item}`);

  await verifyLocalTool();

  gateway = await startSupergateway(
    {
      stdio: TOOL_BIN,
      outputTransport: "streamableHttp",
      host: HOST,
      port: PORT,
      streamableHttpPath: MCP_PATH,
      healthEndpoint: HEALTH_PATH,
      healthCheck: "server",
      stateful: true,
      apiKey: MCP_API_KEY,
      logLevel: "info",
    },
    {
      logger: {
        info: (...args) => console.log("[Supergateway]", ...args),
        error: (...args) => console.error("[Supergateway]", ...args),
      },
    },
  );

  console.log("[Archantum MCP] Gateway aktif.");
  console.log(`[Archantum MCP] Endpoint: ${MCP_PATH}`);
  console.log(`[Archantum MCP] Health: ${HEALTH_PATH}`);
  console.log("[Archantum MCP] Auth: Bearer token / X-API-Key aktif.");
}

async function shutdown(signal) {
  if (closing) return;
  closing = true;
  console.log(`[Archantum MCP] Menerima ${signal}; menutup gateway...`);
  try {
    await gateway?.close();
  } catch (error) {
    console.error("[Archantum MCP] Gagal menutup gateway:", error);
  }
  process.exit(0);
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

start().catch((error) => {
  console.error("[Archantum MCP] START FAILED:", error?.stack || error);
  process.exitCode = 1;
});
