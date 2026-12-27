
import { startSupergateway } from "supergateway";
import { createHash } from "node:crypto";

// API Key hanya disimpan di hosting pribadi.
const MCP_API_KEY = process.env.MCP_API_KEY?.trim();

console.log("[Archantum MCP] API KEY LENGTH:", MCP_API_KEY.length);

const HOST = "0.0.0.0";
const PORT = Number(process.env.PORT || process.env.SERVER_PORT || 3000);
const MCP_PATH = "/mcp";
const HEALTH_PATH = "/health";

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error(`Port hosting tidak valid: ${PORT}`);
}

if (!MCP_API_KEY || MCP_API_KEY.length < 32) {
  throw new Error("MCP_API_KEY belum diatur dengan benar di index.js");
}

// Pemeriksaan hash sementara.
const keyHash = createHash("sha256")
  .update(MCP_API_KEY)
  .digest("hex");

console.log("[Archantum MCP] API KEY HASH:", keyHash);

let gateway;
let closing = false;

async function start() {
  console.log("[Archantum MCP] Menyiapkan gateway...");
  console.log(`[Archantum MCP] Node ${process.version}`);
  console.log(`[Archantum MCP] Port ${PORT}`);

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
