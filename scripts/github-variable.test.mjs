import test from "node:test";
import assert from "node:assert/strict";
import { createGitHubVariableUpdater } from "./github-variable.mjs";

const TOKEN = "ghp_mock_token_must_never_be_logged";
const REPO = "pectoree/archgpt";
const URL = "https://tunnel.example.com/mcp/path-secret";

function harness() {
  const calls = [];
  const logs = [];
  const logger = {
    info: (message) => logs.push(String(message)),
    error: (message) => logs.push(String(message)),
  };
  return { calls, logs, logger };
}

test("new tunnel origin updates MCP_ENDPOINT with PATCH", async () => {
  const h = harness();
  const update = createGitHubVariableUpdater({
    token: TOKEN, repository: REPO, logger: h.logger,
    fetchImpl: async (url, options) => {
      h.calls.push({ url, options });
      return { ok: true, status: 204 };
    },
  });
  const result = await update(URL);
  assert.equal(result.status, "success");
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].options.method, "PATCH");
  assert.equal(h.calls[0].url, "https://api.github.com/repos/pectoree/archgpt/actions/variables/MCP_ENDPOINT");
  assert.deepEqual(JSON.parse(h.calls[0].options.body), {
    name: "MCP_ENDPOINT", value: "https://tunnel.example.com",
  });
  assert.equal(h.calls[0].options.headers.Authorization, "Bearer " + TOKEN);
  assert.ok(!h.logs.join("\n").includes("path-secret"));
});

test("PATCH 404 creates the variable with POST", async () => {
  const h = harness();
  const update = createGitHubVariableUpdater({
    token: TOKEN, repository: REPO, logger: h.logger,
    fetchImpl: async (url, options) => {
      h.calls.push({ url, options });
      return options.method === "PATCH" ? { ok: false, status: 404 } : { ok: true, status: 201 };
    },
  });
  assert.equal((await update(URL)).status, "success");
  assert.deepEqual(h.calls.map((call) => call.options.method), ["PATCH", "POST"]);
  assert.ok(h.calls[1].url.endsWith("/actions/variables"));
});

test("same successfully sent origin does not trigger another request", async () => {
  const h = harness();
  const update = createGitHubVariableUpdater({
    token: TOKEN, repository: REPO, logger: h.logger,
    fetchImpl: async () => ({ ok: true, status: 204 }),
  });
  await update(URL);
  assert.equal((await update("https://tunnel.example.com/another-secret")).status, "unchanged");
  assert.equal(h.logs.filter((line) => line.includes("berhasil")).length, 1);
});

test("empty token disables sync and logs one informational line", async () => {
  const h = harness();
  let requests = 0;
  const update = createGitHubVariableUpdater({
    token: "", repository: REPO, logger: h.logger,
    fetchImpl: async () => { requests += 1; return { ok: true, status: 204 }; },
  });
  assert.equal((await update(URL)).status, "disabled");
  assert.equal(requests, 0);
  assert.equal(h.logs.length, 1);
  assert.match(h.logs[0], /nonaktif/);
});

test("API errors do not throw and retry is bounded", async () => {
  const h = harness();
  let requests = 0;
  const update = createGitHubVariableUpdater({
    token: TOKEN, repository: REPO, logger: h.logger, maxAttempts: 3,
    sleep: async () => {},
    fetchImpl: async () => { requests += 1; return { ok: false, status: 403, text: async () => TOKEN }; },
  });
  const result = await update(URL);
  assert.equal(result.status, "error");
  assert.equal(requests, 3);
  assert.ok(!h.logs.join("\n").includes(TOKEN));
});

test("token and secret path never appear in logs, including thrown API errors", async () => {
  const h = harness();
  const update = createGitHubVariableUpdater({
    token: TOKEN, repository: REPO, logger: h.logger, maxAttempts: 2,
    sleep: async () => {},
    fetchImpl: async () => { throw new Error("request failed " + TOKEN + " " + URL); },
  });
  assert.equal((await update(URL)).status, "error");
  const output = h.logs.join("\n");
  assert.ok(!output.includes(TOKEN));
  assert.ok(!output.includes("path-secret"));
  assert.ok(output.includes("https://tunnel.example.com"));
});
