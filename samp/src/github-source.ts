import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

const SOURCE_DIR_NAME = 'source';
const SOURCE_ROOTS = ['gamemodes', 'include', 'pawno/include'] as const;
const SOURCE_EXTENSIONS = new Set(['.pwn', '.inc']);
const SOURCE_MAX_FILES = 3000;
const SOURCE_MAX_BYTES = 80 * 1024 * 1024;
const DOWNLOAD_CONCURRENCY = 8;
const REPOSITORY_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const SHA_PATTERN = /^[a-f0-9]{40}$/i;

type GitTreeEntry = {
  path: string;
  mode: string;
  type: string;
  size?: number;
  sha?: string;
};

type SourceFile = {
  path: string;
  size: number;
  sha: string;
};

type SyncOptions = {
  repository?: string;
  ref?: string;
  artifactDir?: string;
  token?: string;
  fetchImpl?: typeof fetch;
};

function safeRef(ref: string): boolean {
  return ref.length > 0 && ref.length <= 200 &&
    !ref.startsWith('/') && !ref.includes('..') &&
    !ref.includes('\\') && /^[A-Za-z0-9._/-]+$/.test(ref);
}

function selectPawnSourceFiles(tree: GitTreeEntry[]): SourceFile[] {
  const selected = tree
    .filter((entry) => {
      if (entry.type !== 'blob' || !['100644', '100755'].includes(entry.mode)) return false;
      if (typeof entry.path !== 'string' || entry.path.includes('\\')) return false;
      const parts = entry.path.split('/');
      if (parts.some((part) => !part || part === '.' || part === '..')) return false;
      const inAllowedRoot = SOURCE_ROOTS.some((root) =>
        entry.path === root || entry.path.startsWith(root + '/'),
      );
      if (!inAllowedRoot || !SOURCE_EXTENSIONS.has(path.posix.extname(entry.path).toLowerCase())) return false;
      return true;
    })
    .map((entry) => {
      if (!Number.isSafeInteger(entry.size) || (entry.size ?? -1) < 0) {
        throw new Error('Ukuran source GitHub tidak valid: ' + entry.path);
      }
      if (typeof entry.sha !== 'string' || !SHA_PATTERN.test(entry.sha)) {
        throw new Error('Blob SHA source GitHub tidak valid: ' + entry.path);
      }
      return { path: entry.path, size: entry.size!, sha: entry.sha };
    })
    .sort((a, b) => a.path.localeCompare(b.path));

  if (selected.length === 0) throw new Error('Tidak ada file .pwn/.inc pada folder source GitHub yang diizinkan.');
  if (selected.length > SOURCE_MAX_FILES) throw new Error('Source GitHub melebihi batas 3000 file.');
  const totalBytes = selected.reduce((total, entry) => total + entry.size, 0);
  if (totalBytes > SOURCE_MAX_BYTES) throw new Error('Source GitHub melebihi batas 80 MiB.');
  if (!selected.some((entry) => entry.path === 'gamemodes/arch.pwn')) {
    throw new Error('gamemodes/arch.pwn tidak ditemukan pada repository/ref yang dipilih.');
  }
  return selected;
}

async function responseJson<T>(response: Response, label: string): Promise<T> {
  if (!response.ok) throw new Error('GitHub source ' + label + ' gagal: HTTP ' + response.status);
  try {
    return await response.json() as T;
  } catch {
    throw new Error('Respons GitHub source ' + label + ' bukan JSON yang valid.');
  }
}

async function runPool<T>(
  items: T[],
  concurrency: number,
  task: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      await task(items[index]);
    }
  });
  const results = await Promise.allSettled(workers);
  const failed = results.find((result) => result.status === 'rejected');
  if (failed?.status === 'rejected') throw failed.reason;
}

