import test from "node:test";
import assert from "node:assert/strict";
import {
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
