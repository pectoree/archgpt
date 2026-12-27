import { startSupergateway } from "supergateway";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const MCP_API_KEY = process.env.MCP_API_KEY?.trim();
const HOST = "0.0.0.0";
const PORT = Number(process.env.PORT || process.env.SERVER_PORT || 3000);
const MCP_PATH = "/mcp";
const HEALTH_PATH = "/health";

async function buildIdentity() {
  const commit = process.env.GIT_COMMIT_SHA || process.env.SOURCE_COMMIT || process.env.COMMIT_SHA || "";
  const files = ["./index.js", "./samp/src/rp-sftp.ts"];
  const hashes = [];
  for (const file of files) {
    try {
      const content = await readFile(new URL(file.replace(/^\.\//, ""), import.meta.url));
      hashes.push(`${file}:${createHash("sha256").update(content).digest("hex")}`);
    } catch (error) {
      hashes.push(`${file}:unavailable`);
    }
  }
  const combined = createHash("sha256").update(hashes.join("\n")).digest("hex");
  return { commit: commit || "unavailable", fileHash: combined, files: hashes };
}

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error(`Port hosting tidak valid: ${PORT}`);
}

if (!MCP_API_KEY || MCP_API_KEY.length < 32) {
  throw new Error("MCP_API_KEY wajib diatur melalui environment variable hosting.");
}

let gateway;
let closing = false;

async function start() {
  console.log("[Archantum MCP] Menyiapkan gateway...");
  console.log(`[Archantum MCP] Node ${process.version}`);
  console.log(`[Archantum MCP] Port ${PORT}`);
  const identity = await buildIdentity();
  console.log(`[Archantum MCP] Commit: ${identity.commit}`);
  console.log(`[Archantum MCP] Build hash (index.js + rp-sftp.ts): ${identity.fileHash}`);
  for (const item of identity.files) console.log(`[Archantum MCP] Build input: ${item}`);

  gateway = await startSupergateway(
    {
      stdio: "./node_modules/.bin/samp-mcp",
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
