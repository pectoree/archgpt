import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pipeline } from 'node:stream/promises';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

const require = createRequire(import.meta.url);
const { Client } = require('ssh2') as { Client: new () => any };
const ARTIFACT_DIR = path.resolve(
  process.env.RP_DEPLOY_ARTIFACT_DIR || path.join(process.cwd(), 'artifacts'),
);
const REMOTE_ROOT = path.posix.resolve(process.env.RP_SFTP_REMOTE_ROOT || '/');

type SftpConnection = { client: any; sftp: any };

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Environment variable ${name} belum diatur di panel Bot.`);
  return value;
}

function fingerprintValue(value: string): string {
  return value.replace(/^SHA256:/i, '').replace(/=+$/, '').trim();
}

async function connectSftp(): Promise<SftpConnection> {
  const host = requiredEnv('RP_SFTP_HOST');
  const username = requiredEnv('RP_SFTP_USER');
  const password = requiredEnv('RP_SFTP_PASSWORD');
  const expectedFingerprints = requiredEnv('RP_SFTP_HOST_FINGERPRINT').split(',').map(fingerprintValue);
  const port = Number(process.env.RP_SFTP_PORT || 2022);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('RP_SFTP_PORT tidak valid.');
  }

  const client = new Client();
  const connection = await new Promise<SftpConnection>((resolve, reject) => {
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      client.end();
      reject(error);
    };
    client.once('error', fail);
    client.once('ready', () => {
      client.sftp((error: Error | undefined, sftp: any) => {
        if (error) return fail(error);
        if (settled) return;
        settled = true;
        client.removeListener('error', fail);
        resolve({ client, sftp });
      });
    });
    client.connect({
      host,
      port,
      username,
      password,
      readyTimeout: 15000,
      keepaliveInterval: 10000,
      keepaliveCountMax: 3,
      hostHash: 'sha256',
      hostVerifier: (hash: Buffer | string) => {
        const actual = fingerprintValue(Buffer.isBuffer(hash) ? hash.toString('base64') : String(hash));
        return expectedFingerprints.includes(actual);
      },
    });
  });
  return connection;
}

function remotePath(relative: string): string {
  if (!relative || relative.startsWith('/') || relative.split('/').some((part) => part === '..')) {
    throw new Error('Path remote tidak valid.');
  }
  const resolved = path.posix.resolve(REMOTE_ROOT, relative);
  if (resolved !== REMOTE_ROOT && !resolved.startsWith(REMOTE_ROOT.endsWith('/') ? REMOTE_ROOT : REMOTE_ROOT + '/')) {
    throw new Error('Path remote keluar dari RP_SFTP_REMOTE_ROOT.');
  }
  return resolved;
}

function callSftp<T>(sftp: any, method: string, ...args: any[]): Promise<T> {
  return new Promise((resolve, reject) => {
    sftp[method](...args, (error: Error | undefined, value: T) => {
      if (error) reject(error);
      else resolve(value);
    });
  });
}

async function exists(sftp: any, remote: string): Promise<boolean> {
  try {
    await callSftp(sftp, 'stat', remote);
    return true;
  } catch {
    return false;
  }
}

async function mkdirs(sftp: any, remote: string): Promise<void> {
  const parts = remote.split('/').filter(Boolean);
  let current = '';
  for (const part of parts) {
    current += '/' + part;
    if (!(await exists(sftp, current))) {
      await callSftp(sftp, 'mkdir', current);
    }
  }
}

async function replaceRemote(sftp: any, source: string, target: string, rollback: string): Promise<void> {
  if (typeof sftp.ext_openssh_rename === 'function') {
    try {
      await new Promise<void>((resolve, reject) => {
        sftp.ext_openssh_rename(source, target, (error: Error | undefined) => error ? reject(error) : resolve());
      });
      return;
    } catch { /* server may not support the OpenSSH atomic rename extension */ }
  }

  const hadTarget = await exists(sftp, target);
  if (hadTarget) await callSftp(sftp, 'rename', target, rollback);
  try {
    await callSftp(sftp, 'rename', source, target);
  } catch (error) {
    if (hadTarget) await callSftp(sftp, 'rename', rollback, target).catch(() => undefined);
    throw error;
  }
  if (hadTarget) await callSftp(sftp, 'unlink', rollback).catch(() => undefined);
}

async function hashLocal(file: string): Promise<{ sha256: string; size: number }> {
  const info = await stat(file);
  if (!info.isFile()) throw new Error('Artifact bukan file biasa.');
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return { sha256: hash.digest('hex'), size: info.size };
}

async function hashRemote(sftp: any, remote: string): Promise<{ sha256: string; size: number }> {
  const info = await callSftp<any>(sftp, 'stat', remote);
  const hash = createHash('sha256');
  const stream = sftp.createReadStream(remote);
  for await (const chunk of stream) hash.update(chunk as Buffer);
  return { sha256: hash.digest('hex'), size: info.size };
}

async function readRemoteText(sftp: any, remote: string, maxBytes = 65536): Promise<string> {
  const info = await callSftp<any>(sftp, 'stat', remote);
  const start = Math.max(0, info.size - maxBytes);
  const chunks: Buffer[] = [];
  const stream = sftp.createReadStream(remote, { start });
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

async function localArtifact(): Promise<{ file: string; sha256: string; size: number }> {
  await mkdir(ARTIFACT_DIR, { recursive: true });
  const file = path.join(ARTIFACT_DIR, 'arch.amx');
  const result = await hashLocal(file);
  return { file, ...result };
}

async function closeConnection(connection: SftpConnection): Promise<void> {
  connection.client.end();
}

export function registerRpSftpTools(server: McpServer): void {
  server.tool(
    'rp_sftp_status',
    'Read-only check of the RP SFTP connection, remote server root, active gamemode config, current arch.amx, and locally staged deployment artifact. Host-key fingerprint verification is mandatory.',
    {},
    async () => {
      let connection: SftpConnection | undefined;
      try {
        connection = await connectSftp();
        const { sftp } = connection;
        const rootEntries = await callSftp<any[]>(sftp, 'readdir', REMOTE_ROOT);
        const target = remotePath('gamemodes/arch.amx');
        const remote = await hashRemote(sftp, target);
        let gamemode = 'unknown';
        let port = 'unknown';
        let configFound = false;
        try {
          const config = await readRemoteText(sftp, remotePath('server.cfg'), 65536);
          configFound = true;
          gamemode = config.match(/^\s*gamemode0\s+(\S+)/im)?.[1] || 'unknown';
          port = config.match(/^\s*port\s+(\d+)/im)?.[1] || 'unknown';
        } catch { /* optional config read */ }
        let artifact: { sha256: string; size: number } | null = null;
        let artifactError: string | null = null;
        try {
          const staged = await localArtifact();
          artifact = { sha256: staged.sha256, size: staged.size };
        } catch (error) {
          artifactError = error instanceof Error ? error.message : String(error);
        }
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              connected: true,
              remoteRoot: REMOTE_ROOT,
              rootEntries: rootEntries.map((entry) => ({ name: entry.filename, type: (entry.attrs.mode & 0o170000) === 0o040000 ? 'directory' : 'file', size: entry.attrs.size })),
              config: { found: configFound, gamemode, port },
              remoteArch: remote,
              stagedArtifact: artifact,
              stagedArtifactError: artifactError,
              restart: 'manual_panel_only',
            }, null, 2),
          }],
        };
      } catch (error) {
        return { content: [{ type: 'text', text: `SFTP status gagal: ${error instanceof Error ? error.message : String(error)}` }], isError: true };
      } finally {
        if (connection) await closeConnection(connection);
      }
    },
  );

  server.tool(
    'rp_deploy_arch_amx',
    'Deploy a staged arch.amx to the RP server. Requires exact SHA-256 confirmation, creates and verifies a remote backup, uploads to a temporary file, verifies remote SHA-256 and size, then replaces gamemodes/arch.amx. It never restarts the RP server.',
    {
      expectedSha256: z.string().regex(/^[a-f0-9]{64}$/i).describe('SHA-256 returned by rp_sftp_status for the staged artifact.'),
      confirm: z.literal(true).describe('Explicitly confirm the production file replacement.'),
    },
    async ({ expectedSha256 }) => {
      let connection: SftpConnection | undefined;
      let temporary = '';
      try {
        const staged = await localArtifact();
        if (staged.sha256.toLowerCase() !== expectedSha256.toLowerCase()) {
          throw new Error('SHA-256 artifact tidak cocok dengan konfirmasi. Tidak ada file remote yang diubah.');
        }
        connection = await connectSftp();
        const { sftp } = connection;
        const target = remotePath('gamemodes/arch.amx');
        const backupDir = remotePath('backups');
        const backup = remotePath(`backups/arch-${new Date().toISOString().replace(/[:.]/g, '-')}.amx`);
        const rollback = remotePath(`gamemodes/.arch.amx.rollback-${Date.now()}`);
        temporary = remotePath(`gamemodes/.arch.amx.uploading-${Date.now()}`);

        await mkdirs(sftp, backupDir);
        if (!(await exists(sftp, target))) throw new Error('File produksi gamemodes/arch.amx tidak ditemukan.');
        const before = await hashRemote(sftp, target);
        await pipeline(sftp.createReadStream(target), sftp.createWriteStream(backup));
        const backupHash = await hashRemote(sftp, backup);
        if (backupHash.sha256 !== before.sha256 || backupHash.size !== before.size) {
          throw new Error('Verifikasi backup gagal. File produksi tidak disentuh.');
        }

        await new Promise<void>((resolve, reject) => {
          sftp.fastPut(staged.file, temporary, (error: Error | undefined) => error ? reject(error) : resolve());
        });
        const uploaded = await hashRemote(sftp, temporary);
        if (uploaded.sha256 !== staged.sha256 || uploaded.size !== staged.size) {
          await callSftp(sftp, 'unlink', temporary).catch(() => undefined);
          temporary = '';
          throw new Error('Verifikasi upload gagal. File produksi tetap utuh.');
        }

        await replaceRemote(sftp, temporary, target, rollback);
        temporary = '';

        const after = await hashRemote(sftp, target);
        if (after.sha256 !== staged.sha256 || after.size !== staged.size) {
          const restoreTemp = remotePath(`gamemodes/.arch.amx.restore-${Date.now()}`);
          await pipeline(sftp.createReadStream(backup), sftp.createWriteStream(restoreTemp));
          const restoredCopy = await hashRemote(sftp, restoreTemp);
          if (restoredCopy.sha256 !== before.sha256 || restoredCopy.size !== before.size) {
            throw new Error('Verifikasi akhir gagal dan salinan restore tidak valid. Backup asli tetap tersedia di ' + backup);
          }
          await replaceRemote(sftp, restoreTemp, target, rollback);
          const restored = await hashRemote(sftp, target);
          if (restored.sha256 !== before.sha256 || restored.size !== before.size) {
            throw new Error('Verifikasi akhir gagal; pemulihan otomatis belum terverifikasi. Backup asli tersedia di ' + backup);
          }
          throw new Error('Checksum setelah penggantian tidak cocok. AMX lama berhasil dipulihkan dan diverifikasi; backup: ' + backup);
        }
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              success: true,
              remoteFile: target,
              backupFile: backup,
              previous: before,
              newFile: after,
              verified: true,
              restart: 'manual_panel_only',
              nextStep: 'Restart server RP dari panel hosting, lalu jalankan rp_sftp_log_tail untuk memeriksa log.',
            }, null, 2),
          }],
        };
      } catch (error) {
        if (connection && temporary) {
          await callSftp(connection.sftp, 'unlink', temporary).catch(() => undefined);
        }
        return { content: [{ type: 'text', text: `Deployment gagal: ${error instanceof Error ? error.message : String(error)}` }], isError: true };
      } finally {
        if (connection) await closeConnection(connection);
      }
    },
  );

  server.tool(
    'rp_sftp_log_tail',
    'Read the last part of the RP server log over SFTP. Only log.txt or svlog.txt can be read; credentials are not requested or returned.',
    {
      file: z.enum(['log.txt', 'svlog.txt']).default('log.txt'),
      bytes: z.number().int().min(1024).max(65536).default(12000),
    },
    async ({ file, bytes }) => {
      let connection: SftpConnection | undefined;
      try {
        connection = await connectSftp();
        const remote = remotePath(file);
        const text = await readRemoteText(connection.sftp, remote, bytes);
        return { content: [{ type: 'text', text: `Log tail: ${remote}\n${text}` }] };
      } catch (error) {
        return { content: [{ type: 'text', text: `Gagal membaca log RP: ${error instanceof Error ? error.message : String(error)}` }], isError: true };
      } finally {
        if (connection) await closeConnection(connection);
      }
    },
  );
}
