import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ALLOWED_TOOLS, assertAllowedTool, assertSafeArgs, assertUniqueId, callMcpTool, writeResult } from "./mcp-call.mjs";
import { createHash } from "node:crypto";
import { parseBearer, secretFingerprint } from "./auth.mjs";

const PNG = Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]);
const KEY = "mock-api-key-never-log";
const PATH_MARKER = "mock-path-marker-never-log";

function mockGateway(options = {}) {
  let initialized = false;
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString("utf8");
    if (req.headers.authorization !== "Bearer " + KEY) { res.writeHead(401); res.end("bad auth"); return; }
    if (req.url !== "/mcp/" + PATH_MARKER) { res.writeHead(404); res.end("bad path"); return; }
    if (body.includes("notifications/initialized")) { res.writeHead(202); res.end(); return; }
    const payload = JSON.parse(body);
    if (payload.method === "initialize") {
      initialized = true;
      res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "mock-session" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: payload.id, result: { protocolVersion: "2025-03-26", capabilities: {}, serverInfo: { name: "mock", version: "1" } } }));
      return;
    }
    if (payload.method === "tools/call" && initialized && req.headers["mcp-session-id"] === "mock-session") {
      const content = [{ type: "text", text: options.leak ? "response " + KEY + " " + PATH_MARKER : "connected: true" }];
      if (options.image) content.push({ type: "image", mimeType: "image/png", data: PNG.toString("base64") });
      res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "mock-session" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: payload.id, result: { content } }));
      return;
    }
    res.writeHead(400); res.end("unexpected request");
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => {
    const address = server.address();
    resolve({ server, endpoint: "http://127.0.0.1:" + address.port + "/mcp/" + PATH_MARKER });
  }));
}

test("valid rp_sftp_status returns text and writes result.md", async () => {
  const mock = await mockGateway();
  const root = await mkdtemp(path.join(os.tmpdir(), "relay-valid-"));
  try {
    const result = await callMcpTool({ endpoint: mock.endpoint, apiKey: KEY, tool: "rp_sftp_status", args: {} });
    const fingerprint = createHash("sha256").update(KEY, "utf8").digest("hex").slice(0, 8);
    await writeResult({ outputDir: path.join(root, "one"), id: "one", tool: "rp_sftp_status", args: {}, result, apiKeyFingerprint: fingerprint });
    const md = await readFile(path.join(root, "one", "result.md"), "utf8");
    assert.match(md, new RegExp("MCP_API_KEY SHA-256 fingerprint.*" + fingerprint));
    assert.ok(!md.includes(KEY));
    assert.match(md, /connected: true/);
    assert.match(md, /rp_sftp_status/);
  } finally { mock.server.close(); await rm(root, { recursive: true, force: true }); }
});

test("image content is decoded into a valid PNG", async () => {
  const mock = await mockGateway({ image: true });
  const root = await mkdtemp(path.join(os.tmpdir(), "relay-image-"));
  try {
    const result = await callMcpTool({ endpoint: mock.endpoint, apiKey: KEY, tool: "textdraw_screenshot", args: {} });
    const saved = await writeResult({ outputDir: root, id: "image", tool: "textdraw_screenshot", args: {}, result });
    assert.equal(saved.screenshot, true);
    const png = await readFile(path.join(root, "screenshot.png"));
    assert.deepEqual(png.subarray(0, 8), PNG.subarray(0, 8));
  } finally { mock.server.close(); await rm(root, { recursive: true, force: true }); }
});

test("duplicate ID is rejected", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "relay-duplicate-"));
  try {
    await mkdir(path.join(root, "repeat"));
    await assert.rejects(() => assertUniqueId("repeat", root), /sudah pernah dieksekusi/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("read, edit and visual asset tools are allowlisted while production deploy stays gated", () => {
  for (const tool of ["rp_sftp_status", "file_edit", "textdraw_list", "textdraw_update", "textdraw_screenshot", "txd_scan", "txd_save", "model_preview"]) {
    assert.ok(ALLOWED_TOOLS.has(tool), tool + " should be allowed");
    assert.doesNotThrow(() => assertAllowedTool(tool));
  }
  for (const tool of ["rp_deploy_arch_amx", "compile_and_load_pawn", "manage_server"]) {
    assert.throws(() => assertAllowedTool(tool), /tidak diizinkan/);
  }
});

test("sensitive args are rejected before they can enter a commit", () => {
  assert.throws(() => assertSafeArgs({ access_token: "short" }), /Field sensitif/);
  assert.throws(() => assertSafeArgs({ nested: { access_token: "must-not-commit" } }), /Field sensitif/);
  assert.doesNotThrow(() => assertSafeArgs({ project: "default", overlay: true }));
});

test("secrets are not written into result.md", async () => {
  const mock = await mockGateway({ leak: true });
  const root = await mkdtemp(path.join(os.tmpdir(), "relay-secret-"));
  try {
    const result = await callMcpTool({ endpoint: mock.endpoint, apiKey: KEY, tool: "rp_sftp_status", args: {} });
    await writeResult({
      outputDir: root, id: "safe", tool: "rp_sftp_status",
      args: { marker: "private-test-marker", safe: "ok" }, result,
      secrets: [KEY, PATH_MARKER, "private-test-marker"],
    });
    const md = await readFile(path.join(root, "result.md"), "utf8");
    assert.ok(!md.includes(KEY));
    assert.ok(!md.includes(PATH_MARKER));
    assert.ok(!md.includes("private-test-marker"));
    assert.match(md, /REDACTED/);
  } finally { mock.server.close(); await rm(root, { recursive: true, force: true }); }
});


test("Bearer parser accepts standard Authorization header and classifies missing or malformed headers", () => {
  assert.deepEqual(parseBearer("Bearer " + KEY), { status: "present", token: KEY });
  assert.deepEqual(parseBearer("bearer\\t" + KEY), { status: "present", token: KEY });
  assert.deepEqual(parseBearer(""), { status: "missing", token: "" });
  assert.deepEqual(parseBearer(undefined), { status: "missing", token: "" });
  assert.deepEqual(parseBearer("Basic " + KEY), { status: "format", token: "" });
  assert.deepEqual(parseBearer("Bearer"), { status: "format", token: "" });
});

test("Bearer fingerprint is stable and never returns the original value", () => {
  const fingerprint = secretFingerprint(KEY);
  assert.equal(fingerprint, createHash("sha256").update(KEY, "utf8").digest("hex").slice(0, 8));
  assert.equal(fingerprint.length, 8);
  assert.notEqual(fingerprint, KEY);
  assert.equal(secretFingerprint(""), "unavailable");
});
