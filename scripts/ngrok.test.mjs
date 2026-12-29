import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  ensureNgrokBinary,
  ngrokDownloadUrl,
  ngrokOriginFromOutput,
  ngrokTunnelArgs,
} from "./ngrok.mjs";

test("selects official ngrok Linux archives by CPU architecture", () => {
  assert.equal(
    ngrokDownloadUrl("linux", "x64"),
    "https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-linux-amd64.tgz",
  );
  assert.equal(
    ngrokDownloadUrl("linux", "arm64"),
    "https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-linux-arm64.tgz",
  );
  assert.throws(() => ngrokDownloadUrl("darwin", "arm64"), /OS tidak didukung/);
  assert.throws(() => ngrokDownloadUrl("linux", "mips"), /Arsitektur container/);
});

test("starts ngrok HTTP forwarding against the local public proxy", () => {
  assert.deepEqual(ngrokTunnelArgs(3000), [
    "http",
    "--log=stdout",
    "--log-format=json",
    "127.0.0.1:3000",
  ]);
  assert.throws(() => ngrokTunnelArgs(0), /Port ngrok tidak valid/);
});

test("extracts only assigned HTTPS ngrok free domains from agent output", () => {
  const output = '{"lvl":"info","msg":"started tunnel","url":"https://calm-owl.ngrok-free.app"}';
  assert.equal(ngrokOriginFromOutput(output), "https://calm-owl.ngrok-free.app");
  assert.equal(
    ngrokOriginFromOutput("forwarding https://blue-moon.ngrok-free.dev -> http://127.0.0.1:3000"),
    "https://blue-moon.ngrok-free.dev",
  );
});

test("rejects non-ngrok, HTTP, malformed, and lookalike domains", () => {
  assert.equal(ngrokOriginFromOutput("https://sample.trycloudflare.com"), "");
  assert.equal(ngrokOriginFromOutput("http://sample.ngrok-free.app"), "");
  assert.equal(ngrokOriginFromOutput("https://sample.ngrok-free.app.evil.test"), "");
  assert.equal(ngrokOriginFromOutput("https://ngrok-free.app"), "");
  assert.equal(ngrokOriginFromOutput("no endpoint yet"), "");
});

test("downloads and caches the ngrok agent with executable permissions", async () => {
  const appDir = mkdtempSync(path.join(os.tmpdir(), "archantum-ngrok-"));
  const cacheDir = path.join(appDir, ".cache");
  const binaryPath = path.join(cacheDir, "ngrok");
  const archivePath = path.join(cacheDir, "ngrok.tgz");
  let downloadedUrl = "";
  try {
    const binary = await ensureNgrokBinary({
      appDir,
      platform: "linux",
      arch: "x64",
      fetchImpl: async (url) => {
        downloadedUrl = url;
        return { ok: true, arrayBuffer: async () => new Uint8Array(1024 * 1024).buffer };
      },
      spawnImpl: (command, args) => {
        assert.equal(command, "tar");
        assert.deepEqual(args, ["-xzf", archivePath, "-C", cacheDir]);
        writeFileSync(binaryPath, Buffer.alloc(1024 * 1024), { mode: 0o600 });
        const child = new EventEmitter();
        queueMicrotask(() => child.emit("exit", 0));
        return child;
      },
    });
    assert.equal(binary, binaryPath);
    assert.equal(downloadedUrl, ngrokDownloadUrl("linux", "x64"));
    assert.equal(statSync(binaryPath).mode & 0o777, 0o700);
    assert.equal(existsSync(archivePath), false);
  } finally {
    rmSync(appDir, { recursive: true, force: true });
  }
});

test("reuses a valid cached ngrok agent without downloading it again", async () => {
  const appDir = mkdtempSync(path.join(os.tmpdir(), "archantum-ngrok-cache-"));
  const cacheDir = path.join(appDir, ".cache");
  const binaryPath = path.join(cacheDir, "ngrok");
  try {
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(binaryPath, Buffer.alloc(1024 * 1024), { mode: 0o600 });
    const binary = await ensureNgrokBinary({
      appDir,
      fetchImpl: async () => { throw new Error("unexpected network request"); },
    });
    assert.equal(binary, binaryPath);
    assert.equal(statSync(binaryPath).mode & 0o777, 0o700);
  } finally {
    rmSync(appDir, { recursive: true, force: true });
  }
});
