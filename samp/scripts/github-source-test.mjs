import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { selectPawnSourceFiles, syncGithubPawnSource } from '../dist/github-source.js';

const commitSha = 'a'.repeat(40);
const treeSha = 'b'.repeat(40);
const blobSha = (bytes) => createHash('sha1')
  .update('blob ' + bytes.length + String.fromCharCode(0))
  .update(bytes)
  .digest('hex');

const sourceFiles = [
  { path: 'gamemodes/arch.pwn', bytes: Buffer.from('main pawn source\n') },
  { path: 'gamemodes/includes/system/core.inc', bytes: Buffer.from('#define CORE 1\n') },
  { path: 'include/a_samp.inc', bytes: Buffer.from('#define SAMP 1\n') },
  { path: 'pawno/include/YSI/y_hooks.inc', bytes: Buffer.from('#define HOOKS 1\n') },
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

test('source tree selector includes only allowed Pawn sources and requires arch.pwn', () => {
  const selected = selectPawnSourceFiles(tree);
  assert.equal(selected.length, 4);
  assert.ok(selected.some((file) => file.path === 'gamemodes/arch.pwn'));
  assert.ok(!selected.some((file) => file.path.endsWith('.amx')));
  assert.ok(!selected.some((file) => file.path === 'server.cfg'));
  assert.ok(!selected.some((file) => file.path === 'include/link.inc'));
  assert.throws(() => selectPawnSourceFiles(tree.filter((file) => file.path !== 'gamemodes/arch.pwn')), /arch.pwn tidak ditemukan/);
});

test('GitHub source sync pins commit, checks Git blob SHA, and publishes atomically', async () => {
  const artifactDir = await mkdtemp(path.join(os.tmpdir(), 'github-source-ok-'));
  const { fetchImpl, calls } = mockFetch();
  try {
    const result = await syncGithubPawnSource({
      repository: 'pectoree/archantum',
      ref: 'main',
      artifactDir,
      fetchImpl,
    });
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
  } finally {
    await rm(artifactDir, { recursive: true, force: true });
  }
});

test('failed download never replaces the previously published source mirror', async () => {
  const artifactDir = await mkdtemp(path.join(os.tmpdir(), 'github-source-keep-'));
  const sourceRoot = path.join(artifactDir, 'source');
  await mkdir(path.join(sourceRoot, 'gamemodes'), { recursive: true });
  await import('node:fs/promises').then(({ writeFile }) =>
    writeFile(path.join(sourceRoot, 'gamemodes', 'arch.pwn'), 'previous-good-source'),
  );
  const { fetchImpl } = mockFetch({ failPath: 'include/a_samp.inc' });
  try {
    await assert.rejects(() => syncGithubPawnSource({
      repository: 'pectoree/archantum',
      ref: 'main',
      artifactDir,
      fetchImpl,
    }), /Download source gagal/);
    assert.equal(
      await readFile(path.join(sourceRoot, 'gamemodes', 'arch.pwn'), 'utf8'),
      'previous-good-source',
    );
  } finally {
    await rm(artifactDir, { recursive: true, force: true });
  }
});

test('truncated GitHub tree and invalid blob hashes are rejected', async () => {
  const artifactDir = await mkdtemp(path.join(os.tmpdir(), 'github-source-invalid-'));
  try {
    const truncated = mockFetch({ truncated: true });
    await assert.rejects(() => syncGithubPawnSource({ artifactDir, fetchImpl: truncated.fetchImpl }), /tree terpotong/);
    const wrongBlob = mockFetch({ wrongBlob: true });
    await assert.rejects(() => syncGithubPawnSource({ artifactDir, fetchImpl: wrongBlob.fetchImpl }), /Git blob SHA tidak cocok/);
  } finally {
    await rm(artifactDir, { recursive: true, force: true });
  }
});
