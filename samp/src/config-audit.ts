export type MysqlSettingName =
  | 'rp_mysql_host'
  | 'rp_mysql_user'
  | 'rp_mysql_password'
  | 'rp_mysql_database';

export type MysqlSettingState = 'configured' | 'missing' | 'placeholder';

export interface MysqlServerConfigAudit {
  ready: boolean;
  settings: Record<MysqlSettingName, MysqlSettingState>;
  missing: MysqlSettingName[];
  placeholders: MysqlSettingName[];
}

const REQUIRED_MYSQL_SETTINGS: readonly MysqlSettingName[] = [
  'rp_mysql_host',
  'rp_mysql_user',
  'rp_mysql_password',
  'rp_mysql_database',
];

const REQUIRED_MYSQL_SETTINGS_SET = new Set<string>(REQUIRED_MYSQL_SETTINGS);
const PLACEHOLDER_VALUE = /^(?:change[\s_-]?me|your[\s_-][a-z0-9_-]*|<[^>]+>|\{[^}]+\})$/i;

/**
 * Return status-only information for the required MySQL server.cfg keys.
 * Never returns or logs setting values.
 */
export function auditMysqlServerConfig(config: string): MysqlServerConfigAudit {
  const values = new Map<MysqlSettingName, string>();

  for (const line of config.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith(';') || trimmed.startsWith('//')) {
      continue;
    }

    const firstWhitespace = trimmed.search(/\s/);
    if (firstWhitespace <= 0) continue;

    const key = trimmed.slice(0, firstWhitespace).toLowerCase();
    if (!REQUIRED_MYSQL_SETTINGS_SET.has(key)) continue;

    const setting = key as MysqlSettingName;
    let value = trimmed.slice(firstWhitespace).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1).trim();
    }
    values.set(setting, value);
  }

  const settings = {} as Record<MysqlSettingName, MysqlSettingState>;
  const missing: MysqlSettingName[] = [];
  const placeholders: MysqlSettingName[] = [];

  for (const key of REQUIRED_MYSQL_SETTINGS) {
    const value = values.get(key);
    if (!value) {
      settings[key] = 'missing';
      missing.push(key);
    } else if (PLACEHOLDER_VALUE.test(value)) {
      settings[key] = 'placeholder';
      placeholders.push(key);
    } else {
      settings[key] = 'configured';
    }
  }

  return {
    ready: missing.length === 0 && placeholders.length === 0,
    settings,
    missing,
    placeholders,
  };
}
