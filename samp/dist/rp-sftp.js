import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
const require = createRequire(import.meta.url);
const { Client } = require('ssh2');
const ARTIFACT_DIR = path.resolve(process.env.RP_DEPLOY_ARTIFACT_DIR || path.join(process.cwd(), 'artifacts'));
const REMOTE_ROOT = path.posix.resolve(process.env.RP_SFTP_REMOTE_ROOT || '/');
function requiredEnv(name) {
    const value = process.env[name]?.trim();
    if (!value)
        throw new Error(`Environment variable ${name} belum diatur di panel Bot.`);
    return value;
}
function fingerprintValue(value) {
    return value.replace(/^SHA256:/i, '').replace(/=+$/, '').trim();
}
function resolveHostFingerprints(host, port) {
    const direct = process.env.RP_SFTP_HOST_FINGERPRINT?.trim();
    if (direct) {
        const pins = direct.split(',').map(fingerprintValue).filter(Boolean);
        if (pins.length)
            return pins;
    }
    const knownHosts = process.env.RP_SFTP_KNOWN_HOSTS?.trim();
    if (!knownHosts)
        return []; // Bootstrap mode: discover once, print the pin, and reject this connection.
    const acceptedHosts = new Set([host, `[${host}]:${port}`]);
    const pins = [];
    for (const line of knownHosts.split(/\\r?\\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#'))
            continue;
        const parts = trimmed.split(/\\s+/);
        if (parts.length >= 3) {
            const hostPatterns = parts[0].split(',');
            const hostMatches = hostPatterns.some((pattern) => acceptedHosts.has(pattern));
            if (!hostMatches)
                continue;
            try {
                const digest = createHash('sha256').update(Buffer.from(parts[2], 'base64')).digest('base64');
                pins.push(fingerprintValue(digest));
            }
            catch { /* malformed known_hosts entry */ }
        }
        else if (/^(SHA256:)?[A-Za-z0-9+/]{30,}={0,2}$/.test(trimmed)) {
            pins.push(fingerprintValue(trimmed));
        }
    }
    const unique = [...new Set(pins)];
    if (!unique.length)
        throw new Error('RP_SFTP_KNOWN_HOSTS tidak memuat host key/fingerprint yang cocok untuk host dan port RP.');
    return unique;
}
async function connectSftp() {
    const host = process.env.RP_SFTP_HOST?.trim() || 'node.viancloud.my.id';
    const username = process.env.RP_SFTP_USERNAME?.trim() || requiredEnv('RP_SFTP_USER');
    const password = requiredEnv('RP_SFTP_PASSWORD');
    const port = Number(process.env.RP_SFTP_PORT || 2022);
    const expectedFingerprints = resolveHostFingerprints(host, port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('RP_SFTP_PORT tidak valid.');
    }
    const client = new Client();
    const connection = await new Promise((resolve, reject) => {
        let settled = false;
        const fail = (error) => {
            if (settled)
                return;
            settled = true;
            client.end();
            reject(error);
        };
        client.once('error', fail);
        client.once('ready', () => {
            client.sftp((error, sftp) => {
                if (error)
                    return fail(error);
                if (settled)
                    return;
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
            hostVerifier: (hash) => {
                const actual = fingerprintValue(Buffer.isBuffer(hash) ? hash.toString('base64') : String(hash));
                if (expectedFingerprints.length === 0) {
                    console.error(`[RP SFTP] FINGERPRINT_REQUIRED host=${host} port=${port} value=SHA256:${actual}`);
                    console.error('[RP SFTP] Connection rejected. Verify this fingerprint independently, then set RP_SFTP_HOST_FINGERPRINT.');
                    return false;
                }
                const accepted = expectedFingerprints.includes(actual);
                if (!accepted)
                    console.error(`[RP SFTP] HOST_KEY_MISMATCH host=${host} port=${port} presented=SHA256:${actual}`);
                return accepted;
            },
        });
    });
    return connection;
}
function remotePath(relative) {
    if (!relative || relative.startsWith('/') || relative.split('/').some((part) => part === '..')) {
        throw new Error('Path remote tidak valid.');
    }
    const resolved = path.posix.resolve(REMOTE_ROOT, relative);
    if (resolved !== REMOTE_ROOT && !resolved.startsWith(REMOTE_ROOT.endsWith('/') ? REMOTE_ROOT : REMOTE_ROOT + '/')) {
        throw new Error('Path remote keluar dari RP_SFTP_REMOTE_ROOT.');
    }
    return resolved;
}
function callSftp(sftp, method, ...args) {
    return new Promise((resolve, reject) => {
        sftp[method](...args, (error, value) => {
            if (error)
                reject(error);
            else
                resolve(value);
        });
    });
}
async function exists(sftp, remote) {
    try {
        await callSftp(sftp, 'stat', remote);
        return true;
    }
    catch {
        return false;
    }
}
async function mkdirs(sftp, remote) {
    const parts = remote.split('/').filter(Boolean);
    let current = '';
    for (const part of parts) {
        current += '/' + part;
        if (!(await exists(sftp, current))) {
            await callSftp(sftp, 'mkdir', current);
        }
    }
}
async function replaceRemote(sftp, source, target, rollback) {
    if (typeof sftp.ext_openssh_rename === 'function') {
        try {
            await new Promise((resolve, reject) => {
                sftp.ext_openssh_rename(source, target, (error) => error ? reject(error) : resolve());
            });
            return;
        }
        catch { /* server may not support the OpenSSH atomic rename extension */ }
    }
    const hadTarget = await exists(sftp, target);
    if (hadTarget)
        await callSftp(sftp, 'rename', target, rollback);
    try {
        await callSftp(sftp, 'rename', source, target);
    }
    catch (error) {
        if (hadTarget)
            await callSftp(sftp, 'rename', rollback, target).catch(() => undefined);
        throw error;
    }
    if (hadTarget)
        await callSftp(sftp, 'unlink', rollback).catch(() => undefined);
}
async function hashLocal(file) {
    const info = await stat(file);
    if (!info.isFile())
        throw new Error('Artifact bukan file biasa.');
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(file))
        hash.update(chunk);
    return { sha256: hash.digest('hex'), size: info.size };
}
async function hashRemote(sftp, remote) {
    const info = await callSftp(sftp, 'stat', remote);
    const hash = createHash('sha256');
    const stream = sftp.createReadStream(remote);
    for await (const chunk of stream)
        hash.update(chunk);
    return { sha256: hash.digest('hex'), size: info.size };
}
async function readRemoteText(sftp, remote, maxBytes = 65536) {
    const info = await callSftp(sftp, 'stat', remote);
    const start = Math.max(0, info.size - maxBytes);
    const chunks = [];
    const stream = sftp.createReadStream(remote, { start });
    for await (const chunk of stream)
        chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks).toString('utf8');
}
async function localArtifact() {
    await mkdir(ARTIFACT_DIR, { recursive: true });
    const file = path.join(ARTIFACT_DIR, 'arch.amx');
    const result = await hashLocal(file);
    return { file, ...result };
}
async function closeConnection(connection) {
    connection.client.end();
}
const SOURCE_DIR = path.join(ARTIFACT_DIR, 'source');
const SOURCE_ROOTS = ['gamemodes', 'include', 'pawno/include'];
const SOURCE_EXTENSIONS = new Set(['.pwn', '.inc']);
const SOURCE_MAX_FILES = 3000;
const SOURCE_MAX_BYTES = 80 * 1024 * 1024;
const SOURCE_MAX_DEPTH = 8;
async function listRemote(sftp, remote) {
    return callSftp(sftp, 'readdir', remote);
}
async function downloadRemoteFile(sftp, remote, local) {
    await mkdir(path.dirname(local), { recursive: true });
    await new Promise((resolve, reject) => {
        sftp.fastGet(remote, local, (error) => error ? reject(error) : resolve());
    });
}
async function mirrorSourceDirectory(sftp, remoteDir, localDir, depth, state) {
    if (depth > SOURCE_MAX_DEPTH)
        throw new Error(`Source mirror melewati batas kedalaman di ${remoteDir}`);
    const entries = await listRemote(sftp, remoteDir);
    for (const entry of entries) {
        const name = String(entry.filename || '');
        if (!name || name === '.' || name === '..' || name.includes('/') || name.includes(String.fromCharCode(92)))
            continue;
        const mode = Number(entry.attrs?.mode || 0) & 0o170000;
        const remote = path.posix.join(remoteDir, name);
        const local = path.join(localDir, name);
        if (mode === 0o040000) {
            if (['.git', 'node_modules', 'logs', 'backups'].includes(name))
                continue;
            await mirrorSourceDirectory(sftp, remote, local, depth + 1, state);
            continue;
        }
        // Only regular Pawn source/include files are copied. Symlinks and binaries are ignored.
        if (mode !== 0o100000 || !SOURCE_EXTENSIONS.has(path.posix.extname(name).toLowerCase()))
            continue;
        const size = Number(entry.attrs?.size || 0);
        if (!Number.isSafeInteger(size) || size < 0)
            throw new Error(`Ukuran file remote tidak valid: ${remote}`);
        if (state.files + 1 > SOURCE_MAX_FILES || state.bytes + size > SOURCE_MAX_BYTES) {
            throw new Error('Source mirror melewati batas 3000 file atau 80 MiB; tidak ada hasil parsial yang dipublikasikan.');
        }
        await downloadRemoteFile(sftp, remote, local);
        const digest = await hashLocal(local);
        if (digest.size !== size)
            throw new Error(`Ukuran hasil download tidak cocok: ${remote}`);
        state.files += 1;
        state.bytes += digest.size;
        state.manifest.push({ path: remote, size: digest.size, sha256: digest.sha256 });
    }
}
export function registerRpSftpTools(server) {
    server.tool('rp_sftp_source_sync', 'Mirror only Pawn source and include files from the RP SFTP server into the Bot workspace. Copies .pwn/.inc from gamemodes, include, and pawno/include; excludes AMX binaries, configs, logs, credentials, symlinks, and unrelated files. Returns the local source root for set_server_root.', {}, async () => {
        let connection;
        const staging = path.join(ARTIFACT_DIR, 'source-staging');
        try {
            connection = await connectSftp();
            await mkdir(ARTIFACT_DIR, { recursive: true });
            await rm(staging, { recursive: true, force: true });
            await mkdir(staging, { recursive: true });
            const state = { files: 0, bytes: 0, manifest: [] };
            for (const root of SOURCE_ROOTS) {
                const remote = remotePath(root);
                if (!(await exists(connection.sftp, remote)))
                    continue;
                await mirrorSourceDirectory(connection.sftp, remote, path.join(staging, root), 0, state);
            }
            if (state.files === 0)
                throw new Error('Tidak ditemukan file .pwn/.inc pada folder source yang diizinkan.');
            const entry = state.manifest.find((item) => item.path === 'gamemodes/arch.pwn');
            if (!entry)
                throw new Error('gamemodes/arch.pwn tidak ditemukan. Source mirror tidak dipublikasikan.');
            const previous = `${SOURCE_DIR}.previous-${Date.now()}`;
            const hadPrevious = await (async () => {
                try {
                    await stat(SOURCE_DIR);
                    return true;
                }
                catch {
                    return false;
                }
            })();
            if (hadPrevious)
                await rename(SOURCE_DIR, previous);
            try {
                await rename(staging, SOURCE_DIR);
            }
            catch (publishError) {
                if (hadPrevious)
                    await rename(previous, SOURCE_DIR).catch(() => undefined);
                throw publishError;
            }
            if (hadPrevious)
                await rm(previous, { recursive: true, force: true });
            return {
                content: [{
                        type: 'text',
                        text: JSON.stringify({
                            success: true,
                            localSourceRoot: SOURCE_DIR,
                            entryPoint: path.join(SOURCE_DIR, 'gamemodes', 'arch.pwn'),
                            fileCount: state.files,
                            totalBytes: state.bytes,
                            totalMiB: Number((state.bytes / 1024 / 1024).toFixed(2)),
                            roots: SOURCE_ROOTS,
                            entryPointSha256: entry.sha256,
                            manifest: state.manifest,
                            nextStep: 'Call set_server_root with localSourceRoot to enable file inspection and TextDraw tools on this synchronized source.',
                            note: 'Mirror is a point-in-time copy. Run rp_sftp_source_sync again after remote source changes.',
                        }, null, 2),
                    }],
            };
        }
        catch (error) {
            await rm(staging, { recursive: true, force: true }).catch(() => undefined);
            return { content: [{ type: 'text', text: `Source sync gagal: ${error instanceof Error ? error.message : String(error)}` }], isError: true };
        }
        finally {
            if (connection)
                await closeConnection(connection);
        }
    });
    server.tool('rp_sftp_status', 'Read-only check of the RP SFTP connection, remote server root, active gamemode config, current arch.amx, and locally staged deployment artifact. Host-key fingerprint verification is mandatory.', {}, async () => {
        let connection;
        try {
            connection = await connectSftp();
            const { sftp } = connection;
            const rootEntries = await callSftp(sftp, 'readdir', REMOTE_ROOT);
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
            }
            catch { /* optional config read */ }
            let artifact = null;
            let artifactError = null;
            try {
                const staged = await localArtifact();
                artifact = { sha256: staged.sha256, size: staged.size };
            }
            catch (error) {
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
        }
        catch (error) {
            return { content: [{ type: 'text', text: `SFTP status gagal: ${error instanceof Error ? error.message : String(error)}` }], isError: true };
        }
        finally {
            if (connection)
                await closeConnection(connection);
        }
    });
    server.tool('rp_deploy_arch_amx', 'Deploy a staged arch.amx to the RP server. Requires exact SHA-256 confirmation, creates and verifies a remote backup, uploads to a temporary file, verifies remote SHA-256 and size, then replaces gamemodes/arch.amx. It never restarts the RP server.', {
        expectedSha256: z.string().regex(/^[a-f0-9]{64}$/i).describe('SHA-256 returned by rp_sftp_status for the staged artifact.'),
        confirm: z.literal(true).describe('Explicitly confirm the production file replacement.'),
    }, async ({ expectedSha256 }) => {
        let connection;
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
            if (!(await exists(sftp, target)))
                throw new Error('File produksi gamemodes/arch.amx tidak ditemukan.');
            const before = await hashRemote(sftp, target);
            await pipeline(sftp.createReadStream(target), sftp.createWriteStream(backup));
            const backupHash = await hashRemote(sftp, backup);
            if (backupHash.sha256 !== before.sha256 || backupHash.size !== before.size) {
                throw new Error('Verifikasi backup gagal. File produksi tidak disentuh.');
            }
            await new Promise((resolve, reject) => {
                sftp.fastPut(staged.file, temporary, (error) => error ? reject(error) : resolve());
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
        }
        catch (error) {
            if (connection && temporary) {
                await callSftp(connection.sftp, 'unlink', temporary).catch(() => undefined);
            }
            return { content: [{ type: 'text', text: `Deployment gagal: ${error instanceof Error ? error.message : String(error)}` }], isError: true };
        }
        finally {
            if (connection)
                await closeConnection(connection);
        }
    });
    server.tool('rp_sftp_log_tail', 'Read the last part of the RP server log over SFTP. Only log.txt or svlog.txt can be read; credentials are not requested or returned.', {
        file: z.enum(['log.txt', 'svlog.txt']).default('log.txt'),
        bytes: z.number().int().min(1024).max(65536).default(12000),
    }, async ({ file, bytes }) => {
        let connection;
        try {
            connection = await connectSftp();
            const remote = remotePath(file);
            const text = await readRemoteText(connection.sftp, remote, bytes);
            return { content: [{ type: 'text', text: `Log tail: ${remote}\n${text}` }] };
        }
        catch (error) {
            return { content: [{ type: 'text', text: `Gagal membaca log RP: ${error instanceof Error ? error.message : String(error)}` }], isError: true };
        }
        finally {
            if (connection)
                await closeConnection(connection);
        }
    });
}
