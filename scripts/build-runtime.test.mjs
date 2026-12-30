import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { buildSampRuntime } from "./build-runtime.mjs";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("startup build compiles and verifies the current SA-MP runtime", async () => {
  const result = await buildSampRuntime({ appDir });

  assert.equal(result.verified, true);
  assert.equal(result.files.length, 3);
  assert.match(result.compilerPath, /typescript[\\/]bin[\\/]tsc$/);
});
