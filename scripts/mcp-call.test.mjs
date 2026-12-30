import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ALLOWED_TOOLS, assertAllowedTool, assertSafeArgs, assertTextdrawMutationArgs, assertUniqueId, callMcpTool, writeResult } from "./mcp-call.mjs";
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

test("relay allowlist contains inspection and bounded TextDraw test tools", () => {
  for (const tool of ["rp_sftp_status", "rp_sftp_log_tail", "rp_github_source_sync", "file_read", "textdraw_list", "textdraw_import", "textdraw_preview", "textdraw_screenshot", "textdraw_create", "textdraw_update", "txd_scan", "txd_open", "model_scan", "model_preview"]) {
    assert.ok(ALLOWED_TOOLS.has(tool), tool + " should be allowed");
    assert.doesNotThrow(() => assertAllowedTool(tool));
  }
  for (const tool of [
    "rp_sftp_source_sync", "rp_deploy_arch_amx", "compile_and_load_pawn", "compile_pawn", "rcon_command",
    "file_write", "file_edit", "file_convert_encoding", "file_line_endings", "file_bom",
    "rcon_command", "compile_and_load_pawn", "compile_pawn", "player_action", "inject_code",
    "create_deployment", "install_plugin", "install_include", "manage_server",
    "update_mcp_server", "update_file_tools", "setup_ai_environment", "study_project",
    "generate_docs", "design_feature", "textdraw_delete",
    "textdraw_export", "textdraw_preview_server", "txd_import_texture",
    "txd_export_texture", "txd_texture", "txd_save", "model_export",
  ]) {
    assert.ok(!ALLOWED_TOOLS.has(tool), tool + " must remain blocked");
    assert.throws(() => assertAllowedTool(tool), /tidak diizinkan/);
  }
});

test("TextDraw mutations are confined to the disposable assistanttest project and probe", () => {
  assert.doesNotThrow(() => assertTextdrawMutationArgs("textdraw_create", {
    project: "assistanttest", name: "AssistantProbe", text: "TEST",
  }));
  assert.doesNotThrow(() => assertTextdrawMutationArgs("textdraw_update", {
    project: "assistanttest", textdraw: "AssistantProbe", x: 200,
  }));
  assert.throws(() => assertTextdrawMutationArgs("textdraw_create", {
    project: "hud", name: "AssistantProbe",
  }), /hanya boleh memakai project assistanttest/);
  assert.throws(() => assertTextdrawMutationArgs("textdraw_create", {
    project: "assistanttest", name: "OtherTextDraw",
  }), /hanya boleh membuat AssistantProbe/);
  assert.throws(() => assertTextdrawMutationArgs("textdraw_update", {
    project: "assistanttest", textdraw: "hud_original",
  }), /hanya boleh mengubah AssistantProbe/);
  assert.doesNotThrow(() => assertTextdrawMutationArgs("textdraw_list", { project: "hud" }));
});

test("workflow_dispatch choices exactly match the restricted relay allowlist", async () => {
  const workflow = await readFile(new URL("../.github/workflows/archantum-relay.yml", import.meta.url), "utf8");
  const block = workflow.match(/        options:\n([\s\S]*?)\n      args:/)?.[1];
  assert.ok(block, "workflow_dispatch options block must exist");
  const choices = [...block.matchAll(/^          - ([a-z0-9_]+)$/gm)].map((m) => m[1]).sort();
  assert.deepEqual(choices, [...ALLOWED_TOOLS].sort());
});

test("sensitive args are rejected before they can enter a commit", () => {
  assert.throws(() => assertSafeArgs({ access_token: "short" }), /Field sensitif/);
  assert.throws(() => assertSafeArgs({ nested: { access_token: "must-not-commit" } }), /Field sensitif/);
  assert.doesNotThrow(() => assertSafeArgs({ project: "default", overlay: true }));
  assert.throws(() => assertSafeArgs({ address: "127.0.0.1:7777" }), /host\/address/);
  assert.throws(() => assertSafeArgs({ host: "example.com" }), /host\/address/);
  assert.throws(() => assertSafeArgs({ create: true }), /Pembuatan workspace/);
  assert.throws(() => assertSafeArgs({ serve: true }), /Preview server/);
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
  assert.deepEqual(parseBearer("bearer\t" + KEY), { status: "present", token: KEY });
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


test("set_server_root is confined to the synchronized Pawn source mirror", async () => {
  const source = await readFile(new URL("../samp/src/index.ts", import.meta.url), "utf8");
  assert.match(source, /realpath\(requestedRoot\)/);
  assert.match(source, /realpath\(allowedRoot\)/);
  assert.match(source, /hanya boleh menunjuk ke mirror Pawn hasil source sync yang diizinkan/);
  assert.match(source, /arbitrary filesystem roots are blocked/);
});

test("every MCP session inherits the synchronized source root", async () => {
  const launcher = await readFile(new URL("../index.js", import.meta.url), "utf8");
  const assignment = launcher.indexOf("process.env.SAMP_SERVER_ROOT = sourceRoot;");
  const gateway = launcher.indexOf("gateway = await startSupergateway(");
  assert.ok(assignment >= 0, "launcher must assign the source mirror to child env");
  assert.ok(gateway > assignment, "source root must be assigned before Supergateway starts");
  assert.ok(launcher.includes('const sourceRoot = path.resolve('));
  assert.ok(launcher.includes('"source",'));
});

test("launcher selects the bundled file-tools binary for Linux x64 or arm64", async () => {
  const launcher = await readFile(new URL("../index.js", import.meta.url), "utf8");
  const workflow = await readFile(new URL("../.github/workflows/build.yml", import.meta.url), "utf8");
  assert.match(launcher, /process\.arch === "arm64"/);
  assert.match(launcher, /process\.arch === "x64"/);
  assert.match(launcher, /existsSync\(BUNDLED_FILE_TOOLS\)/);
  assert.match(launcher, /process\.env\.SAMP_MCP_FILE_TOOLS_COMMAND = BUNDLED_FILE_TOOLS/);
  assert.match(workflow, /name: Package hosting delta ZIP/);
  assert.match(workflow, /git diff --name-only -z "\$base" HEAD/);
  assert.match(workflow, /cp -- "\$file" "\$stage\/\$file"/);
  assert.match(workflow, /\.env\.\*/);
  assert.match(workflow, /samp\/dist\/index\.js/);
  assert.match(workflow, /samp\/dist\/client\.js/);
  assert.match(workflow, /samp\/dist\/query-config\.js/);
});

test("file tools and TextDraw import normalize paths inside the source mirror", async () => {
  const source = await readFile(new URL("../samp/src/index.ts", import.meta.url), "utf8");
  const guard = await readFile(new URL("../samp/src/mirror-path.ts", import.meta.url), "utf8");
  const packageJson = JSON.parse(await readFile(new URL("../samp/package.json", import.meta.url), "utf8"));
  assert.ok(source.includes("from './mirror-path.js'"));
  assert.ok(source.includes("normalizeMirrorFileArgs("));
  assert.ok(source.includes("resolveMirrorPath(pawn.serverRoot, normalized.path"));
  assert.ok(source.includes("resolveMirrorPath(pawn.serverRoot, item"));
  assert.ok(source.includes("textdraw.importFromScript(project || 'default', sourcePath"));
  assert.ok(guard.includes("path.relative(root, resolved)"));
  assert.ok(guard.includes("relative.startsWith"));
  assert.equal(packageJson.scripts["test:mirror-path"], "node scripts/mirror-path-test.mjs");
});
