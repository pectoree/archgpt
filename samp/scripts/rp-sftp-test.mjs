import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { auditMysqlServerConfig } from '../dist/config-audit.js';

const source = await readFile(new URL('../src/rp-sftp.ts', import.meta.url), 'utf8');
const indexSource = await readFile(new URL('../src/index.ts', import.meta.url), 'utf8');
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
  "server.tool(\n    'rp_sftp_config_audit'",
  "auditMysqlServerConfig(config)",
  "valuesReturned: false",
  "server.tool(\n    'rp_sftp_log_tail'",
  "RP_SFTP_HOST_FINGERPRINT",
  "RP_SFTP_KNOWN_HOSTS",
  "knownHosts.split(/\\r?\\n/)",
  "trimmed.split(/\\s+/)",
  "RP_SFTP_USERNAME?.trim()",
  "resolveHostFingerprints(host, port)",
  "hostVerifier:",
  "FINGERPRINT_REQUIRED host=${host} port=${port} value=SHA256:${actual}",
  "return false;",
  "HOST_KEY_MISMATCH host=${host} port=${port} presented=SHA256:${actual}",
  "split(',').map(fingerprintValue)",
  "(entry.attrs.mode & 0o170000) === 0o040000",
  "createHash('sha256')",
  "manual_panel_only",
];

for (const fragment of required) {
  assert.ok(source.includes(fragment), `Missing deployment safety contract: ${fragment}`);
}

assert.ok(!source.includes('process.env.RP_SFTP_PASSWORD ||'), 'SFTP password must never have an insecure fallback.');
assert.ok(!source.includes('client.connect({ host, port, username, password, hostVerifier: () => true'), 'Host-key verification must not be bypassed.');
assert.ok(!source.includes("server.tool(\\n    'rp_deploy_arch_amx'"), 'Direct production deploy tool must not be registered in MCP.');
assert.ok(!source.includes('rp_deploy_arch_amx'), 'Direct production deploy implementation must be removed.');
assert.match(indexSource, /realpath\(requestedRoot\)/, 'set_server_root must verify the requested root with realpath.');
assert.match(indexSource, /realpath\(allowedRoot\)/, 'set_server_root must verify the approved source root with realpath.');
assert.ok(indexSource.includes('hanya boleh menunjuk ke mirror Pawn hasil source sync yang diizinkan'), 'Arbitrary filesystem roots must be blocked.');
assert.ok(!indexSource.includes('host: z.string().optional()'), 'set_server_root must not accept a remote host override.');
assert.ok(indexSource.includes('const actualRoot = await resolveAllowedSourceRoot(root);'), 'Startup SAMP_SERVER_ROOT must pass through the same source-root sandbox.');
assert.ok(!indexSource.includes('updateConnection(root, process.env.SAMP_HOST'), 'Startup must not accept an arbitrary host override.');


const configuredFixture = [
  '# rp_mysql_host commented.example',
  '// rp_mysql_user commented_user',
  'rp_mysql_host 127.0.0.1',
  'rp_mysql_user app_fixture_user',
  'rp_mysql_password fixture-only-not-a-real-password',
  'rp_mysql_database arch_fixture',
].join('\n');
const configuredAudit = auditMysqlServerConfig(configuredFixture);
assert.equal(configuredAudit.ready, true);
assert.deepEqual(configuredAudit.missing, []);
assert.deepEqual(configuredAudit.placeholders, []);
assert.ok(!JSON.stringify(configuredAudit).includes('fixture-only-not-a-real-password'));

const placeholderAudit = auditMysqlServerConfig([
  'rp_mysql_host localhost',
  'rp_mysql_user CHANGE_ME',
  'rp_mysql_password ""',
  '; rp_mysql_database commented_database',
].join('\n'));
assert.equal(placeholderAudit.ready, false);
assert.deepEqual(placeholderAudit.missing, ['rp_mysql_password', 'rp_mysql_database']);
assert.deepEqual(placeholderAudit.placeholders, ['rp_mysql_user']);

const lastValueWinsAudit = auditMysqlServerConfig([
  'rp_mysql_password CHANGE_ME',
  'rp_mysql_password configured-fixture-value',
].join('\n'));
assert.equal(lastValueWinsAudit.settings.rp_mysql_password, 'configured');
assert.ok(!JSON.stringify(lastValueWinsAudit).includes('configured-fixture-value'));

console.log(`RP SFTP read-only contract tests passed (${required.length + 2} safety checks); MySQL config redaction tests passed (3 fixtures).`);
