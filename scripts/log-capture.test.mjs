import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  MAX_LOG_BYTES,
  appendLog,
  initializeLogFile,
  redactLogText,
} from "./log-capture.mjs";

test("redacts environment secrets and common credential fields", () => {
  const env = { MCP_API_KEY: "private-api-key-123456", DB_PASSWORD: "private-db-password", NGROK_AUTHTOKEN: "private-ngrok-token-123456" };
  const result = redactLogText(
    'Authorization: Bearer abcdefghijklmnop password="clear-value" and private-db-password private-ngrok-token-123456',
    env,
  );
  assert.doesNotMatch(result, /private-api-key-123456|private-db-password|private-ngrok-token-123456|abcdefghijklmnop|clear-value/);
  assert.match(result, /\[REDACTED\]/);
  assert.match(result, /\[REDACTED\]/);
});

test("initializes and appends readable console lines", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "archantum-logs-"));
  try {
    const file = path.join(dir, "logs.txt");
    initializeLogFile(file);
    appendLog(file, "SAMP MCP", "connected\nserver running", {});
    const content = readFileSync(file, "utf8");
    assert.match(content, /Archantum Bot console log/);
    assert.match(content, /\[SAMP MCP\] connected/);
    assert.match(content, /\[SAMP MCP\] server running/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("keeps logs bounded to the configured maximum size", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "archantum-logs-"));
  try {
    const file = path.join(dir, "logs.txt");
    initializeLogFile(file);
    appendLog(file, "TEST", "x".repeat(MAX_LOG_BYTES + 4096), {});
    assert.ok(statSync(file).size <= MAX_LOG_BYTES);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
