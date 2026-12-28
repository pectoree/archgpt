import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveMirrorPath } from "../dist/mirror-path.js";

const root = "/home/container/artifacts/source";

test("relative file paths resolve under the source mirror", () => {
  assert.equal(resolveMirrorPath(root, "gamemodes/arch.pwn"), root + "/gamemodes/arch.pwn");
});

test("absolute paths inside the source mirror remain unchanged", () => {
  const sourcePath = root + "/gamemodes/DATA/TEXTDRAW.pwn";
  assert.equal(resolveMirrorPath(root, sourcePath), sourcePath);
});

test("parent traversal outside the source mirror is rejected", () => {
  assert.throws(() => resolveMirrorPath(root, "../server.cfg"), /di luar source mirror/);
});

test("sibling paths sharing the mirror name prefix are rejected", () => {
  assert.throws(
    () => resolveMirrorPath(root, "/home/container/artifacts/source-backup/server.cfg"),
    /di luar source mirror/,
  );
});

test("empty and non-string paths are rejected", () => {
  assert.throws(() => resolveMirrorPath(root, ""), /path string yang tidak kosong/);
  assert.throws(() => resolveMirrorPath(root, null), /path string yang tidak kosong/);
});
