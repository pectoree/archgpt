# Archantum MCP Relay Result

- ID: sftp-status-005
- Status: SUCCESS
- Tool: rp_sftp_status
- Executed at: 2026-12-28T01:12:03.936Z
- MCP_API_KEY SHA-256 fingerprint (first 8 hex): 8807deff

## Arguments (secrets redacted)

~~~json
{}
~~~

## Tool output

{
  "connected": true,
  "remoteRoot": "/",
  "rootEntries": [
    {
      "name": "plugins",
      "type": "directory",
      "size": 4096
    },
    {
      "name": "components",
      "type": "directory",
      "size": 4096
    },
    {
      "name": "npcmodes",
      "type": "directory",
      "size": 4096
    },
    {
      "name": "svlog.txt",
      "type": "file",
      "size": 1213
    },
    {
      "name": "omp-server",
      "type": "file",
      "size": 14644384
    },
    {
      "name": "log-core2.so",
      "type": "file",
      "size": 2642124
    },
    {
      "name": "config.json",
      "type": "file",
      "size": 1492
    },
    {
      "name": "log-core.so",
      "type": "file",
      "size": 173780
    },
    {
      "name": "README.txt",
      "type": "file",
      "size": 352
    },
    {
      "name": "qawno",
      "type": "directory",
      "size": 4096
    },
    {
      "name": "gamemodes",
      "type": "directory",
      "size": 4096
    },
    {
      "name": "scriptfiles",
      "type": "directory",
      "size": 4096
    },
    {
      "name": "bans.json",
      "type": "file",
      "size": 2
    },
    {
      "name": "sscanf.so",
      "type": "file",
      "size": 676736
    },
    {
      "name": "amxsscanf.so",
      "type": "file",
      "size": 676736
    },
    {
      "name": "filterscripts",
      "type": "directory",
      "size": 4096
    },
    {
      "name": "COMPONENTS.txt",
      "type": "file",
      "size": 147
    },
    {
      "name": "log.txt",
      "type": "file",
      "size": 93482
    },
    {
      "name": "server.cfg",
      "type": "file",
      "size": 616
    },
    {
      "name": "logs",
      "type": "directory",
      "size": 4096
    }
  ],
  "config": {
    "found": true,
    "gamemode": "arch",
    "port": "7801"
  },
  "remoteArch": {
    "sha256": "00f1e32ac433da8718aaab466c140a13c1a4daa5c23a9da956b49231f255780a",
    "size": 49789288
  },
  "stagedArtifact": null,
  "stagedArtifactError": "ENOENT: no such file or directory, stat '/home/container/artifacts/arch.amx'",
  "restart": "manual_panel_only"
}

