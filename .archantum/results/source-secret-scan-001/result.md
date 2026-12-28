# Archantum MCP Relay Result

- ID: source-secret-scan-001
- Status: SUCCESS
- Tool: file_grep
- Executed at: 2026-12-28T03:36:06.541Z
- MCP_API_KEY SHA-256 fingerprint (first 8 hex): 8807deff

## Arguments (secrets redacted)

~~~json
{
  "patterns": [
    "(?i)(password|passwd|api[_-]?key|access[_-]?token|client[_-]?secret|rcon_password)",
    "(?i)MYSQL_(HOST|USER|PASSWORD|DATABASE)"
  ],
  "paths": [
    "/home/container/artifacts/source"
  ],
  "outputMode": "count",
  "maxMatches": 5000,
  "caseSensitive": false
}
~~~

## Tool output

{"counts":[{"count":11,"path":"/home/container/artifacts/source/gamemodes/CMD/ADMIN.pwn"},{"count":8,"path":"/home/container/artifacts/source/gamemodes/CMD/PLAYER.pwn"},{"count":25,"path":"/home/container/artifacts/source/gamemodes/DATA/DIALOG.pwn"},{"count":13,"path":"/home/container/artifacts/source/gamemodes/DATA/DOOR.pwn"},{"count":4,"path":"/home/container/artifacts/source/gamemodes/DATA/FUNCTION.pwn"},{"count":20,"path":"/home/container/artifacts/source/gamemodes/DATA/GATE.pwn"},{"count":1,"path":"/home/container/artifacts/source/gamemodes/DATA/HELP_DESCRIPTION.pwn"},{"count":2,"path":"/home/container/artifacts/source/gamemodes/DATA/NATIVE.pwn"},{"count":4,"path":"/home/container/artifacts/source/gamemodes/DEFINE.pwn"},{"count":2,"path":"/home/container/artifacts/source/gamemodes/DISCORD/DCOMMANDS.pwn"},{"count":9,"path":"/home/container/artifacts/source/gamemodes/arch.pwn"},{"count":1,"path":"/home/container/artifacts/source/include/a_mysql-static.inc"},{"count":1,"path":"/home/container/artifacts/source/include/a_mysql.inc"},{"count":3,"path":"/home/container/artifacts/source/include/a_samp.inc"},{"count":4,"path":"/home/container/artifacts/source/include/fixes.inc"},{"count":1,"path":"/home/container/artifacts/source/include/irc.inc"},{"count":1,"path":"/home/container/artifacts/source/include/mail.inc"},{"count":5,"path":"/home/container/artifacts/source/include/nex-ac.inc"},{"count":3,"path":"/home/container/artifacts/source/include/sampmailjs.inc"},{"count":1,"path":"/home/container/artifacts/source/pawno/include/YSI backup/YSI_Core/y_als/impl.inc"},{"count":1,"path":"/home/container/artifacts/source/pawno/include/YSI backup/YSI_Core/y_als/tests.inc"},{"count":12,"path":"/home/container/artifacts/source/pawno/include/YSI backup/YSI_Extra/y_extra_users.inc"},{"count":1,"path":"/home/container/artifacts/source/pawno/include/YSI backup/YSI_Players/y_text.inc"},{"count":51,"path":"/home/container/artifacts/source/pawno/include/YSI backup/YSI_Players/y_users/Dan10.inc"},{"count":70,"path":"/home/container/artifacts/source/pawno/include/YSI backup/YSI_Players/y_users/blueg7.inc"},{"count":69,"path":"/home/container/artifacts/source/pawno/include/YSI backup/YSI_Players/y_users/ini.inc"},{"count":8,"path":"/home/container/artifacts/source/pawno/include/YSI backup/YSI_Players/y_users/tests.inc"},{"count":13,"path":"/home/container/artifacts/source/pawno/include/YSI backup/YSI_Players/y_users.inc"},{"count":1,"path":"/home/container/artifacts/source/pawno/include/YSI_Core/y_als/impl.inc"},{"count":1,"path":"/home/container/artifacts/source/pawno/include/YSI_Core/y_als/tests.inc"},{"count":12,"path":"/home/container/artifacts/source/pawno/include/YSI_Extra/y_extra_users.inc"},{"count":1,"path":"/home/container/artifacts/source/pawno/include/YSI_Players/y_text.inc"},{"count":51,"path":"/home/container/artifacts/source/pawno/include/YSI_Players/y_users/Dan10.inc"},{"count":70,"path":"/home/container/artifacts/source/pawno/include/YSI_Players/y_users/blueg7.inc"},{"count":69,"path":"/home/container/artifacts/source/pawno/include/YSI_Players/y_users/ini.inc"},{"count":8,"path":"/home/container/artifacts/source/pawno/include/YSI_Players/y_users/tests.inc"},{"count":13,"path":"/home/container/artifacts/source/pawno/include/YSI_Players/y_users.inc"},{"count":1,"path":"/home/container/artifacts/source/pawno/include/a_mysql-static.inc"},{"count":1,"path":"/home/container/artifacts/source/pawno/include/a_mysql.inc"},{"count":3,"path":"/home/container/artifacts/source/pawno/include/a_samp.inc"},{"count":4,"path":"/home/container/artifacts/source/pawno/include/fixes.inc"},{"count":1,"path":"/home/container/artifacts/source/pawno/include/irc.inc"},{"count":1,"path":"/home/container/artifacts/source/pawno/include/mail.inc"},{"count":5,"path":"/home/container/artifacts/source/pawno/include/nex-ac.inc"},{"count":3,"path":"/home/container/artifacts/source/pawno/include/sampmailjs.inc"}],"filesMatched":45,"filesSearched":984,"matches":[],"totalMatches":589}

