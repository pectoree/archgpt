import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { registerGithubSourceTools } from '../dist/github-source.js';

const commitSha = 'a'.repeat(40);
const treeSha = 'b'.repeat(40);
const blobSha = (bytes) => createHash('sha1')
  .update('blob ' + bytes.length + String.fromCharCode(0))
  .update(bytes)
  .digest('hex');

const sourceFiles = [
  { path: 'gamemodes/arch.pwn', bytes: Buffer.from('main pawn source\\n') },
  { path: 'gamemodes/includes/system/core.inc', bytes: Buffer.from('#define CORE 1\\n') },
  { path: 'include/a_samp.inc', bytes: Buffer.from('#define SAMP 1\\n') },
  { path: 'pawno/include/YSI/y_hooks.inc', bytes: Buffer.from('#define HOOKS 1\\n') },
];

const tree = [
  ...sourceFiles.map((file) => ({
    path: file.path, mode: '100644', type: 'blob',
    size: file.bytes.length, sha: blobSha(file.bytes),
  })),
  { path: 'gamemodes/arch.amx', mode: '100644', type: 'blob', size: 99, sha: 'c'.repeat(40) },
  { path: 'server.cfg', mode: '100644', type: 'blob', size: 10, sha: 'd'.repeat(40) },
  { path: 'include/link.inc', mode: '120000', type: 'blob', size: 10, sha: 'e'.repeat(40) },
  { path: 'gamemodes/../outside.inc', mode: '100644', type: 'blob', size: 10, sha: 'f'.repeat(40) },
];

function mockFetch({ failPath, truncated = false, wrongBlob = false } = {}) {
  const calls = [];
  const fetchImpl = async (input) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith('/commits/main')) {
      return new Response(JSON.stringify({
        sha: commitSha,
        commit: { tree: { sha: treeSha } },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (url.includes('/git/trees/' + treeSha + '?recursive=1')) {
      const entries = wrongBlob
        ? tree.map((item) => item.path === 'gamemodes/arch.pwn' ? { ...item, sha: '9'.repeat(40) } : item)
        : tree;
      return new Response(JSON.stringify({ truncated, tree: entries }), {
        status: 200, headers: { 'content-type': 'application/json' },
      });
    }
    const file = sourceFiles.find((item) =>
      url === 'https://raw.githubusercontent.com/pectoree/archantum/' +
        commitSha + '/' + item.path.split('/').map(encodeURIComponent).join('/'),
    );
    if (file && file.path === failPath) return new Response('not found', { status: 404 });
    if (file) return new Response(file.bytes, { status: 200 });
    return new Response('unexpected URL', { status: 404 });
  };
  return { fetchImpl, calls };
}

async function callSourceSync(options) {
  let handler;
  const fakeServer = {
    tool(_name, _description, _schema, callback) {
      handler = callback;
    },
  };
  registerGithubSourceTools(fakeServer, options);
  assert.equal(typeof handler, 'function');
  return handler();
}

function parseResult(response) {
  assert.equal(response.isError, undefined, response.content?.[0]?.text);
  return JSON.parse(response.content[0].text);
}

test('GitHub source sync filters source files, pins a commit, checks Git blob SHA, and publishes atomically', async () => {
  const artifactDir = await mkdtemp(path.join(os.tmpdir(), 'github-source-ok-'));
  const { fetchImpl, calls } = mockFetch();
  try {
    const result = parseResult(await callSourceSync({
      repository: 'pectoree/archantum', ref: 'main', artifactDir, fetchImpl,
    }));
    assert.equal(result.success, true);
    assert.equal(result.commitSha, commitSha);
    assert.equal(result.fileCount, sourceFiles.length);
    assert.ok(calls.some((url) => url.endsWith('/commits/main')));
    assert.ok(calls.every((url) => !url.includes('/refs/heads/')));
    for (const file of sourceFiles) {
      const actual = await readFile(path.join(result.localSourceRoot, ...file.path.split('/')));
      assert.deepEqual(actual, file.bytes);
    }
    assert.equal(result.entryPointSha256, createHash('sha256').update(sourceFiles[0].bytes).digest('hex'));
    assert.ok(result.manifest.every((file) => /^[a-f0-9]{40}$/.test(file.gitBlobSha)));
  } finally {
    await rm(artifactDir, { recursive: true, force: true });
  }
});

test('failed download never replaces the previously published source mirror', async () => {
  const artifactDir = await mkdtemp(path.join(os.tmpdir(), 'github-source-keep-'));
  const sourceRoot = path.join(artifactDir, 'source');
  await mkdir(path.join(sourceRoot, 'gamemodes'), { recursive: true });
  await writeFile(path.join(sourceRoot, 'gamemodes', 'arch.pwn'), 'previous-good-source');
  const { fetchImpl } = mockFetch({ failPath: 'include/a_samp.inc' });
  try {
    const response = await callSourceSync({
      repository: 'pectoree/archantum', ref: 'main', artifactDir, fetchImpl,
    });
    assert.equal(response.isError, true);
    assert.match(response.content[0].text, /Download source gagal/);
    assert.equal(
      await readFile(path.join(sourceRoot, 'gamemodes', 'arch.pwn'), 'utf8'),
      'previous-good-source',
    );
  } finally {
    await rm(artifactDir, { recursive: true, force: true });
  }
});

test('truncated tree, missing entry point, and invalid Git blob hashes are rejected', async () => {
  const artifactDir = await mkdtemp(path.join(os.tmpdir(), 'github-source-invalid-'));
  try {
    const truncated = mockFetch({ truncated: true });
    const truncatedResult = await callSourceSync({ artifactDir, fetchImpl: truncated.fetchImpl });
    assert.equal(truncatedResult.isError, true);
    assert.match(truncatedResult.content[0].text, /tree terpotong/);

    const wrongBlob = mockFetch({ wrongBlob: true });
    const wrongBlobResult = await callSourceSync({ artifactDir, fetchImpl: wrongBlob.fetchImpl });
    assert.equal(wrongBlobResult.isError, true);
    assert.match(wrongBlobResult.content[0].text, /Git blob SHA tidak cocok/);

    const noEntry = mockFetch();
    const originalTree = globalThis.fetch;
    const noEntryFetch = async (input) => {
      const url = String(input);
      if (url.includes('/git/trees/')) {
        return new Response(JSON.stringify({
          truncated: false,
          tree: tree.filter((item) => item.path !== 'gamemodes/arch.pwn'),
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return noEntry.fetchImpl(input);
    };
    const missingResult = await callSourceSync({ artifactDir, fetchImpl: noEntryFetch });
    assert.equal(missingResult.isError, true);
    assert.match(missingResult.content[0].text, /arch.pwn tidak ditemukan/);
    assert.equal(typeof originalTree, 'function');
  } finally {
    await rm(artifactDir, { recursive: true, force: true });
  }
});
