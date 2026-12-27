import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/rp-sftp.ts', import.meta.url), 'utf8');
const required = [
  "server.tool(\n    'rp_sftp_source_sync'",
  "SOURCE_ROOTS = ['gamemodes', 'include', 'pawno/include'] as const",
  "SOURCE_MAX_FILES = 3000",
  "SOURCE_MAX_BYTES = 80 * 1024 * 1024",
  "SOURCE_EXTENSIONS = new Set(['.pwn', '.inc'])",
  "mirrorSourceDirectory(connection.sftp",
  "localSourceRoot: SOURCE_DIR",
  "entryPointSha256: entry.sha256",
  "server.tool(\n    'rp_sftp_status'",
  "server.tool(\n    'rp_deploy_arch_amx'",
  "server.tool(\n    'rp_sftp_log_tail'",
  "RP_SFTP_HOST_FINGERPRINT",
  "RP_SFTP_KNOWN_HOSTS",
  "RP_SFTP_USERNAME?.trim()",
  "resolveHostFingerprints(host, port)",
  "hostVerifier:",
  "FINGERPRINT_REQUIRED host=${host} port=${port} value=SHA256:${actual}",
  "return false;",
  "HOST_KEY_MISMATCH host=${host} port=${port} presented=SHA256:${actual}",
  "split(',').map(fingerprintValue)",
  "(entry.attrs.mode & 0o170000) === 0o040000",
  "createHash('sha256')",
  "backups/arch-",
  ".arch.amx.uploading-",
  "replaceRemote(sftp, temporary, target, rollback)",
  "confirm: z.literal(true)",
  "manual_panel_only",
];

for (const fragment of required) {
  assert.ok(source.includes(fragment), `Missing deployment safety contract: ${fragment}`);
}

assert.ok(!source.includes('process.env.RP_SFTP_PASSWORD ||'), 'SFTP password must never have an insecure fallback.');
assert.ok(!source.includes('client.connect({ host, port, username, password, hostVerifier: () => true'), 'Host-key verification must not be bypassed.');

console.log(`RP SFTP contract tests passed (${required.length} safety checks).`);