async function syncGithubPawnSource(options: SyncOptions = {}) {
  const repository = options.repository ?? process.env.GITHUB_SOURCE_REPO?.trim() ?? 'pectoree/archantum';
  const ref = options.ref ?? process.env.GITHUB_SOURCE_REF?.trim() ?? 'main';
  const artifactDir = path.resolve(
    options.artifactDir ?? process.env.RP_DEPLOY_ARTIFACT_DIR ?? path.join(process.cwd(), 'artifacts'),
  );
  const token = options.token ?? process.env.GITHUB_SOURCE_TOKEN?.trim() ?? '';
  const fetchImpl = options.fetchImpl ?? fetch;

  if (!REPOSITORY_PATTERN.test(repository)) throw new Error('GITHUB_SOURCE_REPO harus berbentuk owner/repository.');
  if (!safeRef(ref)) throw new Error('GITHUB_SOURCE_REF tidak valid.');

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'archantum-mcp-source-sync',
  };
  if (token) headers.Authorization = 'Bearer ' + token;

  const apiBase = 'https://api.github.com/repos/' + repository;
  const commitResponse = await fetchImpl(
    apiBase + '/commits/' + encodeURIComponent(ref),
    { headers, signal: AbortSignal.timeout(30000) },
  );
  const commit = await responseJson<{ sha?: string; commit?: { tree?: { sha?: string } } }>(commitResponse, 'commit');
  const commitSha = String(commit.sha ?? '');
  const treeSha = String(commit.commit?.tree?.sha ?? '');
  if (!SHA_PATTERN.test(commitSha) || !SHA_PATTERN.test(treeSha)) {
    throw new Error('GitHub commit/ref tidak mengembalikan SHA yang valid.');
  }

  const treeResponse = await fetchImpl(
    apiBase + '/git/trees/' + treeSha + '?recursive=1',
    { headers, signal: AbortSignal.timeout(30000) },
  );
  const treeData = await responseJson<{ truncated?: boolean; tree?: GitTreeEntry[] }>(treeResponse, 'tree');
  if (treeData.truncated === true) throw new Error('GitHub tree terpotong; source mirror dibatalkan.');
  if (!Array.isArray(treeData.tree)) throw new Error('GitHub tree tidak memiliki daftar file yang valid.');

  const files = selectPawnSourceFiles(treeData.tree as GitTreeEntry[]);
  const staging = path.join(artifactDir, 'source-staging-' + randomUUID());
  const sourceDir = path.join(artifactDir, SOURCE_DIR_NAME);
  await mkdir(artifactDir, { recursive: true });
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true });

  const manifest: Array<{ path: string; size: number; sha256: string; gitBlobSha: string }> = [];
  try {
    await runPool(files, DOWNLOAD_CONCURRENCY, async (file) => {
      const urlPath = file.path.split('/').map(encodeURIComponent).join('/');
      const url = 'https://raw.githubusercontent.com/' + repository + '/' + commitSha + '/' + urlPath;
      const response = await fetchImpl(url, {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw new Error('Download source gagal untuk ' + file.path + ': HTTP ' + response.status);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length !== file.size) throw new Error('Ukuran source tidak cocok: ' + file.path);
      const target = path.resolve(staging, ...file.path.split('/'));
      if (!target.startsWith(staging + path.sep)) throw new Error('Path source keluar dari staging: ' + file.path);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, bytes, { flag: 'wx' });
      const gitBlobSha = createHash('sha1').update('blob ' + bytes.length + String.fromCharCode(0)).update(bytes).digest('hex');
      if (gitBlobSha !== file.sha) throw new Error('Git blob SHA tidak cocok: ' + file.path);
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      manifest.push({ path: file.path, size: bytes.length, sha256, gitBlobSha });
    });

    const entry = manifest.find((item) => item.path === 'gamemodes/arch.pwn');
    if (!entry) throw new Error('gamemodes/arch.pwn tidak berhasil disinkronkan.');

    const previous = path.join(artifactDir, 'source.previous-' + randomUUID());
    let hadPrevious = false;
    try {
      await stat(sourceDir);
      hadPrevious = true;
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
    }
    if (hadPrevious) await rename(sourceDir, previous);
    try {
      await rename(staging, sourceDir);
    } catch (publishError) {
      if (hadPrevious) await rename(previous, sourceDir).catch(() => undefined);
      throw publishError;
    }
    if (hadPrevious) await rm(previous, { recursive: true, force: true });

    manifest.sort((a, b) => a.path.localeCompare(b.path));
    const totalBytes = manifest.reduce((total, item) => total + item.size, 0);
    return {
      success: true,
      source: 'github',
      repository,
      ref,
      commitSha,
      treeSha,
      localSourceRoot: sourceDir,
      entryPoint: path.join(sourceDir, 'gamemodes', 'arch.pwn'),
      fileCount: manifest.length,
      totalBytes,
      totalMiB: Number((totalBytes / 1024 / 1024).toFixed(2)),
      entryPointSha256: entry.sha256,
      manifest,
      nextStep: 'Call set_server_root with localSourceRoot to enable Pawn source inspection and TextDraw tools.',
      note: 'Mirror berasal dari commit GitHub yang dipin; file remote hosting tidak ditimpa.',
    };
  } catch (error) {
    await rm(staging, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

export function registerGithubSourceTools(server: McpServer, syncOptions: SyncOptions = {}): void {
  server.tool(
    'rp_github_source_sync',
    'Read-only mirror of .pwn/.inc files from the configured Archantum GitHub repository/ref into the Bot workspace. Pins one commit, verifies every blob size, limits files/bytes, and never writes to production hosting.',
    {},
    async () => {
      try {
        const result = await syncGithubPawnSource(syncOptions);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (error) {
        return {
          content: [{
            type: 'text',
            text: 'GitHub source sync gagal: ' + (error instanceof Error ? error.message : String(error)),
          }],
          isError: true,
        };
      }
    },
  );
}
